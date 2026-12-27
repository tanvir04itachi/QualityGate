import {performance} from 'node:perf_hooks';
const base=process.env.API_ORIGIN||'http://127.0.0.1:4000';
if(!['127.0.0.1','localhost'].includes(new URL(base).hostname))throw Error('Use the local API.');
const times=[];
for(let i=0;i<26;i++){const start=performance.now();const r=await fetch(base+'/api/v1/health/ready');if(!r.ok)throw Error('Readiness probe failed');await r.text();if(i)times.push(performance.now()-start);}
times.sort((a,b)=>a-b);console.log(JSON.stringify({scope:'local database readiness only',requests:times.length,p50ms:times[12],p95ms:times[23]}));

