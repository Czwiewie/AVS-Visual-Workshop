import {spanAt} from './geometry.js';
import {isFullFive} from '../nai-edition.js';
import {frameKey} from '../illustration/frame-evidence.js';
import {actingBrief} from './performance.js';
import {naiPanelMotion} from './continuity.js';
import {renderShot} from '../shots.js';
import {readTerms} from '../illustration/nai-terms.js';

const percent=x=>Math.round(100*x)+'%';
const compact=list=>[...new Set(list.filter(Boolean))].join(', ');
const round=v=>Math.round(v*100)/100;
const retained=(s,blocked)=>s.split(/,\s*/).filter(t=>!blocked.test(t.trim())).join(', ');
const screen=/^(?:centered in the frame|on the (?:left|right)|in the (?:upper|lower) (?:left|center|right) of the frame)$/i;
const count=/^(?:solo|\d+\+?\s*(?:boy|girl|other)s?|no humans)$/i;
function pageScene(members,cells,ink,rtl){
    const scene={shot:{framing:'manga page',camera:'',focus:'',layout:'',lighting:''},characters:[],interactions:[],
        negative:'text, letters, speech bubbles, captions, signatures, logo, cropped panels, broken gutters',
        naiEdition:{kind:'sheet',ink}};
    const points=new Set(),negatives=new Set(),places=[];
    const amounts={girl:0,boy:0,other:0};
    for(const [slot,panel] of members.entries()){
        const [x,y,w,h]=cells[slot];
        // Resolve local hands, outfit and gaze before the same actor appears a second time on the page.
        const motion=panel.blocking?naiPanelMotion(panel,panel.scene):null;
        const original=motion?.scene??panel.scene;
        const view=renderShot(original,'nai',true,false);
        const d=panel.direction??{};
        const part=(y<.01&&h<1?'top ':y+h>.99&&h<1?'bottom ':h<1?'middle ':'')+
            (x<.01&&w<1?'left':x+w>.99&&w<1?'right':w===1?'full width':'middle');
        const area=part+' panel at x '+percent(x)+' to '+percent(x+w)+' and y '+percent(y)+' to '+percent(y+h);
        const action=actingBrief(d.acting);
        const base=retained(view.base,count);
        places.push(area+'. '+compact([base,d.motion,action,motion?.notes??panel.continuity,
            panel.letters?.some(s=>s.text?.trim())?'quiet open space beside the focal area':''])+'.');
        if(view.negative)negatives.add(view.negative);
        for(const [i,role] of view.characters.entries()){
            const s=original.characters[i];
            const kind=/\b(?:1?boy|man|male)\b/i.test(role.positive)?'boy':/\b(?:1?girl|woman|female)\b/i.test(role.positive)?'girl':'other';
            amounts[kind]++;
            // Character placement is in physical page coordinates. Reading order only controls story time.
            const f=s.naiFrame?.frame===frameKey(original,s)?s.naiFrame:null;
            const u=Number.isFinite(f?.x)?f.x:({left:.25,right:.75}[s.side]??(i+1)/(view.characters.length+1));
            const v=Number.isFinite(f?.y)?f.y:.5;
            const px=round(x+w*Math.min(.9,Math.max(.1,u))),py=round(y+h*Math.min(.9,Math.max(.1,v)));
            const key=px+','+py;
            if(points.has(key)||!Number.isFinite(px+py))return;
            points.add(key);
            const description=retained(role.positive,screen).replace(/^(?:1?girl|1?boy|other),\s*/i,'');
            const a={id:'p'+(scene.characters.length+1),archiveId:s.archiveId,comicCastId:s.comicCastId,label:s.label,
                positive:compact([kind,part+' panel',description]),negative:role.negative||'',side:px<.4?'left':px>=.6?'right':'center'};
            a.naiFrame={x:px,y:py,frame:frameKey(scene,a),source:'整页画格'};
            scene.characters.push(a);
        }
    }
    if(scene.characters.length>22)return;
    const n=Object.entries(amounts).filter(([,n])=>n).map(([k,n])=>n+k+(n>1?'s':'')).join(', ');
    scene.base=compact([n,ink?'black and white manga, tapered pen strokes, deep blacks, fine screentone':'limited color manga, cel shading',
        'one portrait comic page with exactly '+cells.length+' panels. Read '+(rtl?'right to left':'left to right')+' then downward. One instant per panel. Repeat the same cast across time, keep the same costume and landmarks. Full bleed artwork separated by straight continuous white gutters about 1% wide, without outer margin or lettering.',
        ...places]);
    scene.negative=compact([scene.negative,...negatives]);
    if(scene.base.length>2900||scene.negative.length>1800||scene.characters.some(r=>r.positive.length>930))return;
    return scene;
}
export function naiPages(record,spec,indices,opts){
    const jobs=new Map(),{connection:c,style,draw}=opts,active=new Set(indices);
    if(!spec.sheetPlan||!style?.artist||!isFullFive(c)||c.naiReference?.enabled||c.baiPlan?.refs||c.naiParameterDecision||
        c.naiReplay||c.naiAdvanced?.useOrder===false||c.imageProvider!=='official'&&!c.naiStudio?.relayPages)return jobs;
    const size=c.naiParameterBinding?.draw??draw;
    const adaptable=c.naiStudio?.canvas==='fit'||c.naiStudio?.canvas!=='original'&&c.baiPlan?.autoCanvas&&
        size?.width===c.baiPlan.draw?.width&&size?.height===c.baiPlan.draw?.height;
    if((c.naiAdjustment?.mode==='manual'||c.naiParameterBinding)&&!adaptable&&
       size?.width&&size.height&&Math.abs(size.width/size.height-2/3)>.1)return jobs;
    const locked=readTerms(style.artist.positive||'');
    if(locked.error||locked.cues.some(t=>count.test(t.key)))return jobs;
    for(const [page,layout] of spec.sheetPlan.entries()){
        const {start,end,size}=spanAt(spec,page);
        if(size<2||size>5||layout.black||layout.rows.some(row=>row.tilt||row.shots.some(s=>s.tilt||s.edge!=='frame')))continue;
        const cells=spec.sheets[page];
        if(cells.some(([, ,w,h])=>w<.24||h<.20||w*h<.12))continue;
        const members=record.panels.slice(start,end);
        if(members.length!==size||members.some((p,i)=>!active.has(start+i)||p.imageId||p.artNeedsUpdate||p.generation||
            p.scene.userDirected||p.scene.characters.length>4||p.direction?.acting?.heel==='planted'||p.direction?.acting?.recoil||
            p.direction?.stage==='contact'||p.scene.interactions?.some(r=>r.contact||r.target||r.holder)||p.scene.sceneStructure?.contacts?.length||p.scene.characters.length>1&&p.scene.interactions?.length))continue;
        const scene=pageScene(members,cells,spec.ink||members.every(p=>p.direction?.art==='ink'),spec.readingDirection!=='ltr');
        if(!scene)continue;
        jobs.set(start,{page,start,end,size,nai:true,layout,cells,vertical:layout.axis==='columns',
            panel:{wholeSheet:true,beat:'NAI 5 整页 · 第 '+(page+1)+' 页，共 '+size+' 格',scene,letters:[]}});
    }
    return jobs;
}

// Rows and columns can be of unequal length. Find the full-width (or full-height)
// cuts first, then search only inside each resulting band for its own cuts.
export function partitions(data,width,height,job,find){
    const {layout,cells,vertical:cols}=job,along=cols?0:1,cross=1-along;
    let pos=0;
    const bands=layout.rows.map(row=>row.shots.map(()=>pos++));
    function cut(indices,axis,x,y,w,h){
        const sorted=[...indices].sort((a,b)=>cells[a][axis]-cells[b][axis]);
        const d=axis===0?w:h;
        if(indices.length<2)return [{id:indices[0],at:0,length:d}];
        let pixels=data;
        if(w!==width||h!==height){
            pixels=new Uint8ClampedArray(4*w*h);
            for(let j=0;j<h;j++)pixels.set(data.subarray(4*((j+y)*width+x),4*((j+y)*width+x+w)),4*j*w);
        }
        const cuts=find(pixels,w,h,axis===0,sorted.map(id=>cells[id]));
        return sorted.map((id,i)=>{
            const at=cuts[i-1]?.right??0,length=(cuts[i]?.left??d)-at;
            if(length<110)throw Error('实际画格过窄，无法可靠拆分');
            return {id,at,length};
        });
    }
    const rects=[],sizes={bands:[],shots:[]};
    for(const a of cut(bands.map(b=>b[0]),along,0,0,width,height)){
        const i=bands.findIndex(b=>b[0]===a.id),row=bands[i];
        sizes.bands[i]=a.length;sizes.shots[i]=[];
        const box=cols?[a.at,0,a.length,height]:[0,a.at,width,a.length];
        for(const b of cut(row,cross,...box)){
            rects[b.id]=cols?[a.at,b.at,a.length,b.length]:[b.at,a.at,b.length,a.length];
            sizes.shots[i][row.indexOf(b.id)]=b.length;
        }
    }
    return {rects,sizes};
}
export function adaptWeights(page,sizes){
    const cols=page.axis==='columns';
    function fit(group,lengths,min){
        if(lengths?.length!==group.length||lengths.some(x=>!Number.isFinite(x)||x<=0))throw Error('整页分格记录不完整。');
        const total=lengths.reduce((a,b)=>a+b,0);
        const delta=lengths.map(x=>Math.max(.001,x/total-min));
        const high=Math.max(...delta);
        group.forEach((s,i)=>s.weight=Math.max(.18,delta[i]*6/high));
    }
    fit(page.rows,sizes.bands,cols?.155:.126);
    page.rows.forEach((row,i)=>fit(row.shots,sizes.shots[i],cols?.15:.19));
    return page;
}
