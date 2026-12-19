// Optional local measurement when no visual assessment is available. Only near-white
// or near-black runs are candidates. Never infer subjects or speaker locations.
const n=32,side=n*4;
export function inkFreeAreas(data){
    if(data?.length!==side*side*4)return [];
    const found=[];
    for(const dark of [false,true]){
        const heights=new Uint8Array(n+1);
        for(let y=0;y<n;y++){
            const stack=[];
            for(let x=0;x<=n;x++){
                if(x<n){
                    let ok=true;
                    for(let v=0;v<4&&ok;v++)for(let u=0;u<4;u++){
                        const i=4*((y*4+v)*side+x*4+u);
                        if(data[i+3]<248||(dark?Math.max(data[i],data[i+1],data[i+2])>29:Math.min(data[i],data[i+1],data[i+2])<230)){ok=false;break;}
                    }
                    heights[x]=ok?heights[x]+1:0;
                }
                let start=x;
                while(stack.length&&stack.at(-1).h>heights[x]){
                    const {left,h}=stack.pop();start=left;
                    if(x-left<4||h<4)continue;
                    const r=[left+0.5,y+1.5-h,x-0.5,y+0.5].map(v=>Math.round(v*1000/n));
                    found.push({r,area:h*(x-left)});
                }
                if(heights[x]&&(!stack.length||stack.at(-1).h<heights[x]))stack.push({left:start,h:heights[x]});
            }
        }
    }
    const result=[];
    for(const {r} of found.sort((a,b)=>b.area-a.area)){
        if(!result.some(b=>r[0]>=b[0]&&r[1]>=b[1]&&r[2]<=b[2]&&r[3]<=b[3]))result.push(r);
        if(result.length>=8)break;
    }
    return result;
}
export function paperNearSound(ctx,image){
    const d=ctx.canvas?.ownerDocument;
    if(!d?.createElement||!image?.naturalWidth)return;
    const c=d.createElement('canvas');
    c.width=c.height=side;
    try{
        const x=c.getContext('2d',{willReadFrequently:true});
        x.drawImage(image,0,0,side,side);
        const spaces=inkFreeAreas(x.getImageData(0,0,side,side).data);
        if(spaces.length)return {spaces,localOnly:true};
    }catch{/* No trusted reading, keep the margin. */}finally{c.width=c.height=1;}
}

