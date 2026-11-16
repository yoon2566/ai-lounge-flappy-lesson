// 예전 수업 자료 정리: 브라우저 저장 공간(약 5MB)이 차서 저장·게시가 막히지 않도록
// 지금 수업 + 최근에 들어간 다른 수업 2개의 진행 자료(큰 칸)만 남긴다. 작은 칸은 건드리지 않는다.
const flappyRoomStorage=(()=>{
 'use strict';
 const TEACHER=typeof location!=='undefined'&&new URLSearchParams(location.search).get('role')==='teacher',BIG='flappy-image-course-20261025-v1'+(TEACHER?':teacher':'')+':room:',VISITS='sherpa-room-visits-v1'+(TEACHER?':teacher':''),CODE=/^[0-9]{6}$/,KEEP_OTHERS=2,MAX_VISITS=30;
 // 방문 기록 {수업코드: 마지막 입장 시각 ms}. 형식이 틀린 항목은 버린다.
 function cleanVisits(value){const out={};if(value&&typeof value==='object'&&!Array.isArray(value))for(const [code,time]of Object.entries(value))if(CODE.test(code)&&Number.isFinite(time))out[code]=time;return out}
 // 지금 수업은 항상 남기고, 나머지는 최근 것부터 30개까지만 남긴다.
 function trimVisits(visits,room){return Object.fromEntries([[room,visits[room]],...Object.entries(visits).filter(([code])=>code!==room).sort((a,b)=>b[1]-a[1]).slice(0,MAX_VISITS-1)])}
 // 순수 함수: 키 목록·방문 기록·지금 수업 코드 → 지울 키 목록. 시각이 없는 수업은 0(가장 오래됨)으로 친다.
 function plan(keys,visits,room){
  if(!CODE.test(room||''))return [];
  const times=cleanVisits(visits),codes=new Set();
  for(const key of keys)if(typeof key==='string'&&key.startsWith(BIG)&&CODE.test(key.slice(BIG.length)))codes.add(key.slice(BIG.length));
  codes.delete(room);
  return [...codes].sort((a,b)=>(times[b]||0)-(times[a]||0)||(a<b?-1:a>b?1:0)).slice(KEEP_OTHERS).map(code=>BIG+code);
 }
 function run(storage,room,now){
  if(!CODE.test(room||''))return [];
  let visits={};try{visits=cleanVisits(JSON.parse(storage.getItem(VISITS)))}catch{}
  // 지금 수업을 먼저 기록한다. 쓰기가 실패해도 메모리 값으로 계속한다.
  visits[room]=now;visits=trimVisits(visits,room);
  const record=()=>{try{storage.setItem(VISITS,JSON.stringify(visits));return true}catch{return false}};
  const recorded=record(),keys=[],removed=[];
  try{for(let i=0;i<storage.length;i++){const key=storage.key(i);if(key!==null)keys.push(key)}}catch{}
  for(const key of plan(keys,visits,room)){try{storage.removeItem(key);removed.push(key)}catch{}}
  // 자리가 비었으면 방문 기록을 한 번 더 남긴다.
  if(!recorded&&removed.length)record();
  return removed;
 }
 // 수업 코드로 들어온 경우에만 입장 때 한 번 정리한다. 어떤 오류도 수업 진행을 막지 않는다.
 try{const room=new URLSearchParams(location.search).get('room');if(CODE.test(room||''))run(localStorage,room,Date.now())}catch{}
 return {plan,run};
})();
