// Explicit local-only allowlist. Production tests are never executed.
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
const root=path.resolve(import.meta.dirname,'..'),release='nickname-20261120',work=path.join(root,'.build/nickname-regressions-'+Date.now()),out=path.join(root,'evidence/nickname-20261120/regressions');
fs.mkdirSync(work,{recursive:true});fs.mkdirSync(out,{recursive:true});
for(const n of ['src','tests','assets','vendor'])fs.cpSync(path.join(root,n),path.join(work,n),{recursive:true});
fs.cpSync(path.join(root,'output',release),path.join(work,'output',release),{recursive:true});
fs.cpSync(path.join(root,'output',release,'assets'),path.join(work,'dist'),{recursive:true});
for(const n of ['evidence','.build/png8-check/work/evidence','.build/save-fix-check'])fs.mkdirSync(path.join(work,n),{recursive:true});
const suites=['prompt-routing.test.mjs','png8.test.mjs','prompt-intent.test.cjs','prompt-direction.test.cjs','image-runtime.test.cjs','png8-browser.test.mjs','single-post.test.mjs','storage-cleanup.test.mjs','png8-runtime.test.mjs','search-repost-qr.test.mjs','classroom-board-button.test.mjs','classroom-survey-qr.test.mjs','classroom-qr.test.mjs','auth-state.test.mjs','storage-atomicity.test.mjs','storage-concurrency.test.mjs'];
for(const n of [...suites,'classroom-flow.test.cjs']){const f=path.join(work,'tests',n);let s=fs.readFileSync(f,'utf8');s=s.replaceAll('chromium.launch()','chromium.launch({channel:"chrome"})');fs.writeFileSync(f,s)}
const results=[];
async function run(name){
 const env={...process.env,PLAYWRIGHT_MODULE_PATH:'C:/Users/User/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright-core',PLAYWRIGHT_CHROMIUM_EXECUTABLE:'C:/Program Files/Google/Chrome/Application/chrome.exe',PNG8_DIST:path.join(work,'dist'),PNG8_RELEASE:'output/'+release,STORAGE_RELEASE:'output/'+release,QR_RELEASE:'output/'+release,SAVE_FIX_RELEASE:'output/'+release,QR_EVIDENCE:'evidence/'+name};
 const started=Date.now();return new Promise(resolve=>{let log='';const child=spawn(process.execPath,['tests/'+name],{cwd:work,env,stdio:['ignore','pipe','pipe']});child.stdout.on('data',b=>log+=b);child.stderr.on('data',b=>log+=b);child.on('error',e=>log+=e);child.on('exit',code=>{fs.writeFileSync(path.join(out,name+'.log'),log);const item={name,exitCode:code,seconds:Math.round((Date.now()-started)/1000)};results.push(item);console.log(JSON.stringify(item));resolve(item)})})
}
for(let i=0;i<suites.length;i+=2)await Promise.all(suites.slice(i,i+2).map(run));
fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({results,releaseManifest:JSON.parse(fs.readFileSync(path.join(root,'output',release,'manifest.json'),'utf8')),productionWrites:0,skipped:['classroom-production.test.cjs','all production/remote tests'],classroomFlow:'executed by png8-runtime.test.mjs'},null,2));
if(results.some(r=>r.exitCode!==0))process.exitCode=1;
