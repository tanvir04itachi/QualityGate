let refresh:Promise<unknown>|undefined;
export class ApiError extends Error{constructor(public status:number,message:string){super(message);}}
export async function api<T=any>(path:string,body?:unknown,again=true):Promise<T>{
 const method=body===undefined?'GET':'POST';
 const csrf=document.cookie.split('; ').find(c=>c.startsWith('qg_csrf='))?.slice(8)||'';
 const res=await fetch('/api/v1/'+path,{method,cache:'no-store',credentials:'same-origin',headers:{'content-type':'application/json','x-csrf-token':csrf,...(method==='POST'?{'idempotency-key':crypto.randomUUID()}:{})},body:body===undefined?undefined:JSON.stringify(body)});
 if(res.status===401 && again && csrf && path!=='auth/login'){
   refresh??=api('auth/refresh',{},false).finally(()=>{refresh=undefined;});await refresh;return api(path,body,false);
 }
 const data=await res.json().catch(()=>({message:'Service unavailable. Please retry.'}));
 if(!res.ok)throw new ApiError(res.status,data.message||'Request failed.');return data;
}

