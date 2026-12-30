import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { Tx } from '../../common/db';
import { clock } from '../../common/clock';
export const projectRoles = ['PM','DEV','QA','AE','QL','RM','ST','AU'] as const;
export const demoRoles = ['QA','DEV','QL','RM','PM'] as const;
const names:Record<string,string>={QA:'Maya Rahman',DEV:'Theo Chen',QL:'Imani Brooks',PM:'Ari Khan',RM:'Nina Park',AE:'Jo Rivera',ST:'Alex Roy',AU:'Sam Das',OA:'Tara Ali',PA:'Morgan Lee'};
export async function seedWorkspace(tx:Tx, demo:boolean, passwordHash?:string, demoMinutes=120) {
  const tag=randomUUID();
  const org=await tx.organization.create({data:{name:demo?'Northstar · Fictional demo':'QualityGate QA',slug:'qg-'+tag,demoExpiresAt:demo?new Date(clock.now()+demoMinutes*60000):null}});
  const project=await tx.project.create({data:{orgId:org.id,key:'SHOP',name:'Commerce Platform',state:'Active'}});
  const actors:Record<string,string>={};
  for (const role of demo?demoRoles:[...projectRoles,'OA','PA']) {
    const user=await tx.user.create({data:{email:role.toLowerCase()+'@'+(demo?tag:'qualitygate')+'.test',name:names[role],platformAdmin:role==='PA',passwordHash:demo?null:passwordHash}});
    actors[role]=user.id;
    if(role==='PA') continue;
    await tx.membership.create({data:{orgId:org.id,userId:user.id,admin:role==='OA'}});
    if(role!=='OA') await tx.grant.create({data:{projectId:project.id,userId:user.id,role}});
  }
  let sequence=0;
  async function create(kind:string,key:string,title:string,state:string,role:string,data:Prisma.InputJsonObject={}) {
    sequence++;
    const actorId=actors[role];
    return tx.item.create({data:{projectId:project.id,kind,key,title,state,authorId:actorId,data,versions:{create:{revision:1,actorId,action:'Fixture initialized',title,state,data}}}});
  }
  const env=await create('environments','ENV-01','QA staging','Active','PM');
  const build=await create('builds','BLD-01','2026.12 · RC1','Available','DEV',{environmentId:env.id});
  await create('builds','BLD-02','2026.12 · RC2','Registered','DEV');
  const policy=await create('policies','POL-01','Standard release policy','Published','QL',{passRate:95,completion:100,design:100,high:2});
  const plan=await create('plans','PLAN-01','Checkout acceptance','Active','PM');
  const cycle=await create('cycles','CYC-01','Checkout smoke','Active','QL',{buildId:build.id,environmentId:env.id,planId:plan.id});
  const requirements=[],slots=[];
  for(const [i,title] of ['Checkout preserves the order','Cart totals include discounts','Orders retain a receipt','Inventory updates after payment','Customers can view order history'].entries()){
    const req=await create('requirements','REQ-0'+(i+1),title,'Approved','PM',{notes:'Commerce acceptance scope'});
    const test=await create('cases','TC-0'+(i+1),title,'Approved','QA',{steps:'Exercise the checkout workflow using the standard shopper fixture.',expected:title});
    await tx.link.create({data:{projectId:project.id,sourceId:test.id,targetId:req.id,sourceRevision:1,targetRevision:1}});
    const slot=await create('slots','SLOT-0'+(i+1),title,i===0?'Failed':'Passed','QL',{caseId:test.id,caseRevision:1,cycleId:cycle.id,buildId:build.id,environmentId:env.id,dataset:'default',category:'Smoke',mandatory:true,assigneeId:actors.QA,observation:i===0?'Order confirmation missing':'Observed expected result'});
    requirements.push({id:req.id,revision:1});slots.push(slot.id);
  }
  const release=await create('releases','REL-01','December checkout release','Testing','PM',{buildId:build.id,environmentId:env.id,policyId:policy.id,policyRevision:1,requirements,slots,baseline:1,readiness:1});
  await create('defects','BUG-01','Checkout loses order confirmation','Assigned','QA',{severity:'Critical',priority:'P0',assigneeId:actors.DEV,buildId:build.id,slotId:slots[0],releaseId:release.id,notes:'Payment succeeds but the order confirmation is missing.'});
  if(demo) await create('releases','REL-H01','November catalog release','Released','RM',{historical:true,finalReport:{readiness:'Eligible',gates:[{key:'PG-04',label:'Unresolved critical defects',actual:0,threshold:0,result:'PASS'}],metrics:{total:3,accounted:3,passed:3,skipped:0,completion:100,passRate:100,design:100,execution:100,verification:100,critical:0,high:0},rows:[]},notes:'Fictional historical release snapshot; excluded from current candidate evidence.'});
  await tx.project.update({where:{id:project.id},data:{sequence}});
  await tx.event.create({data:{projectId:project.id,actorId:actors.PM,action:'Workspace initialized',target:project.key}});
  return {org,project,actors};
}
