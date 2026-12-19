// The gallery always keeps the original blob. Derivatives only go to the analysis channel.
async function urlOf(blob){
    return new Promise((resolve,reject)=>{
        const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('无法读取图片文件。'));r.readAsDataURL(blob);
    });
}
export async function analysisViews(blob,mode,raster){
    if(mode==='original')return urlOf(blob);
    const whole=await raster(blob,mode==='economy'?1536:2560);
    if(mode!=='detail')return whole;
    const url=URL.createObjectURL(blob),img=new Image();
    try{
        img.src=url;await img.decode();
        const w=img.naturalWidth,h=img.naturalHeight;
        if(Math.max(w,h)<=1200)return whole;
        const canvas=document.createElement('canvas');canvas.width=canvas.height=160;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(img,0,0,160,160);
        const values=ctx.getImageData(0,0,160,160).data;
        const tw=Math.min(1024,w),th=Math.min(1024,h),regions=[];
        // Rank non-overlapping native pixel crops by local edge energy.
        for(let r=0;r<5;r++)for(let c=0;c<5;c++){
            const x=Math.round((w-tw)*c/4),y=Math.round((h-th)*r/4);
            let score=0;
            for(let j=Math.max(1,Math.floor(160*y/h));j<Math.floor(160*(y+th)/h);j++)
                for(let i=Math.max(1,Math.floor(160*x/w));i<Math.floor(160*(x+tw)/w);i++)
                    for(let k=0;k<4;k++){
                        const n=(j*160+i)*4+k;score+=Math.abs(values[n]-values[n-4])+Math.abs(values[n]-values[n-640]);
                    }
            regions.push({x,y,score});
        }
        const picks=[],out=[whole];canvas.width=tw;canvas.height=th;
        for(const p of regions.sort((a,b)=>b.score-a.score)){
            if(!p.score||picks.some(q=>Math.abs(q.x-p.x)<tw*.8&&Math.abs(q.y-p.y)<th*.8))continue;
            ctx.clearRect(0,0,tw,th);ctx.drawImage(img,p.x,p.y,tw,th,0,0,tw,th);
            out.push(canvas.toDataURL('image/png'));picks.push(p);
            if(picks.length===2)break;
        }
        return out;
    }finally{URL.revokeObjectURL(url);}
}
export async function readPortraitFile(library,binding){
    const blob=await library.getStyleImage(binding.portrait.imageId);
    if(!blob)throw Error('人物原图未随备份带入或已移除，请重新选择此人的参考图。');
    const data=(await urlOf(blob)).split(',')[1];
    return {type:blob.type,blob,data,token:binding.imageToken};
}
export const portraits=settings=>Object.entries(settings?.identityBindings||{}).flatMap(([scope,rows])=>
    Object.entries(rows||{}).filter(([,v])=>v&&typeof v.imageToken==='string'&&v.imageToken).map(([id,binding])=>({scope,id,binding})));
export async function packPortraits(clean,library,warnings){
    const originals=new Map();
    for(const {scope,id,binding} of portraits(clean)){
        if(binding.portrait?.imageId)continue;
        const row=await library.getIdentityImage?.(JSON.stringify([scope,id]));
        if(!row?.blob||row.token!==binding.imageToken){warnings.push('未找到人物原图 · '+id+'，请重新绑定。');continue;}
        const key='portrait-'+crypto.randomUUID();
        binding.portrait={imageId:key};originals.set(key,row.blob);
    }
    return originals;
}
export function checkPortraits(settings,images,warnings){
    const ids=new Set(images.filter(r=>['image/png','image/jpeg','image/webp'].includes(r.type)).map(r=>r.id));
    for(const {id,binding} of portraits(settings)){
        if(!ids.has(binding.portrait?.imageId)){
            const msg='未找到人物原图 · '+id+'，请重新绑定。';
            if(!warnings.includes(msg))warnings.push(msg);
        }
    }
    return warnings;
}

