import {Body,Controller,ForbiddenException,Get,NotFoundException,Param,ParseUUIDPipe,Post,Query,Req,Res,UseGuards} from '@nestjs/common';
import {Response} from 'express';
import {config} from '../config/env';
import {randomBytes} from 'node:crypto';
import {z} from 'zod';
import {Db,accessible} from '../common/db';
import {ActorRequest,SessionGuard} from '../common/guard';
import {parse,uuid} from '../common/validation';
import {requireRole,scope} from './workflow.service';
import {fields} from './readiness';
import {orgEvent} from '../common/org-audit';
import { clock } from '../common/clock';
@Controller()
export class PublicController{
 constructor(readonly db:Db){}
 @Post('organizations/:id/public-reports')@UseGuards(SessionGuard)async consent(@Param('id',ParseUUIDPipe)id:string,@Req()r:ActorRequest,@Body()raw:unknown){
  const v=parse(z.strictObject({enabled:z.boolean()}),raw);
  return this.db.$transaction(async tx=>{
   const org=await tx.organization.findFirst({where:{...accessible(r.actor.id),id,memberships:{some:{active:true,userId:r.actor.id,admin:true}}}});
   if(!org||org.demoExpiresAt)throw new ForbiddenException();
   await tx.organization.update({where:{id},data:{publicReports:v.enabled}});
   await orgEvent(tx,id,r.actor.id,v.enabled?'Public reports enabled':'Public reports disabled',org.slug);
   if(!v.enabled){const projects=await tx.project.findMany({where:{orgId:id},select:{id:true}});await tx.publicSnapshot.updateMany({where:{projectId:{in:projects.map(p=>p.id)}},data:{revoked:true}});}
   return {enabled:v.enabled};
  },{isolationLevel:'Serializable'});
 }
 @Get('projects/:id/public-snapshots')@UseGuards(SessionGuard)async snapshots(@Param('id',ParseUUIDPipe)id:string,@Query()raw:unknown,@Req()r:ActorRequest){
  const {page}=parse(z.strictObject({page:z.coerce.number().int().min(1).max(100000).default(1)}),raw);
  return this.db.$transaction(async tx=>{
   const c=await scope(tx,id,r.actor.id);requireRole(c.roles,['PM','QL']);
   const where={projectId:id};
   const total=await tx.publicSnapshot.count({where});
   const rows=await tx.publicSnapshot.findMany({where,orderBy:[{createdAt:'desc'},{id:'desc'}],skip:(page-1)*50,take:50,select:{publicKey:true,createdAt:true,revoked:true,metrics:true}});
   return {total,items:rows.map(({metrics,...row})=>({...row,release:(metrics as Record<string,unknown>).release??null}))};
  });
 }
 @Post('projects/:id/public-snapshots')@UseGuards(SessionGuard)async publish(@Param('id',ParseUUIDPipe)id:string,@Req()r:ActorRequest,@Body()raw:unknown){
  const {releaseId}=parse(z.strictObject({releaseId:uuid,reviewed:z.literal(true)}),raw);
  return this.db.$transaction(async tx=>{
   const c=await scope(tx,id,r.actor.id);requireRole(c.roles,['PM','QL']);
   const p=await tx.project.findUniqueOrThrow({where:{id},include:{org:true}});
   if(!p.org.publicReports||p.org.demoExpiresAt)throw new ForbiddenException('Organization approval for public reports is required.');
   const release=await tx.item.findFirst({where:{id:releaseId,projectId:id,kind:'releases',state:{in:['Released','Completed','Post-release Review']}}});
   const m=release&&fields(release).finalReport?.metrics;if(!m)throw new NotFoundException('Released evidence required.');
   const publicKey=randomBytes(20).toString('hex');
   await tx.publicSnapshot.create({data:{actorId:r.actor.id,projectId:id,publicKey,metrics:{slots:m.total,passed:m.passed,completion:m.completion,passRate:m.passRate,verification:m.verification,project:{key:p.key,name:p.name},release:{key:release.key,title:release.title,version:fields(release).version??null,state:release.state},readiness:fields(release).finalReport.readiness,evidenceAt:fields(release).deployment?.time??null}}});
   await tx.event.create({data:{projectId:id,actorId:r.actor.id,action:'Published aggregate snapshot',target:release.key}});
   return {publicKey};
  },{isolationLevel:'Serializable'});
 }
 @Post('projects/:id/public-snapshots/:key/revoke')@UseGuards(SessionGuard)async revoke(@Param('id',ParseUUIDPipe)id:string,@Param('key')key:string,@Req()r:ActorRequest){
  return this.db.$transaction(async tx=>{const c=await scope(tx,id,r.actor.id);requireRole(c.roles,['PM','QL']);const count=await tx.publicSnapshot.updateMany({where:{projectId:id,publicKey:key,revoked:false},data:{revoked:true}});if(!count.count)throw new NotFoundException();await tx.event.create({data:{projectId:id,actorId:r.actor.id,action:'Revoked aggregate snapshot',target:'public report'}});return {ok:true};});
 }
 /** FR-16-08: aggregate-only, cacheable public snapshot that states when and for which release it was generated. */
 @Get('public/projects/:key/summary')async read(@Param('key')key:string,@Res({passthrough:true})res:Response){
  if(!/^[0-9a-f]{40}$/.test(key))throw new NotFoundException();
  const s=await this.db.publicSnapshot.findFirst({where:{publicKey:key,revoked:false}});
  if(!s||!await this.db.project.count({where:{id:s.projectId,org:{active:true,publicReports:true,demoExpiresAt:null}}}))throw new NotFoundException();
  const seconds=config().PUBLIC_CACHE_SECONDS;
  res.setHeader('cache-control',`public, max-age=${seconds}, stale-while-revalidate=${seconds*12}`);
  const {project,release,readiness,evidenceAt,...metrics}=s.metrics as Record<string,any>;
  return {asOf:s.createdAt,generatedAt:s.createdAt,project:project??null,release:release??null,readiness:readiness??null,evidenceAt:evidenceAt??null,metrics,notice:'Aggregate release evidence published by the project. No individual records are included.'};
 }
 /** §8.2: every published, unrevoked release snapshot of the project behind this key. */
 @Get('public/projects/:key/releases')async releases(@Param('key')key:string,@Res({passthrough:true})res:Response){
  const current=await this.read(key,res);
  const {projectId}=await this.db.publicSnapshot.findFirstOrThrow({where:{publicKey:key,revoked:false},select:{projectId:true}});
  const rows=await this.db.publicSnapshot.findMany({where:{projectId,revoked:false},orderBy:[{createdAt:'desc'},{id:'desc'}],take:50});
  return {project:current.project,releases:rows.map(s=>{const m=s.metrics as Record<string,any>;return {release:m.release??null,readiness:m.readiness??null,evidenceAt:m.evidenceAt??null,generatedAt:s.createdAt,metrics:{slots:m.slots,passed:m.passed,completion:m.completion,passRate:m.passRate,verification:m.verification}};}),notice:current.notice};
 }
 /** FR-16-08 portfolio summary for organization members: latest release state and readiness per project. */
 @Get('organizations/:id/portfolio')@UseGuards(SessionGuard)async portfolio(@Param('id',ParseUUIDPipe)id:string,@Req()r:ActorRequest){
  const org=await this.db.organization.findFirst({where:{...accessible(r.actor.id),id},select:{id:true,name:true}});
  if(!org)throw new NotFoundException();
  const admin=await this.db.membership.count({where:{orgId:id,userId:r.actor.id,active:true,admin:true}});
  const projects=await this.db.project.findMany({where:{orgId:id,state:{not:'Archived'},...(admin?{}:{grants:{some:{userId:r.actor.id}}})},orderBy:{name:'asc'},select:{id:true,key:true,name:true,state:true}});
  const rows=[];
  for(const p of projects){
   const releases=await this.db.item.findMany({where:{projectId:p.id,kind:'releases'},orderBy:{createdAt:'desc'},take:5});
   const latest=releases[0];const d=latest?fields(latest):null;
   const defects=await this.db.item.count({where:{projectId:p.id,kind:'defects',state:{notIn:['Closed','Verified','Rejected','Duplicate']}}});
   rows.push({...p,openDefects:defects,release:latest?{id:latest.id,key:latest.key,title:latest.title,state:latest.state,readiness:d!.finalReport?.readiness??d!.evaluation?.readiness??null,evaluatedAt:d!.evaluation?.createdAt??null}:null});
  }
  return {organization:org,generatedAt:clock.date().toISOString(),projects:rows};
 }
}

