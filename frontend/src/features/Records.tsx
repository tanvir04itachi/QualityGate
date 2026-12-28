'use client';
import { useEffect,useRef,useState } from 'react';
import { ArrowLeft,ArrowRight,ChevronRight,Plus,Search,X } from 'lucide-react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { api } from '../services/api';
import { actions,createFields,human,labels,RecordItem,writers } from './config';
import { Fields,values } from '../components/Fields';
import { RunResults } from './RunResults';
export function Records({project,view,roles,actor}:{project:string,view:string,roles:string[],actor:string}){
 const kind=view==='approvals'?'releases':view,base='projects/'+project+'/records/'+kind;
 const [page,setPage]=useState(1),[q,search]=useState(''),[mine,setMine]=useState(kind==='defects'&&roles.includes('DEV')||kind==='slots'&&(roles.includes('QA')||roles.includes('AE')));
 const [rows,setRows]=useState<RecordItem[]>([]),[total,setTotal]=useState(0),[pending,setPending]=useState(true),[error,setError]=useState(''),[tick,reload]=useState(0);
 const [selected,setSelected]=useState<RecordItem|null>(null),[action,setAction]=useState(''),[formError,setFormError]=useState(''),[busy,setBusy]=useState(false),[preset,setPreset]=useState<Record<string,string>>();
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{let live=true;setPending(true);setError('');api(base+'?page='+page+'&mine='+mine+'&q='+encodeURIComponent(q)).then(d=>{if(live){setRows(d.items);setTotal(d.total);}}).catch(e=>live&&setError(e.message)).finally(()=>live&&setPending(false));return()=>{live=false;};},[base,page,q,mine,tick]);
 async function open(item?:RecordItem){
  setFormError('');setPreset(undefined);setAction(item?'':'create');setSelected(null);
  if(item){try{setSelected(await api(base+'/'+item.id));}catch(e){setError((e as Error).message);return;}}
  dialog.current?.showModal();
 }
 function close(){dialog.current?.close();setSelected(null);setAction('');}
 const available=(actions[kind]||[]).filter(([name,states,allowed])=>selected&&states.includes(selected.state)&&allowed.some(r=>roles.includes(r))&&(!['submit','approve','reject'].includes(name)||!['requirements','cases','plans'].includes(kind)||(name==='submit')===((selected.data.editorId||selected.authorId)===actor))&&(!['slots','defects'].includes(kind)||!['record','retest','fix','request-retest','start'].includes(name)||selected.data.assigneeId===actor));
 const fieldNames=action==='create'?['title',...createFields[kind]]:available.find(a=>a[0]===action)?.[3]||[];
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(busy)return;setBusy(true);setFormError('');
  try{
   const val=values(e.currentTarget,fieldNames);
   if(action==='create'){const {title,...data}=val;await api(base,{title,data});}
   else if(selected){const data=action==='revise'?{data:val}:val;await api(base+'/'+selected.id+'/commands',{action,revision:selected.revision,...data});}
   toast.success(action==='create'?'Record created':'Change recorded');reload(t=>t+1);close();
  }catch(e){setFormError((e as Error).message);}finally{setBusy(false);}
 }
 return <><div className="tools"><label className="search"><Search size={16}/><input aria-label="Search records" placeholder="Search by key or title" value={q} onChange={e=>{search(e.target.value);setPage(1);}}/></label>
 {['defects','slots'].includes(kind)&&<label className="check"><input type="checkbox" checked={mine} onChange={e=>{setMine(e.target.checked);setPage(1);}}/>Assigned to me</label>}
 {view!=='approvals'&&writers[kind]?.some(r=>roles.includes(r))&&<button className="primary" onClick={()=>open()}><Plus size={16}/>Create record</button>}</div>
 {error?<div role="alert">{error} <button onClick={()=>reload(t=>t+1)}>Retry</button></div>:pending?<p role="status">Loading records…</p>:<div className="panel"><table><thead><tr><th>Record</th><th>Status</th><th>Revision</th><th></th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td><small>{r.key}</small><button className="link" onClick={()=>open(r)}>{r.title}</button>{kind==='mappings'&&<small>{r.data.externalName} · {r.data.provider}</small>}</td><td><Badge text={r.state}/>{kind==='mappings'&&r.data.needsReview&&<> <Badge text="Outdated"/></>}</td><td>v{r.revision}</td><td><button aria-label={'Open '+r.key} onClick={()=>open(r)}><ChevronRight size={15}/></button></td></tr>)}</tbody></table>{!rows.length&&<p className="empty">No matching records.</p>}
 <footer>{total} records <span/><button disabled={page===1} onClick={()=>setPage(p=>p-1)} aria-label="Previous page"><ArrowLeft size={14}/></button>Page {page}<button disabled={page*25>=total} onClick={()=>setPage(p=>p+1)} aria-label="Next page"><ArrowRight size={14}/></button></footer></div>}
 <dialog aria-labelledby="record-heading" ref={dialog} onClose={()=>{setAction('');setSelected(null);}}><div className="dialogHead"><small>{selected?.key||labels[kind]}</small><button aria-label="Close dialog" onClick={close}><X size={16}/></button></div><h2 id="record-heading">{action==='create'?'Create record':selected?.title}</h2>
 {selected&&<><Badge text={selected.state}/><p>Revision {selected.revision}</p></>}
 {action?<form onSubmit={submit} key={action}>{action!=='create'&&<h3>{human(action)}</h3>}<Fields names={fieldNames} project={project} kind={kind} initial={action==='revise'?selected?.data:preset}/>{formError&&<p role="alert">{formError}</p>}<button className="primary" disabled={busy}>{busy?'Saving…':action==='create'?'Create record':human(action)}</button></form>:
 selected&&<><div className="actionRow">{available.map(([a])=><button key={a} onClick={()=>{setPreset(undefined);setAction(a);}}>{human(a)}</button>)}</div>{kind==='automation'&&<RunResults key={selected.id} project={project} run={selected} canEdit={writers.mappings.some(r=>roles.includes(r))} onAccept={externalName=>{setPreset({externalName});setAction('accept');}}/>}<dl>{Object.entries(selected.data).map(([k,v])=><div key={k}><dt>{human(k)}</dt><dd>{typeof v==='object'?<pre>{JSON.stringify(v,null,2)}</pre>:String(v)}</dd></div>)}</dl>
 {!!selected.outgoing?.length&&<><h3>Trace links</h3>{selected.outgoing.map((l:any)=><p key={l.targetId+l.targetRevision}>{l.target.key} · {l.target.title} · v{l.targetRevision}</p>)}</>}
 <h3>Version history</h3>{selected.versions?.map(v=><details key={v.revision}><summary>v{v.revision} · {v.action} · {format(new Date(v.createdAt),'PPp')}</summary><pre>{JSON.stringify({actor:v.actorId,state:v.state,data:v.data},null,2)}</pre></details>)}</>}</dialog></>;
}
export function Badge({text}:{text:string}){return <span className={'badge '+(['Blocked','Failed','Critical'].includes(text)?'bad':['Passed','Approved','Eligible','Published','Active'].includes(text)?'good':'neutral')}>{text}</span>;}
