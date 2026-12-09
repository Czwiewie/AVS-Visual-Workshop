import {createVisualResourceRepository,visualClone,visualText,visualId} from './visual-resource-store.js';
import {encodePortable,decodePortable,portableResource} from './full-backup.js';

export const CLOTHING_LIBRARY_FORMAT='avs-clothing-designs';
export const CLOTHING_COVER_LIMIT=2*1024*1024;
const coverTypes=new Set(['image/png','image/jpeg','image/webp']);
const recordFields=new Set(['id','version','name','description','tags','items','item_details','referenceIds','source','designOnly','display','designRevision','importReport','createdAt','updatedAt','revision']);
const sourceFields=new Set(['kind','characterId','outfitId','outfitVersion','referenceIds','referenceAssets','sourceId']);
const itemFields=new Set(['designId','slot','name','design','members']);
const INSTANCE_FIELDS=new Set(['id','item_id','member_id','owner','owner_id','legal_owner_id','legal_owner_name','character_id','holder_id','wearer_id','current_holder','wear_state','location','position','condition','worn_by']);
function designCopy(raw){
    const copy=visualClone(raw);for(const key of INSTANCE_FIELDS)delete copy[key];
    if(Array.isArray(copy.members))copy.members=copy.members.map(designCopy);
    return copy;
}
function readCover(value){
    if(!coverTypes.has(value?.type)||!Number.isInteger(value.size)||value.size<1||value.size>CLOTHING_COVER_LIMIT||
        typeof value.data!=='string'||value.data.length>Math.ceil(CLOTHING_COVER_LIMIT/3)*4)throw Error('封面须为 2 MiB 以内的 PNG、JPEG 或 WebP 原图。');
    const blob=decodePortable({avsBinary:1,type:value.type,size:value.size,data:value.data});
    if(!(blob instanceof Blob))throw Error('封面原图不完整。');
    const head=atob(value.data.slice(0,16));
    if(!(value.type==='image/png'?head.startsWith('\x89PNG\r\n\x1a\n'):value.type==='image/jpeg'?head.startsWith('\xff\xd8\xff'):
        head.startsWith('RIFF')&&head.slice(8,12)==='WEBP'))throw Error('封面内容与图片格式不符。');
    return blob;
}
export async function packClothingCover(file) {
    if(!coverTypes.has(file?.type)||file.size<1||file.size>CLOTHING_COVER_LIMIT)throw Error('封面须为 2 MiB 以内的 PNG、JPEG 或 WebP 原图。');
    const {type,size,data}=await encodePortable(file),packed={type,size,data};
    readCover(packed);
    return packed;
}
export const clothingCoverBlob=readCover;
function normalizeDisplay(raw){
    if(!raw)return undefined;
    if(!['none','original','person'].includes(raw.mode)||!['contain','cover'].includes(raw.fit))throw Error('服装展示格式不正确。');
    const {mode,fit}=raw;
    let original,person;
    if(raw.original){
        readCover(raw.original);
        const {type,size,data}=raw.original;
        original={type,size,data};
    }
    if(raw.person){
        const {kind,id,name}=raw.person;
        if(!['archive','identity'].includes(kind))throw Error('展示人物类别不正确。');
        person={kind,id:visualId(id,'展示人物编号'),name:visualText(name,{required:true,label:'展示人物名称',max:200})};
    }
    if(mode==='original'&&!original||mode==='person'&&!person)throw Error('请先选择封面原图或展示人物。');
    return {mode,fit,...(original?{original}:{}),...(person?{person}:{})};
}
function foreignFields(raw){
    const paths=[];
    const scan=(value,allowed,prefix)=>{
        for(const key of Object.keys(value??{}))if(!allowed.has(key))paths.push(prefix+key);
    };
    scan(raw,recordFields,'');
    scan(raw.source,sourceFields,'source.');
    scan(raw.display,new Set(['mode','fit','original','person']),'display.');
    const scanItems=(items,prefix)=>{
        if(!Array.isArray(items))return;
        for(const [index,item] of items.entries()){
            const at=prefix+'['+(index+1)+'].';
            scan(item,itemFields,at);
            if(item?.design&&typeof item.design==='object')scan(item.design,new Set(['fact','prose']),at+'design.');
            scanItems(item?.members,at+'members');
        }
    };
    scanItems(raw.items??raw.item_details,'items');
    return paths;
}
function mappedImportItems(items){
    if(!Array.isArray(items))return items;
    return items.map(item=>{
        if(!item||typeof item!=='object'||Array.isArray(item))throw Error('服装明细格式不正确。');
        const {designId,slot,name,design,members}=item;
        const text=design&&typeof design==='object'&&!Array.isArray(design)?{fact:design.fact,prose:design.prose}:design;
        return {designId,slot,name,design:text,...(Array.isArray(members)?{members:mappedImportItems(members)}:{})};
    });
}
function normalize(raw){
    if(raw.items!==undefined&&!Array.isArray(raw.items))throw Error('服装明细需要使用列表。');
    if(raw.tags!==undefined&&(!Array.isArray(raw.tags)||raw.tags.some(value=>typeof value!=='string')))throw Error('服装分类标签需要使用文字列表。');
    if(raw.referenceIds!==undefined&&(!Array.isArray(raw.referenceIds)||raw.referenceIds.some(value=>typeof value!=='string')))throw Error('服装参考图编号列表不正确。');
    const items=Array.isArray(raw.items)?raw.items:Array.isArray(raw.item_details)?raw.item_details:[];
    if(items.length>120)throw Error('一套服装最多保存120件物品，请分套整理。');
    const normalized=items.map((item,index)=>{
        if(!item||typeof item!=='object')throw Error('第'+(index+1)+'件服装格式不正确。');
        if(item.design!==undefined&&typeof item.design!=='string'&&(!item.design||Array.isArray(item.design)||typeof item.design!=='object'||['fact','prose'].some(key=>item.design[key]!==undefined&&typeof item.design[key]!=='string')))throw Error('第'+(index+1)+'件服装的设计描写格式不正确。');
        const copy=designCopy(item);
        return {...copy,designId:visualText(item.designId,{max:240})||'design-'+(index+1),
            slot:visualText(item.slot,{label:'物品类别',required:true,max:100}),name:visualText(item.name,{label:'物品名称',max:200}),
            design:typeof item.design==='string'?{fact:visualText(item.design,{label:'服装描写',max:64000}),prose:''}:
                {fact:visualText(item.design?.fact,{label:'服装事实',max:64000}),prose:visualText(item.design?.prose,{label:'服装描写',max:64000})}};
    });
    const display=normalizeDisplay(raw.display);
    const importReport=Array.isArray(raw.importReport)?raw.importReport.map(value=>visualText(value,{max:1024,label:'导入字段路径'})).filter(Boolean):undefined;
    const designRevision=Number.isSafeInteger(raw.designRevision)&&raw.designRevision>0?raw.designRevision:undefined;
    return {id:raw.id,version:1,name:visualText(raw.name,{label:'套装名称',required:true,max:200}),
        description:visualText(raw.description,{label:'套装说明',max:64000}),tags:[...new Set((raw.tags??[]).map(v=>visualText(v,{label:'服装标签',max:100})).filter(Boolean))],
        items:normalized,referenceIds:[...new Set((raw.referenceIds??[]).map(v=>visualId(v,'参考图编号')))],
        source:raw.source?visualClone(raw.source):{kind:'user-design'},designOnly:true,
        ...(display?{display}:{}),...(importReport?.length?{importReport}:{}),...(designRevision?{designRevision}:{})};
}
export function createWardrobeLibrary(host,options={}){
    const repo=createVisualResourceRepository(host,{namespace:'clothing-designs',normalize,...options});
    async function fromArchiveOutfit(outfit,{characterId,name}={}){
        if(!Array.isArray(outfit?.item_details)||!outfit.item_details.length)throw Error('这套历史衣橱缺少物品明细，请先重新读取。');
        return repo.save({name:name??outfit.name??'服装设计',description:'从角色已有服装保存的设计副本。',items:outfit.item_details.map(designCopy),source:{kind:'archive-outfit-copy',characterId:visualText(characterId,{max:240}),outfitId:outfit.outfit_id??'',outfitVersion:outfit.version??outfit.revision??0}});
    }
    async function forCharacter(id,characterId){
        const row=await repo.get(id);if(!row)throw Error('找不到这套公共服装。');
        const revision=row.designRevision??row.revision;
        return {outfit_id:'library:'+row.id+':'+revision,name:row.name,source:{kind:'clothing-design',id:row.id,revision},
            character_id:visualId(characterId,'目标角色编号'),shootOnly:true,designOnly:true,
            item_details:row.items.map((item,index)=>({...visualClone(item),item_id:'shoot:'+row.id+':'+index,
                source_design_id:row.id,wear_state:'worn',owner_scope:'this-project-only'}))};
    }
    async function save(input,options){
        const prior=input.id?await repo.get(input.id):undefined;
        const designRevision=(prior?.designRevision??prior?.revision??0)+1;
        return repo.save({...input,designRevision},options);
    }
    async function saveDisplay(id,display,{expectedRevision}={}){
        const row=await repo.get(id);
        if(!row)throw Error('找不到这套公共服装。');
        return repo.save({...row,revision:expectedRevision??row.revision,designRevision:row.designRevision??row.revision,display});
    }
    function exportPackage(records){
        return {format:CLOTHING_LIBRARY_FORMAT,version:1,records:records.map(r=>{
            const out=visualClone(r);
            delete out.revision;delete out.createdAt;delete out.updatedAt;delete out.designRevision;
            if(out.display){delete out.display.person;if(out.display.mode==='person')out.display.mode=out.display.original?'original':'none';}
            return portableResource(out,{sharing:true});
        })};
    }
    const prepared=new WeakMap(),nameKey=name=>name.normalize('NFKC').toLowerCase();
    async function prepareImport(raw){
        if(raw?.format!==CLOTHING_LIBRARY_FORMAT||raw.version!==1||!Array.isArray(raw.records))throw Error('请选择AVS公共服装设计包。');
        if(raw.records.length>500)throw Error('一次最多导入500套服装，请分批导入。');
        if(!raw.records.length)throw Error('服装设计包没有可导入的套装。');
        const existing=await repo.list();
        const candidates=portableResource(raw.records).map((r,index)=>{
            if(!r||typeof r!=='object'||Array.isArray(r))throw Error('第'+(index+1)+'套服装格式不正确。');
            const importReport=[...new Set([...(Array.isArray(r.importReport)?r.importReport:[]),...foreignFields(r)])];
            const mapped=normalize({name:r.name,description:r.description,tags:r.tags,items:mappedImportItems(r.items??r.item_details),importReport,
                source:{kind:'clothing-package',sourceId:visualText(r.id,{max:240})},
                ...(r.display?{display:{...r.display,mode:r.display.mode==='person'?(r.display.original?'original':'none'):r.display.mode,person:undefined}}:{})});
            const sameName=existing.filter(row=>nameKey(row.name)===nameKey(mapped.name)).map(({id,revision})=>({id,revision}));
            return {mapped,sameName,detachedPerson:!!r.display?.person,detachedReference:!!(r.referenceIds?.length||r.source?.referenceAssets?.length)};
        });
        const plan={rows:candidates.map(({mapped,sameName,detachedPerson,detachedReference})=>visualClone({
            name:mapped.name,sourceId:mapped.source.sourceId,items:mapped.items.map(({slot,name})=>({slot,name})),
            cover:mapped.display?.original??null,unknownFields:mapped.importReport??[],sameName:sameName.length,detachedPerson,detachedReference
        }))};
        prepared.set(plan,candidates);
        return plan;
    }
    async function applyPreparedImport(plan,{conflict='copy'}={}){
        const candidates=prepared.get(plan);
        if(!candidates)throw Error('请重新预览要导入的服装包。');
        if(!['copy','skip','replace'].includes(conflict))throw Error('请选择有效的同名处理方式。');
        const existing=await repo.list(),changes=[],newNames=new Set();
        for(const {mapped,sameName} of candidates){
            const matches=existing.filter(row=>nameKey(row.name)===nameKey(mapped.name));
            if(conflict!=='copy'&&JSON.stringify(matches.map(({id,revision})=>({id,revision})))!==JSON.stringify(sameName))
                throw Error('同名套装已变化，请重新预览。');
            const key=nameKey(mapped.name);
            if(conflict==='skip'&&(matches.length||newNames.has(key)))continue;
            if(conflict==='replace'&&matches.length){
                const [row]=matches;
                if(matches.length>1||changes.some(change=>change.id===row.id))throw Error('同名套装不唯一，请改用另存或跳过。');
                changes.push({...mapped,id:row.id,revision:row.revision,designRevision:(row.designRevision??row.revision)+1});
            }else {
                if(conflict==='replace'&&newNames.has(key))throw Error('文件内套装同名，请改用另存或跳过。');
                changes.push(mapped);newNames.add(key);
            }
        }
        const saved=changes.length?await repo.saveMany(changes):[];
        prepared.delete(plan);
        return saved;
    }
    async function importPackage(raw){return applyPreparedImport(await prepareImport(raw));}
    return {...repo,save,saveDisplay,fromArchiveOutfit,forCharacter,exportPackage,prepareImport,applyPreparedImport,importPackage};
}
