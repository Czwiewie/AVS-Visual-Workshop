import {comicLettering,comicSpec} from './comics.js';
import {normalizeComicPolygon} from './comic-layout.js';
import {comicContinuityPromptState} from './comic-continuity.js';

export const MOSS_LAYOUT_REFERENCE=Object.freeze({
    commit:'a8b4ca1e2b4b6e863fb9ba054addf084fa5a4484',
    guideSha256:'a03845c2cb582ea448e407ac7c81e7437daec1642509529461471fd82eda4976',
    compilerSha256:'1d75780cf9f22f9ebed1a33d8100158f8d73ebfe59a5d435c1cc8c8e1374a8a3',
});

const MAX_EDGE=4096,MAX_AREA=12_000_000;
const pixelEdge=value=>Number(value.toFixed(9));

function dimensions(width,height) {
    if(![width,height].every(n=>Number.isSafeInteger(n)&&n>0&&n%16===0&&n<=MAX_EDGE)||width*height>MAX_AREA)
        throw Error('MOSS 模型画布宽高须为 16 的正整数倍，工坊上限为 4096 像素单边、1200 万像素总面积。');
}

/** Convert visible draft coordinates [x1,y1,x2,y2] to MOSS model coordinates. */
export function mossCenteredBox(box,width,height) {
    dimensions(width,height);
    if(!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite))throw Error('MOSS 框需要四个有限像素坐标。');
    const [left,top,right,bottom]=box;
    if(left<0||top<0||right>width||bottom>height||left>=right||top>=bottom)
        throw Error('MOSS 框须有正面积并完整位于模型画布内。');
    const result=[Math.floor(pixelEdge(top))-height/2,Math.floor(pixelEdge(left))-width/2,
        Math.ceil(pixelEdge(bottom))-height/2,Math.ceil(pixelEdge(right))-width/2];
    if(result[0]>=result[2]||result[1]>=result[3])throw Error('MOSS 框小于模型像素精度。');
    return result;
}

function frameBox(frame,width,height) {
    if(!Array.isArray(frame)||frame.length!==4||!frame.every(Number.isFinite))throw Error('MOSS 画格需要有效的页内位置和尺寸。');
    const [x,y,w,h]=frame;
    if(x+w>1+Number.EPSILON||y+h>1+Number.EPSILON)throw Error('MOSS 框须有正面积并完整位于模型画布内。');
    const box=[x*width,y*height,pixelEdge((x+w)*width),pixelEdge((y+h)*height)];
    mossCenteredBox(box,width,height);
    return box;
}

function letterAnchor(letter,index,rtl) {
    const y=60+200*index;
    const at={'tl':[60,y],'tr':[660,y],'bl':[60,720+y*.15],'br':[660,720+y*.15]};
    return letter.position??letter.preferredPosition??at[letter.anchor]??[rtl?600:60,y];
}

function bakedLetterBox(rect,at,letter) {
    const [left,top,right,bottom]=rect;
    const width=right-left,height=bottom-top;
    const w=(letter.width??535)/1000,h=Math.min(.34,.15+(letter.text.split('\n').length-1)*.06);
    const x=Math.min(at[0]/1000,1-w),y=Math.min(at[1]/1000,1-h);
    return [left+width*x,top+height*y,left+width*(x+w),top+height*(y+h)].map(pixelEdge);
}

const letterStyle={
    dialogue:'readable dialogue balloon',thought:'soft-edged thought balloon',
    caption:'readable narrative caption',sfx:'expressive sound-effect lettering',
};
const textFields=(value,fields)=>fields.map(key=>value?.[key]);

/** The page trim maps independently along x and y to the actual model canvas.
 * An old panel bitmap crop and print-only decorations are outside this path. */
export function compileMossComicLayout(record,page,{width,height,lettering}={}) {
    dimensions(width,height);
    if(!['baked','local'].includes(lettering))throw Error('请选择 MOSS 内嵌文字或工坊叠字。');
    const {layout,pages,customCells,readingDirection,sourceMode,longForm}=record??{};
    const spec=comicSpec(layout,pages,{customCells,readingDirection,sourceMode,longForm});
    if(!Number.isSafeInteger(page)||page<0||page>=spec.pages||!Array.isArray(record.panels))
        throw Error('请先选择一页完整的漫画分镜。');
    const start=page*spec.cells.length,panels=record.panels.slice(start,start+spec.cells.length);
    if(panels.length!==spec.cells.length)throw Error('当前漫画页的画格不完整。');
    const roles=panels.map(panel=>panel.scene?.characters??[]),rtl=readingDirection==='rtl',
        groups=panels.map(panel=>comicLettering(panel.letters??[],48).filter(letter=>letter.text));
    const literals=[...new Set(groups.flat().flatMap(({text})=>[text,...text.split(/\r?\n/).map(line=>line.trim()).filter(Boolean)]))]
        .sort((a,b)=>b.length-a.length);
    const describe=values=>values.flatMap(value=>{
        if(typeof value!=='string')return [];
        let text=value;
        for(const literal of literals)text=text.replaceAll(literal,' ');
        return text.trim()?[text.trim()]:[];
    }).join('. ');
    const summary={caption:[
        'Compose a single anime manga page with '+panels.length+' distinct ordered panels, visible borders and gutters.',
        'Read '+(rtl?'right to left':'left to right')+', then top to bottom. Follow the frame order and positions.',
        'Preserve recurring subjects between frames and separate the depicted moments.',
        lettering==='baked'?'Render only the literal text items in their own frames and keep the supplied language and line breaks.':
            'Produce art without printed text, glyphs or empty speech balloons. Leave quiet space for separately typeset dialogue.',
    ].join(' '),canvas:panels.length===1?'single':'multi_panel'};
    const items=[],modelLetters=[],localLetters=[];
    for(const [index,panel] of panels.entries()) {
        const order=index+1,rect=frameBox(panel.frame??spec.cells[index],width,height),scene=panel.scene??{};
        const polygon=normalizeComicPolygon(panel.clipPolygon);
        const details=describe([scene.base,panel.beat,panel.continuity,comicContinuityPromptState(panel),
            ...textFields(scene.shot,['framing','camera','layout','focus','lighting']),
            ...(scene.interactions??[]).flatMap(item=>textFields(item,['action','response','object','contact']))]);
        items.push({label:'object',caption:[
            'Frame '+order+'. '+(panel.empty?'Keep this frame intentionally empty.':details||'A distinct story frame.'),
            polygon?'Keep the visible composition inside this panel boundary (relative corners in order): '+JSON.stringify(polygon)+'.':'',
        ].filter(Boolean).join(' '),bbox:rect});
        if(!panel.empty)for(const person of roles[index]) {
            const caption=describe(textFields(person,['label','positive','outfit','pose','expression','gaze','side','depth','appearanceChange']));
            if(caption)items.push({label:'character',caption:'Frame '+order+' · '+caption,bbox:rect});
        }
        for(const [letterIndex,letter] of groups[index].entries()) {
            const at=letterAnchor(letter,letterIndex,rtl);
            const speaker=roles[index].find(person=>person.id===letter.speaker);
            if(lettering==='baked') {
                if(letter.anchor==='margin')throw Error('第 '+order+' 格有格外文字，请选工坊叠字或先调整文字位置。');
                const bbox=bakedLetterBox(rect,at,letter);
                items.push({label:'text',caption:'Frame '+order+' · '+letterStyle[letter.type]+
                    (letter.flow==='vertical'?' · vertical typesetting':letter.flow==='horizontal'?' · horizontal typesetting':''),text:letter.text,bbox});
                modelLetters.push({panelId:panel.id,order,type:letter.type,text:letter.text});
            }else {
                localLetters.push({...letter,speaker:speaker?.label||letter.speaker,sourcePanelId:panel.id,
                    position:undefined,target:undefined,locked:false,
                    preferredPosition:[Math.round((rect[0]+(rect[2]-rect[0])*at[0]/1000)/width*1000),
                        Math.round((rect[1]+(rect[3]-rect[1])*at[1]/1000)/height*1000)]});
            }
        }
    }
    const draft={width,height,bbox_coord_space:'abs',bbox_format:'xyxy',summary,items};
    const json={summary,items:items.map(item=>({...item,bbox:mossCenteredBox(item.bbox,width,height)})),
        bbox_coord_space:'abs_centralized',bbox_format:'yxyx'};
    return {prompt:JSON.stringify(json),json,draft,localLetters,modelLetters};
}
