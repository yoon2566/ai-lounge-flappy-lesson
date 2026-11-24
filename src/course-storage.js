// Small progress commits before large strings. Same-room tabs serialize the
// whole commit so one tab cannot retire a revision another tab still needs.
function createCourseStorage(key, report) {
 'use strict';
 const DB='flappy-image-course-large-v1', TABLE='courses', META='__flappySave', REF='__flappyLarge', FAILED='__flappySaveFailure';
 const FAILURE='이 컴퓨터에 저장하지 못했어요. 새로고침하지 말고 게시판에 올리거나 파일로 내려받으세요.';
 const SUCCESS='이 브라우저에 진행 상황을 저장했습니다.';
 const READING='저장해 둔 작품을 불러오고 있어요…', MISS=key+':unread';
 let opening, sequence=0, tail=Promise.resolve(), lastJSON, revision, committedRevision, legacy=false, reloadNeeded=false;
 function tell(ok){report(ok?SUCCESS:FAILURE);return ok;}
 function read(){try{return JSON.parse(localStorage.getItem(key)||'null')}catch{return null}}
 function write(value){try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}}
 function open(){
  if(opening)return opening;
  const attempt=opening=new Promise((resolve,reject)=>{
   let request,finished=false;
   const end=(error,db)=>{if(finished){db?.close();return}finished=true;clearTimeout(timer);error?reject(error):resolve(db)};
   const timer=setTimeout(()=>end(Error('IndexedDB open timeout')),2500);
   try{
    request=indexedDB.open(DB,1);
    request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(TABLE))request.result.createObjectStore(TABLE)};
    request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();opening=null};end(null,db)};
    request.onerror=()=>end(request.error||Error('IndexedDB unavailable'));
    request.onblocked=()=>end(Error('IndexedDB blocked'));
   }catch(error){end(error)}
  });
  // A failed open must not be kept: one slow start (the 2.5 s limit) used to send every later save of that tab to
  // the localStorage fallback, which overflows as soon as the first image arrives. The next call tries again.
  attempt.catch(()=>{if(opening===attempt)opening=null});
  return attempt;
 }
 async function transaction(mode,work){
  const db=await open();
  return new Promise((resolve,reject)=>{
   let tx,result,finished=false;
   const end=(error)=>{if(finished)return;finished=true;clearTimeout(timer);error?reject(error):resolve(result)};
   const timer=setTimeout(()=>{end(Error('IndexedDB transaction timeout'));try{tx?.abort()}catch{}},4000);
   try{
    tx=db.transaction(TABLE,mode);
    tx.oncomplete=()=>end();tx.onabort=()=>end(tx.error||Error('IndexedDB transaction aborted'));tx.onerror=()=>{};
    const request=work(tx.objectStore(TABLE));
    if(request)request.onsuccess=()=>{result=request.result};
   }catch(error){end(error)}
  });
 }
 // The existing three-room cleanup runs first. Remove only corresponding large
 // records whose room progress key is absent; keep visit records and board keys.
 async function prune(){
  try{
   const keys=await transaction('readonly',store=>store.getAllKeys()),removed=[];
   for(const name of keys)if(typeof name==='string'&&/^flappy-image-course-20261025-v1:(?:teacher:)?room:[0-9]{6}$/.test(name)&&name!==key&&localStorage.getItem(name)===null)removed.push(name);
   if(removed.length)await transaction('readwrite',store=>{for(const name of removed)store.delete(name)});
  }catch{}
 }
 function split(value){
  const values={};
  function walk(item,path=[]){
   if(typeof item==='string'&&(path[0]==='gameHTML'||item.startsWith('data:')||item.length>2048)){
    const id=JSON.stringify(path);values[id]=item;return {[REF]:id};
   }
   if(Array.isArray(item))return item.map((v,i)=>walk(v,[...path,i]));
   if(item&&typeof item==='object')return Object.fromEntries(Object.entries(item).filter(([name])=>name!==META&&name!==FAILED).map(([name,v])=>[name,walk(v,[...path,name])]));
   return item;
  }
  return {small:walk(value),values};
 }
 function join(value,values){
  if(Array.isArray(value))return value.map(v=>join(v,values));
  if(value&&typeof value==='object'){
   if(Object.keys(value).length===1&&typeof value[REF]==='string')return values[value[REF]]??'';
   return Object.fromEntries(Object.entries(value).filter(([name])=>name!==META).map(([name,v])=>[name,join(v,values)]));
  }
  return value;
 }
 function smallWrite(small,id){
  const value={...small,[META]:{version:1,revision:id,reserve:' '.repeat(1024)}};
  if(write(value))return true;
  delete value[META].reserve;return write(value);
 }
 function versions(record){return record?[record,...(Array.isArray(record.previous)?record.previous:[])]:[];}
 async function commitLarge(id,values,small){
  // localStorage and IndexedDB cannot share one transaction. Keep the large
  // revision still referenced by the small progress until its pointer commits.
  await transaction('readwrite',store=>{
   const request=store.get(key);
   request.onsuccess=()=>{
    try{
     const needed=new Set([read()?.[META]?.revision,committedRevision]);
     const previous=versions(request.result).filter(item=>item?.revision!==id&&needed.has(item?.revision)).slice(0,2).map(({revision,values,small})=>({revision,values,...(small?{small}:{})}));
     store.put({version:2,revision:id,values,small,previous},key);
    }catch{store.transaction.abort()}
   };
  });
 }
 function missingReferences(value,values){
  if(!value||typeof value!=='object')return false;
  if(Object.keys(value).length===1&&typeof value[REF]==='string')return !Object.prototype.hasOwnProperty.call(values,value[REF]);
  return Object.entries(value).some(([name,item])=>name!==META&&missingReferences(item,values));
 }
 async function load(){
  const saved=read();legacy=Boolean(saved&&!saved[META]&&!saved[FAILED]);
  void prune();
  if(!saved||typeof saved!=='object'||Array.isArray(saved))return {};
  if(!saved[META]){if(saved[FAILED])tell(false);delete saved[FAILED];return saved;}
  // A slow start can time out the first open or read. Going on with empty large values lets the next saves replace
  // the stored game and images for good, so the read is tried twice more.
  let stored,unread=true;
  for(let attempt=0;attempt<3&&unread;attempt++){
   if(attempt){report(READING);await new Promise(resolve=>setTimeout(resolve,1200));}
   try{stored=await transaction('readonly',store=>store.get(key));unread=false;if(attempt)report('');}catch{}
  }
  // Still unreadable: the first time, ask the page to load itself again (reloadNeeded) before anything is saved over
  // the stored work. Only when the reload fails the same way does the lesson go on without it, as it used to.
  if(unread){
   // The count of misses in a row lives in sessionStorage; if it cannot be both read and written, do not ask for
   // a reload at all (the page would reload forever).
   let misses=1;try{const seen=Number(sessionStorage.getItem(MISS))||0;sessionStorage.setItem(MISS,String(seen+1));misses=seen;}catch{}
   if(!misses){reloadNeeded=true;return join(saved,{});}
  }else try{sessionStorage.removeItem(MISS);}catch{}
  try{
   if(unread)throw Error('Stored work unreadable');
   let record=versions(stored).find(item=>item.revision===saved[META].revision),progress=saved;
   // Old browsers without Web Locks can still race with another tab. The
   // atomic IDB snapshot is a coherent fallback, never an empty replacement.
   if(!record&&stored?.small&&stored.values){record=stored;progress=stored.small;tell(false)}
   if(!record)throw Error('Missing large values');
   const restored=join(progress,record.values);
   // If a newer image could not commit, keep the previously saved game and
   // available images instead of discarding every large value with it.
   const incomplete=missingReferences(progress,record.values);
   if(incomplete)tell(false);
   lastJSON=incomplete?undefined:JSON.stringify(record.values);revision=committedRevision=record.revision;return restored;
  }catch{tell(false);return join(saved,{})}
 }
 function save(state, migrating=false){
  const current=++sequence,{small,values}=split(state),json=JSON.stringify(values);
  if(json!==lastJSON){lastJSON=json;revision=globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random()}
  const id=revision;
  const fullFallback=()=>write(join(small,values));
  const commit=async()=>{
   // Typing changes small inputs on every keystroke. Keep only the latest
   // queued snapshot, and do not rewrite unchanged megabytes for those inputs.
   if(current!==sequence)return false;
   // On initial legacy migration retain the full original until IDB commits.
   // A small-value failure must not destroy the last complete large snapshot.
   const persisted=read(),persistedRevision=persisted?.[META]?.revision;
   const smallOK=migrating?true:persisted&&!persisted[META]?write({...join(small,split(persisted).values),[FAILED]:true}):smallWrite(small,persistedRevision||committedRevision||id);
   if(!smallOK)tell(false);
   try{
    if(committedRevision!==id||persistedRevision!==id){
     await commitLarge(id,values,small);
     committedRevision=id;
    }
    if(current!==sequence)return true;
    const ok=smallWrite(small,id);return tell(ok);
   }catch{
    if(current!==sequence)return false;
    // IDB denied: the previous all-in-localStorage format remains usable.
    // If that is too big, the independent small write above remains intact.
    const ok=fullFallback();return tell(ok);
   }
  };
  const job=tail.then(()=>globalThis.navigator?.locks?.request?globalThis.navigator.locks.request('flappy-course-save:'+key,commit):commit()).catch(()=>{if(current===sequence)tell(false);return false});
  tail=job;return job;
 }
 return {load,save,migrate:state=>legacy?save(state,true):Promise.resolve(),flush:()=>tail,get reloadNeeded(){return reloadNeeded}};
}
