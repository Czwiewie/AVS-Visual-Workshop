import {SHOT_ROLE_LIMITS} from './shots.js';
import {posterCharacter} from './poster.js';

export const PORTRAIT_REFERENCE_TYPES={expression:'表情与视线',pose:'姿势与动作',camera:'镜头与构图',environment:'环境与场景',lighting:'光影与色彩',outfit:'服饰与套装',accessories:'配饰与鞋袜',hair:'发型与妆容',materials:'材质与纹样',props:'物品与道具',style:'画风与笔触',composite:'综合／自由参考'};
export const PORTRAIT_COMPOSITIONS=Object.freeze({headshot:'头像','half-body':'半身','full-body':'全身',chibi:'Q版'});
const portraitFraming={headshot:'head and shoulders portrait',
    'half-body':'waist-up portrait, visible shoulders and upper torso',
    'full-body':'full body, head and footwear visible',
    chibi:'single chibi character with stylized proportions'};
export const PORTRAIT_FIELDS={camera:'镜头与构图',pose:'姿势与动作',expression:'表情与视线',lighting:'光影与色彩',environment:'环境与物品',styling:'本次造型与参考采用规则'};
export const PORTRAIT_PLAN_FIELDS={base:'场景提示词',framing:'景别',camera:'机位',layout:'构图',focus:'视觉重点',lighting:'光影',appearance:'人物外貌',outfit:'服装与配饰',pose:'姿势',expression:'表情',negative:'本次额外负向词'};
const text=(v,max,label)=>{
    const s=typeof v==='string'?v.trim():'';if(s.length>max)throw Error(label+'过长，请分项整理；内容未截断。');return s;
};
export function portraitDesign(raw={}) {
    const fields=Object.fromEntries(Object.keys(PORTRAIT_FIELDS).map(k=>[k,text(raw.fields?.[k],6000,PORTRAIT_FIELDS[k])]));
    return {version:2,manual:raw.manual===true,aspect:['portrait','landscape','square'].includes(raw.aspect)?raw.aspect:'portrait',
        ...(Object.hasOwn(PORTRAIT_COMPOSITIONS,raw.composition)?{composition:raw.composition}:{}),
        brief:text(raw.brief,16000,'海报要求'),fields,outfitId:typeof raw.outfitId==='string'?raw.outfitId:'',
        ...(raw.outfit?{outfit:structuredClone(raw.outfit)}:{}),
        ...(raw.promptOverrides?{promptOverrides:Object.fromEntries(Object.entries(raw.promptOverrides).filter(([key])=>Object.hasOwn(PORTRAIT_PLAN_FIELDS,key)).map(([key,value])=>[key,text(value,8000,'手动提示词')]))}:{})};
}
export function applyPortraitComposition(plan,composition){
    if(!Object.hasOwn(portraitFraming,composition))return plan;
    return {...plan,shot:{...plan.shot,framing:portraitFraming[composition]}};
}
export function portraitCharacter(character,outfit) {
    if(!outfit)return structuredClone(character);
    if(!Array.isArray(outfit.item_details)||!outfit.item_details.length)throw Error('这套历史衣橱没有完整物品明细，请重新读取或选择另一套。');
    return {...structuredClone(character),wardrobe:{outfitId:outfit.outfit_id,name:outfit.name,shootOnly:true},
        worn:outfit.item_details.map(item=>({id:item.item_id,slot:item.slot,name:item.name,design:structuredClone(item.design??{}),
            ...(item.members?{members:structuredClone(item.members)}:{}),source:'selected-wardrobe-for-this-shoot'}))};
}
export function portraitArchiveCharacter(summary,id){
    const character=posterCharacter(summary,id),profile=summary.selected;
    const groups=profile.visual59?.groups??profile.visual58?.groups??profile.v59?.groups??profile.v58?.groups??{};
    const facts={},literature={};
    for(const [group,fields]of Object.entries(groups))for(const [key,rec]of Object.entries(fields??{})){
        if(typeof rec?.fact==='string'&&rec.fact.trim())(facts[group]??={})[key]=rec.fact;
        if(typeof rec?.prose==='string'&&rec.prose.trim())(literature[group]??={})[key]=rec.prose;
    }
    return {...character,facts,literature,...(summary.workshopVisualBase&&structuredClone(summary.workshopVisualBase)),archiveItems:structuredClone(profile.ng_items??[]),
        archiveSource:{characterId:id,revision:summary.runtime?.revision,messageId:summary.runtime?.last_processed_message_id,activeHead:summary.runtime?.active_head}};
}

export function referenceSignature(ref) {
    // A compact revision fingerprint, not an authentication digest. Never send stroke arrays as cache keys to an LLM.
    const data=JSON.stringify([ref.id,ref.assetId,ref.type,ref.include,ref.exclude,ref.regions??[],ref.fileName,ref.bytes]);
    let a=0x811c9dc5,b=0x9e3779b9;for(let i=0;i<data.length;i++){a=Math.imul(a^data.charCodeAt(i),0x01000193);b=Math.imul(b^data.charCodeAt(i),0x85ebca6b);}
    return 'ref-v1:'+data.length+':'+(a>>>0).toString(16)+':'+(b>>>0).toString(16);
}
export function normalizeReferenceObservations(raw,refs) {
    if(!Array.isArray(raw?.references))throw Error('视觉模型未返回分项参考结果。');
    return refs.map(ref=>{
        const rows=raw.references.filter(r=>r?.id===ref.id);if(rows.length!==1)throw Error('参考图 '+ref.fileName+' 尚未得到唯一提取结果，请重试该批。');
        const row=rows[0];if(row.usable!==true)throw Error('参考图 '+ref.fileName+' 未能看清：'+text(row.reason,2000,'原因'));
        if(!row.features||Array.isArray(row.features)||typeof row.features!=='object')throw Error('参考图提取结果缺少可检查的内容。');
        const features=Object.fromEntries(Object.entries(row.features).map(([key,value])=>[text(key,100,'参考分类'),text(value,8000,'提取内容')]));
        if(!Object.values(features).some(Boolean))throw Error('参考图未提取到用户指定内容。');
        return {id:ref.id,signature:referenceSignature(ref),features,summary:text(row.summary,5000,'参考说明'),
            uncertainty:text(row.uncertainty,3000,'不确定内容')};
    });
}
export function composePortrait(fields) {
    const read=(key,max=280)=>text(fields?.[key],max,'海报 '+key);
    const appearance=read('appearance',1300);if(!appearance)throw Error('海报方案缺少人物外貌。');
    const plan={base:read('background',4000)||'One character in the user-designed scene',
        shot:{framing:read('framing')||'three-quarter character view',camera:read('camera'),layout:read('layout'),focus:read('focus')||'the selected character and the requested visual details',lighting:read('lighting')},
        characters:[{id:'p1',positive:appearance,outfit:read('outfit',SHOT_ROLE_LIMITS.outfit),pose:read('pose',SHOT_ROLE_LIMITS.pose),expression:read('expression'),side:'auto',depth:'midground',negative:''}],
        interactions:[],negative:'unrequested people, watermark, unwanted lettering',userDirected:true};
    return plan;
}
export function portraitPlanValues(plan) {
    const role=plan.characters[0];return {base:plan.base,...plan.shot,appearance:role.positive,outfit:role.outfit,pose:role.pose,expression:role.expression,negative:plan.negative};
}
export function editPortraitPlan(plan,values) {
    const result=composePortrait({appearance:values.appearance,outfit:values.outfit,pose:values.pose,expression:values.expression,
        background:values.base,...Object.fromEntries(['framing','camera','layout','focus','lighting'].map(k=>[k,values[k]]))});
    return {...result,negative:values.negative===undefined?plan.negative:text(values.negative,4000,'海报负向词')};
}
export function portraitDraftKey(scope,id){if(!scope||!id)throw Error('请先选择角色。');return JSON.stringify(['portrait',scope,id]);}
