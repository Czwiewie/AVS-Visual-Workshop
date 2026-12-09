import {readArtistString} from './anime-art.js';

const PREFIX='artist-example:';
const SHA256=/^[a-f0-9]{64}$/;
const LIMIT=16*1024*1024;
const PNG_TYPES=new Set(['IHDR','PLTE','IDAT','IEND','tRNS','sRGB','pHYs','gAMA','cHRM']);
const dimensions=(width,height)=>Number.isInteger(width)&&Number.isInteger(height)&&width>0&&height>0&&width<=4096&&height<=4096&&width*height<=12000000;

export const artistExampleAssetId=hash=>PREFIX+hash;
export const isArtistExampleAssetId=value=>typeof value==='string'&&value.startsWith(PREFIX)&&SHA256.test(value.slice(PREFIX.length));

export const artistExampleCount=row=>row?.kind==='artist'?
    (row.payload?.artistExamples===1&&Array.isArray(row.payload.images)?row.payload.images.length:row.exampleCount??0):0;

export function withoutArtistExamples(row) {
    if(row?.kind!=='artist'||row.payload?.artistExamples===undefined)return row;
    const {artistExamples,images,...payload}=row.payload;
    return {...row,payload};
}

function pngSize(bytes) {
    if(bytes.length<45||![137,80,78,71,13,10,26,10].every((byte,i)=>bytes[i]===byte))throw Error('画师例图必须是无附加元数据的 PNG。');
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    let imageData=false,finished=false;
    for(let offset=8;offset+12<=bytes.length;){
        const length=view.getUint32(offset),type=String.fromCharCode(...bytes.subarray(offset+4,offset+8));
        const end=offset+12+length;
        if(end>bytes.length||!PNG_TYPES.has(type)||offset===8&&(type!=='IHDR'||length!==13)||offset!==8&&type==='IHDR') {
            throw Error('画师例图 PNG 含额外元数据或结构不完整。');
        }
        if(type==='IDAT')imageData=true;
        if(type==='IEND'){finished=length===0&&end===bytes.length;break;}
        offset=end;
    }
    const width=view.getUint32(16),height=view.getUint32(20);
    if(!finished||!imageData||!dimensions(width,height))throw Error('画师例图像素尺寸或 PNG 结构无效。');
    return {width,height};
}

async function inspectPng(blob,crypto) {
    if(!(blob instanceof Blob)||blob.type!=='image/png'||blob.size>LIMIT)throw Error('画师例图须为 16 MiB 内的 PNG。');
    const bytes=new Uint8Array(await blob.arrayBuffer());
    const size=pngSize(bytes);
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    return {...size,sha256:Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('')};
}

async function withPixels(host,blob,use) {
    if(typeof host.createImageBitmap==='function'){
        const bitmap=await host.createImageBitmap(blob);
        try{return await use(bitmap,bitmap.width,bitmap.height);}finally{bitmap.close();}
    }
    const url=host.URL.createObjectURL(blob);
    try {
        const image=new host.Image();
        image.src=url;await image.decode();
        return await use(image,image.naturalWidth,image.naturalHeight);
    } finally {host.URL.revokeObjectURL(url);}
}

export async function makeArtistExample(host,source,name='关联例图') {
    if(!(source instanceof Blob)||!['image/png','image/jpeg','image/webp','image/avif'].includes(source.type)||source.size>LIMIT) {
        throw Error('画师例图须为 16 MiB 内的 PNG、JPEG、WebP 或 AVIF。');
    }
    const clean=await withPixels(host,source,async (picture,width,height)=>{
        if(!dimensions(width,height))throw Error('画师例图边长至多 4096，像素不超过 1200 万。');
        const canvas=host.document.createElement('canvas');
        canvas.width=width;canvas.height=height;
        const context=canvas.getContext('2d');
        if(!context)throw Error('当前浏览器不能准备例图。');
        context.drawImage(picture,0,0);
        return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('PNG 例图导出失败。')),'image/png'));
    });
    const {sha256}=await inspectPng(clean,host.crypto);
    return {id:sha256,sha256,name,blob:clean};
}

/** A marked example package always carries its own verified pixels, never local storage IDs. */
export async function prepareArtistExampleImport(host,rows) {
    const images=new Map(),verified=[];
    let total=0;
    for(const row of rows){
        if(row?.kind!=='artist'||row.payload?.artistExamples===undefined){verified.push(row);continue;}
        const {payload}=row;
        readArtistString(payload.artist);
        if(payload.artistExamples!==1||!Array.isArray(payload.images)||!payload.images.length||payload.images.length>24) {
            throw Error('画师例图包须含 1 至 24 张例图。');
        }
        const seen=new Set(),references=[];
        for(const item of payload.images){
            if(!SHA256.test(item?.sha256??'')||item.assetId!==undefined)throw Error('画师例图包缺少有效的内容指纹。');
            const blob=item.blob;
            const value=await inspectPng(blob,host.crypto);
            if(value.sha256!==item.sha256)throw Error('例图与包内指纹不符，未导入素材。');
            if(seen.has(value.sha256))continue;
            seen.add(value.sha256);
            const assetId=artistExampleAssetId(value.sha256);
            if(!images.has(assetId)){
                total+=blob.size;
                if(total>48*1024*1024)throw Error('画师例图包超过 48 MiB 原图上限。');
                await withPixels(host,blob,(_image,width,height)=>{
                    if(width!==value.width||height!==value.height)throw Error('画师例图解码后尺寸不符。');
                });
                images.set(assetId,blob);
            }
            references.push({id:value.sha256,sha256:value.sha256,assetId,
                name:typeof item.name==='string'?item.name.slice(0,120):'关联例图'});
        }
        verified.push({...row,payload:{...payload,images:references}});
    }
    return {rows:verified,images};
}

/** Store resources and the referenced PNG bytes in one existing library transaction. */
export async function commitArtistExampleImport(library,{rows,images}) {
    const extra=[];
    for(const [assetId,blob] of images){
        const current=await library.getStyleImage(assetId);
        if(current){
            const read=await inspectPng(current,globalThis.crypto);
            if(artistExampleAssetId(read.sha256)!==assetId)throw Error('本机已有同编号例图损坏，请先修复素材库。');
        } else extra.push({key:['style',assetId],value:blob});
    }
    await library.applyAssetMerge({expectedRevision:await library.revision(),records:{
        resourceCatalog:rows.map(row=>({key:row.id,value:row})),
        identityImages:extra
    }});
}
