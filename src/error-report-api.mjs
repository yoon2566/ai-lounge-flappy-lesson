const origins=new Map([
  ['https://ai-lounge-flappy-lesson-20261025.yoon2566.workers.dev','flappy'],
  ['https://ai-sherpa-dino-classroom.yoon2566.workers.dev','dino-high'],
  ['https://ai-sherpa-dino-grade1.yoon2566.workers.dev','dino-low']
]);
const prefixes={flappy:'FL','dino-high':'DH','dino-low':'DL'};
const stages=['generate','runtime','save','publish'];
const keys=['version','game','code','stage','page','browser','viewport','touch','reportId'];
const buckets=new Map();
function limited(request){
  const minute=Math.floor(Date.now()/60000),ip=request.headers.get('CF-Connecting-IP')||'local';
  if(buckets.size>5000)for(const [key,entry]of buckets)if(entry.minute<minute)buckets.delete(key);
  for(const [key,max]of [[ip,120],['all',3000]]){
    let entry=buckets.get(key);if(!entry||entry.minute!==minute)entry={minute,count:0};buckets.set(key,entry);
    if(++entry.count>max)return true;
  }
  return false;
}
async function input(request){
  if(!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))throw Error('format');
  if(!request.body||Number(request.headers.get('Content-Length'))>2048)throw Error('size');
  const reader=request.body.getReader();let size=0,text='';const decoder=new TextDecoder();
  try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>2048){await reader.cancel();throw Error('size')}text+=decoder.decode(part.value,{stream:true})}text+=decoder.decode();}finally{reader.releaseLock()}
  return JSON.parse(text);
}
export async function handleErrorReport(request,env){
  const url=new URL(request.url),origin=request.headers.get('Origin');
  const local=['127.0.0.1','localhost'].includes(url.hostname)&&origin===url.origin;
  const allowed=origins.has(origin)||local;
  const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Origin'};
  if(allowed){headers['Access-Control-Allow-Origin']=origin;headers['Access-Control-Allow-Methods']='POST, OPTIONS';headers['Access-Control-Allow-Headers']='Content-Type';headers['Access-Control-Max-Age']='600'}
  const json=(body,status=200)=>Response.json(body,{status,headers});
  if(!allowed)return json({error:'수업 화면에서 오류를 보내 주세요.'},403);
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(request.method!=='POST')return json({error:'오류 보내기 버튼을 눌러 주세요.'},405);
  if(limited(request))return json({error:'요청이 많아요. 1분 뒤 다시 보내 주세요.'},429);
  let data;
  try{
    data=await input(request);
    if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).length!==keys.length||keys.some(key=>!Object.hasOwn(data,key))||Object.keys(data).some(key=>!keys.includes(key)))throw Error('fields');
    if(data.version!==1||!Object.hasOwn(prefixes,data.game)||(!local&&origins.get(origin)!==data.game)||!stages.includes(data.stage)||data.code!==prefixes[data.game]+'-'+data.stage.toUpperCase()||!Number.isInteger(data.page)||data.page<1||data.page>100||!['chrome','edge','safari','firefox','other'].includes(data.browser)||!['phone','tablet','desktop'].includes(data.viewport)||typeof data.touch!=='boolean'||typeof data.reportId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.reportId))throw Error('values');
  }catch{return json({error:'오류 정보 형식을 확인하지 못했어요. 새로고침하지 말고 다시 보내 주세요.'},400)}
  try{
    const result=await env.CLASSROOM_DB.prepare('INSERT OR IGNORE INTO error_reports (id,game,code,stage,page,browser,viewport,touch,created_at) SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9 WHERE (SELECT COUNT(*) FROM error_reports WHERE created_at>?10)<3000').bind(data.reportId,data.game,data.code,data.stage,data.page,data.browser,data.viewport,data.touch?1:0,Date.now(),Date.now()-60000).run();
    if(!result.meta.changes&&!await env.CLASSROOM_DB.prepare('SELECT id FROM error_reports WHERE id=?1').bind(data.reportId).first())return json({error:'요청이 많아요. 1분 뒤 다시 보내 주세요.'},429);
    return json({ok:true,reportId:data.reportId,duplicate:!result.meta.changes},result.meta.changes?201:200);
  }catch{return json({error:'보내지 못했어요. 입력은 그대로 두고 잠시 뒤 다시 보내 주세요.'},503)}
}
