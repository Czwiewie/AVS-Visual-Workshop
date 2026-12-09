export const COMIC_FOREGROUND_LIMITS=Object.freeze({maxBleed:160,maxLayers:8,maxBytes:16*1024*1024,maxEdge:4096,maxPixels:8000000});

const DEFAULT_GEOMETRY={width:1200,height:1800};
const ZERO_BLEED=[0,0,0,0];
const ID=/^[A-Za-z0-9][A-Za-z0-9:_-]{0,159}$/;
const validSize=(width,height)=>Number.isSafeInteger(width)&&Number.isSafeInteger(height)&&width>0&&height>0;
const object=value=>value!==null&&typeof value==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(value));

function geometry({width,height},bleed) {
    const [left,top,right,bottom]=bleed;
    const outerWidth=width+left+right,outerHeight=height+top+bottom;
    if(!validSize(width,height)||outerWidth>4096||outerHeight>4096||outerWidth*outerHeight>12000000)
        throw Error('含出血页面不可超过 4096×4096 像素，且总像素不可超过 1200 万。');
    return {width:outerWidth,height:outerHeight,trim:{x:left,y:top,width,height}};
}

function rectangle(raw,bounds,error) {
    if(!Array.isArray(raw)||raw.length!==4||!raw.every(Number.isFinite))throw Error(error);
    const [x,y,w,h]=raw;
    const epsilon=1e-9; // round-off at a shared page edge is harmless.
    if(w<=0||h<=0||x<bounds[0]-epsilon||y<bounds[1]-epsilon||x+w>bounds[2]+epsilon||y+h>bounds[3]+epsilon)
        throw Error(error);
    return [x,y,w,h];
}

export function comicPageDecoration(value,size=DEFAULT_GEOMETRY) {
    if(value!==undefined&&!object(value))throw Error('页面出血与前景设置格式无效。');
    const bleed=value?.bleed??ZERO_BLEED;
    if(!Array.isArray(bleed)||bleed.length!==4||!bleed.every(p=>Number.isInteger(p)&&p>=0&&p<=COMIC_FOREGROUND_LIMITS.maxBleed))
        throw Error('出血按左、上、右、下填写 0—160 像素的整数。');
    geometry(size,bleed);
    const [left,top,right,bottom]=bleed,{width,height}=size;
    const layers=value?.layers??[];
    if(!Array.isArray(layers)||layers.length>COMIC_FOREGROUND_LIMITS.maxLayers)throw Error('每页最多 8 个跨格前景。');
    const ids=new Set();
    return {bleed:[...bleed],layers:layers.map(layer=>{
        if(!object(layer)||typeof layer.id!=='string'||!ID.test(layer.id)||ids.has(layer.id)||
            typeof layer.assetId!=='string'||!ID.test(layer.assetId))throw Error('前景图层或本地素材编号缺失、重复或不合法。');
        ids.add(layer.id);
        const options=layer.fit??'contain';
        if(!['contain','cover'].includes(options))throw Error('请选择保留完整前景或填满前景框。');
        const frame=rectangle(layer.frame,[-left/width,-top/height,1+right/width,1+bottom/height],'前景不得越过当前页面出血边界，宽高必须为正。');
        if(frame[2]*width<1||frame[3]*height<1)throw Error('前景在页面上至少需要 1×1 像素。');
        const crop=layer.crop===undefined?undefined:rectangle(layer.crop,[0,0,1,1],'前景裁切必须留在本地素材内，宽高必须为正。');
        return {id:layer.id,assetId:layer.assetId,name:typeof layer.name==='string'?Array.from(layer.name.trim()).slice(0,120).join(''):'',frame,fit:options,
            ...(crop&&{crop})};
    })};
}

export function comicPageDecorations(raw,pages,size=DEFAULT_GEOMETRY) {
    if(raw===undefined)return {};
    if(!object(raw))throw Error('项目里的页面出血与前景设置格式无效。');
    return Object.fromEntries(Object.entries(raw).map(([page,decoration])=>{
        if(!/^(?:0|[1-9]\d*)$/.test(page)||Number(page)>=pages)throw Error('项目里的出血或前景页编号超出页数。');
        return [page,comicPageDecoration(decoration,size)];
    }));
}

export function comicPageSurface(spec,page=0) {
    const size={width:spec.pageWidth??DEFAULT_GEOMETRY.width,height:spec.pageHeight??DEFAULT_GEOMETRY.height};
    const decoration=comicPageDecoration(spec.pageDecorations?.[page],size);
    return {...geometry(size,decoration.bleed),...decoration};
}

export function comicForegroundAssetIds(record) {
    return [...new Set(Object.values(record?.pageDecorations??{}).flatMap(page=>Array.isArray(page?.layers)?page.layers
        .map(layer=>layer?.assetId).filter(id=>typeof id==='string'&&ID.test(id)):[]))];
}

export function validComicForegroundBlob(blob) {
    return blob instanceof Blob&&blob.size>0&&blob.size<=COMIC_FOREGROUND_LIMITS.maxBytes&&/^(image\/(?:png|jpeg|webp))$/.test(blob.type);
}

export function validComicForegroundPixels(width,height) {
    return validSize(width,height)&&width<=COMIC_FOREGROUND_LIMITS.maxEdge&&height<=COMIC_FOREGROUND_LIMITS.maxEdge&&
        width*height<=COMIC_FOREGROUND_LIMITS.maxPixels;
}
