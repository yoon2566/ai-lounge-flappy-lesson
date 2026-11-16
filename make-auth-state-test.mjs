import fs from 'node:fs';
const save=fs.readFileSync('tests/save-fix.test.mjs','utf8');
const prefix=save.slice(0,save.indexOf('  const s=await student();'));
fs.writeFileSync('tests/auth-state.test.mjs',prefix+`
  const teacherURL=t.url(),slow=await tc.newPage();let release;const gate=new Promise(resolve=>release=resolve);
  await slow.route(origin+'/api/classroom/'+room,async route=>{await gate;await route.continue()});
  await slow.goto(teacherURL,{waitUntil:'domcontentloaded'});
  await slow.getByText('수업에 연결하고 있어요',{exact:true}).waitFor();assert.equal(await slow.getByText('선생님 로그인이 만료됐어요',{exact:true}).count(),0);assert.equal(await slow.locator('.classroom-reauth').count(),0);assert.equal(await slow.evaluate(()=>classroom.loaded),false);
  await slow.screenshot({path:path.join(out,'teacher-connecting.png')});release();await slow.waitForFunction(()=>classroom.loaded&&classroom.isTeacher);pass('Delayed first teacher response shows connecting only, then authenticates without expiry flash');
  const unauth=await context(),fresh=await unauth.newPage();await fresh.goto(teacherURL);await fresh.waitForFunction(()=>classroom.loaded);await fresh.getByText('선생님 로그인이 필요해요',{exact:true}).waitFor();assert.equal(await fresh.getByText('선생님 로그인이 만료됐어요',{exact:true}).count(),0);pass('First response without a session says login required, not expired');
  await slow.evaluate(()=>{state.sharing={author:'보존할 이름',title:'보존할 제목'};go(5);save()});await flush(slow);const expected=await readState(slow);
  await classroom.prepare('UPDATE classroom_sessions SET expires_at=?1').bind(Date.now()-1000).run();await slow.evaluate(async()=>receiveClassroomState(await(await fetch('/api/classroom/'+classroom.room)).json()));
  await slow.getByText('선생님 로그인이 만료됐어요',{exact:true}).waitFor();assert.deepEqual(await readState(slow),expected);assert.equal(slow.url(),teacherURL);pass('Previously verified teacher losing permission sees expiry while page and work remain intact');
  const rejected=await unauth.newPage();await rejected.route(origin+'/api/classroom/'+room,route=>route.fulfill({status:401,json:{error:'로그인이 만료됐어요'}}));await rejected.goto(teacherURL);await rejected.getByText('선생님 로그인이 만료됐어요',{exact:true}).waitFor();pass('Explicit 401 shows expiry without discarding the lesson');
  assert.deepEqual(errors,[]);assert.deepEqual(externalRequests,[]);fs.writeFileSync(path.join(out,'auth-state-results.json'),JSON.stringify({results,productionWrites:0,fileNavigation:false},null,2));
}finally{if(browser)await browser.close();await mf.dispose()}
console.log(JSON.stringify({passed:results.length}));
`);
