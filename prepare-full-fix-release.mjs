import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
const root=import.meta.dirname,base=path.join(root,'output/save-fix-20261113'),out=path.join(root,'output/full-fix-20261113'),work=path.join(root,'.build/full-fix-20261113/work');
const hash=b=>createHash('sha256').update(b).digest('hex');
const files=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(d,e.name)).map(n=>e.name+'/'+n):[e.name]);
const original=JSON.parse(fs.readFileSync(path.join(base,'manifest.json')));
for(const[n,h]of Object.entries(original.hashes))assert.equal(hash(fs.readFileSync(path.join(base,n))),h,n);
const oldMap=JSON.parse(fs.readFileSync(path.join(base,'modules/worker.js.map')));
for(let i=0;i<oldMap.sources.length;i++){const n=oldMap.sources[i].replaceAll('\\','/').replace(/^.*?(?=src\/)/,'');if(!['src/worker.mjs','src/classroom/classroom-board-api.mjs','src/board-api.mjs','src/classroom/classroom-cloud.mjs','src/classroom/classroom-events.mjs'].includes(n))assert.equal(fs.readFileSync(path.join(root,n),'utf8'),oldMap.sourcesContent[i],'Unrelated server source '+n)}
fs.mkdirSync(work,{recursive:true});
for(const n of ['src','assets','build-lesson.mjs','vendor'])fs.cpSync(path.join(root,n),path.join(work,n),{recursive:true,filter:p=>path.basename(p)!=='.git'});
fs.cpSync(path.join(base,'assets'),path.join(work,'dist'),{recursive:true});
execFileSync(process.execPath,[path.join(work,'build-lesson.mjs')],{cwd:work,stdio:'inherit'});
fs.cpSync(base,out,{recursive:true});
const changed=[];for(const n of files(path.join(work,'dist'))){const b=fs.readFileSync(path.join(work,'dist',n)),dest=path.join(out,'assets',n);if(!fs.existsSync(dest)||hash(b)!==hash(fs.readFileSync(dest))){changed.push('assets/'+n);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,b)}}
const require=createRequire(import.meta.url),esbuild=require(path.join(process.env.APPDATA,'npm/node_modules/wrangler/node_modules/esbuild'));
await esbuild.build({entryPoints:[path.join(root,'src/worker.mjs')],outfile:path.join(out,'modules/worker.js'),bundle:true,format:'esm',platform:'browser',target:'es2022',external:['cloudflare:workers'],sourcemap:true,logLevel:'warning'});
changed.push('modules/worker.js','modules/worker.js.map');
const hashes=Object.fromEntries(files(out).filter(n=>n!=='manifest.json').map(n=>[n,hash(fs.readFileSync(path.join(out,n)))]));
assert.equal(hashes['wrangler.json'],original.hashes['wrangler.json']);
fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify({builtAt:new Date().toISOString(),baseline:base,output:out,changed,bindingsChanged:false,hashes},null,2));console.log(JSON.stringify({out,changed}));
