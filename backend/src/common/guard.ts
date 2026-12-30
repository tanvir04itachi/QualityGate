import { clock } from './clock';
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { Db } from './db';
export type Identity = {id:string; name:string; email:string; platformAdmin:boolean};
export type ActorRequest = Request & {actor:Identity; sid:string};
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly db:Db, private readonly jwt:JwtService){}
  async canActivate(ctx:ExecutionContext) {
    const req=ctx.switchToHttp().getRequest<ActorRequest>();
    let sid:string;
    try { sid=this.jwt.verify(req.cookies.qg_access,{algorithms:['HS256']}).sid; } catch { throw new UnauthorizedException('Sign in to continue.'); }
    const session=await this.db.session.findUnique({where:{id:sid},include:{user:true}});
    if (!session || session.expiresAt<=clock.date() || !session.user.active) throw new UnauthorizedException('Session expired.');
    const {id,name,email,platformAdmin}=session.user;
    req.actor={id,name,email,platformAdmin}; req.sid=sid;
    return true;
  }
}

