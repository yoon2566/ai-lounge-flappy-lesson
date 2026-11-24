function goToGameCreation(){
 const st=state.activities.observe ||= {index:0,answers:{},sentences:{},review:false};
 st.answers ||= {};st.sentences ||= {};
 const unfinished=data.questions.findIndex((question,i)=>st.answers[i]!==question.answer);
 st.review=unfinished===-1;st.index=unfinished===-1?data.questions.length-1:unfinished;
 save();go(pageOf('observe'));
}
function gameCreationAction(onClick=goToGameCreation){const button=action('기본 게임 만들러 가기',onClick,true);button.classList.add('game-create-action');return button;}
// conversionKey: the saved "프롬프트로 바꾸기" result this prompt came from, if any.
// onAccept: runs when the student keeps the new game ("확인하고 다음 단계").
function editCurrentGame(prompt,nextPage,existing=true,onInput,imageKind=null,conversionKey=null,onAccept){
 const missingGame=existing&&!state.gameHTML;
 // Making the first game again replaces the current one, including what was repaired or drawn into it since.
 const replaces=!existing&&Boolean(state.gameHTML);
 let popup;popup=openLessonPromptDialog({value:prompt,applyLabel:missingGame?'기본 게임 만들러 가기':existing?'수정·재실행':'게임 만들기',requiresValue:!missingGame,instructionText:missingGame?'기본 게임을 만든 뒤 이 프롬프트를 적용할 수 있어요.':replaces?'새 게임을 만들어 “확인하고 다음 단계”를 누르면 지금 게임이 새 게임으로 바뀌어요. 앞에서 고친 내용과 넣은 그림은 새 게임에 없어요.':undefined,onInput,onStop:()=>controller?.abort(),onApply:async text=>{
 if(existing&&!state.gameHTML){onInput?.(text);popup.close();goToGameCreation();return;}if(controller){popup.update({message:'앞에서 시작한 AI 작업이 아직 끝나지 않았어요. 잠시 뒤 다시 눌러 주세요.'});return;}popup.update({busy:true,message:'게임을 만들고 있어요…'});
 try{const html=await apiGame(text,popup.status,existing?state.gameHTML:'',imageKind);popup.showGame({html,onNext:()=>{setCurrentGame(html);onAccept?.();popup.close();go(nextPage);
  // The next page may still be closed by the teacher: this page stays, and has to show what onAccept changed.
  if(state.page!==nextPage)render();}});}catch(e){popup.update({message:e.name==='AbortError'?'중지했습니다. 현재 게임은 그대로입니다. 다시 시도할 수 있어요.':e.message});if(e.name!=='AbortError')appendErrorReport(popup.status,'generate');if(e.code==='NO_HTML')expireConversion(conversionKey);}
 }});if(missingGame){popup.apply.classList.add('game-create-action');popup.update({message:'먼저 기본 게임을 만들어 주세요.'});}return popup;
}
// Fixed opening and closing lines of the game prompt. They are joined to the converted rules in code
// (see convertPrompt) because the Haiku rewrite used to drop or distort them.
// The speed line gives the game step a target: without one, some generated games fell too fast to play.
// It asks for a calculation because a guessed flap speed was once ten times too high (the game ended on the first press).
// The guide-text line is there because start screens kept writing their instructions across the character.
const SPEED_LINE='주인공은 한 번 누르면 화면 높이의 10분의 1쯤 올라가고 누르지 않으면 1초쯤 걸려 바닥까지 내려오도록, 날아오르는 속도와 중력을 계산해서 정해 줘.';
const activityFrames={
 classic:{head:'아래 규칙으로 세로 화면의 원버튼 아케이드 게임을 만들어 줘.',tail:'처음에는 시작 화면을 보여 주고, 스페이스바를 누르거나 화면을 누르면 게임이 시작되게 해 줘. 시작 화면의 안내 글은 주인공과 겹치지 않는 자리에 써 줘. '+SPEED_LINE+' 주인공과 장애물은 먼저 간단한 도형으로 그려 줘. 나중에 코드 안의 이미지 URL로 그림을 바꿀 수 있게 해 줘. 게임 안에 이미지 주소 입력칸이나 이미지 적용·기본 도형 전환 버튼은 만들지 마. HTML, CSS, JavaScript를 하나의 HTML 파일에 넣고 작은 화면에서도 실행되게 해 줘. 완성한 전체 HTML을 html 코드블록 하나로 출력해 줘.'},
 coin:{head:'현재 게임 HTML을 아래 규칙에 따라 코인 게임으로 수정해 줘.',tail:'따로 바꾸지 않은 상승·중력·공중 재입력은 그대로 유지하고, 요청하지 않은 시간 제한과 목표 개수는 추가하지 마. 수정한 전체 HTML을 html 코드블록 하나로 출력해 줘.'}
};
// What the Haiku rewrite receives: guidance for the rewrite plus the student's sentences, without the fixed lines above.
function activityRequest(kind,questions,rows){
 return (kind==='coin'?'학생이 현재 게임을 코인 게임으로 고치려고 정한 최종 규칙이야. 학생이 따로 바꾸지 않은 상승·중력·공중 재입력이나 학생이 요청하지 않은 시간 제한·목표 개수를 규칙으로 덧붙이지 마.':'학생이 게임을 해 보고 관찰하고 직접 고친 최종 규칙이야. 질문이나 수업 예시의 기본 캐릭터·이동 방향·점수를 추측해 보충하지 마.')+'\n질문은 대상과 상황을 파악하는 맥락일 뿐 정답이나 강제 규칙이 아니야. 학생의 최종 문장이 질문의 숫자·기본 규칙과 다르면 학생의 문장을 우선해 줘. 문장이 단순히 게임이 끝난다고만 하면 해당 질문의 충돌 대상을 명확히 포함해 줘.\n'+rows.map((r,i)=>(i+1)+'. '+(/^(게임이?\s*)?끝(납니다|나요|나요요)[.!]?$/u.test(r.text.trim())?'질문 맥락: '+questions[i].q+'\n':'')+'학생의 최종 문장: '+r.text).join('\n');
}
function buildActivity(box,slide){
 const root=box.parentElement;
 const questions=slide.kind==='coin'?data.coinQuestions:data.questions,st=state.activities[slide.id] ||= {index:0,answers:{},sentences:{},review:false};
 root.classList.add(st.review?'review':'question');
 if(!st.review){const i=Math.min(st.index,questions.length-1),q=questions[i],correct=st.answers[i]===q.answer;
 box.append(el('div','quiz-progress','문제 '+(i+1)+' / '+questions.length),el('h2','quiz-question',q.q));const choices=el('div','quiz-options');
 q.options.forEach((text,n)=>{const b=action(text,()=>{st.answers[i]=n;if(n===q.answer&&st.sentences[i]===undefined)st.sentences[i]=q.sentence;save();render();});if(st.answers[i]===n)b.classList.add(correct?'selected':'wrong');choices.append(b);});
 box.append(choices,el('div','quiz-feedback',correct?'모은 문장: '+st.sentences[i]:st.answers[i]===undefined?'게임에서 본 내용을 골라 보세요.':'힌트: '+q.hint));const bar=el('div','actions quiz-back');if(i)bar.append(action('이전 질문',()=>{st.index--;save();render();}));const next=action(i===questions.length-1?'모은 문장 확인·수정':'다음 질문',()=>{if(i===questions.length-1)st.review=true;else st.index++;save();render();},true);next.disabled=!correct;bar.append(next);root.append(bar);setSlidePrimary(root,next);return;}
 const list=el('div','sentence-list'),status=el('div','inline-status');questions.forEach((q,i)=>{const row=el('label','sentence-row'),input=el('textarea');input.value=st.sentences[i]??q.sentence;input.setAttribute('aria-label',(i+1)+'번 모은 문장');input.oninput=()=>{st.sentences[i]=input.value;save();};row.append(el('b','',String(i+1).padStart(2,'0')),input);list.append(row);});
 const bar=el('div','actions'),convert=action('프롬프트로 바꾸기',async()=>{
 if(aiBusy(status))return;const tapped=Date.now(),nextPage=state.page+1,rows=questions.map((q,i)=>({id:i,text:st.sentences[i]??q.sentence}));if(rows.some(r=>!r.text.trim())){setStatus(status,'비어 있는 문장을 채워 주세요.');return;}convert.disabled=true;list.querySelectorAll('textarea').forEach(x=>x.disabled=true);
 try{const source=JSON.stringify(rows),kind=slide.kind==='coin'?'coin':'classic';const prompt=await convertPrompt('activity-'+slide.id,activityRequest(kind,questions,rows),status,activityFrames[kind],rows.map(r=>r.text.trim()).join('\n'));st.prompt=prompt;st.source=source;save();await notUnderTheFinger(tapped);if(box.closest('.slide')!==root||$('slide-content').firstElementChild!==root)return;editCurrentGame(prompt,nextPage,slide.kind==='coin',value=>{state.promptConversions['activity-'+slide.id].prompt=value;save();},null,'activity-'+slide.id);
 }catch(e){setStatus(status,e.message,true);}finally{convert.disabled=false;list.querySelectorAll('textarea').forEach(x=>x.disabled=false);}},true);
 bar.append(action('질문 다시 보기',()=>{st.review=false;st.index=0;save();render();}),convert);box.append(list,status,bar);setSlidePrimary(root,convert);
}
const errorQuestions={classic:['시작 버튼이 작동하지 않아요','누르면 상승하지 않아요','손을 떼어도 내려오지 않아요','공중에서 다시 누르면 반응하지 않아요','돌기둥이 생성되거나 이동하지 않아요','돌기둥 틈이 너무 좁거나 높이가 같아요','돌기둥에 닿아도 끝나지 않아요','바닥에 닿아도 끝나지 않아요','통과당 정확히 1점이 아니에요','재시작해도 초기화되지 않아요','게임 화면이 잘려요','너무 빨리 떨어지거나 너무 높이 올라가요'],coin:['시작·상승·중력 조작이 이상해요','돌기둥이 남아 있어요','코인이 나타나지 않거나 먹어도 남아요','코인 하나가 정확히 1점이 아니에요','작은 검은 구름에 닿아도 끝나지 않아요','바닥에 닿아도 끝나지 않아요','재시작하면 점수·코인·구름이 초기화되지 않아요'],image:['이미지 URL의 그림이 안 보여요','주인공이 두 마리 동시에 보여요','방향이 뒤집히거나 몸 위치가 튀어요','투명해야 할 곳에 흰 상자가 보여요','그림 크기가 맞지 않아요','아이템이 사라지지 않거나 정확히 1점이 아니에요','장애물이 안 보이거나 충돌하지 않아요']};
// The order the 7쪽 options are shown in (indices into errorQuestions.classic). Selections are saved by index, so the
// speed option was added at the end of the list; it is only shown earlier, next to the other control problems.
const errorOrder={classic:[0,1,2,3,11,4,5,6,7,8,9,10]};
function errorRepairPrompt(issues){
 return JSON.stringify({issues});
}
function buildErrors(box,slide){
 const root=box.parentElement;
 const st=state.errorChecks[slide.id] ||= {selected:{},details:{},free:''},list=el('div','error-list'),count=el('div','error-count'),status=el('div','inline-status'),createGame=gameCreationAction();let noProblems,submit;
 const selected=()=>errorQuestions[slide.kind].flatMap((q,i)=>{const direct=st.details[i]?.trim();return direct?[direct]:st.selected[i]?[q]:[];}).concat(st.free.trim()?[st.free.trim()]:[]);
 // store=false when the slide is only being drawn: nothing has changed then, and a save at that moment was the first
 // thing to write over stored work that could not be read at start-up.
 const update=(store=true)=>{const n=selected().length;count.textContent='선택한 오류 '+n+'개';if(noProblems)noProblems.disabled=n>0;if(submit)submit.disabled=n===0;if(noProblems&&submit)setSlidePrimary(root,!state.gameHTML?createGame:n>0?submit:noProblems);if(store)save();};
 (errorOrder[slide.kind]||errorQuestions[slide.kind].map((q,i)=>i)).forEach(i=>{const q=errorQuestions[slide.kind][i],row=el('div','error-row'),b=action(q,()=>{st.selected[i]=!st.selected[i];b.classList.toggle('selected',st.selected[i]);b.setAttribute('aria-pressed',String(!!st.selected[i]));update();}),input=el('textarea');b.classList.toggle('selected',!!st.selected[i]);b.setAttribute('aria-pressed',String(!!st.selected[i]));input.rows=2;input.maxLength=500;input.placeholder='직접 적으면 왼쪽 선택 대신 적용해요';input.setAttribute('aria-label',q+' 직접 입력');input.value=st.details[i]||'';input.oninput=()=>{st.details[i]=input.value;update();};row.append(b,input);list.append(row);});
 const free=el('textarea');free.maxLength=1000;free.placeholder='자유롭게 적어 주세요';free.setAttribute('aria-label','자유 입력');free.value=st.free;free.oninput=()=>{st.free=free.value;update();};list.append(free);
 const bar=el('div','actions');noProblems=action('문제가 없어요',()=>go(state.page+1));
 // Not lifted above the on-screen keyboard: a stray tap on it while starting to type would leave the page.
 noProblems.dataset.keyboardLift='no';
 // Once the repaired game is kept, the picked problems are done with. Left selected, they kept "문제가 없어요"
 // disabled and reopened the old prompt when the student came back to this page.
 const cleared=()=>{st.selected={};st.details={};st.free='';save();};
 submit=action('프롬프트로 바꾸기',async()=>{const issues=selected();if(!issues.length||aiBusy(status))return;const tapped=Date.now(),nextPage=state.page+1;submit.disabled=true;list.querySelectorAll('button,textarea').forEach(x=>x.disabled=true);try{const source=errorRepairPrompt(issues);const prompt=await convertPrompt('errors-'+slide.id,source,status);await notUnderTheFinger(tapped);if(box.closest('.slide')!==root||$('slide-content').firstElementChild!==root)return;editCurrentGame(prompt,nextPage,true,value=>{state.promptConversions['errors-'+slide.id].prompt=value;save();},null,'errors-'+slide.id,cleared);}catch(e){setStatus(status,e.message,true);}finally{list.querySelectorAll('button,textarea').forEach(x=>x.disabled=false);update();}},true);for(const button of [noProblems,submit,createGame])button.dataset.stepAction='true';bar.append(noProblems,submit,createGame);update(false);box.append(count,list,status,bar);
}
