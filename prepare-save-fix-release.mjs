// Adapted from prepare-storage-cleanup-release.mjs. Local packaging only. 서버 코드는 바꾸지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const baseline=path.join(root,'output/storage-cleanup-20261113'),output=path.join(root,'output/save-fix-20261113'),work=path.join(root,'.build/save-fix-check/build-work');
const hash=b=>createHash('sha256').update(b).digest('hex');
const files=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(d,e.name)).map(n=>e.name+'/'+n):[e.name]);
const hashes=d=>Object.fromEntries(files(d).map(n=>[n,hash(fs.readFileSync(path.join(d,n)))]));
const outputRoot=path.join(root,'output');
const protectedHashes=()=>Object.fromEntries(files(outputRoot).filter(n=>!n.startsWith('save-fix-20261113/')).map(n=>[n,hash(fs.readFileSync(path.join(outputRoot,n)))]));
const preserved=protectedHashes(),before=hashes(baseline),manifest=JSON.parse(fs.readFileSync(path.join(baseline,'manifest.json'),'utf8'));
for(const [name,expected]of Object.entries(manifest.hashes))assert.equal(before[name],expected,'Baseline changed: '+name);
// 운영 Worker의 모든 서버 소스가 지금 src와 같아야 한다(서버는 그대로 복사).
const oldMap=JSON.parse(fs.readFileSync(path.join(baseline,'modules/worker.js.map'),'utf8'));
for(let i=0;i<oldMap.sources.length;i++){
 const name=oldMap.sources[i].replaceAll('\\','/').replace(/^.*?(?=src\/)/,'');
 assert.equal(fs.readFileSync(path.join(root,name),'utf8'),oldMap.sourcesContent[i],'Unrelated server source: '+name);
}
assert(work.startsWith(path.resolve(root,'.build')+path.sep),'Build cleanup must stay under this workspace');
assert.equal(path.basename(work),'build-work');
fs.rmSync(work,{recursive:true,force:true});fs.mkdirSync(work,{recursive:true});
for(const name of ['src','assets','build-lesson.mjs','vendor'])fs.cpSync(path.join(root,name),path.join(work,name),{recursive:true,filter:p=>path.basename(p)!=='.git'});
fs.cpSync(path.join(baseline,'assets'),path.join(work,'dist'),{recursive:true});
// build-lesson writes output/dist relative to its own copy, never to the project root.
execFileSync(process.execPath,[path.join(work,'build-lesson.mjs')],{cwd:work,stdio:'inherit'});
const hosted=fs.readFileSync(path.join(work,'dist/lesson.html'),'utf8');
const css=hosted.match(/<link rel="stylesheet" href="\/([^"]+)"/)[1],js=hosted.match(/<script src="\/([^"]+)"/)[1];
assert(Object.hasOwn(before,'assets/'+css),'CSS must be unchanged: '+css);
const changed=['assets/lesson.html','assets/course-download.html'];
const added=[js].map(n=>'assets/'+n).filter(n=>!Object.hasOwn(before,n));
assert.equal(added.length,1,'Lesson script must change');
for(const name of files(path.join(work,'dist'))){
 if(changed.includes('assets/'+name)||name===js)continue;
 assert.equal(hash(fs.readFileSync(path.join(work,'dist',name))),before['assets/'+name],'Unexpected generated change: '+name);
}
// Rebuild only this preparation's own verified output; preserve every older release.
if(fs.existsSync(output)){
 const previous=JSON.parse(fs.readFileSync(path.join(output,'manifest.json'),'utf8'));
 assert.equal(previous.output,output,'Unrecognized release directory');
 for(const [name,expected]of Object.entries(previous.hashes))assert.equal(hash(fs.readFileSync(path.join(output,name))),expected,'Edited prepared file: '+name);
 for(const name of Object.keys(previous.hashes))if(/^assets\/static\/lesson\.[a-f0-9]{12}\.js$/.test(name)&&!Object.hasOwn(before,name)&&!added.includes(name)){
  const target=path.resolve(output,name);assert(target.startsWith(path.resolve(output)+path.sep));fs.unlinkSync(target);
 }
}
fs.cpSync(baseline,output,{recursive:true});
for(const name of [...changed,...added]){
 const target=path.join(output,name);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(work,'dist',name.slice(7)),target);
}
assert.deepEqual(protectedHashes(),preserved,'Existing output files changed');
const after=hashes(output);
for(const [name,expected]of Object.entries(before))if(name!=='manifest.json'&&!changed.includes(name))assert.equal(after[name],expected,'Preserved release file: '+name);
fs.writeFileSync(path.join(output,'manifest.json'),JSON.stringify({builtAt:new Date().toISOString(),baseline,output,changed,added,serverChanged:false,serverSourcesChanged:[],bindingsChanged:false,deployExecuted:false,preservedOutputFiles:Object.keys(preserved).length,hashes:Object.fromEntries(Object.entries(after).filter(([n])=>n!=='manifest.json'))},null,2));
fs.writeFileSync(path.join(root,'.build/save-fix-check/preserved-output-hashes.json'),JSON.stringify(preserved,null,2));
console.log(JSON.stringify({output,changed,added,preservedOutputFiles:Object.keys(preserved).length,deployExecuted:false}));
