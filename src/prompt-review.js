import {registerNaiArtistRequest,assertNaiArtist,isNaiArtistRequired} from './nai-artist-policy.js';
import {comfySlots,isComfySlotBound} from './comfyui.js';
import {requestPreview} from './task-presets.js';
import {createPromptCharacterReview} from './prompt-character-review.js';
import {imageReviewRoute} from './nai-endpoints.js';
import {renderGenerationUsage} from './generation-usage.js';
import {naiReviewInputValue,renderNaiPromptBudget,validateNaiBudgetArtist} from './nai-prompt-budget.js';

const nativePayload=body=>{
    const parameters=body?.parameters??body?.nai?.parameters;
    return parameters && typeof (body.input??body.prompt)==='string'?parameters:null;
};

// Adapters edit the final wire fields; no model runs after user approval.
export function requestPromptFields(request) {
    const body=request.body,fields=[];
    const field=(key,label,value,write,required=false,kind=key.includes('negative')?'negative':'positive')=>fields.push({key,label,value:String(value??''),write,required,kind});
    if(request.comfy){
        for(const slot of comfySlots(request.comfy.workflow.graph)){
            const kinds=['positive','negative'].filter(kind=>isComfySlotBound(slot,request.comfy.workflow[kind],kind));
            if(!kinds.length)continue;
            field('node:'+slot.id,'工作流 '+slot.node+' · '+slot.key,body.prompt[slot.node].inputs[slot.key],value=>{body.prompt[slot.node].inputs[slot.key]=value;},kinds.includes('positive'),kinds.includes('positive')?'positive':'negative');
        }
    }else if(typeof body?.get==='function'){
        if(body.has('prompt'))field('positive','正向提示词',body.get('prompt'),value=>{body.set('prompt',value);request.prompt=value;},true);
        if(body.has('negative_prompt'))field('negative','负向提示词',body.get('negative_prompt'),value=>body.set('negative_prompt',value));
    }else if(nativePayload(body)){
        const p=nativePayload(body);
        field('positive','全局正向提示词',body.input??body.prompt,value=>{if(Object.hasOwn(body,'input'))body.input=value;if(typeof body.prompt==='string')body.prompt=value;if(p.v4_prompt?.caption)p.v4_prompt.caption.base_caption=value;request.prompt=value;},true);
        field('negative','全局负向提示词',p.negative_prompt,value=>{p.negative_prompt=value;if(body.nai&&Object.hasOwn(body.nai,'negative_prompt'))body.nai.negative_prompt=value;if(p.v4_negative_prompt?.caption)p.v4_negative_prompt.caption.base_caption=value;});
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
export function applyReviewedPrompts(request,values,connection,style,receipt=request.promptReview){
    const fields=validateReviewedPrompts(request,values);
    const artist=style?.artist??connection?.artistString;
    if(artist&&isNaiArtistRequired(connection))assertNaiArtist(connection,artist);
    for(const f of fields)if(Object.hasOwn(values,f.key))f.write(String(values[f.key]));
    if(request.comfy){for(const kind of ['positive','negative'])request.comfy[kind]=[...new Set(comfySlots(request.comfy.workflow.graph).filter(s=>isComfySlotBound(s,request.comfy.workflow[kind],kind)).map(s=>request.body.prompt[s.node].inputs[s.key]))].join('\n');request.prompt=request.comfy.positive;}
    // Explicit user edits create a new, native-caption-consistent receipt.
    registerNaiArtistRequest(connection,request,style?.artist??connection.artistString);
    request.promptReview={version:2,confirmedAt:Date.now(),fields:Object.fromEntries(requestPromptFields(request).map(f=>[f.key,f.value])),
        fieldKinds:Object.fromEntries(requestPromptFields(request).map(f=>[f.key,f.kind])),
        parameters:requestParameterDetails(request),references:requestReferenceSummary(request)};
    for(const key of ['characterReferences','outfitReferences']){
        if(!Array.isArray(receipt?.[key]))continue;
        const matching=receipt[key].filter(row=>row&&Object.hasOwn(request.promptReview.fields,row.key)&&
            request.promptReview.fields[row.key]===receipt.fields?.[row.key]);
        if(matching.length)request.promptReview[key]=structuredClone(matching);
    }
    return request;
}
export function validateReviewedPrompts(request,values){
    if(!values||typeof values!=='object'||Array.isArray(values))throw Error('提示词编辑内容无效。');
    const fields=requestPromptFields(request),keys=new Set(fields.map(f=>f.key));
    if(Object.keys(values).some(key=>!keys.has(key)))throw Error('提示词字段已变化，请更新后重新审阅。');
    for(const f of fields){
        const value=Object.hasOwn(values,f.key)?values[f.key]:f.value;
        if(typeof value!=='string')throw Error(f.label+'须为文字。');
        if(request.mossLayout&&value!==f.value)throw Error('MOSS 布局由当前分镜与文字路径编译。请返回漫画修改后重新审阅。');
        if(f.required&&!value.trim())throw Error(f.label+'不能为空。');
        if(value.length>250000)throw Error(f.label+'过长，请整理后确认。');
        const capacity=request.promptCharacterLimits?.[f.key];
        if(Number.isInteger(capacity)&&capacity>0&&value.length>capacity)throw Error(f.label+'超过这条连接已登记的'+capacity+'字符上限，请修改后再确认。');
    }
    return fields;
}
/** Validate the whole batch before changing any request. */
export function applyReviewedPromptBatch(entries){
    for(const entry of entries){validateReviewedPrompts(entry.request,entry.values);const artist=entry.style?.artist??entry.connection?.artistString;if(artist&&isNaiArtistRequired(entry.connection))assertNaiArtist(entry.connection,artist);}
    for(const entry of entries){
        applyReviewedPrompts(entry.request,entry.values,entry.connection,entry.style);
        const review=entry.request.promptReview;
        const replaced=new Set([...(entry.characterReferences??[]),...(entry.outfitReferences??[])].map(row=>row.key));
        if(!replaced.size)continue;
        for(const key of ['characterReferences','outfitReferences']) {
            const current=[...(review[key]??[]).filter(row=>!replaced.has(row.key)),...structuredClone(entry[key]??[])];
            if(current.length)review[key]=current;
            else delete review[key];
        }
    }
    return entries.map(entry=>entry.request);
}
export function requestPromptSummary(request){return requestPromptFields(request).map(f=>f.label+'\n'+f.value).join('\n\n');}
export function requestPromptBudget(request,values={}){
    const fields=requestPromptFields(request).map(field=>{
        const value=Object.hasOwn(values,field.key)?String(values[field.key]):field.value;
        const capacity=request.promptCharacterLimits?.[field.key];
        return {key:field.key,label:field.label,characters:value.length,
            ...(Number.isInteger(capacity)&&capacity>0?{characterLimit:capacity,overLimit:value.length>capacity}:{})};
    });
    return {method:'字符计数；未进行模型分词',tokenCount:null,fields,totalCharacters:fields.reduce((sum,field)=>sum+field.characters,0),
        overLimit:fields.some(field=>field.overLimit===true),
        note:'字符数不能当作模型token数。没有可靠分词器时，不显示虚假的剩余额度，也不在确认后删改文本。'};
}
export function requestParameterSummary(request){
    const body=request.body,p=nativePayload(body);if(p)return '画幅 '+p.width+'×'+p.height+' · '+p.steps+' 步 · '+p.sampler+' · 引导 '+p.scale+' · 种子 '+p.seed;
    if(request.comfy)return '工作流：'+request.model+' · 种子 '+(request.comfy.seed??'由工作流决定');
    const size=typeof body?.get==='function'?body.get('size'):body?.size??body?.aspect_ratio;
    return size?'画幅：'+size:'画幅：按当前模型配置';
}
export function requestReferenceSummary(request){
    const usage=request.referenceUsage??{};
    const parts=[];
    if(request.styleImage||usage.style)parts.push('画风原图：将随本次请求发送');
    else parts.push('画风：使用文字或工作流中的设置');
    if(Number.isInteger(usage.characters))parts.push('人物参考原图：'+usage.characters+' 张');
    if(Array.isArray(usage.purposes))for(const ref of usage.purposes){const names={identity:'外貌',outfit:'服装',pose:'姿势'};parts.push('原图'+ref.image+'→人物'+ref.subject+'：'+(names[ref.purpose]??ref.purpose)+'参考');}
    if(request.inpaint)parts.push('局部修改：发送底图和修改区域');
    return parts.join('；');
}
/** Visible, redacted native options. Pixel payloads are represented by counts. */
export function requestParameterDetails(request){
    const body=request.body,p=nativePayload(body);
    const omit=new Set(['negative_prompt','v4_prompt','v4_negative_prompt','characterPrompts']);
    let details;
    if(p)details={model:request.model,parameters:Object.fromEntries(Object.entries(p).filter(([key])=>!omit.has(key)))};
    else if(typeof body?.entries==='function')details=Object.fromEntries([...body.entries()].filter(([key])=>!['prompt','negative_prompt'].includes(key)).map(([key,value])=>[key,typeof value==='string'?value:'[附件 · '+(value.type||'binary')+' · '+value.size+' 字节]']));
    else if(request.comfy){
        const reviewed=new Set(requestPromptFields(request).map(f=>f.key.slice(5)));
        details={model:request.model,workflow:Object.fromEntries(Object.entries(body.prompt??{}).map(([node,row])=>[node,{...row,inputs:Object.fromEntries(Object.entries(row.inputs??{}).map(([key,value])=>[key,reviewed.has(JSON.stringify([node,key]))?'[在上方提示词中编辑]':value]))}]))};
    }else details=Object.fromEntries(Object.entries(body??{}).filter(([key])=>!['prompt','negative_prompt','contents','input'].includes(key)));
    const images=/(?:^|_)(?:image|images|mask|reference_image|reference_images|reference_image_multiple|reference_image_data|reference_image_data_multiple)$/i;
    const scrub=value=>{
        if(Array.isArray(value))return value.map(scrub);
        if(!value||typeof value!=='object')return value;
        return Object.fromEntries(Object.entries(value).map(([key,item])=>{
            const graphLink=request.comfy&&Array.isArray(item)&&item.length===2&&typeof item[0]==='string'&&
                Number.isSafeInteger(item[1])&&item[1]>=0&&Object.hasOwn(body?.prompt??{},item[0]);
            return [key,images.test(key)&&!graphLink?'[图片数据 · '+(Array.isArray(item)?item.length+' 项':'已保留原图')+']':scrub(item)];
        }));
    };
    return requestPreview(scrub(details));
}
async function digest(host,data){if(host.crypto?.subtle)return[...new Uint8Array(await host.crypto.subtle.digest('SHA-256',data))].map(n=>n.toString(16).padStart(2,'0')).join('');let a=2166136261,b=2246822519;for(const v of new Uint8Array(data)){a=Math.imul(a^v,16777619);b=Math.imul(b^v,3266489917);}return data.byteLength+':'+(a>>>0).toString(16)+':'+(b>>>0).toString(16);}
async function signature(host,request,connection){
    const body=request.body;let value;
    if(typeof body?.entries==='function'){
        value=await Promise.all([...body.entries()].map(async([key,item])=>[key,typeof item==='string'?item:{type:item.type,size:item.size,hash:await digest(host,await item.arrayBuffer())} ]));
    }else value=body;
    const data=new TextEncoder().encode(JSON.stringify([imageReviewRoute(connection),request.path,request.model,value]));
    return digest(host,data);
}
function exportApprovedReviews(host,rows){
    const requests=rows.filter(row=>row.naiBudget?.exportBox.checked).map(({entry})=>({
        model:entry.request.model,...entry.request.promptReview,
    }));
    if(!requests.length)return;
    const link=host.document.createElement('a'),url=host.URL.createObjectURL(new Blob([JSON.stringify({
        format:'avs-reviewed-image-prompts',version:1,requests,
    },null,2)],{type:'application/json'}));
    link.href=url;link.download='AVS-已审阅生图请求.json';host.document.body.append(link);
    try{link.click();}
    finally{link.remove();host.setTimeout(()=>host.URL.revokeObjectURL(url),20000);}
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
                current.signal?.throwIfAborted();if(!current.valid())throw Error('资料变了，请返回更新这份提示词。你修改的文字会保留。');
                if(current.rows.some(row=>row.naiBudget?.pending()))throw Error('请先选择保留原稿或采纳整理，再确认生图。');
                // Validate every field before applying any batch member.
                const readEntries=()=>current.rows.map(row=>{
                    const characters=row.characterReview?.prepare();
                    const values=Object.fromEntries(row.fields.map(field=>[field.key,naiReviewInputValue(row.entry,field,
                        characters?.fields?.[field.key]??row.inputs[field.key].value)]));
                    return {...row.entry,values,
                        characterReferences:characters?.references,outfitReferences:characters?.outfitReferences,catalog:characters?.catalog};
                });
                const entries=readEntries(),catalogs=new Map();
                for(const {catalog,outfitReferences} of entries)if(catalog)
                    catalogs.set(catalog,[...(catalogs.get(catalog)??[]),...(outfitReferences??[])]);
                for(const [catalog,outfits] of catalogs)if(!await catalog.isCurrent(outfits))throw Error(
                    outfits.length?'角色或套装资料已改变，请重新检查并预览引用。':'角色资料已改变，请重新检查并预览角色引用。');
                current.signal?.throwIfAborted();
                if(!current.valid())throw Error('资料变了，请返回更新这份提示词。你修改的文字会保留。');
                if(catalogs.size){
                    const edited=readEntries();
                    if(edited.some((entry,i)=>entry.catalog!==entries[i].catalog||
                        JSON.stringify([entry.values,entry.characterReferences,entry.outfitReferences])!==
                        JSON.stringify([entries[i].values,entries[i].characterReferences,entries[i].outfitReferences])))
                        throw Error('检查期间提示词或引用选择已修改，请重新确认。');
                }
                for(const entry of entries)validateNaiBudgetArtist(entry,requestPromptFields(entry.request),entry.values);
                applyReviewedPromptBatch(entries);
                for(const row of current.rows)approvals.set(row.entry.request,{connection:row.entry.connection,digest:await signature(host,row.entry.request,row.entry.connection)});
                current.signal?.throwIfAborted();if(!current.valid())throw Error('审阅期间来源已改变，未提交生图。');
                exportApprovedReviews(host,current.rows);current.finish(true);
            }catch(error){dialog.querySelector('[data-review-error]').textContent=error.message;}
            finally{current.submitting=false;confirm.disabled=false;}
        };
    }
    async function approved(request,connection){const saved=approvals.get(request);return !!saved&&saved.digest===await signature(host,request,connection??saved.connection);}
    async function open(entries,{signal,title='审阅并确认生图',valid=()=>true,loadCharacterIndex}={}){
        if(active)throw Error('已有提示词正在审阅。');signal?.throwIfAborted();if(!valid())throw Error('创作来源已改变。');ensure();
        const content=dialog.querySelector('[data-review-content]');content.replaceChildren();dialog.querySelector('[data-review-title]').textContent=title;dialog.querySelector('[data-review-error]').textContent='';
        let characterIndex;
        const readCharacterIndex=(refresh)=>{
            if(refresh)characterIndex=undefined;
            return characterIndex??=(async()=>{
                try{
                    signal?.throwIfAborted();
                    if(!valid())throw Error('创作来源已改变，请更新提示词。');
                    const index=await loadCharacterIndex();
                    signal?.throwIfAborted();
                    if(!valid())throw Error('创作来源已改变，请更新提示词。');
                    return index;
                }catch(error){characterIndex=undefined;throw error;}
            })();
        };
        const rows=entries.map((entry,index)=>{
            const card=document.createElement('details');card.open=index===0;const summary=document.createElement('summary');summary.textContent=entry.label||'第 '+(index+1)+' 张 · '+entry.request.model;card.append(summary);
            const note=document.createElement('p');note.className='studio-note';note.textContent='模型：'+entry.request.model+' · '+requestReferenceSummary(entry.request)+(entry.style?.artist?' · 画师串：'+(entry.style.name||entry.style.artist.name||'已选画师串'):'')+(entry.note?'\n'+entry.note:'')+'\n'+requestParameterSummary(entry.request);card.append(note);
            const fields=requestPromptFields(entry.request),inputs={},draftKey=entry.draftId?JSON.stringify(['project',entry.draftId,entry.request.model]):JSON.stringify([entry.label,entry.request.model,fields.map(f=>[f.key,f.value])]);
            const previous=entry.request.mossLayout?undefined:drafts.get(draftKey),base=Object.fromEntries(fields.map(f=>[f.key,f.value]));
            const orphaned=Object.fromEntries(Object.entries(previous?.fields??{}).filter(([key,value])=>!Object.hasOwn(base,key)&&value!==previous.base[key]));
            const sourceChanged=previous&&JSON.stringify(previous.base)!==JSON.stringify(base);
            if(sourceChanged){const changed=document.createElement('p');changed.className='studio-note';changed.textContent='资料已更新。你手动改过的文字已保留，请核对后确认。';card.append(changed);}
            if(Object.keys(orphaned).length){const old=document.createElement('details'),oldTitle=document.createElement('summary'),oldText=document.createElement('textarea');oldTitle.textContent='保留的旧字段（本次不会自动发送）';oldText.readOnly=true;oldText.rows=5;oldText.value=Object.entries(orphaned).map(([key,value])=>key+'\n'+value).join('\n\n');old.append(oldTitle,oldText);card.append(old);}
            for(const f of fields){const label=document.createElement('label'),input=document.createElement('textarea');label.textContent=f.label;input.rows=f.required?8:3;input.value=previous&&Object.hasOwn(previous.fields,f.key)&&previous.fields[f.key]!==previous.base[f.key]?previous.fields[f.key]:f.value;input.readOnly=entry.request.mossLayout===true;input.dataset.reviewField=f.key;input.setAttribute('aria-label',(entry.label||'第 '+(index+1)+' 张')+' '+f.label);label.append(input);card.append(label);inputs[f.key]=input;}
            let naiBudget;
            const characterReview=loadCharacterIndex&&!entry.request.mossLayout?createPromptCharacterReview(document,fields,inputs,
                {loadIndex:readCharacterIndex,onChange:()=>naiBudget?.update()}):null;
            if(characterReview)card.append(characterReview.box);
            naiBudget=renderNaiPromptBudget(document,entry,fields,inputs,characterReview?.budgetFields);
            if(naiBudget)card.append(naiBudget.root);
            else {
                const budget=document.createElement('p');budget.className='studio-note';budget.dataset.reviewBudget='';
                const updateBudget=()=>{const report=requestPromptBudget(entry.request,Object.fromEntries(Object.entries(inputs).map(([key,node])=>[key,node.value])));budget.textContent='当前提示词共 '+report.totalCharacters+' 字符。'+report.method+'；字符数不等于模型token数。'+(report.overLimit?' 有字段超过这条连接已登记的长度，请修改。':'');};
                for(const input of Object.values(inputs))input.addEventListener('input',updateBudget);updateBudget();card.append(budget);
            }
            const options=document.createElement('details'),optionsTitle=document.createElement('summary'),optionsText=document.createElement('pre');optionsTitle.textContent='查看本次实际出图参数';optionsText.textContent=JSON.stringify(requestParameterDetails(entry.request),null,2);optionsText.style.whiteSpace='pre-wrap';optionsText.style.overflowWrap='anywhere';options.append(optionsTitle,optionsText);card.append(options);
            if(entry.request.promptRepair){const repair=document.createElement('details'),repairTitle=document.createElement('summary'),repairText=document.createElement('pre');repairTitle.textContent='查看这次自动精简（1次）';repairText.textContent=entry.request.promptRepair.note+'\n\n整理前：\n'+JSON.stringify(entry.request.promptRepair.originalPlan,null,2)+'\n\n整理后：\n'+JSON.stringify(entry.request.promptRepair.repairedPlan,null,2);repairText.style.whiteSpace='pre-wrap';repairText.style.overflowWrap='anywhere';repair.append(repairTitle,repairText);card.append(repair);}
            if(entry.request.revisionDiff){const diff=document.createElement('details'),diffTitle=document.createElement('summary'),diffText=document.createElement('pre');diffTitle.textContent='查看本次修改前后';diffText.textContent=JSON.stringify(entry.request.revisionDiff,null,2);diffText.style.whiteSpace='pre-wrap';diffText.style.overflowWrap='anywhere';diff.append(diffTitle,diffText);card.append(diff);}
            content.append(card);return{entry,fields,inputs,draftKey,base:{...previous?.base,...base},orphaned,characterReview,naiBudget};
        });
        const hints=entries.some(entry=>entry.request.mossLayout)?['MOSS JSON 按分镜、实际画布和所选文字路径冻结。修改请返回漫画。']:[title.includes('漫画')?'漫画文字由排字图层呈现。此处编辑画面提示词。':'',
            loadCharacterIndex?'人物外貌可用 {{角色:姓名或别名}} 或 {{角色ID:编号}}。套装可用 {{套装:角色ID|名称}} 或 {{套装ID:角色ID|套装ID}}。':''].filter(Boolean);
        if(hints.length){const help=document.createElement('p');help.className='studio-note';help.textContent=hints.join(' ');content.prepend(help);}
        content.prepend(renderGenerationUsage(document,entries));
        return new Promise((resolve,reject)=>{
            const stop=()=>active?.finish(false,signal?.reason);const current={rows,signal,valid,finish(ok,reason){if(active!==current)return;signal?.removeEventListener('abort',stop);for(const row of current.rows)drafts.set(row.draftKey,{base:row.base,fields:{...row.orphaned,...Object.fromEntries(Object.entries(row.inputs).map(([key,node])=>[key,node.value]))}});while(drafts.size>30)drafts.delete(drafts.keys().next().value);active=undefined;dialog.close();ok?resolve(entries):reject(reason instanceof Error?reason:cancelled());}};active=current;signal?.addEventListener('abort',stop,{once:true});dialog.showModal();
        });
    }
    return{open,approved,dispose(){active?.finish(false);dialog?.remove();dialog=undefined;}};
}
