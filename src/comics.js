import {passageKey} from './scene.js';
import {placeComicLetters, comicMarginLetters, paintComicLetters} from './comic-lettering.js';
import {normalizeScenePlan} from './planning.js';
import {prepareIdentityRoles} from './identity.js';
import {nativeImageOptions, NATIVE_IMAGE_PROVIDERS} from './image-providers.js';
import {mangaLetterOptions,layoutMangaLetters,mangaMarginLetters,paintMangaLetters} from './manga-lettering.js';

const comicGrid = (rows,columns) => Array.from({length:rows*columns},(_,i) =>
    [i%columns/columns,Math.floor(i/columns)/rows,1/columns,1/rows]);
export const COMIC_LAYOUTS = {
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
    if (!Object.hasOwn(COMIC_LAYOUTS,layout) || ![1,2,3].includes(n)) throw Error('请选择画格版式和页数。');
    const cells = COMIC_LAYOUTS[layout].cells.map(cell=>[...cell]);
    if(options.readingDirection==='rtl')cells.sort((a,b)=>a[1]-b[1]||b[0]-a[0]);
    if (cells.length*n > 12) throw Error('一次最多规划 12 格。请选择较少页数或格数。');
    return {layout,pages:n,cells,count:cells.length*n,...(options.readingDirection?{readingDirection:options.readingDirection==='rtl'?'rtl':'ltr',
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
    return JSON.stringify(base);
}

export function comicPageAsset(record,page,id=record.historyId) {
    const {layout,cells}=comicSpec(record.layout,record.pages,record);
    const first=page*cells.length;
    const content=JSON.stringify([layout,record.readingDirection,record.letteringStyle,record.letterFlow,record.panels.slice(first,first+cells.length)
        .map(panel=>[panel.imageId,panel.letters,panel.letterAreas])]);
    let hash=0x811c9dc5;
    for (let i=0;i<content.length;i++) hash=Math.imul(hash^content.charCodeAt(i),0x01000193);
    return 'comic:'+id+':'+page+':'+(hash>>>0).toString(16);
}

export function comicLettering(raw) {
    if (!Array.isArray(raw) || raw.length > COMIC_MAX_TEXTS) throw Error('一格最多有四条文字。');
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
            const label=entry.scene.characters[roleIndex].label||entry.scene.characters[roleIndex].name||(spec.readingDirection?(looks.find(p=>p.id===role.archiveId)?.name||identity?.name||role.archiveId):'');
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

function comicCellRect([x,y,w,h]) {
    const width = COMIC_PAGE_WIDTH-2*COMIC_INSET+COMIC_GAP;
    const height = COMIC_PAGE_HEIGHT-2*COMIC_INSET+COMIC_GAP;
    return {
        x:Math.round(COMIC_INSET+x*width), y:Math.round(COMIC_INSET+y*height),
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

function fitComicArt(frame,image) {
    const scale = Math.min(frame.width/image.naturalWidth,frame.height/image.naturalHeight);
    const width = image.naturalWidth*scale, height = image.naturalHeight*scale;
    return {x:frame.x+(frame.width-width)/2,y:frame.y+(frame.height-height)/2,width,height};
}

function layoutComicArt(ctx,frame,image,letters,areas) {
    const inside = letters.filter(entry=>entry.anchor!=='margin');
    const outside = letters.filter(entry=>entry.anchor==='margin' && entry.text?.trim());
    const margin = outside.length ? comicMarginLetters(ctx,frame,outside) : {height:0,rows:[]};
    const art = fitComicArt({...frame,height:frame.height-margin.height},image);
    const rows = placeComicLetters(ctx,art,inside,areas);
    if (rows) return {art,rows:[...rows,...margin.rows]};
    const fallback = comicMarginLetters(ctx,frame,letters);
    return {art:fitComicArt({...frame,height:frame.height-fallback.height},image),rows:fallback.rows};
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

export async function drawComicPage(host,canvas,spec,page,panels,loadImage,strict=false) {
    const pageWidth = COMIC_PAGE_WIDTH, pageHeight = COMIC_PAGE_HEIGHT;
    const first = page*spec.cells.length;
    const cells = panels.slice(first,first+spec.cells.length);
    const images = await Promise.all(cells.map(async panel => {
        if (!panel.imageId) return null;
        const blob = await loadImage(panel.imageId);
        return blob ? comicImage(host,blob) : null;
    }));
    if (strict && (images.length !== spec.cells.length || images.some(image=>!image))) throw Error('请先生成这页的全部画格。');
    canvas.width = pageWidth; canvas.height = pageHeight;
    const ctx = canvas.getContext('2d',{alpha:false});
    if (!ctx) throw Error('当前浏览器无法绘制漫画页。');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0,0,pageWidth,pageHeight);
    const hitMap=[];
    spec.cells.forEach((cell,index) => {
        const frame = comicCellRect(cell);
        const {x,y,width,height} = frame;
        const panel = cells[index];
        const letters = panel?.letters ?? [];
        const image = images[index];
        if (image) {
            let {art,rows} = layoutComicArt(ctx,frame,image,spec.letteringStyle==='manga'?[]:letters,panel.letterAreas);
            if(spec.letteringStyle==='manga'){
                rows=layoutMangaLetters(ctx,art,letters,panel.letterAreas,{...spec,characters:panel.scene.characters});
                if(rows===null){
                    const margin=mangaMarginLetters(ctx,frame,letters,{...spec,characters:panel.scene.characters});
                    art=fitComicArt({...frame,height:Math.max(1,frame.height-margin.height)},image);
                    rows=margin.rows.map(row=>({...row,y:row.y+frame.height-margin.height}));
                }
            }
            ctx.fillStyle = COMIC_ART_EDGE;
            ctx.fillRect(x,y,width,height);
            ctx.drawImage(image,art.x,art.y,art.width,art.height);
            if(spec.letteringStyle==='manga')paintMangaLetters(ctx,rows);else paintComicLetters(ctx,rows);
            hitMap.push({panelId:panel.id,art,frame,rows});
        } else {
            ctx.fillStyle = '#eaf3fc';
            ctx.fillRect(x,y,width,height);
            ctx.font = '600 34px sans-serif';
            ctx.fillStyle = '#395b7c';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText('第 '+(first+index+1)+' 格',x+24,y+height/2);
            paintComicLetters(ctx,comicMarginLetters(ctx,frame,letters).rows);
            hitMap.push({panelId:panel?.id,frame,art:frame,rows:[]});
        }
    });
    return hitMap;
}

export async function comicPageBlob(host,spec,page,panels,loadImage,strict=false) {
    const canvas=host.document.createElement('canvas');
    await drawComicPage(host,canvas,spec,page,panels,async id=>{
        const blob=await loadImage(id);
        if (!blob) throw Error('无法读取已生成的漫画画格，请重新打开作品或重画该格。');
        return blob;
    },strict);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if (!blob) throw Error('浏览器未能合成漫画页 PNG。');
    return blob;
}
