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

  const teacherURL=t.url(),slow=await tc.newPage();let release;const gate=new Promise(resolve=>release=resolve);
  await slow.route(origin+'/api/classroom/'+room,async route=>{await gate;await route.continue()});
  await slow.goto(teacherURL,{waitUntil:'domcontentloaded'});
  await slow.getByText('수업에 연결하고 있어요',{exact:true}).waitFor();assert.equal(await slow.getByText('선생님 로그인이 만료됐어요',{exact:true}).count(),0);assert.equal(await slow.locator('.classroom-reauth').count(),0);assert.equal(await slow.evaluate(()=>classroom.loaded),false);
  await slow.screenshot({path:path.join(out,'teacher-connecting.png')});release();await slow.waitForFunction(()=>classroom.loaded&&classroom.isTeacher);pass('Delayed first teacher response shows connecting only, then authenticates without expiry flash');
  const unauth=await context(),fresh=await unauth.newPage();await fresh.goto(teacherURL);await fresh.waitForFunction(()=>classroom.loaded);await fresh.getByText('선생님 로그인이 필요해요',{exact:true}).waitFor();assert.equal(await fresh.getByText('선생님 로그인이 만료됐어요',{exact:true}).count(),0);pass('First response without a session says login required, not expired');
  await slow.evaluate(()=>{state.sharing={author:'보존할 이름',title:'보존할 제목'};go(5);save()});await flush(slow);const expected=await readState(slow);
  await classroom.prepare('UPDATE classroom_sessions SET expires_at=?1').bind(Date.now()-1000).run();await slow.evaluate(async()=>receiveClassroomState(await(await fetch('/api/classroom/'+classroom.room)).json()));
  await slow.getByText('선생님 로그인이 만료됐어요',{exact:true}).waitFor();assert.deepEqual(await readState(slow),expected);assert.equal(slow.url(),teacherURL);pass('Previously verified teacher losing permission sees expiry while page and work remain intact');
  const rejected=await unauth.newPage();await rejected.route(origin+'/api/classroom/'+room,route=>route.fulfill({status:401,json:{error:'로그인이 만료됐어요'}}));await rejected.goto(teacherURL);await rejected.getByText('선생님 로그인이 만료됐어요',{exact:true}).waitFor();pass('Explicit 401 shows expiry without discarding the lesson');
  assert.deepEqual(errors,[]);assert.deepEqual(externalRequests,[]);fs.writeFileSync(path.join(out,'auth-state-results.json'),JSON.stringify({results,productionWrites:0,fileNavigation:false},null,2));
}finally{if(browser)await browser.close();await mf.dispose()}
console.log(JSON.stringify({passed:results.length}));
