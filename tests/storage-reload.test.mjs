// Disposable local HTTP origin, real Chrome IndexedDB; no production/file navigation.
// What happens when the stored game and images cannot be opened or read (src/course-storage.js):
// a failed open is tried again, a failed read is tried again, and only then is the page asked to load itself once more.
import fs from 'node:fs';
import http from 'node:http';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE_PATH||'C:/Users/User/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core');
const source=fs.readFileSync(new URL('../src/course-storage.js',import.meta.url),'utf8');
const server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><title>Storage reload</title>')});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({headless:true,channel:'chrome'}),failures=[];
try{
 for(const scenario of ['open-fails-once-at-load','read-fails-then-reload-works','read-fails-twice','open-fails-once-while-saving']){
  const context=await browser.newContext();
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  const page=await context.newPage();page.on('pageerror',e=>failures.push(e.message));await page.goto(origin);await page.addScriptTag({content:source});
  const actual=await page.evaluate(async scenario=>{
   const key='flappy-image-course-20261025-v1:room:123456',messages=[],make=()=>createCourseStorage(key,message=>messages.push(message));
   const saved={page:14,gameHTML:'<html>saved game</html>',assets:{bird:'data:image/png;base64,SAVED'}},later={...saved,page:15,gameHTML:'<html>later game</html>'};
   // Reads the stored record with the untouched browser functions. Opening may be the first open of this origin, so
   // it creates the table the same way the page does.
   const record=()=>new Promise((resolve,reject)=>{const q=originalOpen.call(indexedDB,'flappy-image-course-large-v1',1);q.onupgradeneeded=()=>{if(!q.result.objectStoreNames.contains('courses'))q.result.createObjectStore('courses')};q.onsuccess=()=>{try{const db=q.result,t=db.transaction('courses','readonly'),r=originalGet.call(t.objectStore('courses'),key);r.onsuccess=()=>resolve(r.result);t.oncomplete=()=>db.close();t.onabort=()=>reject(t.error)}catch(error){reject(error)}};q.onerror=()=>reject(q.error)});
   const originalOpen=IDBFactory.prototype.open,originalGet=IDBObjectStore.prototype.get,out={};
   const failOpenOnce=()=>{let failed=false;IDBFactory.prototype.open=function(...args){if(!failed){failed=true;throw new DOMException('Fixture open failure','UnknownError')}return originalOpen.apply(this,args)}};
   if(scenario==='open-fails-once-while-saving'){
    // No load first: the very first open of this tab is the one that fails.
    failOpenOnce();const storage=make();
    out.first=await storage.save(saved);out.afterFirst=Boolean(await record());
    out.second=await storage.save(later);const stored=await record();out.afterSecond=stored?.values?Object.values(stored.values).includes('<html>later game</html>'):false;
    IDBFactory.prototype.open=originalOpen;out.restored=await make().load();out.pointer=Boolean(JSON.parse(localStorage.getItem(key)).__flappySave);
    return {...out,messages};
   }
   let storage=make();await storage.load();await storage.save(saved);await storage.flush();messages.length=0;
   if(scenario==='open-fails-once-at-load'){
    failOpenOnce();storage=make();const started=performance.now();out.restored=await storage.load();out.waited=performance.now()-started;out.reloadNeeded=storage.reloadNeeded;
    IDBFactory.prototype.open=originalOpen;return {...out,messages};
   }
   IDBObjectStore.prototype.get=function(){throw new DOMException('Fixture read failure','UnknownError')};
   storage=make();out.firstLoad=await storage.load();out.firstReload=storage.reloadNeeded;out.counted=sessionStorage.getItem(key+':unread');out.firstMessages=messages.splice(0);
   // The page reloads itself here and has saved nothing: the stored work must be untouched.
   out.untouched=Object.values((await record()).values).includes('<html>saved game</html>');
   if(scenario==='read-fails-then-reload-works'){
    IDBObjectStore.prototype.get=originalGet;storage=make();out.restored=await storage.load();out.secondReload=storage.reloadNeeded;out.counterCleared=sessionStorage.getItem(key+':unread')===null;
    return {...out,messages};
   }
   // read-fails-twice: the reload failed the same way, so the lesson goes on without the stored work, as it used to.
   storage=make();out.secondLoad=await storage.load();out.secondReload=storage.reloadNeeded;out.secondMessages=messages.splice(0);
   IDBObjectStore.prototype.get=originalGet;await storage.save(later);out.recovered=await make().load();
   return {...out,messages};
  },scenario);
  if(scenario==='open-fails-once-at-load'){
   assert.equal(actual.restored.gameHTML,'<html>saved game</html>');assert.equal(actual.restored.assets.bird,'data:image/png;base64,SAVED');assert.equal(actual.restored.page,14);
   assert.equal(actual.reloadNeeded,false);assert.ok(actual.waited>1000&&actual.waited<6000,'one retry after about 1.2 s: '+actual.waited);
   assert.ok(actual.messages.includes('저장해 둔 작품을 불러오고 있어요…'));assert.ok(!actual.messages.some(m=>m.includes('못했어요')),'no failure notice');
  }
  if(scenario==='read-fails-then-reload-works'||scenario==='read-fails-twice'){
   assert.equal(actual.firstReload,true);assert.equal(actual.firstLoad.gameHTML,'');assert.equal(actual.firstLoad.page,14);assert.equal(actual.counted,'1');assert.equal(actual.untouched,true);
   assert.ok(!actual.firstMessages.some(m=>m.includes('못했어요')),'the page reloads instead of showing a failure');
  }
  if(scenario==='read-fails-then-reload-works'){assert.equal(actual.restored.gameHTML,'<html>saved game</html>');assert.equal(actual.restored.assets.bird,'data:image/png;base64,SAVED');assert.equal(actual.secondReload,false);assert.equal(actual.counterCleared,true);}
  if(scenario==='read-fails-twice'){
   assert.equal(actual.secondReload,false,'no reload loop');assert.equal(actual.secondLoad.gameHTML,'');assert.ok(actual.secondMessages.some(m=>m.includes('저장하지 못했어요')));
   assert.equal(actual.recovered.gameHTML,'<html>later game</html>','new work is saved again');
  }
  if(scenario==='open-fails-once-while-saving'){
   assert.equal(actual.first,true,'the first save falls back to localStorage');assert.equal(actual.afterFirst,false);
   assert.equal(actual.second,true);assert.equal(actual.afterSecond,true,'the next save opens the database again instead of staying on the fallback');
   assert.equal(actual.pointer,true);assert.equal(actual.restored.gameHTML,'<html>later game</html>');
  }
  console.log('PASS '+scenario);await context.close();
 }
 assert.deepEqual(failures,[]);
}finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
