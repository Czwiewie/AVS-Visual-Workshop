import {registerNaiArtistRequest} from './nai-artist-policy.js';
import {comfySlots,isComfySlotBound} from './comfyui.js';

// Adapters edit the final wire fields; no model runs after user approval.
export function requestPromptFields(request) {
    const body=request.body,fields=[];
    const field=(key,label,value,write,required=false)=>fields.push({key,label,value:String(value??''),write,required});
    if(request.comfy){
        for(const slot of comfySlots(request.comfy.workflow.graph)){
            const kinds=['positive','negative'].filter(kind=>isComfySlotBound(slot,request.comfy.workflow[kind],kind));
            if(!kinds.length)continue;
            field('node:'+slot.id,'工作流 '+slot.node+' · '+slot.key,body.prompt[slot.node].inputs[slot.key],value=>{body.prompt[slot.node].inputs[slot.key]=value;},kinds.includes('positive'));
        }
    }else if(typeof body?.get==='function'){
        if(body.has('prompt'))field('positive','正向提示词',body.get('prompt'),value=>{body.set('prompt',value);request.prompt=value;},true);
        if(body.has('negative_prompt'))field('negative','负向提示词',body.get('negative_prompt'),value=>body.set('negative_prompt',value));
    }else if(body?.parameters && typeof body.input==='string'){
        const p=body.parameters;
        field('positive','全局正向提示词',body.input,value=>{body.input=value;if(typeof body.prompt==='string')body.prompt=value;if(p.v4_prompt?.caption)p.v4_prompt.caption.base_caption=value;request.prompt=value;},true);
        field('negative','全局负向提示词',p.negative_prompt,value=>{p.negative_prompt=value;if(p.v4_negative_prompt?.caption)p.v4_negative_prompt.caption.base_caption=value;});
        (p.characterPrompts??[]).forEach((role,i)=>{
            field('character:'+i,'人物 '+(i+1)+' · 正向',role.prompt,value=>{role.prompt=value;const c=p.v4_prompt?.caption?.char_captions?.[i];if(c)c.char_caption=value;});
            field('character-negative:'+i,'人物 '+(i+1)+' · 负向',role.uc,value=>{role.uc=value;const c=p.v4_negative_prompt?.caption?.char_captions?.[i];if(c)c.char_caption=value;});
        });
    }else{
        if(typeof body?.prompt==='string')field('positive','正向提示词',body.prompt,value=>{body.prompt=value;request.prompt=value;},true);
        else if(typeof body?.input==='string')field('positive','正向提示词',body.input,value=>{body.input=value;request.prompt=value;},true);
        else {
            const textParts=[];
            for(const row of body?.contents??[])for(const part of row.parts??[])if(typeof part.text==='string')textParts.push(part);
            if(Array.isArray(body?.input))for(const part of body.input)if(typeof part.text==='string')textParts.push(part);
            for(const row of body?.input?.messages??[])for(const part of row.content??[])if(typeof part.text==='string')textParts.push(part);
            textParts.forEach((part,i)=>field('text:'+i,'发送文本 '+(i+1),part.text,value=>{part.text=value;request.prompt=textParts.map(p=>p.text).join('\n');},i===0));
        }
        if(typeof body?.negative_prompt==='string')field('negative','负向提示词',body.negative_prompt,value=>{body.negative_prompt=value;});
        else if(typeof body?.parameters?.negative_prompt==='string')field('negative','负向提示词',body.parameters.negative_prompt,value=>{body.parameters.negative_prompt=value;});
    }
    if(!fields.length)throw Error('本线路没有可审阅的提示词字段，本轮未提交生图。');
    return fields;
}
export function applyReviewedPrompts(request,values,connection,style){
    const fields=requestPromptFields(request);
    for(const f of fields){if(!Object.hasOwn(values,f.key))continue;const value=String(values[f.key]);if(f.required&&!value.trim())throw Error(f.label+'不能为空。');if(value.length>250000)throw Error(f.label+'过长，请整理后确认。');}
    for(const f of fields)if(Object.hasOwn(values,f.key))f.write(String(values[f.key]));
    if(request.comfy){for(const kind of ['positive','negative'])request.comfy[kind]=[...new Set(comfySlots(request.comfy.workflow.graph).filter(s=>isComfySlotBound(s,request.comfy.workflow[kind],kind)).map(s=>request.body.prompt[s.node].inputs[s.key]))].join('\n');request.prompt=request.comfy.positive;}
    // Explicit user edits create a new, native-caption-consistent receipt.
    registerNaiArtistRequest(connection,request,style?.artist??connection.artistString);
    request.promptReview={version:1,confirmedAt:Date.now(),fields:Object.fromEntries(requestPromptFields(request).map(f=>[f.key,f.value]))};
    return request;
}
export function requestPromptSummary(request){return requestPromptFields(request).map(f=>f.label+'\n'+f.value).join('\n\n');}
export function requestParameterSummary(request){
    const body=request.body,p=body?.parameters;if(p&&typeof body.input==='string')return '画幅 '+p.width+'×'+p.height+' · '+p.steps+' 步 · '+p.sampler+' · 引导 '+p.scale+' · 种子 '+p.seed;
    if(request.comfy)return '工作流：'+request.model+' · 种子 '+(request.comfy.seed??'由工作流决定');
    const size=typeof body?.get==='function'?body.get('size'):body?.size??body?.aspect_ratio;
    return size?'画幅：'+size:'画幅：按当前模型配置';
}
async function digest(host,data){if(host.crypto?.subtle)return[...new Uint8Array(await host.crypto.subtle.digest('SHA-256',data))].map(n=>n.toString(16).padStart(2,'0')).join('');let a=2166136261,b=2246822519;for(const v of new Uint8Array(data)){a=Math.imul(a^v,16777619);b=Math.imul(b^v,3266489917);}return data.byteLength+':'+(a>>>0).toString(16)+':'+(b>>>0).toString(16);}
async function signature(host,request){
    const body=request.body;let value;
    if(typeof body?.entries==='function'){
        value=await Promise.all([...body.entries()].map(async([key,item])=>[key,typeof item==='string'?item:{type:item.type,size:item.size,hash:await digest(host,await item.arrayBuffer())} ]));
    }else value=body;
    const data=new TextEncoder().encode(JSON.stringify([request.path,request.model,value]));
    return digest(host,data);
}
export function createPromptReview(host){
    const {document}=host,approvals=new WeakMap(),drafts=new Map();let active,dialog;
    const cancelled=()=>Object.assign(new Error('提示词草稿已保留，未提交生图。'),{code:'PROMPT_REVIEW_CANCELLED'});
    function ensure(){
        if(dialog)return;dialog=document.createElement('dialog');dialog.className='studio-prompt-review';dialog.setAttribute('aria-label','出图前提示词审阅');
        dialog.innerHTML='<header><div><h2 data-review-title>确认生图提示词</h2><p>编辑下方实际发送文本，确认后开始生图。</p></div><button type="button" data-review-back aria-label="返回修改">×</button></header><div class="studio-review-scroll" data-review-content></div><p class="studio-review-error" data-review-error role="status"></p><footer><button type="button" data-review-cancel>返回修改 · 保留草稿</button><button type="button" class="studio-primary" data-review-confirm>确认并生成</button></footer>';
        document.body.append(dialog);dialog.querySelector('[data-review-back]').onclick=dialog.querySelector('[data-review-cancel]').onclick=()=>active?.finish(false);
        dialog.addEventListener('cancel',event=>{event.preventDefault();active?.finish(false);});
        dialog.querySelector('[data-review-confirm]').onclick=async()=>{
            const current=active;if(!current||current.submitting)return;current.submitting=true;
            const confirm=dialog.querySelector('[data-review-confirm]');confirm.disabled=true;
            try{
                current.signal?.throwIfAborted();if(!current.valid())throw Error('角色、正文或设置已改变，请重新编写并审阅。');
                // Validate every field before applying any batch member.
                for(const row of current.rows)for(const f of row.fields)if(f.required&&!row.inputs[f.key].value.trim())throw Error(f.label+'不能为空。');
                for(const row of current.rows){applyReviewedPrompts(row.entry.request,Object.fromEntries(Object.entries(row.inputs).map(([k,n])=>[k,n.value])),row.entry.connection,row.entry.style);approvals.set(row.entry.request,await signature(host,row.entry.request));}
                current.signal?.throwIfAborted();if(!current.valid())throw Error('审阅期间来源已改变，未提交生图。');current.finish(true);
            }catch(error){dialog.querySelector('[data-review-error]').textContent=error.message;}
            finally{current.submitting=false;confirm.disabled=false;}
        };
    }
    async function approved(request){return approvals.has(request)&&approvals.get(request)===await signature(host,request);}
    async function open(entries,{signal,title='审阅并确认生图',valid=()=>true}={}){
        if(active)throw Error('已有提示词正在审阅。');signal?.throwIfAborted();if(!valid())throw Error('创作来源已改变。');ensure();
        const content=dialog.querySelector('[data-review-content]');content.replaceChildren();dialog.querySelector('[data-review-title]').textContent=title;dialog.querySelector('[data-review-error]').textContent='';
        const rows=entries.map((entry,index)=>{
            const card=document.createElement('details');card.open=index===0;const summary=document.createElement('summary');summary.textContent=entry.label||'第 '+(index+1)+' 张 · '+entry.request.model;card.append(summary);
            const note=document.createElement('p');note.className='studio-note';note.textContent='模型：'+entry.request.model+' · '+(entry.request.styleImage?'发送画风原图':'画风采用文字或当前工作流')+' · 人物原图 '+(entry.request.referenceUsage?.characters??0)+' 张'+(entry.style?.artist?' · 画师串：'+(entry.style.name||entry.style.artist.name||'已选画师串'):'')+(entry.note?'\n'+entry.note:'')+'\n'+requestParameterSummary(entry.request);card.append(note);
            const fields=requestPromptFields(entry.request),inputs={},draftKey=JSON.stringify([entry.label,entry.request.model,fields.map(f=>[f.key,f.value])]);
            for(const f of fields){const label=document.createElement('label'),input=document.createElement('textarea');label.textContent=f.label;input.rows=f.required?8:3;input.value=drafts.get(draftKey)?.[f.key]??f.value;input.dataset.reviewField=f.key;input.setAttribute('aria-label',(entry.label||'第 '+(index+1)+' 张')+' '+f.label);label.append(input);card.append(label);inputs[f.key]=input;}
            content.append(card);return{entry,fields,inputs,draftKey};
        });
        const count=document.createElement('p');count.className='studio-note';count.textContent='本次确认 '+entries.length+' 个出图请求。'+(title.includes('漫画')?'漫画文字由排字图层呈现；此处编辑画面提示词。':'');content.prepend(count);
        return new Promise((resolve,reject)=>{
            const stop=()=>active?.finish(false,signal?.reason);const current={rows,signal,valid,finish(ok,reason){if(active!==current)return;signal?.removeEventListener('abort',stop);for(const row of current.rows)drafts.set(row.draftKey,Object.fromEntries(Object.entries(row.inputs).map(([key,node])=>[key,node.value])));while(drafts.size>30)drafts.delete(drafts.keys().next().value);active=undefined;dialog.close();ok?resolve(entries):reject(reason instanceof Error?reason:cancelled());}};active=current;signal?.addEventListener('abort',stop,{once:true});dialog.showModal();
        });
    }
    return{open,approved,dispose(){active?.finish(false);dialog?.remove();dialog=undefined;}};
}
