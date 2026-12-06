// crypto.randomUUID is absent in iOS 14 and early iOS 15; keep image revisions usable.
function lessonRandomUUID(){
 if(typeof crypto.randomUUID==='function')return crypto.randomUUID();
 const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
 const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
}

// One runtime for generated previews, lesson players, downloads and the board.
const GAME_SANDBOX='allow-scripts allow-pointer-lock';
const GAME_ASSET_LABELS={background:'배경',sprite:'주인공',item:'아이템',obstacle:'장애물'};
function readGameAssets(html){
 const match=String(html||'').match(/<script\b[^>]*\bid=["']flappy-game-assets["'][^>]*>([\s\S]*?)<\/script\s*>/i);
 try{return cleanGameAssets(JSON.parse(match?.[1]||'{}'));}catch{return {};}
}
function cleanGameAssets(assets){
 const result={};
 for(const kind of Object.keys(GAME_ASSET_LABELS)){
  const asset=assets?.[kind];
  if(asset&&typeof asset.url==='string'&&((/^https?:\/\//.test(asset.url)&&asset.url.length<2048)||(/^data:image\/(?:webp|png);base64,[A-Za-z0-9+/=]+$/.test(asset.url)&&asset.url.length<3*1024*1024)))
   result[kind]={url:asset.url,width:Number(asset.width)||0,height:Number(asset.height)||0};
 }
 return result;
}
function stripGameRuntime(html){
 return String(html||'').replace(/<script\b[^>]*\bid=["'](?:flappy-image-cors-guard-v1|flappy-game-runtime-v2|flappy-game-assets|flappy-board-resize-v1)["'][^>]*>[\s\S]*?<\/script\s*>\s*/gi,'');
}
// The two guards below run inside the game document before any of the game's own scripts. Like gameRuntimeBoot they
// are embedded as source text, so each must be self-contained.
// Many generated games move a fixed amount per animation frame, so on 90–144 Hz screens they ran up to twice as fast
// as on the 60 Hz screens they were tuned on. Once the screen proves to be clearly faster than 60 Hz, the game's
// requestAnimationFrame callbacks are handed out 60 times a second. On a 60 Hz screen calls go straight to the browser.
function gameFrameGuard(){
 const nativeFrame=window.requestAnimationFrame,nativeCancel=window.cancelAnimationFrame;
 if(typeof nativeFrame!=='function'||typeof nativeCancel!=='function')return;
 const STEP=1000/60,waiting=new Map(),gaps=[];
 let fast=false,nextId=1e9,pumping=false,last=null,credit=0,seen=null,running=null,probes=40;
 // A 60 Hz screen never shows gaps under 14.5 ms; a faster one shows them even while the page is busy.
 const note=time=>{
  if(seen!==null){const gap=time-seen;if(gap>2&&gap<50){gaps.push(gap);if(gaps.length>30)gaps.shift();if(gaps.length===30&&gaps.filter(value=>value<14.5).length>=8)fast=true;}}
  seen=time;
 };
 const pump=time=>{
  pumping=false;
  const gap=last===null?Infinity:time-last;last=time;
  credit=gap>100?STEP:Math.min(credit+gap,2*STEP);
  if(credit<STEP*.9){if(waiting.size){pumping=true;nativeFrame.call(window,pump);}return;}
  credit-=STEP;
  // `running`: the callbacks of this frame that have not been cancelled by one that ran before them.
  const batch=[...waiting];waiting.clear();running=new Set(batch.map(entry=>entry[0]));
  for(const [id,callback] of batch){if(!running.has(id))continue;try{callback(time);}catch(error){if(typeof reportError==='function')reportError(error);else setTimeout(()=>{throw error;});}}
  running=null;
 };
 window.requestAnimationFrame=function(callback){
  if(!fast)return nativeFrame.call(window,time=>{note(time);callback(time);});
  const id=nextId++;waiting.set(id,callback);if(!pumping){pumping=true;nativeFrame.call(window,pump);}return id;
 };
 window.cancelAnimationFrame=function(id){if(!waiting.delete(id)&&!running?.delete(id))nativeCancel.call(window,id);};
 // Many games wait on a start screen without asking for frames, so the screen is also measured right away: by the
 // time the player presses start it is already known whether this is a fast screen.
 const probe=time=>{note(time);if(!fast&&--probes>0)nativeFrame.call(window,probe);};
 nativeFrame.call(window,probe);
}
// Holding the space bar repeats keydown; a game that flaps on every keydown then keeps rising for as long as the key
// is held. The game gets the first press only. Typing in a text field is left alone.
function gameKeyRepeatGuard(){
 addEventListener('keydown',event=>{
  if(!event.repeat||event.code!=='Space'&&event.key!==' ')return;
  const target=event.target;if(target&&(target.isContentEditable||target.tagName==='TEXTAREA'||target.tagName==='INPUT'&&!/^(?:button|submit|reset|checkbox|radio|range|color|file|image)$/.test(target.type||'')))return;
  event.stopImmediatePropagation();event.preventDefault();
 },true);
}
function gameRuntimeBoot(config){
 const expected=Object.entries(config.assets),loaded=new Set(),drawn=new Set(),errors=[];
 let pageReady=false;
 const absolute=value=>{try{return new URL(String(value),config.hostedOrigin+'/').href;}catch{return String(value);}};
 const kindByURL=new Map();for(const [kind,asset]of expected){const url=absolute(asset.url);kindByURL.set(url,[...(kindByURL.get(url)||[]),kind]);}
 function report(){if(config.token)parent.postMessage({channel:'flappy-game-runtime',token:config.token,ready:pageReady,loaded:[...loaded],drawn:[...drawn],errors:[...errors]},'*');}
 function fail(message){message=String(message||'게임을 실행하지 못했습니다.').slice(0,220);if(!errors.includes(message)&&errors.length<5){errors.push(message);report();}}
 // Not failures of the game: Chrome reports a skipped ResizeObserver delivery as an error, and a sandboxed frame
 // turns down sound autoplay, fullscreen and orientation lock by rejecting a promise. The game keeps running in all
 // of these, and one such report used to lock "확인하고 다음 단계" for good.
 addEventListener('error',event=>{if(event.message&&!/^ResizeObserver loop/.test(event.message))fail(event.message);});
 // (Inside the frame Chrome turns a fullscreen request down with a plain TypeError, so those are known by their text.)
 addEventListener('unhandledrejection',event=>{const reason=event.reason;if(!/^(?:NotAllowedError|NotSupportedError|SecurityError|AbortError)$/.test(reason?.name||'')&&!/Disallowed by permissions policy|Permissions check failed|fullscreen (?:request|error)|Fullscreen request denied|can only be initiated by a user gesture|play\(\) (?:failed|request was interrupted)/i.test(reason?.message||''))fail(reason?.message||reason);});
 // Sandbox restrictions stay in place. Only unavailable storage gets a memory fallback.
 for(const name of ['localStorage','sessionStorage']){
  try{window[name].getItem('flappy-storage-check');}catch{
   const values=new Map();
   const storage={getItem:key=>values.get(String(key))??null,setItem:(key,value)=>values.set(String(key),String(value)),removeItem:key=>values.delete(String(key)),clear:()=>values.clear(),key:index=>[...values.keys()][index]??null,get length(){return values.size;}};
   try{Object.defineProperty(window,name,{configurable:true,value:new Proxy(storage,{get:(target,key)=>key in target?target[key]:target.getItem(key),set:(target,key,value)=>{target.setItem(key,value);return true;}})});}catch{}
  }
 }
 const proto=HTMLImageElement.prototype,src=Object.getOwnPropertyDescriptor(proto,'src'),setAttribute=proto.setAttribute;
 function prepare(image,value){
  try{const url=new URL(String(value),config.hostedOrigin+'/');if(url.origin===config.hostedOrigin&&/^\/(images|assets)\//.test(url.pathname)){image.crossOrigin='anonymous';return url.href;}}catch{}
  return value;
 }
 if(src?.set&&src.configurable)Object.defineProperty(proto,'src',{...src,set(value){src.set.call(this,prepare(this,value));}});
 proto.setAttribute=function(name,value){return setAttribute.call(this,name,String(name).toLowerCase()==='src'?prepare(this,value):value);};
 function visible(node){
  if(!node?.isConnected||!node.getBoundingClientRect)return false;
  const rect=node.getBoundingClientRect(),style=getComputedStyle(node);
  return rect.width>0&&rect.height>0&&rect.right>0&&rect.bottom>0&&rect.left<innerWidth&&rect.top<innerHeight&&style.display!=='none'&&style.visibility!=='hidden'&&Number(style.opacity)>0;
 }
 function shown(kinds){let changed=false;for(const kind of kinds)if(config.assets[kind]&&!drawn.has(kind)){drawn.add(kind);changed=true;}if(changed)report();}
 const canvasSources=new WeakMap(),patternSources=new WeakMap();
 function sourceKinds(source){
  if(source instanceof HTMLImageElement){const kinds=kindByURL.get(absolute(source.currentSrc||source.src));return source.complete&&source.naturalWidth&&kinds?kinds:[];}
  return [...(canvasSources.get(source)||[])];
 }
 function inCanvas(context,bounds){
  if(!bounds)return true;
  const [x,y,w,h]=bounds;if(!w||!h)return false;const m=context.getTransform();
  const points=[[x,y],[x+w,y],[x,y+h],[x+w,y+h]].map(([a,b])=>({x:m.a*a+m.c*b+m.e,y:m.b*a+m.d*b+m.f}));
  return Math.max(...points.map(p=>p.x))>0&&Math.max(...points.map(p=>p.y))>0&&Math.min(...points.map(p=>p.x))<context.canvas.width&&Math.min(...points.map(p=>p.y))<context.canvas.height;
 }
 function record(context,kinds,bounds){
  if(!kinds.length||!inCanvas(context,bounds))return;
  const existing=canvasSources.get(context.canvas)||new Set();for(const kind of kinds)existing.add(kind);canvasSources.set(context.canvas,existing);
  if(context.globalAlpha>0&&context.globalCompositeOperation!=='destination-out'&&visible(context.canvas))shown(kinds);
 }
 for(const contextProto of (config.token&&expected.length?[globalThis.CanvasRenderingContext2D?.prototype,globalThis.OffscreenCanvasRenderingContext2D?.prototype]:[]).filter(Boolean)){
  const draw=contextProto.drawImage,pattern=contextProto.createPattern,fill=contextProto.fill,fillRect=contextProto.fillRect;
  contextProto.drawImage=function(source,...args){const result=draw.call(this,source,...args);if(drawn.size<expected.length){const bounds=args.length===8?args.slice(4):args.length===4?args:[...args,source.naturalWidth||source.width,source.naturalHeight||source.height];record(this,sourceKinds(source),bounds);}return result;};
  contextProto.createPattern=function(source,...args){const result=pattern.call(this,source,...args);if(result)patternSources.set(result,sourceKinds(source));return result;};
  contextProto.fill=function(...args){const result=fill.apply(this,args);record(this,patternSources.get(this.fillStyle)||[]);return result;};
  contextProto.fillRect=function(...args){const result=fillRect.apply(this,args);record(this,patternSources.get(this.fillStyle)||[],args);return result;};
 }
 if(config.token&&expected.length&&globalThis.createImageBitmap){const create=globalThis.createImageBitmap;globalThis.createImageBitmap=async function(source,...args){const bitmap=await create.call(globalThis,source,...args);canvasSources.set(bitmap,new Set(sourceKinds(source)));return bitmap;};}
 function scanDOM(){
  if(!expected.length||drawn.size===expected.length)return;
  for(const node of document.querySelectorAll('body *')){
   if(!visible(node))continue;
   if(node instanceof HTMLImageElement)shown(sourceKinds(node));
   const background=getComputedStyle(node).backgroundImage;
   if(background!=='none')for(const [kind,asset]of expected)if(loaded.has(kind)&&background.includes(asset.url))shown([kind]);
  }
 }
 function loadAsset(kind,asset){
  const attempt=()=>new Promise((resolve,reject)=>{
   const image=new Image();image.crossOrigin='anonymous';let settled=false;
   const finish=(error)=>{if(settled)return;settled=true;clearTimeout(timer);image.onload=image.onerror=null;error?reject(error):resolve(image);};
   const timer=setTimeout(()=>finish(Error(config.labels[kind]+' 그림을 불러오는 시간이 길어졌어요. 다시 불러오기를 눌러 주세요.')),12000);
   image.onload=()=>{if(!image.naturalWidth)return finish(Error(config.labels[kind]+' 그림을 읽지 못했어요.'));Promise.resolve(image.decode?.()).then(()=>finish(),()=>finish(Error(config.labels[kind]+' 그림을 읽지 못했어요.')));};
   image.onerror=()=>finish(Error(config.labels[kind]+' 그림을 불러오지 못했어요. 다시 불러오기를 눌러 주세요.'));image.src=asset.url;
  });
  return attempt().catch(()=>attempt());
 }
 const images={};
 const ready=Promise.all(expected.map(async([kind,asset])=>{const image=await loadAsset(kind,asset);images[kind]=image;loaded.add(kind);report();return image;})).then(()=>images);
 ready.catch(error=>fail(error.message));
 window.FlappyLessonImages={images,ready};
 function removeLegacyImageSettings(){
  // Hide controls after initialization, retaining nodes used by game event handlers.
  const imageURL=/이미지\s*(?:URL|주소)|(?:image|sprite|background|bird|owl|pipe|pillar|obstacle)[\s_-]*(?:url|URL)|(?:url|URL)[\s_-]*(?:image|sprite|background|bird|owl|pipe|pillar|obstacle)/i;
  const imageAction=/^(?:(?:이미지|그림)\s*(?:적용|불러오기|초기화|삭제)|(?:apply|load|reset)\s*images?)\s*$/i;
  const defaultAction=/^(?:기본\s*도형(?:으로(?:\s*(?:돌아가기|되돌리기))?)?|(?:use\s*)?default\s*shapes?)\s*$/i;
  const imageNote=/(?:비워\s*두면|비우면).*(?:도형|이미지)|이미지\s*(?:URL|주소).*(?:적용하면|입력하면).*(?:그림|이미지)/i;
  const hidden=new Set();
  const hide=node=>{node.setAttribute('data-flappy-image-settings','');if(node.style.getPropertyValue('display')!=='none'||node.style.getPropertyPriority('display')!=='important')node.style.setProperty('display','none','important');hidden.add(node);};
  if(!document.getElementById('flappy-image-settings-style')){const style=document.createElement('style');style.id='flappy-image-settings-style';style.textContent='[data-flappy-image-settings]{display:none!important}';(document.head||document.documentElement).append(style);}
  for(const input of document.querySelectorAll('input:not([type="button"]):not([type="submit"]),textarea')){
   const labels=[...(input.labels||[])];
   const hint=[input.id,input.name,input.placeholder,input.getAttribute('aria-label'),...labels.map(n=>n.textContent)].join(' ');
   let row=input.parentElement;
   const rowText=row&&row!==document.body&&!row.querySelector('canvas,iframe,button,[role="button"],a')&&row.querySelectorAll('input,textarea,select').length===1&&row.textContent.length<200?row.textContent:'';
   if(!imageURL.test(hint+' '+rowText)&&!(/\.(png|webp|jpe?g|gif|svg)(?:$|[?#])/i.test(input.placeholder||'')&&/https?:/i.test(input.placeholder||'')))continue;
   hide(input);labels.forEach(hide);
   // Only hide compact settings containers; never hide game or nickname controls.
   for(let depth=0;row&&row!==document.body&&depth<3;depth++,row=row.parentElement){
    if(row.querySelector('canvas,svg,iframe,img')||row.textContent.length>600)break;
    const fields=[...row.querySelectorAll('input,textarea,select')];
    if(fields.some(field=>field!==input&&field.style.display!=='none'&&!imageURL.test([field.id,field.name,field.placeholder,...(field.labels||[])].join(' '))&&!/\.(png|webp|jpe?g|gif|svg)/i.test(field.placeholder||'')))break;
    if([...row.querySelectorAll('button')].some(button=>!/(적용|불러오기|이미지|apply|load)/i.test(button.textContent)&&!defaultAction.test(button.textContent.trim())))break;
    if(fields.length&&imageURL.test(row.textContent+' '+hint))hide(row);
   }
  }
  // Some generated games place the action row and help text outside the URL
  // field wrappers, or recreate them after restart. Hide those independently.
  for(const button of document.querySelectorAll('button,input[type="button"],input[type="submit"],[role="button"]')){
   const text=(button.textContent||button.value||'').trim();
   const panel=button.parentElement;
   const context=panel?.textContent||'';
   const nearbyImageSettings=imageURL.test(context)||imageNote.test(context)||[...(panel?.querySelectorAll('button,input[type="button"],input[type="submit"]')||[])].some(other=>imageAction.test((other.textContent||other.value||'').trim()));
   if(imageAction.test(text)||defaultAction.test(text)&&nearbyImageSettings)hide(button);
  }
  for(const note of document.querySelectorAll('p,small,label,span,div')){
   if(note.textContent.length<400&&imageNote.test(note.textContent)&&!note.querySelector('canvas,iframe,img,svg,button,input,textarea,select,a'))hide(note);
  }
  for(const node of hidden){
   for(let row=node.parentElement,depth=0;row&&row!==document.body&&depth<3;row=row.parentElement,depth++){
    if(row.querySelector('canvas,iframe,img,svg,video')||row.textContent.length>800)break;
    const controls=[...row.querySelectorAll('button,input,textarea,select,a,[role="button"]')];
    if(!controls.length||controls.some(control=>!control.hasAttribute('data-flappy-image-settings')))break;
    hide(row);
   }
  }
 }
 function pageLoaded(){requestAnimationFrame(()=>requestAnimationFrame(()=>{removeLegacyImageSettings();let pending=false;new MutationObserver(()=>{if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;removeLegacyImageSettings();});}).observe(document.body,{childList:true,subtree:true,characterData:true});dispatchEvent(new Event('resize'));setTimeout(()=>{pageReady=true;scanDOM();report();},350);}));}
 if(document.readyState==='complete')pageLoaded();else addEventListener('load',pageLoaded,{once:true});
 if(config.token&&expected.length){const scanTimer=setInterval(()=>{scanDOM();if(drawn.size===expected.length)clearInterval(scanTimer);},500);}
}
function safeGameHTML(html,options={}){
 if(!html)return html;
 const assets=cleanGameAssets(options.assets||readGameAssets(html)),source=stripGameRuntime(html);
 const json=value=>JSON.stringify(value).replace(/</g,'\\u003c');
 const boot='<script id="flappy-game-assets" type="application/json">'+json(assets)+'</script>'+
  '<script id="flappy-game-runtime-v2">'+[gameFrameGuard,gameKeyRepeatGuard].map(guard=>'try{('+guard.toString()+')();}catch(error){}').join('')+'('+gameRuntimeBoot.toString()+')('+json({hostedOrigin:HOST,assets,labels:GAME_ASSET_LABELS,token:options.token||''})+');</script>';
 if(/<head(?:\s[^>]*)?>/i.test(source))return source.replace(/<head(?:\s[^>]*)?>/i,tag=>tag+boot);
 if(/<html(?:\s[^>]*)?>/i.test(source))return source.replace(/<html(?:\s[^>]*)?>/i,tag=>tag+'<head>'+boot+'</head>');
 return boot+source;
}
// Embed only known images hosted by this lesson; no proxy or arbitrary URL fetch.
async function prepareOfflineGameHTML(html){
 const assets=readGameAssets(html),urls=new Set(Object.values(assets).map(asset=>asset.url).filter(url=>!url.startsWith('data:'))),normalized=html.replaceAll('\\/','/');
 for(const match of normalized.matchAll(/https?:\/\/[^\s"'<>\\]+\/images\/[a-f0-9-]{36}\.(?:webp|png)/gi))urls.add(match[0]);
 for(const match of normalized.matchAll(/["'(](\/images\/[a-f0-9-]{36}\.(?:webp|png))/gi))urls.add(new URL(match[1],location.origin==='null'?HOST:location.origin).href);
 const allowed=new Set([location.origin,HOST]);let result=html;
 for(const value of urls){const url=new URL(value);if(!allowed.has(url.origin)||!/^\/images\/[a-f0-9-]{36}\.(webp|png)$/.test(url.pathname))throw Error('이 게임의 외부 그림은 오프라인 파일에 넣을 수 없어요. 원본은 그대로 남아 있어요. 수업에서 만든 그림으로 바꿔 주세요.');
  let encoded;try{const response=await fetch(url.href,{credentials:'omit',signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error();const blob=await response.blob();if(blob.size>2*1024*1024||!['image/webp','image/png'].includes(blob.type))throw Error();encoded=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob)});}catch{throw Error('오프라인용 그림을 내려받지 못했어요. 원본은 그대로 남아 있어요. 인터넷 연결을 확인하고 다시 눌러 주세요.')}
  result=result.replaceAll(value,encoded).replaceAll(value.replaceAll('/','\\/'),encoded).replaceAll(url.pathname,encoded);
 }
 return safeGameHTML(result);
}
async function downloadOfflineGame(html,name='내가_만든_플래피게임.html'){
 const result=await prepareOfflineGameHTML(html),url=URL.createObjectURL(new Blob(['\ufeff',result],{type:'text/html;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return result;
}
function mountGameFrame(frame,html,onStatus=()=>{}){
 frame._gameCleanup?.();
 const assets=readGameAssets(html),required=Object.keys(assets),token=lessonRandomUUID();let disposed=false,received=false;
 function status(value){if(!disposed)onStatus({...value,required,valid:value.ready&&value.errors.length===0&&required.every(kind=>value.loaded.includes(kind)&&value.drawn.includes(kind))});}
 const listener=event=>{if(event.source!==frame.contentWindow||event.data?.channel!=='flappy-game-runtime'||event.data.token!==token)return;const value=event.data;if(!Array.isArray(value.errors)||!Array.isArray(value.loaded)||!Array.isArray(value.drawn))return;received=true;status(value);};
 window.addEventListener('message',listener);
 const timer=setTimeout(()=>{if(!received)status({ready:false,loaded:[],drawn:[],errors:['게임의 실행 응답을 받지 못했어요. 다시 불러오기를 눌러 주세요.']});},30000);
 frame._gameCleanup=()=>{disposed=true;clearTimeout(timer);window.removeEventListener('message',listener);};
 frame.setAttribute('sandbox',GAME_SANDBOX);frame.referrerPolicy='no-referrer';
 status({ready:false,loaded:[],drawn:[],errors:[]});frame.srcdoc=safeGameHTML(html,{assets,token});
 return frame._gameCleanup;
}
function gameStatusText(status){
 if(status.errors.length)return '실행 확인: '+status.errors[0];
 const missing=status.required.filter(kind=>!status.loaded.includes(kind));
 if(missing.length)return missing.map(kind=>GAME_ASSET_LABELS[kind]).join('·')+' 그림을 불러오고 있어요…';
 const unseen=status.required.filter(kind=>!status.drawn.includes(kind));
 if(unseen.length)return '게임을 시작해서 '+unseen.map(kind=>GAME_ASSET_LABELS[kind]).join('·')+' 그림이 나오는지 확인해 주세요.';
 return status.ready?(status.required.length?'그림과 실행 준비를 확인했어요.':'실행 준비를 확인했어요.')+' 게임을 해 본 뒤 다음 단계로 진행하세요.':'게임 실행을 확인하고 있어요…';
}

// One browser-owned post shared by the lesson and the board upload screen.
const flappyBoardClient=(()=>{
 let item=null;
 async function request(path,options={}){const response=await fetch(path,{credentials:'same-origin',cache:'no-store',...options});const data=await response.json();if(!response.ok)throw Error(data.error||'게시판 연결을 확인해 주세요.');return data;}
 function lock(run){if(!navigator.locks?.request)return Promise.reject(Error('최신 Chrome 또는 Edge에서 게시해 주세요.'));return navigator.locks.request('flappy-board-session-v1',run);}
 async function sync(){const data=await request('/api/board/mine');item=data.item;return item;}
 return {current:()=>window.classroomWorkClient?.enabled?window.classroomWorkClient.current():item,refresh:()=>window.classroomWorkClient?.enabled?Promise.resolve(window.classroomWorkClient.current()):lock(sync),save:values=>window.classroomWorkClient?.enabled?window.classroomWorkClient.save(values.title,values.html,{author:values.author}):lock(async()=>{await sync();const data=await request('/api/board',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)});item=data.item;return data;})};
})();

'use strict';
const $=id=>document.getElementById(id),cursors=[null];let page=0,nextCursor=null,busy=false,viewerRequest=null,returnFocus=null,viewerFrame=null,downloadURL=null;
const date=value=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(value);
function element(tag,cls,text){const el=document.createElement(tag);el.className=cls;if(text)el.textContent=text;return el}
function releaseViewer(){viewerFrame?._gameCleanup?.();viewerFrame=null;if(downloadURL){URL.revokeObjectURL(downloadURL);downloadURL=null;}}
async function getJson(url,options){const response=await fetch(url,{cache:'no-store',...options}),data=await response.json();if(!response.ok)throw Error(data.error||'불러오지 못했어요. 다시 시도해 주세요.');return data}
async function loadPage(target){
  if(busy)return;busy=true;$('refresh').disabled=$('previous').disabled=$('next').disabled=true;$('status').textContent='공유한 작품을 불러오고 있어요.';$('works').setAttribute('aria-busy','true');
  try{
    const data=await getJson('/api/board'+(cursors[target]?'?cursor='+encodeURIComponent(cursors[target]):''));
    page=target;nextCursor=data.nextCursor;$('works').replaceChildren();
    for(const work of data.items){
      const card=element('button','card');card.type='button';card.setAttribute('aria-label',work.title+' · '+work.author+' · 게임 해보기');
      const top=element('div','card-top');top.append(element('span','card-mark','↗'),element('span','card-size',Math.max(1,Math.round(work.bytes/1000))+' KB'));
      card.append(top,element('h3','',work.title),element('div','card-meta',work.author+' · '+date(work.created_at)),element('div','card-play','게임 해보기 →'));
      card.addEventListener('click',()=>openWork(work.id,card));$('works').append(card);
    }
    if(!data.items.length){const empty=element('div','empty');empty.append(element('strong','','아직 공유된 작품이 없어요.'),element('div','','수업 마지막 화면에서 첫 번째 게임을 공유해 보세요!'));$('works').append(empty)}
    $('status').textContent=data.items.length?('최신순 · 이 페이지에 작품 '+data.items.length+'개'):'';$('page').textContent=(page+1)+' 페이지';
  }catch(error){$('status').textContent=error.message}
  finally{busy=false;$('refresh').disabled=false;$('previous').disabled=page===0;$('next').disabled=!nextCursor;$('works').setAttribute('aria-busy','false')}
}
async function openWork(id,source){
  if(!/^[a-f0-9]{32}$/.test(id))return;
  returnFocus=source||$('refresh');viewerRequest?.abort();releaseViewer();const controller=new AbortController();viewerRequest=controller;
  const timer=setTimeout(()=>controller.abort(),20000);
  $('work-title').textContent='공유한 게임';$('work-by').textContent='';$('play').replaceChildren(element('div','viewer-loading','게임을 불러오고 있어요.'));$('download').hidden=true;$('play-hint').textContent='게임 화면을 클릭한 뒤 조작해 보세요.';
  if(!$('viewer').open)$('viewer').showModal();
  const url=new URL(location.href);url.searchParams.set('work',id);history.replaceState(null,'',url);
  try{
    const {item}=await getJson('/api/board/'+id,{signal:controller.signal});
    if(viewerRequest!==controller||!$('viewer').open)return;
    $('work-title').textContent=item.title;$('work-by').textContent=item.author+' · '+date(item.created_at);
    const frame=document.createElement('iframe');frame.title=item.title;frame.setAttribute('allow','fullscreen');viewerFrame=frame;
    const reload=()=>mountGameFrame(frame,item.html,status=>{$('play-hint').textContent=gameStatusText(status);});$('reload-game').onclick=reload;
    frame.addEventListener('load',()=>{if(frame.isConnected)frame.focus({preventScroll:true})});$('play').replaceChildren(frame);reload();
    $('download').href='#';$('download').onclick=async event=>{event.preventDefault();try{await downloadOfflineGame(item.html,(item.title.replace(/[<>:"/\\|?*]/g,'_')||'공유한_게임')+'.html');$('play-hint').textContent='그림을 담은 HTML을 내려받았어요.';}catch(error){$('play-hint').textContent=error.message}};$('download').hidden=false;
  }catch(error){if(viewerRequest===controller&&$('viewer').open)$('play').replaceChildren(element('div','viewer-loading',error.name==='AbortError'?'연결이 지연되고 있어요. 닫은 뒤 다시 열어 주세요.':error.message))}
  finally{clearTimeout(timer)}
}
function closeWork(){viewerRequest?.abort();viewerRequest=null;releaseViewer();$('play').replaceChildren();$('viewer').close();const url=new URL(location.href);url.searchParams.delete('work');history.replaceState(null,'',url);if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true})}
$('close').addEventListener('click',closeWork);$('viewer').addEventListener('cancel',event=>{event.preventDefault();closeWork()});
$('refresh').addEventListener('click',()=>{if(busy)return;cursors.splice(1);loadPage(0)});
$('previous').addEventListener('click',()=>loadPage(page-1));$('next').addEventListener('click',()=>{if(!nextCursor||busy)return;cursors[page+1]=nextCursor;loadPage(page+1)});
loadPage(0);const initialWork=new URLSearchParams(location.search).get('work');if(initialWork)openWork(initialWork);

const HOST=location.origin;
let uploadHTML='',uploadBusy=false,uploadVersion=0,uploadFrame=null,uploadValid=false;
function closeUpload(){if(uploadBusy)return;uploadVersion++;uploadHTML='';uploadValid=false;uploadFrame?._gameCleanup?.();uploadFrame=null;$('upload-preview').replaceChildren();$('upload-preview').hidden=true;$('upload-form').reset();$('upload-submit').disabled=true;$('upload-status').textContent='';$('uploader').close();$('upload-open').focus()}
$('upload-open').addEventListener('click',()=>{$('uploader').showModal();flappyBoardClient.refresh().then(item=>{$('upload-submit').textContent=item?'내 작품 업데이트':'게시하기';}).catch(error=>{$('upload-status').textContent=error.message;});});
$('upload-close').addEventListener('click',closeUpload);
$('uploader').addEventListener('cancel',event=>{event.preventDefault();closeUpload()});
$('upload-file').addEventListener('change',async()=>{
 const version=++uploadVersion;uploadHTML='';uploadValid=false;uploadFrame?._gameCleanup?.();uploadFrame=null;$('upload-submit').disabled=true;$('upload-preview').replaceChildren();$('upload-preview').hidden=true;
 const file=$('upload-file').files[0];if(!file){$('upload-status').textContent='';return}
 try{
  if(!/\.html?$/i.test(file.name))throw Error('HTML 파일(.html 또는 .htm)을 선택해 주세요.');
  if(file.size>1500000)throw Error('HTML 파일은 1.5 MB 이하로 올려 주세요.');
  const raw=await file.text();if(version!==uploadVersion)return;
  if(!/<html[\s>]/i.test(raw)||!/<\/html\s*>/i.test(raw))throw Error('완전한 HTML 문서가 아니에요. 게임을 HTML 파일로 다시 저장해 주세요.');
  const html=safeGameHTML(raw);if(new TextEncoder().encode(html).length>1500000)throw Error('HTML 파일은 1.5 MB 이하로 올려 주세요.');
  uploadHTML=html;if(!$('upload-name').value.trim())$('upload-name').value=file.name.replace(/\.html?$/i,'').slice(0,80);
  const frame=document.createElement('iframe');frame.title='업로드할 게임 미리보기';uploadFrame=frame;
  $('upload-preview').append(frame);$('upload-preview').hidden=false;mountGameFrame(frame,html,status=>{if(version!==uploadVersion)return;uploadValid=status.valid;$('upload-submit').disabled=uploadBusy||!uploadValid;$('upload-status').textContent=gameStatusText(status);});
 }catch(error){if(version===uploadVersion)$('upload-status').textContent=error.message}
});
$('upload-form').addEventListener('submit',async event=>{
 event.preventDefault();if(uploadBusy||!uploadHTML||!uploadValid)return;
 const author=$('upload-author').value.trim(),title=$('upload-name').value.trim();if(!author||!title){$('upload-status').textContent='별명과 작품 제목을 입력해 주세요.';return}if(author.length<2||author.length>12){$('upload-status').textContent='별명은 2~12자로 적어 주세요.';return}
 uploadBusy=true;for(const id of ['upload-submit','upload-file','upload-author','upload-name','upload-close'])$(id).disabled=true;$('upload-status').textContent='게시하고 있어요.';
 try{
  const data=await flappyBoardClient.save({author,title,html:uploadHTML});
  uploadBusy=false;closeUpload();cursors.splice(1);await loadPage(0);$('status').textContent=data.updated?'기존 작품을 업데이트했어요.':'작품을 게시했어요. 다음부터는 이 작품을 업데이트합니다.';
 }catch(error){$('upload-status').textContent=error.message}
 finally{uploadBusy=false;for(const id of ['upload-file','upload-author','upload-name','upload-close'])$(id).disabled=false;$('upload-submit').disabled=!uploadHTML||!uploadValid}
});
