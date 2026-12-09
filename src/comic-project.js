import {comicLettering,comicSpec} from './comics.js';
import {normalizeComicCell,normalizeComicCrop,normalizeComicPolygon,pageGeometry} from './comic-layout.js';
import {comicPageEffects} from './comic-colour.js';
import {validateComicFontAssets,encodeComicFontAssets,decodeComicFontAssets,usedComicFontIds} from './comic-font-assets.js';
import {normalizeComicContinuity} from './comic-continuity.js';
import {normalizeCreationIdentity} from './creation-identity.js';
import {comicForegroundAssetIds,comicPageDecorations,validComicForegroundBlob} from './comic-page-layers.js';

export const COMIC_PROJECT_VERSION=5;
export const COMIC_SOURCE_MODES={panels:'正文／手写逐格',images:'已有图片排版','whole-page':'整页图片排字'};
const MAX_IMAGES=240,MAX_IMAGE_BYTES=32*1024*1024,MAX_PROJECT_BYTES=384*1024*1024;
const clone=value=>structuredClone(value);
const scene=label=>({base:label,negative:'',characters:[],sourceQuote:'',shot:{framing:'保留原图',camera:'',layout:'',focus:'',lighting:''}});

function validBlob(blob) {
    if(!blob||typeof blob.arrayBuffer!=='function'||!blob.size||blob.size>MAX_IMAGE_BYTES||!/^image\/(?:png|jpeg|webp|gif|avif)$/.test(blob.type))throw Error('请使用PNG、JPG、WebP、GIF或AVIF原图，每张不超过32MB。');
    return blob;
}

export function createImageComicRecord(images,{layout='four',readingDirection='rtl',letterFlow='vertical',letteringStyle='manga',sourceMode='images',title='已有图片漫画',historyId,uniqueId,scope='',textBaked=false}={}) {
    if(!Array.isArray(images)||!images.length||images.length>MAX_IMAGES)throw Error('请先选图片，一份漫画最多240张。');
    if(!['images','whole-page'].includes(sourceMode))throw Error('请选择已有图片排版或整页图片排字。');
    const id=uniqueId??(()=>globalThis.crypto.randomUUID());
    const slots=sourceMode==='whole-page'?1:comicSpec(layout,1).cells.length;
    const pages=Math.ceil(images.length/slots);
    const record={documentVersion:COMIC_PROJECT_VERSION,projectVersion:COMIC_PROJECT_VERSION,
        sourceMode,layout:sourceMode==='whole-page'?'page':layout,pages,historyId:historyId??id(),scope,
        title:String(title).trim().slice(0,120)||'已有图片漫画',readingDirection,letterFlow,letteringStyle,
        retentionManaged:true,panels:Array.from({length:pages*slots},(_,index)=>{
            const image=images[index];
            return {id:id(),scene:scene(image?.name??'待放入图片'),beat:image?.name??'留白',letters:[],
                ...(image?{imageId:image.id,origin:{kind:'upload',name:String(image.name??'原图').slice(0,200)},textBaked:!!textBaked}:{empty:true})};
        })};
    comicSpec(record.layout,record.pages,record);
    return record;
}

/** Validate every image before committing anything. The caller owns the single write. */
export async function prepareComicImages(files,uniqueId,options={}) {
    const entries=Array.from(files??[]);
    if(!entries.length||entries.length>MAX_IMAGES)throw Error('请先选图片，一次最多240张。');
    let bytes=0;
    const images=entries.map(file=>{validBlob(file);bytes+=file.size;return {id:uniqueId(),name:file.name??'原图',blob:file};});
    if(bytes>MAX_PROJECT_BYTES)throw Error('这些原图合计超过384MB，请分成几份漫画导入。');
    const record=createImageComicRecord(images,{...options,uniqueId});
    return {record,images:images.map(image=>[image.id,image.blob])};
}

const unsafe=/(?:authorization|password|secret|token|api[_-]?key|imageKey|visionKey|otherKey|naiKey|comfyKey|headers)$/i;
function portable(value,path=[]) {
    if(value===null||typeof value==='string'||typeof value==='boolean'||typeof value==='number')return value;
    if(Array.isArray(value))return value.map((entry,index)=>portable(entry,[...path,String(index)]));
    if(!value||typeof value!=='object')return undefined;
    const result={};for(const [key,item]of Object.entries(value))if(!unsafe.test(key)&&
        (key!=='key'||['source','originSource','sourceSnapshot','anchorSource'].includes(path.at(-1)))&&!['__proto__','constructor','prototype'].includes(key)){
        const clean=portable(item,[...path,key]);if(clean!==undefined)result[key]=clean;
    }return result;
}
function bytesToBase64(bytes) {
    let text='';for(let start=0;start<bytes.length;start+=32768)text+=String.fromCharCode(...bytes.subarray(start,start+32768));
    return btoa(text);
}
function base64ToBytes(text) {
    if(typeof text!=='string'||text.length>Math.ceil(MAX_IMAGE_BYTES/3)*4||text.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(text))throw Error('项目中的原图编码不完整。');
    const raw=atob(text);return Uint8Array.from(raw,c=>c.charCodeAt(0));
}

export async function encodeComicProject(record,readImage) {
    const normalized=normalizeComicRecord(record);
    const panelIds=new Set(record.panels.flatMap(p=>[p.imageId,p.previousImageId]).filter(Boolean));
    const foregroundIds=new Set(comicForegroundAssetIds(normalized));
    const images=[];let bytes=0;
    for(const id of new Set([...panelIds,...foregroundIds])){
        const source=await readImage(id);
        if(!source&&!panelIds.has(id))continue; // Retain incomplete foreground metadata so the owner can relink it later.
        if(foregroundIds.has(id)&&!validComicForegroundBlob(source))throw Error('项目中的前景素材类型或大小无效，请先重新选取原图。');
        const blob=validBlob(source);bytes+=blob.size;
        if(bytes>MAX_PROJECT_BYTES)throw Error('项目原图过大，请分册导出。');
        images.push({id,type:blob.type,bytes:blob.size,data:bytesToBase64(new Uint8Array(await blob.arrayBuffer()))});
    }
    const {fontAssets,...portableRecord}=record;
    return JSON.stringify({kind:'avs-comic-project',version:COMIC_PROJECT_VERSION,record:portable(portableRecord),images,...(fontAssets?.length?{fonts:await encodeComicFontAssets(fontAssets)}:{})});
}

export function normalizeComicRecord(value) {
    if(!value||typeof value!=='object'||!Array.isArray(value.panels)||!value.panels.length||value.panels.length>MAX_IMAGES)throw Error('漫画项目缺少有效画格。');
    const record=clone(value),sourceMode=record.sourceMode??'panels';
    if(record.creationIdentity!==undefined)record.creationIdentity=normalizeCreationIdentity(record.creationIdentity);
    if(record.fontAssets!==undefined)record.fontAssets=validateComicFontAssets(record.fontAssets);
    for(const id of usedComicFontIds(record.panels))if(!record.fontAssets?.some(asset=>asset.id===id))throw Error('漫画缺少正在使用的字体文件，请保留完整项目后重新导入。');
    if(!Object.hasOwn(COMIC_SOURCE_MODES,sourceMode))throw Error('漫画来源类型无法识别。');
    record.sourceMode=sourceMode;
    const spec=comicSpec(record.layout,record.pages,record);
    if(record.panels.length!==spec.count)throw Error('页数、版式和画格数量不一致，请保留原项目核对。');
    const decorations=comicPageDecorations(record.pageDecorations,record.pages,pageGeometry(record));
    if(Object.keys(decorations).length)record.pageDecorations=decorations;
    else delete record.pageDecorations;
    for(const key of Object.keys(record.pageEffects??{}))if(!/^\d+$/.test(key)||Number(key)>=record.pages)throw Error('项目里的页面后期编号超出页数。');
    for(let page=0;page<record.pages;page++)comicPageEffects(record,page);
    const ids=new Set();
    record.panels=record.panels.map(p=>{
        if(typeof p.id!=='string'||!p.id||ids.has(p.id))throw Error('画格编号缺失或重复。');ids.add(p.id);
        const clean={...p,scene:{...scene('已有画格'),...p.scene},letters:comicLettering(p.letters??[],sourceMode==='whole-page'?48:4)};
        if(p.frame)clean.frame=normalizeComicCell(p.frame);
        if(p.crop)clean.crop=normalizeComicCrop(p.crop);
        if(p.clipPolygon)clean.clipPolygon=normalizeComicPolygon(p.clipPolygon);
        if(p.continuityState!==undefined)clean.continuityState=normalizeComicContinuity(p.continuityState);
        for(const field of ['imageId','previousImageId'])if(p[field]!==undefined&&(typeof p[field]!=='string'||p[field].length>300))throw Error('画格图片编号格式不正确。');
        return clean;
    });
    return record;
}

export function decodeComicProject(text,{uniqueId}={}) {
    if(typeof text!=='string'||text.length>MAX_PROJECT_BYTES*1.5)throw Error('项目文件过大，请分册导入。');
    let source;try{source=JSON.parse(text);}catch{throw Error('项目文件不是完整JSON，请重新选择导出的原文件。');}
    if(source?.kind!=='avs-comic-project'||![3,4,COMIC_PROJECT_VERSION].includes(source.version)||!Array.isArray(source.images))throw Error('这不是可读取的AVS漫画项目。');
    const record=normalizeComicRecord({...portable(source.record),...(source.fonts?{fontAssets:decodeComicFontAssets(source.fonts)}:{})}),id=uniqueId??(()=>globalThis.crypto.randomUUID()),ids=new Map(),images=[];
    const foreground=new Set(comicForegroundAssetIds(record));
    if(source.images.length>MAX_IMAGES*2+foreground.size)throw Error('项目图片数量过多。');
    let bytes=0;
    for(const image of source.images){
        if(typeof image.id!=='string'||ids.has(image.id))throw Error('项目图片编号重复或缺失。');
        const data=base64ToBytes(image.data),blob=validBlob(new Blob([data],{type:image.type}));
        if(foreground.has(image.id)&&!validComicForegroundBlob(blob))throw Error('项目中的前景素材类型或大小无效。');
        if(image.bytes!==blob.size)throw Error('项目原图长度不一致，请重新导出。');
        bytes+=blob.size;if(bytes>MAX_PROJECT_BYTES)throw Error('项目原图合计超过384MB。');
        const next=id();ids.set(image.id,next);images.push([next,blob]);
    }
    for(const panel of record.panels)for(const key of ['imageId','previousImageId'])if(panel[key]){
        if(!ids.has(panel[key]))throw Error('项目缺少画格原图，未导入不完整的内容。');panel[key]=ids.get(panel[key]);
    }
    for(const decoration of Object.values(record.pageDecorations??{}))for(const layer of decoration.layers){
        // A missing source gets a new unbound ID, not a reference to a coincidentally named local image.
        if(!ids.has(layer.assetId))ids.set(layer.assetId,id());
        layer.assetId=ids.get(layer.assetId);
    }
    record.historyId=id();record.revision=0;record.documentVersion=Math.max(3,record.documentVersion??3);record.importedFrom=source.record.historyId??'';
    return {record,images};
}

/** A small uncompressed ZIP writer, keeping page export offline and dependency-free. */
export async function comicPagesZip(entries) {
    if(!Array.isArray(entries)||!entries.length||entries.length>240)throw Error('请选择要导出的漫画页。');
    const encoder=new TextEncoder(),local=[],central=[];let offset=0;
    const u16=(view,at,v)=>view.setUint16(at,v,true),u32=(view,at,v)=>view.setUint32(at,v,true);
    const crc=bytes=>{let n=0xffffffff;for(const b of bytes){n^=b;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);}return(n^0xffffffff)>>>0;};
    for(const entry of entries){
        const name=String(entry.name).replace(/[\\/:*?"<>|]/g,'_'),filename=encoder.encode(name),bytes=new Uint8Array(await entry.blob.arrayBuffer()),checksum=crc(bytes);
        const header=new Uint8Array(30),v=new DataView(header.buffer);u32(v,0,0x04034b50);u16(v,4,20);u16(v,6,0x800);u32(v,14,checksum);u32(v,18,bytes.length);u32(v,22,bytes.length);u16(v,26,filename.length);
        local.push(header,filename,bytes);
        const item=new Uint8Array(46),c=new DataView(item.buffer);u32(c,0,0x02014b50);u16(c,4,20);u16(c,6,20);u16(c,8,0x800);u32(c,16,checksum);u32(c,20,bytes.length);u32(c,24,bytes.length);u16(c,28,filename.length);u32(c,42,offset);
        central.push(item,filename);offset+=header.length+filename.length+bytes.length;
    }
    const size=central.reduce((n,a)=>n+a.length,0),end=new Uint8Array(22),e=new DataView(end.buffer);u32(e,0,0x06054b50);u16(e,8,entries.length);u16(e,10,entries.length);u32(e,12,size);u32(e,16,offset);
    return new Blob([...local,...central,end],{type:'application/zip'});
}
