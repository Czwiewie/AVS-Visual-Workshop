import {comicPageDecoration} from './comic-page-layers.js';

const finite=value=>typeof value==='number'&&Number.isFinite(value);
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));

/** Page geometry is separate from scene design, so moving a frame never redraws art. */
export function normalizeComicCell(value) {
    if(!Array.isArray(value)||value.length!==4||!value.every(finite))throw Error('画格需要四个数字：横向位置、纵向位置、宽度、高度。');
    const [x,y,width,height]=value;
    if(x<0||y<0||width<=0||height<=0||x+width>1.000001||y+height>1.000001)throw Error('画格必须留在页面内，宽度和高度不能为零。');
    return value.map(n=>Math.round(n*100000)/100000);
}

export function normalizeComicCells(values) {
    if(!Array.isArray(values)||!values.length||values.length>12)throw Error('每页需要1—12个画格。');
    return values.map(normalizeComicCell);
}

export function normalizeComicPolygon(value) {
    if(value===undefined||value===null)return undefined;
    if(!Array.isArray(value)||value.length<3||value.length>12||!value.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>finite(n)&&n>=0&&n<=1)))throw Error('格形至少需要三个点，每个点都在画格内。');
    let area=0;
    value.forEach((p,i)=>{const q=value[(i+1)%value.length];area+=p[0]*q[1]-q[0]*p[1];});
    if(Math.abs(area)<.01)throw Error('格形太窄，请把边界拉开。');
    return value.map(p=>[...p]);
}

/** Version one is portable geometry. Version two also references local foreground originals. */
export function readComicLayoutTemplate(value) {
    if(value?.kind!=='avs-comic-layout'||![1,2].includes(value.version)||!['ltr','rtl'].includes(value.readingDirection)||
        value.version===2&&(!finite(value.pageWidth)||!finite(value.pageHeight)||!value.decoration))throw Error('不是支持的 AVS 漫画版式模板。');
    const cells=normalizeComicCells(value.cells),template={kind:'avs-comic-layout',version:value.version,readingDirection:value.readingDirection,cells};
    if(value.polygons!==undefined){
        if(!Array.isArray(value.polygons)||value.polygons.length!==cells.length)throw Error('模板格形和画格数量不同。');
        template.polygons=value.polygons.map(polygon=>normalizeComicPolygon(polygon)??null);
    }
    if(value.version===2){
        const geometry=pageGeometry(value);
        Object.assign(template,{pageWidth:geometry.width,pageHeight:geometry.height,decoration:comicPageDecoration(value.decoration,geometry)});
        if(value.panelCrops!==undefined){
            if(!Array.isArray(value.panelCrops)||value.panelCrops.length!==cells.length)throw Error('模板裁切和画格数量不同。');
            template.panelCrops=value.panelCrops.map(crop=>normalizeComicCrop(crop)??null);
        }
        if(value.panelFits!==undefined){
            if(!Array.isArray(value.panelFits)||value.panelFits.length!==cells.length||
                value.panelFits.some(fit=>!['contain','cover'].includes(fit)))throw Error('模板图片适配和画格数量不同。');
            template.panelFits=[...value.panelFits];
        }
    }
    return template;
}

export function withComicPageTemplate(record,value,start,end) {
    const {cells,polygons,panelCrops,panelFits,decoration}=readComicLayoutTemplate(value);
    if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>record.panels.length||cells.length!==end-start)throw Error('模板格数和当前页不同。请先选择相同格数，原图未改动。');
    if(decoration&&start%cells.length!==0)throw Error('模板只能应用到完整页面，原图未改动。');
    const next=decoration?withComicPageDecoration(record,start/cells.length,decoration):
        {...record,documentVersion:Math.max(3,record.documentVersion??0),layoutRevision:(record.layoutRevision??0)+1};
    return {...next,
        panels:record.panels.map((panel,index)=>index<start||index>=end?panel:{...panel,frame:cells[index-start],
            ...(polygons?{clipPolygon:polygons[index-start]??undefined}:{}),
            ...(panelCrops?{crop:panelCrops[index-start]??undefined}:{}),...(panelFits?{fit:panelFits[index-start]}:{})})};
}

export function withComicPageDecoration(record,page,value) {
    if(!Number.isInteger(page)||page<0||page>=record.pages)throw Error('要调整的漫画页已改变。');
    const decoration=comicPageDecoration(value,pageGeometry(record)),pageDecorations={...record.pageDecorations};
    if(decoration.layers.length||decoration.bleed.some(value=>value>0))pageDecorations[page]=decoration;
    else delete pageDecorations[page];
    const next={...record,documentVersion:Math.max(3,record.documentVersion??0),layoutRevision:(record.layoutRevision??0)+1};
    if(Object.keys(pageDecorations).length)next.pageDecorations=pageDecorations;
    else delete next.pageDecorations;
    return next;
}

export function normalizeComicCrop(value) {
    if(value===undefined||value===null)return undefined;
    return normalizeComicCell(value);
}

export function pageGeometry(options={}) {
    const width=Number(options.pageWidth??1200),height=Number(options.pageHeight??1800);
    if(!Number.isInteger(width)||!Number.isInteger(height)||width<400||height<400||width>4096||height>4096||width*height>12000000)throw Error('页面尺寸请用400—4096像素，总像素不超过1200万。');
    return {width,height};
}

export function movedComicCell(cell,dx,dy) {
    const [x,y,w,h]=normalizeComicCell(cell);
    return normalizeComicCell([clamp(x+dx,0,1-w),clamp(y+dy,0,1-h),w,h]);
}

/** Imported and generated pages share this geometry; no model settings are touched. */
export function withComicPanelLayout(record,panelId,changes) {
    const exists=record.panels.some(p=>p.id===panelId);
    if(!exists)throw Error('找不到要调整的画格。');
    const clean={};
    if(changes.frame!==undefined)clean.frame=changes.frame===null?undefined:normalizeComicCell(changes.frame);
    if(changes.clipPolygon!==undefined)clean.clipPolygon=normalizeComicPolygon(changes.clipPolygon);
    if(changes.crop!==undefined)clean.crop=normalizeComicCrop(changes.crop);
    if(changes.fit!==undefined){if(!['contain','cover'].includes(changes.fit))throw Error('请选择保留全图或填满画格。');clean.fit=changes.fit;}
    if(changes.textBaked!==undefined)clean.textBaked=changes.textBaked===true;
    return {...record,documentVersion:Math.max(3,record.documentVersion??0),layoutRevision:(record.layoutRevision??0)+1,panels:record.panels.map(p=>p.id===panelId?{...p,...clean}:p)};
}

export function comicContinuityReport(record) {
    const last=new Map(),rows=[];
    record.panels.forEach((panel,index)=>{
        for(const role of panel.scene?.characters??[]){
            const key=role.archiveId||role.comicCastId||role.label;
            if(!key)continue;
            const state={appearance:role.positive??'',outfit:role.outfit??'',side:role.side??'',depth:role.depth??''},previous=last.get(key);
            if(previous){
                const changed=Object.keys(state).filter(field=>state[field]&&previous.state[field]&&state[field]!==previous.state[field]);
                if(changed.length)rows.push({characterId:key,label:role.label||key,fromPanel:previous.panelId,toPanel:panel.id,
                    fromIndex:previous.index,toIndex:index,changed,confirmed:!!panel.continuityConfirmed,
                    note:panel.continuity??'',kind:'需要核对；正文中的明确变化可以保留'});
            }
            last.set(key,{state,panelId:panel.id,index});
        }
    });
    return rows;
}
