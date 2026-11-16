import fs from 'node:fs';
function edit(file,from,to){const text=fs.readFileSync(file,'utf8');if(!text.includes(from))throw Error('Missing edit '+file);fs.writeFileSync(file,text.replace(from,to));}
edit('src/worker.mjs',"import {handleBoard}","import {handleErrorReport} from './error-report-api.mjs';\nimport {handleBoard}");
edit('src/worker.mjs',"  const path=url.pathname;","  const path=url.pathname;\n  if(path==='/api/error-report')return handleErrorReport(request,env);");
const source=fs.readFileSync('src/lesson.js','utf8');
const start=source.indexOf('function appendErrorCopy('),end=source.indexOf('\nfunction setStatus',start);
const helper=`function appendErrorReport(node,stage){
 const code='FL-'+stage.toUpperCase(),button=document.createElement('button'),note=document.createElement('span'),reportId=crypto.randomUUID();button.type='button';button.className='error-copy error-report';button.textContent='정환쌤에게 보내기';note.className='error-report-note';
 button.onclick=async()=>{if(button.disabled)return;button.disabled=true;button.textContent='보내는 중…';const ua=navigator.userAgent,browser=/Edg\\//.test(ua)?'edge':/Chrome\\//.test(ua)?'chrome':/Firefox\\//.test(ua)?'firefox':/Safari\\//.test(ua)?'safari':'other';const payload={version:1,game:'flappy',code,stage,page:state.page+1,browser,viewport:innerWidth<600?'phone':innerWidth<1200?'tablet':'desktop',touch:navigator.maxTouchPoints>0,reportId};
  const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),12000);try{const response=await fetch('/api/error-report',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:abort.signal});const out=await response.json();if(!response.ok||!out.ok)throw Error(out.error||'보내지 못했어요. 잠시 뒤 다시 보내 주세요.');button.textContent='보냈어요';note.textContent=' 오류를 보냈어요. 입력은 그대로 두고 실패한 작업을 다시 시도해 주세요.';}catch(error){button.disabled=false;button.textContent='정환쌤에게 보내기';note.textContent=' '+(error.name==='AbortError'?'전송이 늦어지고 있어요. 다시 보내 주세요.':error.message);}finally{clearTimeout(timeout)}};
 node.append(document.createTextNode(' (오류 번호 '+code+') '),button,note);
}`;
fs.writeFileSync('src/lesson.js',source.slice(0,start)+helper+source.slice(end));
edit('src/lesson.js',"appendErrorCopy($('save-state'),'FL-SAVE')","appendErrorReport($('save-state'),'save')");
edit('src/lesson.js',"if(error)appendErrorCopy(node,'FL-ACTION');","if(error)appendErrorReport(node,node.closest('.share-slide')?'publish':'generate');");
edit('src/quiz-flow.js',"':e.message});}","':e.message});if(e.name!=='AbortError')appendErrorReport(popup.status,'generate');}");
edit('src/quiz-prompt-dialog.js',"hint.classList.toggle('error',value.errors.length>0);","hint.classList.toggle('error',value.errors.length>0);if(value.errors.length)appendErrorReport(hint,'runtime');");
edit('src/classroom/classroom-board-api.mjs',"if(!deleting&&(author===null||!author||author.length>40))fail(400,'작성자 이름을 1~40자로 적어 주세요.');","if(!deleting&&(author===null||!author||author.length>40))fail(400,'작성자 이름을 1~40자로 적어 주세요.');\n  if(!deleting&&invalidBoardText(author))fail(400,'이름 또는 닉네임의 표현을 바꿔 주세요. 입력한 내용은 그대로 남아 있어요.');");
let tests=fs.readFileSync('tests/save-fix.test.mjs','utf8').replaceAll("assert.equal(await d.locator('#save-state').textContent(),FAILURE)","assert.ok((await d.locator('#save-state').textContent()).startsWith(FAILURE))").replaceAll("assert.equal(await f.locator('#save-state').textContent(),FAILURE)","assert.ok((await f.locator('#save-state').textContent()).startsWith(FAILURE))");
tests=tests.replace("['src/classroom/classroom-schema.sql']","['src/classroom/classroom-schema.sql','src/error-report-schema.sql']");
fs.writeFileSync('tests/save-fix.test.mjs',tests);
