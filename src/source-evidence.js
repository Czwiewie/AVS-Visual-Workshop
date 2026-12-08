import {replyReader} from './reply-reading.js';
export const SOURCE_EVIDENCE_TYPES=Object.freeze({state:'状态参考',summary:'历史摘要'});
const copy=value=>JSON.parse(JSON.stringify(value));
const temporalKinds=new Set(['current','history','unspecified','future']);
const scopeKinds=new Set(['reply-end','whole-reply']);
const string=(value,label,max=160)=>{if(typeof value!=='string'||!value.trim()||value.length>max)throw Error(label+'不能为空，且不能超过'+max+'字。');return value.trim();};
export function sourceEvidenceFingerprint(source={}){let hash=2166136261;const raw=JSON.stringify([source.index??source.message_id??null,source.key??'',source.rawText??source.text??source.visualText??'',source.reading?.references??null,source.readingPolicy??'']);for(let i=0;i<raw.length;i++){hash^=raw.charCodeAt(i);hash=Math.imul(hash,16777619);}return 'avs-source-v1:'+raw.length+':'+(hash>>>0).toString(16);}

export function normalizeSourceEvidence(raw){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('辅助资料格式不完整。');
    if(!Object.hasOwn(SOURCE_EVIDENCE_TYPES,raw.type))throw Error('请选择状态参考或历史摘要。');
    const id=string(raw.id,'资料编号',200);
    if(['__proto__','prototype','constructor'].includes(id))throw Error('资料编号无效。');
    const temporal=raw.temporal??(raw.type==='summary'?'history':'unspecified');
    const scope=raw.scope??'reply-end';
    if(!temporalKinds.has(temporal)||!scopeKinds.has(scope))throw Error('辅助资料的时间或范围无效。');
    const messageId=raw.messageId===null||raw.messageId===undefined||raw.messageId===''?null:Number(raw.messageId);
    if(messageId!==null&&(!Number.isInteger(messageId)||messageId<0))throw Error('来源楼层须为非负整数，或留空待核对。');
    const start=raw.start===undefined?null:Number(raw.start),end=raw.end===undefined?null:Number(raw.end);
    if((start!==null&&(!Number.isInteger(start)||start<0))||(end!==null&&(!Number.isInteger(end)||end<0))||(start!==null&&end!==null&&start>end))throw Error('辅助资料正文位置无效。');
    return {id,type:raw.type,label:string(raw.label,'资料名称',200),text:string(raw.text,'资料内容',40000),
        sourceId:typeof raw.sourceId==='string'?raw.sourceId.slice(0,200):id,messageId,temporal,scope,start,end,
        enabled:raw.enabled===true,subject:typeof raw.subject==='string'?raw.subject.trim().slice(0,200):'',messageFingerprint:typeof raw.messageFingerprint==='string'?raw.messageFingerprint.slice(0,120):'',version:1};
}

export function externalEvidencePacket(records,source={},reader=replyReader){
    if(!Array.isArray(records)||records.length>80)throw Error('辅助资料一次最多80条。');
    const sourceIndex=Number.isInteger(source.index)?source.index:Number.isInteger(source.message_id)?source.message_id:null;
    const selected=source.passage??source.selection;
    const hasSelection=!!selected;
    const reading=source.reading??reader?.read?.(source.rawText??source.text??'');
    const selectedRawEnd=hasSelection&&reading?.spans?Math.max(-1,...reading.spans.filter(s=>s.start<selected.end&&s.end>selected.start).map(s=>s.rawEnd)):null;
    const adopted=[],receipt=[];
    for(const entry of records.map(normalizeSourceEvidence)){
        let reason='',usable=true;
        const read=reader.read(entry.text),clean=[read.narrative,...read.references.filter(row=>row.temporal!=='future').map(row=>row.text)].filter(Boolean).join('\n\n');
        if(!entry.enabled){reason='你没有启用这份资料';usable=false;}
        else if(!clean){reason='内容只有选项、计划或代码，不作为状态参考';usable=false;}
        else if(entry.temporal==='future'){reason='这是未来计划，不作已发生事实';usable=false;}
        else if(entry.messageId===null){reason='来源楼层未填写，时间待核对';usable=false;}
        else if(sourceIndex===null){reason='当前没有目标楼层，不自动套用历史状态';usable=false;}
        else if(entry.messageId>sourceIndex){reason='这份资料来自较晚楼层，不能倒灌';usable=false;}
        else if(entry.type==='state'&&entry.messageId!==sourceIndex){reason='状态来自其它楼层，不能当作本轮当前状态';usable=false;}
        else if(entry.type==='state'&&entry.messageFingerprint!==sourceEvidenceFingerprint(source)){reason='这份状态还未核对当前回复版本，请重新启用或编辑确认';usable=false;}
        else if(hasSelection&&entry.messageId===sourceIndex&&entry.scope!=='whole-reply'&&!(entry.end!==null&&selectedRawEnd!==null&&entry.end<=selectedRawEnd)){
            reason='这是回复末状态或摘要，不能覆盖同楼较早片段';usable=false;
        }else reason=entry.type==='summary'?'历史背景，不能单独证明当前出场或动作':'同楼辅助状态，仍须与正文核对';
        receipt.push({id:entry.id,label:entry.label,type:entry.type,messageId:entry.messageId,adopted:usable,reason});
        if(usable)adopted.push({...copy(entry),text:clean,authority:'reference-only',canEstablishPresence:false,canOverrideNarrative:false,
            timing:entry.type==='summary'?'historical-background':'verify-against-selected-passage',
            instruction:'仅作辅助资料；正文已经明确的变化优先。名单不代表在场，摘要不等于当前事件。'});
    }
    return {adopted,receipt};
}

export function parseSourceEvidenceImport(value,{uniqueId=()=>globalThis.crypto?.randomUUID?.()??'source-'+Date.now()}={}){
    const list=Array.isArray(value)?value:value?.records;
    if(!Array.isArray(list)||list.length>80)throw Error('辅助资料文件需要records列表，最多80条。');
    if(!Array.isArray(value)&&value.format!=='avs-source-evidence')throw Error('请选择AVS辅助资料JSON，或先把外部状态整理为records列表。');
    return list.map((row,index)=>normalizeSourceEvidence({...row,id:row.id||uniqueId()+'-'+index,enabled:false}));
}

// Read only explicit, known fields. These are candidates, never automatically
// enabled evidence, and arbitrary plugin metadata is not traversed or guessed.
export function discoverHostSourceEvidence(context,source={}){
    const found=[],index=Number.isInteger(source.index)?source.index:null;
    if(index===null)return found;
    for(let i=0;i<=Math.min(index,(context.chat??[]).length-1);i++){
        const value=context.chat[i]?.extra?.memory;
        if(typeof value==='string'&&value.trim())found.push(normalizeSourceEvidence({id:'st-memory:'+i,type:'summary',label:'酒馆摘要 · 第'+i+'楼',text:value,messageId:i,temporal:'history',sourceId:'message.extra.memory',enabled:false}));
    }
    const extra=context.chat?.[index]?.extra;
    for(const field of ['avs_visual_state','visual_state']){
        const raw=extra?.[field];if(!raw)continue;
        const text=typeof raw==='string'?raw:raw&&typeof raw==='object'&&!Array.isArray(raw)?JSON.stringify(raw):'';
        if(text.trim())found.push(normalizeSourceEvidence({id:'message-state:'+index+':'+field,type:'state',label:'视觉状态 · 第'+index+'楼',text,messageId:index,temporal:'current',scope:'reply-end',sourceId:'message.extra.'+field,enabled:false,messageFingerprint:sourceEvidenceFingerprint(source)}));
    }
    return found.slice(-80);
}
