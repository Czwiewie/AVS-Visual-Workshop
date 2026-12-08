import {crc32} from './image-metadata.js';

const MIB=1024*1024;
export const LOCAL_SHARE_LIMITS=Object.freeze({
    count:6,bytes:2*MIB,total:8*MIB,dimension:2048,pixels:2048*2048,note:500,name:160,
});

const signature=[137,80,78,71,13,10,26,10];
const channelCounts={0:1,2:3,4:2,6:4};
const colorChunks={cHRM:32,gAMA:4,pHYs:9,sRGB:1};
const invalid=()=>Error('例图须为可解码的静态 PNG，且不含附带文本或其它文件。');

export function localShareAttachmentName(name){
    if(typeof name!=='string'||!name.trim()||name.length>LOCAL_SHARE_LIMITS.name
        ||/[\/\\\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(name)||['.','..'].includes(name.trim()))
        throw Error('例图来源须为有效的本地文件名。');
    return name.trim();
}

export function inspectLocalSharePng(bytes){
    if(!(bytes instanceof Uint8Array)||bytes.length<57||bytes.length>LOCAL_SHARE_LIMITS.bytes
        ||!signature.every((byte,index)=>bytes[index]===byte))throw invalid();
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const compressed=[],seen=new Set();
    let width,height,rowBytes;
    let offset=signature.length,chunks=0;
    while(offset<=bytes.length-12&&++chunks<=1024){
        const size=view.getUint32(offset),start=offset+8,end=start+size;
        if(end+4>bytes.length||crc32(bytes.subarray(offset+4,end))!==view.getUint32(end))throw invalid();
        const type=String.fromCharCode(...bytes.subarray(offset+4,start));
        if(chunks===1){
            if(type!=='IHDR'||size!==13)throw invalid();
            width=view.getUint32(start);height=view.getUint32(start+4);
            if(!width||!height||width>LOCAL_SHARE_LIMITS.dimension||height>LOCAL_SHARE_LIMITS.dimension
                ||width*height>LOCAL_SHARE_LIMITS.pixels)throw Error('例图解码尺寸超过上限。');
            const channels=channelCounts[bytes[start+9]];
            if(bytes[start+8]!==8||!channels||bytes[start+10]||bytes[start+11]||bytes[start+12])throw invalid();
            rowBytes=width*channels+1;
        }else if(type==='IDAT'){
            compressed.push(bytes.subarray(start,end));
        }else if(type==='IEND'){
            if(size!==0||end+4!==bytes.length||!compressed.some(chunk=>chunk.length))throw invalid();
            return {width,height,rowBytes,compressed};
        }else{
            if(!Object.hasOwn(colorChunks,type)||size!==colorChunks[type]||seen.has(type)||compressed.length
                ||type==='sRGB'&&bytes[start]>3||type==='gAMA'&&!view.getUint32(start)
                ||type==='pHYs'&&bytes[start+8]>1)throw invalid();
            seen.add(type);
        }
        offset=end+4;
    }
    throw invalid();
}
