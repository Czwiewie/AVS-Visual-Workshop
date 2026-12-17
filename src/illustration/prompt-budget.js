// Reuse the workshop adapters' existing limits. Unclassified relays and
// workflow text encoders receive counts, never a guessed vendor ceiling.
import {QWEN_PROVIDER,qwenPromptBudgetInfo} from '../qwen-provider.js';
import {minimaxOptions,minimaxPromptBudgetInfo} from '../minimax-provider.js';
import {naiConnectionProtocol,naiModelFormat,NAI_MODEL_IDS} from '../nai-relay.js';

const aliases={'qwen-json':'qwen','seedream-json':'seedream','minimax-json':'minimax','grok-json':'grok'};
const names={openai:'GPT Image / OpenAI 兼容',gemini:'Gemini',grok:'Grok',seedream:'Seedream',qwen:'Qwen',minimax:'MiniMax H3',
    legacy:'MiniMax Image 01',nai45:'NovelAI 4.5',nai5:'NovelAI 5',nai:'NovelAI',tags:'ComfyUI 标签',prose:'ComfyUI 自然语言'};
export function promptRoute(c={}){
    const model=c.imageModel||c.naiModel||'';
    const protocol=naiConnectionProtocol(c);
    let key=protocol;
    const mode=c.openaiReferenceMode;
    const knownQwen=Object.hasOwn(QWEN_PROVIDER.models,model);
    if(protocol==='openai')key=knownQwen?'qwen':Object.hasOwn(aliases,mode)?aliases[mode]:'openai';
    if(protocol==='nai'){
        const m=naiModelFormat(model)||naiModelFormat(c.naiModel);
        key=m===NAI_MODEL_IDS[0]?'nai45':m===NAI_MODEL_IDS[1]?'nai5':'nai';
    }
    if(protocol==='comfy')key=c.comfyPromptMode==='prose'?'prose':'tags';
    if(protocol==='minimax'&&minimaxOptions(model).supported&&!minimaxOptions(model).modern)key='legacy';
    return {key,name:names[key]||'生图',model,protocol,knownQwen};
}
const scalarLength=t=>{let n=0;for(const _ of t)n++;return n;};
export function measurePrompt(connection,value,hasImages=false){
    const {key,name,model,protocol,knownQwen}=promptRoute(connection);
    const text=typeof value==='string'?value:'';
    const chars=scalarLength(text);
    let charLimit=0,tokens=0,tokenLimit=0,size=chars,unit='字符';
    if(key==='qwen'&&(protocol==='qwen'||knownQwen)){
        const q=qwenPromptBudgetInfo(model,text);tokens=q.estimatedTokens;tokenLimit=q.limit;
    }else if(key==='minimax'||key==='legacy'){
        size=scalarLength(text.trim());
        charLimit=key==='legacy'?1500:32000;
        if(key==='minimax'&&!hasImages){
            const m=minimaxPromptBudgetInfo(text);tokens=m.estimatedTokens;tokenLimit=m.limit;
        }
    }else if(key==='seedream'){
        charLimit=64000;size=text.length;
        if(size!==chars)unit='UTF-16 单位';
    }
    const useChars=!!charLimit&&size>charLimit;
    const count=useChars||!tokenLimit?size:tokens,limit=useChars||!tokenLimit?charLimit:tokenLimit;
    if(tokenLimit&&!useChars)unit='Token';
    const over=limit?Math.max(0,count-limit):0;
    return {key,name,chars,size,charLimit,tokens,tokenLimit,count,limit,unit,over,estimated:unit==='Token'};
}
export function describeBudget(m){
    const tally=m.tokenLimit&&m.estimated?m.chars+' 字符 · 约 '+m.count+' / '+m.limit+' Token':
        m.count+(m.limit?' / '+m.limit:'')+' '+m.unit;
    return m.name+' · '+tally+(m.over?' · 超出'+(m.estimated?'约 ':' ')+m.over+' '+m.unit:'');
}
const restored=(obj,key,def)=>obj&&Object.hasOwn(obj,key)?String(obj[key]):String(def??'');
function wireText(body,overrides,protocol){
    if(typeof body?.get==='function')return restored(overrides,'positive',body.get('prompt'));
    if(typeof body?.prompt==='string')return restored(overrides,'positive',body.prompt);
    if(typeof body?.input==='string')return restored(overrides,'positive',body.input);
    const parts=[];
    const add=p=>{if(typeof p?.text==='string')parts.push(restored(overrides,'text:'+parts.length,p.text));};
    for(const row of body?.contents??[])for(const part of row.parts??[])add(part);
    if(Array.isArray(body?.input))for(const part of body.input)add(part);
    for(const row of body?.input?.messages??[])for(const part of row.content??[])add(part);
    // Gemini labels are independent text parts. No separator is sent.
    return parts.join(protocol==='gemini'?'':'\n');
}
export function measureRequest(connection,request,values){
    const body=request?.body??request;
    if(!body)return;
    const c={...connection,imageModel:body.model||request.model||connection?.imageModel};
    const {protocol}=promptRoute(c);
    if(protocol==='nai'||protocol==='comfy')return;
    // H3 edits have a character cap, but do not use the plain-text token
    // estimate. Test actual attachment data, never a UI checkbox alone.
    const images=!!(body.image?.length||body.image?.url||body.images?.length||body.subject_reference?.length||
        typeof body.get==='function'&&body.get('image'));
    return measurePrompt(c,wireText(body,values,protocol),images);
}
export function checkFinalPrompt(connection,request,values){
    const m=measureRequest(connection,request,values);
    if(m?.over)throw Object.assign(Error(describeBudget(m)+'。请精简重复描述，保留身份、动作和接触点。原文未截短，本次未提交。'),
        {code:'AVS_PROMPT_BUDGET',budget:m});
    return m;
}

// Live estimates share the exact same measurement path as the final check.
// NovelAI uses its existing weight-aware T5 panel. Each ComfyUI text node is
// measured separately, even when several nodes share an initial value.
export function showPromptBudget(card,entry,fields,inputs){
    const {request,connection}=entry;
    const {protocol}=promptRoute(connection);
    if(protocol==='nai'||!card?.ownerDocument?.createElement)return;
    const info=card.ownerDocument.createElement('div');
    info.className='studio-note';info.dataset.promptBudget='';info.setAttribute?.('aria-live','polite');
    const refresh=()=>{
        const values=Object.fromEntries(fields.map(f=>[f.key,inputs[f.key]?.value??f.value]));
        if(protocol==='comfy'){
            info.textContent='工作流文本长度 · '+fields.map(f=>f.label.replace(/^工作流 /,'')+' '+scalarLength(values[f.key])+' 字符').join(' ｜ ');
            return;
        }
        const m=measureRequest(connection,request,values);
        const a=request.promptFit;
        const note=a?.compact?' · 已用简版画法说明':'';
        const dedup=a?.duplicates?' · 已合并 '+a.duplicates+' 处重复描述':'';
        const changed=fields.some(f=>values[f.key]!==f.value);
        info.textContent=describeBudget(m)+(changed?' · 手动编辑':note+dedup);
        info.dataset.over=m.over?'true':'false';
        info.style.fontWeight=m.over?'bold':'';
    };
    for(const input of Object.values(inputs))input.addEventListener?.('input',refresh);
    card.append(info);refresh();
    return refresh;
}
