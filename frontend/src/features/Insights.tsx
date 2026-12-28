'use client';
import { useState,useEffect } from 'react';
import { api } from '../services/api';
import { Badge } from '../components/Status';
export function Insights({project,view}:{project:string,view:string}){
 const base='projects/'+project+'/';
 const [result,setResult]=useState<any>(null),[release,choose]=useState(''),[error,setError]=useState(''),[tick,reload]=useState(0);
 const analytic=['trace','reports','gates'].includes(view);
 useEffect(()=>{let live=true;setResult(null);setError('');
 api(base+(analytic?'summary'+(release?'?release='+release:''):view)).then(d=>live&&setResult(d)).catch(e=>live&&setError(e.message));return()=>{live=false;};},[base,view,release,tick,analytic]);
 async function mark(id?:string){try{await api(base+'notifications/read',id?{id}:{});reload(t=>t+1);}catch(e){setError((e as Error).message);}}
 if(error)return <p role="alert">{error} <button onClick={()=>reload(t=>t+1)}>Retry</button></p>;
 if(!result)return <p role="status">Loading…</p>;
 if(!analytic)return <div className="panel">{view==='notifications'&&result.some((n:any)=>!n.read)&&<button onClick={()=>mark()}>Mark all read</button>}{!result.length?<p className="empty">{view==='impact'?'No linked case revisions need review.':view==='notifications'?'Your inbox is empty.':'No events recorded.'}</p>:result.map((r:any)=><article key={r.id||r.caseId+r.reason}><strong>{r.action||r.text||r.title}</strong><small>{r.actor?.name} {r.target} {r.createdAt&&new Date(r.createdAt).toLocaleString()} {r.reason}</small>{view==='notifications'&&!r.read&&<button onClick={()=>mark(r.id)}>Mark read</button>}</article>)}</div>;
 const report=result.report;
 return <><div className="tools"><label>Release candidate<select value={release||result.selected||''} onChange={e=>choose(e.target.value)}>{result.releases.map((r:any)=><option value={r.id} key={r.id}>{r.key} · {r.title}</option>)}</select></label>{report&&<a className="button" href={'/api/v1/'+base+'reports/summary.csv?release='+result.selected}>Export summary</a>}</div>
 {!report?<p className="empty">Freeze a release baseline to see its evidence.</p>:<><div className="metrics">{[['Readiness',report.readiness],['Pass rate',pct(report.metrics.passRate)],['Accounted slots',report.metrics.accounted+' / '+report.metrics.total],['Open critical',report.metrics.critical]].map(([label,value])=><div key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>
 {view==='trace'?<div className="panel" role="region" aria-label="Evidence table" tabIndex={0}><table><thead><tr><th>Requirement</th><th>Design coverage</th><th>Execution</th><th>Verification</th></tr></thead><tbody>{report.rows.map((r:any)=><tr key={r.id}><td><small>{r.key}</small>{r.title}</td><td>{r.design?'Linked':'Uncovered'}</td><td>{r.executed?'Executed':'Unexecuted'}</td><td><Badge text={r.status}/></td></tr>)}</tbody></table></div>:
 <div className="panel" role="region" aria-label="Evidence table" tabIndex={0}><h2>Gate evidence</h2><table><thead><tr><th>Check</th><th>Observed</th><th>Threshold</th><th>Result</th></tr></thead><tbody>{report.gates.map((g:any)=><tr key={g.key}><td><small>{g.key}</small>{g.label}</td><td>{g.actual===null?'N/A':Number(g.actual.toFixed(2))}</td><td>{g.threshold}</td><td><Badge text={g.result==='PASS'?'Passed':g.result==='FAIL'?'Failed':'Unknown'}/></td></tr>)}</tbody></table></div>}</>}</>;
}
function pct(n:number|null){return n===null?'N/A':n.toFixed(2)+'%';}

