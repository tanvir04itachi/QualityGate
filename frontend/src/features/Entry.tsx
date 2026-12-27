'use client';
import { useState } from 'react';
import { ArrowRight,ShieldCheck,GitPullRequest,Layers3,ClipboardCheck } from 'lucide-react';
import { api } from '../services/api';
import { roleNames } from './config';
export function Entry({onLogin}:{onLogin:()=>Promise<void>}){
 const [demo,showDemo]=useState(false),[mode,select]=useState('login'),[busy,work]=useState(false),[error,fail]=useState('');
 async function run(path:string,body:unknown){work(true);fail('');try{await api(path,body);if(path.endsWith('accept')||path.endsWith('reset'))select('login');else if(path.endsWith('request')){select('reset');fail('Contact your workspace administrator for a single-use reset token.');}else await onLogin();}catch(e){fail((e as Error).message);}finally{work(false);}}
 return <main className="entry"><div className="intro"><div className="brand"><ShieldCheck/> QualityGate</div><div className="introcopy"><div className="emblem"><GitPullRequest size={40}/></div><h1>Release readiness,<br/>backed by evidence.</h1><p>Trace requirements from the first test case through the final release decision.</p></div><div className="introfoot"><Layers3 size={17}/> Requirements <span/> <ClipboardCheck size={17}/> Verification <span/><ShieldCheck size={17}/> Approval</div></div>
 <section className="entrycard"><h2>{demo?'Explore a demo workspace':mode==='login'?'Sign in to your workspace':mode==='bootstrap'?'Set up the first owner':mode==='request'?'Recover your account':mode==='reset'?'Reset your password':'Accept an invitation'}</h2>
 {demo?<><p>Choose a fictional team member to open an isolated project.</p><div className="roles">{['QA','DEV','QL','RM','PM'].map(role=><button key={role} disabled={busy} onClick={()=>run('demo/sessions',{role})}>{roleNames[role]}<ArrowRight size={16}/></button>)}</div></>:
 <form onSubmit={e=>{e.preventDefault();run(mode==='invite'?'auth/invitations/accept':['request','reset'].includes(mode)?'auth/recovery/'+mode:'auth/'+mode,Object.fromEntries(new FormData(e.currentTarget)));}}>
 {mode==='bootstrap'&&<><label>Setup key<input name="key" required type="password"/></label><label>Display name<input name="name" required/></label><label>Organization<input name="organization" required/></label></>}
 {['reset','invite'].includes(mode)?<label>{mode==='invite'?'Invitation token':'Reset token'}<input name="token" required/></label>:<label>Email address<input name="email" type="email" required autoComplete="username"/></label>}
 {mode!=='request'&&<label>Password<input name="password" type="password" required autoComplete={mode==='login'?'current-password':'new-password'}/></label>}
 <button disabled={busy} className="primary">{busy?'Please wait…':mode==='login'?'Sign in':mode==='invite'?'Accept invitation':mode==='request'?'Request recovery':mode==='reset'?'Reset password':'Create owner'}<ArrowRight size={16}/></button></form>}
 {error&&<p role="alert">{error}</p>}<button className="wide" disabled={busy} onClick={()=>{showDemo(!demo);select('login');fail('');}}>{demo?'Back to sign in':'Explore fictional demo'}</button>
 {!demo&&<div className="entrylinks">{[['login','Sign in'],['invite','Redeem invitation'],['bootstrap','First-time setup'],['request','Forgot password?']].filter(([v])=>mode!==v).map(([v,t])=><button key={v} onClick={()=>{select(v);fail('');}}>{t}</button>)}</div>}</section></main>;
}
