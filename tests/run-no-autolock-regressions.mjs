// Run existing suites against only the prepared release, in disposable copies.
// Never run classroom-production.test.cjs: it writes to the production DB.
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
const root=path.resolve(import.meta.dirname,'..'),baseline=Boolean(process.env.REGRESSION_BASELINE),release=process.env.REGRESSION_RELEASE||(baseline?'storage-cleanup-20261113':'save-fix-20261113'),work=path.join(root,'.build/no-autolock-check/'+(baseline?'baseline-work':'regression-work'));
fs.mkdirSync(work,{recursive:true});
for(const name of ['src','tests','assets','vendor'])fs.cpSync(path.join(root,name),path.join(work,name),{recursive:true,filter:p=>path.basename(p)!=='.git'});
fs.cpSync(path.join(root,'output',release,'assets'),path.join(work,'dist'),{recursive:true});
for(const name of [release,'png8-release-20261109','buttons-release-20261109','qr-release-20261110'])fs.cpSync(path.join(root,'output',name),path.join(work,'output',name),{recursive:true});
fs.mkdirSync(path.join(work,'evidence'),{recursive:true});fs.mkdirSync(path.join(work,'.build/png8-check/work/evidence'),{recursive:true});
for(const name of fs.readdirSync(path.join(work,'tests')).filter(n=>/\.test\.(mjs|cjs)$/.test(n))){
 const file=path.join(work,'tests',name);
 let source=fs.readFileSync(file,'utf8').replace("path.join(root,'output/visibility-release-20261110')",`path.join(root,'output/${release}')`);
 source=source.replace("path.join(root,'../86_공룡2_QR크게보기/src')",`path.join(${JSON.stringify(root)},'../86_공룡2_QR크게보기/src')`);
 source=source.replaceAll('chromium.launch({','chromium.launch({channel:"chrome",').replaceAll('chromium.launch()','chromium.launch({channel:"chrome"})');
 fs.writeFileSync(file,source);
}
const suites=['prompt-routing.test.mjs','png8.test.mjs','prompt-intent.test.cjs','prompt-direction.test.cjs','image-runtime.test.cjs','png8-browser.test.mjs','single-post.test.mjs','storage-cleanup.test.mjs','png8-runtime.test.mjs','search-repost-qr.test.mjs','classroom-board-button.test.mjs','classroom-survey-qr.test.mjs','classroom-qr.test.mjs','classroom-visibility.test.mjs','buttons-layout.test.mjs','center-layout.test.mjs'];
const selected=process.env.REGRESSION_SUITES?process.env.REGRESSION_SUITES.split(','):suites;
const results=[],logs=path.join(root,'.build/save-fix-check/'+(baseline?'baseline-regressions':'regressions'));fs.mkdirSync(logs,{recursive:true});
async function run(name){
 const env={...process.env,PLAYWRIGHT_MODULE_PATH:process.env.PLAYWRIGHT_MODULE_PATH||'C:/Users/User/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core',PLAYWRIGHT_CHROMIUM_EXECUTABLE:'C:/Program Files/Google/Chrome/Application/chrome.exe',
 PNG8_DIST:path.join(work,'dist'),PNG8_RELEASE:'output/'+release,STORAGE_RELEASE:'output/'+release,QR_RELEASE:'output/'+release,BUTTONS_RELEASE:release,CENTER_RELEASE:release,QR_EVIDENCE:'evidence/'+name};
 const started=Date.now();
 return new Promise(resolve=>{
  let output='';const child=spawn(process.execPath,['tests/'+name],{cwd:work,env,stdio:['ignore','pipe','pipe']});
  child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);
  child.on('error',error=>output+=String(error));
  child.on('exit',code=>{fs.writeFileSync(path.join(logs,name+'.log'),output);const item={name,exitCode:code,seconds:Math.round((Date.now()-started)/1000)};results.push(item);console.log(JSON.stringify(item));resolve(item)});
 });
}
for(let i=0;i<selected.length;i+=2)await Promise.all(selected.slice(i,i+2).map(run));
const resultFile=path.join(logs,'results.json');
const previous=process.env.REGRESSION_SUITES&&fs.existsSync(resultFile)?JSON.parse(fs.readFileSync(resultFile,'utf8')).results:[];
fs.writeFileSync(resultFile,JSON.stringify({results:[...previous.filter(r=>!selected.includes(r.name)),...results],skipped:['classroom-production.test.cjs (production writes forbidden)'],classroomFlow:'executed by png8-runtime.test.mjs',work,productionWrites:0},null,2));
if(results.some(r=>r.exitCode!==0))process.exitCode=1;
