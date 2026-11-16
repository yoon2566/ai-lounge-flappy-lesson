// Local packaged-Worker acceptance test. Never connects to a deployed classroom.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {makeCloudPasswordHash} from '../src/classroom/classroom-cloud.mjs';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE_PATH||'C:/Users/User/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const {Miniflare,convertV4MiniflareOptions}=require(process.env.MINIFLARE_MODULE_PATH||path.join(process.env.APPDATA,'npm/node_modules/wrangler/node_modules/miniflare'));
const jsQR=require('./vendor/jsQR.js');
const root=process.cwd(),release=path.resolve(root,process.env.QR_RELEASE||'output/survey-qr-20261112');
const out=path.resolve(root,process.env.QR_EVIDENCE||'evidence/survey-qr-20261112');fs.mkdirSync(out,{recursive:true});
const cfg=JSON.parse(fs.readFileSync(path.join(release,'wrangler.json'),'utf8'));
const results=[],screenshots=[],errors=[],externalRequests=[];
const pass=name=>{results.push(name);console.log('PASS '+name)};
const mf=new Miniflare(convertV4MiniflareOptions({host:'127.0.0.1',port:0,cf:false,workers:[{
  name:cfg.name,modules:true,scriptPath:path.join(release,'modules/worker.js'),compatibilityDate:cfg.compatibility_date,
  assets:{directory:path.join(release,'assets'),binding:'ASSETS',routerConfig:{has_user_worker:true},run_worker_first:cfg.assets.run_worker_first,assetConfig:{html_handling:'none',not_found_handling:'none'}},
  d1Databases:{CLASSROOM_DB:'qr-classroom-local',ARTWORK_DB:'qr-artwork-local',FLAPPY_RANKINGS:'qr-rankings-local'},
  r2Buckets:{LESSON_IMAGE_BUCKET:'qr-images-local'},kvNamespaces:{LESSON_IMAGES:'qr-legacy-local'},
  durableObjects:{CLASSROOM_EVENTS:{className:'ClassroomEvents',useSQLite:true}},
  bindings:{TEACHER_PASSWORD_HASH:await makeCloudPasswordHash('local-classroom-test-only')},
  outboundService:request=>{externalRequests.push(request.url);return new Response('External requests disabled',{status:403})}
}]}));
let browser;
try{
  const origin=(await mf.ready).origin;
  assert.equal(new URL(origin).hostname,'127.0.0.1');
  const classroom=await mf.getD1Database('CLASSROOM_DB'),artwork=await mf.getD1Database('ARTWORK_DB');
  for(const [db,names]of [[classroom,['src/classroom/classroom-schema.sql']],[artwork,['src/board-schema.sql','src/classroom/classroom-board-public-sync-schema.sql']]]){
    for(const name of names){const sql=fs.readFileSync(path.join(root,name),'utf8').replace(/^--.*$/gm,'');for(const statement of sql.split(';').map(s=>s.trim()).filter(Boolean))await db.prepare(statement).run();}
  }
  await artwork.prepare('CREATE TABLE IF NOT EXISTS board_work_hearts(work_id TEXT NOT NULL,client_hash TEXT NOT NULL,PRIMARY KEY(work_id,client_hash)) WITHOUT ROWID').run();
  browser=await chromium.launch({headless:true,channel:'chrome'});
  async function context(options={}){
    const c=await browser.newContext(options);
    await c.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin===origin||['data:','blob:'].includes(url.protocol))return route.continue();externalRequests.push(url.href);return route.abort();});
    c.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));return c;
  }
  const tc=await context({viewport:{width:1440,height:900}}),sc=await context({viewport:{width:1440,height:900}});
  const t=await tc.newPage(),s=await sc.newPage(),qrRequests=[];
  t.on('request',req=>{if(/(?:qr(?:code)?[-.]|qrcode-generator)/i.test(new URL(req.url()).pathname))qrRequests.push(req.url());});
  await t.goto(origin);await t.getByRole('button',{name:'선생님',exact:true}).click();
  await t.getByLabel('비밀번호',{exact:true}).fill('local-classroom-test-only');await t.locator('#teacher-form button[type=submit]').click();await t.waitForURL('**/classes');
  await t.locator('#create-open').click();await t.getByLabel('수업 제목',{exact:true}).fill('플래피 QR 수업');await t.locator('#create-form button[type=submit]').click();
  await t.locator('.class-card').filter({hasText:'플래피 QR 수업'}).first().getByRole('button',{name:/선생님으로 입장/}).click();await t.waitForURL('**/lesson?room=*&role=teacher');
  const room=new URL(t.url()).searchParams.get('room'),studentURL=new URL('/lesson?room='+room,origin).href;
  assert.match(room,/^\d{6}$/);await t.locator('#classroom-qr-open').waitFor({state:'visible'});
  assert.equal(qrRequests.length,0,'QR library is not fetched until the button is clicked');pass('교사 인증·수업 생성·QR 최초 클릭 전 라이브러리 요청 0건');

  const boardPage=await tc.newPage();await boardPage.goto(origin+'/board?room='+room);
  const surveyURL=await boardPage.locator('.survey-link').getAttribute('href');await boardPage.close();
  assert.equal(surveyURL,'https://m.site.naver.com/2kanD');
  assert.equal(await t.locator('#classroom-qr-open').innerText(),'입장 QR');
  assert.equal(await t.locator('#classroom-board-open').count(),0);
  async function decodeQR(){
    await t.locator('#classroom-qr-canvas').waitFor({state:'visible'});
    const raw=await t.locator('#classroom-qr-canvas').evaluate(c=>({width:c.width,height:c.height,data:Array.from(c.getContext('2d').getImageData(0,0,c.width,c.height).data)}));
    return jsQR(Uint8ClampedArray.from(raw.data),raw.width,raw.height)?.data;
  }
  async function closeQR(method='button'){
    if(method==='escape')await t.keyboard.press('Escape');
    else if(method==='outside')await t.mouse.click(2,2);
    if(method!=='button')assert(await t.locator('#classroom-qr-dialog').isVisible());
    await t.locator('#classroom-qr-close').click();
    await t.waitForFunction(()=>!document.getElementById('classroom-qr-dialog'));
    assert.equal(await t.evaluate(()=>document.activeElement.id),'classroom-survey-qr-open');
  }
  const board=t.locator('#classroom-survey-qr-open');
  assert.equal(await board.innerText(),'만족도 QR');
  for(const width of [1440,1180,820,390,360,320]){
    await t.setViewportSize({width,height:900});
    const metrics=await t.evaluate(()=>{
      const ids=['classroom-survey-qr-open','classroom-qr-open','classroom-code'];
      const rects=ids.map(id=>document.getElementById(id).getBoundingClientRect().toJSON());
      const styles=ids.slice(0,2).map(id=>{const s=getComputedStyle(document.getElementById(id));return Object.fromEntries(['height','font','color','backgroundColor','border','borderRadius','padding','margin','minHeight'].map(k=>[k,s[k]]))});
      return {rects,styles,scrollWidth:document.documentElement.scrollWidth};
    });
    const [b,q,c]=metrics.rects;
    assert.deepEqual(metrics.styles[0],metrics.styles[1]);
    assert.equal(b.y,q.y);assert.equal(q.y,c.y);
    assert.equal(q.x-b.right,c.x-q.right);
    assert(b.x>=0&&c.right<=width,JSON.stringify({width,metrics}));
    assert(metrics.scrollWidth<=width);
    await t.screenshot({path:path.join(out,`teacher-${width}.png`)});
    screenshots.push({width,...metrics});
    await board.click();assert.equal(await decodeQR(),surveyURL);
    assert.equal(await t.locator('#classroom-qr-title').innerText(),'만족도 조사');
    assert.equal(await t.locator('#classroom-qr-code').count(),0);
    assert.equal(await t.locator('#classroom-qr-help').innerText(),'카메라로 QR을 찍어 주세요');
    const fit=await t.locator('#classroom-qr-dialog').evaluate(d=>{const r=d.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&d.scrollWidth<=d.clientWidth;});
    assert(fit,'Survey dialog fits '+width);
    await t.screenshot({path:path.join(out,`survey-${width}.png`)});
    await closeQR();

  }
  pass('320–1440px: identical styles, equal spacing, same row, no overflow');
  for(const open of [true,false])for(const locked of [false,true]){
    await t.evaluate(async ({open,locked})=>{
      const room=new URLSearchParams(location.search).get('room');
      for(const change of [open?{maxPage:25}:{lockAll:true},{screenLock:locked}]){
        const response=await fetch('/api/classroom/'+room,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(change)});
        if(!response.ok)throw Error(await response.text());
      }
    },{open,locked});
    await t.waitForFunction(({open,locked})=>classroom.screenLocked===locked&&Boolean(classroom.openPages.length)===open,{open,locked});
    assert(await board.isEnabled());
    await board.click();assert.equal(await decodeQR(),surveyURL);await closeQR();

  }
  pass('Survey QR decodes in all four visibility/lock states');
  for(const method of ['escape','outside']){await board.click();await decodeQR();await closeQR(method);}
  pass('Survey ignores Escape/backdrop; close button and focus restoration');
  await s.goto(studentURL);await s.waitForFunction(()=>classroom.loaded);
  assert.equal(await s.locator('#classroom-survey-qr-open').isVisible(),false);
  assert.equal(await s.locator('#classroom-board-link').getAttribute('href'),'/board?room='+room);
  await t.locator('#classroom-qr-open').click();await t.locator('#classroom-qr-canvas').waitFor({state:'visible'});
  assert.equal(await decodeQR(),studentURL);
  assert.equal(await s.locator('#classroom-qr-open').isVisible(),false);
  assert.equal(await t.locator('#classroom-board-link').getAttribute('href'),'/board?room='+room);
  pass('Both student buttons hidden; original board link preserved; entry QR decodes unchanged');

  await t.evaluate(async room=>{for(const change of [{maxPage:25},{screenLock:false}]){const r=await fetch('/api/classroom/'+room,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(change)});if(!r.ok)throw Error(await r.text())}},room);
  // Start the posting scenario after the prior lock/unlock scenario has settled.
  await s.reload();await s.waitForFunction(()=>classroom.loaded&&classroom.openPages.length===25&&!classroom.screenLocked&&!document.querySelector('#classroom-screen-overlay[open]'));
  await s.evaluate(()=>{setCurrentGame('<html><body>가짜 플래피 작품</body></html>');go(24)});
  await s.getByLabel('이름 또는 닉네임',{exact:true}).fill('가짜 학생');await s.getByLabel('작품 제목',{exact:true}).fill('로컬 재등록');
  assert.deepEqual(await s.locator('.share-form input').evaluateAll(inputs=>inputs.map(e=>e.value)),['가짜 학생','로컬 재등록']);
  await s.getByRole('button',{name:'게시하기',exact:true}).click();await s.getByRole('button',{name:'내 작품 업데이트',exact:true}).waitFor({timeout:10000}).catch(async e=>{console.error('Publish status:',await s.locator('.inline-status').allTextContents());throw e});
  let oldId=await s.evaluate(()=>classroomWorkClient.current().id);
  await artwork.prepare('INSERT INTO board_work_hearts(work_id,client_hash) VALUES (?1,?2)').bind(oldId,'old-heart-fixture').run();
  for(let i=0;i<2;i++){
    const current=await s.evaluate(()=>classroomWorkClient.current());
    await t.evaluate(async({room,current})=>{const r=await fetch('/api/classroom/'+room+'/works/'+current.id,{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedRevision:current.revision})});if(!r.ok)throw Error(await r.text())},{room,current});
    if(i===1){await s.reload();await s.waitForFunction(()=>classroom.loaded);await s.evaluate(()=>go(24));await s.getByRole('button',{name:'게시하기',exact:true}).waitFor();assert.match(await s.locator('.inline-status').textContent(),/다시 올릴 수/)}
    await s.getByLabel('작품 제목',{exact:true}).fill('고친 작품 '+i);
    await s.getByRole('button',{name:/^(내 작품 업데이트|게시하기)$/}).click();await s.waitForFunction(old=>classroomWorkClient.current()?.id&&classroomWorkClient.current().id!==old,oldId);await s.getByRole('button',{name:'내 작품 업데이트',exact:true}).waitFor();
    const next=await s.evaluate(()=>classroomWorkClient.current());assert.notEqual(next.id,oldId);assert.equal(next.revision,1);
    assert.equal((await artwork.prepare('SELECT COUNT(*) n FROM board_work_hearts WHERE work_id=?1').bind(next.id).first()).n,0);oldId=next.id;
  }
  assert.equal((await classroom.prepare('SELECT COUNT(*) n FROM classroom_works WHERE deleted_at IS NULL').first()).n,1);
  pass('새 준비본 실제 학생 화면: 게시→교사 삭제→재등록 반복·새로고침·좋아요 미승계');

  assert.deepEqual(errors,[]);assert.deepEqual(externalRequests,[]);
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({results,screenshots,errors,externalRequests,productionWrites:0},null,2));
}finally{if(browser)await browser.close();await mf.dispose();}

