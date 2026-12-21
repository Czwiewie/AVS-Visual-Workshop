// Request-local checks. Metadata stays outside the transport body, including
// for native multipart edits, workflow nodes and NovelAI relays.
import {provenFixes} from './scene-preflight.js';
const labels={count:'人数',identity:'人物发色和瞳色',figure:'人物身形归属',position:'站位与前后景',crop:'取景范围',angle:'机位',pose:'姿势',contact:'持物与接触',camera:'冲突景别'};
const bindingError=message=>Object.assign(Error(message+'。请核对参考图与人物编号，本次未提交。'),{code:'AVS_REFERENCE_SUBJECT'});
function textParts(body){
    if(typeof body?.get==='function')return [body.get('prompt')||''];
    if(typeof body?.prompt==='string')return [body.prompt];
    if(typeof body?.input==='string')return [body.input];
    const parts=[];
    for(const row of body?.contents??[])parts.push(...(row.parts||[]));
    if(Array.isArray(body?.input))parts.push(...body.input);
    for(const row of body?.input?.messages??[])parts.push(...(row.content||[]));
    return parts.filter(p=>typeof p?.text==='string').map(p=>p.text);
}
const get=(v,key,fallback)=>v&&Object.hasOwn(v,key)?String(v[key]):fallback;
function mappingStatus(request,values){
    const check=request?.frameCheck;
    if(!check?.bindings?.length)return {};
    const parts=textParts(request.body);
    const main=get(values,'positive',get(values,'text:0',parts[0]||''));
    const matches=[...main.matchAll(/(?:^|\n)(?:Character reference images|Reference images):[ \t]*([^\n.]+)/gi)];
    // Historical free-form plans need not enumerate all depicted people.
    // Only a shot with stable subject IDs defines a closed roster.
    if(check.legacy&&check.bindings.some(n=>n>check.subjects||!Number.isInteger(n)||n<1))
        return {notice:'旧方案的人物栏与附图编号不一致，请核对原来指定的人物'};
    for(let slot=1;slot<=check.bindings.length;slot++){
        const label=get(values,'text:'+slot,parts[slot]||'').trim().match(/^The preceding image is an identity reference for subject (\d+)\.?$/i);
        if(label&&(Number(label[1])<1||Number(label[1])>check.subjects))return {error:'参考图 '+slot+' 的说明指向不存在的人物 '+label[1]};
    }
    if(!matches.length)return {notice:'手改文本未保留原附图编号，请核对各图对应的人物'};
    const seen=new Map();
    for(const hit of matches.at(-1)[1].matchAll(/\bimage\s+(\d+)\s+depicts\s+subject\s+(\d+)\b/gi)){
        const slot=Number(hit[1]),person=Number(hit[2]);
        if(slot<1||slot>check.bindings.length)return {error:'人物参考图编号 '+slot+' 超出本次附图范围'};
        if(person<1||person>check.subjects)return {error:'参考图 '+slot+' 指向不存在的人物 '+person};
        if(seen.has(slot)&&seen.get(slot)!==person)return {error:'参考图 '+slot+' 同时指向两个人物'};
        seen.set(slot,person);
    }
    let reassigned=false;
    for(const [slot,person] of seen){
        const detail=get(values,'text:'+slot,parts[slot]||'').trim();
        const label=detail.match(/^The preceding image is an identity reference for subject (\d+)\.?$/i);
        if(label&&Number(label[1])!==person)return {error:'参考图 '+slot+' 的正文与附图说明指向不同人物'};
        if(person!==check.bindings[slot-1])reassigned=true;
    }
    if(seen.size!==check.bindings.length)return {notice:'人物附图编号不完整，请核对每张图的用途'};
    if(reassigned)return {notice:'已手动改变人物与附图的对应关系，请确认顺序'};
    return {};
}
export function assertBindings(request,values){
    const {error}=mappingStatus(request,values);
    if(error)throw bindingError(error);
}
export function attachFrameReview(request,plan,connection,refs){
    const subjects=plan.characters?.length||0;
    if(connection.imageProtocol!=='nai'&&plan.characters?.some(r=>r.frameShape))
        request.frameShapes=plan.characters.map(r=>r.frameShape?structuredClone(r.frameShape):null);
    const fixes=provenFixes(plan).filter(code=>Object.hasOwn(labels,code));
    const n=['comfy','nai'].includes(connection.imageProtocol)?0:request.referenceUsage?.characters||0;
    const ids=plan.characters?.map(r=>r.id)??[];
    const legacy=!plan.shot||ids.some(id=>!/^p[1-9]\d?$/.test(id))||new Set(ids).size!==ids.length;
    const bindings=refs.slice(0,n).map(({subject},i)=>{
        if(!legacy&&(!/^[1-9]\d*$/.test(String(subject))||Number(subject)>subjects))
            throw bindingError('参考图 '+(i+1)+' 没有对应的有效人物');
        return Number(subject);
    });
    // Keep only necessary UI context. Never store an image, archive or key.
    if(fixes.length||bindings.length||subjects>1||plan.shot&&subjects===1){
        request.frameCheck={version:1,subjects,fixes,...(bindings.length&&{bindings,legacy})};
        assertBindings(request);
    }
}
export function reviewState(request,fields,values){
    const check=request?.frameCheck;
    if(!check||check.version!==1||!Array.isArray(check.fixes))return '';
    const changes=fields.some(f=>get(values,f.key,f.value)!==f.value)||!!request.promptReview&&Object.keys(request.promptReview.originals||{}).length>0;
    const facts=check.fixes.map(code=>Object.hasOwn(labels,code)?labels[code]:'').filter(Boolean);
    const messages=[];
    if(facts.length&&!changes)messages.push('已自动校正'+facts.join('、'));
    const status=mappingStatus(request,values);
    if(status.error)messages.push(status.error+'，请修正后确认');
    else if(status.notice)messages.push(status.notice);
    if(changes){
        const positives=fields.filter(f=>f.key==='positive'||f.key.startsWith('text:')||f.key.startsWith('node:')&&f.required);
        for(const f of positives){
            const text=get(values,f.key,f.value);
            const terms=text.toLowerCase().split(/[\n.,，;；:：]/).map(s=>s.trim().replace(/[-_]+/g,' '));
            if(terms.some(s=>/^(?:full body|head to toe|full figure|全身)$/.test(s))&&
                terms.some(s=>/^(?:face only|face close up|headshot|waist up|feet out of frame|close up|脸部特写|半身)$/.test(s)))
                messages.push('手改文字同时要求全身和局部取景，请核对景别');
            if(check.subjects>1&&/(?:^|[,，;；\n]|Scene to illustrate: )\s*(?:solo|one person|single character|单人)\s*(?:[,，;；\n.]|$)/i.test(text)){
                messages.push('手改文字写了单人，原有 '+check.subjects+' 个人物栏');
            }
            const missing=[];
            for(const [,num] of f.value.matchAll(/(?:^|\n)Subject (\d+) in the scene\./g))
                if(!text.includes('Subject '+num+' in the scene.'))missing.push(num);
            if(missing.length)messages.push('手改文字缺少人物 '+missing.join('、')+' 的原分栏标记，请核对描述');
        }
    }
    return [...new Set(messages)].join('。');
}
export function showFrameCheck(card,entry,fields,inputs){
    if(!entry.request.frameCheck||!card?.ownerDocument?.createElement||entry.trial)return;
    const el=card.ownerDocument.createElement('p');
    el.className='studio-note';el.dataset.frameCheck='';el.setAttribute?.('aria-live','polite');
    const refresh=()=>{
        const v=Object.fromEntries(fields.map(f=>[f.key,inputs[f.key]?.value??f.value]));
        const text=reviewState(entry.request,fields,v);
        el.hidden=!text;el.textContent=text?'发送前检查 · '+text:'';
    };
    for(const input of Object.values(inputs))input.addEventListener?.('input',refresh);
    const first=card.querySelector?.('[data-review-field]')?.closest?.('label');
    if(first?.parentNode===card)card.insertBefore(el,first);
    else card.append(el);
    refresh();
}
