// Disposable local HTTP origin, real Chrome IndexedDB; no production/file navigation.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE_PATH||'C:/Users/User/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const source=fs.readFileSync(new URL('../src/course-storage.js',import.meta.url),'utf8'),results=[];
const server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><title>Storage atomicity</title>')});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({headless:true,channel:'chrome'});
const failures=[];
try{
 for(const scenario of ['all-small-fail','final-small-fail','idb-and-full-fail','new-reference-fail','queued-latest','many-saves','legacy-record','stale-instance-idb-fail']){
  const context=await browser.newContext();
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',e=>failures.push(e.message));await page.goto(origin);await page.addScriptTag({content:source});
  const actual=await page.evaluate(async scenario=>{
   const key='flappy-image-course-20261025-v1:room:123456',messages=[];
   const old={page:2,gameHTML:'<html>previous valid game</html>',sharing:{title:'old'},assets:{bird:'data:image/png;base64,OLD'}};
   const newer={...old,page:7,gameHTML:'<html>latest valid game</html>',sharing:{title:'new'}};
   let storage=createCourseStorage(key,message=>messages.push(message));await storage.load();await storage.save(old);await storage.flush();
   if(scenario==='stale-instance-idb-fail'){
    const stale=createCourseStorage(key,message=>messages.push(message));await stale.load();
    await storage.save({...old,gameHTML:'<html>other tab version 1</html>'});await storage.save({...old,gameHTML:'<html>other tab version 2</html>'});storage=stale;
   }
   const originalSet=Storage.prototype.setItem,originalPut=IDBObjectStore.prototype.put;let writes=0;
   if(scenario==='all-small-fail')Storage.prototype.setItem=function(k,v){if(k===key)throw new DOMException('Fixture quota','QuotaExceededError');return originalSet.call(this,k,v)};
   if(scenario==='final-small-fail')Storage.prototype.setItem=function(k,v){if(k===key&&++writes>1)throw new DOMException('Fixture quota','QuotaExceededError');return originalSet.call(this,k,v)};
   if(['idb-and-full-fail','new-reference-fail','stale-instance-idb-fail'].includes(scenario)){
    Storage.prototype.setItem=function(k,v){if(k===key&&!JSON.parse(v).__flappySave)throw new DOMException('Fixture quota','QuotaExceededError');return originalSet.call(this,k,v)};
    IDBObjectStore.prototype.put=function(){throw new DOMException('Fixture transaction failure','QuotaExceededError')};
   }
   if(scenario==='new-reference-fail')newer.assets={...newer.assets,coin:'data:image/png;base64,NEW'};
   if(scenario==='queued-latest'){storage.save({...newer,gameHTML:'<html>superseded</html>'});storage.save(newer);await storage.flush()}
   else if(scenario==='many-saves'){for(let i=0;i<8;i++)await storage.save({...newer,gameHTML:'<html>version '+i+'</html>'})}
   else if(scenario==='legacy-record'){
    const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('flappy-image-course-large-v1',1);q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
    await new Promise((resolve,reject)=>{const t=db.transaction('courses','readwrite'),store=t.objectStore('courses'),q=store.get(key);q.onsuccess=()=>{const r=q.result;delete r.previous;r.version=1;store.put(r,key)};t.oncomplete=resolve;t.onabort=()=>reject(t.error)});db.close();
   }else await storage.save(newer);
   Storage.prototype.setItem=originalSet;IDBObjectStore.prototype.put=originalPut;
   storage=createCourseStorage(key,message=>messages.push(message));const restored=await storage.load();
   const snapshot=await new Promise((resolve,reject)=>{const q=indexedDB.open('flappy-image-course-large-v1',1);q.onsuccess=()=>{const db=q.result,t=db.transaction('courses','readonly'),r=t.objectStore('courses').get(key);r.onsuccess=()=>resolve(r.result);t.oncomplete=()=>db.close()};q.onerror=()=>reject(q.error)});
   // Once space recovers, an ordinary edit commits latest work and reloads it.
   await storage.save(newer);const recovered=await createCourseStorage(key,()=>{}).load();
   return {restored,recovered,previousCount:snapshot.previous?.length||0,messages};
  },scenario);
  const expected=scenario==='queued-latest'?'<html>latest valid game</html>':scenario==='many-saves'?'<html>version 7</html>':scenario==='stale-instance-idb-fail'?'<html>other tab version 2</html>':'<html>previous valid game</html>';
  assert.equal(actual.restored.gameHTML,expected,scenario);assert.equal(actual.recovered.gameHTML,'<html>latest valid game</html>',scenario+' recovery');assert.ok(actual.previousCount<=2,scenario+' bounded history');
  if(scenario==='all-small-fail')assert.equal(actual.restored.sharing.title,'old');
  if(['final-small-fail','idb-and-full-fail','new-reference-fail'].includes(scenario)){assert.equal(actual.restored.sharing.title,'new');assert.equal(actual.restored.page,7)}
  if(scenario==='new-reference-fail'){assert.equal(actual.restored.assets.bird,'data:image/png;base64,OLD');assert.equal(actual.restored.assets.coin,'')}
  if(scenario.includes('fail'))assert.ok(actual.messages.some(m=>m.includes('저장하지 못했어요')));
  results.push({scenario,previousGamePreserved:true,recovery:true,previousCount:actual.previousCount});console.log('PASS '+scenario);await context.close();
 }
 assert.deepEqual(failures,[]);
 const out=path.resolve('.build/save-fix-check/storage-atomicity-results.json');fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify({results,productionWrites:0,fileNavigation:false},null,2));
}finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
