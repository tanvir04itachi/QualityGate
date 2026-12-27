import assert from 'node:assert/strict';
const base='http://127.0.0.1:4000/api/v1';
const anonymous=await fetch(base+'/me');assert.equal(anonymous.status,401);
const origin=await fetch(base+'/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});assert.equal(origin.status,403);
const ready=await fetch(base+'/health/ready');assert.deepEqual(await ready.json(),{status:'ready'});assert.equal(ready.headers.get('x-content-type-options'),'nosniff');console.log('PASS · anonymous session boundary, Origin requirement and minimal readiness output.');

