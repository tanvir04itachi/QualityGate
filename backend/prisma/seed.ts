import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { hash } from '@node-rs/argon2';
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { seedWorkspace } from '../src/modules/workspaces/seed';
const db=new PrismaClient();
async function main(){
  const uri=new URL(process.env.DATABASE_URL!);
  if(!['127.0.0.1','localhost'].includes(uri.hostname)||!['/qualitygate_dev','/qualitygate_qa'].includes(uri.pathname))throw Error('Seed requires an isolated local QualityGate database.');
  if(await db.user.findFirst({where:{email:'qa@qualitygate.test'}})){console.log('Local fixtures already exist.');return;}
  const password=randomBytes(24).toString('base64url');
  await mkdir('../.local',{recursive:true});
  const path='../.local/qa-accounts.txt';
  await writeFile(path,'Private local fixture logins: pm, dev, qa, ae, ql, rm, st, au, oa, pa @qualitygate.test\nPassword: '+password+'\n',{flag:'wx',mode:0o600});
  try { const h=await hash(password);await db.$transaction(tx=>seedWorkspace(tx,false,h),{timeout:30000}); }
  catch(error){await rm(path);throw error;}
  console.log('Local accounts created. Credentials are in .local/qa-accounts.txt');
}
main().catch(()=>{console.error('Fixture setup failed. Check database, migration and local fixture file.');process.exitCode=1;}).finally(()=>db.$disconnect());

