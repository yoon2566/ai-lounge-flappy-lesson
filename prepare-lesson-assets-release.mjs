// Preparation only: no deploy, credentials, network, or writes outside this worktree.
// Rebuilds the screen files from src/ and updates output/nickname-20261120 in place (assets only; worker and config
// are never touched). Unlike the earlier one-off prepare-*-release scripts this one can be run again after each
// further fix: it compares the fresh build with what the bundle holds and copies only what differs.
// Every check runs before the bundle is touched, and a copy that fails half-way is undone, so a failed run leaves the
// bundle and its manifest as they were.
//   node prepare-lesson-assets-release.mjs            → update the bundle
//   node prepare-lesson-assets-release.mjs --dry-run  → only report what would change
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const dryRun=process.argv.includes('--dry-run');
const root=import.meta.dirname,out=path.join(root,'output/nickname-20261120'),work=path.join(root,'.build/lesson-assets','work-'+Date.now());
// Files a screen-only fix may replace. board.js and class-board.js carry the same game runtime as the lesson page.
const replaceable=['assets/lesson.html','assets/course-download.html','assets/board.js','assets/class-board.js'];
// What the built lesson script must contain, so an old or half-applied source tree is never bundled.
const marks=['PROMPT_CONVERSION_VERSION=12','function stripConversionPreface',"{code:'NO_HTML'}",'날아오르는 속도와 중력을 계산해서 정해 줘','두 가지 오류가 함께 적혀 있다','function gameFrameGuard','function gameKeyRepeatGuard','function stripListMarkers','function keepStepButtonAboveKeyboard','function errorFallbackRequest','function exactErrorRequest','function connectionError','function prepareImagesOnce','function requestClose','unsavedGameOpen','reloadNeeded'];
// The stylesheet is a separate file with its own name: a build that left it behind would otherwise go unnoticed.
const styleMarks=['overscroll-behavior:none','.slide-action.keyboard-lifted','.lesson-dialog.vv-fit'];
const hash=b=>createHash('sha256').update(b).digest('hex');
const files=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(d,e.name)).map(n=>e.name+'/'+n):[e.name]);
const hashes=d=>Object.fromEntries(files(d).filter(n=>n!=='manifest.json'&&!n.startsWith('.wrangler/')).map(n=>[n,hash(fs.readFileSync(path.join(d,n)))]));
const before=hashes(out),manifest=JSON.parse(fs.readFileSync(path.join(out,'manifest.json')));
for(const [n,h]of Object.entries(manifest.hashes))assert.equal(before[n],h,'Bundle differs from its manifest: '+n);
assert.notEqual(manifest.speedCoinFixUpdatedAt,undefined,'This bundle does not have the 2026-11-24 speed and coin-option fix yet');
// The work folder is only scratch space: failing to remove it must not turn a finished run into an error.
const tidy=()=>{try{fs.rmSync(work,{recursive:true,force:true})}catch{}};
let urls,built,changed,added;
try{
 fs.mkdirSync(work,{recursive:true});
 for(const n of ['src','assets','build-lesson.mjs','vendor'])fs.cpSync(path.join(root,n),path.join(work,n),{recursive:true});
 fs.cpSync(path.join(out,'assets'),path.join(work,'dist'),{recursive:true});
 execFileSync(process.execPath,[path.join(work,'build-lesson.mjs')],{cwd:work,stdio:['ignore','ignore','inherit']});
 const html=fs.readFileSync(path.join(work,'dist/lesson.html'),'utf8');
 urls=[...html.matchAll(/(?:href|src)="(\/static\/lesson\.[0-9a-f]{12}\.(?:css|js))"/g)].map(m=>m[1].slice(1));
 assert.equal(urls.length,2,'lesson.html must load one stylesheet and one script');
 const script=fs.readFileSync(path.join(work,'dist',urls.find(n=>n.endsWith('.js'))),'utf8');
 for(const mark of marks)assert(script.includes(mark),'Missing from the built script: '+mark);
 const style=fs.readFileSync(path.join(work,'dist',urls.find(n=>n.endsWith('.css'))),'utf8');
 for(const mark of styleMarks)assert(style.includes(mark),'Missing from the built stylesheet: '+mark);
 for(const n of ['board.js','class-board.js'])for(const mark of ['function gameFrameGuard','function gameKeyRepeatGuard'])assert(fs.readFileSync(path.join(work,'dist',n),'utf8').includes(mark),n+' is missing '+mark);
 built=Object.fromEntries(files(path.join(work,'dist')).map(n=>['assets/'+n,hash(fs.readFileSync(path.join(work,'dist',n)))]));
 changed=Object.keys(built).filter(n=>Object.hasOwn(before,n)&&before[n]!==built[n]).sort();added=Object.keys(built).filter(n=>!Object.hasOwn(before,n)).sort();
 for(const n of changed)assert(replaceable.includes(n),'The build would change a file a screen fix should not touch: '+n);
 for(const n of added)assert(urls.map(u=>'assets/'+u).includes(n),'The build would add an unexpected file: '+n);
 for(const n of Object.keys(before))if(n.startsWith('assets/'))assert(Object.hasOwn(built,n),'The build dropped '+n);
}catch(error){tidy();throw error;}
if(dryRun||!changed.length&&!added.length){console.log(JSON.stringify({dryRun,changed,added,loads:urls}));tidy();process.exit(0);}
// New files go in first and lesson.html last, so the page never names a script that is not there yet. The folder is
// a synced drive and a file can be locked: if a copy fails half-way, everything replaced so far is put back, so the
// bundle and its manifest still agree and the script can simply be run again.
const order=[...added,...changed.filter(n=>n!=='assets/lesson.html'),...changed.filter(n=>n==='assets/lesson.html')],backup=path.join(work,'replaced'),touched=[];
try{
 for(const n of order){
  const target=path.join(out,n);
  if(Object.hasOwn(before,n)){fs.mkdirSync(path.dirname(path.join(backup,n)),{recursive:true});fs.copyFileSync(target,path.join(backup,n));}
  fs.mkdirSync(path.dirname(target),{recursive:true});touched.push(n);fs.copyFileSync(path.join(work,'dist',n.slice('assets/'.length)),target);
 }
 const after=hashes(out);
 assert.deepEqual(after,{...before,...Object.fromEntries(order.map(n=>[n,built[n]]))});
 for(const n of Object.keys(before))if(!n.startsWith('assets/'))assert.equal(after[n],before[n],'Outside assets/: '+n);
 fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify({...manifest,lessonAssetUpdates:[...(manifest.lessonAssetUpdates||[]),{at:new Date().toISOString(),changed,added,loads:urls}],hashes:after},null,2));
}catch(error){
 const stuck=[];
 for(const n of touched.reverse()){try{if(Object.hasOwn(before,n))fs.copyFileSync(path.join(backup,n),path.join(out,n));else fs.rmSync(path.join(out,n),{force:true});}catch{stuck.push(n);}}
 console.error(stuck.length?'Could not put back: '+stuck.join(', ')+' (their earlier copies are in '+backup+')':'The bundle was put back as it was.');
 if(!stuck.length)tidy();
 throw error;
}
tidy();
console.log(JSON.stringify({changed,added,loads:urls}));
