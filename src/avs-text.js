// AVS V4.7.3 / Workshop R1.11.1. Per-dispatch detection on the existing
// host fetch chain. Never install a hook, call a private delegate or replay.
const avsTwin = (()=>{
  function status(host){
    try {
      const f=host?.fetch, tag=f?.__twintailPlugin_fetch_v1__, api=host?.__twintailPlugin__;
      const hook=!!(tag||f?.__twintailFetchWrapper__)&&tag?.entry?.bypass!==true;
      if(!hook&&!api)return null;
      const ver=String(api?.version||'');
      const title='双马尾'+(/^\d+\.\d+\.\d+$/.test(ver)?' '+ver:'');
      let ext,wl;
      try {
        const s=api?.getSettings?.();
        ext=s?.externalPluginEnabled;
        wl=s?.externalPluginWhitelistOnly;
      }catch{}
      const active=ext!==false&&(hook||!!api&&typeof f==='function'&&!tag?.entry?.bypass);
      const line=ext===false?'外部插件接管已关闭。':!active?'当前调用层未就绪。':
        (hook?'检测到请求钩子。':'检测到插件，外层包装状态未知。')+
        (wl?'仅白名单接管，请在双马尾中核对 AVS 条目。':'是否接管请以双马尾本次记录为准。');
      return {active,hook,notice:title+' · '+line};
    }catch{return null;}
  }
  const active=host=>status(host)?.active===true;
  const finalNames=new Set(['submit_story_output','output_everything_here','transam_content','hulu_content']);
  const shortName=s=>String(s||'').trim().split(/[:/.]/).pop();
  const final=name=>finalNames.has(shortName(name));
  const str=v=>typeof v==='string'?v:(!v||typeof v!=='object'?'':JSON.stringify(v));
  const object=s=>{try{return typeof s==='string'?JSON.parse(s):s;}catch{return null;}};
  const validStop=r=>!r||/^(stop|completed|end_turn|stop_sequence|tool_calls|function_call|tool_use)$/i.test(String(r));
  function fail(){throw Object.assign(Error('双马尾返回的交付工具结果不完整或不唯一，已停止解析，未重发。'),{code:'AVS_TWIN_INCOMPLETE'});}
  function unpack(input){
    if(typeof input!=='string'||input.length>8388608)return input;
    const t=input.trim();
    if(!/^\{\s*"(response|content)"\s*:/.test(t))return input;
    const envelope=object(t);
    if(!envelope||Object.keys(envelope).length!==1)return input;
    const text=str(envelope.response??envelope.content).trim();
    const decoded=object(text);
    return decoded&&typeof decoded==='object'?text:input;
  }
  function joinName(prev,chunk){
    if(!chunk||prev===chunk||prev.endsWith(chunk))return prev;
    if(!prev||chunk.startsWith(prev))return chunk;
    return prev+chunk;
  }
  function recover(text,tools,reason){
    if(!validStop(reason))return {text,reason};
    const matches=Array.from(tools||[]).filter(t=>final(t?.function?.name||t?.name));
    if(matches.length>1)fail();
    if(!matches.length)return {text:unpack(text),reason};
    const tool=matches[0]?.function||matches[0];
    const args=object(tool.arguments??tool.input??tool.args);
    if(!args||typeof args!=='object'||Array.isArray(args)||args.error||args.success===false)fail();
    const values=['response','content','game_content','text','output','body','result'].map(k=>str(args[k])).filter(s=>s.trim());
    if(values.length!==1)fail();
    const result=unpack(values[0]);
    if(text?.trim()&&unpack(text).trim()!==result.trim())fail();
    return {text:result,reason:'stop'};
  }
  function message(msg){
    if(Array.isArray(msg?.tool_calls)&&msg.tool_calls.length)return msg.tool_calls;
    if(msg?.function_call)return [msg.function_call];
    if(Array.isArray(msg?.content))return msg.content.filter(p=>p?.type==='tool_use');
    return [];
  }
  function incomplete(raw){
    const choice=raw?.choices?.find?.(c=>c?.index===0)||raw?.choices?.[0];
    const msg=choice?.message||choice?.delta||raw?.message;
    return !!(raw?.status==='incomplete'||raw?.type==='response.incomplete'||raw?.type==='response.failed'||
      raw?.status==='cancelled'||choice?.error||msg?.error||raw?.refusal||
      [choice?.finish_reason,raw?.finish_reason,raw?.stop_reason].some(r=>/^(error|failed|incomplete|cancelled|canceled|aborted)$/i.test(String(r||''))));
  }
  function helper(raw){
    if(typeof raw==='string')return unpack(raw);
    if(!raw||typeof raw!=='object'||raw.error||raw.success===false||raw.status==='failed'||raw.status==='incomplete'||raw.refusal)return raw;
    if(incomplete(raw))fail();
    if(Object.keys(raw).length===1&&('response' in raw||'content' in raw)){
      const outer=JSON.stringify(raw),inner=unpack(outer);
      if(inner!==outer)return inner;
    }
    const choice=raw.choices?.[0],msg=choice?.message||choice?.delta||raw.message||raw;
    const reason=choice?.finish_reason||raw.finish_reason||raw.stop_reason;
    if(msg?.refusal||!validStop(reason))return raw;
    const text=[msg?.content,msg?.text,raw.output_text].find(s=>typeof s==='string')||'';
    const tools=message(msg);
    if(!tools.some(t=>final(t?.function?.name||t?.name))&&unpack(text)===text)return raw;
    const r=recover(text,tools,reason);
    return {text:r.text,finish_reason:r.reason,usage:raw.usage};
  }
  return Object.freeze({status,active,unpack,recover,joinName,message,incomplete,helper,final,validStop});
})();

export {avsTwin};
const twinResponses=new WeakSet();
export const twinResponse=response=>twinResponses.has(response);
// Native AVS text transport. Account, route, abort signal and JSON belong to
// the requesting AVS component. Resolve the host transport at dispatch time.
export function sendAvsText(host,url,init) {
    if (init?.method!=='POST' || typeof init.body!=='string') throw Error('AVS 文本请求格式不完整。');
    init.signal?.throwIfAborted?.();
    const twin=avsTwin.active(host);
    const pending=waitForAvsText(init.signal,host.fetch(url,init));
    if(!twin)return pending;
    return pending.then(response=>{
        if(response&&typeof response==='object')twinResponses.add(response);
        return response;
    });
}
export function archiveTransport(host,owner,kind,active) {
    if (kind!=='extension' || owner!==host) return {};
    return {avsTextVersion:1,dispatchArchiveText(runtime,url,init) {
        if (!active() || !runtime || runtime!==host.__AVS_V4_BRIDGE__?.runtime)
            throw Error('档案实例已更换，请从当前档案重新操作。');
        const target=new URL(url,host.location.href);
        const native=target.origin===host.location.origin && target.pathname==='/api/backends/chat-completions/generate';
        const direct=init?.credentials==='omit' && /^https?:$/.test(target.protocol) &&
            /\/chat\/completions\/?$/i.test(target.pathname);
        if (!native && !direct) throw Error('档案文本接口与当前连接方式不符。');
        return sendAvsText(host,url,init);
    }};
}

// An extension may wrap fetch, delay headers or return a transformed body.
// Keep the real signal connected until the caller has consumed the response.
// Never open a second transport if a wrapper rejects or returns too late.
export function waitForAvsText(signal,pending) {
    if (!signal) return Promise.resolve(pending);
    return new Promise((resolve,reject)=>{
        const abort=()=>reject(signal.reason??new DOMException('Aborted','AbortError'));
        if (signal.aborted) abort();
        else signal.addEventListener('abort',abort,{once:true});
        Promise.resolve(pending).then(value=>{
            signal.removeEventListener('abort',abort);
            if(signal.aborted){
                if (value?.body && !value.body.locked && typeof value.body.cancel==='function')
                    void Promise.resolve().then(()=>value.body.cancel()).catch(()=>{});
                return;
            }
            resolve(value);
        },error=>{
            signal.removeEventListener('abort',abort);
            reject(error);
        });
    });
}
export function stoppedTextError(error) {
    if(error?.name!=='AbortError')return error;
    return Object.assign(Error('文本请求已在外部停止。未自动重发，也没有使用未完成的回复。'),{
        name:'AbortError',code:'AVS_TEXT_STOPPED'
    });
}
