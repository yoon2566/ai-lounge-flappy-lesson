// 저장 공간 정리·저장 실패 시 게시 테스트. 로컬 Worker(Miniflare)만 쓰고 운영 서버에는 연결하지 않는다.
// 실행: node tests/storage-cleanup.test.mjs   (브라우저 부분 생략: SKIP_BROWSER=1)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {makeCloudPasswordHash} from '../src/classroom/classroom-cloud.mjs';

const root=process.cwd(),results=[];
const pass=name=>{results.push(name);console.log('PASS '+name)};
const BIG='flappy-image-course-20261025-v1:room:',VISITS='sherpa-room-visits-v1';
const source=fs.readFileSync(path.join(root,'src/classroom/room-storage-cleanup.js'),'utf8');

// 브라우저 localStorage 흉내. failKeys에 든 키(또는 '*')는 setItem이 QuotaExceededError를 던진다.
function fakeStorage(entries={},failKeys=[]){
  const map=new Map(Object.entries(entries));
  return {map,get length(){return map.size},key:i=>[...map.keys()][i]??null,getItem:k=>map.has(k)?map.get(k):null,
    setItem(k,v){if(failKeys.includes('*')||failKeys.includes(k))throw Object.assign(Error('quota'),{name:'QuotaExceededError'});map.set(String(k),String(v))},
    removeItem:k=>{map.delete(k)}};
}
// 실제 파일을 페이지처럼 실행해 입장 시 자동 정리까지 확인한다.
function load(search='',storage=fakeStorage()){
  const ctx=vm.createContext({URLSearchParams,location:{search},localStorage:storage,Date});
  vm.runInContext(source+'\n;globalThis.__api=flappyRoomStorage;',ctx);
  // vm 안의 배열은 다른 realm이라 바깥 배열로 옮겨 비교한다.
  return {api:{plan:(...a)=>[...ctx.__api.plan(...a)],run:(...a)=>[...ctx.__api.run(...a)]},storage};
}
const {api}=load();
const smalls=code=>({['flappy-room-'+code+':sherpa-board-work-v1']:'{"version":1}'});
const common={'flappy-image-course-20261025-v1':'{"page":3}','ai-sherpa-flappy-player-v1':'{"n":1}','sherpa-board-heart-client-v1':'abc','sherpa-board-heart-change-v1':'{}','starlight-flight-v2-best':'99',[BIG+'abc']:'{"x":1}',[BIG+'12345']:'{"x":1}'};

// 1·2. 수업 5개 → 지금 수업 + 최근 2개만 큰 칸이 남고 작은 칸은 그대로
{
  const codes=['111111','222222','333333','444444','555555'],entries={...common};
  for(const code of codes)Object.assign(entries,{[BIG+code]:'{"gameHTML":"'+code+'"}'},smalls(code));
  const storage=fakeStorage({...entries,[VISITS]:JSON.stringify({'111111':10,'222222':50,'333333':40,'444444':30,'555555':20})});
  const removed=api.run(storage,'111111',1000);
  assert.deepEqual(removed.sort(),[BIG+'444444',BIG+'555555']);
  for(const code of ['111111','222222','333333'])assert.equal(storage.getItem(BIG+code),'{"gameHTML":"'+code+'"}');
  pass('1. 수업 5개 중 지금 수업 + 최근 2개만 큰 칸 유지, 나머지 큰 칸만 삭제');
  for(const [key,value]of Object.entries(entries))if(!removed.includes(key))assert.equal(storage.getItem(key),value,key);
  for(const code of codes)assert.ok(storage.getItem('flappy-room-'+code+':sherpa-board-work-v1'));
  assert.deepEqual(JSON.parse(storage.getItem(VISITS)),{'111111':1000,'222222':50,'333333':40,'444444':30,'555555':20});
  pass('2. 지워진 수업의 게시 주인 칸·코드 없는 자료·하트·순위·최고점·형식이 다른 코드 키는 그대로');
}
// 3. 방문 시각이 없는 수업은 가장 오래된 것으로
{
  const storage=fakeStorage({[BIG+'100000']:'now',[BIG+'200000']:'a',[BIG+'300000']:'b',[BIG+'400000']:'c',[VISITS]:JSON.stringify({'200000':5,'400000':3,'900000':'잘못된 값'})});
  assert.deepEqual(api.run(storage,'100000',10).sort(),[BIG+'300000']);
  // 시각이 있는 500000은 남고, 시각 없는 셋 중 둘이 지워진다.
  const planned=api.plan([BIG+'200000',BIG+'300000',BIG+'400000',BIG+'500000'],{'500000':1},'100000');
  assert.equal(planned.length,2);assert.ok(!planned.includes(BIG+'500000'));
  pass('3. 방문 시각 없는 수업은 시각 0(가장 오래됨)으로 처리');
}
// 4. 지금 수업은 기록이 없거나 기록 쓰기가 실패해도 안 지워짐
{
  const now=BIG+'777777',entries={[now]:'mine',[BIG+'111111']:'a',[BIG+'222222']:'b',[BIG+'333333']:'c',[VISITS]:JSON.stringify({'111111':9e15,'222222':9e15,'333333':9e15})};
  const storage=fakeStorage(entries,[VISITS]);
  const removed=api.run(storage,'777777',1);
  assert.equal(storage.getItem(now),'mine');assert.equal(removed.length,1);assert.ok(!removed.includes(now));
  assert.ok(!api.plan(Object.keys(entries),{},'777777').includes(now));
  assert.ok(!api.plan(Object.keys(entries),{'777777':0,'111111':5,'222222':5,'333333':5},'777777').includes(now));
  // 저장소 자체가 고장 나도 예외가 밖으로 나오지 않는다.
  const broken={get length(){throw Error('denied')},key(){throw Error('denied')},getItem(){throw Error('denied')},setItem(){throw Error('denied')},removeItem(){throw Error('denied')}};
  assert.deepEqual(api.run(broken,'777777',1),[]);
  const ctx=vm.createContext({URLSearchParams,location:{search:'?room=777777'},get localStorage(){throw Error('SecurityError')},Date});
  vm.runInContext(source+'\n;globalThis.__api=flappyRoomStorage;',ctx);assert.ok(ctx.__api.plan);
  // 기록 쓰기가 처음엔 실패해도, 정리로 자리가 나면 다시 기록한다.
  let full=true;const retry=fakeStorage({[now]:'mine',[BIG+'111111']:'a',[BIG+'222222']:'b',[BIG+'333333']:'c'});const set=retry.setItem;retry.setItem=(k,v)=>{if(full){full=false;throw Object.assign(Error('quota'),{name:'QuotaExceededError'})}set(k,v)};
  api.run(retry,'777777',42);assert.equal(JSON.parse(retry.getItem(VISITS))['777777'],42);
  pass('4. 지금 수업은 방문 기록이 없거나 기록 쓰기 실패·저장소 오류에도 안 지워지고 수업은 계속됨');
}
// 5. 튕겼다 같은 코드로 재입장해도 자료 그대로
{
  const storage=fakeStorage({[BIG+'123456']:'{"gameHTML":"내 게임"}',[BIG+'111111']:'a',[BIG+'222222']:'b',[VISITS]:JSON.stringify({'111111':5,'222222':6})});
  load('?room=123456',storage);load('?room=123456',storage);load('?room=123456',storage);
  assert.equal(storage.getItem(BIG+'123456'),'{"gameHTML":"내 게임"}');
  assert.ok(storage.getItem(BIG+'111111')&&storage.getItem(BIG+'222222'));
  pass('5a. 같은 코드로 여러 번 재입장해도 지금 수업·최근 수업 자료 그대로 (브라우저 새로고침 복원은 아래 5b)');
}
// 6. 코드 없는 입장에서는 아무것도 안 지움
{
  const base={...common,[BIG+'111111']:'a',[BIG+'222222']:'b',[BIG+'333333']:'c',[BIG+'444444']:'d'};
  for(const search of ['','?room=','?room=12345','?room=1234567','?room=abcdef','?role=teacher','?room=12345a']){
    const storage=fakeStorage(base);load(search,storage);
    assert.deepEqual(Object.fromEntries(storage.map),base,search);
  }
  for(const room of [null,undefined,'','abc'])assert.deepEqual(api.plan(Object.keys(base),{},room),[]);
  const storage=fakeStorage(base);api.run(storage,'999999',1);
  for(const key of Object.keys(common))assert.equal(storage.getItem(key),common[key]);
  pass('6. 코드 없는·형식이 틀린 입장은 정리 안 함, 코드 없는 키는 정리 때도 안 지움');
}
// 방문 기록은 30개까지만
{
  const visits=Object.fromEntries(Array.from({length:40},(_,i)=>[String(100000+i),i+1]));
  const storage=fakeStorage({[VISITS]:JSON.stringify(visits)});api.run(storage,'999999',1000);
  const saved=JSON.parse(storage.getItem(VISITS));assert.equal(Object.keys(saved).length,30);assert.equal(saved['999999'],1000);assert.ok(!saved['100000']&&saved['100039']);
  pass('방문 기록 최대 30개, 오래된 것부터 버림');
}

if(process.env.SKIP_BROWSER){console.log(JSON.stringify({passed:results.length}));process.exit(0)}

// 브라우저: 새 준비본을 로컬 Worker로 띄워 실제 학생 화면에서 확인
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE_PATH||'C:/Users/User/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const {Miniflare,convertV4MiniflareOptions}=require(process.env.MINIFLARE_MODULE_PATH||path.join(process.env.APPDATA,'npm/node_modules/wrangler/node_modules/miniflare'));
const release=path.resolve(root,process.env.STORAGE_RELEASE||'output/storage-cleanup-20261113');
const out=path.resolve(root,'.build/storage-cleanup-check');fs.mkdirSync(out,{recursive:true});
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
  for(const [db,names]of [[classroom,['src/classroom/classroom-schema.sql']],[artwork,['src/board-schema.sql','src/classroom/classroom-board-public-sync-schema.sql']]])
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
  const others=['900001','900002','900003','900004','900005'].filter(c=>c!==room).slice(0,4);
  async function openStudent(page){await page.goto(studentURL);await page.waitForFunction(()=>classroom.loaded&&classroom.openPages.length===25&&!classroom.screenLocked&&!document.querySelector('#classroom-screen-overlay[open]'));}
  const status=page=>page.locator('.share-form ~ .inline-status').first();
  async function publishOn(page,title){
    await page.getByLabel('작품 제목',{exact:true}).fill(title);
    await status(page).evaluate(n=>{n.textContent=''});
    await page.getByRole('button',{name:/^(내 작품 업데이트|게시하기)$/}).click();
    await page.waitForFunction(()=>{const s=document.querySelector('.share-form ~ .inline-status');return s&&s.textContent&&!/게시하고 있어요/.test(s.textContent)});
    await page.getByRole('button',{name:'내 작품 업데이트',exact:true}).waitFor({timeout:10000}).catch(async e=>{console.error('Publish status:',await status(page).textContent());throw e});
    return {text:await status(page).textContent(),error:await status(page).evaluate(n=>n.classList.contains('error'))};
  }

  // A + 5b: 정리 후에도 지금 수업 자료 유지, 새로고침·재입장 복원
  const sc=await context(),s=await sc.newPage();
  await s.goto(origin+'/');
  await s.evaluate(({others,room,BIG,VISITS})=>{
    others.forEach((code,i)=>{localStorage.setItem(BIG+code,JSON.stringify({gameHTML:'옛 수업 '+code}));localStorage.setItem('flappy-room-'+code+':sherpa-board-work-v1','{"version":1,"active":null,"draft":null}')});
    localStorage.setItem('flappy-image-course-20261025-v1','{"page":2}');localStorage.setItem('starlight-flight-v2-best','7');
    localStorage.setItem(VISITS,JSON.stringify({[others[0]]:4,[others[1]]:3,[others[2]]:2}));
  },{others,room,BIG,VISITS});
  await openStudent(s);
  const afterEntry=await s.evaluate(({others,BIG})=>others.map(code=>Boolean(localStorage.getItem(BIG+code))),{others,BIG});
  assert.deepEqual(afterEntry,[true,true,false,false]);
  assert.equal(await s.evaluate(()=>localStorage.getItem('flappy-image-course-20261025-v1')),'{"page":2}');
  assert.equal(await s.evaluate(code=>Boolean(localStorage.getItem('flappy-room-'+code+':sherpa-board-work-v1')),others[3]),true);
  assert.ok(await s.evaluate(room=>JSON.parse(localStorage.getItem('sherpa-room-visits-v1'))[room]>1e12,room));
  pass('A. 실제 학생 화면 입장: 지금 수업 + 최근 2개만 큰 칸 유지, 작은 칸·코드 없는 자료 유지');
  await s.evaluate(()=>{setCurrentGame('<html><body>가짜 플래피 작품</body></html>');go(24)});
  await s.getByLabel('이름 또는 닉네임',{exact:true}).fill('가짜 학생');
  await s.reload();await s.waitForFunction(()=>classroom.loaded);
  assert.equal(await s.evaluate(()=>state.gameHTML.includes('가짜 플래피 작품')&&state.sharing.author==='가짜 학생'),true);
  await s.goto(origin+'/');await openStudent(s);
  assert.equal(await s.evaluate(()=>state.gameHTML.includes('가짜 플래피 작품')),true);
  pass('5b. 실제 화면: 새로고침·같은 코드 재입장 후 게임·입력 복원 그대로');

  // 9. 저장 정상: 게시·수정·삭제 후 재등록 흐름 그대로
  await s.evaluate(()=>go(24));await s.getByRole('button',{name:'게시하기',exact:true}).waitFor();
  let r=await publishOn(s,'정상 게시');assert.equal(r.text,'게시했습니다. 다음부터는 이 작품을 업데이트합니다.');assert.equal(r.error,false);
  const first=await s.evaluate(()=>classroomWorkClient.current());
  assert.ok(await s.evaluate(room=>JSON.parse(localStorage.getItem('flappy-room-'+room+':sherpa-board-work-v1')).active.id,room));
  r=await publishOn(s,'정상 수정');assert.equal(r.text,'기존 작품을 업데이트했어요.');
  await t.evaluate(async({room,current})=>{const x=await fetch('/api/classroom/'+room+'/works/'+current.id,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedRevision:current.revision})});if(!x.ok)throw Error(await x.text())},{room,current:await s.evaluate(()=>classroomWorkClient.current())});
  r=await publishOn(s,'다시 올림');assert.equal(r.text,'게시했습니다. 다음부터는 이 작품을 업데이트합니다.');
  const reposted=await s.evaluate(()=>classroomWorkClient.current());assert.notEqual(reposted.id,first.id);assert.equal(reposted.revision,1);
  await s.reload();await s.waitForFunction(()=>classroom.loaded);await s.evaluate(()=>go(24));await s.getByRole('button',{name:'내 작품 업데이트',exact:true}).waitFor();
  r=await publishOn(s,'새로고침 뒤 수정');assert.equal(r.text,'기존 작품을 업데이트했어요.');assert.ok(!r.text.includes('자리가 부족'));
  pass('9. 저장 정상: 게시·수정·교사 삭제 후 재등록·새로고침 뒤 수정 기존 문구 그대로, 안내 줄 없음');

  // 8. 저장 공간 꽉 참: QuotaExceededError 상태에서 게시
  const qc=await context(),q=await qc.newPage(),requests=[];
  q.on('request',req=>{const u=new URL(req.url());if(/^\/api\/board/.test(u.pathname))requests.push(req.method()+' '+u.pathname)});
  await openStudent(q);
  await q.evaluate(()=>{setCurrentGame('<html><body>꽉 찬 기기 작품</body></html>');go(24)});
  await q.getByLabel('이름 또는 닉네임',{exact:true}).fill('꽉 찬 학생');await q.getByRole('button',{name:'게시하기',exact:true}).waitFor();
  await q.evaluate(()=>{const original=Storage.prototype.setItem;window.__restoreStorage=()=>{Storage.prototype.setItem=original};Storage.prototype.setItem=function(){throw new DOMException('The quota has been exceeded.','QuotaExceededError')}});
  r=await publishOn(q,'꽉 찬 게시');
  assert.equal(r.text,'게시했습니다. 다음부터는 이 작품을 업데이트합니다.'+NOTE);assert.equal(r.error,false);
  assert.equal(await status(q).evaluate(n=>n.querySelectorAll('br').length),1);
  assert.ok(requests.includes('POST /api/board'));
  assert.equal(await q.evaluate(room=>localStorage.getItem('flappy-room-'+room+':sherpa-board-work-v1'),room),null);
  const fullItem=await q.evaluate(()=>classroomWorkClient.current());assert.match(fullItem.id,/^[a-f0-9]{32}$/);
  assert.equal((await classroom.prepare('SELECT title FROM classroom_works WHERE id=?1').bind(fullItem.id).first()).title,'꽉 찬 게시');
  await q.screenshot({path:path.join(out,'quota-publish.png')});
  r=await publishOn(q,'꽉 찬 수정');
  assert.equal(r.text,'기존 작품을 업데이트했어요.'+NOTE);assert.ok(requests.includes('PATCH /api/board/'+fullItem.id));
  assert.equal((await classroom.prepare('SELECT title FROM classroom_works WHERE id=?1').bind(fullItem.id).first()).title,'꽉 찬 수정');
  assert.equal((await q.evaluate(()=>classroomWorkClient.current())).id,fullItem.id);
  pass('8. 저장 꽉 참: 서버 게시 진행·성공 문구 + 안내 한 줄(오류 스타일 아님), 같은 탭에서 다시 저장(수정) 가능');
  await q.evaluate(()=>window.__restoreStorage());
  r=await publishOn(q,'자리 생긴 뒤 수정');assert.equal(r.text,'기존 작품을 업데이트했어요.');
  assert.equal(await q.evaluate(room=>JSON.parse(localStorage.getItem('flappy-room-'+room+':sherpa-board-work-v1')).active.id,room),fullItem.id);
  await q.reload();await q.waitForFunction(()=>classroom.loaded);await q.evaluate(()=>go(24));await q.getByRole('button',{name:'내 작품 업데이트',exact:true}).waitFor();
  pass('8b. 저장이 다시 되면 다음 수정 때 게시 정보를 브라우저에 남기고, 새로고침 뒤에도 수정 가능');

  assert.equal((await classroom.prepare('SELECT COUNT(*) n FROM classroom_works WHERE deleted_at IS NULL').first()).n,2);
  assert.deepEqual(errors,[]);assert.deepEqual(externalRequests,[]);
  pass('브라우저 오류 0건·외부 요청 0건·학생별 게시물 1개씩');
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({results,errors,externalRequests,release,productionWrites:0},null,2));
}finally{if(browser)await browser.close();await mf.dispose();}
console.log(JSON.stringify({passed:results.length}));
