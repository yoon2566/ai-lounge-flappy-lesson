// Preparation only: no deploy, credentials, network, or writes outside this worktree.
// Touch keyboard fit (no autofocus on touch, prompt dialog fits visualViewport, in-game nickname no autofocus on touch): rebuilds the lesson assets from src/ and updates output/nickname-20261120 in place (assets only; worker/config untouched). Also copies assets/source-classic.html.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const root=import.meta.dirname,out=path.join(root,'output/nickname-20261120'),work=path.join(root,'.build/keyboard-fit-20261121','work-'+Date.now());
const hash=b=>createHash('sha256').update(b).digest('hex');
const files=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(d,e.name)).map(n=>e.name+'/'+n):[e.name]);
const hashes=d=>Object.fromEntries(files(d).filter(n=>n!=='manifest.json').map(n=>[n,hash(fs.readFileSync(path.join(d,n)))]));
const before=hashes(out),manifest=JSON.parse(fs.readFileSync(path.join(out,'manifest.json')));
for(const [n,h]of Object.entries(manifest.hashes))assert.equal(before[n],h,'Baseline '+n);
fs.mkdirSync(work,{recursive:true});
for(const n of ['src','assets','build-lesson.mjs','vendor'])fs.cpSync(path.join(root,n),path.join(work,n),{recursive:true});
fs.cpSync(path.join(out,'assets'),path.join(work,'dist'),{recursive:true});
execFileSync(process.execPath,[path.join(work,'build-lesson.mjs')],{cwd:work,stdio:'inherit'});
const read=(d,n)=>fs.readFileSync(path.join(d,n),'utf8');
const html=read(work,'dist/lesson.html');
const urls=[...html.matchAll(/(?:href|src)="(\/static\/lesson\.[0-9a-f]{12}\.(?:css|js))"/g)].map(m=>m[1].slice(1));
assert.equal(urls.length,2,'css+js urls');
const assets=['lesson.html','course-download.html',...urls];
fs.copyFileSync(path.join(root,'assets/source-classic.html'),path.join(work,'dist/source-classic.html'));assets.push('source-classic.html');
for(const n of files(path.join(work,'dist')))if(!assets.includes(n)&&Object.hasOwn(before,'assets/'+n))assert.equal(hash(fs.readFileSync(path.join(work,'dist',n))),before['assets/'+n],'Unrelated asset '+n);
for(const n of assets){fs.mkdirSync(path.dirname(path.join(out,'assets',n)),{recursive:true});fs.copyFileSync(path.join(work,'dist',n),path.join(out,'assets',n));}
const after=hashes(out),changed=Object.keys(before).filter(n=>before[n]!==after[n]),added=Object.keys(after).filter(n=>!Object.hasOwn(before,n));
assert.deepEqual(changed.sort(),['assets/lesson.html','assets/course-download.html','assets/source-classic.html'].sort());
assert.equal(added.length,2);
for(const n of ['modules/worker.js','modules/worker.js.map'])assert.equal(after[n],before[n]);
fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify({...manifest,keyboardFitUpdatedAt:new Date().toISOString(),keyboardFitChanged:changed,keyboardFitAdded:added,hashes:after},null,2));
console.log(JSON.stringify({changed,added}));
