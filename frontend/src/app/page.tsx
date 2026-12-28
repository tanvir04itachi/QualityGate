'use client';
import { useState,useEffect,useCallback } from 'react';
import { ShieldCheck,ChevronRight,LogOut,Menu,PanelLeft,Boxes,Activity,GitPullRequest,ClipboardList } from 'lucide-react';
import { Toaster } from 'sonner';
import { api,ApiError } from '../services/api';
import {Account} from '../features/Account';
import { Entry } from '../features/Entry';
import { labels,groups,home,roleNames } from '../features/config';
import { Insights } from '../features/Insights';
import { Records } from '../features/Records';
import { Administration } from '../features/Administration';
/** FR-03-06: archived projects never open by default; the selector lists them apart. */
const current=(org:any):any[]=>(org?.projects||[]).filter((p:any)=>p.state!=='Archived');
export default function Workspace(){
 const [me,setMe]=useState<any>(),[projectId,chooseProject]=useState(''),[orgId,chooseOrg]=useState(''),[view,nav]=useState(''),[error,fail]=useState(''),[mobile,menu]=useState(false);
 const load=useCallback(async()=>{
  try{const user=await api('me?archived=true');setMe(user);const url=new URLSearchParams(window.location.search);const org=user.organizations.find((o:any)=>o.id===url.get('org'))||user.organizations[0],p=org?.projects.find((p:any)=>p.id===url.get('project'))||current(org)[0]||org?.projects[0];chooseOrg(org?.id||'');chooseProject(p?.id||'');const first=home[p?.grants[0]?.role|| (org?.memberships[0]?.admin?'OA':'PA')]||'reports';nav(url.get('view')&&Object.hasOwn(labels,url.get('view')!)?url.get('view')!:first);fail('');}
  catch(e){if(e instanceof ApiError&&[401,403].includes(e.status)){setMe(null);fail('');}else fail((e as Error).message);}
 },[]);
 useEffect(()=>{load();const restore=(e:PageTransitionEvent)=>{if(e.persisted)load();};window.addEventListener('pageshow',restore);window.addEventListener('popstate',load);return()=>{window.removeEventListener('pageshow',restore);window.removeEventListener('popstate',load);};},[load]);
 if(!me&&error)return <main className="center"><h1>Workspace unavailable</h1><p role="alert">{error}</p><button onClick={load}>Retry connection</button></main>;
 if(me===undefined)return <main className="center"><ShieldCheck/><p>Opening QualityGate…</p></main>;
 if(me===null)return <Entry onLogin={load}/>;
 const org=me.organizations.find((o:any)=>o.id===orgId),p=org?.projects.find((p:any)=>p.id===projectId),roles:string[]=p?.grants.map((g:any)=>g.role)||[],role=roles[0]||(org?.memberships[0]?.admin?'OA':me.platformAdmin?'PA':'');
 const can=(v:string)=>v==='account'?true:v==='organization'?org?.memberships[0]?.admin:v==='platform'?me.platformAdmin:v==='audit'?roles.some(r=>['PM','QL','RM','AU'].includes(r)):v==='reports'||v==='notifications'?!!p:!!p&&roles.some(r=>r!=='ST');
 const active=can(view)?view:home[role];
 async function signout(){try{await api('auth/logout',{});window.history.replaceState(null,'','/');setMe(null);fail('');}catch(e){fail((e as Error).message);}}
 function go(v:string){window.history.pushState(null,'','/?'+new URLSearchParams({org:orgId,project:projectId,view:v}));nav(v);menu(false);}
 const icons=[ClipboardList,Boxes,GitPullRequest,Activity];
 return <main className="app"><Toaster position="bottom-right"/><aside className={mobile?'shown':''}><div className="brand"><ShieldCheck/>QualityGate</div><div className="orgName">{org?.name||'Platform administration'}</div>
 {groups.map(([name,items],i)=>{const Icon=icons[i],visible=items.filter(can);return visible.length>0&&<section key={name}><h3><Icon size={13}/>{name}</h3>{visible.map(v=><button key={v} className={active===v?'active':''} onClick={()=>go(v)}>{labels[v]}</button>)}</section>;})}
 </aside><section className="main"><header><button aria-label="Toggle navigation" onClick={()=>menu(!mobile)} className="hamb"><Menu size={18}/></button><PanelLeft size={17}/><span>{org?.name||'Platform'}</span><ChevronRight size={13}/><strong>{p?.name||'Administration'}</strong><i/><button onClick={signout} aria-label="Sign out"><LogOut size={15}/>Sign out</button></header>
 <div className="content">{org?.demoExpiresAt&&<div className="demo"><ShieldCheck size={16}/><strong>Fictional demo</strong><span>Isolated workspace</span><button onClick={async()=>{if(!confirm('Reset this fictional workspace and discard its demo changes?'))return;try{await api('demo/sessions/reset',{confirm:true});window.history.replaceState(null,'','/');await load();}catch(e){fail((e as Error).message);}}}>Reset demo</button><label>Act as <select aria-label="Demo role" value={role} onChange={async e=>{try{await api('demo/role',{role:e.target.value});window.history.replaceState(null,'','/');await load();}catch(e){fail((e as Error).message);}}}>{['QA','DEV','QL','RM','PM'].map(r=><option key={r} value={r}>{roleNames[r]}</option>)}</select></label></div>}
 <div className="pageHead"><div><small>{p?.key||'WORKSPACE'} / {roleNames[role]||'Account'}</small><h1>{labels[active]||'Workspace'}</h1></div><div className="identity"><b>{me.name.slice(0,1)}</b><div>{me.name}<small>{roleNames[role]||'Member'}</small></div></div></div>
 {me.organizations.length>1&&<label>Organization<select value={orgId} onChange={e=>{const o=me.organizations.find((a:any)=>a.id===e.target.value);chooseOrg(o.id);const p=current(o)[0]||o.projects[0];chooseProject(p?.id||'');nav(home[p?.grants[0]?.role||'OA']);}}>{me.organizations.map((o:any)=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>}
 {org?.projects.length>1&&<label>Project<select value={projectId} onChange={e=>{chooseProject(e.target.value);nav(home[org.projects.find((a:any)=>a.id===e.target.value).grants[0].role]);}}>{current(org).map((p:any)=><option key={p.id} value={p.id}>{p.name}</option>)}{current(org).length<org.projects.length&&<optgroup label="Archived · read-only">{org.projects.filter((p:any)=>p.state==='Archived').map((p:any)=><option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>}</select></label>}
 {error&&<p role="alert">{error}</p>}{active==='account'?<Account name={me.name} updated={load} signedOut={()=>setMe(null)}/>:active==='platform'||active==='organization'?<Administration key={orgId+active} org={orgId} platform={active==='platform'}/>:p&&can(active)?['reports','trace','gates','audit','notifications','impact'].includes(active)?<Insights key={p.id+active} project={p.id} view={active}/>:<Records key={p.id+active} project={p.id} view={active} roles={roles} actor={me.id}/>:<p>No project roles assigned. Your organization administrator can grant project access.</p>}
 </div></section></main>;
}
