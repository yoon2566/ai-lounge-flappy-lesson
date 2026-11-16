// Same-origin independent tabs, real IndexedDB and selective quota failures.
import fs from 'node:fs';import http from 'node:http';import assert from 'node:assert/strict';import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require('C:/Users/User/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const source=fs.readFileSync(new URL('../src/course-storage.js',import.meta.url),'utf8'),withoutLocks=process.env.NO_WEB_LOCKS==='1',server=http.createServer((q,r)=>r.end('<!doctype html><title>Local concurrent storage</title>'));
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({headless:true,channel:'chrome'}),errors=[];
try{
 const context=await browser.newContext();await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());const pages=[];
 for(let i=0;i<3;i++){const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(origin);if(withoutLocks)await p.evaluate(()=>Object.defineProperty(navigator,'locks',{value:undefined}));await p.addScriptTag({content:source});await p.evaluate(()=>{window.key='flappy-image-course-20261025-v1:room:123456';window.store=createCourseStorage(key,()=>{})});pages.push(p)}
 await pages[0].evaluate(async()=>{await store.load();await store.save({page:1,gameHTML:'<html>initial valid</html>'})});for(const p of pages)await p.evaluate(()=>store.load());
 const rounds=[];
 for(let round=0;round<30;round++){
  await Promise.all(pages.map((p,index)=>p.evaluate(async({round,index})=>{
   await new Promise(r=>setTimeout(r,(round+index)%4));const original=Storage.prototype.setItem;let count=0;
   // A tab may commit its IDB values but fail to commit final small metadata.
   if((round+index)%3===0)Storage.prototype.setItem=function(k,v){if(k===key&&++count>1)throw new DOMException('Fixture quota','QuotaExceededError');return original.call(this,k,v)};
   try{await store.save({page:round+1,gameHTML:'<html>round '+round+' tab '+index+'</html>'})}finally{Storage.prototype.setItem=original}
  },{round,index})));
  const result=await pages[0].evaluate(async()=>{const restored=await createCourseStorage(key,()=>{}).load();const db=await new Promise(r=>{const q=indexedDB.open('flappy-image-course-large-v1',1);q.onsuccess=()=>r(q.result)});const record=await new Promise(r=>{const q=db.transaction('courses').objectStore('courses').get(key);q.onsuccess=()=>r(q.result)});db.close();const revision=JSON.parse(localStorage.getItem(key)).__flappySave.revision;return {html:restored.gameHTML,referencedRecordExists:[record,...(record.previous||[])].some(r=>r.revision===revision),previousCount:record.previous?.length||0}});
  assert.ok(result.html.startsWith('<html>'),JSON.stringify({round,...result}));if(!withoutLocks)assert.equal(result.referencedRecordExists,true,'round '+round);assert.ok(result.previousCount<=2);rounds.push({round,referencedRecordExists:result.referencedRecordExists,previousCount:result.previousCount});
 }
 assert.deepEqual(errors,[]);fs.writeFileSync('.build/save-fix-check/storage-concurrency'+(withoutLocks?'-without-locks':'')+'-results.json',JSON.stringify({tabs:3,withoutLocks,rounds,productionWrites:0,fileNavigation:false},null,2));console.log('PASS 30 rounds × 3 tabs, selective final metadata failures, '+(withoutLocks?'atomic snapshot fallback':'persisted revision retained'));
}finally{await browser.close();await new Promise(r=>server.close(r))}
