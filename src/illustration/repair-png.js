// A Canvas round trip can change an unpainted semi-transparent pixel.
// For standard non-interlaced 8-bit RGBA outputs copy those channels directly.
// Repack just the bitmap. Never copy generation metadata into the new file.
import {crc32} from '../image-metadata.js';
function paeth(a,b,c){
    const p=a+b-c,x=Math.abs(p-a),y=Math.abs(p-b),z=Math.abs(p-c);
    return x<=y&&x<=z?a:y<=z?b:c;
}
function chunk(tag,data){
    const out=new Uint8Array(data.length+12),dv=new DataView(out.buffer);
    dv.setUint32(0,data.length);
    out.set(new TextEncoder().encode(tag),4);out.set(data,8);
    dv.setUint32(out.length-4,crc32(out.subarray(4,-4)));return out;
}
async function inflateExact(parts,n){
    const reader=new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
    const out=new Uint8Array(n);let offset=0;
    for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        if(offset+value.length>n){await reader.cancel();return;}
        out.set(value,offset);offset+=value.length;
    }
    if(offset===n)return out;
}
export async function preservePNG(original,selection,rgba){
    const {width:w,height:h,data}=selection;
    if(!original||original.type!=='image/png'||original.size>33554432||w*h>4194304||
       !globalThis.CompressionStream||!globalThis.DecompressionStream)return;
    const a=new Uint8Array(await original.arrayBuffer()),dv=new DataView(a.buffer);
    if(a.length<45||dv.getUint32(0)!==0x89504e47||dv.getUint32(4)!==0xd0a1a0a||dv.getUint32(8)!==13||
       dv.getUint32(12)!==0x49484452||dv.getUint32(16)!==w||dv.getUint32(20)!==h||
       a[24]!==8||a[25]!==6||a[26]||a[27]||a[28])return;
    const parts=[];
    for(let at=33;at+12<=a.length;){
        const len=dv.getUint32(at),type=dv.getUint32(at+4);
        if(at+len+12>a.length||type===0x6163544c||type===0x69434350||parts.length>4096)return;
        if(type===0x49444154)parts.push(a.subarray(at+8,at+8+len));
        if(type===0x49454e44)break;
        at+=12+len;
    }
    if(!parts.length)return;
    const stride=w*4+1,raw=await inflateExact(parts,h*stride);
    if(!raw)return;
    for(let j=0;j<raw.length;j+=stride){
        const f=raw[j];if(f>4)return;raw[j]=0;
        if(!f)continue;
        for(let i=j+1;i<j+stride;i++){
            const left=i>j+4?raw[i-4]:0,up=j?raw[i-stride]:0,ul=j&&i>j+4?raw[i-stride-4]:0;
            raw[i]+=f===1?left:f===2?up:f===3?(left+up)>>1:paeth(left,up,ul);
        }
    }
    // Decode the whole source before changing pixels used by PNG's Up filter.
    for(let y=0;y<h;y++){
        const row=y*stride;
        for(let p=y*w*4,i=row+1;i<row+stride;i+=4,p+=4)if(data[p+3]){
            raw[i]=rgba[p];raw[i+1]=rgba[p+1];raw[i+2]=rgba[p+2];raw[i+3]=rgba[p+3];
        }
        for(let i=row+stride-1;i>row+4;i--)raw[i]-=raw[i-4];
        raw[row]=1;
    }
    const stream=new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'));
    const compressed=new Uint8Array(await new Response(stream).arrayBuffer());
    return new Blob([a.subarray(0,33),chunk('IDAT',compressed),chunk('IEND',new Uint8Array())],{type:'image/png'});
}

