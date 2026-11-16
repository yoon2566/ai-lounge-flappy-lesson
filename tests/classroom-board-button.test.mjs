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
const root=process.cwd(),release=path.resolve(root,process.env.QR_RELEASE||'output/board-button-20261112');
const out=path.resolve(root,process.env.QR_EVIDENCE||'evidence/board-button-20261112');fs.mkdirSync(out,{recursive:true});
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
  browser=await chromium.launch({headless:true});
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

  const board=t.locator('#classroom-board-link');
  assert.equal(await board.innerText(),'작품 게시판');
  assert.equal(await board.getAttribute('href'),'/board?room='+room);
  pass('Current teacher board link targets its room');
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
    await board.click();await t.waitForURL('**/board?room=*');
    assert.equal(new URL(t.url()).searchParams.get('room'),room);
    await t.goBack();await t.waitForFunction(()=>classroom.loaded&&classroom.isTeacher);
  }
  pass('Teacher follows current board link in all four visibility/lock states');
  await s.goto(studentURL);await s.waitForFunction(()=>classroom.loaded);
  assert.equal(await s.locator('#classroom-board-open').count(),0);
  assert.equal(await s.locator('#classroom-board-link').getAttribute('href'),'/board?room='+room);
  await t.locator('#classroom-qr-open').click();await t.locator('#classroom-qr-canvas').waitFor({state:'visible'});
  pass('Student button hidden; student URL matches; QR still opens');
  assert.deepEqual(errors,[]);assert.deepEqual(externalRequests,[]);
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({results,screenshots,errors,externalRequests,productionWrites:0},null,2));
}finally{if(browser)await browser.close();await mf.dispose();}

