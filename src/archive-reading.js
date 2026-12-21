import {drawingText,designIssue} from './illustration/design-details.js';
// Request-local V4.3.0 reader. Keep the original seventy-two records intact.
const list=x=>Array.isArray(x)?x:[];
const str=x=>typeof x==='string'?x.trim():'';
const empty=/^(?:未知|不详|参考不足|未确认|尚未确认|未提及|暂无|不明确|无法辨认|待补全|无资料|不适用|unknown|none|null|N\/A)(?:[。，、 ：]|$)/i;
const transient=/^(?:当前具体位置|当前活动|当前妆发与肌肤状态|当前衣饰呈现|面部表情与目光|身体动作与姿势|完整当前画面|具体场景及环境互动|人物整体印象)$/;
const active=x=>['worn','selected'].includes(x);
const wear=x=>x?.wearState??x?.wear_state;
const commands=/(?:提示词[:：]|(?:^|\s)(?:prose|fact|negative prompt|positive prompt)[:：]|输出格式|返回JSON|画师串|本项(?:应|需)|本字段|例如[:：]|比如说|假如|如果换|曾经|原先|平时会)/i;
const features=/身高|身量|高挑|臀|胯|沙漏|梨型|梨形|罩杯|眼|瞳|唇|睫|眉|妆|颊|鬓|发|辫|角|肤|指|肩|臂|背|腰|足|手|膝|踝|耳|尾|翼|面|领|胸|裙|袖|袜|鞋|跟|扣|环|玉|坠|穗|绣|花|纹|珠|纱|绸|缎|褶|纤维|金属|反光|光泽|透光|裙摆|边缘|握|倚|抬|靠|侧|转|望|垂|斜|卷|披|映|弧|卷|蓝|青|白|黑|银|绯/;
const opposite=[['白丝袜','黑丝袜'],['尖头','圆头'],['高跟','平底'],['细跟','粗跟'],['长发','短发'],['蓝瞳','红瞳'],['双马尾','单马尾']];
function conflicts(fact,s){
    const norm=t=>str(t).replace(/(?:颜色|色的|的|色|眼睛|虹膜|眸子|眼瞳|瞳孔|双眸)/g,w=>/眼|瞳|眸|虹/.test(w)?'瞳':'');
    const a=norm(fact),b=norm(s);
    return opposite.some(pair=>pair.some((x,i)=>a.includes(x)&&!a.includes(pair[1-i])&&b.includes(pair[1-i])));
}
export function visualClauses(text,fact,seen=new Set()){
    const parts=[];
    for(const clause of str(drawingText(text)).split(/[。；！？\n]+/u)){
        // End a comparison at its own clause so a later concrete detail survives.
        const tail=clause.match(/(?:仿佛|宛如|犹如|好似|恍若|像是|好像|如同|像(?=[一只把片颗朵条]))[^，,]*[，,](.+)$/u);
        const keepTail=tail&&/^(?:发束|鬓|发尾|发根|发梢|刘海|额角|眉尾|眼尾|唇|瞳|袖口|领口|腰侧|裙摆|袜面|袜口|鞋跟|鞋面|踝带|指尖|耳坠|胸链|手套)/u.test(tail[1].trim());
        if(keepTail&&!commands.test(clause)){
            const before=clause.slice(0,tail.index).replace(/[，,]+$/u,'');
            for(const part of [before,tail[1]]){const selected=visualClauses(part,fact,seen);if(selected)parts.push(selected);}
            continue;
        }
        const s=clause.split(/仿佛|宛如|犹如|好似|恍若|像是|好像|如同|像(?=[一只把片颗朵条])/u)[0].trim().replace(/[，、,:：]+$/u,'');
        if(!s||empty.test(s)||commands.test(s)||!features.test(s)||str(fact).includes(s)||seen.has(s)||conflicts(fact,s))continue;
        seen.add(s);parts.push(s);
    }
    return parts.join('。');
}
function oneItem(x,status,who,seen){
    const y=structuredClone(x);
    for(const key of ['design','name','description'])if(typeof y[key]==='string')y[key]=drawingText(y[key]);
    const details=y.designRecord?.visual434??y.design?.visual434;
    const issue=designIssue(y.slot,y.designRecord?.fact??y.design?.fact??y.name,details);
    for(const d of [y.designRecord,y.design]){
        if(!d||typeof d!=='object')continue;
        for(const k of ['fact','prose'])if(d[k])d[k]=drawingText(d[k]);
        if(d.visual434){
            if(Array.isArray(d.visual434.decorations))d.visual434.decorations=d.visual434.decorations.map(drawingText).filter(Boolean);
            // Diagnostics describe excluded alternatives, not visible features.
            delete d.visual434.issues;
        }
    }
    const d=y.designRecord??(typeof y.design==='object'?y.design:null);
    const fact=str(d?.fact)||str(y.design).split('；')[0]||'';
    if(issue||designIssue(y.slot,fact||y.name,d?.visual434))return {id:y.id??y.item_id,slot:y.slot,wearState:wear(y),designPending:true};
    if(active(status)){
        if(d?.prose){
            const t=visualClauses(d.prose,fact,seen);
            if(t)d.prose=t;else delete d.prose;
            if(typeof y.design==='string')y.design=[fact,t].filter(Boolean).join('；');
        }
        return y;
    }
    // Non-worn records retain evidence/status and local member positions, never a second positive outfit.
    const identity={};
    for(const k of ['id','item_id','slot','wearState','wear_state','owner_id','ownerId','condition','quantity'])if(y[k]!=null)identity[k]=y[k];
    if(['absent','conflict','elsewhere','uncertain','prior'].includes(status))return identity;
    identity.name=y.name;
    const members=list(y.memberRecords).length?y.memberRecords:list(y.members);
    identity.members=members.map(m=>{
        const side=str(m.label)||str(m.side)||str(m.member_label)||str(m.member_id);
        const worn=wear(m)==='worn'&&status==='partial'&&!(m.owner_id&&m.owner_id!==who)&&!(m.ownerId&&m.ownerId!==who)&&!/^(?:lost|destroyed|discarded|missing|deleted|已遗失|已销毁|已丢弃)$/i.test(m.condition||'');
        return {label:side,wearState:worn?'worn':'not_worn',...(!worn&&{location:str(m.location?.label)||str(m.location)})};
    });
    if(status==='off'){identity.location=str(y.location?.label)||str(y.location);return identity;}
    identity.visibleMembers=identity.members.filter(m=>m.wearState==='worn').map(m=>m.label).filter(Boolean);
    if(identity.visibleMembers.length&&fact){
        const design=fact.split(/[，；。\n]/u).filter(q=>!/(?:佩戴|戴着|挂在|穿着|一对|两只|双侧|双耳|双脚|左耳|右耳|耳畔|垂在)/.test(q)).join('，');
        if(design)identity.memberDesign=design;
    }
    return identity;
}
export function readForDrawing(out,p,row,source,crop){
    if(!row)return out;
    if(p?.archiveFormat!==72){
        // Legacy drafts use optional subsets and may not include a wardrobe ledger.
        // Limit filtering to descriptions, preserving the original order and schema.
        const legacy=structuredClone(out);
        for(const k of ['items','worn','archiveItems'])if(Array.isArray(legacy[k]))legacy[k]=legacy[k].map(it=>{
            if(!it||!['丝袜','高跟鞋','鞋履'].includes(it.slot))return it;
            return oneItem(it,'worn',p.id,new Set());
        });
        for(const k of ['facts','literature'])for(const group of ['clothing','accessories']){
            const data=legacy[k]?.[group];
            if(data)for(const [slot,value] of Object.entries(data)){
                if(designIssue(slot,value))delete data[slot];else data[slot]=drawingText(value);
            }
        }
        return legacy;
    }
    const record=structuredClone(out),seen=new Set(),held=row.entries.filter(e=>!active(e.status));
    const absent=new Set(held.map(e=>e.slot)),portrait=!source;
    const gear=['clothing','accessories'];
    for(const part of ['facts','literature']){
        const groups=record[part]||{};
        for(const [group,values] of Object.entries(groups)){
            if(!values||typeof values!=='object')continue;
            for(const [k,v] of Object.entries(values)){
                if(empty.test(str(v))||(portrait&&transient.test(k))||absent.has(k)||crop(k)||
                  (gear.includes(group)&&k!=='整体穿搭风格'&&!row.entries.some(e=>e.slot===k&&active(e.status)))){
                    delete values[k];continue;
                }
                if(typeof v==='string')values[k]=drawingText(v);
                if(gear.includes(group)&&designIssue(k,v)){delete values[k];continue;}
                if(part==='literature'){
                    const facts=record.facts?.[group]?.[k];
                    const visual=visualClauses(v,facts,seen);
                    if(visual)values[k]=visual;else delete values[k];
                }
            }
            if(!Object.keys(values).length)delete groups[group];
        }
    }
    const key=p.wardrobe?.shootOnly?'worn':Array.isArray(p.archiveItems)?'archiveItems':Array.isArray(p.items)?'items':'worn';
    const indices=new Map(row.entries.map(e=>[e.i,e]));
    if(Array.isArray(record[key]))record[key]=record[key].map((item,i)=>{
        const e=indices.get(i);
        if(!item||!e||crop(e.slot))return {outsideFrame:true};
        return oneItem(item,e.status,p.id,seen);
    });
    if(record.garmentState?.byIndex)record.garmentState.byIndex=record.garmentState.byIndex.map(([i,status])=>[i,record[key]?.[i]?.outsideFrame?'out_of_frame':status]);
    return record;
}
export const readerGuide=' AVS 72. Read each entry only for its archiveId. Literature supplies concrete surface, light, shape and movement cues, subordinate to facts. For a partial pair apply memberDesign only to visibleMembers. No positive tag for an unresolved side. Do not draw entries marked outsideFrame. A new panel re-establishes the viewpoint and local time. Keep side relative to the wearer even in reflections. Preserve the main hair arrangement, directional locks and their fasteners separately. Read visual434 values per item only. Keep trims at the named attachment, distinguish stocking edge from leg pattern and each shoe component from its neighbor. Denier is optional material evidence, never printed text. Ignore designPending details.';
