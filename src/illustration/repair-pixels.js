import {preservePNG} from './repair-png.js';
import {editMaskPixels} from '../inpaint.js';

const png=canvas=>new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('无法导出修复图片。')),'image/png'));
function surface(host,w,h){
    const canvas=host.document.createElement('canvas');
    canvas.width=w;canvas.height=h;return canvas;
}
export async function withPixels(host,blob,fn){
    if(!blob?.size||blob.size>32*1024*1024)throw Error('原图不存在或超过 32 MiB。');
    const url=host.URL.createObjectURL(blob);
    try{
        const image=new host.Image();image.src=url;await image.decode();
        if(!image.naturalWidth||!image.naturalHeight)throw Error('无法读取成图尺寸。');
        return await fn(image,image.naturalWidth,image.naturalHeight);
    }finally{host.URL.revokeObjectURL(url);}
}
export async function maskedSource(host,blob,boxes,protocol){
    return withPixels(host,blob,async(image,w,h)=>{
        if(w*h>4194304||Math.max(w,h)>4096)throw Error('遮罩原图过大。');
        const canvas=surface(host,w,h),ctx=canvas.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(image,0,0);
        const original=await png(canvas);
        ctx.clearRect(0,0,w,h);
        for(const [l,t,r,b] of boxes)ctx.fillRect(l,t,r-l,b-t);
        const selection=ctx.getImageData(0,0,w,h),pixels=editMaskPixels(selection,protocol);
        if(pixels.selected>w*h*.35)throw Error('合计选区过大，请减少所选问题。');
        // Mask boundaries may be visible in relay results. Supply a small collar
        // for generation only. Keep the user's exact selection for compositing.
        let paint=pixels;
        if(protocol==='nai'){
            const edge=Math.min(24,Math.max(4,Math.round(Math.min(w,h)*.023)));
            ctx.clearRect(0,0,w,h);
            for(const [l,t,r,b] of boxes)ctx.fillRect(l-edge,t-edge,r-l+2*edge,b-t+2*edge);
            const wider=editMaskPixels(ctx.getImageData(0,0,w,h),protocol);
            if(wider.selected<=w*h*.35)paint=wider;
            selection.avsSource=blob;
            selection.avsFeather=Math.min(16,Math.max(3,Math.round(Math.min(w,h)/55)));
        }
        const mask=ctx.createImageData(w,h);mask.data.set(paint.data);ctx.putImageData(mask,0,0);
        return {width:w,height:h,image:original,mask:await png(canvas),selection};
    });
}

// Two short sweeps compute the distance to the unselected area. The blend
// runs inward only, including for disjoint corrections and hand-erased holes.
export function blendSelection(original,generated,selection,feather){
    const {width:w,height:h,data}=selection;
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>4194304||
        !Number.isInteger(feather)||feather<1||feather>16||
        [original,generated,data].some(a=>a?.length!==w*h*4))throw Error('返工图与选区尺寸不一致。');
    const d=new Uint8Array(w*h);
    for(let i=0;i<d.length;i++)if(data[i*4+3])d[i]=Math.min(feather,i%w?d[i-1]+1:feather,i>=w?d[i-w]+1:feather);
    let changed=0,selected=0;
    for(let i=d.length-1;i>=0;i--){
        if(!d[i])continue;
        d[i]=Math.min(d[i],i%w<w-1?d[i+1]+1:feather,i<d.length-w?d[i+w]+1:feather);
        selected++;
        const offset=i*4;
        let different=false;
        for(let channel=0;channel<4;channel++){
            const j=offset+channel,old=original[j];
            original[j]=Math.round(old+(generated[j]-old)*d[i]/feather);
            if(original[j]!==old)different=true;
        }
        if(different)changed++;
    }
    if(!selected)throw Error('选区为空。');
    return {changed,selected};
}
export async function protectOutside(host,original,returned,selection){
    const {width:w,height:h}=selection;
    if(w*h>4194304||Math.max(w,h)>4096)throw Error('选区过大。');
    const canvas=surface(host,w,h),ctx=canvas.getContext('2d',{willReadFrequently:true});
    await withPixels(host,original,(image,width,height)=>{
        if(width!==w||height!==h)throw Error('选区和原图不一致。');
        ctx.drawImage(image,0,0);
    });
    const base=ctx.getImageData(0,0,w,h);ctx.clearRect(0,0,w,h);
    await withPixels(host,returned,(image,width,height)=>{
        if(Math.abs(width*h/(height*w)-1)>.01)throw Error('回图宽高比变化超过 1%，已停止合成，原图保留。');
        ctx.drawImage(image,0,0,w,h);
    });
    const result=blendSelection(base.data,ctx.getImageData(0,0,w,h).data,selection,selection.avsFeather||Math.max(1,Math.min(6,Math.round(Math.min(w,h)/300))));
    if(!result.changed)throw Error('选区像素没有变化，已保留原图，本轮不再重试。');
    const exact=await preservePNG(selection.avsSource||original,selection,base.data).catch(()=>null);
    if(exact)return exact;
    ctx.putImageData(base,0,0);
    return png(canvas);
}
