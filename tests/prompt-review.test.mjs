// Local only: builds the lesson from src/ into a temp dir, serves it on 127.0.0.1 and checks the prompt dialog.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE_PATH||'C:/Users/User/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const root=path.resolve(import.meta.dirname,'..'),work=fs.mkdtempSync(path.join(os.tmpdir(),'prompt-review-'));
for(const n of ['src','assets','build-lesson.mjs','vendor'])fs.cpSync(path.join(root,n),path.join(work,n),{recursive:true});
fs.cpSync(path.join(root,'output/nickname-20261120/assets'),path.join(work,'dist'),{recursive:true});
execFileSync(process.execPath,[path.join(work,'build-lesson.mjs')],{cwd:work,stdio:'ignore'});
const dist=path.join(work,'dist'),types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.webp':'image/webp'};
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://local');if(u.pathname.startsWith('/api/')){res.setHeader('Content-Type','application/json');return res.end('{}')}const f=path.resolve(dist,'.'+(u.pathname==='/'?'/lesson.html':u.pathname));if(!f.startsWith(dist)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end()}res.setHeader('Content-Type',types[path.extname(f)]||'application/octet-stream');res.end(fs.readFileSync(f))});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({channel:'chrome',headless:false}),errors=[];
try{
 const page=await browser.newPage({viewport:{width:1180,height:820}});page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
 await page.goto(origin+'/lesson.html');
 const html='<!doctype html><html><body><canvas></canvas><script>window.x=1</script></body></html>';
 await page.evaluate(h=>{window.__p=openLessonPromptDialog({value:'새가 하늘을 난다'});window.__p.update({busy:true,message:'만드는 중'});window.__p.showGame({html:h,onNext(){}});},html);
 const q=t=>page.locator('dialog.prompt-dialog button',{hasText:t});
 await q('프롬프트 고치기').click();
 assert.equal(await page.evaluate(()=>__p.phase),'prompt');
 const view=q('만든 게임 다시 보기');
 assert(await view.isVisible(),'review button visible when prompt unchanged');
 assert(await q('게임 만들기').isVisible(),'generate button still there');
 const ta=page.locator('dialog.prompt-dialog textarea');
 await ta.fill('새가 하늘을 난다!');assert(!(await view.isVisible()),'hidden after edit');
 await ta.fill('새가 하늘을 난다');assert(await view.isVisible(),'visible again when restored');
 await view.click();
 assert.equal(await page.evaluate(()=>__p.phase),'result');
 assert(await page.locator('dialog.prompt-dialog iframe.error-game-frame').isVisible());
 await q('프롬프트 고치기').click();assert(await view.isVisible());
 // busy state hides it
 await page.evaluate(()=>__p.update({busy:true,message:'x'}));assert(!(await view.isVisible()),'hidden while busy');
 // a dialog that never produced a result never shows it
 await page.evaluate(()=>{__p.close();window.__q=openLessonPromptDialog({value:'a'})});assert(!(await view.isVisible()),'no result yet');
 assert.deepEqual(errors,[]);console.log('PASS prompt dialog review button');
}finally{await browser.close();server.close();fs.rmSync(work,{recursive:true,force:true})}
