// MonoRouter first: Claude requests that a site sends to OpenRouter (OpenAI chat format) are sent first to MonoRouter
// (Anthropic Messages format) with env.MONOROUTER_KEY. The answer is turned back into the OpenRouter/OpenAI format, so the
// rest of the site does not change. If MonoRouter is not set, refuses, or cannot take the request, the original OpenRouter
// call runs unchanged through `next` (which keeps the site's own backup-key logic).
const MONO_URL='https://monogpt.kr/api/monorouter/v1/anthropic/v1/messages';
// When env.CLAUDE_API_KEY is set, the official Anthropic API is used instead of MonoRouter (same Messages format).
const CLAUDE_URL='https://api.anthropic.com/v1/messages';
const MAX_OUT={haiku:64000,sonnet:64000,opus:64000};
const STOP={end_turn:'stop',stop_sequence:'stop',max_tokens:'length',refusal:'content_filter',pause_turn:'stop'};

function monoModel(model){
  const m=/^(?:anthropic\/)?claude-(haiku|sonnet|opus)-5[.-]5$/.exec(String(model||''));
  return m?{id:'claude-'+m[1]+'-5-5',family:m[1]}:null;
}
function textOf(content){
  if(typeof content==='string')return content;
  if(!Array.isArray(content))return null;
  let out='';for(const p of content){if(p?.type!=='text'||typeof p.text!=='string')return null;out+=(out?'\n':'')+p.text;}
  return out;
}
function blocksOf(content){
  if(typeof content==='string')return content;
  if(!Array.isArray(content))return null;
  const blocks=[];
  for(const p of content){
    if(p?.type==='text'&&typeof p.text==='string')blocks.push({type:'text',text:p.text});
    else if(p?.type==='image_url'){
      const url=typeof p.image_url==='string'?p.image_url:p.image_url?.url;
      const d=/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(String(url||''));
      if(d)blocks.push({type:'image',source:{type:'base64',media_type:d[1].toLowerCase(),data:d[2]}});
      else if(/^https:\/\//i.test(String(url||'')))blocks.push({type:'image',source:{type:'url',url}});
      else return null;
    }else return null;
  }
  return blocks;
}
// Anthropic structured output rejects size and range limits (minItems above 1, maxItems, string lengths, number ranges).
// They are moved into the description so the model still sees them; the sites check the answer themselves afterwards.
const SCHEMA_LIMITS=['minItems','maxItems','minLength','maxLength','minimum','maximum','exclusiveMinimum','exclusiveMaximum','multipleOf','minProperties','maxProperties'];
function anthropicSchema(node){
  if(Array.isArray(node))return node.map(anthropicSchema);
  if(!node||typeof node!=='object')return node;
  const out={},notes=[];
  for(const [k,v] of Object.entries(node)){
    if(SCHEMA_LIMITS.includes(k)&&typeof v==='number'){if(k==='minItems'&&v<=1)out[k]=v;else notes.push(k+'='+v);}
    else out[k]=anthropicSchema(v);
  }
  if(notes.length)out.description=(typeof out.description==='string'&&out.description?out.description+' ':'')+'('+notes.join(', ')+')';
  return out;
}
// Returns the Anthropic request, or null when this request should stay on OpenRouter.
export function toMonoRequest(body,direct=false){
  const model=monoModel(body?.model);
  if(!model||!Array.isArray(body.messages)||body.tools||body.tool_choice||body.functions||body.n>1)return null;
  const system=[],messages=[];
  for(const m of body.messages){
    if(m?.tool_calls||m?.function_call)return null;
    if(m?.role==='system'||m?.role==='developer'){const t=textOf(m.content);if(t===null)return null;if(t)system.push(t);continue;}
    if(m?.role!=='user'&&m?.role!=='assistant')return null;
    const c=blocksOf(m.content);if(c===null)return null;
    if(c===''||(Array.isArray(c)&&!c.length))continue;
    messages.push({role:m.role,content:c});
  }
  if(!messages.length||messages[0].role!=='user')return null;
  // Claude 5.5 may still think briefly even when thinking is off, so very small budgets get at least 1024 tokens.
  const req={model:model.id,max_tokens:Math.min(Math.max(1024,Number(body.max_tokens||body.max_completion_tokens)||8192),MAX_OUT[model.family]),messages};
  if(system.length)req.system=system.join('\n\n');
  if(typeof body.temperature==='number')req.temperature=Math.min(1,Math.max(0,body.temperature));
  if(body.stop)req.stop_sequences=[].concat(body.stop).filter(s=>typeof s==='string'&&s.trim());
  if(!req.stop_sequences?.length)delete req.stop_sequences;
  const rf=body.response_format;
  if(rf){
    if(rf.type==='json_schema'&&rf.json_schema?.schema)req.output_config={format:{type:'json_schema',schema:anthropicSchema(rf.json_schema.schema)}};
    // json_object has no Anthropic switch; Claude follows the prompt's JSON instruction, as it does through OpenRouter.
    else if(rf.type!=='text'&&rf.type!=='json_object')return null;
  }
  const r=body.reasoning;
  if(r&&r.enabled!==false&&(r.effort||r.max_tokens||r.enabled===true)){
    // Show the thinking summary only when the site asked to see reasoning (OpenRouter exclude:false).
    req.thinking={type:'adaptive',display:r.exclude===false?'summarized':'omitted'};
    if(r.effort&&r.effort!=='none')req.output_config={...req.output_config,effort:String(r.effort)};
    delete req.temperature;
  }else if(r&&r.enabled===false){
    req.thinking={type:'disabled'};
    // The official API keeps thinking off and still honours the effort the site asked for (MonoRouter ignored 'disabled').
    if(direct&&r.effort&&r.effort!=='none')req.output_config={...req.output_config,effort:String(r.effort)};
  }
  if(body.stream)req.stream=true;
  return req;
}
function usageOf(u){
  if(!u)return undefined;
  const prompt=(u.input_tokens||0)+(u.cache_read_input_tokens||0)+(u.cache_creation_input_tokens||0),completion=u.output_tokens||0;
  return {prompt_tokens:prompt,completion_tokens:completion,total_tokens:prompt+completion};
}
// MonoRouter must start writing the real answer (first text) within this time, or the request goes to OpenRouter instead.
// A started thinking block does not count: Claude 5.5 on MonoRouter can think silently for minutes even with thinking off
// (measured 2026-12-05: a game request spent all 64000 tokens thinking for 280s and wrote nothing).
const FIRST_TEXT_MS=10000;
// Reads Anthropic SSE events one at a time from a fetch body.
function sseEvents(body){
  const reader=body.getReader(),dec=new TextDecoder();let buf='',done=false;const queue=[];
  const parse=block=>{const data=block.split('\n').filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trim()).join('');if(data)try{queue.push(JSON.parse(data));}catch{}};
  return {
    async next(){
      for(;;){
        if(queue.length)return queue.shift();
        if(done)return null;
        const r=await reader.read();
        if(r.done){done=true;buf+=dec.decode();if(buf.trim())parse(buf.replace(/\r\n/g,'\n'));buf='';continue;}
        buf=(buf+dec.decode(r.value,{stream:true})).replace(/\r\n/g,'\n');
        let k;while((k=buf.indexOf('\n\n'))>=0){parse(buf.slice(0,k));buf=buf.slice(k+2);}
      }
    },
    cancel(){done=true;return reader.cancel().catch(()=>{});}
  };
}
const STOP_OF=r=>STOP[r]||r||'stop';
// Collects a whole streamed answer into one OpenAI chat.completion object. Throws if the stream fails before it ends.
async function toOpenAiJson(first,events,model,provider){
  let id='mono',usage={},content='',reasoning='',stop=null;
  const handle=ev=>{
    if(ev.type==='message_start'){id=ev.message?.id||id;usage={...ev.message?.usage};}
    else if(ev.type==='content_block_delta'){if(ev.delta?.type==='text_delta')content+=ev.delta.text;else if(ev.delta?.type==='thinking_delta')reasoning+=ev.delta.thinking;}
    else if(ev.type==='message_delta'){usage={...usage,...ev.usage};if(ev.delta?.stop_reason)stop=ev.delta.stop_reason;}
    else if(ev.type==='error')throw Error(provider+' stream error: '+(ev.error?.message||ev.error?.type||''));
  };
  for(const ev of first)handle(ev);
  for(let ev;(ev=await events.next());)handle(ev);
  if(!stop)throw Error(provider+' stream ended early');
  const message={role:'assistant',content};if(reasoning)message.reasoning=reasoning;
  return {id,object:'chat.completion',created:Math.floor(Date.now()/1000),model,provider,choices:[{index:0,message,finish_reason:STOP_OF(stop)}],usage:usageOf(usage)};
}
// Turns the rest of an Anthropic stream into OpenAI chat.completion.chunk SSE. `first` holds events already read.
function toOpenAiStream(first,events,model,includeUsage,provider){
  const enc=new TextEncoder();
  let id='mono',usage={},finished=false;
  const send=(ctrl,obj)=>ctrl.enqueue(enc.encode('data: '+JSON.stringify(obj)+'\n\n'));
  const chunk=(delta,finish=null)=>({id,object:'chat.completion.chunk',created:Math.floor(Date.now()/1000),model,provider,choices:[{index:0,delta,finish_reason:finish}]});
  const handle=(ctrl,ev)=>{
    if(ev.type==='message_start'){id=ev.message?.id||id;usage={...ev.message?.usage};send(ctrl,chunk({role:'assistant',content:''}));}
    else if(ev.type==='content_block_delta'){
      if(ev.delta?.type==='text_delta')send(ctrl,chunk({content:ev.delta.text}));
      else if(ev.delta?.type==='thinking_delta')send(ctrl,chunk({reasoning:ev.delta.thinking}));
    }else if(ev.type==='message_delta'){
      usage={...usage,...ev.usage};
      if(ev.delta?.stop_reason){finished=true;send(ctrl,chunk({},STOP_OF(ev.delta.stop_reason)));}
    }else if(ev.type==='error'){
      finished=true;send(ctrl,{error:{message:ev.error?.message||provider+' stream error',code:ev.error?.type||'error'}});
    }
  };
  return new ReadableStream({
    async start(ctrl){
      try{
        for(const ev of first)handle(ctrl,ev);
        for(let ev;(ev=await events.next());)handle(ctrl,ev);
        if(!finished)send(ctrl,{error:{message:provider+' stream ended early',code:'incomplete'}});
        if(includeUsage)send(ctrl,{id,object:'chat.completion.chunk',created:Math.floor(Date.now()/1000),model,choices:[],usage:usageOf(usage)});
        ctrl.enqueue(enc.encode('data: [DONE]\n\n'));
        ctrl.close();
      }catch(e){events.cancel();try{ctrl.error(e);}catch{}}
    },
    cancel(){return events.cancel();}
  });
}
export function monoRouterFirst(env,next){
  return async(url,init={})=>{
    const direct=Boolean(env?.CLAUDE_API_KEY),key=direct?env.CLAUDE_API_KEY:env?.MONOROUTER_KEY,provider=direct?'Anthropic':'MonoRouter';
    if(!key||!/openrouter\.ai\/api\/v1\/chat\/completions/.test(String(url))||typeof init.body!=='string')return next(url,init);
    let body;try{body=JSON.parse(init.body);}catch{return next(url,init);}
    const req=toMonoRequest(body,direct);if(!req)return next(url,init);
    if(init.signal?.aborted)return next(url,init);
    // Own abort: the caller's signal (student stopped, site timeout) or our first-block timer.
    const ctrl=new AbortController(),onAbort=()=>ctrl.abort(init.signal.reason);
    init.signal?.addEventListener('abort',onAbort,{once:true});
    const timer=setTimeout(()=>ctrl.abort(Error(provider+' wrote no text within '+FIRST_TEXT_MS+'ms')),FIRST_TEXT_MS);
    let events=null;
    const fallback=async(status,detail)=>{
      clearTimeout(timer);init.signal?.removeEventListener('abort',onAbort);events?.cancel();
      console.log(JSON.stringify({event:'monorouter-fallback',provider,status,model:req.model,detail:String(detail||'').slice(0,300)}));
      return next(url,init);
    };
    try{
      const res=await fetch(direct?CLAUDE_URL:MONO_URL,{method:'POST',headers:{'x-api-key':key,'anthropic-version':'2023-06-01','content-type':'application/json'},body:JSON.stringify({...req,stream:true}),signal:ctrl.signal});
      if(!res.ok||!res.body)return fallback(res.status,await res.text().catch(()=>''));
      events=sseEvents(res.body);
      // Nothing is sent to the site until MonoRouter has really started an answer; a failure before that falls back.
      const first=[];
      for(;;){
        const ev=await events.next();
        if(!ev)return fallback(200,'stream closed before the answer started');
        if(ev.type==='error')return fallback(200,ev.error?.message||ev.error?.type);
        first.push(ev);
        if(ev.type==='content_block_delta'&&ev.delta?.type==='text_delta'&&ev.delta.text)break;
        // Finished without any text (refusal or empty answer): OpenRouter gets the request instead.
        if(ev.type==='message_delta'&&ev.delta?.stop_reason)return fallback(200,'no text, stop_reason '+ev.delta.stop_reason);
      }
      clearTimeout(timer);
      if(body.stream)return new Response(toOpenAiStream(first,events,body.model,Boolean(body.stream_options?.include_usage),provider),{status:200,headers:{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-store'}});
      // A non-streamed answer is only handed over when complete, so a failure anywhere still falls back.
      try{return new Response(JSON.stringify(await toOpenAiJson(first,events,body.model,provider)),{status:200,headers:{'Content-Type':'application/json'}});}
      catch(error){if(init.signal?.aborted)throw error;return fallback(200,error?.message||error);}
      finally{init.signal?.removeEventListener('abort',onAbort);}
    }catch(error){
      if(init.signal?.aborted){clearTimeout(timer);events?.cancel();throw error;}
      return fallback(0,error?.message||error);
    }
  };
}
