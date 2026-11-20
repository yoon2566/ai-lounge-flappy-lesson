// Local only: with the nickname error shown, the share card must not scroll and its buttons must stay visible.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE_PATH||'C:/Users/User/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const root=path.resolve(import.meta.dirname,'..'),work=fs.mkdtempSync(path.join(os.tmpdir(),'share-layout-'));
for(const n of ['src','assets','build-lesson.mjs','vendor'])fs.cpSync(path.join(root,n),path.join(work,n),{recursive:true});
fs.cpSync(path.join(root,'output/nickname-20261120/assets'),path.join(work,'dist'),{recursive:true});
execFileSync(process.execPath,[path.join(work,'build-lesson.mjs')],{cwd:work,stdio:'ignore'});
const dist=path.join(work,'dist'),types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.webp':'image/webp'};
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://local');if(u.pathname.startsWith('/api/')){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({item:null}))}const f=path.resolve(dist,'.'+(u.pathname==='/'?'/lesson.html':u.pathname));if(!f.startsWith(dist)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){res.writeHead(404);return res.end()}res.setHeader('Content-Type',types[path.extname(f)]||'application/octet-stream');res.end(fs.readFileSync(f))});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({channel:'chrome',headless:false}),errors=[];
try{
 for(const [w,h] of [[1440,900],[1180,820],[1024,768],[820,1180],[768,1024],[600,960]]){
  const page=await browser.newPage({viewport:{width:w,height:h}});page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  await page.goto(origin+'/lesson.html');
  await page.evaluate(async()=>{await document.fonts.ready;state.gameHTML=data.sourceGames.practice;go(24)});await page.waitForTimeout(400);
  await page.locator('input[aria-label="별명"]').fill('가');
  await page.getByRole('button',{name:/게시하기|내 작품 업데이트|게시 다시/}).click();await page.waitForTimeout(250);
  const r=await page.evaluate(()=>{const c=document.querySelector('.share-slide .content'),cr=c.getBoundingClientRect();return {status:document.querySelector('.share-slide .inline-status').textContent,over:c.scrollHeight-c.clientHeight,buttons:[...c.querySelectorAll('button')].map(b=>{const r=b.getBoundingClientRect();return {t:b.textContent.trim(),inside:r.top>=cr.top-1&&r.bottom<=cr.bottom+1&&r.height>0}})}});
  assert.match(r.status,/2~12자/);assert(r.over<=0,`${w}: card scrolls by ${r.over}px`);
  assert.deepEqual(r.buttons.map(b=>b.t),['HTML 다운로드','게시판 열기'],`${w}: buttons present`);
  assert(r.buttons.every(b=>b.inside),`${w}: button clipped`);
  await page.close();
 }
 assert.deepEqual(errors,[]);console.log('PASS share card has no inner scroll with nickname error');
}finally{await browser.close();server.close();fs.rmSync(work,{recursive:true,force:true})}
