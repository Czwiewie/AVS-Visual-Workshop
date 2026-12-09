import {LIBRARY_STORES,libraryKey} from './library.js';

export const ASSET_SYNC_STATE_ID='avs-asset-sync-state:v1';
export const ASSET_SYNC_REPOSITORIES=['identities','wardrobe','references','archiveCandidates'];
const hex=/^[a-f0-9]{64}$/;
const ignored=new Set(['revision','storageRevision','updatedAt']);
const clone=value=>structuredClone(value);
export const assetEntityId=(domain,store,key)=>JSON.stringify([domain,store,key]);

async function canonical(value,crypto,top=true){
    if(value instanceof Blob)return ['blob',value.type||'application/octet-stream',value.size,await assetContentHash(new Uint8Array(await value.arrayBuffer()),{crypto,binary:true})];
    if(value instanceof Uint8Array)return ['bytes',[...value]];
    if(value===null)return ['null'];
    if(Array.isArray(value)){const rows=[];for(const item of value)rows.push(await canonical(item,crypto,false));return ['array',rows];}
    if(value&&typeof value==='object'){const rows=[];for(const key of Object.keys(value).sort()){if(top&&ignored.has(key))continue;rows.push([key,await canonical(value[key],crypto,false)]);}return ['object',rows];}
    return [typeof value,value];
}
export async function assetContentHash(value,{crypto=globalThis.crypto,binary=false,exact=false}={}){
    if(!crypto?.subtle?.digest)throw Error('当前浏览器不能核对资产SHA-256；本次没有合并。');
    const bytes=binary?value:new TextEncoder().encode(JSON.stringify(await canonical(value,crypto,!exact)));
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');
}

export function assetSyncCheckpoint(records){
    return records?.changeLog?.find(row=>row.key===ASSET_SYNC_STATE_ID)?.value?.manifest;
}

export function validateAssetSyncManifest(raw){
    if(!raw||raw.format!=='avs-asset-lineage'||raw.version!==1||!Array.isArray(raw.entities)||raw.entities.length>100000)throw Error('资产版本清单格式不完整。');
    const seen=new Set(),entities=[];
    for(const row of raw.entities){
        if(!row||!['library','repository'].includes(row.domain)||typeof row.store!=='string'||!hex.test(row.hash)||!Array.isArray(row.parents)||row.parents.length>64||row.parents.some(value=>!hex.test(value)))throw Error('资产版本或祖先哈希无效。');
        if(row.domain==='library'&&(!LIBRARY_STORES.includes(row.store)||row.store==='changeLog'))throw Error('资产清单含有未知作品库。');
        if(row.domain==='repository'&&!ASSET_SYNC_REPOSITORIES.includes(row.store))throw Error('资产清单含有未知素材库。');
        libraryKey(row.key);const id=assetEntityId(row.domain,row.store,row.key);if(row.id!==id||seen.has(id))throw Error('资产清单编号重复或不一致。');seen.add(id);
        entities.push({...clone(row),id,deleted:row.deleted===true,parents:[...new Set(row.parents)].filter(hash=>hash!==row.hash)});
    }
    return {format:raw.format,version:1,createdAt:String(raw.createdAt??''),entities};
}

function nativeDeletes(records){
    const rows=[];
    for(const {value}of records.changeLog??[]){
        if(!value||!Number.isFinite(Number(value.deletedAt))||Number(value.deletedAt)<=0)continue;
        const store=value.store??({image:'gallery',comic:'comicHistory',resource:'resourceCatalog'})[value.kind];
        const key=value.targetKey??value.resourceId;
        if(!store||store==='changeLog'||!LIBRARY_STORES.includes(store)||key===undefined)continue;
        rows.push({domain:'library',store,key,deleted:true,event:{id:value.id,deletedAt:value.deletedAt}});
    }
    return rows;
}

/** Hashes describe content; revision numbers from two devices are never ordered. */
export async function buildAssetSyncManifest(records,repositories={}, {previous=assetSyncCheckpoint(records),crypto=globalThis.crypto,now=()=>Date.now()}={}){
    const old=previous?validateAssetSyncManifest(previous):{entities:[]},prior=new Map(old.entities.map(row=>[row.id,row]));
    const current=new Map(),values=new Map();
    for(const store of LIBRARY_STORES.filter(name=>name!=='changeLog'))for(const row of records[store]??[]){const id=assetEntityId('library',store,row.key);current.set(id,{id,domain:'library',store,key:clone(row.key),deleted:false});values.set(id,row.value);}
    for(const store of ASSET_SYNC_REPOSITORIES)for(const row of repositories[store]?.records??[]){const id=assetEntityId('repository',store,row.id);current.set(id,{id,domain:'repository',store,key:row.id,deleted:row.deleted===true});values.set(id,row);}
    for(const row of nativeDeletes(records)){const id=assetEntityId(row.domain,row.store,row.key);if(!current.has(id))current.set(id,{...row,id});}
    // A known live entity disappearing after a checkpoint is an explicit local deletion.
    for(const [id,row]of prior)if(!current.has(id)&&Object.hasOwn(row.domain==='library'?records:repositories,row.store))current.set(id,{...row,deleted:true});
    const entities=[];
    for(const [id,row]of current){
        const before=prior.get(id);let hash;
        if(values.has(id))hash=await assetContentHash(values.get(id),{crypto});
        else if(before?.deleted&&row.deleted)hash=before.hash;
        else hash=await assetContentHash(['deleted',id,row.event??{parent:before?.hash??'',observedAt:now()}],{crypto});
        const parents=before?.hash===hash?before.parents:[before?.hash,...(before?.parents??[])].filter(Boolean);
        entities.push({id,domain:row.domain,store:row.store,key:clone(row.key),hash,deleted:row.deleted===true,parents:[...new Set(parents)].filter(value=>value!==hash).slice(0,64)});
    }
    return {format:'avs-asset-lineage',version:1,createdAt:new Date(now()).toISOString(),entities};
}

export async function verifyAssetSyncManifest(manifest,records,repositories={},options={}){
    const checked=validateAssetSyncManifest(manifest),actual=await buildAssetSyncManifest(records,repositories,{...options,previous:checked});
    const entries=new Map(actual.entities.map(row=>[row.id,row]));
    for(const row of checked.entities){const value=entries.get(row.id);if(!value||value.deleted!==row.deleted||value.hash!==row.hash)throw Error('资产版本清单与原图或资料内容不一致，未开始合并。');}
    for(const row of actual.entities)if(!checked.entities.some(entry=>entry.id===row.id))throw Error('资产版本清单缺少实际资料，未开始合并。');
    return checked;
}
