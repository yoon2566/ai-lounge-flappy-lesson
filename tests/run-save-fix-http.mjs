// Reuse the integration cases without revisiting the denied file:// workflow.
// The previous completed offline execution remains historical evidence only.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const source=fs.readFileSync(new URL('./save-fix.test.mjs',import.meta.url),'utf8');
const lines=source.split(/\r?\n/).filter(line=>!line.includes('const oc=await browser.newContext({offline:true})')&&!line.includes('await op.waitForFunction('));
const replacement=lines.join('\n').replace("path.resolve(root,'.build/save-fix-check')","path.resolve(root,'.build/save-fix-http-check')").replace('Actual downloaded HTML embeds lesson images and runs with Chrome network offline; CSS, HTML and JS references replaced, external fetch refused, source preserved','Downloaded HTML static checks only; CSS, HTML and JS image references replaced, external fetch refused, source preserved; file execution skipped');
if(replacement.includes("op.goto('file:"))throw Error('File navigation must not remain');
const script=path.resolve('tests/.save-fix-http-generated.mjs');fs.writeFileSync(script,replacement);
const result=spawnSync(process.execPath,[script],{env:{...process.env,SAVE_FIX_RELEASE:'output/full-fix-20261113',FULL_FIX_CHECK:'1'},stdio:'inherit'});process.exitCode=result.status??1;
