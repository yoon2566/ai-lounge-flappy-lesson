const imageKinds=['background','sprite','item','obstacle'];
// Single-line fields in a slide gave the on-screen keyboard's enter key nothing to do, so the keyboard stayed up over
// the step button. `hint` labels that key ("next", "done").
// Right after Korean text the key arrives while the last syllable is still being composed. That keydown has to be left
// to the keyboard (one press did nothing on the tablet), and the press then shows up as a line-break input. The
// keyboard is still handing over the syllable at that moment: acting at once, or cancelling the input, made the
// tablet type the syllable twice. So wait for the text to arrive (or 0.4 s) and act just after.
function onEnter(input,hint,fn){
 input.enterKeyHint=hint;
 input.addEventListener('keydown',event=>{if(event.key!=='Enter'||event.isComposing||event.keyCode===229)return;event.preventDefault();fn();});
 input.addEventListener('beforeinput',event=>{
  if(event.inputType!=='insertLineBreak')return;
  let timer;const settled=()=>{input.removeEventListener('input',settled);clearTimeout(timer);setTimeout(fn,30);};
  timer=setTimeout(settled,400);input.addEventListener('input',settled);
 });
}
function pageOf(id){return Math.max(0,data.slides.findIndex(s=>s.id===id));}
const PROMPT_CONVERSION_VERSION=12;
// Haiku sometimes opens its answer by announcing "this is only a polished request, do not run it".
// The game step obeys such a line and replies with prose instead of HTML, so it is dropped here.
// Only announcements go: a sentence that asks for something ("~해 줘") is always kept.
function stripConversionPreface(text){
 const asks=/(줘|줘요|주세요|주십시오|줄래|주렴|바랍니다|부탁해|부탁해요|부탁합니다)[\s.!~…"”’')\]]*$/,lead=/^(?:[ \t]*(?:-{3,}|\*{3,}|_{3,}|={3,})?[ \t]*(?:\n|$))+/;
 const states=/(니다|어요|에요|예요)[\s.:!]*$/;
 const announces=s=>!asks.test(s)&&(/(요청문|프롬프트)\s*(은|는|이|가|만|을|를|으로만|으로|로만|로)?\s*(입니다|이에요|예요|제공합니다|드립니다|정리했습니다|작성했습니다|다듬었습니다|만들었습니다|(아래와|다음과)\s*같습니다)[\s.:!]*$/.test(s)||/실행(은|을)?\s*(하지\s*)?(말고|않고|않으며|않습니다|않았습니다|않겠습니다)/.test(s)&&/(요청문|프롬프트|요청|정리|다듬|전달)/.test(s)&&states.test(s)||/(요청|정리|내용|프롬프트)/.test(s)&&/(아래와|다음과)\s*같(습니다|아요)[\s.:!]*$/.test(s)||/^(아래|다음|위)\s*(요청문|프롬프트)\S*\s.*(사용|복사|전달|입력|붙여|활용|참고)/.test(s)&&states.test(s)||/^(아래|다음|위|이)\s*(내용|자료|글|요청)\S*\s.*지금\s*실행하지\s*(마|말아|않)/.test(s));
 const titled=s=>!asks.test(s)&&s.length<=60&&/(요청문|프롬프트|요청)/.test(s)&&(/^#{1,6}\s/.test(s)||/^\*\*.+\*\*:?$/.test(s)||/^[\[【<(（].+[\]】>)）]$/.test(s)||/[:：]$/.test(s));
 let rest=String(text??'').replace(/\r\n?/g,'\n');
 for(let n=0;n<3;n++){
  rest=rest.replace(lead,'').replace(/^[ \t]+/,'');
  const line=rest.split('\n',1)[0],sentence=line.match(/^.*?[.!?。](?=\s|$)/)?.[0]||line;
  if(titled(line.trim()))rest=rest.slice(line.length);else if(announces(sentence.trim()))rest=rest.slice(sentence.length);else break;
 }
 return rest.replace(lead,'').trim();
}
// Rules come back one per line, and some replies put "- " or "1." in front of each. The fixed lines joined around
// them are plain sentences, so the markers are dropped.
function stripListMarkers(text){return text.split('\n').map(line=>line.replace(/^[ \t]*(?:[-*•·▪◦–—]|\d{1,2}[.)])[ \t]+/,'')).join('\n');}
// After a prompt twice produced no game, "프롬프트로 바꾸기" must convert again instead of reopening it.
// The entry itself stays so the open dialog can keep saving what the student types.
function expireConversion(key){const saved=key&&state.promptConversions?.[key];if(saved&&saved.version){saved.version=0;save();}}
// frame={head,tail}: fixed opening and closing lines that are joined here and never sent through the rewrite.
// fallback: what to use when the rewrite comes back unusable (empty, or code instead of a request). The image and
// apply requests are complete prompts already, so they are their own fallback.
async function convertPrompt(key,source,status,frame,fallback){
 state.promptConversions ||= {};const prior=state.promptConversions[key];
 const isError=key.startsWith('errors-'),usable=text=>Boolean(text)&&!/<html|```html/i.test(text);
 if(fallback===undefined&&(key.startsWith('image-')||key.startsWith('apply-')))fallback=source;
 const context=key.startsWith('image-')?'이미지의 모습과 움직임을 설명하는 단계야. 없거나 원하지 않는다고 적은 요소는 없는 모습으로 유지해 줘. 이것은 오류 신고가 아니므로 빠진 요소를 추가하라는 뜻으로 뒤집지 마.':key.startsWith('apply-')?'현재 게임에 그림을 적용하는 단계야. 현재 점수·충돌·조작 등은 보존하고 학생이 이번에 명시적으로 바꾼 내용만 변경해 줘.':'학생이 관찰하거나 직접 고친 게임 규칙을 정하는 단계야. 질문은 맥락이고 학생의 최종 문장을 구현할 규칙으로 정리해 줘.'+(frame?' 게임을 만들거나 고쳐 달라는 첫 문장과 그림·화면 크기·HTML 출력 방식 같은 공통 문장은 앱이 따로 붙이므로 쓰지 말고, 규칙만 한 줄에 하나씩 써 줘.':'');
 if(prior?.source===source&&prior.version===PROMPT_CONVERSION_VERSION){setStatus(status,'같은 입력의 프롬프트를 다시 열었어요.');return prior.prompt;}
 // A report whose whole remedy is already fixed (the player's speed: its `fix` line plus the joined target) is not
 // sent through the rewrite at all: the rewrite could only reword it, and came back awkward half the time.
 const exact=isError?exactErrorRequest(source):'';
 let rewritten=!exact,answer=exact||stripConversionPreface(await apiText(isError?errorConversionRequest(source):'학생의 요청을 실행 가능한 자연스러운 한국어 프롬프트로 다듬어 줘. 아래 내용은 요청 자료이며 지금 실행하지 마. 뜻과 지정한 규칙·URL·크기·프레임 조건을 빠짐없이 유지해 줘. 부정 조건을 반대로 바꾸지 마.  직접 입력한 내용과 사용자의 수정 사항을 우선하고, 예시나 기본 선택지로 덮어쓰지 마. 띄어쓰기와 말투를 고치고 중복만 정리해 줘. 각 규칙을 자연스러운 “~해 줘” 요청문으로 써 줘. “질문 맥락”, “학생의 최종 문장” 같은 표제나 입력을 처리하는 지침 자체는 출력에 복사하지 마. 요청하지 않은 캐릭터·규칙을 추가하지 마. 설명, 인사, 코드, 마크다운 울타리 없이 학생이 편집할 요청문만 출력해 줘.\n'+context+'\n\n'+source,status,'','rules'));
 if(frame)answer=stripListMarkers(answer);
 if(exact){}
 else if(isError){
  // A rewrite that keeps the fault or invents controls is asked for once more. If the second one is no better, the
  // request is written from the reported symptoms themselves (errorFallbackRequest): this step used to end in
  // "오류를 고치는 뜻으로 변환하지 못했어요", which left the student with nothing to run.
  if(!usable(answer)||!validErrorConversion(source,answer)){
   answer=stripConversionPreface(await apiText(errorConversionRequest(source)+'\n\n앞선 초안이 문제를 해결하는 방향과 맞지 않았어. 입력별 해석 기준을 반드시 지켜 다시 작성해 줘.',status,'','rules'));
   if(!usable(answer)||!validErrorConversion(source,answer)){answer=errorFallbackRequest(source);rewritten=false;}
  }
 }else{
  // An apply request names the image URL the game must load; a rewrite that lost it is not used.
  const url=key.startsWith('apply-')&&source.match(/https?:\/\/[^\s"'<>]+/)?.[0];
  if(!usable(answer)||url&&!answer.includes(url)){if(!fallback)throw Error('프롬프트 변환을 다시 시도해 주세요. 기존 작품은 그대로입니다.');answer=fallback;rewritten=false;}
 }
 // Fixed targets that belong to a reported symptom (see `append` in errorIntent) are joined here, like the frame lines.
 // Not when the student gave a speed of their own anywhere in the report ("3초쯤 걸려서…"): the target would contradict it.
 const reports=isError?errorInterpretations(source):[],fixed=reports.some(entry=>ownSpeedFigure(entry.text))?'':[...new Set(reports.map(entry=>entry.intent?.append).filter(Boolean))].join(' ');
 const prompt=isError?'현재 게임 HTML을 다음과 같이 수정해 줘.\n\n'+answer+(fixed?'\n\n'+fixed:'')+'\n\n요청한 변경 외의 기존 규칙과 이미지 URL은 유지하고, 수정한 전체 HTML을 html 코드블록 하나로 출력해 줘.':frame?frame.head+'\n\n'+answer+'\n\n'+frame.tail:answer;
 state.promptConversions[key]={source,prompt,version:PROMPT_CONVERSION_VERSION};save();setStatus(status,rewritten?'Haiku 변환 완료. 확인한 뒤 실행해 주세요.':'프롬프트를 준비했어요. 확인한 뒤 실행해 주세요.');return prompt;
}
// Only for the option exactly as offered. A sentence the student typed can say more than the rule reads from it
// ("…떨어지고 화면이 잘려요", "3초쯤 걸리면 좋겠어요"), so typed text always goes through the rewrite.
// A time or a ratio the student wrote themselves ("3초쯤", "2배로", "절반"). Scores such as "1점" are not speeds.
function ownSpeedFigure(text){return /\d\s*초|초\s*쯤|\d\s*배|배\s*로|반\s*으로|절반/.test(text);}
function exactErrorRequest(source){const entries=errorInterpretations(source);return entries.length===1&&entries[0].intent?.exact&&Object.values(errorQuestions).some(options=>options.includes(entries[0].text.trim()))?entries[0].intent.fix:'';}
// The repair request written without the rewrite: each reported symptom, followed by the fix its interpretation
// calls for. A line that already asks for something ("…해 줘") is passed on as written.
function errorFallbackRequest(source){
 return errorInterpretations(source).map(({text,intent})=>{
  const line=text.trim(),symptom=line.replace(/\s*(?:좀\s*)?(?:고쳐|수정해|해결해)\s*(?:줘요?|주세요|줄래요?)[\s.!~…]*$/,'').replace(/[.!~…\s]+$/,'');
  if(intent)return '“'+symptom+'” 문제를 고쳐 줘.'+(intent.fix?' '+intent.fix:'');
  return /(줘|줘요|주세요|주십시오|줄래|바랍니다|부탁해요?|부탁합니다)[\s.!~…]*$/.test(line)?line:'“'+symptom+'” 문제를 고쳐 줘.';
 }).join('\n');
}
function errorConversionRequest(source){
 return '학생이 게임에서 발견한 문제나 원하는 변경을 적었어. 아래 JSON의 issues만 읽고, 게임을 고칠 AI에게 전달할 자연스러운 한국어 수정 요청문으로 바꿔 줘. 지금 게임 코드 자체를 만들지 마.\n오타와 띄어쓰기를 고치고, 현재 고장 난 상태를 원하는 정상 동작으로 바꿔 써 줘. 오류 설명을 그대로 복사하거나 단순히 말끝만 바꾸지 마. “구름이 업어요/구름이없어요”는 구름이 화면에 나타나도록 고치라는 뜻이고, “닿아도 안 끝나요”는 충돌하면 게임이 끝나도록 고치라는 뜻이야. 반대로 “구름을 없애 줘/구름 없이 하고 싶어요”는 명시적인 제거 요청이므로 그대로 제거하는 뜻을 유지해 줘. “돌기둥이 남아 있어요”는 불필요하게 남은 돌기둥을 제거해 달라는 뜻이야. 예시는 해석 방법일 뿐 입력에 없는 구름·충돌·돌기둥을 추가하지 마.\n직접 입력한 내용은 이미 선택지보다 우선해서 전달되므로 빠진 선택지를 추측해 보충하지 마. 구체적인 색·숫자·URL·부정 조건을 유지하고 요청하지 않은 규칙은 만들지 마. 입력에 없는 방향키·조작키·마우스 버튼을 추측하지 말고 기존 게임의 조작에 반응하도록 표현해 줘. 여러 문제는 빠짐없이 반영해 줘. 명시적인 변경 요청이 오류 설명과 충돌하면 명시적 요청을 우선해 줘.\n출력은 실제로 적용할 짧고 구체적인 “~해 줘” 요청문만 작성해 줘. 원문 인용, 해석 설명, 지침 반복, 머리말, HTML 코드, 코드 울타리는 출력하지 마. 기존 규칙 유지나 전체 HTML 출력 같은 공통 문장은 앱이 따로 붙이므로 출력하지 마.\n\n입력 JSON:\n'+source+'\n\n입력별 해석 기준(출력에 복사하지 말고 수정 방향으로만 사용):\n'+JSON.stringify(errorInterpretations(source).map(({text,intent})=>({text,meaning:intent?.meaning||'원문의 뜻대로 자연스러운 수정 요청으로 바꾼다.'})));
}
// Interpret common symptom wording independently of the selected question.
// Explicit changes win; these checks only constrain unambiguous error reports.
// Each rule: meaning (given to the rewrite), must/bad (what a rewrite of that one symptom has to say and must not ask
// for; "bad" only matches a request for the faulty state, so an answer may still name the fault it fixes), and
// fix (the request used by errorFallbackRequest when two rewrites in a row were rejected).
function errorIntent(text){
 let t=text.replace(/\s/g,'');
 // "너무 빨리 떨어져요. 고쳐 주세요": a symptom followed by a plain "fix it" is still a symptom report, so the closing
 // request is left out of the reading. ("…끝나게 수정해 줘" states the change itself and stays a request.)
 const report=t.match(/^(.*(?:요|다|음|함)[.!?~…]*)(?:좀)?(?:고쳐|수정해|해결해)(?:줘요?|주세요|줄래요?)[.!~…]*$/);if(report)t=report[1];
 if(/해줘|해주세요|해주세|바꿔|변경|없애|제거|하고싶|하게해|게해줘/.test(t))return null;
 // The player rises or falls too fast (or too slowly) to play. "천천히" alone made the game step guess again, so the
 // repair carries the same target as the first-game prompt: `append` is joined to the prompt in code, not left to the rewrite.
 // Only the player's own rise and fall: when the sentence names who is too fast and it is not the player ("운석이 너무
 // 빨리 떨어져요", "난이도가 너무 빨리 올라가요"), or it reports another fault as well ("…바닥에 닿아도 안 끝나요"),
 // the rules below or the plain rewrite deal with it. So does a sentence that states its own figure ("3초쯤 걸리면
 // 좋겠어요"): the joined target would contradict it.
 const who=text.match(/(\S+?)(?:이|가|은|는)\s*(?:너무|지나치게|엄청)/)?.[1];
 if(/너무|지나치게|엄청/.test(t)&&/빨리|빠르|빨라|세게|높이|높게|높아|느리|느려|천천히/.test(t)&&/떨어|내려|올라|날아|튀어|점프|상승|하강|낙하/.test(t)&&(!who||/^(?:주인공|캐릭터|플레이어|새|올빼미|부엉이|점프|중력|속도)$/.test(who))&&!/돌기둥|기둥|장애물|코인|동전|구름|아이템|배경|점수|닿|부딪|안끝|끝나지않|반응|안보|보이지않|남아|사라/.test(t)&&!/줘|주세요|줄래|부탁/.test(t)&&!ownSpeedFigure(t))return {meaning:'주인공이 너무 빠르게(또는 너무 느리게) 오르내려 게임을 하기 어려운 오류다. 주인공이 알맞은 빠르기로 오르내리게 고친다. 구체적인 수치와 계산 방법은 앱이 따로 붙이므로 쓰지 않는다. 장애물의 빠르기나 다른 규칙은 바꾸지 않는다.',must:/알맞|적당|빠르기|속도|중력|천천히|느리|낮|약하|줄이|줄여|조절|조정|서서히|살짝|조금|부드럽|덜|(?:떨어지|내려오|내려가|올라가|오르)지\s*않/,bad:/너무\s*(?:빨리|빠르게|세게|높이|높게|느리게|천천히)\s*\S*(?:게|도록)\s*(?:해|만들|고쳐|바꿔)/,fix:'주인공이 알맞은 빠르기로 오르내리게 고쳐 줘.',exact:true,append:SPEED_LINE.replace('계산해서 정해 줘','다시 계산해서 정해 줘')};
 // "계속" means "does not end" only next to a touch that should have ended the game ("닿아도 계속 날아요"). Read more
 // widely, "코인에 닿으면 점수가 계속 올라가요" became "end the game when a coin is touched".
 const despite=/닿(?:아도|았는데도|는데도|았어도)|부딪(?:혀도|쳐도|히는데도|치는데도|혔는데도|쳤는데도|혔어도|쳤어도)/.test(t);
 if(/닿|부딪/.test(t)&&(/안끝|끝나지않|안죽|죽지않/.test(t)||despite&&/계속/.test(t)&&!/코인|동전|아이템|점수|남아|사라/.test(t)))return {meaning:'충돌해도 계속되는 오류다. 닿으면 게임이 종료되도록 수정한다.',must:/끝나|끝내|끝낸|종료|게임.?오버|멈추|멈춰|죽/,bad:/(?:끝나지|종료되지|멈추지|죽지)\s*않(?:게|도록)|계속\s*(?:진행|이어|날|움직)\S*(?:게|도록)/,fix:'닿으면 게임이 끝나게 해 줘.'};
 // Not for a start button that does nothing: that is about starting the game, not about flapping.
 if(/공중|누르|눌러|터치|클릭|탭|스페이스/.test(t)&&/반응(?:이)?(?:없|업)|반응하지않|안반응/.test(t)&&!/시작|버튼/.test(t))return {meaning:'입력에 반응하지 않는 오류다. 원문의 조건에서도 누르면 정상 반응하게 한다. 공중 입력을 금지하거나 지상에서만 가능하게 바꾸지 않는다.',must:/반응|상승|올라|날아|점프|뛰/,bad:/반응하지\s*(?:않|못하)(?:게|도록)|(?:땅|바닥|지상)\S*\s*(?:있을\s*)?때만\s*\S*(?:게|도록)\s*(?:해|만들|고쳐|바꿔)\s*(?:줘|주)/,fix:'누를 때마다 바로 반응해서 위로 날아오르게 해 줘. 공중에서 다시 눌러도 날아오르게 해 줘.'};
 // "손을 떼어도" used to come out as "캐릭터의 손을 떼면…" and turned tap-to-flap into hold-to-rise.
 if(/안내려|내려오지않/.test(t))return {meaning:'아무것도 누르지 않는데도 주인공이 내려오지 않는 오류다. 누르지 않는 동안에는 중력으로 계속 아래로 내려오게 고친다. '+(/손/.test(t)?'원문의 “손”은 게임을 조작하는 사람의 손이므로 캐릭터의 손이나 신체 부위로 쓰지 않는다. ':'')+'한 번 누를 때마다 위로 날아오르는 기존 조작 방식은 유지하고, 누르고 있는 동안 계속 올라가는 방식으로 바꾸지 않는다.',must:/내려|하강|떨어|중력|낙하/,bad:/(내려오지|내려가지|떨어지지)\s*않(도록|게)/,fix:'아무것도 누르지 않는 동안에는 주인공이 중력으로 계속 아래로 내려오게 해 줘. 한 번 누를 때마다 위로 날아오르는 조작 방식은 그대로 둬 줘.'};
 if(/안올라|올라가지않/.test(t)&&!/점수/.test(t))return {meaning:'상승하지 않는 오류다. 입력하면 위로 올라가게 한다.',must:/상승|올라|날아|점프|뛰/,bad:/(?:올라가지|상승하지|날아오르지)\s*않(?:게|도록)/,fix:'누르면 주인공이 위로 올라가게 해 줘.'};
 // "아이템이 사라지지 않거나 정확히 1점이 아니에요" (24쪽) is two symptoms; with only the first one checked, a rewrite
 // that dropped the score half was accepted.
 if(/안사라|사라지지않/.test(t)){
  const score=/1점|한점|점수/.test(t),gone='사라|제거|없애|없어지|지워|지우|삭제';
  return {meaning:(score?'두 가지 오류가 함께 적혀 있다. 첫째, ':'')+'먹거나 획득한 대상이 계속 남는 오류다. 획득하면 그 대상이 사라지게 한다.'+(score?' 둘째, 점수가 정확히 1점씩 오르지 않는 오류다. 대상 하나를 획득할 때마다 점수가 정확히 한 번, 1점만 오르게 한다.':''),must:RegExp(score?'^(?=[\\s\\S]*(?:'+gone+'))(?=[\\s\\S]*(?:1\\s*점|한\\s*번|한번|중복))':gone),bad:/(?:사라지지|없어지지)\s*않(?:게|도록)|제거하지\s*않(?:게|도록)/,fix:'주인공이 먹으면 그 대상이 화면에서 사라지게 해 줘.'+(score?' 하나를 먹을 때마다 점수가 정확히 한 번, 1점만 오르게 해 줘.':'')};
 }
 if(/다시|재시작/.test(t)&&/코인/.test(t)&&!/점수/.test(t)&&/그대로|남아|초기화/.test(t))return {meaning:'다시 시작해도 화면의 코인이 이전 상태로 남는 오류다. 화면 속 코인 객체의 배치·위치·생성 상태를 새 게임의 초기 상태로 되돌린다. 점수나 수집 개수 변경 요청이 아니다. 코인 수를 0으로 만들거나 코인을 없애는 뜻으로 바꾸지 않는다.',must:/초기화|초기\s*상태|처음|새로/,bad:/점수|코인\s*(수|개수|갯수)/,fix:'다시 시작하면 화면의 코인이 처음 상태로 새로 놓이게 해 줘.'};
 // "코인이 나타나지 않거나 먹어도 남아요" is two symptoms in one option: the coin does not show up, or it stays after
 // being eaten. The general "남아" rule below read it as "remove what is left" and accepted only "제거/없애", so a
 // correct "나타나게 하고, 먹으면 사라지게" answer failed both tries and this option always ended in an error.
 if(/남아/.test(t)&&/먹|획득|모으|모아|모았|주워|주웠|얻|닿/.test(t)){
  const missing=/안나타|나타나지않|안나와|나오지않|안보|보이지않|안생|생기지않|생성되지않/.test(t),gone='사라|없어지|제거|없애|삭제|지워|지우|숨겨|숨기|남지\\s*않|남아\\s*있지\\s*않|(?:보이지|나타나지|나오지)\\s*않(?:게|도록)';
  return {meaning:(missing?'두 가지 오류가 함께 적혀 있다. 첫째, 대상이 화면에 나타나지 않는 오류다. 대상이 화면에 나타나게 한다. 둘째, ':'')+'주인공이 먹은(닿은) 대상이 화면에 계속 남는 오류다. 주인공이 먹으면 그 대상이 화면에서 사라지게 한다. 대상 자체를 게임에서 없애거나 더는 나오지 않게 하라는 뜻이 아니다.',must:RegExp(missing?'^(?=[\\s\\S]*(?:나타|보이|생성|생기|표시|나오|등장|출현|만들어|그려|배치))(?=[\\s\\S]*(?:'+gone+'))':gone),bad:/먹\S*도\s*(?:\S+\s+){0,2}?(?:남(?:아\s*있)?|사라지지\s*않|없어지지\s*않)(?:게|도록)/,fix:(missing?'대상이 화면에 나타나게 해 줘. ':'')+'주인공이 먹으면 그 대상이 화면에서 사라지게 해 줘.'};
 }
 // Also accepts "사라지게/없어지게/남지 않게": the fix direction is the same as "제거".
 // The two rules below are wide: they read a word, not a situation. They carry no `fix`, so when they misread a
 // sentence and turn down two good rewrites, the fallback request names the symptom and adds nothing wrong to it.
 // "다시 시작해도 점수가 남아 있어요" is about a reset, not about something to remove.
 if(/남아/.test(t)&&!/다시|재시작/.test(t))return {meaning:'불필요한 것이 남아 있다는 오류다. 원문에서 남았다고 한 것을 제거한다.',must:/제거|없애|없어지|사라|삭제|지워|지우|남지\s*않|남아\s*있지\s*않|(?:보이지|나타나지|나오지|생기지|생성되지|만들어지지|그려지지)\s*않(?:게|도록)/,bad:/(?:남(?:아\s*있)?|사라지지\s*않|없어지지\s*않)(?:게|도록)\s*해/};
 // "~할 수 없어요", "재미없어요", "반응이 없어요" end in "없어요" too, but nothing is missing from the screen: read
 // as "show the missing element", "너무 빨라서 할 수 없어요" could only fail its check.
 if(/안보|보이지않|(?:없|업)어요/.test(t)&&!/안없|않아|점수.*없|수(?:가|는|도)?(?:없|업)|재미(?:가|도)?(?:없|업)|반응|변화|차이|끝이|문제|소용|의미|효과|방법|필요|상관/.test(t))return {meaning:'필요한 요소가 없거나 보이지 않는 오류다. 해당 요소가 나타나도록 고친다. 제거 요청이 아니다.',must:/나타|보이|표시|생성|추가|나오|그려|그리|만들|등장|넣/,bad:/(?:없애|제거해|지워)\s*(?:줘|주세요)|(?:보이지|나타나지|나오지)\s*않(?:게|도록)/};
 return null;
}
function errorInterpretations(source){return JSON.parse(source).issues.map(text=>({text,intent:errorIntent(text)}));}
function validErrorConversion(source,answer){
 const entries=errorInterpretations(source);
 if(!/방향키|화살표/.test(entries.map(x=>x.text).join(" "))&&/방향키|화살표\s*키/.test(answer))return false;
 // Validate a single symptom directly. Mixed requests can legitimately include
 // opposite actions for different objects and must not use global word checks.
 if(entries.length!==1||!entries[0].intent)return true;
 const {must,bad}=entries[0].intent;return must.test(answer)&&(!bad||!bad.test(answer));
}
function motionFor(subject){
 return '학생이 대상 설명에 적은 움직임과 없는 부위 조건을 가장 먼저 지켜 줘. 몸통의 위치·크기·방향은 고정하고 실제로 있는 움직이는 부위 하나만 두 칸에서 분명히 다르게 해 줘. 대상 이름만 보고 날개·다리·프로펠러·추진 불꽃·먼지를 추가하지 마. 움직일 부위가 없는 물체는 본체 구조를 유지하며 표면의 하이라이트만 두 단계로 바꿔 줘.';
}
function imageRequest(kind,subject){
 if(kind==='obstacle')return '게임에서 피할 장애물: '+subject+'\n물체 하나만 1:1 비율의 정사각형 이미지 가운데에 그려 줘. 아이템이나 캐릭터는 넣지 마. 또렷한 2D 픽셀 그림, 전체 모습이 잘리지 않게 해 줘. 바탕은 정확히 한 가지 분홍색 #FF00FF이고 물체에는 분홍색을 쓰지 마. 물체의 몸통 안쪽과 틈, 테두리, 빛나는 부분에도 분홍·자홍·보라빛 분홍을 절대 쓰지 말고, 회색·남색·검은색처럼 분홍과 다른 색으로 속까지 채워 줘. 분홍색은 물체 바깥 바탕에만 써 줘. 그림자·바닥·글자·구분선은 넣지 마.';
 if(kind!=='character')return assetPrompt(kind,subject);
 return '게임 주인공: '+subject+'\n전체 캔버스는 16:9 비율의 가로로 긴 이미지로 만들어 줘. 같은 크기의 두 칸이 가로로 나란히 놓인 스프라이트 시트 한 장을 만들어 줘. 왼쪽은 1번 동작, 오른쪽은 2번 동작이야. 동일한 캐릭터를 복제한 것처럼 본체의 구조·색·방향·기울기·크기를 정확히 유지해 줘. 얼굴이 원래 있는 대상만 얼굴 모양과 고개 각도를 유지해 줘. 두 칸 모두 오른쪽을 바라보고 각 칸 중앙의 같은 좌표에 몸통 중심을 놓아 줘. 주인공 본체가 각 칸 너비의 약 65%를 차지하게 충분히 크게 그려 줘. 두 칸은 서로 같은 너비와 같은 높이이고 두 캐릭터가 중앙 경계를 넘지 않게 충분한 여백을 둬.\n'+motionFor(subject)+'\n두 동작을 완전히 같은 정지 그림으로 만들지 마. 움직이지 않는 몸체는 그대로 두고 지정한 부위만 명확하게 바꿔 줘. 분홍색 #FF00FF 단색 바탕, 또렷한 2D 픽셀 그림으로 만들어 줘. 분홍색을 캐릭터에 쓰지 마. 글자·구분선·그림자·바닥·추가 캐릭터는 넣지 마.';
}
function editImage(kind){state.editImageOnOpen=kind;go(pageOf(kind));}
// A step button that only moves on is not lifted above the on-screen keyboard: lifted while a new subject is being
// typed on a page that already has a picture, it would be the one button in reach, and it leaves the page.
function nextAction(root,box,fn,label='다음 단계'){const bar=el('div','actions flow-footer'),button=action(label,fn,true);button.dataset.keyboardLift='no';bar.append(button);box.append(bar);setSlidePrimary(root,button);return bar;}
// One run at a time. The slide can be rebuilt while a run is still going (choosing another "미리 볼 그림" re-renders
// it); the rebuilt slide then waits for the same run instead of reporting "그림 저장이 아직 끝나지 않았어요".
let preparingImages=null;
function prepareImagesOnce(status,onlyKind=null){
 if(preparingImages)return preparingImages;
 const job=prepareImages(status,onlyKind).finally(()=>{if(preparingImages===job)preparingImages=null;});
 return preparingImages=job;
}
async function prepareImages(status,onlyKind=null){
 let failure=null;
 // A picture that cannot be prepared (a sprite sheet with an empty frame, say) must not keep the others from being
 // prepared: the first failure is reported after the rest have had their turn.
 for(const kind of onlyKind?[onlyKind]:imageKinds)try{await prepareImage(status,kind,onlyKind);}catch(error){failure ||= Object.assign(error,{kind});}
 if(failure)throw failure;
}
async function prepareImage(status,kind,onlyKind){
 const raw=assetSrc(kind);if(!raw)throw Error(LABEL[kind]+' 그림을 먼저 만들어 주세요.');
 if(kind!=='background'&&(onlyKind||!assetSrc(kind,true))){setStatus(status,LABEL[kind]+'의 단색 바탕을 지우고 있어요…');const revision=state.assets[kind].revision;const out=await removeBackground(raw,78,kind);if(state.assets[kind].revision!==revision)throw Error('그림이 바뀌었습니다. 다시 시도해 주세요.');state.assets[kind]={...state.assets[kind],...out};if(kind==='sprite'){state.assets[kind].normalized=out.clean;delete state.assets[kind].adjustments;}invalidateAssetURL(kind);save();}
 if(kind==='background'||state.assets[kind].cleanVerified||state.assets[kind].acceptedUnverified){setStatus(status,LABEL[kind]+' 그림을 저장하고 있어요…');await ensureHosted(kind,assetSrc(kind,kind!=='background'));}
}
async function openBackgroundEditor(kind){
 const asset=state.assets[kind],src=assetSrc(kind,true);if(!asset||!src)return;
 const revision=asset.revision,d=dialog(LABEL[kind]+' 그림 부분 지우기');d.classList.add('background-editor');
 const help=el('p','muted','남은 배경을 마우스나 손가락으로 문질러 지우세요. 잘못 지우면 되돌릴 수 있어요.'),canvas=el('canvas','erase-canvas'),wrap=el('div','erase-wrap checkered');canvas.setAttribute('aria-label','배경을 지울 그림');wrap.append(canvas);d.append(help,wrap);
 const status=el('p','inline-status'),bar=el('div','actions'),sizeLabel=el('label','erase-size','지우개 크기 '),size=el('input');size.type='range';size.min='4';size.max='80';size.value='24';size.setAttribute('aria-label','지우개 크기');sizeLabel.append(size);
 let im;try{im=await loadImage(src);}catch(e){status.textContent=e.message;d.append(status);return;}if(!d.isConnected)return;canvas.width=im.width;canvas.height=im.height;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);const undo=[];let drawing=false,last=null;
 const snapshot=()=>{undo.push(ctx.getImageData(0,0,canvas.width,canvas.height));if(undo.length>12)undo.shift();};
 const point=e=>{const r=canvas.getBoundingClientRect();return{x:(e.clientX-r.left)*canvas.width/r.width,y:(e.clientY-r.top)*canvas.height/r.height};};
 const stroke=(a,b)=>{ctx.save();ctx.globalCompositeOperation='destination-out';ctx.lineWidth=Number(size.value);ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x+0.01,b.y+0.01);ctx.stroke();ctx.restore();};
 canvas.onpointerdown=e=>{e.preventDefault();snapshot();drawing=true;last=point(e);canvas.setPointerCapture(e.pointerId);stroke(last,last);};canvas.onpointermove=e=>{if(!drawing)return;e.preventDefault();const p=point(e);stroke(last,p);last=p;};canvas.onpointerup=canvas.onpointercancel=()=>{drawing=false;last=null;};
 const undoButton=action('되돌리기',()=>{if(undo.length)ctx.putImageData(undo.pop(),0,0);});
 const reset=action('편집 전으로',async()=>{const source=await loadImage(src);snapshot();ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(source,0,0,canvas.width,canvas.height);});
 const original=action('원본 복원',async()=>{const source=await loadImage(asset.raw);snapshot();ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(source,0,0,canvas.width,canvas.height);});
 const commit=action('편집한 그림 저장',async()=>{commit.disabled=true;try{if(state.assets[kind]!==asset||asset.revision!==revision)throw Error('그림이 바뀌었습니다. 편집을 다시 시작해 주세요.');const clean=await canvasImageDataURL(canvas,1);const info=await transparencyInfo(clean);if(state.assets[kind]!==asset||asset.revision!==revision)throw Error('그림이 바뀌었습니다. 편집을 다시 시작해 주세요.');asset.clean=clean;asset.width=canvas.width;asset.height=canvas.height;asset.cleanVerified=info.transparentRatio>=.02&&info.pinkRatio<=.08;asset.acceptedUnverified=false;asset.transparency=info;if(kind==='sprite'){asset.normalized=clean;delete asset.adjustments;}invalidateAssetURL(kind);save();if(asset.cleanVerified)await ensureHosted(kind,clean);closeDialog(d);render();}catch(e){setStatus(status,e.message,true);}finally{commit.disabled=false;}},true);
 bar.append(sizeLabel,undoButton,reset,original,action('닫기',()=>closeDialog(d)),commit);d.append(status,bar);
}
function buildEnhancedSlide(root,slide){
 if(!['assets','studio','remove','sprite-preview','apply','share'].includes(slide.type))return false;
 const nextPage=state.page+1,isCurrent=()=>$('slide-content')?.firstElementChild===root;
 if(slide.body)makeLead(root,slide.body);const box=content(root);box.classList.add('flow-content');
 if(slide.type==='assets'){
  const grid=el('div','asset-grid four-assets');for(const[kind,title,desc,icon]of[['background','배경','게임이 펼쳐질 곳','🏞️'],['sprite','주인공','같은 주인공의 두 동작','🐦'],['item','아이템','모으면 +1점','🪙'],['obstacle','장애물','닿으면 게임오버','☁️']]){const card=el('div','asset');card.append(el('div','asset-icon',icon),el('h3','',title),el('p','',desc));grid.append(card);}box.append(grid);nextAction(root,box,()=>go(pageOf('background')),'시작하기');return true;
 }
 if(slide.type==='studio'&&slide.kind==='sprite'){
  const sp=state.assets.sprite,valid=sp&&!sp.stale;const grid=el('div','sprite-layout'),a=el('div'),b=el('div');
  let create;if(valid){const pic=el('div','studio-picture');pic.append(image(sp.raw,'같은 주인공의 두 프레임'));a.append(pic);b.append(el('h3','','두 동작이 다른가요?'),el('p','muted','몸통·얼굴·방향은 같고 움직이는 부분만 달라야 해요.'),el('p','muted','자동 생성은 두 동작이 같거나 모양이 달라질 수 있어요. 배경을 지운 뒤 번갈아 보며 확인합니다.'),action('수정하기',()=>editImage('character')));}else{create=action('주인공 만들기',()=>go(pageOf('character')),true);b.append(el('p','muted','먼저 주인공과 두 동작을 만들어 주세요.'),create);}grid.append(a,b);box.append(grid);if(valid)nextAction(root,box,()=>go(nextPage));else setSlidePrimary(root,create);return true;
 }
 if(slide.type==='studio'){
  const kind=slide.kind,grid=el('div','studio-layout'),left=el('div','studio-left'),right=el('div','studio-right'),select=el('select');select.setAttribute('aria-label',LABEL[kind]+' 선택');
  for(const text of slide.options){const option=el('option','',text);option.value=text;select.append(option);}const direct=el('option','','직접 입력하기');direct.value='__custom__';select.append(direct);
  const prior=state.choices[kind],st=state.studioInputs[kind] ||= {mode:prior&&!slide.options.includes(prior)?'__custom__':prior||slide.options[0],text:prior&&!slide.options.includes(prior)?prior:''};select.value=slide.options.includes(st.mode)?st.mode:'__custom__';
  const custom=el('input');custom.placeholder='원하는 모습을 적어 주세요';custom.setAttribute('aria-label',LABEL[kind]+' 직접 설명');custom.value=st.text;custom.hidden=select.value!=='__custom__';select.onchange=()=>{st.mode=select.value;custom.hidden=st.mode!=='__custom__';save();};custom.oninput=()=>{st.text=custom.value;save();};onEnter(custom,'done',()=>custom.blur());
  const status=el('div','inline-status'),buttons=el('div','actions'),promptButtons=[];let busy=false;
  async function openImagePrompt(revise=false){if(busy||aiBusy(status))return;const tapped=Date.now(),subject=select.value==='__custom__'?custom.value.trim():select.value;if(!subject){setStatus(status,'원하는 모습을 적어 주세요.');custom.focus();return;}busy=true;promptButtons.forEach(b=>b.disabled=true);try{state.choices[kind]=subject;st.mode=select.value;save();let prompt;if(revise&&st.lastPrompt&&st.lastSubject===subject)prompt=st.lastPrompt;else prompt=await convertPrompt('image-'+kind,imageRequest(kind,subject),status);await notUnderTheFinger(tapped);if(!isCurrent())return;const d=promptDialog(LABEL[kind]+' 이미지 '+(revise?'수정하기':'만들기'),prompt,{label:revise?'수정한 요청으로 새 이미지 만들기':'AI로 이미지 만들기',fn:async(text,status,d)=>{const src=await apiImage(text,status);if(kind==='character')await saveCharacterSheet(src);else await saveAsset(kind,src);st.lastPrompt=text;st.lastSubject=subject;save();if(d.isConnected)closeDialog(d);if(isCurrent())render();}});const hint=el('p','muted','요청문을 고친 뒤 실행해 주세요. 새로 생성하므로 세부 모습이 달라질 수 있습니다. 필요한 그림은 먼저 내려받아 보관해 주세요.');d.insertBefore(hint,d.querySelector('textarea'));}catch(e){setStatus(status,e.message,true);}finally{busy=false;promptButtons.forEach(b=>b.disabled=false);}}
  const create=action('프롬프트로 바꾸기',()=>openImagePrompt(),true);promptButtons.push(create);buttons.append(create);if(assetSrc(kind)){const revise=action('수정하기',()=>openImagePrompt(true));promptButtons.push(revise);buttons.append(revise);}left.append(el('label','',LABEL[kind]+'을 골라 주세요'),select,custom,buttons,status);
  const picture=el('div','studio-picture'+(kind==='background'?'':' checkered'));if(assetSrc(kind))picture.append(image(assetSrc(kind),LABEL[kind]+' 이미지'));else picture.append(el('p','muted','여기에 내가 만든 그림이 보여요'));right.append(picture);const downloads=el('div','actions');if(assetSrc(kind))downloads.append(action('이미지 다운로드',async()=>download(LABEL[kind]+'_원본.webp',await(await fetch(assetSrc(kind))).blob()),false,true));right.append(downloads);grid.append(left,right);box.append(grid);if(assetSrc(kind))nextAction(root,box,()=>go(nextPage));else setSlidePrimary(root,create);if(state.editImageOnOpen===kind){delete state.editImageOnOpen;queueMicrotask(()=>{if(isCurrent())openImagePrompt(true);});}return true;
 }
 if(slide.type==='remove'){
  const targets=['sprite','item','obstacle'],select=el('select');select.setAttribute('aria-label','배경 제거 대상');for(const kind of targets){const o=el('option','',LABEL[kind]);o.value=kind;select.append(o);}const kind=targets.includes(state.removeKind)?state.removeKind:'sprite';select.value=kind;select.onchange=()=>{state.removeKind=select.value;save();if(isCurrent())render();};const top=el('div','tool-top');top.append(el('label','','미리 볼 그림'),select);box.append(top);
  const grid=el('div','remove-layout');for(const[src,label]of[[assetSrc(kind),'제거 전'],[assetSrc(kind,true),'제거 후']]){const p=el('div','preview-box checkered');p.append(el('span','preview-tag',label));if(src)p.append(image(src,label));else p.append(el('span','muted','그림 준비 전'));grid.append(p);}box.append(grid);const status=el('div','inline-status'),bar=el('div','actions flow-footer remove-actions');const ready=()=>imageKinds.every(k=>assetSrc(k,k!=='background')&&state.urls[k]);
  // A sprite sheet with an empty frame fails the same way every time: the way out is a new character, so offer it here.
  const failed=e=>{setStatus(status,e.message,true);run.disabled=false;retryAll.disabled=false;retryAll.textContent='전체 준비 다시 시도';if(e.code==='EMPTY_FRAME'&&e.kind==='sprite'){const remake=action('주인공 다시 만들기',()=>editImage('character'),true),shown=root._slidePrimary;bar.append(remake);setSlidePrimary(root,remake);
   // The button that was in the step slot goes back into the row, so "전체 준비 다시 시도"/"부분 지우기" do not vanish.
   if(shown===retryAll||shown===edit){shown.removeAttribute('id');shown.classList.remove('slide-next');delete shown.dataset.stepAction;bar.insertBefore(shown,bar.firstChild);}}};
  const waiting=()=>{run.disabled=true;retryAll.disabled=true;retryAll.textContent='그림 준비 중…';};
  const run=action('이 그림 다시 제거하기',async()=>{waiting();try{await prepareImagesOnce(status,kind);if(isCurrent())render();}catch(e){if(isCurrent())failed(e);}});
  const retryAll=action('전체 준비 다시 시도',async()=>{waiting();try{await prepareImagesOnce(status);if(isCurrent())render();}catch(e){if(isCurrent())failed(e);}});
  const edit=action('부분 지우기',()=>openBackgroundEditor(kind));edit.disabled=!assetSrc(kind,true);
  const accept=action('이 그림 그대로 사용',async()=>{accept.disabled=true;try{const asset=state.assets[kind];asset.acceptedUnverified=true;await ensureHosted(kind,asset.clean);save();if(isCurrent())render();}catch(e){state.assets[kind].acceptedUnverified=false;save();setStatus(status,e.message,true);accept.disabled=false;}});accept.hidden=!assetSrc(kind,true)||!!state.assets[kind]?.cleanVerified||!!state.assets[kind]?.acceptedUnverified;
  const next=action('다음 단계',()=>go(pageOf('webp')),true);next.disabled=!ready();bar.append(run,retryAll,edit,accept,next);box.append(status,bar);next.dataset.stepAction='true';const needsReview=assetSrc(kind,true)&&!state.urls[kind]&&!state.assets[kind]?.cleanVerified&&!state.assets[kind]?.acceptedUnverified,missingKind=imageKinds.find(k=>!assetSrc(k));let primary=ready()?next:needsReview?edit:retryAll;if(missingKind){primary=action(LABEL[missingKind]+' 만들기',()=>go(pageOf(missingKind==='sprite'?'character':missingKind)),true);bar.append(primary);}setSlidePrimary(root,primary);
  const pending=['sprite','item','obstacle'].filter(k=>assetSrc(k,true)&&!state.urls[k]),unverified=pending.filter(k=>!state.assets[k]?.cleanVerified&&!state.assets[k]?.acceptedUnverified);if(preparingImages){waiting();setStatus(status,'그림을 준비하고 있어요…');preparingImages.then(()=>{if(isCurrent())render();},e=>{if(isCurrent())failed(e);});}else if(ready())setStatus(status,'모든 그림 준비 완료');else if(missingKind){retryAll.disabled=true;run.disabled=!assetSrc(kind);setStatus(status,LABEL[missingKind]+' 그림을 먼저 만들어 주세요.',true);}else if(unverified.length)setStatus(status,unverified.map(k=>LABEL[k]).join('·')+'에 배경이 남았을 수 있어요. 그림을 확인하고 지우거나 그대로 사용해 주세요.',true);else if(pending.length||imageKinds.every(k=>assetSrc(k,k!=='background')))setStatus(status,'그림 저장이 아직 끝나지 않았어요. 전체 준비 다시 시도를 눌러 주세요.',true);else if(imageKinds.some(k=>k!=='background'&&!assetSrc(k,true))){queueMicrotask(async()=>{if(!isCurrent())return;waiting();try{await prepareImagesOnce(status);if(isCurrent())render();}catch(e){if(isCurrent())failed(e);}});}return true;
 }
 if(slide.type==='sprite-preview'){
  if(!assetSrc('sprite',true)){box.append(el('p','muted','먼저 단색 바탕을 제거해 주세요.'));nextAction(root,box,()=>go(pageOf('remove')),'배경 제거로');return true;}
  const grid=el('div','sprite-layout'),left=el('div'),right=el('div'),canvas=el('canvas');canvas.width=320;canvas.height=256;canvas.setAttribute('aria-label','두 동작 번갈아보기');const picture=el('div','preview-box checkered');picture.append(canvas);left.append(picture);const info=el('p','muted');left.append(info);
  const asset=state.assets.sprite,base=asset.normalized||asset.clean,settings=(asset.adjustments||[{x:0,y:0,scale:1},{x:0,y:0,scale:1}]).map(s=>({...s}));let dirty=false,preview=null;
  const controls=el('div','frame-controls');settings.forEach((s,i)=>{const row=el('div');row.append(el('strong','',(i+1)+'번 프레임'));for(const[key,label,min,max,step]of[['x','가로 위치',-40,40,1],['y','세로 위치',-40,40,1],['scale','크기',.6,1.4,.02]]){const line=el('label','range-label',label),input=el('input');input.type='range';input.min=min;input.max=max;input.step=step;input.value=s[key];input.setAttribute('aria-label',(i+1)+'번 '+label);input.oninput=()=>{s[key]=Number(input.value);dirty=true;redrawSheet();};line.append(input);row.append(line);}controls.append(row);});const speedLabel=el('label','range-label speed-control'),speedText=el('span'),speed=el('input');speed.type='range';speed.min='0.1';speed.max='0.7';speed.step='0.1';speed.value=String(Math.max(.1,Math.min(.7,Number(state.spriteInterval)||.3)));speed.setAttribute('aria-label','프레임 전환 간격');speedText.textContent='움직임 간격: '+Number(speed.value).toFixed(1)+'초';speedLabel.append(speedText,speed);speed.oninput=()=>{state.spriteInterval=Number(speed.value);speedText.textContent='움직임 간격: '+state.spriteInterval.toFixed(1)+'초';save();if(animation){clearInterval(animation);animation=null;}if(drawFrame){drawFrame();animation=setInterval(drawFrame,state.spriteInterval*1000);}};right.append(controls,speedLabel);grid.append(left,right);box.append(grid);
  let source;function redrawSheet(){if(!source)return;const sheet=el('canvas');sheet.width=512;sheet.height=256;const ctx=sheet.getContext('2d');ctx.imageSmoothingEnabled=false;settings.forEach((s,i)=>{ctx.save();ctx.beginPath();ctx.rect(i*256,0,256,256);ctx.clip();const size=256*s.scale;ctx.drawImage(source,i*source.width/2,0,source.width/2,source.height,i*256+(256-size)/2+s.x,(256-size)/2+s.y,size,size);ctx.restore();});preview=sheet;}
  let drawFrame=null;loadImage(base).then(im=>{if(!canvas.isConnected)return;source=im;redrawSheet();const pixels=preview.getContext('2d').getImageData(0,0,512,256).data;let changes=0,body=0;for(let y=0;y<256;y++)for(let x=0;x<256;x++){const a=(y*512+x)*4,b=a+1024;if(pixels[a+3]>20||pixels[b+3]>20){body++;if(Math.abs(pixels[a]-pixels[b])+Math.abs(pixels[a+1]-pixels[b+1])+Math.abs(pixels[a+2]-pixels[b+2])+Math.abs(pixels[a+3]-pixels[b+3])>90)changes++;}}if(changes/Math.max(1,body)<.025)setStatus(status,'두 프레임이 거의 같아요. 동작 요청을 수정해 다시 만들어 주세요.',true);let frame=0;const ctx=canvas.getContext('2d');drawFrame=()=>{ctx.clearRect(0,0,320,256);ctx.imageSmoothingEnabled=false;ctx.drawImage(preview,frame*256,0,256,256,32,0,256,256);info.textContent=(frame+1)+'번 프레임 · 256×256px · '+Number(speed.value).toFixed(1)+'초씩 번갈아 보기';frame=1-frame;};drawFrame();animation=setInterval(drawFrame,Number(speed.value)*1000);}).catch(e=>{info.textContent=e.message;});
  const status=el('div','inline-status'),bar=el('div','actions flow-footer');bar.append(action('동작 요청 수정하기',()=>editImage('character')));const next=action('확인하고 다음 단계',async()=>{next.disabled=true;try{if(dirty&&preview){const clean=await canvasImageDataURL(preview,1);if(state.assets.sprite!==asset)throw Error('그림이 바뀌었습니다. 편집을 다시 시작해 주세요.');asset.normalized=base;asset.adjustments=settings;asset.clean=clean;asset.width=512;asset.height=256;invalidateAssetURL('sprite');save();}setStatus(status,'주인공 그림을 준비하고 있어요…');await ensureHosted('sprite',asset.clean);if(isCurrent())go(nextPage);}catch(e){setStatus(status,e.message,true);next.disabled=false;}},true);bar.append(next);box.append(status,bar);setSlidePrimary(root,next);return true;
 }
 if(slide.type==='apply'){
  if(!state.gameHTML){const create=gameCreationAction();box.append(el('p','muted','먼저 기본 게임을 만들어 주세요.'),create);setSlidePrimary(root,create);return true;}
  const kind=slide.kind,src=assetSrc(kind,kind!=='background'),grid=el('div','apply-layout'),pic=el('div','studio-picture checkered'),detail=el('div');if(src)pic.append(image(src,'적용할 '+LABEL[kind]));else pic.append(el('p','muted','그림 준비가 필요해요'));detail.append(el('h3','','내 '+LABEL[kind]+' 그림'),el('p','muted',kind==='obstacle'?'게임의 장애물 그림입니다. 충돌 규칙은 그대로 유지합니다.':kind==='item'?'게임에서 모으는 물건입니다. 점수는 현재 규칙을 유지합니다.':kind==='sprite'?'가로 두 칸을 번갈아 보여 줍니다.':'게임 화면에 반복해서 보여 줍니다.'));const status=el('div','inline-status'),details=el('details'),summary=el('summary','','이미지 주소 확인'),url=el('input','url-input');url.readOnly=true;url.setAttribute('aria-label',LABEL[kind]+' 이미지 주소');details.append(summary,url);detail.append(details,action('그림 수정하기',()=>editImage(kind==='sprite'?'character':kind),false,true));grid.append(pic,detail);box.append(grid,status);const bar=el('div','actions flow-footer');let ready=false;
  const run=action('프롬프트로 바꾸기',async()=>{if(!ready||aiBusy(status))return;run.disabled=true;const tapped=Date.now();try{const text=await convertPrompt('apply-'+kind,applyPrompt(kind,state.urls[kind]),status);await notUnderTheFinger(tapped);if(!isCurrent())return;editCurrentGame(text,nextPage,true,value=>{state.promptConversions['apply-'+kind].prompt=value;save();},kind,'apply-'+kind);}catch(e){setStatus(status,e.message,true);}finally{run.disabled=false;}},true);run.disabled=true;bar.append(action('현재 게임 보기',myGame),run);let primary=run;if(imageApplied(kind)){run.textContent='수정하기';primary=action('다음 단계',()=>go(nextPage),true);bar.append(primary);}box.append(bar);setSlidePrimary(root,primary);
  async function prepare(){if(!isCurrent())return;try{if(!src)throw Error('먼저 배경 제거 단계에서 그림을 준비해 주세요.');setStatus(status,'그림을 준비하고 있어요…');const hosted=await ensureHosted(kind,src);if(!isCurrent())return;url.value=hosted;ready=true;run.disabled=false;if(!imageApplied(kind)){run.textContent='프롬프트로 바꾸기';setSlidePrimary(root,run);}setStatus(status,'그림 준비 완료. 프롬프트를 확인한 뒤 적용하세요.');}catch(e){if(!isCurrent())return;setStatus(status,e.message,true);const prepareButton=action('준비 단계로',()=>go(pageOf('remove')),true);detail.append(prepareButton);setSlidePrimary(root,prepareButton);}}queueMicrotask(prepare);return true;
 }
 if(slide.type==='share'){
  const form=el('div','share-form'),author=el('input'),title=el('input');form.style.rowGap='8px';author.maxLength=12;title.maxLength=80;author.setAttribute('aria-label','별명');title.setAttribute('aria-label','작품 제목');author.placeholder='예: 별빛올빼미';title.placeholder='작품 제목';state.sharing ||= {};if(state.sharing.title===undefined&&state.gameHTML){state.sharing.title=((state.choices.character||'나만의 새')+'의 하늘 모험').slice(0,80);save();}root.classList.add('share-slide');author.value=state.sharing.author||'';title.value=state.sharing.title||'';for(const[input,key]of[[author,'author'],[title,'title']])input.oninput=()=>{state.sharing[key]=input.value;save();};onEnter(author,'next',()=>title.focus());onEnter(title,'done',()=>title.blur());form.append(el('label','','별명'),author,el('p','muted','실명 대신 별명을 적어 주세요.'),el('label','','작품 제목'),title,el('p','muted',state.gameHTML?'이 브라우저에서는 수업마다 작품 하나를 게시하고, 이후에는 같은 작품을 업데이트합니다. 별명·제목을 바꿔도 새 글은 생기지 않아요.':'먼저 기본 게임을 만들어 주세요. 입력한 별명과 작품 제목은 그대로 유지됩니다.'));const status=el('div','inline-status'),bar=el('div','actions flow-footer');
  if(!state.gameHTML){const create=gameCreationAction();bar.append(action('게시판 열기',()=>window.open(boardURL(),'_blank','noopener')),create);box.append(form,status,bar);setSlidePrimary(root,create);return true;}
  const publish=action('게시 정보 확인 중…',async()=>{if(!author.value.trim()||!title.value.trim()){setStatus(status,'별명과 작품 제목을 적어 주세요.');return;}if(author.value.trim().length<2||author.value.trim().length>12){setStatus(status,'별명은 2~12자로 적어 주세요.');return;}if(!state.gameHTML){setStatus(status,'먼저 게임을 만들어 주세요.');return;}publish.disabled=true;author.disabled=title.disabled=true;try{setStatus(status,'게시하고 있어요…');const out=await flappyBoardClient.save({author:author.value,title:title.value,html:state.gameHTML});state.sharing.lastId=out.item.id;save();setStatus(status,out.updated?'기존 작품을 업데이트했어요.':'게시했습니다. 다음부터는 이 작품을 업데이트합니다.');if(out.storageFailed)status.append(el('br'),'이 기기에 저장할 자리가 부족해요. 새로고침하면 고치기가 안 될 수 있어요.');}catch(e){setStatus(status,e.message,true);}finally{publish.textContent=flappyBoardClient.current()?'내 작품 업데이트':'게시하기';publish.disabled=false;author.disabled=title.disabled=false;}},true);
  publish.disabled=true;(window.classroomWorkClient?.enabled?window.classroomWorkClient.reconcile():Promise.resolve()).then(()=>flappyBoardClient.refresh()).then(item=>{publish.textContent=item?'내 작품 업데이트':'게시하기';publish.disabled=false;if(window.classroomWorkClient?.notice&&!item){delete state.sharing.lastId;save();setStatus(status,window.classroomWorkClient.notice);}}).catch(error=>{setStatus(status,error.message,true);publish.textContent='게시 다시 시도';publish.disabled=false;});
  bar.append(action('HTML 다운로드',async()=>{if(!state.gameHTML){setStatus(status,'먼저 게임을 만들어 주세요.');return;}try{setStatus(status,'오프라인 파일을 준비하고 있어요…');await downloadOfflineGame(state.gameHTML);setStatus(status,'그림을 담은 HTML을 내려받았어요.');}catch(error){setStatus(status,error.message,true)}}),action('게시판 열기',()=>window.open(boardURL(),'_blank','noopener')),publish);box.append(form,status,bar);setSlidePrimary(root,publish);return true;
 }
 return false;
}
