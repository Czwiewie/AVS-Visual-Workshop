import {workComicFingerprint} from './private-work-records.js';
import {sourceAt,withPassages} from './scene.js';
import {archiveScope} from './identity.js';

const id=value=>typeof value==='string'&&value.length<=240&&!/[\r\n]/.test(value)?value.trim():'';
const array=value=>Array.isArray(value)?value:[];
const versionOf=source=>workComicFingerprint(JSON.stringify([source.key,source.text,source.visualText,source.readingPolicy]));

// Only stores identifiers, offsets and a fingerprint. The passage is read again
// from the original chat when the user opens the source.
export function workFloor(source,scope){
    if(!scope||!Number.isSafeInteger(source?.index)||source.index<0)return;
    let key;
    try{key=JSON.parse(source.key);}catch{return;}
    if(!Array.isArray(key)||key.length!==5||JSON.stringify(key.slice(0,3))!==scope||key[3]!==source.index||!Number.isSafeInteger(key[4]))return;
    return {index:source.index,swipe:key[4],fingerprint:versionOf(source),
        ranges:(source.passage?.ranges??(source.passage?[source.passage]:[])).map(({start,end})=>({start,end}))};
}

export function workPeople(record){
    const people=new Map(),outfits=new Map();
    const put=(value,name,kind)=>{
        const key=id(value);if(!key)return;
        const prior=people.get(key);
        if(prior&&prior.kind!=='unverified')return;
        people.set(key,{id:key,name:id(name)||prior?.name||key,kind:kind==='archive'?'archive':kind==='workshop'?'workshop':'unverified'});
    };
    const outfit=(value,name,characterId)=>{
        const key=id(value);if(!key)return;
        outfits.set(JSON.stringify([id(characterId),key]),{id:key,name:id(name)||key,characterId:id(characterId)});
    };
    const readGeneration=row=>{
        if(!row)return;
        for(const role of array(row.creationIdentity?.roles)){
            put(role.characterId,role.name,role.identity?.kind);
            if(role.outfit)outfit(role.outfit.id,role.outfit.name,role.characterId);
            for(const ref of array(role.inlineOutfits))outfit(ref.id,ref.displayName,role.characterId);
        }
        for(const ref of array(row.promptReview?.characterReferences))
            put(ref.id,ref.displayName,['archive','archive-visual-alias'].includes(ref.source?.kind)?'archive':ref.source?.kind?'workshop':undefined);
        for(const ref of array(row.promptReview?.outfitReferences))outfit(ref.id,ref.displayName,ref.characterId);
        for(const role of array(row.requestPlan?.characters))put(role.archiveId||role.characterId,role.label||role.name);
        for(const role of array(row.originReceipt?.people))put(role.id,role.name,role.kind);
        for(const ref of array(row.originReceipt?.outfits))if(!outfits.has(JSON.stringify([id(ref.characterId),id(ref.id)])))outfit(ref.id,ref.name,ref.characterId);
    };
    put(record.poster?.id,record.poster?.name,'archive');
    put(record.archiveSnapshot?.id||record.archiveSnapshot?.character_id,record.archiveSnapshot?.name,'archive');
    put(record.characterId||record.character_id,record.characterName);
    readGeneration(record);
    for(const role of array(record.cast))put(role.archiveId||role.characterId,role.label||role.name);
    for(const panel of array(record.panels)){
        readGeneration(panel.generation);
        for(const role of array(panel.scene?.characters))put(role.archiveId||role.characterId,role.label||role.name);
    }
    const design=record.posterDesign??record.design??{};
    outfit(design.outfitId||design.outfit?.id||design.outfit?.outfit_id,design.outfit?.name||design.outfitName,record.poster?.id);
    return {people:[...people.values()],outfits:[...outfits.values()]};
}

export function workOriginReceipt(record,source,scope,{taskId,draftId}={}){
    const floor=workFloor(source,scope)??record.originReceipt?.floor;
    const {people,outfits}=workPeople(record);
    return {version:1,...(floor&&{floor}),...(id(taskId)&&{taskId:id(taskId)}),...(id(draftId)&&{draftId:id(draftId)}),
        people:people.map(({id,kind})=>({id,kind})),outfits:outfits.map(({id,characterId})=>({id,characterId})),
        ...(id(record.poster?.id)&&{posterId:id(record.poster.id)}),...(source?.key==='manual'&&{manual:true})};
}

export function safeWorkOrigin(raw){
    if(raw?.version!==1)return;
    const floor=raw.floor;
    if(floor&&(!Number.isSafeInteger(floor.index)||floor.index<0||!Number.isSafeInteger(floor.swipe)||floor.swipe<0||
        !/^[a-f\d]{16}$/.test(floor.fingerprint)||!Array.isArray(floor.ranges)||
        floor.ranges.some((r,i)=>!Number.isSafeInteger(r?.start)||!Number.isSafeInteger(r.end)||r.start<0||r.end<=r.start||i&&r.start<floor.ranges[i-1].end)))return;
    return {version:1,...(floor&&{floor:{index:floor.index,swipe:floor.swipe,fingerprint:floor.fingerprint,
        ranges:floor.ranges.map(({start,end})=>({start,end}))}}),
        ...Object.fromEntries(['taskId','draftId','posterId'].flatMap(key=>id(raw[key])?[[key,id(raw[key])]]:[])),
        ...(raw.manual===true&&{manual:true}),
        people:array(raw.people).filter(row=>id(row?.id)).map(row=>({id:id(row.id),kind:['archive','workshop'].includes(row.kind)?row.kind:'unverified'})),
        outfits:array(raw.outfits).filter(row=>id(row?.id)).map(row=>({id:id(row.id),characterId:id(row.characterId)}))};
}

export function readWorkPassage(record,scope,ctx){
    let sourceScope;
    try{
        const key=JSON.parse(record.source);
        if(Array.isArray(key)&&key.length===5)sourceScope=JSON.stringify(key.slice(0,3));
    }catch{/* Reader-created manual images have only the explicit chat scope. */}
    const owners=[record.scope,record.poster?.scope,sourceScope].filter(Boolean);
    if(!scope||scope!==archiveScope(ctx)||!owners.length||owners.some(value=>value!==scope))
        throw Error('请先切回这份作品所属的聊天。');
    const origin=safeWorkOrigin(record.originReceipt);
    if(record.originReceipt&&!origin)throw Error('作品的来源记录不完整，无法可靠回查。');
    const floor=origin?.floor;
    if(floor){
        const source=sourceAt(ctx,floor.index),key=JSON.parse(source.key);
        if(key[4]!==floor.swipe||versionOf(source)!==floor.fingerprint)throw Error('原回复版本或正文读取规则已变更，请切回原版本。');
        return floor.ranges.length?withPassages(source,floor.ranges.map(({start,end})=>({start,end,text:source.visualText.slice(start,end)}))):source;
    }
    if(record.source==='manual'||record.originReceipt?.manual)return {key:'manual',text:'',index:null};
    if(!Number.isSafeInteger(record.index)||record.index<0)throw Error('此作品没有保存可核对的正文楼层。');
    const source=sourceAt(ctx,record.index);
    if(source.key!==record.source||source.text!==record.text)throw Error('这份作品的原回复已切换或修改。');
    if(!record.passage)return source;
    return withPassages(source,record.passage.ranges??[record.passage]);
}
