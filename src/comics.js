import {passageKey} from './scene.js';
import {placeComicLetters, comicMarginLetters, paintComicLetters} from './comic-lettering.js';
import {normalizeScenePlan} from './planning.js';
import {prepareIdentityRoles} from './identity.js';
import {nativeImageOptions, NATIVE_IMAGE_PROVIDERS} from './image-providers.js';
import {mangaLetterOptions,layoutMangaLetters,mangaMarginLetters,paintMangaLetters} from './manga-lettering.js';
import {normalizeComicCells,pageGeometry} from './comic-layout.js';
import {comicPageEffects,paintComicEffects} from './comic-colour.js';
import {comicPageDecorations,comicPageSurface,validComicForegroundBlob,validComicForegroundPixels} from './comic-page-layers.js';
import {loadComicFontAssets,usedComicFontIds} from './comic-font-assets.js';

const comicGrid = (rows,columns) => Array.from({length:rows*columns},(_,i) =>
    [i%columns/columns,Math.floor(i/columns)/rows,1/columns,1/rows]);
export const COMIC_LAYOUTS = {
    page:{name:'单格 · 整页',cells:[[0,0,1,1]]},
    story:{name:'三格 · 大图开场',cells:[[0,0,1,0.5],[0,0.5,0.5,0.5],[0.5,0.5,0.5,0.5]]},
    two:{name:'两格 · 上下大图',cells:comicGrid(2,1)},
    four:{name:'四格 · 双列',cells:comicGrid(2,2)},
    six:{name:'六格 · 双列',cells:comicGrid(3,2)},
    reveal:{name:'三格 · 结尾大图',cells:[[0,0,.5,.36],[.5,0,.5,.36],[0,.36,1,.64]]},
    reaction:{name:'四格 · 对话与反应',cells:[[0,0,1,.3],[0,.3,.5,.34],[.5,.3,.5,.34],[0,.64,1,.36]]}
};
export const COMIC_TEXT_TYPES = {dialogue:'对白',thought:'心声',caption:'旁白',sfx:'拟声'};
export const COMIC_TEXT_ANCHORS = {auto:'自动避让',tl:'优先左上',tr:'优先右上',bl:'优先左下',br:'优先右下',margin:'画格外'};
export const COMIC_MAX_TEXTS = 4;
const COMIC_PAGE_WIDTH = 1200;
const COMIC_PAGE_HEIGHT = 1800;
const COMIC_INSET = 22;
const COMIC_GAP = 15;
const COMIC_ART_EDGE = '#f5f3ef';
const comicString = (value,max) => typeof value === 'string' ? Array.from(value.trim()).slice(0,max).join('') : '';

export function comicSpec(layout,pages,options={}) {
    const n = Number(pages);
    const local=['images','whole-page'].includes(options.sourceMode),book=options.longForm===true;
    if (!Object.hasOwn(COMIC_LAYOUTS,layout) || !Number.isInteger(n)||n<1||n>((local||book)?240:3)) throw Error('请选择画格版式和页数。');
    const cells = options.customCells?normalizeComicCells(options.customCells):COMIC_LAYOUTS[layout].cells.map(cell=>[...cell]);
    if(options.readingDirection==='rtl')cells.sort((a,b)=>a[1]-b[1]||b[0]-a[0]);
    if (cells.length*n > ((local||book)?240:12)) throw Error(local||book?'一份漫画最多240格，请另存下一册。':'一次最多规划 12 格。请选择较少页数或格数。');
    const size=pageGeometry(options);
    const pageDecorations=comicPageDecorations(options.pageDecorations,n,size);
    return {layout,pages:n,cells,count:cells.length*n,pageWidth:size.width,pageHeight:size.height,
        ...(Object.keys(pageDecorations).length?{pageDecorations}:{}),
        ...(options.fontAssets?.length?{fontAssets:options.fontAssets}:{}),
        sourceMode:options.sourceMode??'panels',longForm:book,artColour:options.artColour??'original',renderEffects:options.renderEffects,pageEffects:options.pageEffects,
        ...(options.readingDirection?{readingDirection:options.readingDirection==='rtl'?'rtl':'ltr',
        letteringStyle:options.letteringStyle==='subtitle'?'subtitle':'manga',letterFlow:options.letterFlow==='horizontal'?'horizontal':'vertical'}:{})};
}

export function comicSourceKey(source) {
    const key=[source.key,source.passage?.start ?? null,source.passage?.end ?? null,source.text];
    if (source.passage?.ranges) key.push(passageKey(source.passage));
    if (source.readingPolicy) key.push(source.readingPolicy);
    return JSON.stringify(key);
}
export function comicFingerprint(record){
    const base=[record.layout,record.pages,record.panels.map(panel=>[panel.id,panel.scene,panel.letters])];
    if(record.documentVersion||record.panels.some(p=>p.continuity||p.artNeedsUpdate))base.push({readingDirection:record.readingDirection,letterFlow:record.letterFlow,letteringStyle:record.letteringStyle,
        continuity:record.panels.map(p=>[p.id,p.continuity??'',!!p.artNeedsUpdate])});
    if(record.documentVersion>=3)base.push({sourceMode:record.sourceMode,customCells:record.customCells,pageWidth:record.pageWidth,pageHeight:record.pageHeight,
        geometry:record.panels.map(p=>[p.id,p.frame,p.crop,p.fit,p.clipPolygon,p.textBaked])});
    if(record.pageDecorations&&Object.keys(record.pageDecorations).length)base.push({pageDecorations:record.pageDecorations});
    return JSON.stringify(base);
}

export function comicPageAsset(record,page,id=record.historyId) {
    const spec=comicSpec(record.layout,record.pages,record),{layout,cells}=spec;
    const first=page*cells.length;
    const fields=[layout,record.readingDirection,record.letteringStyle,record.letterFlow,record.customCells,record.pageWidth,record.pageHeight,comicPageEffects(record,page),record.panels.slice(first,first+cells.length)
        .map(panel=>[panel.imageId,panel.letters,panel.letterAreas,panel.letteringAvoid,panel.frame,panel.crop,panel.fit,panel.clipPolygon,panel.textBaked,panel.empty])];
    if(spec.pageDecorations?.[page])fields.push(comicPageSurface(spec,page));
    const content=JSON.stringify(fields);
    let hash=0x811c9dc5;
    for (let i=0;i<content.length;i++) hash=Math.imul(hash^content.charCodeAt(i),0x01000193);
    return 'comic:'+id+':'+page+':'+(hash>>>0).toString(16);
}

export function comicLettering(raw,limit=COMIC_MAX_TEXTS) {
    if (!Array.isArray(raw) || raw.length > limit) throw Error(limit===COMIC_MAX_TEXTS?'一格最多有四条文字。':'这一页的文字过多，请拆页；原文未截断。');
    return raw.map(entry => {
        if (!Object.hasOwn(COMIC_TEXT_TYPES,entry?.type) || !Object.hasOwn(COMIC_TEXT_ANCHORS,entry?.anchor)) {
            throw Error('漫画文字需要有效的类型与位置。');
        }
        const text=typeof entry.text==='string'?entry.text.trim():'';
        if(Array.from(text).length>1000)throw Error('单条漫画文字超过 1000 字，请拆成多条；原文未截断。');
        return {type:entry.type,anchor:entry.anchor,text,...mangaLetterOptions(entry)};
    });
}

export function normalizeComicPlan(raw,spec,source,looks,limit,natural) {
    if (!Array.isArray(raw?.panels) || raw.panels.length !== spec.count) {
        throw Error('分镜应包含 ' + spec.count + ' 格。可重试，或减少页数。');
    }
    const visible = source.selectedText ?? source.visualText;
    let lastOffset = 0;
    const panels = raw.panels.map((entry,index) => {
        const scene = normalizeScenePlan(entry?.scene,visible,limit,!!source.cardCanon);
        const offset = scene.sourceQuote && visible.indexOf(scene.sourceQuote,lastOffset);
        if (!scene.shot || !scene.sourceQuote || offset < 0) {
            throw Error('第 ' + (index+1) + ' 格缺少有效的镜头方案或顺序对应的正文。');
        }
        lastOffset = offset;
        prepareIdentityRoles(scene,looks,source,natural);
        const characters = scene.characters.map((role,roleIndex) => {
            const {identity,useReferenceImage,...visibleRole} = role;
            const label=(role.archiveId&&role.label)||entry.scene.characters[roleIndex].label||entry.scene.characters[roleIndex].name||(spec.readingDirection?(looks.find(p=>p.id===role.archiveId)?.name||identity?.name||role.archiveId):'');
            if(spec.readingDirection&&!label)throw Error('第 '+(index+1)+' 格缺少稳定人物姓名 label，请重新规划分镜。');
            return {...visibleRole,...(label?{label:String(label).slice(0,120)}:{}),imageToken:useReferenceImage ? identity?.imageToken : undefined};
        });
        const letters=comicLettering((entry.letters ?? []).map(letter=>spec.readingDirection&&letter.position?
            {...letter,preferredPosition:letter.position,position:undefined,target:undefined}:spec.readingDirection?{...letter,target:undefined}:letter));
        for(const letter of letters)if(letter.sourceQuote&&!visible.includes(letter.sourceQuote))throw Error('第 '+(index+1)+' 格的文字来源不在所选正文中。');
        return {id:'panel-'+(index+1),scene:{...scene,characters},letters,
            ...(typeof entry.beat==='string'?{beat:entry.beat.trim().slice(0,600)}:{}),
            ...(typeof entry.continuity==='string'?{continuity:entry.continuity.trim().slice(0,1600)}:{})};
    });
    const cast=new Map();for(const panel of panels)for(const role of panel.scene.characters){
        const id=role.archiveId||role.label||role.id;
        if(!cast.has(id))cast.set(id,{id,label:role.label||id,appearance:role.positive});
        role.comicCastId=id;
    }
    return {layout:spec.layout,pages:spec.pages,title:comicString(raw.title,54),panels,
        ...(spec.readingDirection?{documentVersion:2,readingDirection:spec.readingDirection,letteringStyle:spec.letteringStyle,letterFlow:spec.letterFlow,
            cast:[...cast.values()],adaptation:typeof raw.adaptation==='string'?raw.adaptation.slice(0,2400):''}:{})};
}

function nearestComicAspect(candidates,ratio) {
    const error = value => {
        const [w,h] = value.split(/[:x]/).map(Number);
        return Math.abs(Math.log(w/h/ratio));
    };
    return candidates.reduce((best,candidate) => error(candidate) < error(best) ? candidate : best);
}

function comicCellRect([x,y,w,h],spec={},origin={x:0,y:0}) {
    const width = (spec.pageWidth??COMIC_PAGE_WIDTH)-2*COMIC_INSET+COMIC_GAP;
    const height = (spec.pageHeight??COMIC_PAGE_HEIGHT)-2*COMIC_INSET+COMIC_GAP;
    return {
        x:origin.x+Math.round(COMIC_INSET+x*width), y:origin.y+Math.round(COMIC_INSET+y*height),
        width:Math.round(w*width-COMIC_GAP), height:Math.round(h*height-COMIC_GAP)
    };
}

export function comicPanelOptions(connection,draw,cell,index) {
    const frame = comicCellRect(cell);
    const ratio = frame.width/frame.height;
    const protocol = connection.imageProtocol;
    const seed = draw.seed == null ? null : (draw.seed+index) % 4294967296;
    let config = connection, options = {...draw,seed,count:1};
    if (protocol === 'nai' && connection.naiAdjustment) {
        config={...connection,naiParameterContext:{kind:'comic',aspect:ratio}};
    } else if (protocol === 'nai') {
        const size = nearestComicAspect(['832x1216','1024x1024','1216x832','1344x768','1472x704','768x1344'],ratio);
        const [width,height] = size.split('x').map(Number);
        options = {...options,width,height};
    } else if (Object.hasOwn(NATIVE_IMAGE_PROVIDERS,protocol)) {
        const {aspects} = nativeImageOptions(protocol,connection.imageModel);
        config = {...connection,[protocol+'Aspect']:nearestComicAspect(aspects.filter(aspect=>aspect!=='auto'),ratio)};
    } else if (protocol!=='comfy') {
        const mode=connection.openaiReferenceMode;
        const sizes=['seedream-json','minimax-json'].includes(mode)?['2048x2048','1664x2496','2496x1664']:['1024x1024','1024x1536','1536x1024'];
        config = {...connection,otherSize:mode==='grok-json'?'auto':nearestComicAspect(sizes,ratio)};
    }
    return {connection:config,draw:options};
}

function fitComicArt(frame,image,panel={}) {
    const [cx,cy,cw,ch]=panel.crop??[0,0,1,1];
    const sw=image.naturalWidth*cw,sh=image.naturalHeight*ch;
    const scale = (panel.fit==='cover'?Math.max:Math.min)(frame.width/sw,frame.height/sh);
    const width = sw*scale, height = sh*scale;
    return {x:frame.x+(frame.width-width)/2,y:frame.y+(frame.height-height)/2,width,height,
        source:{x:cx*image.naturalWidth,y:cy*image.naturalHeight,width:sw,height:sh}};
}

function layoutComicArt(ctx,frame,image,letters,areas,panel={}) {
    const inside = letters.filter(entry=>entry.anchor!=='margin');
    const outside = letters.filter(entry=>entry.anchor==='margin' && entry.text?.trim());
    const margin = outside.length ? comicMarginLetters(ctx,frame,outside) : {height:0,rows:[]};
    const art = fitComicArt({...frame,height:frame.height-margin.height},image,panel);
    const rows = placeComicLetters(ctx,art,inside,areas);
    if (rows) return {art,rows:[...rows,...margin.rows]};
    const fallback = comicMarginLetters(ctx,frame,letters);
    return {art:fitComicArt({...frame,height:frame.height-fallback.height},image,panel),rows:fallback.rows};
}

async function comicImage(host,blob) {
    const url = host.URL.createObjectURL(blob);
    try {
        const image = new host.Image();
        image.src = url;
        await image.decode();
        return image;
    } finally { host.URL.revokeObjectURL(url); }
}

function overlapRect(a,b) {
    const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y);
    const width=Math.min(a.x+a.width,b.x+b.width)-x,height=Math.min(a.y+a.height,b.y+b.height)-y;
    return width>0&&height>0?{x,y,width,height}:undefined;
}

function sourceBoxes(boxes,image,art,frame) {
    const {source}=art,scaleX=art.width/source.width,scaleY=art.height/source.height;
    const bounds=overlapRect(art,frame);
    if(!bounds)return [];
    return (Array.isArray(boxes)?boxes:[]).slice(0,48).flatMap(box=>{
        if(!Array.isArray(box)||box.length!==4||!box.every(n=>Number.isFinite(n)&&n>=0&&n<=1000)||box[2]<=box[0]||box[3]<=box[1])return [];
        const [x,y,right,bottom]=box;
        const rect={x:art.x+(x/1000*image.naturalWidth-source.x)*scaleX,y:art.y+(y/1000*image.naturalHeight-source.y)*scaleY,
            width:(right-x)/1000*image.naturalWidth*scaleX,height:(bottom-y)/1000*image.naturalHeight*scaleY};
        const visible=overlapRect(rect,bounds);
        return visible?[visible]:[];
    });
}

const foregroundLabel=layer=>layer.name?.trim()||layer.assetId;
async function paintForeground(host,ctx,surface,loadImage,safety,strict) {
    const warnings=[],missing=new Set(),{trim}=surface;
    for(const layer of surface.layers){
        let image;
        try{
            const blob=await loadImage(layer.assetId);
            if(!validComicForegroundBlob(blob))throw Error();
            image=await comicImage(host,blob);
            if(!validComicForegroundPixels(image.naturalWidth,image.naturalHeight))throw Error();
        }catch{
            if(strict)throw Error('无法读取前景素材「'+foregroundLabel(layer)+'」（'+layer.assetId+'）。请补回本地素材或调整图层后再导出，原稿未更改。');
            missing.add(layer.assetId);
            continue;
        }
        const [x,y,w,h]=layer.frame,frame={x:trim.x+x*trim.width,y:trim.y+y*trim.height,width:w*trim.width,height:h*trim.height};
        const art=fitComicArt(frame,image,layer),painted=overlapRect(frame,art);
        const facePanels=[],protectedPanels=[],letterPanels=[],excluded=[];
        for(const known of safety){
            for(const [boxes,list] of [[known.faces,facePanels],[known.manual,protectedPanels]]){
                const visible=boxes.map(box=>overlapRect(painted,box)).filter(Boolean);
                if(visible.length){list.push(known.panelId);excluded.push(...visible);}
            }
            if(known.letters.some(row=>overlapRect(painted,row.bounds??row)))letterPanels.push(known.panelId);
        }
        if(facePanels.length||protectedPanels.length||letterPanels.length)warnings.push({id:layer.id,facePanels,protectedPanels,letterPanels});
        ctx.save();
        ctx.beginPath();ctx.rect(frame.x,frame.y,frame.width,frame.height);ctx.clip();
        for(const box of excluded){
            // Subtract each protected box independently so overlapping protections remain a union.
            ctx.beginPath();ctx.rect(frame.x,frame.y,frame.width,frame.height);ctx.rect(box.x,box.y,box.width,box.height);ctx.clip('evenodd');
        }
        const crop=art.source;
        ctx.drawImage(image,crop.x,crop.y,crop.width,crop.height,art.x,art.y,art.width,art.height);
        ctx.restore();
    }
    return {warnings,missing:[...missing]};
}

export async function drawComicPage(host,canvas,spec,page,panels,loadImage,strict=false) {
    const surface=comicPageSurface(spec,page),{trim}=surface;
    const first = page*spec.cells.length;
    const cells = panels.slice(first,first+spec.cells.length);
    const images = await Promise.all(cells.map(async panel => {
        if (!panel.imageId) return null;
        const blob = await loadImage(panel.imageId);
        return blob ? comicImage(host,blob) : null;
    }));
    const fontIds=usedComicFontIds(cells);if(fontIds.length)await loadComicFontAssets(host,spec.fontAssets??[],fontIds);
    if (strict && (images.length !== spec.cells.length || cells.some((panel,index)=>!images[index]&&!panel.empty))) throw Error('请先为这页的全部画格放入图片、生成，或将空格设为留白。');
    canvas.width = surface.width; canvas.height = surface.height;
    const ctx = canvas.getContext('2d',{alpha:true});
    if (!ctx) throw Error('当前浏览器无法绘制漫画页。');
    ctx.fillStyle = '#fff';
    ctx.fillRect(trim.x,trim.y,trim.width,trim.height);
    const hitMap=[],letterLayers=[],safety=[];
    spec.cells.forEach((cell,index) => {
        const panel = cells[index];
        const frame = comicCellRect(panel?.frame??cell,spec,trim);
        const {x,y,width,height} = frame;
        const letters = panel?.textBaked?[]:panel?.letters ?? [];
        const areas=panel?.letteringAvoid?.length?{faces:[],bodies:[],props:[],spaces:[],...panel.letterAreas,
            props:[...(panel.letterAreas?.props??[]),...panel.letteringAvoid]}:panel?.letterAreas;
        const image = images[index];
        if (image) {
            let {art,rows} = layoutComicArt(ctx,frame,image,spec.letteringStyle==='manga'?[]:letters,areas,panel);
            if(spec.letteringStyle==='manga'){
                rows=layoutMangaLetters(ctx,art,letters,areas,{...spec,characters:panel.scene.characters});
                if(rows===null){
                    const margin=mangaMarginLetters(ctx,frame,letters,{...spec,characters:panel.scene.characters});
                    art=fitComicArt({...frame,height:Math.max(1,frame.height-margin.height)},image,panel);
                    rows=margin.rows.map(row=>({...row,y:row.y+frame.height-margin.height}));
                }
            }
            const clipped=panel.fit==='cover'||panel.clipPolygon;
            if(clipped&&ctx.save&&ctx.clip){
                ctx.save();ctx.beginPath();
                if(panel.clipPolygon){panel.clipPolygon.forEach(([px,py],i)=>i?ctx.lineTo(frame.x+px*frame.width,frame.y+py*frame.height):ctx.moveTo(frame.x+px*frame.width,frame.y+py*frame.height));ctx.closePath();}
                else ctx.rect(frame.x,frame.y,frame.width,frame.height);
                ctx.clip();
            }
            ctx.fillStyle = COMIC_ART_EDGE;
            ctx.fillRect(x,y,width,height);
            const crop=art.source;
            if(panel.crop)ctx.drawImage(image,crop.x,crop.y,crop.width,crop.height,art.x,art.y,art.width,art.height);
            else ctx.drawImage(image,art.x,art.y,art.width,art.height);
            if(clipped&&ctx.restore&&ctx.clip)ctx.restore();
            // Page art and lettering are separate layers. A later overlapping
            // frame must never erase text from an earlier frame.
            letterLayers.push({rows,manga:spec.letteringStyle==='manga'});
            hitMap.push({panelId:panel.id,art,frame,rows});
            if(surface.layers.length){
                const faces=[...(areas?.faces??[]),...(areas?.subjects??[]).map(row=>row.face).filter(Boolean)];
                safety.push({panelId:panel.id,faces:sourceBoxes(faces,image,art,frame),manual:sourceBoxes(panel.letteringAvoid,image,art,frame),letters:rows});
            }
        } else {
            ctx.fillStyle = panel?.empty?'#fff':'#eaf3fc';
            ctx.fillRect(x,y,width,height);
            ctx.font = '600 34px sans-serif';
            ctx.fillStyle = '#395b7c';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            if(!panel?.empty)ctx.fillText('第 '+(first+index+1)+' 格',x+24,y+height/2);
            const rows=comicMarginLetters(ctx,frame,letters).rows;
            letterLayers.push({rows,manga:false});
            hitMap.push({panelId:panel?.id,frame,art:frame,rows:[]});
            if(surface.layers.length&&rows.length)safety.push({panelId:panel?.id,faces:[],manual:[],letters:rows});
        }
    });
    paintComicEffects(ctx,trim.width,trim.height,comicPageEffects(spec,page),trim);
    if(surface.layers.length){
        const result=await paintForeground(host,ctx,surface,loadImage,safety,strict);
        hitMap.missingForeground=result.missing;
        hitMap.foregroundWarnings=result.warnings;
    }
    for(const layer of letterLayers)if(layer.manga)paintMangaLetters(ctx,layer.rows);else paintComicLetters(ctx,layer.rows);
    return hitMap;
}

export async function comicPageBlob(host,spec,page,panels,loadImage,strict=false) {
    const canvas=host.document.createElement('canvas');
    const hitMap=await drawComicPage(host,canvas,spec,page,panels,async id=>{
        const blob=await loadImage(id);
        if (!blob) throw Error('无法读取已生成的漫画画格，请重新打开作品或重画该格。');
        return blob;
    },strict);
    if(hitMap.missingForeground?.length)throw Error('缺少前景素材：'+hitMap.missingForeground.join('、')+'。请补回本地素材或调整图层，原稿未更改。');
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if (!blob) throw Error('浏览器未能合成漫画页 PNG。');
    return blob;
}
