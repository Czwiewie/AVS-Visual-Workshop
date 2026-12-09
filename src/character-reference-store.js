import {createVisualResourceRepository,visualClone,visualText,visualId} from './visual-resource-store.js';

export const CHARACTER_REFERENCE_PURPOSES={identity:'身份与外貌',outfit:'服装与配饰',pose:'姿势与动作',display:'仅作展示'};
const validMime=new Set(['image/png','image/jpeg','image/webp','image/avif']);
function normalize(raw){
    if(!Object.hasOwn(CHARACTER_REFERENCE_PURPOSES,raw.purpose))throw Error('请选择参考图用途。');
    return {id:raw.id,version:1,characterId:visualText(raw.characterId,{label:'角色编号',max:240}),scope:visualText(raw.scope,{label:'聊天来源',max:4096}),
        purpose:raw.purpose,name:visualText(raw.name,{label:'原图名称',required:true,max:500}),assetId:visualId(raw.assetId,'原图编号'),
        mime:visualText(raw.mime,{label:'图片格式',max:100}),bytes:Number.isFinite(Number(raw.bytes))?Number(raw.bytes):0,
        description:visualText(raw.description,{label:'参考用法',max:32000}),source:visualClone(raw.source??{kind:'upload'}),sendByDefault:false,
        transfer:raw.purpose==='display'?'none':['vision','image','both'].includes(raw.transfer)?raw.transfer:'vision'};
}
export function createCharacterReferenceStore(host,{library,...options}={}){
    if(!library?.putStyleImages||!library?.getStyleImage)throw Error('人物参考图的原图库尚未连接。');
    const repo=createVisualResourceRepository(host,{namespace:'character-references',normalize,...options});
    const id=options.uniqueId??(()=>host.crypto?.randomUUID?.()??Date.now()+'-'+Math.random().toString(36).slice(2));
    async function addImages(files,{characterId='',scope='',purpose='display',transfer='vision',source}={}){
        const images=[...files];if(!images.length)return [];
        if(images.length>24)throw Error('一次最多保存24张人物参考图。');
        let bytes=0;for(const file of images){if(!file||typeof file.arrayBuffer!=='function'||!validMime.has(file.type))throw Error('请选择PNG、JPEG、WebP或AVIF原图。');if(file.size>16*1024*1024)throw Error('单张参考图不能超过16MB。');bytes+=file.size;}
        if(bytes>96*1024*1024)throw Error('这组参考图超过96MB，请分组保存。');
        const entries=images.map(file=>({id:'character-ref:'+id(),assetId:'character-ref-image:'+id(),file}));
        await library.putStyleImages(entries.map(row=>[row.assetId,row.file]));
        try{return await repo.saveMany(entries.map(row=>({id:row.id,characterId,scope,purpose,transfer,assetId:row.assetId,name:row.file.name??'人物参考图',mime:row.file.type,bytes:row.file.size,description:'',source:source??{kind:'upload'}})));}
        catch(error){await Promise.allSettled(entries.map(row=>library.removeStyleImage?.(row.assetId)));throw error;}
    }
    async function getImage(referenceId){
        const reference=await repo.get(referenceId);if(!reference)throw Error('这张人物参考已被删除。');
        const blob=await library.getStyleImage(reference.assetId);if(!blob||typeof blob.arrayBuffer!=='function')throw Error('这张参考的原图没有读出来，请从备份恢复或重新上传。');
        return {reference,blob};
    }
    async function captureSnapshot(referenceIds){return Promise.all([...new Set(referenceIds)].map(async referenceId=>{const row=await repo.get(referenceId);if(!row)throw Error('这张参考已经移除，请重新选择。');return {referenceId:row.id,assetId:row.assetId,revision:row.revision,purpose:row.purpose,transfer:row.transfer,name:row.name,characterId:row.characterId,scope:row.scope};}));}
    async function getSnapshotImage(snapshot){
        const referenceId=visualId(snapshot?.referenceId,'参考编号'),assetId=visualId(snapshot?.assetId,'原图编号');
        const current=await repo.get(referenceId),blob=await library.getStyleImage(assetId);if(!blob||typeof blob.arrayBuffer!=='function')throw Error('候选所用的原图没有读出来，请恢复完整备份。');
        const reference={...visualClone(snapshot),id:referenceId,assetId,purpose:current?.purpose==='display'?'display':snapshot.purpose};return {reference,blob};
    }
    async function images(referenceIds,{snapshots=[]}={}){return Promise.all([...new Set(referenceIds)].map(async referenceId=>{const snapshot=snapshots.find(row=>row.referenceId===referenceId);const {reference,blob}=snapshot?await getSnapshotImage(snapshot):await getImage(referenceId);return {id:referenceId,blob,reference};}));}
    async function forSending({characterId,scope='',selectedIds=[]}={}){
        if(!Array.isArray(selectedIds))throw Error('请明确选择本次要发送的人物参考图。');
        const rows=[];for(const referenceId of [...new Set(selectedIds)]){
            const {reference,blob}=await getImage(referenceId);
            if(reference.purpose==='display')throw Error('“仅作展示”的图片不能自动发送。先改用途，再明确选择。');
            if(characterId&&reference.characterId!==characterId)throw Error('人物参考不属于当前角色，请重新选择。');
            if(reference.scope&&reference.scope!==scope)throw Error('这张参考属于另一个聊天，请重新选择。');
            rows.push({id:reference.id,referenceId:reference.id,assetId:reference.assetId,revision:reference.revision,characterId:reference.characterId,scope:reference.scope,
                purpose:reference.purpose,transfer:reference.transfer,name:reference.name,description:reference.description,blob});
        }return rows;
    }
    return {...repo,addImages,getImage,getSnapshotImage,captureSnapshot,images,forSending,async forVision(options){return (await forSending(options)).filter(row=>['vision','both'].includes(row.transfer));},async forImage(options){return (await forSending(options)).filter(row=>['image','both'].includes(row.transfer));},async listForCharacter(characterId,{scope='',includeUnassigned=false}={}){
        return (await repo.list()).filter(row=>(row.characterId===characterId||(includeUnassigned&&!row.characterId))&&(!row.scope||row.scope===scope));
    }};
}
