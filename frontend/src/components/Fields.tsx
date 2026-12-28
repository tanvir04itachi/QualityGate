'use client';
import { useEffect,useState } from 'react';
import { api } from '../services/api';
import { human } from '../features/config';
const resources:Record<string,string>={duplicateId:'defects',buildId:'builds',environmentId:'environments',planId:'plans',caseId:'cases',cycleId:'cycles',slotId:'slots',policyId:'policies',requirementId:'requirements',requirements:'requirements',slots:'slots',targetId:'requirements'};
/** Offers only records that the server accepts for this form. */
const filters:Record<string,string>={'mappings.caseId':'&state=Approved','automation.slotId':'&category=Automation'};
const enums:Record<string,string[]>={severity:['Minor','Major','Critical','Trivial'],priority:['P2','P0','P1','P3'],category:['Functional','Smoke','Regression','Automation'],outcome:['Passed','Failed','Blocked','Skipped']};
export function Fields({names,project,kind,initial={}}:{names:string[],project:string,kind:string,initial?:Record<string,any>}){
 const [choices,setChoices]=useState<Record<string,{id:string;name:string}[]>>({}),[error,setError]=useState('');
 const signature=names.join(',');
 useEffect(()=>{let active=true;setError('');
 async function load(){
  const opts:typeof choices={};
  for(const field of signature.split(',')){
   if(resources[field]){
    let page=1,more=true;const rows=[];
    while(more){const r=await api('projects/'+project+'/records/'+resources[field]+'?limit=100'+(filters[kind+'.'+field]||'')+'&page='+page++);rows.push(...r.items);more=rows.length<r.total&&r.items.length>0;}
    opts[field]=rows.map(r=>({id:r.id,name:r.key+' · '+r.title+' ('+r.state+')'}));
   }else if(field==='assigneeId'){const rows=await api('projects/'+project+'/directory');opts[field]=rows.filter((r:any)=>(kind==='defects'?['DEV']:['QA','AE']).includes(r.role)).map((r:any)=>({id:r.userId,name:r.user.name+' · '+r.role}));}
  }
  if(active)setChoices(opts);
 }load().catch(e=>active&&setError(e.message));return()=>{active=false;};},[project,kind,signature]);
 return <>{error&&<p role="alert">{error}</p>}{names.map(f=>{
 const multiple=['requirements','slots'].includes(f);
 if(f==='mandatory')return <label className="check" key={f}><input name={f} type="checkbox" defaultChecked={initial[f]??true}/>Mandatory slot</label>;
 return <label key={f}>{human(f)}{resources[f]||f==='assigneeId'?<select name={f} multiple={multiple} required defaultValue={multiple?[]:''}>{!multiple&&<option value="">Choose {human(f).toLowerCase()}</option>}{choices[f]?.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select>:
 f==='type'?<select name={f} defaultValue={initial[f]||'Functional'}>{(kind==='cycles'?['Functional','Smoke','Regression','UAT','Release Candidate','Hotfix','Custom']:['Functional','Nonfunctional']).map(v=><option key={v}>{v}</option>)}</select>:
 ['reviewDate','startDate','endDate'].includes(f)?<input name={f} type="date" required defaultValue={initial[f]}/>:enums[f]?<select name={f} defaultValue={initial[f]||enums[f][0]}>{enums[f].map(o=><option key={o}>{o}</option>)}</select>:
 ['passRate','design','completion','high'].includes(f)?<input name={f} type="number" required min={0} max={f==='high'?9999:100} defaultValue={initial[f]??({passRate:95,design:100,completion:100,high:2}[f])}/>:
 ['title','dataset','externalId','externalName','provider'].includes(f)?<input name={f} required maxLength={160} defaultValue={initial[f]??({dataset:'default',provider:'local'}[f]||'')}/>:
 <textarea name={f} rows={f==='results'?6:3} required={!['notes','branch','preconditions','testData','outScope'].includes(f)} defaultValue={initial[f]||''}/>}</label>;
 })}</>;
}
export function values(form:HTMLFormElement,names:string[]){
 const fd=new FormData(form),v:Record<string,any>={};
 for(const f of names){
  const val=fd.get(f);
  if(f==='mandatory')v[f]=fd.has(f);
  else if(['slots','requirements'].includes(f))v[f]=fd.getAll(f);
  else if(['passRate','design','completion','high'].includes(f))v[f]=Number(val);
  else if(f==='results'){const input=String(val).trim();if(input.startsWith('<'))v.junit=input;else v[f]=JSON.parse(input);}
  else if(val)v[f]=val;
 }return v;
}
