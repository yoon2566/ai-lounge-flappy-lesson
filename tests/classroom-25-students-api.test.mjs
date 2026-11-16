// Disposable local Worker/D1 API only. No browser, production write or AI call.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';import {createRequire} from 'node:module';
import {makeCloudPasswordHash} from '../src/classroom/classroom-cloud.mjs';
const root=path.resolve(import.meta.dirname,'..'),require=createRequire(import.meta.url);
const {Miniflare,convertV4MiniflareOptions}=require(path.join(process.env.APPDATA,'npm/node_modules/wrangler/node_modules/miniflare'));
const release=path.join(root,'output/full-fix-20261113'),config=JSON.parse(fs.readFileSync(path.join(release,'wrangler.json'))),manifest=JSON.parse(fs.readFileSync(path.join(release,'manifest.json')));
const worker=path.join(release,'modules/worker.js'),workerHash=createHash('sha256').update(fs.readFileSync(worker)).digest('hex'),packageManifestSha256=createHash('sha256').update(fs.readFileSync(path.join(release,'manifest.json'))).digest('hex');assert.equal(workerHash,manifest.hashes['modules/worker.js']);
const blocked=[],checks=[],timings=[];
const mf=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',port:0,cf:false,workers:[{
 name:config.name,modules:true,scriptPath:worker,compatibilityDate:config.compatibility_date,
 assets:{directory:path.join(release,'assets'),binding:'ASSETS',routerConfig:{has_user_worker:true},run_worker_first:config.assets.run_worker_first,assetConfig:{html_handling:'none',not_found_handling:'none'}},
 d1Databases:{CLASSROOM_DB:'local-25-classroom',ARTWORK_DB:'local-25-artwork',FLAPPY_RANKINGS:'local-25-rankings'},
 r2Buckets:{LESSON_IMAGE_BUCKET:'local-25-images'},kvNamespaces:{LESSON_IMAGES:'local-25-image-kv'},
 durableObjects:{CLASSROOM_EVENTS:{className:'ClassroomEvents',useSQLite:true}},
 bindings:{TEACHER_PASSWORD_HASH:await makeCloudPasswordHash('local-test-only-25-students')},
 outboundService:request=>{blocked.push(new URL(request.url).origin);return new Response('External requests disabled',{status:403})}
}]}));
const pass=name=>{checks.push(name);console.log('PASS '+name)};
try{
 const origin=(await mf.ready).origin;assert.equal(new URL(origin).hostname,'127.0.0.1');
 const db=await mf.getD1Database('CLASSROOM_DB'),publicDB=await mf.getD1Database('ARTWORK_DB');
 for(const [database,files]of [[db,['src/classroom/classroom-schema.sql']],[publicDB,['src/board-schema.sql','src/classroom/classroom-board-public-sync-schema.sql']]])for(const file of files){const sql=fs.readFileSync(path.join(root,file),'utf8').replace(/^--.*$/gm,'');for(const statement of sql.split(';').map(s=>s.trim()).filter(Boolean))await database.prepare(statement).run()}
 async function request(route,{method='GET',body,cookie}={}){
  const url=new URL(route,origin);assert.equal(url.origin,origin);const started=performance.now();
  const response=await fetch(url,{method,headers:{Origin:origin,...(body?{'Content-Type':'application/json'}:{}),...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const data=await response.json();return {status:response.status,data,cookie:response.headers.get('set-cookie')?.split(';')[0],ms:performance.now()-started};
 }
 async function batch(name,fn){const results=await Promise.all(Array.from({length:25},(_,i)=>fn(i)));const sorted=results.map(r=>r.ms).sort((a,b)=>a-b);timings.push({name,count:results.length,statusCounts:Object.fromEntries([...new Set(results.map(r=>r.status))].map(status=>[status,results.filter(r=>r.status===status).length])),p95ms:Math.round(sorted[23]),maxMs:Math.round(sorted.at(-1))});return results}
 const login=await request('/api/classroom/login',{method:'POST',body:{password:'local-test-only-25-students'}});assert.equal(login.status,200);assert.ok(login.cookie);
 const created=await request('/api/classroom',{method:'POST',cookie:login.cookie,body:{name:'TEST_LOCAL_25_STUDENTS_API',boardVisibility:'class'}});assert.equal(created.status,201);const room=created.data.code;assert.match(room,/^\d{6}$/);
 const students=Array.from({length:25},(_,i)=>({number:i+1,workKey:randomBytes(16).toString('hex'),editSecret:randomBytes(32).toString('hex')}));
 const sessions=await batch('25 independent ownership sessions',()=>request('/api/board/session?room='+room,{method:'POST',body:{}}));
 sessions.forEach((r,i)=>{assert.equal(r.status,200);assert.equal(r.data.registered,false);assert.ok(r.cookie);students[i].cookie=r.cookie});assert.equal(new Set(students.map(s=>s.cookie)).size,25);pass('25 separate student ownership cookies issued by the local Worker');
 const game=(i,revision)=>'<!doctype html><html><head><meta charset="utf-8"><title>Local student '+(i+1)+'</title></head><body><canvas></canvas><script>window.localFixture={student:'+(i+1)+',revision:'+revision+'};</script><p>UNIQUE_STUDENT_'+String(i+1).padStart(2,'0')+'_REV_'+revision+'</p></body></html>';
 const payload=(i,revision)=>({author:'로컬학생'+String(i+1).padStart(2,'0'),title:'LOCAL25_'+String(i+1).padStart(2,'0')+'_v'+revision,html:game(i,revision)});
 const published=await batch('25 concurrent first posts',i=>request('/api/board?room='+room,{method:'POST',cookie:students[i].cookie,body:{...payload(i,1),workKey:students[i].workKey,editSecret:students[i].editSecret}}));
 published.forEach((r,i)=>{assert.equal(r.status,201,JSON.stringify({student:i+1,status:r.status,error:r.data.error}));assert.equal(r.data.item.revision,1);students[i].id=r.data.item.id});assert.equal(new Set(students.map(s=>s.id)).size,25);pass('25 simultaneous posts produce 25 distinct works without omissions or duplicates');
 const updated=await batch('25 concurrent own updates',i=>request('/api/board/'+students[i].id+'?room='+room,{method:'PATCH',cookie:students[i].cookie,body:{...payload(i,2),editSecret:students[i].editSecret,expectedRevision:1}}));
 updated.forEach((r,i)=>{assert.equal(r.status,200,JSON.stringify({student:i+1,status:r.status,error:r.data.error}));assert.equal(r.data.item.id,students[i].id);assert.equal(r.data.item.revision,2)});pass('25 simultaneous own updates keep each work ID and advance only its own revision');
 async function verifyAll(name){const responses=await batch(name,i=>request('/api/board/'+students[i].id+'?room='+room));responses.forEach((r,i)=>{assert.equal(r.status,200);assert.equal(r.data.item.revision,2);for(const [key,value]of Object.entries(payload(i,2)))assert.equal(r.data.item[key],value,'Student '+(i+1)+' '+key);assert.ok(!('editSecret'in r.data.item));assert.ok(!('edit_secret_hash'in r.data.item))});}
 await verifyAll('25 concurrent readbacks');pass('Every readback exactly matches its author, title and unique updated HTML');
 const wrongOwner=await batch('25 cross-owner overwrite attempts',i=>{const target=(i+1)%25;return request('/api/board/'+students[target].id+'?room='+room,{method:'PATCH',cookie:students[i].cookie,body:{...payload(i,3),editSecret:students[target].editSecret,expectedRevision:2}})});
 wrongOwner.forEach(r=>assert.equal(r.status,403));pass('25 cross-owner writes rejected even when the target edit secret is supplied');
 const wrongSecret=await batch('25 wrong-secret overwrite attempts',i=>request('/api/board/'+students[i].id+'?room='+room,{method:'PATCH',cookie:students[i].cookie,body:{...payload(i,3),editSecret:students[(i+1)%25].editSecret,expectedRevision:2}}));wrongSecret.forEach(r=>assert.equal(r.status,403));pass('25 wrong edit secrets rejected despite the correct browser ownership cookie');
 const stale=await batch('25 stale-revision overwrites',i=>request('/api/board/'+students[i].id+'?room='+room,{method:'PATCH',cookie:students[i].cookie,body:{...payload(i,3),editSecret:students[i].editSecret,expectedRevision:1}}));stale.forEach(r=>{assert.equal(r.status,409);assert.equal(r.data.code,'WORK_CONFLICT')});pass('25 stale updates rejected with WORK_CONFLICT');
 const repeated=await batch('25 identical update retries',i=>request('/api/board/'+students[i].id+'?room='+room,{method:'PATCH',cookie:students[i].cookie,body:{...payload(i,2),editSecret:students[i].editSecret,expectedRevision:1}}));repeated.forEach(r=>{assert.equal(r.status,200);assert.equal(r.data.duplicate,true);assert.equal(r.data.item.revision,2)});pass('25 identical retries are idempotent and do not create extra revisions');
 await verifyAll('25 readbacks after rejected writes');
 const listed=[];let cursor=null;do{const page=await request('/api/board?room='+room+(cursor?'&cursor='+encodeURIComponent(cursor):''));assert.equal(page.status,200);listed.push(...page.data.items);cursor=page.data.nextCursor}while(cursor);
 assert.equal(listed.length,25);assert.equal(new Set(listed.map(r=>r.id)).size,25);assert.deepEqual(listed.map(r=>r.id).sort(),students.map(s=>s.id).sort());
 const counts=await db.prepare('SELECT (SELECT COUNT(*) FROM classroom_works WHERE room_code=?1) AS works,(SELECT COUNT(*) FROM classroom_board_owners WHERE room_code=?1) AS owners,(SELECT COUNT(*) FROM classroom_works WHERE room_code=?1 AND revision=2 AND deleted_at IS NULL) AS unchanged_updated_works').bind(room).first();assert.deepEqual(counts,{works:25,owners:25,unchanged_updated_works:25});assert.equal((await publicDB.prepare('SELECT COUNT(*) AS n FROM works').first()).n,0);assert.deepEqual(blocked,[]);pass('Final paginated list/D1 contain all 25 unchanged owned works; private class remains absent from public board');
 const report={checkedAt:new Date().toISOString(),scope:'Local Miniflare Worker + disposable D1/API. No browser/physical devices/production writes/AI calls.',preparedVersion:'110a2f9d-37ca-4908-a470-9182994ec903',preparedPackage:'31_2차_플래피버드수업/output/full-fix-20261113',packageManifestSha256,workerSha256:workerHash,students:25,checks,timings,counts,productionWrites:0,paidAICalls:0,browserControl:false,externalRequests:blocked.length,limitations:['This tests isolated API concurrency, not 25 classroom devices or simultaneous paid AI generation.','This scenario uses class-only visibility; public cross-database publishing is covered by separate existing tests.']};
 fs.writeFileSync(path.resolve(root,'../outputs/full-fix-20261113/flappy-local-25-students-api.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:checks.length,students:25,counts,productionWrites:0,paidAICalls:0,browserControl:false}));
}finally{await mf.dispose()}
