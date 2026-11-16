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
  const s=await student();
  // A real decodable 1536x864 image, deliberately difficult to compress.
  const large=await s.evaluate(()=>{
    const c=document.createElement('canvas');c.width=1536;c.height=864;const ctx=c.getContext('2d'),d=ctx.createImageData(c.width,c.height);let seed=31;
    for(let i=0;i<d.data.length;i+=4){seed=(Math.imul(seed,1664525)+1013904223)>>>0;d.data[i]=seed&255;d.data[i+1]=(seed>>>8)&255;d.data[i+2]=(seed>>>16)&255;d.data[i+3]=255}ctx.putImageData(d,0,0);return c.toDataURL('image/webp',.95);
  });
  assert.ok(large.length>1000000);metrics.push({imageDataURLChars:large.length,width:1536,height:864});
  const game='<!doctype html><html><body><canvas width="320" height="525"></canvas><script>(async()=>{const ctx=document.querySelector("canvas").getContext("2d");ctx.fillRect(0,0,320,525);const images=await window.FlappyLessonImages.ready;if(images.background)ctx.drawImage(images.background,0,0,320,525)})();</script></body></html>';
  // Confirm the old production code fails atomically with a genuine quota error.
  const bc=await context(),before=await bc.newPage();
  await before.route('**/lesson?room=*',r=>r.fulfill({contentType:'text/html',body:fs.readFileSync(path.join(root,'output/storage-cleanup-20261113/assets/lesson.html'),'utf8')}));
  await before.goto(studentURL);await before.waitForFunction(()=>classroom.loaded);
  await before.evaluate(game=>{state.page=11;setCurrentGame(game)},game);
  const quotaBefore=await fillNearQuota(before);
  const reproduced=await before.evaluate(async large=>{
    const set=Storage.prototype.setItem;let exception;
    Storage.prototype.setItem=function(...args){try{return set.apply(this,args)}catch(e){exception=e.name;throw e}};
    await saveAsset('background',large);state.sharing={author:'새 이름',title:'새 제목'};go(24);
    const saved=JSON.parse(localStorage.getItem(STORE));Storage.prototype.setItem=set;
    return {exception,page:saved.page,background:!!saved.assets.background,sharing:saved.sharing,note:document.getElementById('save-state').textContent};
  },large);
  assert.equal(reproduced.exception,'QuotaExceededError');assert.equal(reproduced.page,11);assert.equal(reproduced.background,false);assert.equal(reproduced.sharing,undefined);metrics.push({baseline:reproduced,localStorageChars:quotaBefore});
  await bc.close();pass('Old release: real QuotaExceededError leaves page 12 / no background / no new name and title');

  // Exercise generation, image creation, apply and publish through actual UI.
  const aiCalls=[];
  await s.route('**/api/chat*',async r=>{
    const body=r.request().postDataJSON();aiCalls.push(body);
    if(body.imageMode)return r.fulfill({json:{type:'image',image:large}});
    const answer=body.purpose==='rules'?'검증용 요청을 적용해 줘.':'```html\n'+game+'\n```';
    return r.fulfill({contentType:'text/event-stream',body:'data: '+JSON.stringify({choices:[{delta:{content:answer},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n'});
  });
  await s.evaluate(()=>editCurrentGame('기본 플래피 게임을 만들어 줘.',11,false));
  await s.getByRole('button',{name:'게임 만들기',exact:true}).click();
  await s.getByRole('button',{name:'확인하고 다음 단계',exact:true}).click();
  await s.waitForFunction(()=>state.gameHTML&&state.page===11);await flush(s);
  await s.getByRole('button',{name:'프롬프트로 바꾸기',exact:true}).click();
  await s.getByRole('button',{name:'AI로 이미지 만들기',exact:true}).click();
  await s.waitForFunction(()=>state.assets.background?.raw?.length>1000000);await flush(s);
  await s.evaluate(()=>go(18));
  await s.getByRole('button',{name:'프롬프트로 바꾸기',exact:true}).click();
  await s.getByRole('button',{name:'수정·재실행',exact:true}).click();
  await s.getByRole('button',{name:'확인하고 다음 단계',exact:true}).click();
  await s.evaluate(()=>go(24));
  await s.getByLabel('이름 또는 닉네임',{exact:true}).fill('로컬 저장 학생');await s.getByLabel('작품 제목',{exact:true}).fill('큰 그림 수업');
  await s.getByRole('button',{name:'게시하기',exact:true}).click();
  await s.getByRole('button',{name:'내 작품 업데이트',exact:true}).waitFor();await flush(s);
  const expected=await readState(s);assert.equal(expected.page,24);assert.ok(expected.assets.background.raw.length>1000000);assert.ok(expected.gameHTML.includes('background'));
  await reload(s);assert.deepEqual(await readState(s),expected);
  const small=await s.evaluate(()=>localStorage.getItem(STORE));assert.ok(small.length<16000);assert.ok(!small.includes('data:image/'));
  assert.ok(aiCalls.some(x=>x.imageMode));pass('New release UI: basic game -> image at page 12 -> apply at page 19 -> publish at page 25 -> reload restores all');
  await s.screenshot({path:path.join(out,'restored-share.png')});
  await s.evaluate(()=>go(11));await s.locator('.studio-picture img').waitFor();assert.equal(await s.locator('.studio-picture img').evaluate(im=>im.complete&&im.naturalWidth===1536),true);
  await s.screenshot({path:path.join(out,'restored-background.png')});
  // Almost-full real localStorage; image write + subsequent typing/navigation.
  const quota=await fillNearQuota(s);await s.evaluate(async large=>{await saveAsset('background',large);go(24)},large);
  await s.getByLabel('이름 또는 닉네임',{exact:true}).fill('거의 꽉 찬 학생');await s.getByLabel('작품 제목',{exact:true}).fill('용량 초과도 복원');await flush(s);
  const filledExpected=await readState(s);await reload(s);assert.deepEqual(await readState(s),filledExpected);
  metrics.push({nearQuotaLocalStorageChars:quota,smallRecordChars:(await s.evaluate(()=>localStorage.getItem(STORE))).length});
  pass('Real localStorage nearly full: large background + page/name/title survive reload, no forced quota stub');

  // Legacy migration keeps complete data and compacts only after IDB commit.
  const legacyContext=await context(),l=await legacyContext.newPage();await l.goto(origin);
  const legacy={page:24,deckVersion:4,gameHTML:game,assets:{background:{raw:large,width:1536,height:864}},urls:{},choices:{},sharing:{author:'이전 학생',title:'이전 작품'},spriteInterval:.4};
  await l.evaluate(({key,legacy})=>localStorage.setItem(key,JSON.stringify(legacy)),{key:BIG+room,legacy});
  await l.goto(studentURL);await l.evaluate(()=>courseReady);await l.waitForFunction(()=>classroom.loaded);
  assert.equal((await readState(l)).assets.background.raw,large);assert.equal((await readState(l)).sharing.title,'이전 작품');
  assert.ok((await l.evaluate(()=>localStorage.getItem(STORE))).length<10000);
  const legacyExpected=await readState(l);await reload(l);assert.deepEqual(await readState(l),legacyExpected);pass('Legacy full JSON: first open restores and migrates, second open restores IDB + small values');

  // IDB unavailable, but old-format fallback has room and restores fully.
  const denied=await context();await denied.addInitScript(()=>Object.defineProperty(globalThis,'indexedDB',{get(){throw new DOMException('Denied','SecurityError')}}));
  const d=await student(denied);await d.evaluate(async({game,large})=>{setCurrentGame(game);await saveAsset('background',large);go(24);state.sharing={author:'대체 학생',title:'옛 방식 저장'};save()},{game,large});await flush(d);
  const fallback=await readState(d);await reload(d);assert.deepEqual(await readState(d),fallback);assert.ok(!(await d.locator('#save-state').textContent()).includes('못했어요'));
  pass('IDB denied: full localStorage fallback saves and restores without browser errors');
  // With IDB denied AND quota exhausted, only the large write fails.
  await fillNearQuota(d);await d.evaluate(async large=>{await saveAsset('background',large);state.gameHTML+='<!--'+large+'-->';go(24)},large);
  await d.getByLabel('이름 또는 닉네임',{exact:true}).fill('작은 값 보존');await d.getByLabel('작품 제목',{exact:true}).fill('그림 저장 실패');await flush(d);
  assert.ok((await d.locator('#save-state').textContent()).startsWith(FAILURE));
  const savedSmall=await d.evaluate(()=>JSON.parse(localStorage.getItem(STORE)));assert.equal(savedSmall.page,24);assert.equal(savedSmall.sharing.author,'작은 값 보존');assert.equal(savedSmall.gameHTML,fallback.gameHTML);assert.ok(savedSmall.assets.background.raw===fallback.assets.background.raw,'Previous fallback image survives');
  await d.screenshot({path:path.join(out,'idb-denied-quota-warning.png')});
  await reload(d);assert.equal((await readState(d)).page,24);assert.equal((await readState(d)).sharing.title,'그림 저장 실패');assert.ok((await d.locator('#save-state').textContent()).startsWith(FAILURE));
  pass('IDB denied + quota: exact existing-slot warning, small values survive reload, missing large data not claimed saved');

  // Abort a real IDB transaction after issuing its write request.
  const f=await student();await f.evaluate(()=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...args){const request=put.apply(this,args);queueMicrotask(()=>this.transaction.abort());return request}});
  await fillNearQuota(f);const immediate=await f.evaluate(async({game,large})=>{setCurrentGame(game);await saveAsset('background',large);state.sharing={author:'트랜잭션 실패',title:'입력 보존'};go(24);await courseStorage.flush();return JSON.parse(localStorage.getItem(STORE))},{game,large});
  assert.equal(immediate.page,24);assert.equal(immediate.sharing.title,'입력 보존');await flush(f);
  assert.ok((await f.locator('#save-state').textContent()).startsWith(FAILURE));assert.equal(await f.evaluate(()=>JSON.parse(localStorage.getItem(STORE)).sharing.title),'입력 보존');
  pass('IDB write failure: small values saved first and failure warning shown');

  // Legacy migration when IDB fails must leave the original whole JSON intact.
  const oldDenied=await context();await oldDenied.addInitScript(()=>Object.defineProperty(globalThis,'indexedDB',{value:undefined}));
  const od=await oldDenied.newPage();await od.goto(origin);await od.evaluate(({key,legacy})=>localStorage.setItem(key,JSON.stringify(legacy)),{key:BIG+room,legacy});await od.goto(studentURL);await od.evaluate(()=>courseReady);await od.waitForFunction(()=>classroom.loaded);
  assert.equal((await readState(od)).assets.background.raw,large);assert.ok((await od.evaluate(()=>localStorage.getItem(STORE))).includes(large));
  pass('Legacy + IDB denied: original full student data retained');

  // Existing cleanup also removes new IDB records, preserving visit/board data.
  const cc=await context(),cp=await cc.newPage();await cp.goto(origin);const codes=['900001','900002','900003','900004'];
  await cp.evaluate(async({codes,BIG,room})=>{
    const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('flappy-image-course-large-v1',1);q.onupgradeneeded=()=>q.result.createObjectStore('courses');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
    await new Promise((resolve,reject)=>{const tx=db.transaction('courses','readwrite');for(const code of codes){localStorage.setItem(BIG+code,'{}');tx.objectStore('courses').put({revision:code,values:{}},BIG+code);localStorage.setItem('flappy-room-'+code+':sherpa-board-work-v1','board')}tx.oncomplete=resolve;tx.onabort=reject});
    db.close();localStorage.setItem('sherpa-room-visits-v1',JSON.stringify(Object.fromEntries(codes.map((code,i)=>[code,100-i]))));
  },{codes,BIG,room});await cp.goto(studentURL);await cp.evaluate(()=>courseReady);await cp.waitForFunction(()=>classroom.loaded);
  await cp.waitForFunction(async()=>{const db=await new Promise(r=>{const q=indexedDB.open('flappy-image-course-large-v1',1);q.onsuccess=()=>r(q.result)});const keys=await new Promise(r=>{const q=db.transaction('courses').objectStore('courses').getAllKeys();q.onsuccess=()=>r(q.result)});db.close();return keys.length===2});
  assert.deepEqual(await cp.evaluate(({codes,BIG})=>codes.map(code=>Boolean(localStorage.getItem(BIG+code))),{codes,BIG}),[true,true,false,false]);
  assert.equal(await cp.evaluate(code=>localStorage.getItem('flappy-room-'+code+':sherpa-board-work-v1'),codes[3]),'board');
  pass('Three-room retention preserved in localStorage and IDB; visit records and board keys retained');

  if(process.env.FULL_FIX_CHECK==='1'){
    await s.evaluate(()=>go(24));const sourceBefore=await s.evaluate(()=>state.gameHTML);
    const pendingDownload=s.waitForEvent('download');await s.getByRole('button',{name:'HTML 다운로드',exact:true}).click();const downloaded=await pendingDownload,offlinePath=path.join(out,'offline-full-game.html');await downloaded.saveAs(offlinePath);
    const offlineHTML=fs.readFileSync(offlinePath,'utf8');assert.ok(offlineHTML.includes('data:image/webp;base64,'));assert.equal(await s.evaluate(()=>state.gameHTML),sourceBefore);
    const imageURLs=await s.evaluate(()=>Object.values(readGameAssets(state.gameHTML)).map(asset=>asset.url));for(const url of imageURLs)assert.ok(!offlineHTML.includes(url));
    const oc=await browser.newContext({offline:true}),op=await oc.newPage(),offlineNetwork=[];op.on('request',request=>{if(request.url().startsWith('http'))offlineNetwork.push(request.url())});await op.goto('file:///'+offlinePath.replaceAll('\\','/'));
    await op.waitForFunction(()=>window.FlappyLessonImages?.images?.background?.complete);assert.ok(await op.evaluate(()=>window.FlappyLessonImages.images.background.naturalWidth>0));assert.equal(await op.locator('canvas').evaluate(c=>c.getContext('2d').getImageData(10,10,1,1).data[3]),255);assert.deepEqual(offlineNetwork,[]);await op.screenshot({path:path.join(out,'offline-full-game.png')});await oc.close();
    const offlineChecks=await s.evaluate(async()=>{const url=Object.values(readGameAssets(state.gameHTML))[0].url;const fixture='<html><head><style>body{background-image:url('+url+')}</style></head><body><img src="'+url+'"><script>const picture="'+url.replaceAll('/','\\/')+'";<'+ '/script></body></html>';const result=await prepareOfflineGameHTML(fixture);let denied=false;try{await prepareOfflineGameHTML(safeGameHTML('<html></html>',{assets:{background:{url:'https://outside.example/image.webp'}}}))}catch{denied=true}return {remaining:result.includes(url)||result.includes(url.replaceAll('/','\\/')),embedded:result.includes('data:image/webp;base64,'),denied}});assert.deepEqual(offlineChecks,{remaining:false,embedded:true,denied:true});
    pass('Actual downloaded HTML embeds lesson images and runs with Chrome network offline; CSS, HTML and JS references replaced, external fetch refused, source preserved');

    // Same browser, same class, two roles: instructor navigation must never
    // touch a student's progress, pictures or submission ownership.
    const same=await tc.newPage();await same.goto(studentURL);await same.evaluate(()=>courseReady);
    await same.waitForFunction(()=>classroom.loaded);
    await same.evaluate(async({game,large})=>{state.gameHTML=safeGameHTML(game);state.assets={background:{raw:large}};state.sharing={author:'학생보존',title:'제목보존'};go(24);await courseStorage.flush();localStorage.setItem('flappy-room-'+classroom.room+':sherpa-board-work-v1','student-owner-marker')},{game,large});
    const expected=await readState(same),studentKey=await same.evaluate(()=>STORE);
    await t.evaluate(async()=>{state.sharing={author:'교사',title:'교사자료'};go(5);await courseStorage.flush()});
    assert.notEqual(await t.evaluate(()=>STORE),studentKey);
    await reload(same);assert.deepEqual(await readState(same),expected);
    assert.equal(await same.evaluate(()=>localStorage.getItem('flappy-room-'+classroom.room+':sherpa-board-work-v1')),'student-owner-marker');
    await t.reload();await t.evaluate(()=>courseReady);assert.equal(await t.evaluate(()=>state.page),5);
    pass('Same-browser teacher/student tabs preserve independent page/game/image/name/title and student ownership');
    const missing=await same.evaluate(async()=>{const r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages:[{role:'user',content:'test'}]})});return r.status});assert.equal(missing,404);
    const denied=await s.evaluate(async()=>{const r=await fetch('/api/classroom/works');return r.status});assert.equal(denied,401);
    pass('No-room AI request rejected before upstream; student management request denied');
    const savedBoard=await s.context().newPage();await savedBoard.goto(origin+'/board?room='+room);await savedBoard.locator('.card').first().click();await savedBoard.locator('#play iframe').waitFor();
    for(const viewport of [{width:1536,height:864},{width:1280,height:800},{width:800,height:1280}]){
      await savedBoard.setViewportSize(viewport);const initial=await savedBoard.locator('#play iframe').elementHandle();await savedBoard.getByRole('button',{name:'크게 보기',exact:true}).click();
      assert(await savedBoard.locator('#viewer').evaluate(d=>d.classList.contains('is-expanded')&&d.getBoundingClientRect().right<=innerWidth));
      assert.equal(await initial.evaluate(f=>f.isConnected),true);await savedBoard.getByRole('button',{name:'원래 크기',exact:true}).click();
    }
    pass('Board large view at PC and both tablet sizes preserves the running iframe');
    const beforeReports=await classroom.prepare('SELECT COUNT(*) n FROM error_reports').first();assert.equal(beforeReports.n,0);
    await d.locator('#save-state .error-report').click();await d.waitForFunction(()=>document.querySelector('#save-state .error-report')?.textContent==='보냈어요');
    assert.equal(await d.locator('#save-state .error-report').isDisabled(),true);
    const report=await classroom.prepare('SELECT * FROM error_reports').first();assert.equal(report.game,'flappy');assert.equal(report.code,'FL-SAVE');assert.equal(report.stage,'save');assert.equal(report.page,25);assert.ok(report.created_at>Date.now()-60000);
    assert.deepEqual(Object.keys(report).sort(),['id','game','code','stage','page','browser','viewport','touch','created_at'].sort());
    const payload={version:1,game:'dino-high',code:'DH-RUNTIME',stage:'runtime',page:12,browser:'chrome',viewport:'tablet',touch:true,reportId:crypto.randomUUID()};
    const submit=async(body,source='https://ai-sherpa-dino-classroom.yoon2566.workers.dev',method='POST')=>mf.dispatchFetch(origin+'/api/error-report',{method,headers:{Origin:source,'Content-Type':'application/json'},...(method==='POST'?{body:JSON.stringify(body)}:{})});
    let response=await submit(payload);assert.equal(response.status,201);assert.equal(response.headers.get('Access-Control-Allow-Origin'),'https://ai-sherpa-dino-classroom.yoon2566.workers.dev');
    response=await submit(payload);assert.equal(response.status,200);assert.equal((await response.json()).duplicate,true);
    assert.equal((await submit({...payload,name:'must never be accepted'})).status,400);
    assert.equal((await submit({...payload,game:'flappy'})).status,400);
    assert.equal((await submit(payload,'https://untrusted.example')).status,403);
    assert.equal((await submit(payload,undefined,'OPTIONS')).status,204);
    assert.equal((await submit(payload,undefined,'GET')).status,405);
    const low={...payload,game:'dino-low',code:'DL-GENERATE',stage:'generate',reportId:crypto.randomUUID()};assert.equal((await submit(low,'https://ai-sherpa-dino-grade1.yoon2566.workers.dev')).status,201);
    assert.equal((await classroom.prepare('SELECT COUNT(*) n FROM error_reports').first()).n,3);
    pass('Error report sends only after explicit click, locks after success, stores metadata only; three exact origins, dedup, invalid fields and untrusted origin verified');
    await s.evaluate(()=>go(24));await s.getByLabel('이름 또는 닉네임',{exact:true}).fill('시발새끼');await s.getByLabel('작품 제목',{exact:true}).fill('보존할 제목');await s.getByRole('button',{name:'내 작품 업데이트',exact:true}).click();
    await s.getByText('이름 또는 닉네임의 표현을 바꿔 주세요. 입력한 내용은 그대로 남아 있어요.',{exact:false}).first().waitFor();
    assert.equal(await s.getByLabel('이름 또는 닉네임',{exact:true}).inputValue(),'시발새끼');assert.equal(await s.getByLabel('작품 제목',{exact:true}).inputValue(),'보존할 제목');
    assert.equal(await s.locator('.share-slide .error-report').count(),1);
    await s.getByLabel('이름 또는 닉네임',{exact:true}).fill('하늘색새');await s.getByRole('button',{name:'내 작품 업데이트',exact:true}).click();await s.getByText('기존 작품을 업데이트했어요.',{exact:true}).waitFor();
    await s.evaluate(()=>{state.sharing={};go(24)});assert.ok(await s.getByLabel('작품 제목',{exact:true}).inputValue());
    await s.getByLabel('작품 제목',{exact:true}).fill('직접 쓴 제목');await s.evaluate(()=>{go(23);go(24)});assert.equal(await s.getByLabel('작품 제목',{exact:true}).inputValue(),'직접 쓴 제목');
    await s.getByLabel('작품 제목',{exact:true}).fill('');await s.evaluate(()=>{go(23);go(24)});assert.equal(await s.getByLabel('작품 제목',{exact:true}).inputValue(),'');
    pass('Board abusive name rejected without clearing inputs, ordinary name accepted; suggested title never replaces user text');

  }
  assert.deepEqual(errors,[]);assert.deepEqual(externalRequests,[]);
  fs.writeFileSync(path.join(out,'save-fix-results.json'),JSON.stringify({results,metrics,errors,externalRequests,release,productionWrites:0},null,2));
}finally{if(browser)await browser.close();await mf.dispose();}
console.log(JSON.stringify({passed:results.length}));
