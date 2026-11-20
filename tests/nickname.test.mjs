// Disposable local Worker/D1 only. All external requests are blocked.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {makeCloudPasswordHash} from '../src/classroom/classroom-cloud.mjs';
const require=createRequire(import.meta.url);
const {chromium}=require('C:/Users/User/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const {Miniflare,convertV4MiniflareOptions}=require(path.join(process.env.APPDATA,'npm/node_modules/wrangler/node_modules/miniflare'));
const root=process.cwd(),baseline=process.argv.includes('--baseline');
const release=path.join(root,'output',baseline?'no-autolock-20261114':'nickname-20261120');
const out=path.join(root,'evidence/nickname-20261120');fs.mkdirSync(out,{recursive:true});
const cfg=JSON.parse(fs.readFileSync(path.join(release,'wrangler.json'),'utf8'));
const results=[],external=[],errors=[],password='local-nickname-test-only';
const pass=name=>{results.push(name);console.log('PASS '+name)};
const mf=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',port:0,cf:false,workers:[{
 name:cfg.name,modules:true,scriptPath:path.join(release,'modules/worker.js'),compatibilityDate:cfg.compatibility_date,
 assets:{directory:path.join(release,'assets'),binding:'ASSETS',routerConfig:{has_user_worker:true},run_worker_first:cfg.assets.run_worker_first,assetConfig:{html_handling:'none',not_found_handling:'none'}},
 d1Databases:{CLASSROOM_DB:'nickname-classroom-local',ARTWORK_DB:'nickname-artwork-local',FLAPPY_RANKINGS:'nickname-rank-local'},
 r2Buckets:{LESSON_IMAGE_BUCKET:'nickname-images-local'},kvNamespaces:{LESSON_IMAGES:'nickname-kv-local'},
 durableObjects:{CLASSROOM_EVENTS:{className:'ClassroomEvents',useSQLite:true}},bindings:{TEACHER_PASSWORD_HASH:await makeCloudPasswordHash(password)},
 outboundService:r=>{external.push(r.url);return new Response('External requests blocked',{status:403})}
}]}));
let browser;
try{
 const origin=(await mf.ready).origin;assert.equal(new URL(origin).hostname,'127.0.0.1');
 const classroom=await mf.getD1Database('CLASSROOM_DB'),artwork=await mf.getD1Database('ARTWORK_DB');
 for(const [db,names]of [[classroom,['src/classroom/classroom-schema.sql']],[artwork,['src/board-schema.sql','src/classroom/classroom-board-public-sync-schema.sql']]])for(const name of names)for(const sql of fs.readFileSync(name,'utf8').replace(/^--.*$/gm,'').split(';').map(s=>s.trim()).filter(Boolean))await db.prepare(sql).run();
 await artwork.prepare('CREATE TABLE IF NOT EXISTS board_work_hearts(work_id TEXT NOT NULL,client_hash TEXT NOT NULL,PRIMARY KEY(work_id,client_hash)) WITHOUT ROWID').run();
 browser=await chromium.launch({channel:'chrome',headless:true});
 async function context(){const c=await browser.newContext({viewport:{width:1440,height:1000}});await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===origin||['data:','blob:'].includes(u.protocol))return r.continue();external.push(u.href);return r.abort()});c.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));return c}
 const tc=await context(),teacher=await tc.newPage();await teacher.goto(origin);
 async function api(page,route,method='GET',body){return page.evaluate(async({route,method,body})=>{const r=await fetch(route,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});return {status:r.status,data:await r.json()}},{route,method,body})}
 assert.equal((await api(teacher,'/api/classroom/login','POST',{password})).status,200);
 const room=(await api(teacher,'/api/classroom','POST',{name:'별명 로컬 검증',boardVisibility:'public'})).data.code;assert.match(room,/^\d{6}$/);
 for(const change of [{maxPage:25},{screenLock:false}])assert.equal((await api(teacher,'/api/classroom/'+room,'PATCH',change)).status,200);
 const game='<html><head></head><body><canvas></canvas><script>window.started=true;</script></body></html>';
 async function student(inRoom){const c=await context(),p=await c.newPage();await p.goto(origin+'/lesson'+(inRoom?'?room='+room:''));await p.evaluate(()=>courseReady);if(inRoom)await p.waitForFunction(()=>classroom.loaded&&classroom.openPages.length===25);await p.evaluate(game=>{setCurrentGame(game);go(24)},game);await p.getByRole('button',{name:'게시하기',exact:true}).waitFor();return p}
 for(const inRoom of [false,true]){
  const p=await student(inRoom),label=baseline?'이름 또는 닉네임':'별명',author=p.getByLabel(label,{exact:true});
  await p.getByLabel('작품 제목',{exact:true}).fill('빈칸 확인');await author.fill('');await p.getByRole('button',{name:'게시하기',exact:true}).click();assert.match(await p.locator('.inline-status').innerText(),/닉네임과 작품 제목|별명과 작품 제목/);
  const route='/api/board'+(inRoom?'?room='+room:'');if(inRoom)assert.equal((await api(p,'/api/board/session?room='+room,'POST',{})).status,200);assert.equal((await api(p,route,'POST',{author:'',title:'빈칸',html:game,editSecret:'a'.repeat(64),workKey:'b'.repeat(32)})).status,400);
  pass((inRoom?'반별':'공개')+' 빈칸 UI/API 거절 유지');
  await p.screenshot({path:path.join(out,(baseline?'before':'after')+'-'+(inRoom?'classroom':'public')+'-empty.png')});
  if(baseline)continue;
  assert.equal(await author.getAttribute('maxlength'),'12');assert.equal(await author.getAttribute('placeholder'),'예: 별빛올빼미');
  assert.equal(await p.getByText('실명 대신 별명을 적어 주세요.',{exact:true}).count(),1);
  // Native typing caps at 12; injected stale/programmatic values still cannot submit.
  await author.fill('');await author.pressSequentially('abcdefghijklm');assert.equal((await author.inputValue()).length,12);
  for(const nickname of ['가','가'.repeat(13)]){
   await author.evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))},nickname);
   await p.getByRole('button',{name:'게시하기',exact:true}).click();assert.equal(await p.locator('.inline-status').innerText(),'별명은 2~12자로 적어 주세요.');
   const r=await api(p,route,'POST',{author:nickname,title:'경계값',html:game,editSecret:'a'.repeat(64),workKey:'b'.repeat(32)});assert.equal(r.status,400);assert.equal(r.data.error,'별명은 2~12자로 적어 주세요.');
  }
  await p.screenshot({path:path.join(out,(inRoom?'classroom':'public')+'-13-rejected.png')});
  pass((inRoom?'반별':'공개')+' 1/13자 UI와 POST 거절, 키보드 12자 제한');
  let lastWrite;p.on('request',r=>{if(['POST','PATCH'].includes(r.method())&&/\/api\/board(?:\?|\/[^/]+\?|$)/.test(r.url())&&!r.url().includes('/session'))lastWrite={url:r.url(),method:r.method(),body:r.postDataJSON()}});
  await author.fill('별빛');await p.getByLabel('작품 제목',{exact:true}).fill(inRoom?'반별 정상 작품':'공개 정상 작품');await p.getByRole('button',{name:'게시하기',exact:true}).click();await p.getByRole('button',{name:'내 작품 업데이트',exact:true}).waitFor();
  const id=await p.evaluate(()=>state.sharing.lastId);assert.match(id,/^[a-f0-9]{32}$/);
  await author.fill('가'.repeat(12));await p.getByRole('button',{name:'내 작품 업데이트',exact:true}).click();await p.waitForFunction(()=>document.querySelector('.inline-status').textContent==='기존 작품을 업데이트했어요.');
  assert.equal(await p.evaluate(()=>state.sharing.lastId),id);
  const detail=await api(p,'/api/board/'+id+(inRoom?'?room='+room:''));assert.equal(detail.data.item.author,'가'.repeat(12));
  for(const nickname of ['', ' ', '가','가'.repeat(13)]){
   const r=await api(p,new URL(lastWrite.url).pathname+new URL(lastWrite.url).search,lastWrite.method,{...lastWrite.body,author:nickname});assert.equal(r.status,400);assert.equal(r.data.error,'별명은 2~12자로 적어 주세요.');
  }
  const after=await api(p,'/api/board/'+id+(inRoom?'?room='+room:''));assert.deepEqual(after.data.item,detail.data.item);
  pass((inRoom?'반별 PATCH':'공개 POST 업데이트')+' 2/12자 정상, 빈칸/1/13자 거절·기존 행 불변');
  await p.screenshot({path:path.join(out,(inRoom?'classroom':'public')+'-published.png')});
  if(!inRoom){
   const upload=await p.context().newPage();await upload.goto(origin+'/board');await upload.locator('#upload-open').click();await upload.locator('#upload-file').setInputFiles({name:'local.html',mimeType:'text/html',buffer:Buffer.from(game)});await upload.locator('#upload-name').fill('파일 게시 검증');await upload.waitForFunction(()=>!document.getElementById('upload-submit').disabled);
   assert.equal(await upload.locator('#upload-author').getAttribute('maxlength'),'12');
   for(const nickname of ['가','가'.repeat(13)]){await upload.locator('#upload-author').evaluate((e,v)=>e.value=v,nickname);await upload.locator('#upload-submit').click();assert.equal(await upload.locator('#upload-status').innerText(),'별명은 2~12자로 적어 주세요.')}
   await upload.locator('#upload-author').fill('');await upload.locator('#upload-submit').click();assert.equal(await upload.locator('#upload-author').evaluate(e=>e.validity.valueMissing),true);
   await upload.locator('#upload-author').fill('별빛올빼미');await upload.screenshot({path:path.join(out,'public-file-upload.png')});await upload.locator('#upload-submit').click();await upload.waitForFunction(()=>!document.getElementById('uploader').open);assert.equal((await api(upload,'/api/board/'+id)).data.item.author,'별빛올빼미');pass('공개 HTML 업로드 별명 검증·동일 작품 업데이트');
  }
 }
 if(!baseline){
  // Preserve the existing omitted-author classroom API behavior (different from an empty string).
  const omitted=await student(true);const saved=await omitted.evaluate(async game=>flappyBoardClient.save({title:'작성자 생략 API',html:game}),game);assert.equal(saved.item.author,'익명');pass('반별 API author 생략 시 기존 익명 기본값 유지');
  const longAuthor='기존긴별명'.repeat(10),publicId='e'.repeat(32),classId='f'.repeat(32),now=Date.now();
  await artwork.prepare('INSERT INTO works(id,author,title,lesson,html,bytes,created_at) VALUES(?,?,?,?,?,?,?)').bind(publicId,longAuthor,'기존 공개 작품','로컬',game,game.length,now).run();
  await classroom.prepare('INSERT INTO classroom_works(id,room_code,author,title,lesson,html,bytes,created_at,edit_secret_hash,revision,updated_at,public_sync_pending) VALUES(?,?,?,?,?,?,?,?,?,1,?,1)').bind(classId,room,longAuthor,'기존 반별 작품','로컬',game,game.length,now,'a'.repeat(64),now).run();
  // The read path repairs the locally seeded public copy just like an existing pending post.
  assert.equal((await api(teacher,'/api/board?room='+room)).status,200);
  assert((await api(teacher,'/api/board')).data.items.some(i=>i.id===publicId));
  const viewer=await (await context()).newPage();await viewer.goto(origin+'/board');await viewer.getByRole('button',{name:'기존 공개 작품 · '+longAuthor+' · 게임 해보기',exact:true}).click();await viewer.waitForFunction(a=>document.getElementById('work-by').textContent.includes(a),longAuthor);await viewer.screenshot({path:path.join(out,'legacy-public-visible.png')});
  const cv=await (await context()).newPage();await cv.goto(origin+'/board?room='+room);await cv.getByRole('button',{name:'기존 반별 작품 · '+longAuthor+' · 게임 해보기',exact:true}).click();await cv.waitForFunction(a=>document.getElementById('work-by').textContent.includes(a),longAuthor);await cv.screenshot({path:path.join(out,'legacy-classroom-visible.png')});pass('기존 긴 별명 공개·반별 카드와 상세 표시 유지');
  for(const [id,title]of [[publicId,'기존 공개 작품'],[classId,'기존 반별 작품']]){
   await teacher.goto(origin+'/board?room='+room);await teacher.getByRole('button',{name:title+' 정보 수정',exact:true}).click();assert.equal(await teacher.locator('#manage-author').inputValue(),longAuthor);await teacher.locator('#manage-title').fill(title+' 제목만 수정');await teacher.locator('#manage-submit').click();await teacher.waitForFunction(()=>!document.getElementById('manage-dialog').open);
   let item=(await api(teacher,'/api/classroom/works?ids='+id)).data.items[0];assert.equal(item.author,longAuthor);assert.equal(item.title,title+' 제목만 수정');
   // Omission also preserves the old author on the general management API.
   assert.equal((await api(teacher,'/api/classroom/works/'+id,'PATCH',{title:item.title,expectedTitle:item.title,expectedAuthor:item.author,expectedRevision:item.revision})).status,200);
   await teacher.getByRole('button',{name:item.title+' 정보 수정',exact:true}).click();
   for(const nickname of ['가','가'.repeat(13)]){await teacher.locator('#manage-author').evaluate((e,v)=>e.value=v,nickname);await teacher.locator('#manage-submit').click();assert.equal(await teacher.locator('#manage-error').innerText(),'별명은 2~12자로 적어 주세요.');assert.equal((await api(teacher,'/api/classroom/works/'+id,'PATCH',{title:item.title,author:nickname,expectedTitle:item.title,expectedAuthor:item.author,expectedRevision:item.revision})).status,400)}
   await teacher.locator('#manage-author').fill('수정별명');await teacher.screenshot({path:path.join(out,id===publicId?'teacher-public-edit.png':'teacher-classroom-edit.png')});await teacher.locator('#manage-submit').click();await teacher.waitForFunction(()=>!document.getElementById('manage-dialog').open);item=(await api(teacher,'/api/classroom/works?ids='+id)).data.items[0];assert.equal(item.author,'수정별명');
   pass((id===publicId?'공개':'반별')+' 교사 긴 기존 별명 유지·제목 수정, 새 별명 1/13자 거절·정상 변경');
   await teacher.screenshot({path:path.join(out,id===publicId?'teacher-public-saved.png':'teacher-classroom-saved.png')});
  }
  // Title-only per-room management endpoint stays independent of author policy.
  const item=(await api(teacher,'/api/classroom/works?ids='+classId)).data.items[0];assert.equal((await api(teacher,'/api/classroom/'+room+'/works/'+classId,'PATCH',{title:'반별 제목 전용 수정',expectedRevision:item.revision})).status,200);
  assert.equal((await api(teacher,'/api/board/'+classId)).data.item.author,'수정별명');pass('교사 반별 제목 전용 API·공개 사본 동기화 유지');
 }
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 fs.writeFileSync(path.join(out,baseline?'baseline-tests.json':'local-tests.json'),JSON.stringify({results,external,errors,productionWrites:0},null,2));
}finally{await browser?.close();await mf.dispose()}
