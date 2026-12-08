import {archiveScope} from './identity.js';
import {archivePeople,rawReplyFingerprint,readReplyMessage} from './scene.js';

const keyPrefix='avs-workshop-role-time-v1:';
const defaultScene=Object.freeze({id:'main',name:'主线'});
const kinds=new Set(['fixed','temporary','release']);
const blank=()=>({version:1,scenes:[defaultScene],bindings:[],records:[]});

function caption(value,limit,message) {
    const clean=typeof value==='string'?value.normalize('NFKC').trim():'';
    if(!clean||clean.length>limit)throw Error(message);
    return clean;
}

export function temporalRoleRoster(summary) {
    return [...new Map(archivePeople(summary).filter(row=>typeof row.id==='string'&&typeof row.name==='string')
        .map(row=>[row.id,row])).values()];
}

/** The original offsets are preserved by the same narrative parser used for creation. */
function replyVersion(ctx,scope,index) {
    if(!Number.isSafeInteger(index)||index<0)return;
    const message=ctx.chat?.[index];
    const reading=readReplyMessage(message,ctx);
    if(!reading.narrative)return;
    const reply=JSON.stringify([...JSON.parse(scope),index,message.swipe_id??0]);
    const fingerprint=rawReplyFingerprint(reply,message.mes,reading.policyKey);
    return {index,reply,fingerprint,reading};
}

function matchesVersion(record,source) {
    return !!source&&record.floor===source.index&&record.reply===source.reply&&record.fingerprint===source.fingerprint;
}

function currentTarget(ctx,source) {
    const scope=archiveScope(ctx);
    if(!scope)return;
    const current=replyVersion(ctx,scope,source?.index);
    if(!current||current.reply!==source.key||current.fingerprint!==source.rawReplyFingerprint||current.reading.narrative!==source.visualText||
        current.reading.policyKey!==source.readingPolicy)return;
    return {scope,current};
}

function readingRanges(reading,start,end) {
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>reading.narrative.length)return [];
    return reading.spans.flatMap(span=>{
        const from=Math.max(span.start,start),to=Math.min(span.end,end);
        if(from>=to)return [];
        return [{start:span.rawStart+from-span.start,end:span.rawStart+to-span.start}];
    });
}

function targetRanges(source,length) {
    if(source.passage)return (source.passage.ranges??[source.passage]).map(({start,end})=>({start,end,mode:'excerpt-start'}));
    return [{start:0,end:length,mode:'reply-end'}];
}

function bindingRange(row,length) {
    return {start:row.start??0,end:row.end??length};
}

function sceneAt(book,reply,{start,end}) {
    const candidates=book.bindings.filter(row=>matchesVersion(row,reply)).map(row=>({...row,...bindingRange(row,reply.reading.narrative.length)}));
    const chosen=candidates.filter(row=>row.start<=start&&row.end>=end).sort((a,b)=>(a.end-a.start)-(b.end-b.start))[0];
    if(!chosen)return;
    const conflict=candidates.some(row=>row.sceneId!==chosen.sceneId&&row.start<end&&row.end>start&&
        !(row.start<=chosen.start&&row.end>=chosen.end&&(row.start<chosen.start||row.end>chosen.end)));
    return conflict?undefined:chosen.sceneId;
}

function viewRecord(record,reading) {
    return {
        id:record.id,kind:record.kind,roleId:record.roleId,property:record.property,value:record.value,
        floor:record.floor,replyVersion:record.reply,evidenceVersion:record.fingerprint,
        narrativeRange:{start:record.start,end:record.end},originalRanges:readingRanges(reading,record.start,record.end),
        quote:reading.narrative.slice(record.start,record.end),
        appliesFrom:{floor:record.floor,afterOffset:record.end},
    };
}

function statesAt(records,index,offset) {
    const slots=new Map();
    for(const record of records) {
        if(record.floor===index&&record.narrativeRange.end>offset)break;
        const code=JSON.stringify([record.roleId,record.property]);
        const slot=slots.get(code)??{roleId:record.roleId,property:record.property};
        if(record.kind==='fixed')slot.fixed=record;
        if(record.kind==='temporary'){slot.temporary=record;delete slot.release;}
        if(record.kind==='release'){delete slot.temporary;slot.release=record;}
        slots.set(code,slot);
    }
    return [...slots.values()].map(slot=>({...slot,effective:slot.temporary??slot.fixed??null,
        timing:slot.temporary?'持续到同场景内有明确解除或新临时状态':slot.fixed?'持续到同场景内有新的固定变化':'解除已见，现有值缺少证据'}));
}

export function createRoleTemporalStore(host,{id=()=>host.crypto.randomUUID()}={}) {
    function read(scope) {
        const raw=host.localStorage.getItem(keyPrefix+scope);
        if(!raw)return blank();
        const value=JSON.parse(raw);
        if(value?.version!==1||!Array.isArray(value.scenes)||!Array.isArray(value.bindings)||!Array.isArray(value.records))
            throw Error('角色时点证据无法读取。请保留本地原记录。');
        return value;
    }
    function write(scope,value) {
        try{host.localStorage.setItem(keyPrefix+scope,JSON.stringify(value));}
        catch{throw Error('本地角色证据未保存，请检查浏览器存储。');}
    }
    function requireTarget(ctx,source) {
        const target=currentTarget(ctx,source);
        if(!target)throw Error('原聊天、楼层、回复版本或正文规则已改变，请重新打开证据预览。');
        return target;
    }
    function bind(ctx,source,sceneId,sceneName) {
        const {scope,current}=requireTarget(ctx,source),book=read(scope);
        if(sceneName!==undefined) {
            const name=caption(sceneName,80,'请填写不超过 80 字的独立场景名称。');
            if(book.scenes.some(row=>row.name===name))throw Error('已有同名场景。请选用原场景，或输入可区分的名称。');
            sceneId=id();book.scenes.push({id:sceneId,name});
        }
        if(sceneId&&!book.scenes.some(row=>row.id===sceneId))throw Error('该场景已不可用，请重新选择。');
        for(const {start,end} of targetRanges(source,current.reading.narrative.length)) {
            if(!readingRanges(current.reading,start,end).length)throw Error('正文选段已失效，请重新选择。');
            const index=book.bindings.findIndex(row=>{
                const range=bindingRange(row,current.reading.narrative.length);
                return matchesVersion(row,current)&&range.start===start&&range.end===end;
            });
            if(index!==-1)book.bindings.splice(index,1);
            book.bindings.push({sceneId:sceneId||'',floor:current.index,reply:current.reply,fingerprint:current.fingerprint,start,end});
        }
        write(scope,book);
    }
    function add(ctx,source,roles,input) {
        const {scope,current}=requireTarget(ctx,source),book=read(scope);
        if(!roles.some(role=>role.id===input.roleId))throw Error('请选择当前档案中的稳定角色 ID。');
        if(!kinds.has(input.kind))throw Error('请选择固定变化、临时持续或明确解除。');
        const {start,end}=input;
        if(!readingRanges(current.reading,start,end).length||!current.reading.narrative.slice(start,end).trim())
            throw Error('请在正文中选中能核对这项变化的原文。');
        if(!targetRanges(source,current.reading.narrative.length).some(range=>start>=range.start&&end<=range.end))
            throw Error('证据原文须完整位于一个当前选段内。');
        const sceneId=sceneAt(book,current,{start,end});
        if(!sceneId)throw Error('请先确认这段证据所属的场景。');
        const property=caption(input.property,72,'请填写不超过 72 字的状态项，例如发色或左手护具。');
        const value=input.kind==='release'?'':caption(input.value,240,'请填写不超过 240 字的已发生事实。');
        if(book.records.some(row=>matchesVersion(row,current)&&row.sceneId===sceneId&&row.roleId===input.roleId&&
            row.property===property&&row.end===end))throw Error('同一人物、状态项和结束位置已经记录，请先核对已有证据。');
        book.records.push({id:id(),sceneId,roleId:input.roleId,kind:input.kind,property,value,
            floor:current.index,reply:current.reply,fingerprint:current.fingerprint,start,end});
        write(scope,book);
    }
    function remove(ctx,source,recordId) {
        const {scope}=requireTarget(ctx,source),book=read(scope);
        book.records=book.records.filter(row=>row.id!==recordId);
        write(scope,book);
    }
    function inspect(ctx,source,roles) {
        const {scope,current}=requireTarget(ctx,source),book=read(scope);
        const frames=targetRanges(source,current.reading.narrative.length).map(range=>({...range,
            scene:book.scenes.find(row=>row.id===sceneAt(book,current,range))}));
        const scene=frames.every(frame=>frame.scene===frames[0].scene)?frames[0].scene:undefined;
        const relevantScenes=new Set(frames.map(frame=>frame.scene?.id).filter(Boolean));
        const liveFloors=new Map([[current.index,current]]),roleIds=new Set(roles.map(role=>role.id));
        const stale=[],valid=[];
        for(const row of book.records) {
            if(row.floor>current.index||row.floor!==current.index&&!relevantScenes.has(row.sceneId))continue;
            if(!liveFloors.has(row.floor))liveFloors.set(row.floor,replyVersion(ctx,scope,row.floor));
            const origin=liveFloors.get(row.floor);
            const reason=!matchesVersion(row,origin)?'原楼层或回复版本已失效':
                !roleIds.has(row.roleId)?'当前缺少该稳定角色的档案证据':
                sceneAt(book,origin,row)!==row.sceneId?'该回复场景已改变':'';
            if(reason){stale.push({id:row.id,roleId:row.roleId,floor:row.floor,property:row.property,reason});continue;}
            if(relevantScenes.has(row.sceneId)&&readingRanges(origin.reading,row.start,row.end).length)
                valid.push({...viewRecord(row,origin.reading),sceneId:row.sceneId});
        }
        valid.sort((a,b)=>a.floor-b.floor||a.narrativeRange.end-b.narrativeRange.end);
        const moments=frames.map(({start,end,mode,scene})=>{
            const evidence=scene?valid.filter(row=>row.sceneId===scene.id):[];
            const atOffset=mode==='reply-end'?end:start;
            return {floor:current.index,atOffset,untilOffset:end,mode,scene,
                state:statesAt(evidence,current.index,atOffset),
                ...(mode==='reply-end'&&{beforeReply:statesAt(evidence,current.index,start)}),
                changes:evidence.filter(row=>row.floor===current.index&&row.narrativeRange.start>=start&&row.narrativeRange.end<=end)};
        });
        return {scene,scenes:book.scenes,floor:current.index,replyVersion:current.reply,
            stale,available:valid,moments,hasRecords:book.records.length>0};
    }
    function forPrompt(ctx,source,roles) {
        const record=inspect(ctx,source,roles);
        if(!record.hasRecords)return;
        if(!record.moments.some(row=>row.scene))return {status:'scene-unconfirmed',floor:record.floor};
        return {status:!record.scene?'use-confirmed-segments-separately':
            record.moments.some(row=>row.state.length||row.changes.length)?'verified':'insufficient-evidence',
            scene:record.scene,floor:record.floor,replyVersion:record.replyVersion,moments:record.moments};
    }
    function exists(ctx){
        const scope=archiveScope(ctx);
        try{return !!scope&&read(scope).records.length>0;}
        catch{return false;}
    }
    return {bind,add,remove,inspect,forPrompt,exists};
}
