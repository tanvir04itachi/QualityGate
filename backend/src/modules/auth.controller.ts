import { BadRequestException, Body, HttpException, ConflictException, Controller, ForbiddenException, Get, Post, Query, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Throttle } from '@nestjs/throttler';
import { config } from '../config/env';
import { hash,verify } from '@node-rs/argon2';
import { createHash,createHmac,randomBytes,timingSafeEqual } from 'node:crypto';
import { Request,Response } from 'express';
import { z } from 'zod';
import { Db, Tx, accessible } from '../common/db';
import { ActorRequest, SessionGuard } from '../common/guard';
import { email,parse,password,title } from '../common/validation';
import { demoRoles,seedWorkspace } from './workspaces/seed';
import { cleanupExpiredDemos } from './demo';
import { clock } from '../common/clock';
const token=()=>randomBytes(32).toString('hex');
export const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const REUSE_GRACE_MS=10000;
const secure=()=>process.env.NODE_ENV==='production';
const cookie=()=>({sameSite:'strict' as const,secure:secure(),path:'/'});
@Controller()
export class AuthController {
  constructor(private readonly db:Db,private readonly jwt:JwtService){}
  async issue(tx:Tx,userId:string,familyId?:string){
    const refresh=token(),csrf=token();
    const session=await tx.session.create({data:{userId,familyId,refreshHash:digest(refresh),csrf,expiresAt:new Date(clock.now()+config().REFRESH_TTL_DAYS*86400000)}});
    return {sid:session.id,refresh,csrf};
  }
  attach(res:Response,s:{sid:string,refresh:string,csrf:string}){
    const {ACCESS_TTL_MINUTES,REFRESH_TTL_DAYS}=config();
    res.cookie('qg_access',this.jwt.sign({sid:s.sid},{expiresIn:ACCESS_TTL_MINUTES*60}),{...cookie(),httpOnly:true,maxAge:ACCESS_TTL_MINUTES*60000});
    res.cookie('qg_refresh',s.refresh,{...cookie(),httpOnly:true,maxAge:REFRESH_TTL_DAYS*86400000});
    res.cookie('qg_csrf',s.csrf,{...cookie(),maxAge:REFRESH_TTL_DAYS*86400000});
  }
  @Throttle({default:{limit:config().LOGIN_RATE_LIMIT_PER_MINUTE,ttl:60000}})
  @Post('auth/bootstrap') async bootstrap(@Body() body:unknown,@Res({passthrough:true}) res:Response){
    const v=parse(z.strictObject({name:title,email,password,key:z.string().min(1).max(256),organization:title}),body);
    if(!process.env.BOOTSTRAP_KEY || !timingSafeEqual(Buffer.from(digest(v.key)),Buffer.from(digest(process.env.BOOTSTRAP_KEY)))) throw new ForbiddenException('Invalid setup key.');
    const passwordHash=await hash(v.password);
    const s=await this.db.$transaction(async tx=>{
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(89001)`;
      if(await tx.user.count({where:{platformAdmin:true}})) throw new ConflictException('Owner already configured.');
      const owner=await tx.user.create({data:{name:v.name,email:v.email,passwordHash,platformAdmin:true}});
      await tx.organization.create({data:{name:v.organization,slug:'owner-workspace',memberships:{create:{userId:owner.id,admin:true}}}});
      return this.issue(tx,owner.id);
    }); this.attach(res,s); return {ok:true};
  }
  @Throttle({default:{limit:config().LOGIN_RATE_LIMIT_PER_MINUTE,ttl:60000}})
  @Post('auth/login') async login(@Body() raw:unknown,@Res({passthrough:true}) res:Response){
    const v=parse(z.strictObject({email,password:z.string().min(1).max(128)}),raw);
    const u=await this.db.user.findUnique({where:{email:v.email}});
    if(!u?.active || !u.passwordHash || !(await verify(u.passwordHash,v.password)))throw new UnauthorizedException('Invalid email or password.');
    if(u.mfaEnabled){
      // FR-01-09: a second factor is required; no session is issued yet.
      const challenge=token();
      await this.db.$transaction([this.db.ticket.deleteMany({where:{userId:u.id,kind:'mfa'}}),this.db.ticket.create({data:{hash:digest(challenge),kind:'mfa',userId:u.id,expiresAt:new Date(clock.now()+300000)}})]);
      return {mfaRequired:true,challenge};
    }
    this.attach(res,await this.issue(this.db,u.id)); return {ok:true};
  }
  @Post('auth/refresh') async refresh(@Req() req:Request,@Res({passthrough:true}) res:Response){
    const refreshHash=digest(req.cookies.qg_refresh||'');
    const s=await this.db.$transaction(async tx=>{
      const row=await tx.session.findUnique({where:{refreshHash},include:{user:true}});
      if(!row){
        // NFR-03: a credential that was already rotated is being replayed. A short grace period separates
        // two tabs refreshing together from reuse; after it, the whole session family is revoked.
        const used=await tx.usedRefresh.findUnique({where:{hash:refreshHash}});
        if(used&&used.usedAt.getTime()<clock.now()-REUSE_GRACE_MS){
          const revoked=await tx.session.deleteMany({where:{familyId:used.familyId}});
          if(revoked.count)await tx.securityEvent.create({data:{userId:used.userId,action:'Refresh credential reuse detected',detail:{sessionsRevoked:revoked.count}}});
        }
        return null;
      }
      if( !row.user.active || row.expiresAt<=clock.date() || req.get('x-csrf-token')!==row.csrf)throw new UnauthorizedException();
      const deleted=await tx.session.deleteMany({where:{id:row.id}});
      if(!deleted.count)throw new UnauthorizedException();
      await tx.usedRefresh.deleteMany({where:{userId:row.userId,expiresAt:{lt:clock.date()}}});
      await tx.usedRefresh.create({data:{hash:refreshHash,familyId:row.familyId,userId:row.userId,expiresAt:row.expiresAt}});
      return this.issue(tx,row.userId,row.familyId);
    });
    if(!s)throw new UnauthorizedException();
    this.attach(res,s); return {ok:true};
  }
  @Post('auth/logout') @UseGuards(SessionGuard) async logout(@Req() req:ActorRequest,@Res({passthrough:true}) res:Response){
    await this.db.session.deleteMany({where:{id:req.sid}});
    for(const name of ['qg_access','qg_refresh','qg_csrf'])res.clearCookie(name,cookie());
    return {ok:true};
  }
  @Post('demo/sessions') async demo(@Req() req:Request,@Body() raw:unknown,@Res({passthrough:true}) res:Response){
    const {role}=parse(z.strictObject({role:z.enum(demoRoles)}),raw);
    const s=await this.db.$transaction(async tx=>{
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(89002)`;
      const cfg=config();
      if(await tx.organization.count({where:{demoExpiresAt:{gt:clock.date()}}})>=cfg.DEMO_MAX_ACTIVE)throw new ConflictException('Demo capacity reached. Try again later.');
      const day=clock.date().toISOString().slice(0,10);
      const bucket=createHmac('sha256',process.env.JWT_SECRET!).update(day+'|'+req.ip).digest('hex');
      const quota=await tx.demoQuota.upsert({where:{bucket},create:{bucket,count:1,date:new Date(day)},update:{count:{increment:1}}});
      if(quota.count>cfg.DEMO_DAILY_PER_CLIENT)throw new HttpException('Daily demo limit reached. Try again tomorrow.',429);
      await tx.demoQuota.deleteMany({where:{date:{lt:new Date(clock.now()-2*86400000)}}});
      const seed=await seedWorkspace(tx,true,undefined,cfg.DEMO_TTL_MINUTES);
      return this.issue(tx,seed.actors[role]);
    },{timeout:30000}); this.attach(res,s);
    void cleanupExpiredDemos(this.db).catch(()=>console.error(JSON.stringify({level:'error',event:'demo-cleanup-failed'})));
    return {ok:true};
  }
  @Post('demo/sessions/reset') @UseGuards(SessionGuard) async resetDemo(@Req() req:ActorRequest,@Body() raw:unknown,@Res({passthrough:true}) res:Response){
    parse(z.strictObject({confirm:z.literal(true)}),raw);
    const s=await this.db.$transaction(async tx=>{
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(89002)`;
      const org=await tx.organization.findFirst({where:{...accessible(req.actor.id),demoExpiresAt:{gt:clock.date()}}});
      if(!org)throw new ForbiddenException();
      const grant=await tx.grant.findFirstOrThrow({where:{userId:req.actor.id,project:{orgId:org.id}}});
      await tx.organization.update({where:{id:org.id},data:{active:false,demoExpiresAt:clock.date()}});
      await tx.session.deleteMany({where:{user:{memberships:{some:{orgId:org.id}}}}});
      const next=await seedWorkspace(tx,true);await tx.organization.update({where:{id:next.org.id},data:{demoExpiresAt:org.demoExpiresAt}});
      return this.issue(tx,next.actors[grant.role]);
    },{timeout:30000});this.attach(res,s);return {ok:true};
  }
  @Post('demo/role') @UseGuards(SessionGuard) async changeRole(@Req() req:ActorRequest,@Body() raw:unknown,@Res({passthrough:true}) res:Response){
    const {role}=parse(z.strictObject({role:z.enum(demoRoles)}),raw);
    const s=await this.db.$transaction(async tx=>{
      const org=await tx.organization.findFirst({where:{...accessible(req.actor.id),demoExpiresAt:{gt:clock.date()}}});
      if(!org)throw new ForbiddenException();
      const grant=await tx.grant.findFirstOrThrow({where:{role,project:{orgId:org.id},user:{memberships:{some:{orgId:org.id,active:true}}}}});
      // Renewed by a parallel request since the guard ran: the client repeats this with the current session.
      if(!(await tx.session.deleteMany({where:{id:req.sid}})).count)throw new UnauthorizedException('Session expired.');
      return this.issue(tx,grant.userId);
    });this.attach(res,s);return {ok:true};
  }
  @Get('me') @UseGuards(SessionGuard) async me(@Req() req:ActorRequest,@Query() raw:unknown={}){
    // FR-03-06: archived projects stay reachable but are listed only on request.
    const {archived}=parse(z.strictObject({archived:z.enum(['true','false']).optional()}),raw);
    const id=req.actor.id;
    const orgs=await this.db.organization.findMany({where:accessible(id),select:{id:true,name:true,demoExpiresAt:true,memberships:{where:{userId:id},select:{admin:true}},projects:{where:{grants:{some:{userId:id}},...(archived==='true'?{}:{state:{not:'Archived'}})},orderBy:{name:'asc'},select:{id:true,key:true,name:true,state:true,timezone:true,grants:{where:{userId:id},select:{role:true}}}}}});
    const user=await this.db.user.findUniqueOrThrow({where:{id},select:{preferences:true,mfaEnabled:true,emailVerifiedAt:true}});
    return {...req.actor,preferences:user.preferences,mfaEnabled:user.mfaEnabled,emailVerified:!!user.emailVerifiedAt,organizations:orgs};
  }
  @Post('me/profile') @UseGuards(SessionGuard) async profile(@Req() req:ActorRequest,@Body() raw:unknown){
    const {name}=parse(z.strictObject({name:title}),raw);return this.db.user.update({where:{id:req.actor.id},data:{name},select:{name:true}});
  }
  @Post('me/password') @UseGuards(SessionGuard) async changePassword(@Req() req:ActorRequest,@Body() raw:unknown){
    const v=parse(z.strictObject({current:password,password}),raw);
    const user=await this.db.user.findUniqueOrThrow({where:{id:req.actor.id}});
    if(!user.passwordHash || !await verify(user.passwordHash,v.current))throw new BadRequestException('Current password is incorrect.');
    const passwordHash=await hash(v.password);
    await this.db.$transaction([this.db.user.update({where:{id:user.id,passwordHash:user.passwordHash},data:{passwordHash}}),this.db.session.deleteMany({where:{userId:user.id}}),this.db.securityEvent.create({data:{userId:user.id,actorId:user.id,action:'Password changed'}})]);
    return {ok:true};
  }
}
