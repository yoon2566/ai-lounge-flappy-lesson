// Local only: no browser, no network, model replies are fixtures.
// Which interpretation rule every error option gets (7쪽, 10쪽, 그림 오류), and the 10쪽 option
// "코인이 나타나지 않거나 먹어도 남아요", whose conversion used to fail every time.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{test}=require('node:test');
const src=name=>fs.readFileSync(path.join(__dirname,'../src',name),'utf8');
function setup(replies=[]){const sent=[];const ctx=vm.createContext({state:{},controller:null,setStatus(){},save(){},appendErrorReport(){},apiText:async prompt=>{sent.push(prompt);return replies.shift();}});vm.runInContext(src('enhanced-flow.js').split('function motionFor')[0],ctx);vm.runInContext(src('quiz-flow.js'),ctx);return {ctx,sent,get:name=>vm.runInContext(name,ctx)};}
const input=text=>JSON.stringify({issues:[text]});
const COIN='코인이 나타나지 않거나 먹어도 남아요';
const collide='충돌해도 계속되는 오류다',none=null;
// Option text → how its interpretation starts (null: no fixed interpretation, the model reads the text as written).
const expected={
 classic:{'시작 버튼이 작동하지 않아요':none,'누르면 상승하지 않아요':none,'손을 떼어도 내려오지 않아요':'아무것도 누르지 않는데도 주인공이 내려오지 않는 오류다','공중에서 다시 누르면 반응하지 않아요':'입력에 반응하지 않는 오류다','돌기둥이 생성되거나 이동하지 않아요':none,'돌기둥 틈이 너무 좁거나 높이가 같아요':none,'돌기둥에 닿아도 끝나지 않아요':collide,'바닥에 닿아도 끝나지 않아요':collide,'통과당 정확히 1점이 아니에요':none,'재시작해도 초기화되지 않아요':none,'게임 화면이 잘려요':none},
 coin:{'시작·상승·중력 조작이 이상해요':none,'돌기둥이 남아 있어요':'불필요한 것이 남아 있다는 오류다',[COIN]:'두 가지 오류가 함께 적혀 있다','코인 하나가 정확히 1점이 아니에요':none,'작은 검은 구름에 닿아도 끝나지 않아요':collide,'바닥에 닿아도 끝나지 않아요':collide,'재시작하면 점수·코인·구름이 초기화되지 않아요':none},
 image:{'이미지 URL의 그림이 안 보여요':'필요한 요소가 없거나 보이지 않는 오류다','주인공이 두 마리 동시에 보여요':none,'방향이 뒤집히거나 몸 위치가 튀어요':none,'투명해야 할 곳에 흰 상자가 보여요':none,'그림 크기가 맞지 않아요':none,'아이템이 사라지지 않거나 정확히 1점이 아니에요':'먹거나 획득한 대상이 계속 남는 오류다','장애물이 안 보이거나 충돌하지 않아요':none}
};
test('오류 선택지마다 고르는 해석 규칙',()=>{const {ctx,get}=setup(),options=get('errorQuestions');
 assert.deepEqual(Object.keys(options),Object.keys(expected));
 for(const kind of Object.keys(expected)){assert.deepEqual([...options[kind]],Object.keys(expected[kind]),kind);
  for(const [text,start] of Object.entries(expected[kind])){const intent=ctx.errorIntent(text);if(start===none)assert.equal(intent,null,text);else assert(intent&&intent.meaning.startsWith(start),text+' → '+intent?.meaning);}}
});
test('10쪽 "코인이 나타나지 않거나 먹어도 남아요": 두 증상을 모두 고치는 답을 받아들임',()=>{const {ctx}=setup(),intent=ctx.errorIntent(COIN);
 for(const part of ['대상이 화면에 나타나게 한다','주인공이 먹으면 그 대상이 화면에서 사라지게 한다','대상 자체를 게임에서 없애거나 더는 나오지 않게 하라는 뜻이 아니다'])assert(intent.meaning.includes(part),part);
 assert(ctx.errorConversionRequest(input(COIN)).includes('두 가지 오류가 함께 적혀 있다'));
 // The first two are what the model actually answered on 2026-11-24.
 for(const good of ['코인이 화면에 나타나도록 고쳐 줘. 주인공이 코인에 닿으면 그 코인이 화면에서 사라지도록 고쳐 줘.','코인이 화면에 나타나도록 고쳐 줘. 주인공이 코인에 닿아 먹으면 그 코인이 화면에서 사라지도록 고쳐 줘.','코인이 나타나게 하고, 먹으면 사라지게 해 줘.','코인이 보이지 않는 문제를 고치고, 코인을 먹어도 화면에 남아 있는 문제를 고쳐서 먹으면 바로 없어지게 해 줘.','코인이 일정한 간격으로 생성되게 하고, 주인공이 먹은 코인은 화면에 남지 않게 해 줘.','코인이 화면에 등장하게 하고 먹은 코인은 제거해 줘.'])assert.equal(ctx.validErrorConversion(input(COIN),good),true,good);
 // Echoes of the complaint, the old "remove what is left" reading, and answers that fix only one of the two symptoms.
 for(const wrong of ['코인이 나타나지 않거나 먹어도 남아 있게 해 줘.','코인이 나타나지 않게 하거나 먹어도 남게 해 줘.','코인이 나타나게 하고, 먹어도 사라지지 않게 해 줘.','남아 있는 코인을 모두 제거해 줘.','코인을 게임에서 없애 줘.','코인을 먹으면 사라지게 해 줘.'])assert.equal(ctx.validErrorConversion(input(COIN),wrong),false,wrong);
});
test('먹어도 남는다는 한 가지 증상과, 다시 시작 코인 규칙의 우선순위',()=>{const {ctx}=setup(),issue='코인을 먹어도 남아요',intent=ctx.errorIntent(issue);
 assert(intent.meaning.startsWith('주인공이 먹은(닿은) 대상이 화면에 계속 남는 오류다'));assert(!intent.meaning.includes('두 가지'));
 for(const good of ['코인을 먹으면 사라지게 해 줘.','먹은 코인은 화면에 남지 않게 해 줘.','주인공이 코인을 먹으면 그 코인을 화면에서 지워 줘.'])assert.equal(ctx.validErrorConversion(input(issue),good),true,good);
 for(const wrong of ['코인을 먹어도 남아 있게 해 줘.','코인을 먹어도 그대로 남게 해 줘.','코인을 먹어도 사라지지 않도록 해 줘.'])assert.equal(ctx.validErrorConversion(input(issue),wrong),false,wrong);
 assert(ctx.errorIntent('다시 시작해도 먹은 코인이 남아요').meaning.startsWith('다시 시작해도 화면의 코인이 이전 상태로 남는 오류다'));
});
test('10쪽 "돌기둥이 남아 있어요": 뜻풀이는 그대로, 없애는 방향의 여러 표현을 받아들임',()=>{const {ctx}=setup(),issue='돌기둥이 남아 있어요';
 assert.equal(ctx.errorIntent(issue).meaning,'불필요한 것이 남아 있다는 오류다. 원문에서 남았다고 한 것을 제거한다.');
 for(const good of ['남아 있는 돌기둥을 제거해 줘.','돌기둥을 없애 줘.','돌기둥이 화면에서 사라지게 해 줘.','돌기둥이 더 이상 나오지 않게 해 줘.','돌기둥이 화면에 남지 않게 해 줘.','돌기둥이 남아 있지 않도록 해 줘.'])assert.equal(ctx.validErrorConversion(input(issue),good),true,good);
 for(const wrong of ['돌기둥이 남아 있게 해 줘.','돌기둥이 사라지지 않게 해 줘.','돌기둥이 계속 나타나게 해 줘.'])assert.equal(ctx.validErrorConversion(input(issue),wrong),false,wrong);
});
test('코인 선택지 변환: 맞는 답은 한 번에, 뒤집힌 답은 한 번 더 요청',async()=>{const answer='코인이 화면에 나타나도록 고쳐 줘. 주인공이 코인에 닿으면 그 코인이 화면에서 사라지도록 고쳐 줘.';
 let run=setup([answer]);const prompt=await run.ctx.convertPrompt('errors-coin-check',input(COIN),null);
 assert.equal(run.sent.length,1);assert.equal(prompt,'현재 게임 HTML을 다음과 같이 수정해 줘.\n\n'+answer+'\n\n요청한 변경 외의 기존 규칙과 이미지 URL은 유지하고, 수정한 전체 HTML을 html 코드블록 하나로 출력해 줘.');
 run=setup(['코인이 나타나지 않거나 먹어도 남아 있게 해 줘.',answer]);assert((await run.ctx.convertPrompt('errors-coin-check',input(COIN),null)).includes(answer));assert.equal(run.sent.length,2);
 run=setup(['남아 있는 코인을 모두 제거해 줘.','코인을 게임에서 없애 줘.']);await assert.rejects(run.ctx.convertPrompt('errors-coin-check',input(COIN),null),/변환하지 못/);assert.equal(run.sent.length,2);
});
