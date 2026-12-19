// Reversible page proof only. The stored panel and the lettering canvas stay separate.
// Black ink is reserved for dark masses and contours; highlights stay paper white.
const clamp=n=>Math.max(0,Math.min(255,n));
const matrix=Float32Array.from({length:64},(_,i)=>{
    const x=(i%8)-3.5,y=Math.floor(i/8)-3.5;
    return (Math.cos((x+y)*Math.PI/4)+Math.cos((x-y)*Math.PI/4))*.5;
});
export function screenInk(data,width,height,x0=0,y0=0,pretoned=false){
    if(data.length!==width*height*4||width<1||height<1)throw Error('漫画画格像素尺寸无效。');
    const tone=new Uint8Array(width*height);
    for(let i=0,j=0;i<tone.length;i++,j+=4){
        tone[i]=(data[j]*54+data[j+1]*183+data[j+2]*19+128)>>8;
    }
    for(let y=0,i=0;y<height;y++)for(let x=0;x<width;x++,i++){
        const v=tone[i],left=x?tone[i-1]:v,right=x+1<width?tone[i+1]:v,up=y?tone[i-width]:v,down=y+1<height?tone[i+width]:v;
        const edge=(left+right+up+down)/4-v;
        const value=clamp((v-18)*1.14-Math.max(-6,edge)*1.15);
        const k=Math.min(1,value/48,(255-value)/54);
        const dot=matrix[((y+y0)&7)*8+((x+x0)&7)];
        const out=pretoned?v:Math.round(clamp(value+dot*k*47));
        data[i*4]=data[i*4+1]=data[i*4+2]=out;
    }
}
export function printPanel(ctx,frame,art,ink){
    if(ink){
        const x=Math.ceil(art.x),y=Math.ceil(art.y);
        const width=Math.floor(art.x+art.width)-x,height=Math.floor(art.y+art.height)-y;
        if(width>0&&height>0){
            const strip=ctx.getImageData(x,y,width,height);
            screenInk(strip.data,width,height,x,y,ink==='native');
            ctx.putImageData(strip,x,y);
        }
    }
    if(ctx.strokeRect){
        ctx.save();ctx.strokeStyle='#121212';ctx.lineWidth=3;
        ctx.strokeRect(frame.x+1.5,frame.y+1.5,frame.width-3,frame.height-3);
        ctx.restore();
    }
}
