import fs from 'node:fs';
const save=fs.readFileSync('tests/save-fix.test.mjs','utf8'),start=save.slice(0,save.indexOf('  const s=await student();'));
const suite=`
  const s=await student();await t.setViewportSize({width:800,height:1280});
  await t.getByRole('button',{name:'자동 잠금 예약',exact:true}).click();await t.getByLabel('자동 잠금까지 분',{exact:true}).fill('0');await t.getByRole('button',{name:'예약 시작',exact:true}).click();await t.getByText('1~240분으로 적어 주세요.',{exact:true}).waitFor();
  await t.getByLabel('자동 잠금까지 분',{exact:true}).fill('1');await t.getByRole('button',{name:'예약 시작',exact:true}).click();await t.getByRole('button',{name:'자동 잠금 예약 취소',exact:true}).waitFor();
  await t.getByRole('button',{name:'자동 잠금 예약 취소',exact:true}).click();await t.getByRole('button',{name:'자동 잠금 예약',exact:true}).waitFor();assert.equal((await classroom.prepare('SELECT screen_lock_at FROM classrooms WHERE code=?1').bind(room).first()).screen_lock_at,null);
  // Keep the page and draft when the teacher hides the current page.
  await s.evaluate(()=>go(4));await t.evaluate(()=>changeClassroomPages({page:5,open:false}));await s.waitForFunction(()=>classroom.waiting);assert.equal(await s.evaluate(()=>state.page),4);await s.getByRole('button',{name:'4쪽으로 이동',exact:true}).click();assert.equal(await s.evaluate(()=>state.page),3);
  await t.evaluate(()=>changeClassroomPages({page:5,open:true}));
  // Real one-minute Durable Object alarm; the student also has a local fallback.
  await t.getByRole('button',{name:'자동 잠금 예약',exact:true}).click();await t.getByLabel('자동 잠금까지 분',{exact:true}).fill('1');await t.getByRole('button',{name:'예약 시작',exact:true}).click();await s.waitForFunction(()=>classroom.screenLockAt>Date.now());
  const scheduled=await classroom.prepare('SELECT screen_lock_at FROM classrooms WHERE code=?1').bind(room).first();assert.ok(scheduled.screen_lock_at>Date.now()+50000);pass('Reservation validation/cancel works, hidden student page stays with explicit navigation');
  // Thirty students on one school IP fit; deliberate excess stops before AI.
  const ai=async()=>{const r=await mf.dispatchFetch(origin+'/api/chat?room='+room,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.15'},body:JSON.stringify({messages:[]})});return r.status};
  const first=await Promise.all(Array.from({length:30},ai));assert.deepEqual(first,Array(30).fill(400));let blocked=false;for(let i=0;i<181;i++){if(await ai()===429){blocked=true;break}}assert.equal(blocked,true);pass('Thirty classroom clients accepted; burst exceeds room budget and returns 429 without paid calls');
  await s.waitForFunction(()=>classroom.screenLocked,{},{timeout:75000});await s.locator('#classroom-screen-overlay[open]').waitFor();
  let stored;for(let i=0;i<20;i++){stored=await classroom.prepare('SELECT screen_locked,screen_lock_at FROM classrooms WHERE code=?1').bind(room).first();if(stored.screen_locked===1&&stored.screen_lock_at===null)break;await new Promise(r=>setTimeout(r,250))}assert.equal(stored.screen_locked,1);assert.equal(stored.screen_lock_at,null);await s.screenshot({path:path.join(out,'timed-lock-student.png')});
  await t.getByRole('button',{name:'전체 화면 해제',exact:true}).click();await s.waitForFunction(()=>!classroom.screenLocked);pass('One-minute server alarm persists lock, pushes student overlay, manual unlock clears it');
  await t.evaluate(()=>{state.sharing={author:'만료보존',title:'작업보존'};go(5);save()});await flush(t);const before=await readState(t),teacherUrl=t.url();
  await classroom.prepare('UPDATE classroom_sessions SET expires_at=?1').bind(Date.now()-1000).run();
  await t.evaluate(async()=>receiveClassroomState(await(await fetch('/api/classroom/'+classroom.room)).json()));await t.locator('.classroom-reauth').waitFor();assert.equal(t.url(),teacherUrl);assert.deepEqual(await readState(t),before);assert.equal(await t.locator('.classroom-reauth').getAttribute('target'),'_blank');pass('Teacher session expiry leaves page and draft intact with separate-window login');
  assert.deepEqual(errors,[]);assert.deepEqual(externalRequests,[]);
  fs.writeFileSync(path.join(out,'timed-lock-results.json'),JSON.stringify({results,productionWrites:0,actualAlarmSeconds:60},null,2));
}finally{if(browser)await browser.close();await mf.dispose();}
console.log(JSON.stringify({passed:results.length}));
`;
fs.writeFileSync('tests/full-fix-timed.test.mjs',start+suite);
