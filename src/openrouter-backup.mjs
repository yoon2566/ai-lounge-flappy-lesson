// When the main OpenRouter key has run out (402, or 403 "key limit exceeded"), the same request is sent once more with
// the backup key. Any other failure is passed through unchanged.
import {monoRouterFirst} from './monorouter-first.mjs';

// MonoRouter (instructor key, secret MONOROUTER_KEY) first; OpenRouter main key, then backup key, if it fails.
export function openRouterFetch(env){return monoRouterFirst(env,openRouterBackupFetch(env));}

function openRouterBackupFetch(env){
  return async(url,init)=>{
    const first=await fetch(url,init);
    if(!env.SHERPA_OPENROUTER_KEY_BACKUP||![402,403].includes(first.status))return first;
    if(first.status===403){
      const text=await first.text();
      if(!/limit exceeded|insufficient credit/i.test(text))return new Response(text,{status:403,headers:{'Content-Type':first.headers.get('Content-Type')||'application/json'}});
    }else await first.body?.cancel();
    console.log(JSON.stringify({event:'openrouter-backup-key',status:first.status}));
    return fetch(url,{...init,headers:{...init.headers,Authorization:'Bearer '+env.SHERPA_OPENROUTER_KEY_BACKUP}});
  };
}
