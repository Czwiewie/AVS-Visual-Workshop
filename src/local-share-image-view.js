import {inspectLocalSharePng,localShareAttachmentName,LOCAL_SHARE_LIMITS as limits} from './local-share-attachments.js';

const pngSignature=[137,80,78,71,13,10,26,10];
const jpegFrames=new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf]);
const textAt=(bytes,start,end)=>String.fromCharCode(...bytes.subarray(start,end));
const isPng=bytes=>bytes.length>=45&&pngSignature.every((value,index)=>bytes[index]===value)&&textAt(bytes,12,16)==='IHDR';
const shaPattern=/^[a-f0-9]{64}$/;
const sourceTypes=['image/png','image/jpeg','image/webp'];

function imageDimensions(bytes,type){
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    if(type==='image/png'&&isPng(bytes)){
        for(let start=8;start+12<=bytes.length;){
            const kind=textAt(bytes,start+4,start+8);
            if(kind==='acTL')throw Error('请选择静态例图。');
            if(kind==='IDAT')break;
            start+=view.getUint32(start)+12;
        }
        return {width:view.getUint32(16),height:view.getUint32(20)};
    }
    if(type==='image/jpeg'&&bytes[0]===0xff&&bytes[1]===0xd8){
        for(let start=2;start+4<bytes.length;){
            if(bytes[start++]!==0xff)break;
            while(bytes[start]===0xff)start++;
            const marker=bytes[start++];
            if(marker===0xda||marker===0xd9||start+2>bytes.length)break;
            const length=view.getUint16(start);
            if(length<2||start+length>bytes.length)break;
            if(jpegFrames.has(marker)){
                if(length<8)break;
                return {width:view.getUint16(start+5),height:view.getUint16(start+3)};
            }
            start+=length;
        }
    }
    if(type==='image/webp'&&bytes.length>=30&&textAt(bytes,0,4)==='RIFF'&&textAt(bytes,8,12)==='WEBP'&&view.getUint32(4,true)+8===bytes.length){
        const kind=textAt(bytes,12,16);
        if(kind==='VP8X'&&view.getUint32(16,true)===10){
            if(bytes[20]&2)throw Error('请选择静态例图。');
            const read24=index=>bytes[index]+bytes[index+1]*256+bytes[index+2]*65536;
            return {width:1+read24(24),height:1+read24(27)};
        }
        if(kind==='VP8L'&&bytes[20]===0x2f){
            const packed=view.getUint32(21,true);
            return {width:1+(packed&0x3fff),height:1+((packed>>>14)&0x3fff)};
        }
        if(kind==='VP8 '&&bytes[23]===0x9d&&bytes[24]===1&&bytes[25]===0x2a)
            return {width:view.getUint16(26,true)&0x3fff,height:view.getUint16(28,true)&0x3fff};
    }
    throw Error('文件内容与 PNG、JPEG 或 WebP 格式不符。');
}

function checkDimensions({width,height}){
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>limits.dimension||height>limits.dimension||width*height>limits.pixels)
        throw Error('例图解码尺寸超出上限。');
}

async function digest(host,bytes){
    if(!host.crypto?.subtle)throw Error('当前页面无法核对例图 SHA-256，请使用本地酒馆或 HTTPS。');
    return [...new Uint8Array(await host.crypto.subtle.digest('SHA-256',bytes))].map(value=>value.toString(16).padStart(2,'0')).join('');
}

function base64(bytes){
    let input='';
    for(let start=0;start<bytes.length;start+=32768)input+=String.fromCharCode(...bytes.subarray(start,start+32768));
    return btoa(input);
}

async function withDecodedImage(host,blob,use){
    if(typeof host.createImageBitmap==='function'){
        const image=await host.createImageBitmap(blob);
        try{return await use(image,image.width,image.height);}
        finally{image.close();}
    }
    const url=host.URL.createObjectURL(blob);
    try{
        const image=new host.Image();
        image.src=url;
        await image.decode();
        return await use(image,image.naturalWidth,image.naturalHeight);
    }finally{host.URL.revokeObjectURL(url);}
}

export async function prepareLocalShareFiles(host,files,existing=[]){
    if(!files.length||existing.length+files.length>limits.count)throw Error('每帖最多选择 '+limits.count+' 张例图。');
    if(files.some(file=>!sourceTypes.includes(file.type)||file.size<1||file.size>limits.bytes))
        throw Error('请选择有效的 PNG、JPEG 或 WebP，单张不超过 2 MiB。');
    if(files.reduce((total,file)=>total+file.size,0)>limits.total)throw Error('本次选择超过 8 MiB。');
    const known=new Set(existing.map(item=>item.sha256)),added=[];
    let total=existing.reduce((size,item)=>size+item.bytes,0);
    for(const file of files){
        const source=new Uint8Array(await file.arrayBuffer());
        const header=imageDimensions(source,file.type);
        checkDimensions(header);
        const image=await withDecodedImage(host,file,async(pixels,width,height)=>{
            checkDimensions({width,height});
            if(!(width===header.width&&height===header.height||file.type==='image/jpeg'&&width===header.height&&height===header.width))
                throw Error('例图解码尺寸与文件内容不一致。');
            const canvas=host.document.createElement('canvas');
            canvas.width=width;canvas.height=height;
            const context=canvas.getContext('2d');
            if(!context)throw Error('当前浏览器无法准备例图。');
            context.drawImage(pixels,0,0);
            return new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('本机例图转为 PNG 失败。')),'image/png'));
        });
        if(image.type!=='image/png'||image.size<1||image.size>limits.bytes)throw Error('转换后的例图 PNG 超出单件 2 MiB 上限。');
        const bytes=new Uint8Array(await image.arrayBuffer()),{width,height}=inspectLocalSharePng(bytes);
        const sha256=await digest(host,bytes);
        if(known.has(sha256))throw Error('选中的例图包含重复图像。草稿附件已保留。');
        total+=bytes.length;
        if(total>limits.total)throw Error('全部例图转为 PNG 后超过 8 MiB。');
        known.add(sha256);
        added.push({name:localShareAttachmentName(file.name||'例图'),mime:'image/png',sha256,data:base64(bytes),bytes:bytes.length,width,height,source:'本机选择'});
    }
    return [...existing,...added];
}

export async function verifyLocalShareExamples(host,examples=[],{withBlob=false}={}){
    if(!Array.isArray(examples)||examples.length>limits.count)throw Error('服务返回的例图数量无效。');
    let total=0;
    const known=new Set(),verified=[];
    for(const item of examples){
        const {name,mime,sha256,data,bytes,width,height}=item??{};
        if(typeof name!=='string'||!name||localShareAttachmentName(name)!==name||mime!=='image/png'||!shaPattern.test(sha256)||known.has(sha256)||
            !Number.isSafeInteger(bytes)||bytes<1||bytes>limits.bytes||typeof data!=='string'||data.length!==4*Math.ceil(bytes/3)||
            !/^[a-z0-9+/]+={0,2}$/i.test(data))
            throw Error('服务返回的例图信息无效。');
        checkDimensions({width,height});
        total+=bytes;
        if(total>limits.total)throw Error('服务返回的例图总量超出限制。');
        const contents=Uint8Array.from(atob(data),character=>character.charCodeAt(0));
        const size=inspectLocalSharePng(contents);
        if(contents.length!==bytes||width!==size.width||height!==size.height||sha256!==await digest(host,contents))
            throw Error('例图的尺寸、长度或 SHA-256 与已提交记录不符。');
        known.add(sha256);
        verified.push({name,mime,sha256,data,bytes,width,height,source:'本机已提交',...(withBlob&&{blob:new Blob([contents],{type:mime})})});
    }
    return verified;
}

export const localShareSaveExamples=examples=>examples.map(({name,mime,sha256,data,width,height})=>({name,mime,sha256,data,width,height}));
