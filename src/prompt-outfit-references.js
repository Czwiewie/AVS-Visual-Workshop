import {aliasKey} from './identity.js';

const owns=(value,id)=>value!=null&&Object.hasOwn(value,id);
const strings=value=>Array.isArray(value)?value.filter(item=>typeof item==='string'&&item.trim()):[];
const text=value=>typeof value==='string'?value.trim():'';
const cue=value=>text(value).replace(/[{}\[\]()\r\n]/g,' ').replace(/::+/g,' ').trim().slice(0,150);

function itemSnapshot(raw,depth=0) {
    if(!raw||depth>8)return undefined;
    const id=text(raw.item_id??raw.member_id??raw.designId),name=text(raw.name??raw.label),slot=text(raw.slot);
    const design={fact:text(typeof raw.design==='string'?raw.design:raw.design?.fact),prose:text(raw.design?.prose)};
    if(!id&&!name&&!slot&&!design.fact&&!design.prose)return undefined;
    const members=Array.isArray(raw.members)?raw.members.map(row=>itemSnapshot(row,depth+1)):[];
    if(members.some(member=>!member))return undefined;
    return {id,name,slot,design,...(members.length?{members}:{})};
}

function outfitSnapshot({id,characterId,name,source,items,description=''}) {
    const snapshots=items.map(item=>itemSnapshot(item)).filter(Boolean);
    if(snapshots.length!==items.length||!snapshots.length)return undefined;
    return {version:1,outfitId:id,characterId,name,description,source:structuredClone(source),items:snapshots};
}

function outfitCues({name,description,items}) {
    const pieces=[name,description];
    function collect(item) {
        pieces.push(item.name||item.slot,item.design.fact||item.design.prose);
        item.members?.forEach(collect);
    }
    items.forEach(collect);
    return [...new Set(pieces.map(cue).filter(Boolean))].join(', ');
}

// The archive uses this UTF-16 hash for timeline source references. A timeline
// entry is eligible only when its original assistant message is still visible
// at that floor. No archive initializer, repair, or write route is invoked.
function archiveMessageHash(raw) {
    let hash=2166136261;
    for(let index=0;index<raw.length;index++)hash=Math.imul(hash^raw.charCodeAt(index),16777619);
    return (hash>>>0).toString(16).padStart(8,'0');
}

function matchingArchiveNodes(state,chat) {
    const checked=new Map();
    return strings(state?.timeline?.order).map(key=>state.timeline.nodes?.[key]).filter(node=>{
        if(!node||!Number.isInteger(node.message_id)||node.message_id<0)return false;
        const message=chat?.[node.message_id];
        if(message?.is_user||message?.is_system||typeof message?.mes!=='string')return false;
        if(!checked.has(node.message_id))checked.set(node.message_id,archiveMessageHash(message.mes));
        return checked.get(node.message_id)===node.source_hash;
    });
}

function archivedItem(item,characterId,id) {
    return item?.item_id===id&&item.owner_id===characterId&&!item.branch_detached?item:undefined;
}

function formalOutfits(state,index,scope,chat) {
    const wardrobe=state?.ng_wardrobe,ledger=state?.ng_assets;
    const archiveRevision=state?.meta?.state_revision;
    const results=[],seen=new Map(),nodes=matchingArchiveNodes(state,chat);
    const present=new Set();
    function add(raw,id,node,versionId) {
        if(raw?.outfit_id!==id||!index.byId.has(raw.character_id)||!text(raw.name)||owns(wardrobe?.deleted_outfit_ids,id))return;
        const characterId=raw.character_id;
        if(!ownUnique(characterId,id))return;
        const source={kind:node?'archive-wardrobe-history':'archive-wardrobe',label:node?'正式衣橱 · 已核对历史':'正式衣橱',
            scope,revision:node?.revision??archiveRevision,archiveRevision,
            ...(node?{floor:node.message_id,nodeId:node.node_key,versionId,sourceHash:node.source_hash}:{})};
        const ids=Array.isArray(raw.item_ids)?[...new Set(raw.item_ids)]:[];
        // Historical snapshots use the same timeline node for the ensemble and
        // each item. A present-day garment cannot silently fill an old snapshot.
        const items=ids.map(itemId=>{
            if(!text(itemId)||owns(ledger?.discarded_item_ids,itemId))return undefined;
            const item=node?state.version_store?.ng_items?.[node.ng_item_refs?.[itemId]]:ledger?.items?.[itemId];
            return archivedItem(item,characterId,itemId);
        });
        results.push({id,characterId,name:text(raw.name),aliases:strings(raw.aliases),source,
            snapshot:Number.isSafeInteger(source.revision)&&source.revision>=0
                ?outfitSnapshot({id,characterId,name:text(raw.name),source,items}):undefined});
    }
    function ownUnique(characterId,id) {
        const ids=seen.get(characterId)??new Set();
        if(ids.has(id))return false;
        ids.add(id);seen.set(characterId,ids);
        return true;
    }
    for(const [id,row] of Object.entries(wardrobe?.outfits??{})) {
        if(row?.branch_detached)continue;
        if(row?.outfit_id===id&&index.byId.has(row?.character_id))present.add(id);
        add(row,id);
    }
    // Use the latest verified version when a stable outfit no longer sits in
    // the current roster. A stale or detached chat branch cannot donate one.
    for(const node of [...nodes].reverse())for(const [id,ref] of Object.entries(node.ng_outfit_refs??{})) {
        if(typeof ref!=='string'||present.has(id))continue;
        add(state.version_store?.ng_outfits?.[ref],id,node,ref);
    }
    return results;
}

function copiedOutfits(records,index,scope) {
    const results=[];
    for(const row of records) {
        const origin=row.source;
        if(origin?.kind!=='archive-outfit-copy'||!text(origin.outfitId)||!index.byId.has(origin.characterId)||
            index.byId.get(origin.characterId).source.kind!=='archive'||!text(row.id)||!text(row.name))continue;
        const revision=row.designRevision??row.revision;
        const id='library:'+row.id,characterId=origin.characterId;
        const source={kind:'wardrobe-copy',label:'工坊衣橱设计副本',scope,revision,recordId:row.id,
            originOutfitId:origin.outfitId,originVersion:origin.outfitVersion??null};
        results.push({id,characterId,name:row.name,aliases:[],source,
            snapshot:Number.isSafeInteger(revision)&&revision>0&&Array.isArray(row.items)
                ?outfitSnapshot({id,characterId,name:row.name,source,items:row.items,description:text(row.description)}):undefined});
    }
    return results;
}

export function buildPromptOutfitIndex(index,state,records,scope,chat) {
    const byCharacter=new Map();
    for(const row of [...formalOutfits(state,index,scope,chat),...copiedOutfits(records,index,scope)]) {
        if(!byCharacter.has(row.characterId))byCharacter.set(row.characterId,{byId:new Map(),byName:new Map()});
        const roster=byCharacter.get(row.characterId);
        if(roster.byId.has(row.id))continue;
        const candidate={id:row.id,characterId:row.characterId,name:row.name,source:row.source,snapshot:row.snapshot,
            caption:row.snapshot?outfitCues(row.snapshot):undefined};
        roster.byId.set(row.id,candidate);
        for(const name of new Set([row.name,...row.aliases].map(aliasKey).filter(Boolean))) {
            if(!roster.byName.has(name))roster.byName.set(name,[]);
            roster.byName.get(name).push(candidate);
        }
    }
    return byCharacter;
}

export function findPromptOutfits(index,characterId,name,byId) {
    const outfits=index.outfits?.get(characterId);
    if(byId){const row=outfits?.byId.get(name);return row?[row]:[];}
    return outfits?.byName.get(aliasKey(name))??[];
}
