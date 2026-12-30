import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, NotFoundException, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { hash } from '@node-rs/argon2';
import { z } from 'zod';
import { Db,accessible,Tx } from '../common/db';
import { SessionGuard,ActorRequest } from '../common/guard';
import { email,parse,password,title,uuid } from '../common/validation';
import { orgEvent } from '../common/org-audit';
import { digest } from './auth.controller';
import {revokeDecisions} from './workflow.service';
import { projectRoles } from './workspaces/seed';
import { config } from '../config/env';
import { clock } from '../common/clock';
const pageQuery=z.strictObject({page:z.coerce.number().int().min(1).max(100000).default(1)});
const pageSize=50;
@Controller()
export class AdminController{
  constructor(readonly db:Db){}
  async admin(tx:Tx,orgId:string,userId:string){
    const org=await tx.organization.findFirst({where:{...accessible(userId),id:orgId,memberships:{some:{userId,active:true,admin:true}}}});
    if(!org)throw new NotFoundException();if(org.demoExpiresAt)throw new ForbiddenException();return org;
  }
  @Get('organizations/:orgId/admin')@UseGuards(SessionGuard)async get(@Param('orgId',ParseUUIDPipe)o:string,@Req()req:ActorRequest){
    await this.admin(this.db,o,req.actor.id);
    const [members,projects]=await Promise.all([this.db.membership.findMany({where:{orgId:o},include:{user:{select:{name:true,email:true}}}}),this.db.project.findMany({where:{orgId:o},select:{id:true,name:true,key:true,state:true}})]);
    return {members,projects};
  }
  @Post('organizations/:orgId/settings')@UseGuards(SessionGuard)async orgSettings(@Param('orgId',ParseUUIDPipe)o:string,@Body()raw:unknown,@Req()r:ActorRequest){
    const v=parse(z.strictObject({name:title}),raw);
    return this.db.$transaction(async tx=>{const org=await this.admin(tx,o,r.actor.id);
      await orgEvent(tx,o,r.actor.id,'Organization renamed',org.slug,{detail:{from:org.name,to:v.name}});
      return tx.organization.update({where:{id:o},data:v,select:{id:true,name:true,slug:true}});
    });
  }
  /** §4.2: organization-wide auditors are appointed explicitly by an OA; a project AU grant is not enough. */
  @Post('organizations/:orgId/auditors')@UseGuards(SessionGuard)async auditor(@Param('orgId',ParseUUIDPipe)o:string,@Body()raw:unknown,@Req()r:ActorRequest){
    const v=parse(z.strictObject({userId:uuid,auditor:z.boolean()}),raw);
    return this.db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${o}::uuid FOR UPDATE`;
      const org=await this.admin(tx,o,r.actor.id);
      if(!await tx.membership.count({where:{orgId:o,userId:v.userId,active:true}}))throw new NotFoundException();
      const others=(((org.settings as any)?.auditors||[]) as string[]).filter(id=>id!==v.userId);
      const auditors=v.auditor?[...others,v.userId]:others;
      await tx.organization.update({where:{id:o},data:{settings:{...(org.settings as object),auditors}}});
      await orgEvent(tx,o,r.actor.id,v.auditor?'Organization auditor appointed':'Organization auditor removed',v.userId);
      return {auditors};
    });
  }
  /** §8.2 / FR-18-03: organization audit for OAs and appointed auditors. Auditor access is itself recorded. */
  @Get('organizations/:orgId/audit')@UseGuards(SessionGuard)async orgAudit(@Param('orgId',ParseUUIDPipe)o:string,@Query()raw:unknown,@Req()r:ActorRequest){
    const q=parse(z.strictObject({page:z.coerce.number().int().min(1).max(100000).default(1),action:z.string().max(100).optional(),actorId:uuid.optional()}),raw);
    const org=await this.db.organization.findFirst({where:{...accessible(r.actor.id),id:o},include:{memberships:{where:{userId:r.actor.id,active:true}}}});
    if(!org)throw new NotFoundException();
    const admin=org.memberships[0]?.admin;
    if(!admin&&!(((org.settings as any)?.auditors||[]) as string[]).includes(r.actor.id))throw new ForbiddenException();
    const where={orgId:o,...(q.action?{action:{contains:q.action,mode:'insensitive' as const}}:{}),...(q.actorId?{actorId:q.actorId}:{})};
    const [total,items]=await this.db.$transaction([this.db.orgEvent.count({where}),this.db.orgEvent.findMany({where,take:50,skip:(q.page-1)*50,orderBy:[{createdAt:'desc'},{id:'desc'}],include:{actor:{select:{name:true}}}})]);
    if(!admin)await orgEvent(this.db,o,r.actor.id,'Organization audit viewed',org.slug,{detail:{page:q.page}});
    return {total,items};
  }
  @Post('organizations/:orgId/projects')@UseGuards(SessionGuard)async project(@Param('orgId',ParseUUIDPipe)o:string,@Body()raw:unknown,@Req()r:ActorRequest){
    const {pmUserId,...v}=parse(z.strictObject({name:title,description:z.string().max(2000).default(''),platform:title.default('Web'),key:z.string().regex(/^[A-Z][A-Z0-9]{1,11}$/),pmUserId:uuid.optional()}),raw);
    return this.db.$transaction(async tx=>{await this.admin(tx,o,r.actor.id);
      if(pmUserId&&!await tx.membership.count({where:{orgId:o,userId:pmUserId,active:true}}))throw new NotFoundException('Choose an active organization member as PM.');
      const project=await tx.project.create({data:{...v,orgId:o,state:'Draft'}});
      await orgEvent(tx,o,r.actor.id,'Project created',project.key);
      await tx.event.create({data:{projectId:project.id,actorId:r.actor.id,action:'Project created',target:project.key,targetId:project.id}});
      if(pmUserId){await tx.grant.create({data:{projectId:project.id,userId:pmUserId,role:'PM'}});await tx.event.create({data:{projectId:project.id,actorId:r.actor.id,action:'Granted PM',target:pmUserId}});}
      return project;});
  }
  /** FR-03-07: project settings, editable by an OA or the project's PM. */
  @Post('organizations/:orgId/projects/:projectId/settings')@UseGuards(SessionGuard)async settings(@Param('orgId',ParseUUIDPipe)o:string,@Param('projectId',ParseUUIDPipe)pid:string,@Body()raw:unknown,@Req()r:ActorRequest){
    const v=parse(z.strictObject({name:title.optional(),description:z.string().max(2000).optional(),platform:title.optional(),timezone:z.string().min(1).max(64).optional(),settings:z.strictObject({defaultDataset:title.optional(),requireDefectEvidence:z.boolean().optional()}).optional()}),raw);
    if(v.timezone){try{new Intl.DateTimeFormat('en',{timeZone:v.timezone});}catch{throw new BadRequestException('Unknown time zone.');}}
    return this.db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM "Project" WHERE id=${pid}::uuid AND "orgId"=${o}::uuid FOR UPDATE`;
      const p=await tx.project.findFirst({where:{id:pid,orgId:o,org:accessible(r.actor.id)},include:{org:{include:{memberships:{where:{userId:r.actor.id,active:true}}}},grants:{where:{userId:r.actor.id,role:'PM'}}}});
      if(!p)throw new NotFoundException();if(!p.org.memberships[0]?.admin&&!p.grants.length)throw new ForbiddenException();
      if(['Archived','Completed'].includes(p.state))throw new ConflictException('Project is read-only.');
      const {settings,...rest}=v;
      const updated=await tx.project.update({where:{id:pid},data:{...rest,...(settings?{settings:{...(p.settings as object),...settings}}:{})}});
      await tx.event.create({data:{projectId:pid,actorId:r.actor.id,action:'Project settings updated',target:p.key,targetId:pid,detail:{fields:Object.keys(v)}}});
      return updated;
    });
  }
  @Post('organizations/:orgId/grants')@UseGuards(SessionGuard)async grant(@Param('orgId',ParseUUIDPipe)o:string,@Body()raw:unknown,@Req()r:ActorRequest){
    const v=parse(z.strictObject({projectId:uuid,userId:uuid,role:z.enum(projectRoles).optional(),template:z.string().min(1).max(60).optional()}),raw);
    if(!v.role===!v.template)throw new BadRequestException('Choose a role or a permission template.');
    return this.db.$transaction(async tx=>{const org=await this.admin(tx,o,r.actor.id);
      if(!await tx.project.count({where:{id:v.projectId,orgId:o}})||!await tx.membership.count({where:{orgId:o,userId:v.userId,active:true}}))throw new NotFoundException();
      // FR-02-08: a template expands to predefined project roles only; it can never carry platform or organization authority.
      const templates=((org.settings as any)?.templates||[]) as {name:string,roles:string[]}[];
      const roles=v.role?[v.role]:templates.find(t=>t.name===v.template)?.roles;
      if(!roles?.length)throw new NotFoundException('Permission template not found.');
      for(const role of roles){
        await tx.grant.upsert({where:{projectId_userId_role:{projectId:v.projectId,userId:v.userId,role}},create:{projectId:v.projectId,userId:v.userId,role},update:{}});
        await tx.event.create({data:{projectId:v.projectId,actorId:r.actor.id,action:'Granted '+role,target:v.userId,detail:v.template?{template:v.template}:undefined}});
      }
      await orgEvent(tx,o,r.actor.id,'Project roles granted',v.userId,{detail:{projectId:v.projectId,roles}});
      return {ok:true,roles};
    });
  }
  @Get('organizations/:orgId/projects/:projectId/grants')@UseGuards(SessionGuard)async projectGrants(@Param('orgId',ParseUUIDPipe)o:string,@Param('projectId',ParseUUIDPipe)projectId:string,@Query()raw:unknown,@Req()r:ActorRequest){
    const {page}=parse(pageQuery,raw);
    return this.db.$transaction(async tx=>{
      await this.admin(tx,o,r.actor.id);
      if(!await tx.project.count({where:{id:projectId,orgId:o}}))throw new NotFoundException();
      const where={projectId};
      const total=await tx.grant.count({where});
      const grants=await tx.grant.findMany({where,orderBy:[{userId:'asc'},{role:'asc'}],skip:(page-1)*pageSize,take:pageSize,select:{userId:true,role:true,user:{select:{name:true}}}});
      return {total,items:grants.map(g=>({userId:g.userId,role:g.role,name:g.user.name}))};
    });
  }
  @Get('organizations/:orgId/templates')@UseGuards(SessionGuard)async templates(@Param('orgId',ParseUUIDPipe)o:string,@Req()r:ActorRequest){
    const org=await this.admin(this.db,o,r.actor.id);return ((org.settings as any)?.templates||[]);
  }
  @Post('organizations/:orgId/templates')@UseGuards(SessionGuard)async saveTemplate(@Param('orgId',ParseUUIDPipe)o:string,@Body()raw:unknown,@Req()r:ActorRequest){
    const v=parse(z.strictObject({name:z.string().trim().min(1).max(60),roles:z.array(z.enum(projectRoles)).min(1).max(8),remove:z.boolean().optional()}),raw);
    return this.db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${o}::uuid FOR UPDATE`;
      const org=await this.admin(tx,o,r.actor.id);
      const current=(((org.settings as any)?.templates||[]) as {name:string,roles:string[]}[]).filter(t=>t.name!==v.name);
      const templates=v.remove?current:[...current,{name:v.name,roles:[...new Set(v.roles)]}];
      if(templates.length>50)throw new ConflictException('Too many permission templates.');
      await tx.organization.update({where:{id:o},data:{settings:{...(org.settings as object),templates}}});
      await orgEvent(tx,o,r.actor.id,v.remove?'Permission template removed':'Permission template saved',v.name,{detail:{roles:v.roles}});
      return templates;
    });
  }
  /** FR-02-06: promote or demote an organization administrator, never leaving zero active OAs. */
  @Post('organizations/:orgId/members/admin')@UseGuards(SessionGuard)async setAdmin(@Param('orgId',ParseUUIDPipe)o:string,@Body()raw:unknown,@Req()r:ActorRequest){
    const v=parse(z.strictObject({userId:uuid,admin:z.boolean()}),raw);
    return this.db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${o}::uuid FOR UPDATE`;await this.admin(tx,o,r.actor.id);
      const m=await tx.membership.findUnique({where:{orgId_userId:{orgId:o,userId:v.userId}}});if(!m||!m.active)throw new NotFoundException();
      if(m.admin&&!v.admin&&await tx.membership.count({where:{orgId:o,active:true,admin:true}})<=1)throw new ConflictException('An active organization administrator is required.');
      await tx.membership.update({where:{orgId_userId:{orgId:o,userId:v.userId}},data:{admin:v.admin}});
      await orgEvent(tx,o,r.actor.id,v.admin?'Organization admin granted':'Organization admin removed',v.userId);
      for(const p of await tx.project.findMany({where:{orgId:o},select:{id:true}}))await tx.event.create({data:{projectId:p.id,actorId:r.actor.id,target:v.userId,action:v.admin?'Organization admin granted':'Organization admin removed'}});
      return {ok:true};
    });
  }
  @Get('organizations/:orgId/invitations')@UseGuards(SessionGuard)async invitations(@Param('orgId',ParseUUIDPipe)o:string,@Query()raw:unknown,@Req()r:ActorRequest){
    const {page}=parse(pageQuery,raw);
    return this.db.$transaction(async tx=>{
      await this.admin(tx,o,r.actor.id);
      const where={orgId:o,kind:{in:['invite','join']}};
      const total=await tx.ticket.count({where});
      const rows=await tx.ticket.findMany({where,take:pageSize,skip:(page-1)*pageSize,orderBy:[{expiresAt:'desc'},{id:'desc'}],select:{
        id:true,expiresAt:true,acceptedAt:true,revokedAt:true,user:{select:{name:true,email:true}},
      }});
      const now=clock.date();
      return {total,items:rows.map(({acceptedAt,revokedAt,user,...row})=>({...row,...user,status:acceptedAt?'Accepted':revokedAt?'Revoked':row.expiresAt<=now?'Expired':'Pending'}))};
    });
  }
  @Post('organizations/:orgId/invitations/:id/revoke')@UseGuards(SessionGuard)async revokeInvitation(@Param('orgId',ParseUUIDPipe)o:string,@Param('id',ParseUUIDPipe)id:string,@Req()r:ActorRequest){
    return this.db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${o}::uuid FOR UPDATE`;
      await this.admin(tx,o,r.actor.id);
      const where={id,orgId:o,kind:{in:['invite','join']}};
      const ticket=await tx.ticket.findFirst({where,select:{userId:true}});
      if(!ticket)throw new NotFoundException();
      const now=clock.date();
      const changed=await tx.ticket.updateMany({where:{...where,acceptedAt:null,revokedAt:null,expiresAt:{gt:now}},data:{revokedAt:now}});
      if(!changed.count)throw new ConflictException('Only a pending invitation can be revoked.');
      await orgEvent(tx,o,r.actor.id,'Invitation revoked',ticket.userId);
      return {ok:true};
    });
  }
  @Post('organizations/:orgId/invitations')@UseGuards(SessionGuard)async invite(@Param('orgId',ParseUUIDPipe)o:string,@Body()raw:unknown,@Req()r:ActorRequest){
    const v=parse(z.strictObject({email,name:title}),raw);const token=randomBytes(32).toString('hex');
    const expiresAt=new Date(clock.now()+config().INVITATION_TTL_DAYS*86400000);
    const kind=await this.db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${o}::uuid FOR UPDATE`;
      await this.admin(tx,o,r.actor.id);
      const existing=await tx.user.findUnique({where:{email:v.email},include:{memberships:{where:{orgId:o}}}});
      const member=existing?.memberships[0];
      if(member&&(existing?.active||existing?.passwordHash||!member.active))throw new ConflictException('This account is already a member.');
      const user=existing??await tx.user.create({data:{...v,active:false,memberships:{create:{orgId:o}}}});
      const kind=existing&&!member?'join':'invite';
      const now=clock.date();
      await tx.ticket.updateMany({where:{userId:user.id,orgId:o,kind,acceptedAt:null,revokedAt:null,expiresAt:{gt:now}},data:{revokedAt:now}});
      await tx.ticket.create({data:{hash:digest(token),userId:user.id,kind,expiresAt,orgId:o}});
      await orgEvent(tx,o,r.actor.id,'Invitation issued',user.id);
      return kind;
    });return {invitation:token,kind,expiresAt};
  }
  @Post('organizations')@UseGuards(SessionGuard)async newOrg(@Req()r:ActorRequest,@Body()raw:unknown){
    const v=parse(z.strictObject({name:title,slug:z.string().regex(/^[a-z][a-z0-9-]{1,62}$/)}),raw);
    if(!r.actor.platformAdmin)throw new ForbiddenException();
    return this.db.$transaction(async tx=>{
      const org=await tx.organization.create({data:{...v,memberships:{create:{userId:r.actor.id,admin:true}}},select:{id:true,name:true,slug:true}});
      await orgEvent(tx,org.id,r.actor.id,'Organization created',org.slug);
      return org;
    });
  }
  @Post('organizations/:orgId/grants/revoke')@UseGuards(SessionGuard)async revokeGrant(@Param('orgId',ParseUUIDPipe)o:string,@Body()raw:unknown,@Req()r:ActorRequest){
    const v=parse(z.strictObject({projectId:uuid,userId:uuid,role:z.enum(projectRoles)}),raw);
    return this.db.$transaction(async tx=>{await this.admin(tx,o,r.actor.id);await tx.$queryRaw`SELECT id FROM "Project" WHERE id=${v.projectId}::uuid AND "orgId"=${o}::uuid FOR UPDATE`;
      if(!await tx.project.count({where:{id:v.projectId,orgId:o}}))throw new NotFoundException();
      await tx.grant.delete({where:{projectId_userId_role:v}});await revokeDecisions(tx,v.projectId,r.actor.id,v.userId,'Approver grant revoked');
      await tx.event.create({data:{projectId:v.projectId,actorId:r.actor.id,action:'Revoked '+v.role,target:v.userId}});await orgEvent(tx,o,r.actor.id,'Project role revoked',v.userId,{detail:{projectId:v.projectId,role:v.role}});return {ok:true};
    });
  }
  @Post('organizations/:orgId/members/status')@UseGuards(SessionGuard)async status(@Param('orgId',ParseUUIDPipe)o:string,@Body()raw:unknown,@Req()r:ActorRequest){
    const v=parse(z.strictObject({userId:uuid,active:z.boolean()}),raw);
    return this.db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${o}::uuid FOR UPDATE`;await this.admin(tx,o,r.actor.id);
      const m=await tx.membership.findUnique({where:{orgId_userId:{orgId:o,userId:v.userId}}});if(!m)throw new NotFoundException();
      if(m.admin&&m.active&&!v.active&&await tx.membership.count({where:{orgId:o,active:true,admin:true}})<=1)throw new ConflictException('An active organization administrator is required.');
      const projects=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "Project" WHERE "orgId"=${o}::uuid ORDER BY id FOR UPDATE`;
      await tx.membership.update({where:{orgId_userId:{orgId:o,userId:v.userId}},data:{active:v.active}});
      await orgEvent(tx,o,r.actor.id,v.active?'Membership restored':'Membership suspended',v.userId);
      if(!v.active){await tx.session.deleteMany({where:{userId:v.userId}});for(const p of projects)await revokeDecisions(tx,p.id,r.actor.id,v.userId,'Membership suspended');}
      for(const p of projects)await tx.event.create({data:{projectId:p.id,actorId:r.actor.id,target:v.userId,action:v.active?'Membership restored':'Membership suspended'}});
      return {ok:true};
    });
  }
  @Post('organizations/:orgId/project-state')@UseGuards(SessionGuard)async projectState(@Param('orgId',ParseUUIDPipe)o:string,@Req()r:ActorRequest,@Body()raw:unknown){
    const v=parse(z.strictObject({projectId:uuid,state:z.enum(['Active','On Hold','Completed','Archived']),reason:title}),raw);
    return this.db.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM "Project" WHERE id=${v.projectId}::uuid AND "orgId"=${o}::uuid FOR UPDATE`;
      const p=await tx.project.findFirst({where:{id:v.projectId,orgId:o,org:accessible(r.actor.id)},include:{org:{include:{memberships:{where:{userId:r.actor.id,active:true}}}},grants:{where:{userId:r.actor.id,role:'PM'}}}});
      if(!p)throw new NotFoundException();if(!p.org.memberships[0]?.admin&&!p.grants.length)throw new ForbiddenException();
      const transitions:Record<string,string[]>={Draft:['Active','Archived'],Active:['On Hold','Completed'],'On Hold':['Active','Completed'],Completed:['Archived','Active']};
      if(!transitions[p.state]?.includes(v.state))throw new ConflictException('Invalid project transition.');
      if(v.state==='Archived'&&await tx.item.count({where:{projectId:p.id,OR:[{kind:'cycles',state:'Active'},{kind:'releases',state:{notIn:['Completed','Cancelled','Rolled Back']}}]}}))throw new ConflictException('Resolve active cycles and releases before archiving.');
      await tx.project.update({where:{id:p.id},data:{state:v.state}});await tx.event.create({data:{projectId:p.id,actorId:r.actor.id,target:p.key,action:v.state+' · '+v.reason}});return {ok:true};
    });
  }
  @Post('organizations/:orgId/recovery')@UseGuards(SessionGuard)async issueRecovery(@Param('orgId',ParseUUIDPipe)o:string,@Body()raw:unknown,@Req()r:ActorRequest){
    const {userId}=parse(z.strictObject({userId:uuid}),raw);
    const token=randomBytes(32).toString('hex');
    await this.db.$transaction(async tx=>{await this.admin(tx,o,r.actor.id);
      const user=await tx.user.findUnique({where:{id:userId},include:{memberships:true}});
      if(!user?.active || user.platformAdmin || user.memberships.length!==1 || !user.memberships.some(m=>m.orgId===o&&m.active))throw new ForbiddenException('Owner recovery is limited to this organization.');
      await tx.ticket.deleteMany({where:{kind:'reset',userId}});await tx.ticket.create({data:{userId,kind:'reset',hash:digest(token),expiresAt:new Date(clock.now()+config().RECOVERY_TTL_MINUTES*60000)}});
      await orgEvent(tx,o,r.actor.id,'Account recovery issued',userId);await tx.securityEvent.create({data:{userId,actorId:r.actor.id,action:'Account recovery issued'}});
    });return {recovery:token};
  }
  @Post('auth/recovery/request')recoveryNotice(@Body()raw:unknown){parse(z.strictObject({email}),raw);return {message:'Contact your workspace administrator for a single-use reset link.'};}
  @Post('auth/recovery/reset')async resetPassword(@Body()raw:unknown){
    const v=parse(z.strictObject({token:z.string().length(64),password}),raw);const h=await hash(v.password);
    await this.db.$transaction(async tx=>{const t=await tx.ticket.findUnique({where:{hash:digest(v.token)}});
      if(!t||t.kind!=='reset'||t.expiresAt<=clock.date())throw new ForbiddenException('Recovery link unavailable.');
      await tx.ticket.delete({where:{hash:t.hash}});await tx.user.update({where:{id:t.userId},data:{passwordHash:h}});await tx.session.deleteMany({where:{userId:t.userId}});await tx.securityEvent.create({data:{userId:t.userId,action:'Password reset'}});
    });return {ok:true};
  }
  @Post('auth/invitations/accept')async accept(@Body()raw:unknown){
    const v=parse(z.strictObject({token:z.string().length(64),password}),raw);const h=await hash(v.password);
    await this.db.$transaction(async tx=>{const ticket=await tx.ticket.findUnique({where:{hash:digest(v.token)}});
      if(!ticket?.orgId||ticket.kind!=='invite')throw new ForbiddenException('Invitation unavailable.');
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${ticket.orgId}::uuid FOR UPDATE`;
      const orgId=ticket.orgId;
      const member=await tx.membership.findFirst({where:{orgId,userId:ticket.userId,active:true,org:{active:true,demoExpiresAt:null},user:{active:false,passwordHash:null}}});
      if(!member)throw new ForbiddenException('Invitation unavailable.');
      await this.consumeInvitation(tx,ticket.hash);
      await tx.user.update({where:{id:ticket.userId},data:{active:true,passwordHash:h}});
      await orgEvent(tx,orgId,ticket.userId,'Invitation accepted',ticket.userId);
    });return {ok:true};
  }
  @Post('auth/invitations/join')@UseGuards(SessionGuard)async join(@Body()raw:unknown,@Req()r:ActorRequest){
    const v=parse(z.strictObject({token:z.string().length(64)}),raw);
    await this.db.$transaction(async tx=>{const ticket=await tx.ticket.findUnique({where:{hash:digest(v.token)}});
      if(!ticket?.orgId||ticket.kind!=='join')throw new ForbiddenException('Invitation unavailable.');
      if(ticket.userId!==r.actor.id)throw new ForbiddenException('This invitation was issued to a different account.');
      const orgId=ticket.orgId;
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${orgId}::uuid FOR UPDATE`;
      if(!await tx.organization.count({where:{id:orgId,active:true,demoExpiresAt:null}}))throw new ForbiddenException('Invitation unavailable.');
      await this.consumeInvitation(tx,ticket.hash);
      await tx.membership.create({data:{orgId,userId:r.actor.id}});await orgEvent(tx,orgId,r.actor.id,'Invitation accepted',r.actor.id);
    });return {ok:true};
  }
  private async consumeInvitation(tx:Tx,hash:string){
    const now=clock.date();
    const changed=await tx.ticket.updateMany({where:{hash,acceptedAt:null,revokedAt:null,expiresAt:{gt:now}},data:{acceptedAt:now}});
    if(!changed.count)throw new ForbiddenException('Invitation unavailable.');
  }
  @Get('platform/health')@UseGuards(SessionGuard)async platform(@Req()r:ActorRequest){
    if(!r.actor.platformAdmin)throw new ForbiddenException();await this.db.$queryRaw`SELECT 1`;return {api:'Available',database:'Available'};
  }
}
