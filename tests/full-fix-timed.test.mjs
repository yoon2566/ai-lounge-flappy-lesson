// Local Chrome + disposable Miniflare only. AI responses are fixtures; paid APIs are blocked.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {makeCloudPasswordHash} from '../src/classroom/classroom-cloud.mjs';
const root=process.cwd(),results=[],metrics=[];
const pass=name=>{results.push(name);console.log('PASS '+name)};
const FAILURE='이 컴퓨터에 저장하지 못했어요. 새로고침하지 말고 게시판에 올리거나 파일로 내려받으세요.';
const BIG='flappy-image-course-20261025-v1:room:';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE_PATH||'C:/Users/User/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const {Miniflare,convertV4MiniflareOptions}=require(process.env.MINIFLARE_MODULE_PATH||path.join(process.env.APPDATA,'npm/node_modules/wrangler/node_modules/miniflare'));
const release=path.resolve(root,process.env.SAVE_FIX_RELEASE||'output/save-fix-20261113');
const out=path.resolve(root,'.build/save-fix-check');fs.mkdirSync(out,{recursive:true});
const cfg=JSON.parse(fs.readFileSync(path.join(release,'wrangler.json'),'utf8'));
const errors=[],externalRequests=[],NOTE='이 기기에 저장할 자리가 부족해요. 새로고침하면 고치기가 안 될 수 있어요.';
const mf=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',port:0,cf:false,workers:[{
  name:cfg.name,modules:true,scriptPath:path.join(release,'modules/worker.js'),compatibilityDate:cfg.compatibility_date,
  assets:{directory:path.join(release,'assets'),binding:'ASSETS',routerConfig:{has_user_worker:true},run_worker_first:cfg.assets.run_worker_first,assetConfig:{html_handling:'none',not_found_handling:'none'}},
  d1Databases:{CLASSROOM_DB:'sc-classroom-local',ARTWORK_DB:'sc-artwork-local',FLAPPY_RANKINGS:'sc-rankings-local'},
  r2Buckets:{LESSON_IMAGE_BUCKET:'sc-images-local'},kvNamespaces:{LESSON_IMAGES:'sc-legacy-local'},
  durableObjects:{CLASSROOM_EVENTS:{className:'ClassroomEvents',useSQLite:true}},
  bindings:{TEACHER_PASSWORD_HASH:await makeCloudPasswordHash('local-classroom-test-only')},
  outboundService:request=>{externalRequests.push(request.url);return new Response('External requests disabled',{status:403})}
}]}));
let browser;
try{
  const origin=(await mf.ready).origin;assert.equal(new URL(origin).hostname,'127.0.0.1');
  const classroom=await mf.getD1Database('CLASSROOM_DB'),artwork=await mf.getD1Database('ARTWORK_DB');
  for(const [db,names]of [[classroom,['src/classroom/classroom-schema.sql','src/error-report-schema.sql']],[artwork,['src/board-schema.sql','src/classroom/classroom-board-public-sync-schema.sql']]])
    for(const name of names){const sql=fs.readFileSync(path.join(root,name),'utf8').replace(/^--.*$/gm,'');for(const statement of sql.split(';').map(s=>s.trim()).filter(Boolean))await db.prepare(statement).run();}
  await artwork.prepare('CREATE TABLE IF NOT EXISTS board_work_hearts(work_id TEXT NOT NULL,client_hash TEXT NOT NULL,PRIMARY KEY(work_id,client_hash)) WITHOUT ROWID').run();
  browser=await chromium.launch({headless:true,channel:'chrome'});
  async function context(){
    const c=await browser.newContext({viewport:{width:1440,height:900}});
    await c.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin===origin||['data:','blob:'].includes(url.protocol))return route.continue();externalRequests.push(url.href);return route.abort();});
    c.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));return c;
  }
  const tc=await context(),t=await tc.newPage();
  await t.goto(origin);await t.getByRole('button',{name:'선생님',exact:true}).click();
  await t.getByLabel('비밀번호',{exact:true}).fill('local-classroom-test-only');await t.locator('#teacher-form button[type=submit]').click();await t.waitForURL('**/classes');
  await t.locator('#create-open').click();await t.getByLabel('수업 제목',{exact:true}).fill('저장 공간 수업');await t.locator('#create-form button[type=submit]').click();
  await t.locator('.class-card').filter({hasText:'저장 공간 수업'}).first().getByRole('button',{name:/선생님으로 입장/}).click();await t.waitForURL('**/lesson?room=*&role=teacher');
  const room=new URL(t.url()).searchParams.get('room'),studentURL=new URL('/lesson?room='+room,origin).href;assert.match(room,/^\d{6}$/);
  await t.evaluate(async room=>{for(const change of [{maxPage:25},{screenLock:false}]){const r=await fetch('/api/classroom/'+room,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(change)});if(!r.ok)throw Error(await r.text())}},room);
  async function student(c=undefined){c ||= await context();const p=await c.newPage();await p.goto(studentURL);await p.evaluate(()=>courseReady);await p.waitForFunction(()=>classroom.loaded&&classroom.openPages.length===25);return p;}
  const flush=p=>p.evaluate(()=>courseStorage.flush());
  const reload=async p=>{await p.reload();await p.evaluate(()=>courseReady);await p.waitForFunction(()=>classroom.loaded)};
  const readState=p=>p.evaluate(()=>({page:state.page,gameHTML:state.gameHTML,assets:state.assets,sharing:state.sharing,urls:state.urls}));
  const fillNearQuota=p=>p.evaluate(()=>{
    localStorage.removeItem('save-fix-quota-fixture');let low=0,high=6*1024*1024;
    while(high-low>1){const n=Math.floor((low+high)/2);try{localStorage.setItem('save-fix-quota-fixture','x'.repeat(n));low=n}catch{high=n}}
    localStorage.setItem('save-fix-quota-fixture','x'.repeat(Math.max(0,low-8000)));
    return Object.entries(localStorage).reduce((sum,[k,v])=>sum+k.length+v.length,0);
  });

  const s=await student();await t.setViewportSize({width:800,height:1280});
  assert.equal(await t.locator('#classroom-timer-start').count(),0);
  for(const value of [null,0,1,240,241]){const r=await t.evaluate(async value=>{const r=await fetch('/api/classroom/'+classroom.room,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({screenLockMinutes:value})});return r.status},value);assert.equal(r,410)}
  pass('Automatic lock UI removed; all legacy reservation requests rejected without mutation');
  // Keep the page and draft when the teacher hides the current page.
  await s.evaluate(()=>go(4));await t.evaluate(()=>changeClassroomPages({page:5,open:false}));await s.waitForFunction(()=>classroom.waiting);assert.equal(await s.evaluate(()=>state.page),4);await s.getByRole('button',{name:'4쪽으로 이동',exact:true}).click();assert.equal(await s.evaluate(()=>state.page),3);
  await t.evaluate(()=>changeClassroomPages({page:5,open:true}));
  for(const offset of [-60000,60000]){
    const at=Date.now()+offset;await classroom.prepare('UPDATE classrooms SET screen_lock_at=?1 WHERE code=?2').bind(at,room).run();
    const state=await(await fetch(origin+'/api/classroom/'+room)).json();assert.equal(state.screenLockAt,null);assert.equal(state.screenLocked,false);
    await s.evaluate(at=>receiveClassroomState({...classroom,screenLocked:false,screenLockAt:at,serverNow:Date.now(),revision:classroom.revision}),at);
    await s.waitForTimeout(1100);assert.equal(await s.evaluate(()=>classroom.screenLocked),false);
  }
  const source=fs.readFileSync('src/classroom/classroom-events.mjs','utf8').replace("import {DurableObject} from 'cloudflare:workers';","class DurableObject {constructor(ctx,env){this.ctx=ctx;this.env=env}}");
  const {ClassroomEvents}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  globalThis.WebSocketRequestResponsePair=class {};
  const events=new ClassroomEvents({setWebSocketAutoResponse(){},getWebSockets(){return []},storage:new Proxy({},{get(){throw Error('Legacy alarm touched storage')}})},{CLASSROOM_DB:{prepare(){throw Error('Legacy alarm touched DB')}}});
  await events.alarm();await events.publish({code:room,screenLockAt:Date.now()-1000,screenLocked:false,revision:99});
  pass('Expired and future DB reservations, legacy client timestamps and Durable Object alarms cannot lock');
  // Thirty students on one school IP fit; deliberate excess stops before AI.
  const ai=async()=>{const r=await mf.dispatchFetch(origin+'/api/chat?room='+room,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.15'},body:JSON.stringify({messages:[]})});return r.status};
  const first=await Promise.all(Array.from({length:30},ai));assert.deepEqual(first,Array(30).fill(400));let blocked=false;for(let i=0;i<181;i++){if(await ai()===429){blocked=true;break}}assert.equal(blocked,true);pass('Thirty classroom clients accepted; burst exceeds room budget and returns 429 without paid calls');
  await t.getByRole('button',{name:'전체 화면 잠금',exact:true}).click();await s.waitForFunction(()=>classroom.screenLocked);await s.locator('#classroom-screen-overlay[open]').waitFor();
  const stored=await classroom.prepare('SELECT screen_locked,screen_lock_at FROM classrooms WHERE code=?1').bind(room).first();assert.equal(stored.screen_locked,1);assert.equal(stored.screen_lock_at,null);
  await t.getByRole('button',{name:'전체 화면 해제',exact:true}).click();await s.waitForFunction(()=>!classroom.screenLocked);pass('Manual lock persists, pushes student overlay, manual unlock clears it');
  await t.evaluate(()=>{state.sharing={author:'만료보존',title:'작업보존'};go(5);save()});await flush(t);const before=await readState(t),teacherUrl=t.url();
  await classroom.prepare('UPDATE classroom_sessions SET expires_at=?1').bind(Date.now()-1000).run();
  await t.evaluate(async()=>receiveClassroomState(await(await fetch('/api/classroom/'+classroom.room)).json()));await t.locator('.classroom-reauth').waitFor();assert.equal(t.url(),teacherUrl);assert.deepEqual(await readState(t),before);assert.equal(await t.locator('.classroom-reauth').getAttribute('target'),'_blank');pass('Teacher session expiry leaves page and draft intact with separate-window login');
  assert.deepEqual(errors,[]);assert.deepEqual(externalRequests,[]);
  fs.writeFileSync(path.join(out,'timed-lock-results.json'),JSON.stringify({results,productionWrites:0,legacyAlarmsIgnored:true},null,2));
}finally{if(browser)await browser.close();await mf.dispose();}
console.log(JSON.stringify({passed:results.length}));

