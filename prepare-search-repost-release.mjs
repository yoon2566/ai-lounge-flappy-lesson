// Adapted from prepare-survey-qr-release.mjs. Local packaging only.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const baseline=path.join(root,'output/survey-qr-20261112'),output=path.join(root,'output/search-repost-20261113'),work=path.join(root,'.build/search-repost-check/build-work');
const hash=b=>createHash('sha256').update(b).digest('hex');
const files=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(d,e.name)).map(n=>e.name+'/'+n):[e.name]);
const hashes=d=>Object.fromEntries(files(d).map(n=>[n,hash(fs.readFileSync(path.join(d,n)))]));
const outputRoot=path.join(root,'output');
const protectedHashes=()=>Object.fromEntries(files(outputRoot).filter(n=>!n.startsWith('search-repost-20261113/')).map(n=>[n,hash(fs.readFileSync(path.join(outputRoot,n)))]));
const preserved=protectedHashes(),before=hashes(baseline),manifest=JSON.parse(fs.readFileSync(path.join(baseline,'manifest.json'),'utf8'));
for(const [name,expected]of Object.entries(manifest.hashes))assert.equal(before[name],expected,'Baseline changed: '+name);
const allowedServer=['src/classroom/classroom-board-api.mjs'];
const oldMap=JSON.parse(fs.readFileSync(path.join(baseline,'modules/worker.js.map'),'utf8'));
for(let i=0;i<oldMap.sources.length;i++){
 const name=oldMap.sources[i].replaceAll('\\','/').replace(/^.*?(?=src\/)/,'');
 if(!allowedServer.includes(name))assert.equal(fs.readFileSync(path.join(root,name),'utf8'),oldMap.sourcesContent[i],'Unrelated server source: '+name);
}
fs.mkdirSync(work,{recursive:true});
for(const name of ['src','assets','build-lesson.mjs','vendor'])fs.cpSync(path.join(root,name),path.join(work,name),{recursive:true,filter:p=>path.basename(p)!=='.git'});
fs.cpSync(path.join(baseline,'assets'),path.join(work,'dist'),{recursive:true});
// build-lesson writes output/dist relative to its own copy, never to the project root.
execFileSync(process.execPath,[path.join(work,'build-lesson.mjs')],{cwd:work,stdio:'inherit'});
const hosted=fs.readFileSync(path.join(work,'dist/lesson.html'),'utf8');
const css=hosted.match(/<link rel="stylesheet" href="\/([^"]+)"/)[1],js=hosted.match(/<script src="\/([^"]+)"/)[1];
const changed=['assets/lesson.html','assets/course-download.html','assets/index.html','assets/lounge-portal.css','assets/lounge-portal.js','modules/worker.js','modules/worker.js.map'];
const added=[css,js].map(n=>'assets/'+n).filter(n=>!Object.hasOwn(before,n));
for(const name of files(path.join(work,'dist'))){
 if(changed.includes('assets/'+name)||[css,js].includes(name)||/^static\/lesson\.[a-f0-9]{12}\.(css|js)$/.test(name))continue;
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
for(const name of [...changed.filter(n=>n.startsWith('assets/')),...added]){
 const target=path.join(output,name);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(work,'dist',name.slice(7)),target);
}
const require=createRequire(import.meta.url),esbuild=require(process.env.ESBUILD_MODULE_PATH||path.join(process.env.APPDATA,'npm/node_modules/wrangler/node_modules/esbuild'));
await esbuild.build({entryPoints:[path.join(root,'src/worker.mjs')],outfile:path.join(output,'modules/worker.js'),bundle:true,format:'esm',platform:'browser',target:'es2022',external:['cloudflare:workers'],sourcemap:true,logLevel:'warning'});
assert.deepEqual(protectedHashes(),preserved,'Existing output files changed');
const after=hashes(output);
for(const [name,expected]of Object.entries(before))if(name!=='manifest.json'&&!changed.includes(name))assert.equal(after[name],expected,'Preserved release file: '+name);
fs.writeFileSync(path.join(output,'manifest.json'),JSON.stringify({builtAt:new Date().toISOString(),baseline,output,changed,added,serverChanged:true,serverSourcesChanged:allowedServer,bindingsChanged:false,deployExecuted:false,preservedOutputFiles:Object.keys(preserved).length,hashes:Object.fromEntries(Object.entries(after).filter(([n])=>n!=='manifest.json'))},null,2));
fs.writeFileSync(path.join(root,'.build/search-repost-check/preserved-output-hashes.json'),JSON.stringify(preserved,null,2));
console.log(JSON.stringify({output,changed,added,preservedOutputFiles:Object.keys(preserved).length,deployExecuted:false}));
