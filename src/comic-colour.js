export const COMIC_COLOUR_MODES={original:'保留原色','soft-gray':'柔和灰阶',monochrome:'黑白高对比',limited:'限定色'};
const DEFAULT_PALETTE=['#ffffff','#172033','#819bb7','#d4afbe'];
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const validHex=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);

export function normalizeComicEffects(raw={}) {
    if(typeof raw!=='object'||Array.isArray(raw))throw Error('页面后期设置格式无效。');
    const colour=raw.colour??'original';if(!Object.hasOwn(COMIC_COLOUR_MODES,colour))throw Error('请选择可用的页面色彩。');
    const tone=raw.screentone??{},density=Number(tone.density??10),threshold=Number(tone.threshold??.7),angle=Number(tone.angle??45);
    if(!Number.isFinite(density)||density<2||density>30)throw Error('网点密度请填2—30，数字越大点越密。');
    if(!Number.isFinite(threshold)||threshold<.1||threshold>.95)throw Error('阴影阈值请填0.1—0.95，数值越大保留的网点阴影越多。');
    if(!Number.isFinite(angle)||angle<-90||angle>90)throw Error('网点角度请填-90—90度。');
    const palette=raw.palette??DEFAULT_PALETTE;if(!Array.isArray(palette)||palette.length<2||palette.length>8||!palette.every(validHex))throw Error('限定色需要2—8个六位颜色值，例如#172033。');
    return {colour,palette:palette.map(v=>v.toLowerCase()),screentone:{enabled:tone.enabled===true,density,threshold,angle}};
}

export function comicPageEffects(record,page=0) {
    const defaults=normalizeComicEffects(record.renderEffects??{colour:record.artColour??'original'}),override=record.pageEffects?.[String(page)];
    return override?normalizeComicEffects({...defaults,...override,screentone:{...defaults.screentone,...override.screentone}}):defaults;
}

export function setComicEffects(record,effects,{page}={}) {
    const clean=normalizeComicEffects(effects);
    if(page!==undefined&&(!Number.isInteger(page)||page<0||page>=record.pages))throw Error('找不到要调整的页面。');
    if(page===undefined)return {...record,renderEffects:clean,artColour:clean.colour};
    return {...record,pageEffects:{...record.pageEffects,[String(page)]:clean}};
}

export function clearComicPageEffects(record,page) {
    const next={...record.pageEffects};delete next[String(page)];return {...record,pageEffects:next};
}

/** Actual raster conversion, applied to the art layer before independent lettering. */
export function rasterComicEffects(imageData,width,height,effects) {
    const settings=normalizeComicEffects(effects),data=imageData.data??imageData;
    if(data.length!==width*height*4)throw Error('页面像素长度与尺寸不一致，原图未改动。');
    if(settings.colour==='original'&&!settings.screentone.enabled)return {imageData,width,height,inkPixels:0,screentone:false};
    const rgb=settings.palette.map(hex=>[1,3,5].map(at=>parseInt(hex.slice(at,at+2),16))),angle=settings.screentone.angle*Math.PI/180,
        cosine=Math.cos(angle),sine=Math.sin(angle),spacing=100/settings.screentone.density,limit=settings.screentone.threshold*255,
        radiusSquared=(spacing*.47)**2;
    let inkPixels=0;
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        const offset=(y*width+x)*4,alpha=data[offset+3]/255,r=data[offset]*alpha+255*(1-alpha),g=data[offset+1]*alpha+255*(1-alpha),b=data[offset+2]*alpha+255*(1-alpha),luma=.2126*r+.7152*g+.0722*b;
        let red=r,green=g,blue=b;
        if(settings.screentone.enabled){
            const u=x*cosine+y*sine,v=-x*sine+y*cosine,dx=((u%spacing)+spacing)%spacing-spacing/2,dy=((v%spacing)+spacing)%spacing-spacing/2,
                darkness=clamp((limit-luma)/Math.max(1,limit),0,1),ink=luma<32||darkness>0&&dx*dx+dy*dy<=radiusSquared*darkness;
            red=green=blue=ink?18:255;if(ink)inkPixels++;
        }else if(settings.colour==='soft-gray')red=green=blue=luma;
        else if(settings.colour==='monochrome')red=green=blue=clamp((luma-127.5)*1.35+127.5,0,255);
        else if(settings.colour==='limited'){
            let best=rgb[0],distance=Infinity;for(const colour of rgb){const d=(r-colour[0])**2+(g-colour[1])**2+(b-colour[2])**2;if(d<distance){distance=d;best=colour;}}
            [red,green,blue]=best;
        }
        data[offset]=red;data[offset+1]=green;data[offset+2]=blue;data[offset+3]=255;
    }
    return {imageData,width,height,inkPixels,screentone:settings.screentone.enabled};
}

export function paintComicEffects(ctx,width,height,effects,{x=0,y=0}={}) {
    const settings=normalizeComicEffects(effects);
    if(settings.colour==='original'&&!settings.screentone.enabled)return {applied:false};
    if(typeof ctx.getImageData!=='function'||typeof ctx.putImageData!=='function')throw Error('当前画布不能读取页面像素，后期效果未完成；原图和设置仍保留。');
    const imageData=ctx.getImageData(x,y,width,height),result=rasterComicEffects(imageData,width,height,settings);ctx.putImageData(imageData,x,y);
    return {...result,applied:true};
}
