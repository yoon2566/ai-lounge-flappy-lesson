// Local only: no browser, no network, model replies are fixtures.
// Which interpretation rule every error option gets (7쪽, 10쪽, 그림 오류), and the 10쪽 option
// "코인이 나타나지 않거나 먹어도 남아요", whose conversion used to fail every time.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),{test}=require('node:test');
const src=name=>fs.readFileSync(path.join(__dirname,'../src',name),'utf8');
function setup(replies=[]){const sent=[];const ctx=vm.createContext({state:{},controller:null,setStatus(){},save(){},appendErrorReport(){},apiText:async prompt=>{sent.push(prompt);return replies.shift();}});vm.runInContext(src('enhanced-flow.js').split('function motionFor')[0],ctx);vm.runInContext(src('quiz-flow.js'),ctx);return {ctx,sent,get:name=>vm.runInContext(name,ctx)};}
const input=text=>JSON.stringify({issues:[text]});
const COIN='코인이 나타나지 않거나 먹어도 남아요',SPEED='너무 빨리 떨어지거나 너무 높이 올라가요',ITEM='아이템이 사라지지 않거나 정확히 1점이 아니에요';
const TARGET='주인공은 한 번 누르면 화면 높이의 10분의 1쯤 올라가고 누르지 않으면 1초쯤 걸려 바닥까지 내려오도록, 날아오르는 속도와 중력을 다시 계산해서 정해 줘.';
const HEAD='현재 게임 HTML을 다음과 같이 수정해 줘.\n\n',TAIL='\n\n요청한 변경 외의 기존 규칙과 이미지 URL은 유지하고, 수정한 전체 HTML을 html 코드블록 하나로 출력해 줘.';
const collide='충돌해도 계속되는 오류다',none=null;
// Option text → how its interpretation starts (null: no fixed interpretation, the model reads the text as written).
const expected={
 classic:{'시작 버튼이 작동하지 않아요':none,'누르면 상승하지 않아요':none,'손을 떼어도 내려오지 않아요':'아무것도 누르지 않는데도 주인공이 내려오지 않는 오류다','공중에서 다시 누르면 반응하지 않아요':'입력에 반응하지 않는 오류다','돌기둥이 생성되거나 이동하지 않아요':none,'돌기둥 틈이 너무 좁거나 높이가 같아요':none,'돌기둥에 닿아도 끝나지 않아요':collide,'바닥에 닿아도 끝나지 않아요':collide,'통과당 정확히 1점이 아니에요':none,'재시작해도 초기화되지 않아요':none,'게임 화면이 잘려요':none,[SPEED]:'주인공이 너무 빠르게(또는 너무 느리게) 오르내려'},
 coin:{'시작·상승·중력 조작이 이상해요':none,'돌기둥이 남아 있어요':'불필요한 것이 남아 있다는 오류다',[COIN]:'두 가지 오류가 함께 적혀 있다','코인 하나가 정확히 1점이 아니에요':none,'작은 검은 구름에 닿아도 끝나지 않아요':collide,'바닥에 닿아도 끝나지 않아요':collide,'재시작하면 점수·코인·구름이 초기화되지 않아요':none},
 image:{'이미지 URL의 그림이 안 보여요':'필요한 요소가 없거나 보이지 않는 오류다','주인공이 두 마리 동시에 보여요':none,'방향이 뒤집히거나 몸 위치가 튀어요':none,'투명해야 할 곳에 흰 상자가 보여요':none,'그림 크기가 맞지 않아요':none,[ITEM]:'두 가지 오류가 함께 적혀 있다. 첫째, 먹거나 획득한 대상이 계속 남는 오류다','장애물이 안 보이거나 충돌하지 않아요':none}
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
test('7쪽 "너무 빨리 떨어지거나 너무 높이 올라가요": 빠르기 목표는 변환에 맡기지 않고 코드가 붙임',async()=>{const {ctx}=setup(),intent=ctx.errorIntent(SPEED);
 assert.equal(intent.append,TARGET);assert(intent.meaning.includes('구체적인 수치와 계산 방법은 앱이 따로 붙이므로 쓰지 않는다'));assert(intent.meaning.includes('장애물의 빠르기나 다른 규칙은 바꾸지 않는다'));
 // The rewrite is not handed "날아오르는 속도와 중력" any more: it came back as "속도와 중력이 알맞은 빠르기로 오르내리게".
 assert(!intent.meaning.includes('중력'));assert.equal(ctx.validErrorConversion(input(SPEED),'주인공이 알맞은 빠르기로 오르내리게 고쳐 줘.'),true);
 for(const good of ['주인공이 알맞은 빠르기로 오르내리도록 날아오르는 속도와 중력을 고쳐 줘.','주인공이 너무 빨리 떨어지거나 너무 높이 올라가지 않도록 속도와 중력을 조절해 줘.','올빼미가 천천히 떨어지고 조금만 올라가게 해 줘.','떨어지는 빠르기와 날아오르는 높이를 적당하게 맞춰 줘.'])assert.equal(ctx.validErrorConversion(input(SPEED),good),true,good);
 // Echoes that keep the fault, and answers that say nothing about speed.
 for(const wrong of ['주인공이 너무 빨리 떨어지게 해 줘.','너무 높이 올라가도록 고쳐 줘.','주인공이 화면 왼쪽에 있게 해 줘.'])assert.equal(ctx.validErrorConversion(input(SPEED),wrong),false,wrong);
 // Picked on its own, nothing is left for the rewrite to decide: the fixed request and the target are used as they
 // are, without a call (the rewrite kept producing "속도와 중력이 알맞은 빠르기로 오르내리게…").
 let run=setup([]);assert.equal(await run.ctx.convertPrompt('errors-base-check',input(SPEED),null),HEAD+'주인공이 알맞은 빠르기로 오르내리게 고쳐 줘.\n\n'+TARGET+TAIL);assert.equal(run.sent.length,0);
 assert.equal(run.ctx.state.promptConversions['errors-base-check'].prompt,HEAD+'주인공이 알맞은 빠르기로 오르내리게 고쳐 줘.\n\n'+TARGET+TAIL);
 // Only the option as offered: a sentence the student typed may say more than the rule reads from it, so it is
 // rewritten as before (and still gets the target).
 for(const [typed,answer] of [['올빼미가 너무 빨리 내려와서 못 하겠어요','올빼미가 알맞은 빠르기로 내려오게 고쳐 줘.'],['너무 빨리 떨어지고 높이도 너무 높이 올라가요','주인공이 알맞은 빠르기로 떨어지고 알맞은 높이로 올라가게 고쳐 줘.']]){run=setup([answer]);assert.equal(await run.ctx.convertPrompt('errors-base-check',input(typed),null),HEAD+answer+'\n\n'+TARGET+TAIL,typed);assert.equal(run.sent.length,1);}
 // A sentence with its own figure is followed as written: the fixed target ("1초쯤") would contradict it.
 run=setup(['주인공이 3초쯤 걸려서 천천히 떨어지게 고쳐 줘.']);assert.equal(await run.ctx.convertPrompt('errors-base-check',input('너무 빨리 떨어져요. 3초쯤 걸려서 떨어지면 좋겠어요'),null),HEAD+'주인공이 3초쯤 걸려서 천천히 떨어지게 고쳐 줘.'+TAIL);
 for(const text of ['너무 빨리 떨어져요. 3초쯤 걸려서 떨어지면 좋겠어요','지금보다 2배로 너무 빨리 떨어져요','너무 높이 올라가서 절반만 올라가면 좋겠어요'])assert.equal(run.ctx.errorIntent(text),null,text);
 // A count or a score is not a speed: these still get the target.
 assert.equal(run.ctx.errorIntent('1번만 눌러도 너무 높이 올라가요')?.append,TARGET);
 // The option picked, and the wished-for time typed in the free box: the rewrite decides, no "1초쯤" beside "3초쯤".
 let mixedRun=setup(['주인공이 3초쯤 걸려서 천천히 떨어지게 고쳐 줘.']);assert.equal(await mixedRun.ctx.convertPrompt('errors-base-check',JSON.stringify({issues:[SPEED,'3초쯤 걸려서 떨어지면 좋겠어요']}),null),HEAD+'주인공이 3초쯤 걸려서 천천히 떨어지게 고쳐 줘.'+TAIL);
 mixedRun=setup(['주인공의 빠르기를 알맞게 고치고, 돌기둥을 지나면 정확히 1점만 오르게 해 줘.']);assert.equal(await mixedRun.ctx.convertPrompt('errors-base-check',JSON.stringify({issues:[SPEED,'통과당 정확히 1점이 아니에요']}),null),HEAD+'주인공의 빠르기를 알맞게 고치고, 돌기둥을 지나면 정확히 1점만 오르게 해 줘.\n\n'+TARGET+TAIL);
 assert.equal(run.ctx.exactErrorRequest(input(' '+SPEED+' ')),'주인공이 알맞은 빠르기로 오르내리게 고쳐 줘.');assert.equal(run.ctx.exactErrorRequest(input('바닥에 닿아도 끝나지 않아요')),'');
 // With other problems picked too, the rewrite runs and the target is still joined once. The target is not sent to it.
 const both=JSON.stringify({issues:[SPEED,'바닥에 닿아도 끝나지 않아요','너무 빨리 떨어져요']}),mixed='주인공의 빠르기를 알맞게 고쳐 줘. 바닥에 닿으면 게임이 끝나게 해 줘.';
 run=setup([mixed]);assert.equal(await run.ctx.convertPrompt('errors-base-check',both,null),HEAD+mixed+'\n\n'+TARGET+TAIL);assert.equal(run.sent.length,1);
 assert(run.sent[0].includes('주인공이 너무 빠르게(또는 너무 느리게) 오르내려'));assert(!run.sent[0].includes('10분의 1'),'the target itself is not sent to the rewrite');
});
test('빠르기 뜻풀이가 붙는 말과 붙지 않는 말',()=>{const {ctx}=setup();
 for(const text of [SPEED,'너무 빨리 떨어져요','올빼미가 너무 빨리 내려와서 못 하겠어요','누르면 너무 높이 올라가요','점프가 너무 높아요','너무 천천히 떨어져요','엄청 빠르게 떨어져요'])assert.equal(ctx.errorIntent(text)?.append,TARGET,text);
 // A stated change is followed as written; other objects' speed, and the pillar-gap option, are not the player's speed.
 for(const text of ['더 천천히 떨어지게 해 줘','너무 빨리 떨어지니까 중력을 반으로 줄여 줘','돌기둥이 너무 빨리 와요','구름이 너무 빨리 내려와요','코인이 너무 높이 떠 있어요','돌기둥 틈이 너무 좁거나 높이가 같아요','누르면 상승하지 않아요','점수가 너무 빨리 올라가요'])assert.equal(ctx.errorIntent(text)?.append,undefined,text);
 // Without such a symptom nothing is joined.
 assert.equal(ctx.validErrorConversion(input('바닥에 닿아도 끝나지 않아요'),'바닥에 닿으면 게임이 끝나게 해 줘.'),true);
 // Somebody else is too fast, or something else is reported with it: not the player's speed.
 for(const text of ['운석이 너무 빨리 떨어져요','별이 너무 빨리 내려와요','벽이 너무 빨리 내려와요','새들이 너무 빨리 날아와요','난이도가 너무 빨리 올라가요','틈이 너무 높아서 못 올라가요'])assert.equal(ctx.errorIntent(text)?.append,undefined,text);
 const both=ctx.errorIntent('너무 빨리 떨어지고 바닥에 닿아도 안 끝나요');assert.equal(both.append,undefined);assert(both.meaning.startsWith(collide));
 for(const text of ['주인공이 너무 빨리 떨어져요','떨어지는 속도가 너무 빨라요','캐릭터가 너무 높이 날아올라요'])assert.equal(ctx.errorIntent(text)?.append,TARGET,text);
 // A closing "fix it" does not turn a symptom into a different request; a stated change still does.
 for(const text of ['너무 빨리 떨어져요 고쳐 주세요','올빼미가 너무 빨리 떨어져요. 수정해 줘','너무 빨리 떨어진다 좀 고쳐줘'])assert.equal(ctx.errorIntent(text)?.append,TARGET,text);
 assert(ctx.errorIntent('바닥에 닿아도 안 끝나요. 고쳐 주세요').meaning.startsWith(collide));
 for(const text of ['바닥에 닿아도 안 끝나게 수정해 줘','천천히 떨어지게 고쳐 줘','너무 빨리 떨어지니까 느리게 고쳐 줘'])assert.equal(ctx.errorIntent(text),null,text);
 assert.equal(ctx.errorFallbackRequest(input('너무 빨리 떨어져요. 고쳐 주세요!')),'“너무 빨리 떨어져요” 문제를 고쳐 줘. 주인공이 알맞은 빠르기로 오르내리게 고쳐 줘.');
 // Natural answers that only say what should stop happening, and an echo that the "must" words alone would let through.
 for(const good of ['주인공이 너무 빨리 떨어지거나 너무 높이 올라가지 않게 해 줘.','주인공이 서서히 내려오게 해 줘.','조금 덜 빨리 떨어지게 해 줘.'])assert.equal(ctx.validErrorConversion(input(SPEED),good),true,good);
 assert.equal(ctx.validErrorConversion(input(SPEED),'중력을 조절해서 너무 빨리 떨어지게 해 줘.'),false);
});
test('둘째로 적은 문제의 빠르기 목표도 붙고, 틀 없는 변환의 줄 앞 기호는 그대로 둠',async()=>{const mixed='바닥에 닿으면 게임이 끝나게 해 줘. 주인공의 빠르기를 알맞게 고쳐 줘.';
 let run=setup([mixed]);assert.equal(await run.ctx.convertPrompt('errors-base-check',JSON.stringify({issues:['바닥에 닿아도 끝나지 않아요',SPEED]}),null),HEAD+mixed+'\n\n'+TARGET+TAIL);
 run=setup(['- 구름이 화면에 나타나게 해 줘.']);assert.equal(await run.ctx.convertPrompt('errors-base-check',input('구름이 없어요'),null),HEAD+'- 구름이 화면에 나타나게 해 줘.'+TAIL);
 run=setup(['- 밤하늘을 그려 줘.\n- 별을 많이 넣어 줘.']);assert.equal(await run.ctx.convertPrompt('image-background','밤하늘',null),'- 밤하늘을 그려 줘.\n- 별을 많이 넣어 줘.');
});
test('빠르기 목표는 다른 오류 변환에는 붙지 않음',async()=>{const answer='바닥에 닿으면 게임이 끝나게 해 줘.',run=setup([answer]);
 assert.equal(await run.ctx.convertPrompt('errors-base-check',input('바닥에 닿아도 끝나지 않아요'),null),HEAD+answer+TAIL);
});
test('코인 선택지 변환: 맞는 답은 한 번에, 뒤집힌 답은 한 번 더 요청',async()=>{const answer='코인이 화면에 나타나도록 고쳐 줘. 주인공이 코인에 닿으면 그 코인이 화면에서 사라지도록 고쳐 줘.';
 let run=setup([answer]);const prompt=await run.ctx.convertPrompt('errors-coin-check',input(COIN),null);
 assert.equal(run.sent.length,1);assert.equal(prompt,'현재 게임 HTML을 다음과 같이 수정해 줘.\n\n'+answer+'\n\n요청한 변경 외의 기존 규칙과 이미지 URL은 유지하고, 수정한 전체 HTML을 html 코드블록 하나로 출력해 줘.');
 run=setup(['코인이 나타나지 않거나 먹어도 남아 있게 해 줘.',answer]);assert((await run.ctx.convertPrompt('errors-coin-check',input(COIN),null)).includes(answer));assert.equal(run.sent.length,2);
 // Two wrong rewrites in a row: no error for the student, the request is written from the option itself.
 run=setup(['남아 있는 코인을 모두 제거해 줘.','코인을 게임에서 없애 줘.']);assert.equal(await run.ctx.convertPrompt('errors-coin-check',input(COIN),null),HEAD+'“'+COIN+'” 문제를 고쳐 줘. 대상이 화면에 나타나게 해 줘. 주인공이 먹으면 그 대상이 화면에서 사라지게 해 줘.'+TAIL);assert.equal(run.sent.length,2);
});
test('두 번 다 쓸 수 없는 답이면 오류 대신 증상에서 바로 만든 요청문',async()=>{
 // The rules that read a situation carry the request used in that case; the two wide ones ("남아", "없어요/안 보여요") do not.
 const {ctx,get}=setup(),withFix=[];for(const kind of ['classic','coin','image'])for(const text of get('errorQuestions')[kind]){const intent=ctx.errorIntent(text);if(intent?.fix){assert.match(intent.fix,/줘\.$/,text);withFix.push(text);}}
 assert.deepEqual(withFix,['손을 떼어도 내려오지 않아요','공중에서 다시 누르면 반응하지 않아요','돌기둥에 닿아도 끝나지 않아요','바닥에 닿아도 끝나지 않아요',SPEED,COIN,'작은 검은 구름에 닿아도 끝나지 않아요','바닥에 닿아도 끝나지 않아요',ITEM]);
 for(const text of ['돌기둥이 남아 있어요','이미지 URL의 그림이 안 보여요','구름이 없어요'])assert.equal(ctx.errorFallbackRequest(input(text)),'“'+text+'” 문제를 고쳐 줘.');
 // Misread by a wide rule: nothing wrong is added. (These once got "남아 있는 것이 … 없애 줘" / "보이지 않는 것이 … 나타나게 해 줘".)
 assert.equal(ctx.errorIntent('다시 시작해도 점수가 남아 있어요'),null);assert(ctx.errorIntent('터치해도 반응이 없어요').meaning.startsWith('입력에 반응하지 않는 오류다'));
 // A start button that does nothing is about starting, not flapping: no rule, so "…게임이 시작되게 해 줘" is taken as it comes.
 for(const text of ['시작 버튼을 터치해도 반응이 없어요','시작을 눌러도 반응이 없어요'])assert.equal(ctx.errorIntent(text),null,text);
 assert.equal(ctx.errorFallbackRequest(input('목숨이 남아 있는데 끝나요')),'“목숨이 남아 있는데 끝나요” 문제를 고쳐 줘.');
 for(const text of ['눌러도 변화가 없어요','고쳐도 소용이 없어요','문제가 없어요','터치해도 반응이 없어요'])assert(!ctx.errorIntent(text)?.meaning.startsWith('필요한 요소가 없거나'),text);
 assert.equal(ctx.errorFallbackRequest(input('돌기둥에 닿아도 끝나지 않아요')),'“돌기둥에 닿아도 끝나지 않아요” 문제를 고쳐 줘. 닿으면 게임이 끝나게 해 줘.');
 assert.equal(ctx.errorFallbackRequest(input(ITEM)),'“'+ITEM+'” 문제를 고쳐 줘. 주인공이 먹으면 그 대상이 화면에서 사라지게 해 줘. 하나를 먹을 때마다 점수가 정확히 한 번, 1점만 오르게 해 줘.');
 // Several problems: one line each. A line that is already a request is passed on as written; one without a rule is named.
 assert.equal(ctx.errorFallbackRequest(JSON.stringify({issues:['바닥에 닿아도 끝나지 않아요.','구름을 빨간색으로 바꿔 줘','게임 화면이 잘려요',' 점수 글자를 더 크게 해 주세요! ']})),'“바닥에 닿아도 끝나지 않아요” 문제를 고쳐 줘. 닿으면 게임이 끝나게 해 줘.\n구름을 빨간색으로 바꿔 줘\n“게임 화면이 잘려요” 문제를 고쳐 줘.\n점수 글자를 더 크게 해 주세요!');
 // Empty answers, code instead of a request, and invented arrow keys all end the same way.
 for(const replies of [['',''],['```html\n<html></html>\n```','<html><body></body></html>'],['위쪽 방향키를 누르면 올라가게 해 줘.','화살표 키로 올라가게 해 줘.']]){const run=setup(replies);assert.equal(await run.ctx.convertPrompt('errors-base-check',input('누르면 상승하지 않아요'),null),HEAD+'“누르면 상승하지 않아요” 문제를 고쳐 줘.'+TAIL);assert.equal(run.sent.length,2);}
 // The speed target is still joined to a fallback request (two problems, both rewrites invent arrow keys).
 const run=setup(['위쪽 방향키로 천천히 오르게 하고 바닥에 닿으면 끝나게 해 줘.','화살표 키를 누르면 알맞게 오르게 해 줘.']);assert.equal(await run.ctx.convertPrompt('errors-base-check',JSON.stringify({issues:[SPEED,'바닥에 닿아도 끝나지 않아요']}),null),HEAD+'“'+SPEED+'” 문제를 고쳐 줘. 주인공이 알맞은 빠르기로 오르내리게 고쳐 줘.\n“바닥에 닿아도 끝나지 않아요” 문제를 고쳐 줘. 닿으면 게임이 끝나게 해 줘.\n\n'+TARGET+TAIL);assert.equal(run.sent.length,2);
 // A network failure is still an error (the student presses again); nothing is saved for it.
 const failing=setup([]);failing.ctx.apiText=async()=>{throw Error('인터넷에 연결하지 못했어요.');};await assert.rejects(failing.ctx.convertPrompt('errors-base-check',input('바닥에 닿아도 끝나지 않아요'),null),/연결하지 못했어요/);assert.equal(failing.ctx.state.promptConversions['errors-base-check'],undefined);
});
test('“없어요”로 끝나도 화면에서 빠진 것이 아닌 말은 따로 풀이하지 않음',()=>{const {ctx}=setup();
 for(const text of ['너무 빨라서 할 수 없어요','틈이 좁아서 지나갈 수 없어요','시작할 수가 없어요','돌기둥이 너무 빨리 와서 피할 수 없어요','게임이 재미없어요','점수가 오를 수 업어요'])assert.equal(ctx.errorIntent(text),null,text);
 for(const text of ['구름이 없어요','소리가 업어요','점수판이 안 보여요'])assert(ctx.errorIntent(text).meaning.startsWith('필요한 요소가 없거나 보이지 않는 오류다'),text);
 // What a correct answer to a missing element looks like, including wordings the old check turned down.
 for(const good of ['구름이 화면에 나타나게 해 줘.','구름이 나오게 고쳐 줘.','구름이 화면에 그려지게 해 줘. 다른 것은 제거하지는 마.','구름을 추가해 줘.'])assert.equal(ctx.validErrorConversion(input('구름이 없어요'),good),true,good);
 for(const wrong of ['구름을 없애 줘.','구름을 제거해 주세요.','구름이 보이지 않게 해 줘.'])assert.equal(ctx.validErrorConversion(input('구름이 없어요'),wrong),false,wrong);
});
test('“닿으면 … 계속 …”은 닿아도 안 끝난다는 뜻이 아님',()=>{const {ctx}=setup();
 // Read as "does not end", these told the game to end when a coin is touched.
 for(const text of ['코인에 닿으면 점수가 계속 올라가요','안 닿았는데 계속 죽어요','코인에 닿아도 점수가 계속 그대로예요','구름에 닿으면 계속 깜빡여요'])assert(!ctx.errorIntent(text)?.meaning.startsWith(collide),text);
 assert(ctx.errorIntent('코인에 닿아도 계속 남아 있어요').meaning.startsWith('주인공이 먹은(닿은) 대상이 화면에 계속 남는 오류다'));
 for(const text of ['돌기둥에 닿아도 계속 날아가요','바닥에 닿아도 계속해요','구름에 부딪혀도 계속 진행돼요','닿았는데도 계속 움직여요','돌기둥에 닿아도 안 죽어요','부딪쳤는데 안 끝나요'])assert(ctx.errorIntent(text)?.meaning.startsWith(collide),text);
 for(const good of ['돌기둥에 닿으면 게임이 끝나게 해 줘.','돌기둥에 닿으면 게임을 끝내 줘.','닿으면 멈추고 게임 오버 화면을 보여 줘.','닿아도 끝나지 않는 문제를 고쳐서 닿으면 바로 끝나게 해 줘.','닿으면 주인공이 죽게 해 줘.'])assert.equal(ctx.validErrorConversion(input('돌기둥에 닿아도 끝나지 않아요'),good),true,good);
 for(const wrong of ['돌기둥에 닿아도 끝나지 않게 해 줘.','닿아도 계속 진행되도록 해 줘.','닿아도 죽지 않도록 해 줘.','돌기둥을 더 크게 해 줘.'])assert.equal(ctx.validErrorConversion(input('돌기둥에 닿아도 끝나지 않아요'),wrong),false,wrong);
});
test('맞는 답을 떨어뜨리던 검사 넓힘: 공중 반응·상승·사라짐·남은 돌기둥·24쪽 아이템',()=>{const {ctx}=setup(),ok=(issue,answer)=>assert.equal(ctx.validErrorConversion(input(issue),answer),true,issue+' ← '+answer),no=(issue,answer)=>assert.equal(ctx.validErrorConversion(input(issue),answer),false,issue+' ← '+answer);
 for(const good of ['공중에서 다시 눌러도 위로 날아오르게 해 줘.','공중에서도 누르면 점프하게 해 줘.','공중에서 다시 누르면 반응하게 해 줘. 지상에서만 되게 바꾸지는 마.'])ok('공중에서 다시 누르면 반응하지 않아요',good);
 for(const wrong of ['공중에서는 반응하지 않도록 해 줘.','땅에 있을 때만 점프하게 해 줘.'])no('공중에서 다시 누르면 반응하지 않아요',wrong);
 for(const good of ['누르면 위로 날아오르게 해 줘.','누르면 점프하게 해 줘.'])ok('새가 안 올라가요',good);no('새가 안 올라가요','눌러도 올라가지 않게 해 줘.');
 for(const good of ['별을 먹으면 없어지고 점수가 오르게 해 줘.','먹은 별은 지워 줘.'])ok('별이 안 사라져요',good);no('별이 안 사라져요','별을 먹어도 사라지지 않게 해 줘.');
 for(const good of ['돌기둥이 더 이상 생성되지 않게 해 줘.','돌기둥이 그려지지 않게 해 줘.'])ok('돌기둥이 남아 있어요',good);
 // 24쪽: both halves have to be in the answer.
 for(const good of ['아이템을 먹으면 사라지게 하고, 하나에 정확히 1점만 오르게 해 줘.','먹은 아이템은 없어지게 하고 점수는 한 번만 오르게 해 줘.','아이템에 닿으면 제거하고 점수가 중복으로 오르지 않게 해 줘.'])ok(ITEM,good);
 for(const wrong of ['아이템을 먹으면 사라지게 해 줘.','아이템 하나에 정확히 1점만 오르게 해 줘.','아이템을 먹어도 사라지지 않게 하고 1점씩 오르게 해 줘.'])no(ITEM,wrong);
 assert(!ctx.errorIntent('별이 안 사라져요').meaning.includes('두 가지'));
});
test('7쪽 선택지를 보여 주는 순서: 빠르기 선택지는 조작 문제들 바로 뒤',()=>{const {get}=setup(),order=[...get('errorOrder').classic],options=[...get('errorQuestions').classic];
 assert.deepEqual([...order].sort((a,b)=>a-b),options.map((text,i)=>i),'every option once');
 assert.deepEqual(order.slice(0,5).map(i=>options[i]),['시작 버튼이 작동하지 않아요','누르면 상승하지 않아요','손을 떼어도 내려오지 않아요','공중에서 다시 누르면 반응하지 않아요',SPEED]);
 assert.equal(options.indexOf(SPEED),options.length-1,'saved selections are by index: the new option stays last in storage order');
 assert.equal(get('errorOrder').coin,undefined);
});
