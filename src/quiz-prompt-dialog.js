// Prompt editor and candidate preview. A candidate is saved only after validation and acceptance.
const openLessonPromptDialog=(()=>{
const node=(cls,text)=>el('div',cls,text),quizButton=(text,fn,primary)=>{const b=action(text,fn,primary);if(primary)b.classList.add('quiz-primary');return b;};
function downloadGameHtml(html,name='내가_만든_플래피게임.html'){
 if(!html)return;const url=URL.createObjectURL(new Blob(['\ufeff',safeGameHTML(html)],{type:'text/html;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
const isTouch=()=>{try{return matchMedia('(pointer: coarse)').matches}catch{return false}};
function openPromptDialog({value,applyLabel='게임 만들기',requiresValue=true,instructionText='문장을 확인하거나 고친 뒤, 아래 실행 버튼을 눌러 주세요.',onInput,onApply,onStop,onClose,returnFocus}){
 const element=document.createElement('dialog');element.className='prompt-dialog';element.setAttribute('aria-label','적용할 프롬프트');
 const heading=node('prompt-dialog-heading','적용할 프롬프트'),instruction=node('prompt-dialog-instruction',instructionText),input=document.createElement('textarea'),privacy=node('prompt-dialog-privacy','이름·전화번호 같은 내 정보는 쓰지 마세요.');
 input.className='prompt-dialog-input';input.setAttribute('aria-label','적용할 프롬프트');input.maxLength=16000;input.value=value||'';input.spellcheck=false;
 // Focus leaves the caret at the end and the browser scrolls the textarea down to it; a long prompt should open at its first line.
 const focusInput=()=>{input.focus({preventScroll:true});input.scrollTop=0};
 const canApply=()=>!requiresValue||Boolean(input.value.trim());
 const status=node('prompt-dialog-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const footer=node('prompt-dialog-footer');let busy=false,closed=false,phase='prompt',resultHtml='',removeFrameListener=null,lastResult=null,lastValue='',stopFit=null;
 const syncReview=()=>{review.hidden=!(phase==='prompt'&&!busy&&lastResult&&input.value===lastValue)};
 function close(notify=true){if(closed)return;closed=true;unsavedGameOpen=false;stopFit?.();removeFrameListener?.();element.close();element.remove();if(notify)onClose?.(phase);if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true})}
 // A made game that passed its run check exists only in this dialog until "확인하고 다음 단계". "닫기", the back button
 // or Esc once says so instead of closing (a stray tap used to throw a minute of generation away); again closes.
 let unsavedGame=false,leaving=false,noteLeaving=null;
 function requestClose(){
  if(busy)return;
  if(unsavedGame&&!leaving&&(phase==='result'||!review.hidden)){leaving=true;if(phase==='result')noteLeaving?.('만든 게임은 아직 저장되지 않았어요. 쓰려면 “확인하고 다음 단계”를 눌러 주세요. 그냥 닫으려면 닫기를 한 번 더 눌러 주세요.');else status.textContent='만든 게임은 아직 저장되지 않았어요. “만든 게임 다시 보기”에서 “확인하고 다음 단계”를 눌러야 저장돼요. 그냥 닫으려면 닫기를 한 번 더 눌러 주세요.';return;}
  close();
 }
 function showPrompt(){if(phase==='prompt')return;leaving=false;removeFrameListener?.();removeFrameListener=null;phase='prompt';busy=false;resultHtml='';element.className='prompt-dialog';element.setAttribute('aria-label','적용할 프롬프트');element.replaceChildren(heading,instruction,input,privacy,status,footer);input.disabled=false;dismiss.disabled=false;stop.hidden=true;apply.disabled=!canApply();apply.textContent=applyLabel;status.textContent='';syncReview();if(!isTouch())focusInput()}
 function showGame({html,title='완성된 게임',onEdit,onNext,previewOnly=false}){
  if(closed||phase==='result'&&resultHtml===html)return;lastResult={html,title,onEdit,onNext,previewOnly};lastValue=input.value;unsavedGame=unsavedGameOpen=false;leaving=false;removeFrameListener?.();phase='result';busy=false;resultHtml=html;element.className='prompt-dialog prompt-game-result';element.setAttribute('aria-label',title);element.setAttribute('aria-busy','false');
  const resultHeading=node('error-result-heading',title),frame=document.createElement('iframe');frame.className='error-game-frame';frame.title='완성된 내 게임';frame.addEventListener('load',()=>{if(frame.isConnected)frame.focus({preventScroll:true})});
  const bar=node('error-result-footer'),hint=node('error-result-hint'),buttons=node('error-actions');hint.setAttribute('role','status');hint.setAttribute('aria-live','polite');
  let valid=false;
  const accept=quizButton('확인하고 다음 단계',()=>{if(valid)onNext?.();},true),download=quizButton('HTML 다운로드',async()=>{if(!valid)return;download.disabled=true;try{await downloadOfflineGame(html);hint.textContent='그림을 담은 HTML을 내려받았어요.';}catch(error){hint.textContent=error.message;appendErrorReport(hint,'save')}finally{download.disabled=!valid}});
  noteLeaving=text=>{hint.textContent=text;hint.classList.remove('error')};
  // Unsaved from the moment it is shown, not only once it has passed the run check: a game with pictures passes
  // only after every picture has been drawn, and until then one "닫기" used to close it without the warning.
  function reload(){removeFrameListener?.();removeFrameListener=mountGameFrame(frame,html,value=>{valid=value.valid;unsavedGame=unsavedGameOpen=!previewOnly&&!value.errors.length;leaving=false;accept.disabled=download.disabled=!valid;hint.textContent=gameStatusText(value)+(value.errors.length&&!previewOnly?' 현재 게임은 그대로입니다.':'');hint.classList.toggle('error',value.errors.length>0);if(value.errors.length)appendErrorReport(hint,'runtime');});}
  buttons.append(quizButton('닫기',()=>requestClose()));
  if(!previewOnly)buttons.append(quizButton('프롬프트 고치기',()=>{showPrompt();onEdit?.()}));
  buttons.append(quizButton('다시 불러오기',reload),download);if(!previewOnly)buttons.append(accept);
  bar.append(hint,buttons);element.replaceChildren(resultHeading,frame,bar);reload();
 }
 const dismiss=quizButton('닫기',()=>requestClose()),stop=quizButton('중지',()=>onStop?.()),apply=quizButton(applyLabel,()=>{if(!busy&&canApply())return onApply?.(input.value)},true);
 const review=quizButton('만든 게임 다시 보기',()=>{if(!busy&&lastResult)showGame(lastResult)});review.hidden=true;
 stop.hidden=true;apply.disabled=!canApply();input.oninput=()=>{onInput?.(input.value);apply.disabled=busy||!canApply();syncReview()};
 input.addEventListener('keydown',event=>event.stopPropagation());input.addEventListener('keyup',event=>event.stopPropagation());
 footer.append(dismiss,stop,review,apply);element.append(heading,instruction,input,privacy,status,footer);
 element.addEventListener('cancel',event=>{event.preventDefault();requestClose()});
 // A second back press in a row closes the dialog without asking (the browser allows one refusal). Whatever was
 // running is stopped then; left running, it kept every AI button on the slide dead until it finished.
 element.addEventListener('close',()=>{if(closed)return;if(busy)onStop?.();close()});document.body.append(element);
 // On a touch screen the text is not focused (that would raise the keyboard), but opening can still leave it scrolled
 // to its last line; a long prompt should open at its first line there too.
 const touch=isTouch();if(touch){element.tabIndex=-1;element.setAttribute('autofocus','')}element.showModal();if(!touch)focusInput();else{if(document.activeElement===input)element.focus({preventScroll:true});input.scrollTop=0}
 stopFit=followKeyboard(element);
 return {element,input,status,apply,close,showPrompt,showGame,get phase(){return phase},update({value,busy:nextBusy=false,message=''}){busy=nextBusy;if(value!==undefined&&input.value!==value)input.value=value;input.disabled=busy;dismiss.disabled=busy;stop.hidden=!busy;apply.disabled=busy||!canApply();apply.textContent=busy?(applyLabel==='게임 만들기'?'게임 만드는 중…':'적용 중…'):applyLabel;status.textContent=message;syncReview();element.setAttribute('aria-busy',String(busy))}};
}
return openPromptDialog;
})();
