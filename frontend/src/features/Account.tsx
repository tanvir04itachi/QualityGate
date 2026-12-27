'use client';
import {useState} from 'react';
import {api} from '../services/api';
export function Account({name,updated,signedOut}:{name:string,updated:()=>Promise<void>,signedOut:()=>void}){
 const [error,setError]=useState('');
 return <div className="accountForms">{error&&<p role="alert">{error}</p>}<form className="panel cardForm" onSubmit={async e=>{e.preventDefault();const value=new FormData(e.currentTarget).get('name');try{await api('me/profile',{name:value});await updated();}catch(e){setError((e as Error).message);}}}><h2>Profile</h2><label>Display name<input name="name" defaultValue={name} required maxLength={160}/></label><button className="primary">Save profile</button></form>
 <form className="panel cardForm" onSubmit={async e=>{e.preventDefault();try{await api('me/password',Object.fromEntries(new FormData(e.currentTarget)));signedOut();}catch(e){setError((e as Error).message);}}}><h2>Change password</h2><label>Current password<input type="password" name="current" autoComplete="current-password" required/></label><label>New password<input type="password" name="password" autoComplete="new-password" minLength={12} maxLength={128} required/></label><button>Change password and sign out</button></form></div>;
}

