// Local only: no browser, no network. The page's own apiText/apiImage (src/lesson.js) run against a fake fetch and
// a fake clock: a request that stops answering is given up, and connection failures are reported in Korean.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{test}=require('node:test');
const lesson=fs.readFileSync(path.join(__dirname,'../src/lesson.js'),'utf8');
const source=lesson.slice(lesson.indexOf('async function apiImage'),lesson.indexOf('async function apiGame'));
const encoder=new TextEncoder(),sse=text=>encoder.encode('data: '+JSON.stringify({choices:[{delta:{content:text}}]})+'\n\n'),end=encoder.encode('data: '+JSON.stringify({choices:[{delta:{},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n');
const aborted=()=>Object.assign(new Error('The operation was aborted.'),{name:'AbortError'});
// fetchImpl(signal) → a Response-like object or a rejection. The clock only moves when the test calls tick().
function page(fetchImpl){
 const timers=new Map();let now=0,id=0;const statuses=[],document={hidden:false};
 const ctx=vm.createContext({location:{protocol:'https:'},AbortController,TextDecoder,Error,TypeError,state:{},document,
  setStatus:(node,text)=>statuses.push(text),classroomAPI:url=>url,
  setTimeout:(fn,ms)=>{timers.set(++id,{at:now+ms,fn});return id;},clearTimeout:handle=>{timers.delete(handle);},
  fetch:(url,init)=>fetchImpl(init.signal,JSON.parse(init.body))});
 vm.runInContext('let controller=null;'+source+';this.apiText=apiText;this.apiImage=apiImage;this.aiBusy=aiBusy;this.read=()=>controller;',ctx);
 return {ctx,statuses,timers,document,tick(ms){now+=ms;for(const [handle,timer] of [...timers])if(timer.at<=now){timers.delete(handle);timer.fn();}}};
}
// A body that hands out the given chunks and then waits until the request is aborted.
function stream(chunks,signal,{finish=false}={}){
 let index=0;
 return {ok:true,body:{getReader:()=>({read:()=>index<chunks.length?Promise.resolve({done:false,value:chunks[index++]}):finish?Promise.resolve({done:true}):new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(aborted())))})}};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));

test('정상 응답: 글을 모아 돌려주고 시계와 진행 표시를 치움',async()=>{const p=page(async signal=>stream([sse('안녕'),sse('하세요'),end],signal,{finish:true}));
 assert.equal(await p.ctx.apiText('문장',null,'','rules'),'안녕하세요');assert.equal(p.timers.size,0);assert.equal(p.ctx.read(),null);
});
// The first words may take long (31.7 s was measured for one game on an idle evening), so nothing at all is waited
// for 150 s; once text has started, 60 s without more of it is the limit.
test('응답이 아예 없으면 150초 뒤 그만두고 알림(45초로는 끊지 않음)',async()=>{const p=page(signal=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(aborted()))));
 const pending=p.ctx.apiText('문장',null,'','rules');let error;pending.catch(e=>{error=e;});
 await settle();p.tick(60000);await settle();assert.equal(error,undefined,'a slow first answer is not cut off');p.tick(89000);await settle();assert.equal(error,undefined,'still waiting at 149 s');assert.notEqual(p.ctx.read(),null);
 p.tick(1000);await settle();assert.equal(error.message,'AI 응답이 멈췄어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');assert.notEqual(error.name,'AbortError');
 assert.equal(p.ctx.read(),null,'other AI buttons work again');assert.equal(p.timers.size,0);
});
test('응답 머리만 오고 글이 안 와도 처음 150초 기준 그대로',async()=>{const p=page(async signal=>stream([],signal));
 const pending=p.ctx.apiText('게임',null);let error;pending.catch(e=>{error=e;});await settle();
 p.tick(149000);await settle();assert.equal(error,undefined);p.tick(1000);await settle();assert.equal(error.message,'AI 응답이 멈췄어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');
});
test('글 없이 "처리 중" 줄만 먼저 와도 첫 글은 150초까지 기다림',async()=>{const note=encoder.encode(': OPENROUTER PROCESSING\n\n');let step;const chunks=[];
 const make=()=>page(async signal=>({ok:true,body:{getReader:()=>({read:()=>new Promise((resolve,reject)=>{step=()=>resolve(chunks.length?{done:false,value:chunks.shift()}:{done:true});signal.addEventListener('abort',()=>reject(aborted()));})})}}));
 // One "processing" line after a second, then nothing: not cut off at 61 s, given up at 150 s.
 let p=make(),error;p.ctx.apiText('게임',null).catch(e=>{error=e;});await settle();p.tick(1000);chunks.push(note);step();await settle();
 p.tick(61000);await settle();assert.equal(error,undefined,'the processing line did not start the short wait');p.tick(87000);await settle();assert.equal(error,undefined);p.tick(1000);await settle();
 assert.equal(error.message,'AI 응답이 멈췄어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');
 // The same line every 20 s, the words at 100 s: the answer arrives whole.
 p=make();const pending=p.ctx.apiText('게임',null);await settle();
 for(let i=0;i<5;i++){p.tick(20000);chunks.push(note);step();await settle();}
 chunks.push(sse('완성'));step();await settle();chunks.push(end);step();await settle();step();
 assert.equal(await pending,'완성');assert.equal(p.timers.size,0);
});
test('글이 오다가 멈추면 마지막 글에서 60초 뒤 그만둠(오는 동안에는 시간을 다시 잼)',async()=>{let step;const chunks=[];
 const p=page(async signal=>({ok:true,body:{getReader:()=>({read:()=>new Promise((resolve,reject)=>{step=()=>resolve({done:false,value:chunks.shift()});signal.addEventListener('abort',()=>reject(aborted()));})})}}));
 const pending=p.ctx.apiText('게임',null);let error;pending.catch(e=>{error=e;});await settle();
 for(let i=0;i<5;i++){p.tick(50000);chunks.push(sse('줄'+i));step();await settle();}      // 250 s in all, never 60 s without news
 assert.equal(error,undefined);p.tick(59000);await settle();assert.equal(error,undefined);p.tick(1000);await settle();
 assert.equal(error.message,'AI 응답이 멈췄어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');assert.equal(p.ctx.read(),null);
});
test('화면이 뒤에 가 있는 동안에는 끊지 않고, 다시 보이면 그때부터 다시 잼',async()=>{const p=page(signal=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(aborted()))));
 const pending=p.ctx.apiText('게임',null);let error;pending.catch(e=>{error=e;});await settle();
 p.document.hidden=true;p.tick(150000);await settle();p.tick(150000);await settle();assert.equal(error,undefined,'not given up while hidden');assert.notEqual(p.ctx.read(),null);
 p.document.hidden=false;p.tick(149000);await settle();assert.equal(error,undefined);p.tick(1000);await settle();
 assert.equal(error.message,'AI 응답이 멈췄어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');assert.equal(p.timers.size,0);
});
test('그림을 받는 중에 누른 중지도 중지로 전달',async()=>{const p=page(async signal=>({ok:true,json:()=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(aborted())))}));
 const pending=p.ctx.apiImage('그림',null);let error;pending.catch(e=>{error=e;});await settle();p.ctx.read().abort();await settle();
 assert.equal(error.name,'AbortError');assert.equal(p.ctx.read(),null);assert.equal(p.timers.size,0);
});
test('학생이 누른 중지는 그대로 중지로 전달',async()=>{const p=page(signal=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(aborted()))));
 const pending=p.ctx.apiText('게임',null);let error;pending.catch(e=>{error=e;});await settle();p.ctx.read().abort();await settle();
 assert.equal(error.name,'AbortError');assert.equal(p.timers.size,0);assert.equal(p.ctx.read(),null);
});
test('연결 실패와 서버가 알려 준 오류',async()=>{
 let p=page(()=>Promise.reject(new TypeError('Failed to fetch')));await assert.rejects(p.ctx.apiText('게임',null),error=>error.message==='인터넷에 연결하지 못했어요. 연결을 확인하고 다시 눌러 주세요.');assert.equal(p.ctx.read(),null);
 p=page(async()=>({ok:false,json:async()=>({error:'오늘 사용할 수 있는 횟수를 넘었어요.'})}));await assert.rejects(p.ctx.apiText('게임',null),/횟수를 넘었어요/);
 p=page(async()=>({ok:false,json:async()=>{throw new SyntaxError('Unexpected token <');}}));await assert.rejects(p.ctx.apiText('게임',null),/게임 생성에 연결하지 못했습니다/);
 p=page(async signal=>stream([sse('반쯤')],signal,{finish:true}));await assert.rejects(p.ctx.apiText('게임',null),/응답이 끝나지 않았습니다/);
});
test('이미지: 120초 제한, 연결 실패, 글로 온 오류 화면',async()=>{
 let p=page(signal=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(aborted()))));
 const pending=p.ctx.apiImage('그림',null);let error;pending.catch(e=>{error=e;});await settle();p.tick(119000);await settle();assert.equal(error,undefined);p.tick(1000);await settle();
 assert.equal(error.message,'AI 응답이 멈췄어요. 인터넷 연결을 확인하고 다시 눌러 주세요.');assert.equal(p.ctx.read(),null);
 p=page(()=>Promise.reject(new TypeError('Failed to fetch')));await assert.rejects(p.ctx.apiImage('그림',null),/인터넷에 연결하지 못했어요/);
 p=page(async()=>({ok:false,json:async()=>{throw new SyntaxError('Unexpected token <');}}));await assert.rejects(p.ctx.apiImage('그림',null),error=>error.message==='이미지 결과를 받지 못했습니다.');
 p=page(async()=>({ok:true,json:async()=>({type:'image',image:'data:image/webp;base64,AAAA'})}));assert.equal(await p.ctx.apiImage('그림',null),'data:image/webp;base64,AAAA');assert.equal(p.timers.size,0);
});
test('앞 요청이 도는 동안 다른 AI 버튼은 이유를 알려 줌',async()=>{const p=page(signal=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(aborted()))));
 assert.equal(p.ctx.aiBusy({}),false);const pending=p.ctx.apiText('게임',null);pending.catch(()=>{});await settle();
 assert.equal(p.ctx.aiBusy({}),true);assert.equal(p.statuses.at(-1),'앞에서 시작한 AI 작업이 아직 끝나지 않았어요. 잠시 뒤 다시 눌러 주세요.');assert.equal(p.ctx.aiBusy(null),true);
 p.ctx.read().abort();await settle();assert.equal(p.ctx.aiBusy({}),false);
});
