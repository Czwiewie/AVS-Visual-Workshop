import {readCatalogResource} from './resource-exchange.js';
import {withoutArtistExamples} from './artist-example-pack.js';

export const MATERIAL_CATEGORIES=Object.freeze({hair:'发型',expression:'表情',pose:'姿势',outfit:'成衣',hosiery:'鞋袜',accessory:'配饰',nails:'美甲',decoration:'装饰',pattern:'纹样',material:'材质',environment:'环境',other:'其它'});
export const MATERIAL_IMAGE_TYPES=Object.freeze(['image/png','image/jpeg','image/webp','image/avif']);
const clone=value=>structuredClone(value);
const category=row=>row.category??row.payload?.category??(row.kind==='outfit'?'outfit':'other');
const hasPixels=row=>materialImages(row).length||Array.isArray(row.payload?.images)&&row.payload.images.some(image=>typeof image?.assetId==='string'&&image.assetId);
const bundledId=id=>typeof id==='string'&&/^builtin:(?:polyhaven:|avs-study:)/.test(id);

export function isRetiredBundledMaterial(row){
    return row?.builtin===true||bundledId(row?.id)||bundledId(row?.originalResourceId)||
        (!!row?.payload?.builtinId&&!hasPixels(row));
}
export function materialImages(row){
    const payload=row?.payload??{},images=Array.isArray(payload.images)?payload.images:[];
    return [...images.filter(image=>image?.blob instanceof Blob),...(payload.image instanceof Blob?[{id:'image',name:row.name,blob:payload.image}]:[])];
}
export function filterMaterials(rows,{kind,category:chosenCategory,query='',favorite=false,imagesOnly=false}={}){
    const needle=String(query).trim().toLocaleLowerCase();return rows.filter(row=>(!kind||row.kind===kind)&&(!chosenCategory||category(row)===chosenCategory)&&(!favorite||row.favorite)&&(!imagesOnly||row.imageStatus==='available')&&(!needle||[row.name,row.description,row.source,row.originNote,row.license,MATERIAL_CATEGORIES[category(row)],...(row.tags??[])].join(' ').toLocaleLowerCase().includes(needle)));
}
async function digest(blob,crypto=globalThis.crypto){if(!crypto?.subtle)throw Error('当前浏览器不能核对图片内容，请使用支持HTTPS或本地酒馆的浏览器。');return [...new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))].map(n=>n.toString(16).padStart(2,'0')).join('');}
export async function imageMaterialResources(files,{category='other',text='',source='',license='用户提供，使用范围由上传者确认',crypto=globalThis.crypto,decodeImage}={}){
    if(!Object.hasOwn(MATERIAL_CATEGORIES,category))throw Error('请选择图片素材的分类。');
    const originals=[...files];if(!originals.length||originals.length>24)throw Error('一次请选择1—24张真实图片。');
    if(originals.some(file=>!MATERIAL_IMAGE_TYPES.includes(file.type)||file.size<=0||file.size>16*1024*1024))throw Error('图片请用PNG、JPEG、WebP或AVIF，每张不超过16MiB。');
    if(originals.reduce((sum,file)=>sum+file.size,0)>64*1024*1024)throw Error('这组原图超过64MiB，请分组导入；原图不会被截短。');
    const unique=new Map();for(const file of originals){if(decodeImage)await decodeImage(file);const hash=await digest(file,crypto),id='material-image:'+hash;if(unique.has(id))continue;unique.set(id,readCatalogResource({id,kind:'material',category,name:file.name||'图片素材',description:text,source,license,tags:[MATERIAL_CATEGORIES[category]],payload:{category,text,images:[{id:hash,name:file.name||'原图',blob:file,sha256:hash}]}}));}return [...unique.values()];
}

/** Actual files only: external metadata alone can never become an available picture. */
export function createMaterialCatalogue({library,providers=[],crypto=globalThis.crypto}={}){
    const availableProviders=new Map(providers.map(provider=>[provider.id,provider]));
    async function list(filter={}){
        const rows=await library.listResources(),errors=[];
        const normalized=rows.filter(row=>!isRetiredBundledMaterial(row)).map(row=>({...row,category:category(row),
            imageStatus:hasPixels(row)?'available':row.payload?.originRef?'unresolved':'text-only',sourceLabel:'本机素材'}));
        for(const provider of availableProviders.values())try{const entries=await provider.list();if(!Array.isArray(entries))throw Error('没有返回素材列表');for(const row of entries){if(!row?.id||!row.name)continue;const id='provider:'+provider.id+':'+row.id,existing=normalized.find(item=>item.id===id),next={...row,id,category:category(row),kind:row.kind??'material',imageStatus:row.imageStatus??(row.previewUrl||materialImages(row).length?'available':'unresolved'),sourceLabel:provider.label,originRef:{provider:provider.id,id:row.id},payload:{...(row.payload??{}),originRef:{provider:provider.id,id:row.id}}};if(existing)Object.assign(existing,{...next,favorite:existing.favorite});else normalized.push(next);}}catch(error){errors.push(provider.label+'：'+error.message);}
        const filtered=filterMaterials(normalized,filter),categories=Object.fromEntries(Object.keys(MATERIAL_CATEGORIES).map(key=>[key,normalized.filter(row=>category(row)===key&&row.imageStatus==='available').length]));
        return {rows:filtered,total:normalized.length,categories,errors};
    }
    async function materialize(row,{signal,includeExamples=true}={}){
        signal?.throwIfAborted();
        if(!includeExamples)row=withoutArtistExamples(row);
        if(isRetiredBundledMaterial(row))throw Error('旧版随包素材已停用。请上传所需图片或导入包含原图的素材包。');
        const origin=row.originRef??row.payload?.originRef;
        if(origin){const provider=availableProviders.get(origin.provider);if(!provider?.materialize)throw Error('这份素材的原图库未连接，不能把缺失原图当作已读取。');const actual=await provider.materialize(origin.id,{signal,includeExamples});signal?.throwIfAborted();if(!actual)throw Error('这份素材的原图已经移除。');const result=readCatalogResource({...row,...actual,id:row.id});if(row.imageStatus==='available'&&!materialImages(result).length&&(result.kind!=='artist'||includeExamples))throw Error('这份图片素材没有读出真实原图，请检查原图库；本次没有采用。');return result;}
        if(Array.isArray(row.payload?.images)&&row.payload.images.some(image=>image.assetId&&!(image.blob instanceof Blob))){
            const resolved=[];for(const image of row.payload.images){signal?.throwIfAborted();if(image.blob instanceof Blob){resolved.push(clone(image));continue;}const blob=await library.getStyleImage(image.assetId);if(!(blob instanceof Blob)||image.sha256&&await digest(blob,crypto)!==image.sha256)throw Error('素材原图丢失或改变，请恢复完整备份或重新导入；不会用空白图代替。');resolved.push({...clone(image),blob});}
            return readCatalogResource({...clone(row),payload:{...clone(row.payload),images:resolved}});
        }
        return readCatalogResource(clone(row));
    }
    async function previewBlob(row,{signal}={}){
        if(isRetiredBundledMaterial(row))return null;
        const existing=materialImages(row)[0]?.blob;if(existing)return existing;if(row.previewUrl)return {url:row.previewUrl};if(row.imageStatus==='text-only')return null;
        const origin=row.originRef??row.payload?.originRef,provider=availableProviders.get(origin?.provider);
        if(provider?.previewBlob)return provider.previewBlob(origin.id,{signal});
        const actual=await materialize(row,{signal});return materialImages(actual)[0]?.blob??null;
    }
    return {list,materialize,previewBlob};
}
