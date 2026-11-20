// Source-level check: the obstacle image prompt forbids pink inside the body; other kinds keep their prompts.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=path.resolve(import.meta.dirname,'..');
const flow=fs.readFileSync(path.join(root,'src/enhanced-flow.js'),'utf8');
const m=flow.match(/if\(kind==='obstacle'\)return (.*);/);
assert(m,'obstacle prompt found');
const p=m[1];
assert(p.includes('#FF00FF'),'background key color still stated');
assert(p.includes('몸통 안쪽')&&p.includes('분홍색은 물체 바깥 바탕에만'),'inner-body pink ban present');
assert(p.includes('1:1 비율의 정사각형'),'square layout kept');
const lesson=fs.readFileSync(path.join(root,'src/lesson.js'),'utf8');
assert(!lesson.includes('몸통 안쪽'),'lesson.js (background/character/item prompts) untouched');
console.log('PASS obstacle prompt');
