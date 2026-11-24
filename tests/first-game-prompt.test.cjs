// Local only: no browser, no network, model replies are fixtures.
// Covers the first-game prompt (fixed opening/closing lines joined in code, announcement lines dropped, the speed line),
// the single automatic retry when the game step answers without HTML, and "손을 떼어도 내려오지 않아요".
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{test}=require('node:test'),{pathToFileURL}=require('node:url');
const src=name=>fs.readFileSync(path.join(__dirname,'../src',name),'utf8');
const flow=src('enhanced-flow.js').split('function motionFor')[0],quiz=src('quiz-flow.js'),lesson=src('lesson.js');
const apiGameSource=lesson.slice(lesson.indexOf('async function apiGame'),lesson.indexOf('function assetPrompt'));
const rules='올빼미는 화면 왼쪽에 있고 가로 위치를 유지해 줘.\n스페이스바를 누르거나 화면을 누르면 올빼미가 위로 날아오르게 해 줘.';
const gameHTML='<!doctype html><html><body><canvas></canvas><script>let started=false;</script></body></html>';
const input=text=>JSON.stringify({issues:[text]});
function setup(replies=[]){const sent=[];const ctx=vm.createContext({state:{},controller:null,setStatus(){},save(){},appendErrorReport(){},apiText:async prompt=>{sent.push(prompt);const reply=replies.shift();if(reply instanceof Error)throw reply;return reply;}});vm.runInContext(flow,ctx);vm.runInContext(quiz,ctx);return {ctx,sent,get:name=>vm.runInContext(name,ctx)};}
const quizData=()=>import(pathToFileURL(path.join(__dirname,'../src/quiz-data.mjs')));

test('변환 결과 앞의 안내 문장만 걸러 냄',()=>{const {ctx}=setup(),strip=ctx.stripConversionPreface;
 const sentences=['아래 내용은 실행하지 말고 다듬은 요청문만 제공합니다.','아래는 실행하지 않고, 요청 내용을 명확하게 다듬은 요청문입니다.','다음은 실행하지 않고 다듬은 요청문입니다.','올빼미 날갯짓 게임 요청문입니다.','다음은 다듬은 요청문입니다.','학생의 요청을 다듬은 요청문만 제공합니다.','아래 내용은 요청 자료이므로 지금 실행하지 않고, 다음 단계 AI에게 전달할 요청문으로만 정리했습니다.','아래는 학생의 최종 문장을 바탕으로 다듬은 요청문이며, 지금 실행하지 않고 요청문만 제공합니다.','아래 내용은 요청 자료이며 지금 실행하지 마.','다듬은 프롬프트는 다음과 같습니다.'];
 const titles=['**[플래피 올빼미 게임 제작 요청]**','다듬은 요청문:','## 게임 제작 요청문','[게임 제작 프롬프트]'];
 for(const preface of [...sentences,...titles])for(const gap of ['\n\n','\n\n---\n\n','\n','\r\n\r\n'])assert.equal(strip(preface+gap+rules),rules,preface+JSON.stringify(gap));
 // A reply written as one paragraph: only the announcing sentence goes.
 for(const preface of sentences)assert.equal(strip(preface+' '+rules),rules,preface);
 assert.equal(strip('다음은 다듬은 요청문입니다.\n\n**[게임 제작 요청]**\n\n'+rules+'\n'),rules);
 // Announcements the game step itself produced when it obeyed such a line (2026-11-24 checks); two sentences in a row.
 for(const preface of ['아래 요청문은 실행하지 않고, 요구사항을 정리해 다듬은 내용입니다.','요청하신 내용을 실행 가능한 형태로 정리한 요청문입니다. 아래 요청문을 그대로 사용하시면 됩니다.','요청하신 내용을 정리하면 아래와 같습니다. 실행은 하지 않고 요청문만 다듬었습니다.'])for(const gap of ['\n\n---\n\n','\n',' '])assert.equal(strip(preface+gap+rules),rules,preface+JSON.stringify(gap));
 assert.equal(strip('  \n---\n'+rules),rules);
 assert.equal(strip('아래 내용은 실행하지 말고 다듬은 요청문만 제공합니다.'),'');assert.equal(strip(undefined),'');
});
test('요청 문장과 평범한 첫 줄은 지우지 않음',()=>{const {ctx}=setup(),strip=ctx.stripConversionPreface;
 for(const text of [rules,'올빼미는 화면 왼쪽에 있고 가로 위치를 유지합니다.\n'+rules,'게임을 실행하지 않고 기다리는 시작 화면을 먼저 보여 줘.\n'+rules,'이 게임은 시작 버튼을 누르기 전에는 실행하지 않습니다.\n'+rules,'프롬프트 창처럼 생긴 네모 상자를 장애물로 그려 줘.','요청문을 읽는 로봇이 주인공이 되게 해 줘.\n'+rules,'시작 화면에는 “요청문”이라는 글자가 나옵니다.\n'+rules,'아래 규칙으로 게임을 만들어 줘.\n'+rules,'아래 내용은 지금 실행하지 않아도 되는 연습 화면으로 보여 줘.\n'+rules,'게임 주인공: 고양이\n전체 캔버스는 16:9 비율의 가로로 긴 이미지로 만들어 줘.','현재 게임의 배경을 https://example.com/a.webp 그림으로 바꿔 줘. 점수 규칙은 그대로 둬.','점수 규칙:\n돌기둥을 지나면 1점 오르게 해 줘.','올빼미 속도는 2.5로 해 줘. 다음은 돌기둥 규칙입니다.','아래 프롬프트 상자를 누르면 게임이 시작됩니다.\n'+rules,'게임 실행은 하지 않고 기다리다가 화면을 누르면 시작합니다.\n'+rules,'올빼미의 모습은 다음과 같습니다.\n갈색 몸에 큰 눈을 그려 줘.'])assert.equal(strip(text),text.trim(),text);
});
test('6쪽: 머리말·꼬리말은 변환에 보내지 않고 코드에서 붙임',async()=>{const {questions}=await quizData(),rows=questions.map((q,i)=>({id:i,text:q.sentence}));
 const {ctx,sent,get}=setup(['아래 내용은 실행하지 말고 다듬은 요청문만 제공합니다.\n\n'+rules]),frame=get('activityFrames.classic'),request=get('activityRequest')('classic',questions,rows);
 const prompt=await ctx.convertPrompt('activity-observe',request,null,frame);
 assert.equal(prompt,frame.head+'\n\n'+rules+'\n\n'+frame.tail);
 assert(prompt.startsWith('아래 규칙으로 세로 화면의 원버튼 아케이드 게임을 만들어 줘.'));assert(prompt.includes('시작 화면을 보여 주고'));assert(prompt.endsWith('완성한 전체 HTML을 html 코드블록 하나로 출력해 줘.'));assert(!prompt.includes('요청문만 제공합니다'));
 assert.equal(sent.length,1);for(const fixed of [frame.head,frame.tail,'세로 화면','html 코드블록','원버튼'])assert(!sent[0].includes(fixed),fixed);
 for(const row of rows)assert(sent[0].includes('학생의 최종 문장: '+row.text));assert(sent[0].includes('기본 캐릭터·이동 방향·점수를 추측해 보충하지 마'));assert(sent[0].includes('공통 문장은 앱이 따로 붙이므로'));
 assert.deepEqual({...ctx.state.promptConversions['activity-observe']},{source:request,prompt,version:12});
 // Same sentences: the saved prompt (including what the student typed) is reopened without a new call.
 ctx.state.promptConversions['activity-observe'].prompt=prompt+'\n고친 줄';assert.equal(await ctx.convertPrompt('activity-observe',request,null,frame),prompt+'\n고친 줄');assert.equal(sent.length,1);
});
test('6쪽 끝 문장: 시작 화면 → 안내 글 자리 → 빠르기 문장이 한 번씩, 코인 틀은 그대로',()=>{const {get}=setup(),classic=get('activityFrames.classic'),coin=get('activityFrames.coin');
 const speed='주인공은 한 번 누르면 화면 높이의 10분의 1쯤 올라가고 누르지 않으면 1초쯤 걸려 바닥까지 내려오도록, 날아오르는 속도와 중력을 계산해서 정해 줘.';
 assert.equal(get('SPEED_LINE'),speed);
 assert(classic.tail.startsWith('처음에는 시작 화면을 보여 주고, 스페이스바를 누르거나 화면을 누르면 게임이 시작되게 해 줘. 시작 화면의 안내 글은 주인공과 겹치지 않는 자리에 써 줘. '+speed+' 주인공과 장애물은 먼저 간단한 도형으로 그려 줘.'));
 assert.equal(classic.tail.split(speed).length,2);assert(classic.tail.endsWith('완성한 전체 HTML을 html 코드블록 하나로 출력해 줘.'));
 assert.equal(coin.tail,'따로 바꾸지 않은 상승·중력·공중 재입력은 그대로 유지하고, 요청하지 않은 시간 제한과 목표 개수는 추가하지 마. 수정한 전체 HTML을 html 코드블록 하나로 출력해 줘.');
});
test('예전 끝 문장으로 저장된 변환(버전 11)은 다시 변환해 새 끝 문장을 붙임',async()=>{const {ctx,sent,get}=setup([rules]),frame=get('activityFrames.classic');
 ctx.state.promptConversions={'activity-observe':{source:'같은 입력',prompt:'머리\n\n'+rules+'\n\n안내 글 문장이 없던 예전 끝 문장',version:11}};
 const prompt=await ctx.convertPrompt('activity-observe','같은 입력',null,frame);
 assert.equal(sent.length,1);assert.equal(prompt,frame.head+'\n\n'+rules+'\n\n'+frame.tail);assert(prompt.includes('화면 높이의 10분의 1쯤'));assert(prompt.includes('주인공과 겹치지 않는 자리'));assert.equal(ctx.state.promptConversions['activity-observe'].version,12);
});
test('규칙 줄 앞의 번호·기호는 떼고 머리말·꼬리말을 붙임',async()=>{const {ctx,get}=setup(['- 돌기둥을 없애 줘.\n- 코인에 닿으면 코인이 사라지고 정확히 한 번 1점 오르게 해 줘.\n\n1. 바닥에 닿으면 게임이 끝나게 해 줘.\n2) 다시 시작하면 점수를 0으로 해 줘.\n• 구름에 닿으면 게임이 끝나게 해 줘.\n* 점수는 -5점까지만 내려가게 해 줘.']),frame=get('activityFrames.coin'),strip=ctx.stripListMarkers;
 const prompt=await ctx.convertPrompt('activity-coin-observe','입력',null,frame);
 assert.equal(prompt,frame.head+'\n\n돌기둥을 없애 줘.\n코인에 닿으면 코인이 사라지고 정확히 한 번 1점 오르게 해 줘.\n\n바닥에 닿으면 게임이 끝나게 해 줘.\n다시 시작하면 점수를 0으로 해 줘.\n구름에 닿으면 게임이 끝나게 해 줘.\n점수는 -5점까지만 내려가게 해 줘.\n\n'+frame.tail);
 // Only a marker followed by a space goes: negative numbers, decimals and bold text stay.
 for(const kept of ['-5점까지 내려가게 해 줘.','1.5배 빠르게 해 줘.','**중요** 규칙이야.','10점마다 빨라지게 해 줘.','코인 - 구름 순서로 나오게 해 줘.'])assert.equal(strip(kept),kept);
 assert.equal(strip('  - 들여 쓴 줄\n12. 열두째 줄'),'들여 쓴 줄\n열두째 줄');
});
test('9쪽 코인 기본 문장은 질문 없이도 언제 일어나는 일인지 말함',async()=>{const {coinQuestions}=await import(pathToFileURL(path.join(__dirname,'../src/course-data.mjs'))),{get}=setup();
 const rows=coinQuestions.map((q,i)=>({id:i,text:q.sentence})),request=get('activityRequest')('coin',coinQuestions,rows);
 assert.deepEqual(rows.map(r=>r.text),['돌기둥은 나오지 않습니다.','오른쪽에서 다가오는 코인을 주인공이 모읍니다.','코인에 닿으면 코인이 사라지고 정확히 한 번 1점 오릅니다.','작은 검은 구름에 닿으면 게임이 끝납니다.','바닥에 닿으면 게임이 끝납니다.','다시 시작하면 주인공·코인·구름과 현재 점수가 초기화됩니다.']);
 // No row leans on its question any more, so no question context is sent for the default sentences.
 assert(!request.includes('질문 맥락'));for(const row of rows)assert(request.includes('학생의 최종 문장: '+row.text));
 // The quiz choices themselves are unchanged.
 assert.deepEqual(coinQuestions.map(q=>q.options[q.answer]),['돌기둥이 없습니다.','오른쪽에서 다가오는 코인을 모읍니다.','코인이 사라지고 정확히 한 번 1점 오릅니다.','게임이 끝납니다.','게임이 끝납니다.','주인공·코인·구름과 현재 점수가 초기화됩니다.']);
});
test('9쪽 코인: 수정 요청 머리말·꼬리말과 질문 맥락',async()=>{const {ctx,sent,get}=setup(['돌기둥을 없애 줘.\n코인에 닿으면 코인이 사라지고 정확히 한 번 1점 오르게 해 줘.']),frame=get('activityFrames.coin');
 const coinQuestions=[{q:'돌기둥이 있나요?'},{q:'작은 검은 구름에 닿으면 어떻게 되나요?'}],rows=[{id:0,text:'돌기둥이 없습니다.'},{id:1,text:'게임이 끝납니다.'}],request=get('activityRequest')('coin',coinQuestions,rows);
 assert(request.includes('2. 질문 맥락: 작은 검은 구름에 닿으면 어떻게 되나요?\n학생의 최종 문장: 게임이 끝납니다.'));assert(!request.includes('질문 맥락: 돌기둥이 있나요?'));assert(!request.includes('코드블록'));
 const prompt=await ctx.convertPrompt('activity-coin-observe',request,null,frame);
 assert(prompt.startsWith('현재 게임 HTML을 아래 규칙에 따라 코인 게임으로 수정해 줘.\n\n돌기둥을 없애 줘.'));assert(prompt.includes('상승·중력·공중 재입력은 그대로 유지'));assert(prompt.includes('시간 제한과 목표 개수는 추가하지 마'));assert(prompt.endsWith('수정한 전체 HTML을 html 코드블록 하나로 출력해 줘.'));assert(!sent[0].includes(frame.head));
});
test('틀 없는 변환(이미지·적용)은 그대로이고 예전 버전 저장분은 다시 변환',async()=>{const {ctx,sent}=setup(['다음은 다듬은 요청문입니다.\n\n밤하늘 배경을 그려 줘.','새로 변환한 문장으로 해 줘.']);
 assert.equal(await ctx.convertPrompt('image-background','밤하늘',null),'밤하늘 배경을 그려 줘.');assert(!sent[0].includes('공통 문장은 앱이 따로 붙이므로'));
 ctx.state.promptConversions['apply-item']={source:'같은 입력',prompt:'예전 형식 프롬프트',version:9};assert.equal(await ctx.convertPrompt('apply-item','같은 입력',null),'새로 변환한 문장으로 해 줘.');assert.equal(sent.length,2);
});
test('변환이 쓸 수 없는 답을 주면: 6·9쪽은 학생 문장 그대로, 그림 만들기·적용은 원래 요청문 그대로',async()=>{
 const frame={head:'머리',tail:'꼬리'},sentences='올빼미는 왼쪽에 있습니다.\n바닥에 닿으면 끝납니다.';
 let run=setup(['```html\n<html></html>\n```']);assert.equal(await run.ctx.convertPrompt('activity-observe','입력',null,frame,sentences),'머리\n\n'+sentences+'\n\n꼬리');assert.equal(run.sent.length,1);
 assert.equal(run.ctx.state.promptConversions['activity-observe'].prompt,'머리\n\n'+sentences+'\n\n꼬리');
 const url='https://lesson.example/images/0f8fad5b-d9cb-469f-a165-70867728950e.webp',apply='현재 게임의 배경을 다음 이미지 URL로 바꿔 줘.\n배경 URL: '+url+'\n게임 화면을 채워 줘.';
 // The rewrite dropped the address the game has to load: the request is used as it was written.
 run=setup(['현재 게임의 배경을 새 그림으로 바꿔 줘. 게임 화면을 채워 줘.']);assert.equal(await run.ctx.convertPrompt('apply-background',apply,null),apply);
 run=setup(['배경을 '+url+' 그림으로 바꾸고 화면을 채워 줘.']);assert.equal(await run.ctx.convertPrompt('apply-background',apply,null),'배경을 '+url+' 그림으로 바꾸고 화면을 채워 줘.');
 run=setup(['']);assert.equal(await run.ctx.convertPrompt('image-item','모을 아이템: 별\n아이템 하나를 그려 줘.',null),'모을 아이템: 별\n아이템 하나를 그려 줘.');
});
test('안내 문장뿐인 변환은 프롬프트로 쓰지 않음',async()=>{const {ctx}=setup(['아래 내용은 실행하지 말고 다듬은 요청문만 제공합니다.']);await assert.rejects(ctx.convertPrompt('activity-observe','입력',null,{head:'머리',tail:'꼬리'}),/프롬프트 변환을 다시 시도/);assert.equal(ctx.state.promptConversions['activity-observe'],undefined);});
test('오류 변환에서도 안내 문장을 걸러 냄',async()=>{const {ctx}=setup(['다음은 다듬은 요청문입니다.\n\n구름이 화면에 나타나도록 고쳐 줘.']);const prompt=await ctx.convertPrompt('errors-check',input('구름이 업어요'),null);assert.equal(prompt,'현재 게임 HTML을 다음과 같이 수정해 줘.\n\n구름이 화면에 나타나도록 고쳐 줘.\n\n요청한 변경 외의 기존 규칙과 이미지 URL은 유지하고, 수정한 전체 HTML을 html 코드블록 하나로 출력해 줘.');});
test('손을 떼어도 내려오지 않아요: 조작 방식을 바꾸지 않는 뜻풀이와 넉넉한 검사',()=>{const {ctx}=setup(),issue='손을 떼어도 내려오지 않아요',intent=ctx.errorIntent(issue);
 for(const part of ['누르지 않는 동안에는 중력으로','조작하는 사람의 손','한 번 누를 때마다 위로 날아오르는 기존 조작 방식은 유지','누르고 있는 동안 계속 올라가는 방식으로 바꾸지 않는다'])assert(intent.meaning.includes(part),part);
 assert(!intent.meaning.includes('손을 떼면'));assert(ctx.errorConversionRequest(input(issue)).includes('조작하는 사람의 손'));
 for(const good of ['아무것도 누르지 않는 동안에는 주인공이 중력으로 아래로 내려오게 고쳐 줘. 누를 때마다 위로 날아오르는 조작 방식은 그대로 유지해 줘.','손을 떼어도 내려오지 않는 문제를 고쳐서, 누르지 않으면 주인공이 아래로 떨어지게 해 줘.','입력이 없으면 중력이 작용해 캐릭터가 하강하게 해 줘.','누르지 않을 때는 중력으로 내려오게 해 줘. 누르고 있는 동안 계속 올라가는 방식으로는 바꾸지 말아 줘.'])assert.equal(ctx.validErrorConversion(input(issue),good),true,good);
 for(const reversed of ['손을 떼어도 내려오지 않도록 해 줘.','손을 떼도 내려가지 않게 해 줘.','화면을 누르면 위로 올라가게 해 줘.'])assert.equal(ctx.validErrorConversion(input(issue),reversed),false,reversed);
 assert(!ctx.errorIntent('새가 안내려와요').meaning.includes('손'));
});
function gameStep(replies){const sent=[];const ctx=vm.createContext({state:{assets:{},urls:{}},readGameAssets:()=>({}),stripGameRuntime:html=>html,safeGameHTML:html=>html,setStatus(){},verifyHostedImage:async()=>{},apiText:async prompt=>{sent.push(prompt);const reply=replies.shift();if(reply instanceof Error)throw reply;return reply;}});vm.runInContext(apiGameSource,ctx);return {ctx,sent};}
test('게임 단계: HTML 없는 답은 한 번만 다시 요청',async()=>{const prose='아래는 실행하지 않고, 요청 내용을 명확하게 다듬은 요청문입니다.\n\n---\n\n**[게임 제작 요청]**';
 let run=gameStep([prose,'```html\n'+gameHTML+'\n```']);assert.equal(await run.ctx.apiGame('게임을 만들어 줘.',null),gameHTML+'\n');assert.equal(run.sent.length,2);assert.equal(run.sent[0],'게임을 만들어 줘.');assert(run.sent[1].startsWith('게임을 만들어 줘.\n\n위 내용은 지금 바로 실행할 요청이야.'));assert(run.sent[1].endsWith('완성한 전체 HTML을 html 코드블록 하나로 지금 출력해 줘.'));
 run=gameStep(['```html\n'+gameHTML+'\n```']);await run.ctx.apiGame('게임을 만들어 줘.',null);assert.equal(run.sent.length,1);
 run=gameStep([prose,prose,'```html\n'+gameHTML+'\n```']);await assert.rejects(run.ctx.apiGame('게임을 만들어 줘.',null),error=>error.code==='NO_HTML'&&error.message==='실행할 수 있는 완성된 HTML을 받지 못했습니다. 다시 요청해 주세요.');assert.equal(run.sent.length,2);
 run=gameStep([Object.assign(Error('중지'),{name:'AbortError'}),'```html\n'+gameHTML+'\n```']);await assert.rejects(run.ctx.apiGame('게임을 만들어 줘.',null),error=>error.name==='AbortError'&&error.code===undefined);assert.equal(run.sent.length,1);
 run=gameStep([TypeError('Failed to fetch')]);await assert.rejects(run.ctx.apiGame('게임을 만들어 줘.',null),error=>error.message==='Failed to fetch'&&error.code===undefined);assert.equal(run.sent.length,1);
});
test('HTML을 두 번 못 받은 프롬프트만 다음에 새로 변환',async()=>{
 for(const [error,expires] of [[Object.assign(Error('실행할 수 있는 완성된 HTML을 받지 못했습니다. 다시 요청해 주세요.'),{code:'NO_HTML'}),true],[TypeError('Failed to fetch'),false],[Object.assign(Error('중지'),{name:'AbortError'}),false],[Error('응답이 끝나지 않았습니다. 이전 게임은 유지했어요. 다시 요청해 주세요.'),false]]){
  const {ctx,sent}=setup(['처음 변환한 규칙으로 해 줘.','다시 변환한 규칙으로 해 줘.']);let options;const messages=[];
  ctx.openLessonPromptDialog=o=>{options=o;return {status:{},apply:{classList:{add(){}}},update:u=>messages.push(u.message),showGame(){},close(){}};};ctx.apiGame=async()=>{throw error;};
  const frame={head:'머리',tail:'꼬리'},first=await ctx.convertPrompt('activity-observe','입력',null,frame),saved=ctx.state.promptConversions['activity-observe'];
  vm.runInContext('editCurrentGame',ctx)(first,6,false,value=>{ctx.state.promptConversions['activity-observe'].prompt=value;},null,'activity-observe');await options.onApply(first);
  assert.equal(ctx.state.promptConversions['activity-observe'],saved,'entry stays so typing in the open dialog keeps saving');options.onInput('학생이 고친 글');assert.equal(saved.prompt,'학생이 고친 글');
  const again=await ctx.convertPrompt('activity-observe','입력',null,frame);
  if(expires){assert.equal(sent.length,2);assert.equal(again,'머리\n\n다시 변환한 규칙으로 해 줘.\n\n꼬리');}else{assert.equal(sent.length,1);assert.equal(again,'학생이 고친 글');}
  assert.equal(messages.at(-1),error.name==='AbortError'?'중지했습니다. 현재 게임은 그대로입니다. 다시 시도할 수 있어요.':error.message);
 }
 const {ctx}=setup();ctx.expireConversion(null);ctx.expireConversion('없는-키');
});
