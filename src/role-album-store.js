import {projectGalleryAsset} from './gallery-index.js';
import {historyMetadata} from './library.js';
import {PORTRAIT_COMPOSITIONS} from './portrait-project.js';
import {createVisualResourceRepository,resourceConflict,visualId,visualText} from './visual-resource-store.js';

const OWNER='avs-workshop-role-albums';

export function archivedAlbumRoles(summary){
    const roles=new Map(),duplicates=new Set();
    for(const row of summary?.characters??[]){
        if(row.blocked||row.status?.user_blocked||row.status?.detached_from_active_timeline||row.detached_from_active_timeline||
            !row.character_id||typeof row.name!=='string'||!row.name.trim())continue;
        if(roles.has(row.character_id))duplicates.add(row.character_id);
        else roles.set(row.character_id,{id:row.character_id,name:row.name.trim()});
    }
    return [...roles.values()].filter(role=>!duplicates.has(role.id));
}

function scopedRole(scope,characterId){
    return {scope:visualText(scope,{label:'聊天来源',required:true,max:4096}),characterId:visualId(characterId,'角色编号')};
}

// The short storage key is only an index. Every corresponding row is also
// checked against the original, untruncated chat and archive identifiers.
function albumId(target){
    let a=2166136261,b=2246822519;
    for(const char of JSON.stringify([target.scope,target.characterId])){
        const code=char.codePointAt(0);
        a=Math.imul(a^code,16777619);
        b=Math.imul(b^code,3266489917);
    }
    return 'role-album:'+a.toString(16)+':'+b.toString(16);
}

function normalize(raw){
    const target=scopedRole(raw.scope,raw.characterId);
    if(raw.id!==albumId(target))throw Error('角色相册与聊天或角色编号不匹配。');
    const seen=new Set();
    if(!Array.isArray(raw.works))throw Error('角色相册作品清单无效。');
    const works=raw.works.map(row=>{
        const workId=visualId(row.workId,'作品编号');
        if(seen.has(workId)||!Object.hasOwn(PORTRAIT_COMPOSITIONS,row.composition))throw Error('角色相册作品或构图记录无效。');
        seen.add(workId);
        return {workId,composition:row.composition};
    });
    return {version:1,...target,works,avatar:raw.avatar?visualId(raw.avatar,'展示头像作品编号'):''};
}

export async function readRoleAlbumArtwork(library,scope,workId,characterId){
    const work=await library.getImage(visualId(workId,'作品编号'));
    if(!work||work.id!==workId)throw Error('这份作品的本机原图已缺失，请回到原作品核对。');
    const metadata=historyMetadata(work);
    if(!scope||metadata.scope!==scope)throw Error('作品没有可核对的当前聊天归属，请先回到原聊天。');
    if(characterId){
        const ids=work.poster?.id?[work.poster.id]:projectGalleryAsset(metadata,work).characterIds;
        if(!ids.length)for(const role of work.plan?.characters??[])if(role.archiveId)ids.push(role.archiveId);
        if(ids.length&&!ids.includes(characterId))throw Error('这份作品的稳定角色归属与所选档案角色不符，请核对角色编号。');
    }
    let bytes;
    try{bytes=Object.getOwnPropertyDescriptor(Blob.prototype,'size').get.call(work.blob);}catch{}
    if(!bytes||!['image/png','image/jpeg','image/webp','image/avif','image/gif'].includes(work.blob.type))
        throw Error('这份作品的原图缺失、为空或格式不可用。');
    return work;
}

export function createRoleAlbumStore(host,{library,...options}){
    const repo=createVisualResourceRepository(host,{namespace:'role-albums',normalize,...options});
    const previews=new WeakSet();
    async function get(scope,characterId){
        const target=scopedRole(scope,characterId),id=albumId(target);
        const row=await repo.get(id);
        if(row&&(row.scope!==target.scope||row.characterId!==target.characterId))throw Error('角色相册编号发生冲突，本次没有更新。');
        return row??{id,...target,works:[],avatar:'',revision:0};
    }
    async function assignment(scope,workId){
        const roles=new Set((await repo.list()).filter(album=>album.scope===scope&&
            (album.avatar===workId||album.works.some(row=>row.workId===workId))).map(album=>album.characterId));
        if(roles.size>1)throw Error('本机保存了冲突的作品角色关联，请先在角色相册核对。');
        return roles.values().next().value??'';
    }
    async function update(scope,characterId,workId,options){
        return library.withExclusive(async rasterLibrary=>{
            await readRoleAlbumArtwork(rasterLibrary,scope,workId,characterId);
            if(!options.valid())throw Error('聊天、角色或作品已切换，请重新选择。');
            const assigned=await assignment(scope,workId);
            if(assigned&&assigned!==characterId)
                throw Error('该作品已关联另一位档案角色。请先核对原角色相册或展示头像。');
            const uses=await rasterLibrary.getPosterArtworkUses(workId,{scope});
            if(uses.some(use=>use.characterId&&use.characterId!==characterId))
                throw Error('此作品已用于另一位档案角色的海报参考。请核对现有海报项目。');
            const current=await get(scope,characterId);
            const next={...current};
            if(options.avatar)next.avatar=workId;
            else next.works=[{workId,composition:options.composition},...current.works.filter(row=>row.workId!==workId)];
            if(!options.valid())throw Error('聊天、角色或作品已切换，请重新选择。');
            if(JSON.stringify(next)===JSON.stringify(current))return current;
            return repo.save(next);
        });
    }
    async function previewRemoval(scope,characterId,workId){
        const album=await get(scope,characterId);
        if(!album.works.some(row=>row.workId===workId))throw Error('本相册已没有这份作品关联。');
        const [references,posterReferences]=await Promise.all([
            library.referencesTo(workId),library.getPosterArtworkUses(workId,{scope,characterId})
        ]);
        const result=Object.freeze({scope,characterId,workId,revision:album.revision,keepsAvatar:album.avatar===workId,
            references:references.filter(row=>row.owner!==OWNER).length,posterReferences:posterReferences.length});
        previews.add(result);return result;
    }
    async function removeAfterPreview(preview,{valid=()=>true}={}){
        if(!previews.has(preview))throw Error('请重新预览移除相册关联的影响。');
        return library.withExclusive(async()=>{
            const album=await get(preview.scope,preview.characterId);
            if(album.revision!==preview.revision)throw resourceConflict();
            if(!valid())throw Error('聊天或角色已切换，请重新预览。');
            const next=await repo.save({...album,works:album.works.filter(row=>row.workId!==preview.workId)});
            previews.delete(preview);return next;
        });
    }
    async function clearAvatar(scope,characterId,{valid=()=>true}={}){
        return library.withExclusive(async()=>{
            const album=await get(scope,characterId);
            if(!valid())throw Error('聊天或角色已切换，请重新选择。');
            return album.avatar?repo.save({...album,avatar:''}):album;
        });
    }
    async function protection({kind,id}){
        if(kind!=='image'&&kind!=='all')return [];
        const found=[];
        for(const album of await repo.list()){
            const artwork=new Set([album.avatar,...album.works.map(row=>row.workId)]);
            for(const workId of artwork)if(workId&&(kind==='all'||workId===id))found.push({kind:'image',id:workId,
                recordId:album.id,label:album.avatar===workId?'工坊展示头像':'角色相册关联'});
        }
        return found;
    }
    async function prepareSnapshotRestore(snapshot,options){
        const plan=await repo.prepareSnapshotRestore(snapshot,options);
        const after=new Map(plan.rollbackSnapshot.records.map(row=>[row.id,row]));
        for(const change of plan.changes)after.set(change.id,change.value);
        const owners=new Map();
        for(const row of after.values())if(!row.deleted){
            for(const workId of [row.avatar,...row.works.map(work=>work.workId)])if(workId){
                const key=JSON.stringify([row.scope,workId]);
                if(owners.has(key)&&owners.get(key)!==row.characterId)throw Error('恢复后同一聊天的作品将关联不同角色。请先整理冲突的相册或头像。');
                owners.set(key,row.characterId);
            }
        }
        return plan;
    }
    return {...repo,get,assignment,link:(scope,role,work,composition,{valid=()=>true}={})=>update(scope,role,work,{composition,valid}),
        setAvatar:(scope,role,work,{valid=()=>true}={})=>update(scope,role,work,{avatar:true,valid}),clearAvatar,previewRemoval,removeAfterPreview,protection,
        prepareSnapshotRestore,async restoreSnapshot(snapshot,options){return repo.applyPreparedSnapshot(await prepareSnapshotRestore(snapshot,options));},owner:OWNER};
}
