// Local only: no browser, no network.
// The two guards every game gets before its own scripts run (src/game-image-guard.js): the frame guard that keeps
// per-frame games at 60 steps a second on faster screens, and the key guard that drops space-bar auto-repeat.
// Fake screen: the browser's requestAnimationFrame is a queue that the test steps at a chosen refresh rate.
const assert=require('node:assert/strict'),{test}=require('node:test'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../src/game-image-guard.js'),'utf8');
function grab(name){const start=source.indexOf('function '+name+'(');assert(start>=0,name);let depth=0,i=source.indexOf('{',start);for(;i<source.length;i++){if(source[i]==='{')depth++;else if(source[i]==='}'&&--depth===0)break;}return source.slice(start,i+1);}
// A window whose screen refreshes every `interval` ms. step(n) shows n frames.
function screen(interval,jitter=()=>0){
 let now=1000,id=0;const queue=new Map(),errors=[],timers=[];
 const window={requestAnimationFrame(cb){queue.set(++id,cb);return id;},cancelAnimationFrame(i){queue.delete(i);}};
 const ctx=vm.createContext({window,reportError:e=>errors.push(e),setTimeout:fn=>timers.push(fn)});
 vm.runInContext('('+grab('gameFrameGuard')+')()',ctx);
 return {window,errors,native:window,queue,step(n=1){for(let k=0;k<n;k++){now+=interval+jitter(k);const batch=[...queue.values()];queue.clear();for(const cb of batch)cb(now);}},get now(){return now;}};
}
// A game loop that moves one unit per animation frame, like most generated games.
function loop(s){const game={frames:0,times:[]};const tick=time=>{game.frames++;game.times.push(time);game.id=s.window.requestAnimationFrame(tick);};game.id=s.window.requestAnimationFrame(tick);return game;}
const perSecond=(game,from,to)=>game.times.filter(t=>t>from&&t<=to).length/((to-from)/1000);

test('60 Hz 화면: 그대로 통과(모든 장에서 실행, 브라우저 id 그대로)',()=>{const s=screen(1000/60),game=loop(s);
 s.step(600);assert.equal(game.frames,600);
 // still native ids: small numbers handed out by the fake screen
 assert(game.id<1e6);
});
test('60 Hz에 가까운 화면(59~61 Hz, 흔들림 ±1ms)도 건너뛰지 않음',()=>{
 for(const hz of [59,59.94,60,61]){let seed=7;const jitter=()=>{seed=(seed*1103515245+12345)&0x7fffffff;return (seed/0x7fffffff-.5)*2;};const s=screen(1000/hz,jitter),game=loop(s);s.step(900);assert.equal(game.frames,900,hz+'Hz');}
});
for(const hz of [75,90,100,120,144,165,240])test(hz+' Hz 화면: 1초에 60번만 실행',()=>{const s=screen(1000/hz),game=loop(s);
 s.step(hz);const from=s.now;s.step(hz*10);const rate=perSecond(game,from,s.now);
 assert(Math.abs(rate-60)<0.6,hz+'Hz → '+rate.toFixed(2)+'/s');
 // spacing between delivered frames never exceeds two refreshes beyond a 60 Hz step
 const after=game.times.filter(t=>t>from),gaps=after.slice(1).map((t,i)=>t-after[i]);assert(Math.max(...gaps)<=1000/60+1000/hz+0.01,'max gap '+Math.max(...gaps));
 assert(game.id>=1e9);
});
test('120 Hz, 흔들림이 있어도 평균 60번',()=>{let seed=3;const jitter=()=>{seed=(seed*1103515245+12345)&0x7fffffff;return (seed/0x7fffffff-.5)*1.6;};const s=screen(1000/120,jitter),game=loop(s);
 s.step(120);const from=s.now;s.step(1200);const rate=perSecond(game,from,s.now);assert(Math.abs(rate-60)<1,'rate '+rate.toFixed(2));
});
test('120 Hz 화면인데 계속 버벅여도(세 장에 한 번 긴 장) 빠른 화면으로 알아봄',()=>{const s=screen(1000/120,k=>(k%3===0?25:0)),game=loop(s);
 s.step(120);assert(game.id>=1e9,'limited although a third of the frames are long');
 const from=s.now;s.step(1200);assert(perSecond(game,from,s.now)<=60.5);
});
test('빠른 화면으로 보는 기준: 최근 30번의 간격 가운데 14.5ms보다 짧은 것이 8번 이상',()=>{
 // Every 30 frames, `short` of them come 10 ms after the one before and the rest 20 ms.
 const run=short=>{const s=screen(20,k=>(k%30<short?-10:0)),game=loop(s);s.step(600);return game.id>=1e9;};
 assert.equal(run(7),false);assert.equal(run(8),true);assert.equal(run(0),false);
});
test('60 Hz 화면에서는 브라우저가 준 시각을 그대로 전달',()=>{const s=screen(1000/60),game=loop(s),shown=[];
 for(let i=0;i<120;i++){s.step();shown.push(s.now);}
 assert.deepEqual(game.times,shown);
});
test('게임이 시작 화면에서 아무것도 요청하지 않아도 화면 빠르기는 미리 재 둠',()=>{const s=screen(1000/120);
 s.step(60);                                   // half a second on the start screen, the game asks for nothing
 const game=loop(s);assert(game.id>=1e9,'already known to be a fast screen when the loop starts');
 const from=s.now;s.step(120);const rate=perSecond(game,from,s.now);assert(Math.abs(rate-60)<=1,'first second after start: '+rate);
 // On a 60 Hz screen the measuring stops by itself and leaves nothing behind.
 const slow=screen(1000/60);slow.step(60);assert.equal(slow.queue.size,0);
});
test('빠른 화면에서 느려지면(30장) 모든 장에서 실행',()=>{const s=screen(1000/120),game=loop(s);s.step(240);assert(game.id>=1e9);
 const slow={...s};let now=s.now;const before=game.frames;
 // feed the same queue at 30 Hz by hand
 for(let i=0;i<60;i++){now+=1000/30;const batch=[...s.queue.values()];s.queue.clear();for(const cb of batch)cb(now);}
 assert.equal(game.frames-before,60);
});
test('한 장에 여러 콜백, 실행 중 새로 요청한 것은 다음 장에',()=>{const s=screen(1000/120),game=loop(s);s.step(240);
 const order=[];s.window.requestAnimationFrame(()=>{order.push('a');s.window.requestAnimationFrame(()=>order.push('c'));});s.window.requestAnimationFrame(()=>order.push('b'));
 s.step(2);assert.deepEqual(order,['a','b']);s.step(2);assert.deepEqual(order,['a','b','c']);
});
test('cancelAnimationFrame: 빠른 화면의 대기 콜백과 브라우저 콜백 모두 취소',()=>{
 let s=screen(1000/60),ran=false;const id=s.window.requestAnimationFrame(()=>{ran=true;});s.window.cancelAnimationFrame(id);s.step(3);assert.equal(ran,false);
 s=screen(1000/120);const game=loop(s);s.step(240);ran=false;const fastId=s.window.requestAnimationFrame(()=>{ran=true;});assert(fastId>=1e9);s.window.cancelAnimationFrame(fastId);s.step(6);assert.equal(ran,false);
 const before=game.frames;s.window.cancelAnimationFrame(game.id);s.step(12);assert.equal(game.frames,before,'the loop stops when its pending frame is cancelled');
 // Cancelled by a callback that runs earlier in the same frame: must not run, as in the browser.
 const order=[];let second;s.window.requestAnimationFrame(()=>{order.push('first');s.window.cancelAnimationFrame(second);});second=s.window.requestAnimationFrame(()=>order.push('second'));s.window.requestAnimationFrame(()=>order.push('third'));
 s.step(4);assert.deepEqual(order,['first','third']);
});
test('콜백 하나가 오류를 내도 나머지는 실행되고 오류는 화면 오류로 전달',()=>{const s=screen(1000/120),game=loop(s);s.step(240);
 const before=game.frames;let other=false;s.window.requestAnimationFrame(()=>{throw Error('게임 오류');});s.window.requestAnimationFrame(()=>{other=true;});
 s.step(4);assert.equal(other,true);assert.equal(s.errors.length,1);assert.equal(s.errors[0].message,'게임 오류');assert(game.frames>before);
});
test('쉬었다가 다시 요청하면 바로 한 번 실행하고 다시 60번 간격',()=>{const s=screen(1000/120),game=loop(s);s.step(240);s.window.cancelAnimationFrame(game.id);s.step(120);
 const times=[];const tick=t=>{times.push(t);if(times.length<5)s.window.requestAnimationFrame(tick);};s.window.requestAnimationFrame(tick);
 const start=s.now;s.step(12);assert.equal(times.length,5);assert(times[0]-start<1000/120+0.01,'first one right away');
 for(let i=1;i<times.length;i++)assert(Math.abs(times[i]-times[i-1]-1000/60)<0.01,'gap '+(times[i]-times[i-1]));
});
test('requestAnimationFrame이 없는 환경에서는 아무것도 하지 않음',()=>{const window={};vm.runInContext('('+grab('gameFrameGuard')+')()',vm.createContext({window}));assert.equal(window.requestAnimationFrame,undefined);});

test('게임 HTML에 두 보호 장치가 실행 도우미보다 먼저 들어가고, AI에 보낼 때는 함께 빠짐',()=>{
 const ctx=vm.createContext({HOST:'https://lesson.example',crypto:{}});vm.runInContext(source,ctx);
 const game='<!doctype html><html><head><title>게임</title></head><body><canvas></canvas><script>requestAnimationFrame(()=>{});</script></body></html>',safe=ctx.safeGameHTML(game);
 const runtime=safe.match(/<script id="flappy-game-runtime-v2">([\s\S]*?)<\/script>/)[1],frame=runtime.indexOf('function gameFrameGuard('),key=runtime.indexOf('function gameKeyRepeatGuard('),boot=runtime.indexOf('function gameRuntimeBoot(');
 assert(frame>=0&&key>frame&&boot>key,'order: frame guard, key guard, runtime');
 assert(safe.indexOf('flappy-game-runtime-v2')<safe.indexOf('requestAnimationFrame(()=>{})'),'before the game script');
 // The whole runtime script parses, and each guard is wrapped so a failure cannot stop the runtime after it.
 new vm.Script(runtime);assert.equal(runtime.split('try{(function game').length,3);
 assert.equal(ctx.stripGameRuntime(safe),game);assert.equal(ctx.safeGameHTML(safe),safe,'applying it twice changes nothing');
});
function keys(){const listeners=[];const ctx=vm.createContext({addEventListener:(type,fn,capture)=>listeners.push({type,fn,capture})});vm.runInContext('('+grab('gameKeyRepeatGuard')+')()',ctx);
 assert.equal(listeners.length,1);assert.equal(listeners[0].type,'keydown');assert.equal(listeners[0].capture,true);
 return event=>{const e={stopped:false,prevented:false,stopImmediatePropagation(){this.stopped=true;},preventDefault(){this.prevented=true;},target:{tagName:'BODY'},...event};listeners[0].fn(e);return e;};
}
test('스페이스바를 길게 눌러 반복되는 keydown은 게임에 전달하지 않음',()=>{const fire=keys();
 let e=fire({code:'Space',key:' ',repeat:false});assert.equal(e.stopped,false);assert.equal(e.prevented,false);
 e=fire({code:'Space',key:' ',repeat:true});assert.equal(e.stopped,true);assert.equal(e.prevented,true);
 e=fire({code:'',key:' ',repeat:true});assert.equal(e.stopped,true,'key only');
});
test('다른 글쇠의 반복과 글칸 안에서의 반복은 그대로',()=>{const fire=keys();
 for(const code of ['ArrowUp','ArrowLeft','ArrowRight','KeyW','Enter']){const e=fire({code,key:code,repeat:true});assert.equal(e.stopped,false,code);assert.equal(e.prevented,false,code);}
 for(const target of [{tagName:'INPUT'},{tagName:'INPUT',type:'text'},{tagName:'INPUT',type:'search'},{tagName:'TEXTAREA'},{tagName:'DIV',isContentEditable:true}]){const e=fire({code:'Space',key:' ',repeat:true,target});assert.equal(e.stopped,false,target.tagName+' '+target.type);assert.equal(e.prevented,false,target.tagName+' '+target.type);}
 // Focus on a button or a list is not typing: the repeat is still kept from the game.
 for(const target of [{tagName:'INPUT',type:'button'},{tagName:'INPUT',type:'checkbox'},{tagName:'SELECT'},{tagName:'BUTTON'},{tagName:'CANVAS'}]){const e=fire({code:'Space',key:' ',repeat:true,target});assert.equal(e.stopped,true,target.tagName+' '+target.type);}
 const e=fire({code:'Space',key:' ',repeat:true,target:null});assert.equal(e.stopped,true);
});
