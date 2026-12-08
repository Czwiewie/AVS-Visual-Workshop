import {exportWorkshopArchive,parseWorkshopArchive,importWorkshopArchive} from './workshop-transfer.js';
import {validateLibraryRecords,libraryKey} from './library.js';
import {buildAssetSyncManifest,validateAssetSyncManifest,ASSET_SYNC_REPOSITORIES} from './asset-sync-manifest.js';

export const FULL_BACKUP_LIMIT=512*1024*1024;
const MAX_BLOB=64*1024*1024;
const forbidden=new Set(['__proto__','prototype','constructor']);
const secretName=/^(?:api[_-]?key|nai[_-]?key|vision[_-]?key|other[_-]?key|comfy[_-]?key|grok[_-]?key|gemini[_-]?key|qwen[_-]?key|seedream[_-]?key|minimax[_-]?key|access[_-]?token|refresh[_-]?token|token|password|authorization|cookie|headers|credentials?|secrets?)$/i;

/** Use for resource payloads, not IDB wrapper keys. No executable objects cross the boundary. */
export function portableResource(value,{sharing=false}={},path=[],budget={nodes:0}) {
    if(++budget.nodes>1000000||path.length>64)throw Error('资料过大或层级过深。');
    if(value===null||typeof value==='boolean')return value;
    if(typeof value==='number'){if(!Number.isFinite(value))throw Error('资料含有无效数值。');return value;}
    if(typeof value==='string')return value;
    if(value===undefined||typeof value==='function'||typeof value==='symbol')return undefined;
    if(value instanceof Blob)return value;
    if(Array.isArray(value))return value.map((item,index)=>portableResource(item,{sharing},[...path,String(index)],budget));
    if(!value||![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw Error('资料包含不支持的内容。');
    const out={};
    for(const [key,item] of Object.entries(value)){
        if(forbidden.has(key))throw Error('资料包含不允许的字段。');
        if(secretName.test(key)||(key==='key'&&/(?:connection|credential|auth|endpoint)/i.test(path.at(-1)??'')))continue;
        if(['queue','tasks','pendingTasks','runningJobs'].includes(key))continue;
        if(sharing&&['scope','sourceKey','chatId','cardKey','characterId','character_id','archiveId','userId','draftId','localComicLayout'].includes(key))continue;
        const next=portableResource(item,{sharing},[...path,key],budget);
        if(next!==undefined)out[key]=next;
        if(typeof out[key]==='string'&&/(?:url|base|endpoint)$/i.test(key)){
            try{const url=new URL(out[key]);url.username='';url.password='';for(const name of [...url.searchParams.keys()])if(secretName.test(name)||/^(?:key|auth)$/i.test(name))url.searchParams.delete(name);out[key]=url.href;}catch{}
        }
    }
    return out;
}

function base64(bytes){let out='';for(let i=0;i<bytes.length;i+=32768)out+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(out);}

export async function encodePortable(value,budget={bytes:0,nodes:0}) {
    if(++budget.nodes>1000000)throw Error('作品备份条目过多。');
    if(value instanceof Blob){
        if(value.size>MAX_BLOB)throw Error('单张原图超过64 MiB，请分开保存。');
        budget.bytes+=value.size;if(budget.bytes>FULL_BACKUP_LIMIT*0.74)throw Error('完整作品备份过大，请按项目分开导出。');
        return {avsBinary:1,type:value.type||'application/octet-stream',size:value.size,data:base64(new Uint8Array(await value.arrayBuffer()))};
    }
    if(Array.isArray(value)){const result=[];for(const item of value)result.push(await encodePortable(item,budget));return result;}
    if(value&&typeof value==='object'){
        const out={};for(const [key,item] of Object.entries(value))out[key]=await encodePortable(item,budget);return out;
    }
    return value;
}

export function decodePortable(value,budget={bytes:0,nodes:0},depth=0) {
    if(++budget.nodes>1000000||depth>64)throw Error('作品备份条目过多或层级过深。');
    if(value&&typeof value==='object'&&Object.hasOwn(value,'avsBinary')){
        if(value.avsBinary!==1||typeof value.type!=='string'||value.type.length>160||!Number.isInteger(value.size)||value.size<0||value.size>MAX_BLOB||typeof value.data!=='string'||value.data.length>Math.ceil(MAX_BLOB/3)*4||!/^[A-Za-z0-9+/]*={0,2}$/.test(value.data)||value.data.length%4===1)throw Error('备份里的原图格式无效。');
        let bytes;try{bytes=Uint8Array.from(atob(value.data),character=>character.charCodeAt(0));}catch{throw Error('备份原图无法读取。');}
        if(bytes.length!==value.size)throw Error('备份原图不完整。');
        budget.bytes+=bytes.length;if(budget.bytes>FULL_BACKUP_LIMIT*0.74)throw Error('作品备份过大。');
        return new Blob([bytes],{type:value.type});
    }
    if(Array.isArray(value))return value.map(item=>decodePortable(item,budget,depth+1));
    if(value&&typeof value==='object'){
        const out={};for(const [key,item] of Object.entries(value)){if(forbidden.has(key))throw Error('备份含有非法字段。');out[key]=decodePortable(item,budget,depth+1);}return out;
    }
    if(value!==null&&!['string','number','boolean'].includes(typeof value))throw Error('作品备份格式无效。');
    return value;
}

export async function exportFullWorkshopBackup({settings,library,extraResources={}}) {
    if(library.withExclusive)return library.withExclusive(raw=>exportFullWorkshopBackup({settings,library:raw,extraResources}));
    const configuration=JSON.parse(await (await exportWorkshopArchive(settings,library)).text());
    delete configuration.settings.queue;
    // Settings-only backup images also exist in identityImages. Keep one authoritative copy.
    configuration.images=[];
    const records=validateLibraryRecords(await library.exportRecords());
    const repositories=Object.fromEntries(ASSET_SYNC_REPOSITORIES.filter(name=>extraResources[name]).map(name=>[name,extraResources[name]]));
    const assetSync=await buildAssetSyncManifest(portableResource(records),portableResource(repositories));
    const archive={format:'avs-complete-workshop',version:1,createdAt:new Date().toISOString(),
        configuration,records:await encodePortable(portableResource(records)),
        extraResources:await encodePortable(portableResource(extraResources)),
        assetSync,
        notice:'含工坊作品、项目、参考原图和配置。不含正式角色档案、世界书、连接密钥或待执行队列。'};
    const blob=new Blob([JSON.stringify(archive)],{type:'application/json'});
    if(blob.size>FULL_BACKUP_LIMIT)throw Error('完整备份超过512 MiB，请按项目分开导出。');
    return blob;
}

export function parseFullWorkshopBackup(text) {
    if(typeof text!=='string'||new Blob([text]).size>FULL_BACKUP_LIMIT)throw Error('完整备份超过512 MiB。');
    let raw;try{raw=JSON.parse(text,(key,value)=>{if(forbidden.has(key))throw Error();return value;});}catch{throw Error('完整备份不是有效JSON。');}
    if(raw?.format!=='avs-complete-workshop'||raw.version!==1)throw Error('不是支持的完整作品备份。');
    const configuration=parseWorkshopArchive(JSON.stringify(raw.configuration));
    const records=validateLibraryRecords(portableResource(decodePortable(raw.records)));
    const extraResources=portableResource(decodePortable(raw.extraResources??{}));
    const summary={images:records.gallery?.length??0,comics:records.comicHistory?.length??0,
        comicProjects:records.comics?.length??0,posterProjects:records.posterProjects?.length??0,
        references:records.identityImages?.length??0,resources:records.resourceCatalog?.length??0,
        tombstones:records.changeLog?.length??0};
    return {format:raw.format,version:1,configuration,records,extraResources,summary,...(raw.assetSync?{assetSync:validateAssetSyncManifest(raw.assetSync)}:{})};
}

async function sameValue(left,right) {
    if(left===right)return true;
    if(left instanceof Blob||right instanceof Blob){
        if(!(left instanceof Blob)||!(right instanceof Blob)||left.size!==right.size||left.type!==right.type)return false;
        const a=new Uint8Array(await left.arrayBuffer()),b=new Uint8Array(await right.arrayBuffer());
        return a.every((byte,index)=>byte===b[index]);
    }
    if(!left||!right||typeof left!=='object'||typeof right!=='object'||Array.isArray(left)!==Array.isArray(right))return false;
    const a=Object.keys(left).sort(),b=Object.keys(right).sort();if(a.length!==b.length||a.some((key,index)=>key!==b[index]))return false;
    for(const key of a)if(!await sameValue(left[key],right[key]))return false;
    return true;
}

export async function completeBackupConflicts(library,records) {
    const current=await library.exportRecords(),conflicts=[];
    for(const [name,rows] of Object.entries(records)){
        if(name==='changeLog')continue;
        const existing=new Map((current[name]??[]).map(row=>[libraryKey(row.key),row.value]));
        for(const row of rows){
            const key=libraryKey(row.key);
            if(existing.has(key)&&!await sameValue(portableResource(existing.get(key)),row.value))conflicts.push({store:name,key:row.key});
        }
    }
    return conflicts;
}

/** Restore pixels/projects atomically first; configuration is a clearly separate commit. */
export async function restoreFullWorkshopBackup({archive,library,current,commit,mode='merge',uniqueId,restoreExtras=async()=>{},validateExtras=async()=>{},expectedRevision,onRecordsCommitted=()=>{},onExtrasCommitted=()=>{}}) {
    if(library.withExclusive)return library.withExclusive(raw=>restoreFullWorkshopBackup({archive,library:raw,current,commit,mode,uniqueId,restoreExtras,validateExtras,expectedRevision,onRecordsCommitted,onExtrasCommitted}));
    if(archive?.format!=='avs-complete-workshop')throw Error('请先读取完整作品备份。');
    const checkedRevision=expectedRevision??await library.revision?.();
    await validateExtras(archive.extraResources,{mode});
    if(mode==='merge'){
        const conflicts=await completeBackupConflicts(library,archive.records);
        if(conflicts.length)throw Object.assign(Error('有 '+conflicts.length+' 条同编号内容与本机不同，合并已停止。请先备份本机内容，再明确选择替换；现有作品没有改动。'),{backupConflict:true,conflicts});
    }
    const report=await library.importRecords(archive.records,{mode,expectedRevision:checkedRevision});
    onRecordsCommitted(report);
    let extrasCommitted=false,extraRestoreReceipt;
    try {
        extraRestoreReceipt=await restoreExtras(archive.extraResources,{mode});extrasCommitted=true;onExtrasCommitted(extraRestoreReceipt);
        // Complete backups preserve image IDs with their owning projects. The config importer
        // may remap IDs, so feed its actual reference images rather than silently dropping them.
        const refs=(archive.records.identityImages??[]).filter(row=>Array.isArray(row.key)&&row.key[0]==='style'&&row.value instanceof Blob).map(row=>({id:row.key[1],blob:row.value}));
        await importWorkshopArchive({archive:{...archive.configuration,images:refs},current,library,commit,mode,uniqueId});
        return {...report,...(typeof library.revision==='function'?{revision:await library.revision()}:{}),configurationRestored:true,extraResourcesRestored:true};
    } catch(error) {
        throw Object.assign(Error('作品与原图已恢复；配置或人物素材尚未完成：'+error.message+'。作品不会重复生图，可重新读取备份继续合并。'),{partialRestore:true,report,cause:error,extrasCommitted,extraRestoreReceipt:extraRestoreReceipt??error.extraRestoreReceipt,extraResourcesPartial:!!error.extraResourcesPartial});
    }
}
