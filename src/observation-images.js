import {normalizePoseRegions} from './image-observation.js';

const MAX_IMAGE_BYTES=16*1024*1024;
const MIME=new Set(['image/png','image/jpeg','image/webp','image/avif']);
function base64(bytes){let binary='';for(let index=0;index<bytes.length;index+=32768)binary+=String.fromCharCode(...bytes.subarray(index,index+32768));return btoa(binary);}
async function signature(bytes){
    if(globalThis.crypto?.subtle){const result=await globalThis.crypto.subtle.digest('SHA-256',bytes);return 'sha256:'+Array.from(new Uint8Array(result),n=>n.toString(16).padStart(2,'0')).join('');}
    // Comparison fallback for older embedded views; this is not authentication.
    let a=2166136261,b=2246822519;for(const byte of bytes){a=Math.imul(a^byte,16777619);b=Math.imul(b^byte,3266489917);}return 'comparison:'+bytes.length+':'+(a>>>0).toString(16)+':'+(b>>>0).toString(16);
}
function decodeDataUrl(value){
    const match=typeof value==='string'&&/^data:(image\/(?:png|jpeg|webp|avif));base64,([a-z0-9+/=\r\n]+)$/i.exec(value);
    if(!match)throw Error('观察任务需要原图像素，请提供PNG、JPEG、WebP或AVIF图片。');
    if(match[2].length>Math.ceil(MAX_IMAGE_BYTES/3)*4+16)throw Error('单张观察原图超过16MiB，请先缩小图片。');
    let binary;try{binary=atob(match[2]);}catch{throw Error('观察原图的Base64内容不完整。');}
    return {mime:match[1].toLowerCase(),bytes:Uint8Array.from(binary,character=>character.charCodeAt(0))};
}
function recognizableImage(bytes,mime){
    const ascii=(start,length)=>String.fromCharCode(...bytes.subarray(start,start+length));
    if(mime==='image/png')return bytes.length>=24&&[137,80,78,71,13,10,26,10].every((value,index)=>bytes[index]===value)&&ascii(12,4)==='IHDR';
    if(mime==='image/jpeg')return bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
    if(mime==='image/webp')return bytes.length>=16&&ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP';
    if(mime==='image/avif')return bytes.length>=16&&ascii(4,4)==='ftyp'&&/avif|avis/.test(ascii(8,Math.min(56,bytes.length-8)));
    return false;
}
/** Local preparation only. No metadata parser, URL download or external request is used. */
export async function prepareObservationImages(images,{signal,maxImages=6,maxTotalBytes=32*1024*1024}={}){
    if(!Array.isArray(images)||!images.length||images.length>maxImages)throw Error('这次观察请选择1—'+maxImages+'张原图。');
    const ids=new Set(),prepared=[];let total=0;
    for(const image of images){
        signal?.throwIfAborted();
        if(typeof image?.id!=='string'||!image.id||image.id.length>200||ids.has(image.id))throw Error('请为每张观察原图保留不同编号。');ids.add(image.id);
        let bytes,mime;
        if(image.blob instanceof Blob){
            mime=image.blob.type.toLowerCase();if(!MIME.has(mime)||!image.blob.size||image.blob.size>MAX_IMAGE_BYTES)throw Error('观察原图须为PNG、JPEG、WebP或AVIF，单张不超过16MiB。');
            bytes=new Uint8Array(await image.blob.arrayBuffer());
        }else ({bytes,mime}=decodeDataUrl(image.url));
        if(!bytes.length||bytes.length>MAX_IMAGE_BYTES)throw Error('观察原图为空或超过16MiB。');
        if(!recognizableImage(bytes,mime))throw Error('观察原图像素头与声明格式不一致，请重新选择可打开的原图。');
        total+=bytes.length;if(total>maxTotalBytes)throw Error('这批观察原图合计超过32MiB，请减少张数或先缩小图片。');
        const sourceSignature=await signature(bytes);signal?.throwIfAborted();
        prepared.push({id:image.id,url:'data:'+mime+';base64,'+base64(bytes),mime,bytes:bytes.length,sourceSignature});
    }
    return prepared;
}
export function observationImageSources(images){return images.map(({id,mime,bytes,sourceSignature})=>({id,mime,bytes,sourceSignature}));}

/** Crop the original pixels. Borrowing paint, edit masks and other images are never used. */
export async function cropObservationRegions(host,images,regions,{signal,maxSide=1024}={}){
    const selected=normalizePoseRegions(regions,images),prepared=await prepareObservationImages(images,{signal}),decoded=new Map(),details=[];
    if(!Number.isInteger(maxSide)||maxSide<128||maxSide>2048)throw Error('局部复核图片尺寸无效。');
    for(const region of selected){
        signal?.throwIfAborted();const source=prepared.find(image=>image.id===region.imageId);
        let image=decoded.get(source.id);
        if(!image){image=new host.Image();image.src=source.url;await image.decode();decoded.set(source.id,image);}
        const [left,top,right,bottom]=region.region,sourceX=Math.max(0,Math.floor(left/1000*image.naturalWidth)),sourceY=Math.max(0,Math.floor(top/1000*image.naturalHeight));
        const sourceWidth=Math.max(1,Math.min(image.naturalWidth-sourceX,Math.ceil((right-left)/1000*image.naturalWidth))),sourceHeight=Math.max(1,Math.min(image.naturalHeight-sourceY,Math.ceil((bottom-top)/1000*image.naturalHeight)));
        const scale=maxSide/Math.max(sourceWidth,sourceHeight),canvas=host.document.createElement('canvas');canvas.width=Math.max(1,Math.round(sourceWidth*scale));canvas.height=Math.max(1,Math.round(sourceHeight*scale));
        const context=canvas.getContext('2d');if(!context)throw Error('当前浏览器不能裁切局部原图。');
        context.drawImage(image,sourceX,sourceY,sourceWidth,sourceHeight,0,0,canvas.width,canvas.height);signal?.throwIfAborted();
        details.push({id:region.id,imageId:source.id,sourceRegion:[...region.region],sourceSignature:source.sourceSignature,
            sourcePixels:[sourceWidth,sourceHeight],detailPixels:[canvas.width,canvas.height],url:canvas.toDataURL('image/png')});
    }
    return details;
}
