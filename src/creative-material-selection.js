import {isRetiredBundledMaterial} from './material-catalogue.js';

export const CREATIVE_MATERIAL_CATEGORIES=Object.freeze({hair:'发型',expression:'表情',pose:'姿势',outfit:'服装',hosiery:'鞋袜',accessory:'配饰',nails:'美甲',decoration:'装饰',pattern:'纹样',material:'材质',environment:'环境',other:'综合素材'});
const hash=async(crypto,bytes)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
const copy=value=>structuredClone(value);

/** Selected designs keep immutable metadata and shared pixel IDs, never pixels in localStorage. */
export async function snapshotCreativeMaterials(resources,{library,crypto=globalThis.crypto,signal}={}){
    if(!Array.isArray(resources)||!resources.length||resources.length>12)throw Error('一次请选择1—12份素材，原有选择仍保留。');
    if(resources.some(isRetiredBundledMaterial))throw Error('旧版随包素材已停用。请上传所需图片或导入包含原图的素材包。');
    const drafts=[],pixels=new Map();let total=0,imageCount=0;
    for(const resource of resources){
        signal?.throwIfAborted();const category=Object.hasOwn(CREATIVE_MATERIAL_CATEGORIES,resource.category)?resource.category:'other';
        const name=String(resource.name??'').trim(),text=String(resource.payload?.text??resource.description??'');
        if(!name||name.length>500||text.length>16000)throw Error('素材需要名称，采用说明须在16000字符以内；请先整理，原文没有截短。');
        const images=[];
        const originals=resource.payload?.images??(resource.payload?.image instanceof Blob?[{blob:resource.payload.image,name}]:[]);
        for(const [index,image]of originals.entries()){
            if(!(image.blob instanceof Blob)||!image.blob.size||image.blob.size>16*1024*1024||!/^image\/(png|jpeg|webp|avif)$/.test(image.blob.type))throw Error('素材“'+name+'”缺少可读取的16MiB以内原图。');
            imageCount++;total+=image.blob.size;
            if(imageCount>6||total>32*1024*1024)throw Error('本次素材最多6张原图、总共32MiB，请减少选用；本机素材没有删除。');
            const digest=await hash(crypto,await image.blob.arrayBuffer()),assetId='material-pixel:'+digest;
            let sharedId=assetId;
            if(image.assetId){const prior=await library.getStyleImage(image.assetId);if(prior instanceof Blob&&await hash(crypto,await prior.arrayBuffer())===digest)sharedId=image.assetId;}
            pixels.set(sharedId,{blob:image.blob,digest});images.push({assetId:sharedId,hash:digest,name:String(image.name??name+' '+(index+1)),mime:image.blob.type,bytes:image.blob.size});
        }
        if(!images.length&&!text.trim())throw Error('素材“'+name+'”没有真实图片或可采用的文字。');
        const study=resource.payload?.study;
        const value={name,category,text,source:typeof resource.source==='string'?resource.source:'',license:copy(resource.license??''),originalResourceId:String(resource.id??''),images,
            ...(study?.format==='avs-original-material-studies'&&study.version===1?{study:copy(study)}:{}),
            instruction:'只借鉴'+CREATIVE_MATERIAL_CATEGORIES[category]+'相关特征，依照本次要求设计；不替换目标角色身份，不改正式档案。'};
        value.id='material-use:'+await hash(crypto,new TextEncoder().encode(JSON.stringify(value)));drafts.push(value);
    }
    // All size/content checks precede writes; identical source pixels reuse one stable ID.
    for(const [assetId,pixel]of pixels){
        signal?.throwIfAborted();const existing=await library.getStyleImage(assetId);
        if(existing instanceof Blob){if(await hash(crypto,await existing.arrayBuffer())!==pixel.digest)throw Error('素材原图编号发生冲突，本轮选择未采用。');}
        else await library.putStyleImage(assetId,pixel.blob);
    }
    // Local imported materials share the canonical pixels with selected projects.
    // The complete source record is retained, replacing only verified embedded copies.
    if(typeof library.getResource==='function'&&typeof library.putResource==='function')for(const draft of drafts){
        const stored=await library.getResource(draft.originalResourceId),originals=stored?.payload?.images;
        if(!Array.isArray(originals)||originals.length!==draft.images.length||!originals.some(image=>image.blob instanceof Blob))continue;
        let same=true;for(const [index,image]of originals.entries())if(!(image.blob instanceof Blob)||await hash(crypto,await image.blob.arrayBuffer())!==draft.images[index].hash){same=false;break;}
        if(!same)continue;
        const images=originals.map((image,index)=>{const {blob,...metadata}=image;return {...metadata,assetId:draft.images[index].assetId,sha256:draft.images[index].hash,mime:blob.type,bytes:blob.size};});
        await library.putResource({...stored,payload:{...stored.payload,images}});
    }
    signal?.throwIfAborted();return drafts;
}

export function materialsForTarget(selections,targetKey){return copy(selections?.[targetKey]??[]);}

export async function prepareCreativeMaterialInputs(connection,{library,raster,signal}={}){
    const saved=connection.creativeMaterialSelection??[];
    if(!Array.isArray(saved)||saved.length>12)throw Error('当前素材选择不完整，请重新选择。');
    const selected=saved.filter(row=>!isRetiredBundledMaterial(row));
    const texts=[],images=[];
    for(const row of selected){
        if(!Object.hasOwn(CREATIVE_MATERIAL_CATEGORIES,row.category)||typeof row.instruction!=='string')throw Error('素材采用说明已不完整，请重新选择。');
        const reference={id:row.id,name:row.name,category:row.category,instruction:row.instruction,source:row.source,...(row.study?{study:copy(row.study)}:{})};
        texts.push({...reference,text:row.text});
        for(const image of row.images??[]){
            signal?.throwIfAborted();const blob=await library.getStyleImage(image.assetId);
            if(!(blob instanceof Blob)||await hash(globalThis.crypto,await blob.arrayBuffer())!==image.hash)throw Error('素材“'+row.name+'”的原图已丢失或改变，请恢复完整备份，或重新选择。');
            const url=typeof raster==='function'?await raster(blob,1400):undefined;
            images.push({...reference,id:row.id+':'+images.length,...(url?{url}:{blob})});
        }
    }
    signal?.throwIfAborted();
    if(selected.length!==saved.length)connection.creativeMaterialSelection=selected;
    connection.creativeMaterials=texts;connection.creativeMaterialImages=images;return {texts,images};
}
