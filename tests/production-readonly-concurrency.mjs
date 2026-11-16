import fs from 'node:fs';
import assert from 'node:assert/strict';
const origin='https://ai-lounge-flappy-lesson-20261025.yoon2566.workers.dev',room='646818',started=Date.now();
const reads=await Promise.all(Array.from({length:25},async(_,i)=>{const start=Date.now(),r=await fetch(origin+'/api/classroom/'+room,{cache:'no-store'}),body=await r.json();assert.equal(r.status,200);assert.equal(body.canManage,false);return {student:i+1,status:r.status,ms:Date.now()-start,revision:body.revision,canManage:body.canManage}}));
const patch=await fetch(origin+'/api/classroom/'+room,{method:'PATCH',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({maxPage:1})});assert.equal(patch.status,403);
const manage=await fetch(origin+'/api/classroom/works');assert.equal(manage.status,401);
const after=await(await fetch(origin+'/api/classroom/'+room)).json();assert.equal(after.revision,reads[0].revision);
const result={at:new Date().toISOString(),room,reads,elapsedMs:Date.now()-started,unauthenticatedPatch:patch.status,unauthenticatedManagement:manage.status,revisionUnchanged:true,aiCalls:0,productionWrites:0};
fs.writeFileSync('../outputs/full-fix-20261113/flappy-production-readonly-25.json',JSON.stringify(result,null,2));console.log(JSON.stringify({students:reads.length,elapsedMs:result.elapsedMs,patch:patch.status,management:manage.status,productionWrites:0}));
