const keys=['feet','contacts','hands','faces','props'];
function valid(b){return Array.isArray(b)&&b.length===4&&b.every(n=>Number.isInteger(n)&&n>=0&&n<=1000)&&b[0]<b[2]&&b[1]<b[3];}
function pad([a,b,c,d]){
    const w=Math.max(16,(c-a)*.22),h=Math.max(16,(d-b)*.22);
    return [Math.max(0,Math.floor(a-w)),Math.max(0,Math.floor(b-h)),Math.min(1000,Math.ceil(c+w)),Math.min(1000,Math.ceil(d+h))];
}
function close([a,b,c,d],[x,y,z,w]){
    const common=Math.max(0,Math.min(c,z)-Math.max(a,x))*Math.max(0,Math.min(d,w)-Math.max(b,y));
    return common/Math.min((c-a)*(d-b),(z-x)*(w-y))>.76;
}
export function detailSlots(areas,contexts){
    const list=[];
    for(const key of keys)for(const [index,area] of areas.entries()){
        if(contexts&&(!contexts[index]?.audit||contexts[index].audit.referenceOnly||!Array.isArray(area?.review)))continue;
        if(!Array.isArray(area?.[key]))continue;
        for(const raw of area[key].slice(0,12)){
            if(!valid(raw))continue;
            const box=pad(raw);
            if((box[2]-box[0])*(box[3]-box[1])>600000||list.some(r=>r.index===index&&close(r.box,box)))continue;
            list.push({key,index,box});
        }
    }
    // Spread the first four crops across panels instead of exhausting them on a single frame.
    const counts=new Map();
    for(const s of list){s.rank=counts.get(s.index)||0;counts.set(s.index,s.rank+1);}
    return list.sort((a,b)=>a.rank-b.rank).slice(0,4).map(({key,index,box},i)=>({id:i+1,key,index,box}));
}
export async function cropDetails(host,blobs,slots,signal){
    const crops=[];
    for(const s of slots.slice(0,4)){
        signal.throwIfAborted();
        const src=host.URL.createObjectURL(blobs[s.index]),image=new host.Image();
        try{
            image.src=src;await image.decode();signal.throwIfAborted();
            const w=image.naturalWidth,h=image.naturalHeight;
            const [l,t,r,b]=s.box.map((n,i)=>Math.round(n*(i%2?h:w)/1000));
            if(r-l<8||b-t<8)continue;
            const scale=Math.min(3,768/Math.max(r-l,b-t)),canvas=host.document.createElement('canvas');
            canvas.width=Math.round((r-l)*scale);canvas.height=Math.round((b-t)*scale);
            const ctx=canvas.getContext('2d');ctx.imageSmoothingQuality='high';
            ctx.drawImage(image,l,t,r-l,b-t,0,0,canvas.width,canvas.height);
            crops.push({...s,url:canvas.toDataURL('image/png')});
            canvas.width=canvas.height=1;
        }finally{host.URL.revokeObjectURL(src);}
    }
    return crops;
}
export function mergeDetails(regions,crops,result){
    if(!Array.isArray(result?.details)||result.details.length!==crops.length)throw Error('缺少细节复核结果。');
    const merged=regions.map(a=>Array.isArray(a?.review)?{...a,review:[...a.review]}:a);
    for(const {id,index} of crops){
        const entry=result.details.find(o=>o?.id===id);
        if(!Array.isArray(entry?.review))throw Error('局部复核编号无效。');
        const a=merged[index];a.detailCount=(a.detailCount||0)+1;
        for(const r of entry.review)if(a.review.length<3&&!a.review.some(x=>x.why===r.why||x.fix===r.fix))a.review.push(r);
    }
    return merged;
}
