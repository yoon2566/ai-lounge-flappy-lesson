// Preparation only: no deploy, credentials, network, or writes outside this worktree.
// First-game prompt fix (fixed opening/closing lines joined in code, announcement lines dropped from conversions,
// one automatic retry when the game step answers without HTML, "손을 떼어도 내려오지 않아요" keeps tap-to-flap):
// rebuilds the lesson assets from src/ and updates output/nickname-20261120 in place (assets only; worker/config untouched).
// Every check runs before the bundle is touched, so a failed run leaves the bundle and its manifest as they were.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const root=import.meta.dirname,out=path.join(root,'output/nickname-20261120'),work=path.join(root,'.build/first-game-fix-20261124','work-'+Date.now());
const hash=b=>createHash('sha256').update(b).digest('hex');
const files=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(d,e.name)).map(n=>e.name+'/'+n):[e.name]);
const hashes=d=>Object.fromEntries(files(d).filter(n=>n!=='manifest.json').map(n=>[n,hash(fs.readFileSync(path.join(d,n)))]));
const before=hashes(out),manifest=JSON.parse(fs.readFileSync(path.join(out,'manifest.json')));
for(const [n,h]of Object.entries(manifest.hashes))assert.equal(before[n],h,'Baseline '+n);
assert.equal(manifest.firstGameFixUpdatedAt,undefined,'This bundle already has the first-game fix');
fs.mkdirSync(work,{recursive:true});
for(const n of ['src','assets','build-lesson.mjs','vendor'])fs.cpSync(path.join(root,n),path.join(work,n),{recursive:true});
fs.cpSync(path.join(out,'assets'),path.join(work,'dist'),{recursive:true});
execFileSync(process.execPath,[path.join(work,'build-lesson.mjs')],{cwd:work,stdio:'inherit'});
const html=fs.readFileSync(path.join(work,'dist/lesson.html'),'utf8');
const urls=[...html.matchAll(/(?:href|src)="(\/static\/lesson\.[0-9a-f]{12}\.(?:css|js))"/g)].map(m=>m[1].slice(1));
assert.equal(urls.length,2,'css+js urls');
const script=fs.readFileSync(path.join(work,'dist',urls.find(n=>n.endsWith('.js'))),'utf8');
for(const mark of ['PROMPT_CONVERSION_VERSION=10','function stripConversionPreface','const activityFrames=',"{code:'NO_HTML'}",'조작하는 사람의 손'])assert(script.includes(mark),'Fix missing from built script: '+mark);
const assets=['lesson.html','course-download.html',...urls];
for(const n of files(path.join(work,'dist')))if(!assets.includes(n)&&Object.hasOwn(before,'assets/'+n))assert.equal(hash(fs.readFileSync(path.join(work,'dist',n))),before['assets/'+n],'Unrelated asset '+n);
const next=Object.fromEntries(assets.map(n=>['assets/'+n,hash(fs.readFileSync(path.join(work,'dist',n)))]));
const changed=Object.keys(next).filter(n=>Object.hasOwn(before,n)&&before[n]!==next[n]),added=Object.keys(next).filter(n=>!Object.hasOwn(before,n));
assert.deepEqual(changed.sort(),['assets/lesson.html','assets/course-download.html'].sort());
assert.equal(added.length,1);assert.match(added[0],/^assets\/static\/lesson\.[0-9a-f]{12}\.js$/);
for(const n of assets){fs.mkdirSync(path.dirname(path.join(out,'assets',n)),{recursive:true});fs.copyFileSync(path.join(work,'dist',n),path.join(out,'assets',n));}
const after=hashes(out);
assert.deepEqual(after,{...before,...next});
for(const n of ['modules/worker.js','modules/worker.js.map'])assert.equal(after[n],before[n]);
fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify({...manifest,firstGameFixUpdatedAt:new Date().toISOString(),firstGameFixChanged:changed,firstGameFixAdded:added,hashes:after},null,2));
console.log(JSON.stringify({changed,added}));
