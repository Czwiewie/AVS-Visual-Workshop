const SENDABLE=new Set(['image/png','image/jpeg','image/webp']);
const DEFAULT_MAX_BYTES=16*1024*1024;
function encode(bytes){let binary='';for(let at=0;at<bytes.length;at+=32768)binary+=String.fromCharCode(...bytes.subarray(at,at+32768));return btoa(binary);}
function validHeader(bytes,type){
    const ascii=(start,count)=>String.fromCharCode(...bytes.subarray(start,start+count));
    if(type==='image/png')return bytes.length>=24&&[137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n)&&ascii(12,4)==='IHDR';
    if(type==='image/jpeg')return bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
    return type==='image/webp'&&bytes.length>=16&&ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP';
}
function validBlob(blob,maxBytes,label){
    if(!blob||typeof blob.arrayBuffer!=='function'||typeof blob.type!=='string'||!Number.isFinite(blob.size)||blob.size<=0)throw Error(label+'没有可读取的真实图片文件。');
    if(blob.size>maxBytes)throw Error(label+'超过'+Math.round(maxBytes/1024/1024*100)/100+'MiB上限，请减少图片尺寸；原图没有被截短。');
}
function convertedBlob(value,maxBytes){
    if(value&&typeof value.arrayBuffer==='function')return value;
    const match=typeof value==='string'&&/^data:image\/png;base64,([a-z0-9+/=\r\n]+)$/i.exec(value);
    if(!match)throw Error('浏览器转换没有返回PNG像素，请重新选择可打开的原图。');
    if(match[1].length>Math.ceil(maxBytes/3)*4+16)throw Error('转换后的PNG超过发送上限；本轮没有截短或丢弃原图。');
    let binary;try{binary=atob(match[1]);}catch{throw Error('转换后的PNG内容不完整。');}
    return new Blob([Uint8Array.from(binary,char=>char.charCodeAt(0))],{type:'image/png'});
}

/** Preserve sendable image bytes; unsupported image formats need an explicit local renderer. */
export async function characterReferencePayload(original,{raster,signal,maxBytes=DEFAULT_MAX_BYTES}={}){
    if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>64*1024*1024)throw Error('人物原图发送大小上限无效。');
    signal?.throwIfAborted();validBlob(original,maxBytes,'人物原图');
    const originalType=original.type.toLowerCase();
    if(!originalType.startsWith('image/'))throw Error('人物参考需要图片文件，不能把其它文件当图片发送。');
    let blob=original,converted=false;
    if(!SENDABLE.has(originalType)){
        if(typeof raster!=='function')throw Error('当前原图格式需要先由浏览器转为PNG；原图仍保留，本轮未发送。');
        blob=convertedBlob(await raster(original),maxBytes);converted=true;signal?.throwIfAborted();
        if(blob.type!=='image/png')throw Error('其它图片格式需要转为PNG后发送，转换结果格式不正确。');
    }
    validBlob(blob,maxBytes,'本次发送图片');const type=blob.type.toLowerCase();
    if(!SENDABLE.has(type)||blob.type!==type)throw Error('发送图片的格式声明不一致。');
    const bytes=new Uint8Array(await blob.arrayBuffer());signal?.throwIfAborted();
    if(bytes.length!==blob.size||!validHeader(bytes,type))throw Error('人物参考的格式声明与实际图片内容不一致；本轮未发送。');
    return {type,data:encode(bytes),blob,conversion:{converted,sourceType:originalType,outputType:type,sourceBytes:original.size,outputBytes:blob.size}};
}
