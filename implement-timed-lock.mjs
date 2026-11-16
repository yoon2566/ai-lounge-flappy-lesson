import fs from 'node:fs';
function edit(file,from,to){const text=fs.readFileSync(file,'utf8');if(!text.includes(from))throw Error('Missing edit '+file);fs.writeFileSync(file,text.replace(from,to));}
let cloud=fs.readFileSync('../86_공룡2_QR크게보기/src/classroom-cloud.mjs','utf8').replace('LOGIN_WINDOW_MS=15*60*1000','LOGIN_WINDOW_MS=60*1000').replace("if(attempt.attempts>10)return json({error:'비밀번호 입력을 여러 번 시도했어요. 15분 뒤 다시 시도해 주세요.'},429,{'Retry-After':'900'});","if(attempt.attempts>30)return json({error:'비밀번호 입력을 여러 번 시도했어요. 1분 뒤 다시 시도해 주세요.'},429,{'Retry-After':'60'});");
cloud=cloud.replace("const input=await body(request);let expression,value;","const input=await body(request);let expression,value;\n    if((Object.hasOwn(input,'screenLockMinutes')||Object.hasOwn(input,'screenLock'))&&!Object.hasOwn(room,'screen_lock_at'))return json({error:'자동 잠금 준비가 끝나지 않았어요. 잠시 뒤 다시 시도해 주세요.'},503);");
fs.writeFileSync('src/classroom/classroom-cloud.mjs',cloud);
fs.copyFileSync('../86_공룡2_QR크게보기/src/classroom-events.mjs','src/classroom/classroom-events.mjs');
fs.writeFileSync('src/classroom/classroom-timed-lock-schema.sql','ALTER TABLE classrooms ADD COLUMN screen_lock_at INTEGER;\n');
edit('src/classroom/classroom-schema.sql','  screen_locked INTEGER NOT NULL DEFAULT 0,','  screen_locked INTEGER NOT NULL DEFAULT 0,\n  screen_lock_at INTEGER,');
edit('prepare-full-fix-release.mjs',"'src/board-api.mjs']","'src/board-api.mjs','src/classroom/classroom-cloud.mjs','src/classroom/classroom-events.mjs']");
edit('src/classroom/classroom-client.js','let classroomScreenLockTimer;','let classroomScreenLockTimer,classroomScheduledLockTimer;');
const high=fs.readFileSync('../86_공룡2_QR크게보기/src/classroom-client.js','utf8');
const timerLine=high.split('\n').find(line=>line.includes("const timerButton=$('classroom-timer-start')"));
edit('src/classroom/classroom-client.js',"  $('classroom-waiting').hidden=!classroom.waiting;",timerLine+"\n  $('classroom-waiting').hidden=!classroom.waiting;");
edit('src/classroom/classroom-client.js','  classroom.screenLocked=data.screenLocked===true;',"  classroom.screenLocked=data.screenLocked===true;classroom.screenLockAt=Number(data.screenLockAt)||null;clearTimeout(classroomScheduledLockTimer);\n  if(classroom.screenLockAt&&!classroom.screenLocked)classroomScheduledLockTimer=setTimeout(()=>{classroom.screenLocked=true;updateClassroomScreenLock();updateClassroomNavigation()},Math.max(0,classroom.screenLockAt-(Number(data.serverNow)||Date.now())));");
const handler=high.slice(high.indexOf("  if($('classroom-timer-start'))"),high.indexOf("  $('classroom-code').onclick"));
edit('src/classroom/classroom-client.js',"  $('classroom-code').onclick",handler+"  $('classroom-code').onclick");
const build=fs.readFileSync('build-lesson.mjs','utf8');const templateFiles=['build-lesson.mjs',...fs.readdirSync('src/classroom').filter(n=>n.endsWith('.html')).map(n=>'src/classroom/'+n),...fs.readdirSync('src').filter(n=>n.endsWith('.html')).map(n=>'src/'+n)];
let added=false;for(const file of templateFiles){const text=fs.readFileSync(file,'utf8');if(text.includes('id="classroom-screen-lock"')){const next=text.replace(/(<button[^>]*id="classroom-screen-lock"[^>]*>[\s\S]*?<\/button>)/,'$1<button id="classroom-timer-start" type="button">자동 잠금 예약</button>');fs.writeFileSync(file,next);added=true;}}
if(!added)throw Error('Timer button host not found');
edit('src/classroom/classroom-client.js','classroom.waiting=!classroom.isTeacher&&!classroom.openPages.length;','classroom.waiting=!classroom.isTeacher&&!canVisitPage(state.page);');
const client=fs.readFileSync('src/classroom/classroom-client.js','utf8'),start=client.indexOf('  if(!classroom.isTeacher&&!classroom.waiting&&(wasWaiting||!canVisitPage(state.page)))'),end=client.indexOf('\n  updateClassroomNavigation();',start);if(start<0||end<0)throw Error('Waiting section');
fs.writeFileSync('src/classroom/classroom-client.js',client.slice(0,start)+'  if(!classroom.isTeacher&&!classroom.waiting&&wasWaiting)render();'+client.slice(end));
const waitUI=`  const waitingPanel=$('classroom-waiting');
  if(classroom.waiting&&!classroom.unavailable){waitingPanel.replaceChildren();const title=document.createElement('strong'),help=document.createElement('span'),choices=document.createElement('div');choices.className='open-page-choices';
    if(classroom.teacherRequested){title.textContent='선생님 로그인이 만료됐어요';help.textContent='작업은 이 기기에 남아 있어요. 위의 다시 로그인 링크를 이용해 주세요.';}
    else{title.textContent=(state.page+1)+'쪽은 잠겨 있어요';help.textContent=classroom.openPages.length?'작업은 남아 있어요. 선생님을 기다리거나 열린 페이지를 골라 주세요.':'선생님이 페이지를 열면 이어서 할 수 있어요.';for(const page of classroom.openPages){const b=document.createElement('button');b.type='button';b.textContent=page+'쪽으로 이동';b.onclick=()=>{classroom.waiting=false;go(page-1);updateClassroomNavigation()};choices.append(b)}}waitingPanel.append(title,help,choices)
  }
`;
edit('src/classroom/classroom-client.js',"  $('classroom-waiting').hidden=!classroom.waiting;",waitUI+"  $('classroom-waiting').hidden=!classroom.waiting;");
fs.appendFileSync('src/classroom/classroom-lesson.css','\n.open-page-choices{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;max-width:min(600px,90vw)}.open-page-choices button{min-height:44px;min-width:48px}.classroom-reauth{color:inherit;text-decoration:underline;display:inline-flex;align-items:center;min-height:44px}.lesson-leave-dialog{max-width:calc(100vw - 32px);border:2px solid #071625;border-radius:16px;padding:24px}.lesson-leave-dialog input{width:80px;min-height:44px}.lesson-leave-dialog button{min-height:44px;margin:8px 4px;padding:8px 20px}\n');
