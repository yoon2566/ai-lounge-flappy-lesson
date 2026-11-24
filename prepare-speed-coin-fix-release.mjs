// Preparation only: no deploy, credentials, network, or writes outside this worktree.
// Speed line in the first-game prompt (how far one press rises, how long a fall takes) and the 10쪽 option
// "코인이 나타나지 않거나 먹어도 남아요" (its conversion used to fail every time):
// rebuilds the lesson assets from src/ and updates output/nickname-20261120 in place (assets only; worker/config untouched).
// The bundle must already hold the first-game fix (prepare-first-game-fix-release.mjs). Run once per bundle.
// Every check runs before the bundle is touched, so a failed run leaves the bundle and its manifest as they were.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const root=import.meta.dirname,out=path.join(root,'output/nickname-20261120'),work=path.join(root,'.build/speed-coin-fix-20261124','work-'+Date.now());
const hash=b=>createHash('sha256').update(b).digest('hex');
const files=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(d,e.name)).map(n=>e.name+'/'+n):[e.name]);
const hashes=d=>Object.fromEntries(files(d).filter(n=>n!=='manifest.json').map(n=>[n,hash(fs.readFileSync(path.join(d,n)))]));
const before=hashes(out),manifest=JSON.parse(fs.readFileSync(path.join(out,'manifest.json')));
for(const [n,h]of Object.entries(manifest.hashes))assert.equal(before[n],h,'Baseline '+n);
assert.notEqual(manifest.firstGameFixUpdatedAt,undefined,'This bundle does not have the first-game fix yet');
assert.equal(manifest.speedCoinFixUpdatedAt,undefined,'This bundle already has the speed and coin-option fix');
fs.mkdirSync(work,{recursive:true});
for(const n of ['src','assets','build-lesson.mjs','vendor'])fs.cpSync(path.join(root,n),path.join(work,n),{recursive:true});
fs.cpSync(path.join(out,'assets'),path.join(work,'dist'),{recursive:true});
execFileSync(process.execPath,[path.join(work,'build-lesson.mjs')],{cwd:work,stdio:'inherit'});
const html=fs.readFileSync(path.join(work,'dist/lesson.html'),'utf8');
const urls=[...html.matchAll(/(?:href|src)="(\/static\/lesson\.[0-9a-f]{12}\.(?:css|js))"/g)].map(m=>m[1].slice(1));
assert.equal(urls.length,2,'css+js urls');
const script=fs.readFileSync(path.join(work,'dist',urls.find(n=>n.endsWith('.js'))),'utf8');
for(const mark of ['PROMPT_CONVERSION_VERSION=11','날아오르는 속도와 중력을 계산해서 정해 줘','두 가지 오류가 함께 적혀 있다','function stripConversionPreface',"{code:'NO_HTML'}"])assert(script.includes(mark),'Fix missing from built script: '+mark);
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
fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify({...manifest,speedCoinFixUpdatedAt:new Date().toISOString(),speedCoinFixChanged:changed,speedCoinFixAdded:added,hashes:after},null,2));
console.log(JSON.stringify({changed,added}));
