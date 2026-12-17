import {frameTexts} from './frame-evidence.js';
import {includesCue,normalText} from './nai-vocabulary.js';

// Pass one: settle the camera before deciding whether clothes, hands or feet
// are visible. Pass two: fit the resolved action into this frame, not the page.
export const COMPOSITION_GUIDANCE=' Compose one viewpoint per shot. Separate viewer left/right, near/far depth, physical height and gaze. '+
    'Give a named person the side and depth in this beat. Keep these in side/depth, not in appearance. Include relevant position and setting evidence in sourceQuote. '+
    'Use sceneStructure for the actual boundaries, shared perspective, support surfaces and occlusion order. Anchor near, middle and distant shapes with visible scale changes. '+
    'Retain the stated place, weather, time and material cues. In a narrow room fit the camera along its open axis without enlarging the room. '+
    'For an explicitly full figure keep a small margin beyond the highest and lowest visible points. Preserve deliberate cuts and occlusion. '+
    'In a group keep faces and important contacts legible within the chosen crop. For a comic use the canvas of each cell in reading order, including on later pages. '+
    'Do not copy these directions or any field names into drawing text. ';

const distances=[
    ['full body',/^(?:全身(?:像|照|立绘|构图|入镜|入画|取景|镜头|全景|图)?|从头到脚(?:入画|入镜|完整入镜)?|full (?:body|figure|length)(?: shot| portrait| view)?|head to toe)$/i],
    ['waist-up portrait',/^(?:半身(?:像|照|构图|入画|镜头|图)?|腰部以上|上半身|waist up(?: portrait)?|upper body)$/i],
    ['head-and-shoulders portrait',/^(?:头像|大头照|头肩(?:像|构图|特写)?|headshot|head and shoulders(?: portrait)?)$/i],
    ['face close-up',/^(?:[脸面]部特写|只画脸|fac(?:e|ial) close ?up|face only)$/i],
    ['eye close-up',/^(?:眼(?:部|睛)特写|eyes? close ?up)$/i],
    ['hand close-up',/^(?:双?手部?特写|手指特写|只画手|hands? close ?up|close ?up of (?:the )?hands?)$/i],
    ['foot close-up',/^(?:[脚足]部?特写|只画脚|(?:feet|foot) close ?up)$/i],
    ['wide shot',/^(?:远景(?:构图|镜头)?|大远景|全景(?:构图|镜头)?|wide shot|wide environmental shot)$/i]
];
const angles=[
    ['high angle',/^(?:俯拍|俯视角|俯视机位|高机位|高角度俯拍|high angle|from above)$/i],
    ['low angle',/^(?:仰拍|仰视角|仰视机位|低机位|低角度仰拍|low angle|from below)$/i],
    ['overhead view',/^(?:垂直俯拍|正上方俯拍|鸟瞰(?:视角)?|顶视角|overhead(?: view)?|top down(?: view)?)$/i],
    ['eye level',/^(?:平视(?:镜头|机位|视角)?|平拍|eye level)$/i],
    ['side view',/^(?:正侧面机位|侧面(?:机位|拍摄|视角)|侧拍|side view)$/i],
    ['over-the-shoulder view',/^(?:过肩(?:镜头|视角)|越肩(?:镜头|视角)|over the shoulder(?: view| shot)?)$/i]
];
const normalize=s=>normalText(s).replace(/[.。]$/,'');
function choice(lines,patterns,user){
    const hits=new Set();
    for(const s of lines){
        if(!user&&!/^(?:镜头|画面|机位|取景|构图|采用|全身入镜|全身入画)/.test(s))continue;
        const part=normalize(s).replace(/^(?:请|要求|使用|想要|画成|改成|采用|保持|只要|拍成|画面|画|用|人物|角色|主体|完整|全员|双人|单人|多人|选用|镜头|机位|略微|轻微|取景|构图|为|是|：|:|\s)+/u,'');
        const pair=part.match(/^(全身|半身|头肩像|脸部特写|手部特写|足部特写)(俯拍|仰拍|平视)$/)||
            part.match(/^(俯拍|仰拍|平视)(全身|半身|头肩像|脸部特写|手部特写|足部特写)$/);
        const candidates=pair?pair.slice(1):[part];
        for(const [value,pattern] of patterns)if(candidates.some(word=>pattern.test(word)))hits.add(value);
    }
    return hits.size>1?null:[...hits][0];
}
// A camera-only request must not hide the current action from the independent
// pose pass. Only strip exact camera clauses from that temporary input.
export function motionInput(input){
    const cameraOnly=text=>{
        const clauses=typeof text==='string'?text.split(/[，,;；。]/).map(t=>t.trim()).filter(Boolean):[];
        return clauses.length>0&&clauses.every(t=>choice([t],distances,true)||choice([t],angles,true)||
            /^(?:(?:人物|角色|主体)?(?:位于|在)?)?(?:画面|屏幕|画幅)的?(?:左上|右上|左下|右下|正中|中央|左|右)(?:角|侧|边|方)?$/.test(t));
    };
    const copy={...input};
    if(cameraOnly(copy.requestedFocus))delete copy.requestedFocus;
    if(input.drawingBrief){
        copy.drawingBrief={...input.drawingBrief};
        for(const k of ['scene','focus'])if(cameraOnly(copy.drawingBrief[k]))delete copy.drawingBrief[k];
    }
    return copy;
}
const cleanParts=s=>String(s??'').split(/[,，;；]/).map(t=>t.trim()).filter(Boolean);
const fixed=(s,patterns)=>cleanParts(s).some(t=>patterns.some(([,re])=>re.test(normalize(t))));
const bounded=(current,piece,max=280)=>{
    if(!piece||includesCue(current,piece))return current;
    const next=[current,piece].filter(Boolean).join(', ');
    return next.length<=max?next:current;
};
const capture=/\b(?:full (?:body|figure|length)|whole (?:body|figure)|head to (?:toe|foot|shoes))\b|全身|从头到脚/;
const cut=/\b(?:close ?up|portrait crop|head ?shot|face only|bust shot|waist up|chest up|upper body|knee up|thigh up|cowboy shot|half body|head and shoulders)\b|特写|半身|头肩|头像|膝上/;
const weighting=/[{}\[\]<>]|::/;
function changeCamera(shot,requested,angle){
    if(requested&&!weighting.test(shot.framing)&&normalize(shot.framing)!==normalize(requested)){
        // The user's unambiguous crop also supersedes a planner's compound
        // crop. Retain compatible spatial facts in layout and sceneStructure.
        if(!(requested==='full body'&&capture.test(normalize(shot.framing))&&!cut.test(normalize(shot.framing))))
            shot.framing=requested;
    }
    if(angle&&!weighting.test(shot.camera||'')){
        const direction=/^(?:(?:very |slightly )?(?:high angle|low angle|overhead|eye level|from above|from below|top down|side view|front view|rear view|over the shoulder)|俯拍|仰拍|平视)(?: (?:view|shot|camera|character view))?$/i;
        const keep=cleanParts(shot.camera).filter(t=>!direction.test(normalize(t)));
        const value=[angle,...keep].join(', ');
        if(value.length<=280)shot.camera=value;
    }
}

// Literal, bounded translations only. Never copy raw dialogue, arbitrary free
// text, a title, an archive location or a previous panel into an image prompt.
const setting=[
    ['corridor',/^(?:狭窄|窄小|狭长|逼仄|很窄)的?(?:走廊|过道|通道)$/,'narrow corridor',/^(?:wide|broad|spacious|open) (?:corridor|hallway)$/i],
    ['lift',/^(?:狭窄|狭小|逼仄|拥挤)的?电梯(?:轿厢)?$/,'cramped elevator',/^(?:spacious|wide|large) (?:elevator|lift)$/i],
    ['cabin',/^(?:狭小|逼仄|拥挤)的?车厢$/,'cramped train carriage'],
    ['plaza',/^(?:宽敞|开阔|空旷|宽阔)的?广场$/,'open plaza'],
    ['valley',/^(?:云雾缭绕|雾气弥漫|薄雾笼罩|雾中)的?山谷$/,'misty mountain valley'],
    ['platform',/^(?:火车站|车站)?(?:站台|月台)$/,'station platform'],
    ['station',/^(?:车站|站台)的?玻璃(?:屋顶|顶棚|顶|雨棚)下$/,'under a glass station canopy'],
    ['stone',/^(?:雨后|潮湿|湿润|湿滑|积水|被雨水打湿|雨后湿润)的?石(?:阶|台阶)$/,'wet stone steps'],
    ['weather',/^(?:雨夜|下雨的夜晚|夜雨)$/,'rainy night',/^(?:sunny day|clear daylight|bright noon|bright sunny day)$/i],
    ['weather',/^(?:晴朗的白天|晴天白昼)$/,'sunny day',/^(?:rainy night|snowy night)$/i],
    ['weather',/^(?:雪夜|下雪的夜晚)$/,'snowy night',/^(?:sunny day|clear daylight|bright noon)$/i],
    ['time',/^(?:黎明|拂晓|清晨)$/,'early morning'],
    ['time',/^(?:黄昏|日暮|傍晚)$/,'dusk']
];
const layers={前景:'foreground',近处:'foreground',中景:'midground',远处:'background',背景:'background',远景:'background',后景:'background'};
const anchors={石阶:'stone steps',台阶:'steps',椅子:'chair',扶手椅:'armchair',长椅:'bench',栏杆:'railing',木栏杆:'wooden railing',树枝:'branches',树叶:'foliage',芦苇:'reeds',花丛:'flowers',草丛:'grass',岩石:'rocks',桥:'bridge',石桥:'stone bridge',木桥:'wooden bridge',河流:'river',湖面:'lake',瀑布:'waterfall',双瀑布:'twin waterfalls',山谷:'valley',山脉:'mountain range',群山:'mountains',远山:'mountains',雪山:'snowy mountains',城市天际线:'city skyline',列车:'train',站台:'platform',窗户:'window',落地窗:'floor-to-ceiling window',灯塔:'lighthouse',石柱:'stone column',建筑群:'buildings'};
const layer=part=>part.match(/^(前景|近处|中景|远处|背景|远景|后景)(?:里|中)?(?:是|有|可见|为|设置|放置|安排|露出|：|:)\s*(?:一座|一条|一片|一段|一把|一个|一道|一列|一根)?([一-龥]{1,10})$/);
function literalPlaces(parts){
    const values=new Map();
    const record=(category,value,opposite)=>{
        const prev=values.get(category);
        if(prev===undefined||prev?.value===value)values.set(category,{value,opposite});
        else values.set(category,null);
    };
    for(const s of parts){
        const a=layer(s);
        if(a&&Object.hasOwn(anchors,a[2])){
            const name=anchors[a[2]];
            record('layer '+name,name+' in the '+layers[a[1]]);
        }
        const phrase=s.replace(/^(?:场景|地点|环境|时间|天气|背景)(?:设置在|设在|设为|为|是|：|:|在)?\s*/,'')
            .replace(/^(?:在|身处|位于|置身于)/,'').replace(/(?:之中|里面|内|里)$/,'');
        for(const [key,re,value,opposite] of setting)if(re.test(phrase))record(key,value,opposite);
    }
    return values;
}
function applySetting(scene,input,lines){
    if(input.drawingBrief?.omit)return;
    const source=literalPlaces(lines.beat);
    const locations=['corridor','lift','cabin','plaza','valley','platform','station'];
    for(const parts of [lines.focus,lines.direct]){
        const user=literalPlaces(parts);
        if(locations.some(k=>user.has(k)))for(const k of locations)source.delete(k);
        if(user.has('weather')||user.has('time')){source.delete('weather');source.delete('time');}
        for(const [key,item] of user)source.set(key,item);
    }
    const available=[scene.base,scene.shot.layout,scene.shot.lighting,scene.sceneStructure?.environment,
        ...(scene.sceneStructure?.objects??[]).map(o=>[o.description,o.placement].join(' '))].join(', ');
    const negative=[scene.negative,input.lockedArtistPrompt?.negativeTemplate,input.drawingBrief?.omit].filter(Boolean).join(', ');
    let remaining=165;
    for(const [key,item] of source){
        if(!item)continue;
        const {value,opposite}=item;
        const name=key.startsWith('layer ')?key.slice(6):value;
        if(includesCue(negative,name)||includesCue(input.lockedArtistPrompt?.positiveTemplate,name))continue;
        if(key.startsWith('layer ')&&!weighting.test(scene.base)&&!scene.sceneStructure?.objects?.some(o=>includesCue(o.description,name))){
            const possible=[...new Set(Object.values(layers))].map(d=>name+' in the '+d);
            const parts=cleanParts(scene.base);
            const found=parts.filter(t=>possible.includes(normalize(t)));
            if(found.length===1&&normalize(found[0])!==value){
                const next=parts.map(t=>t===found[0]?value:t).join(', ');
                if(next.length<=4000)scene.base=next;
                continue;
            }
        }
        if(includesCue(available,name))continue;
        if(opposite&&cleanParts(scene.base).some(t=>opposite.test(t))){
            const next=cleanParts(scene.base).map(t=>opposite.test(t)?value:t).join(', ');
            if(next.length<=4000)scene.base=next;
            continue;
        }
        if(value.length+2>remaining)continue;
        // A generic description is less reliable than a fully resolved prop.
        const next=bounded(scene.base,value,4000);
        if(next!==scene.base){scene.base=next;remaining-=value.length+2;}
    }
}
export function prepareCamera(scene,input={},portrait=false){
    if(!scene.shot)return scene;
    const lines=frameTexts(scene,input,portrait);
    const observations=new Set(input.observations?.map(r=>r.type));
    const pick=patterns=>{
        for(const layer of [lines.direct,lines.focus]){
            const chosen=choice(layer,patterns,true);
            if(chosen!==undefined)return chosen;
        }
        return choice(lines.beat,patterns,false);
    };
    const template=input.lockedArtistPrompt?.positiveTemplate;
    const locked=observations.has('composite')||observations.has('camera');
    const fixedCrop=portrait&&(!!input.shotDirection||!input.design);
    const crop=locked||fixedCrop||fixed(template,distances)?'':pick(distances);
    const camera=locked||fixed(template,angles)?'':pick(angles);
    const before={...scene.shot};
    changeCamera(scene.shot,crop,camera);
    // Remove an exact duplicate of the superseded camera tag. Preserve
    // compound visual descriptions, weights and all unrelated base words.
    if(scene.base&&!weighting.test(scene.base)){
        const replaced=['framing','camera'].filter(k=>before[k]&&before[k]!==scene.shot[k])
            .map(k=>normalize(before[k]));
        if(replaced.length){
            const pieces=cleanParts(scene.base);
            const keep=pieces.filter(t=>!replaced.includes(normalize(t)));
            if(keep.length&&keep.length<pieces.length)scene.base=keep.join(', ');
        }
    }
    if(!observations.has('composite')&&!observations.has('environment'))applySetting(scene,input,lines);
    return scene;
}

const confined=/\b(?:(?:tight|narrow|confined|cramped|small) (?:interior|hallway|corridor|alley|space|room|cabin|passage|elevator|lift|train carriage|stairwell)|inside (?:an? |the )?(?:elevator|lift))\b|狭窄|狭小|逼仄/;
const open=/\b(?:open (?:plaza|square|field|plain|valley)|wide landscape|mountain valley|expansive landscape|vast plain)\b|开阔|空旷/;
function canvas(input){
    const frame=input.planningFrame;
    if(frame?.locked===false||!['landscape','portrait','square'].includes(frame?.orientation))return '';
    return frame.orientation;
}
const centered=/^(?:one centered subject with a readable silhouette|centered(?: portrait| composition)?|subject centered|symmetrical centered portrait)$/i;
function pruneLayout(scene,positions){
    const {shot,characters}=scene;
    if(!shot.layout||weighting.test(shot.layout))return;
    const solo=characters.length===1;
    const role=characters[0];
    const hit=solo&&positions.get(role.id);
    if((!hit?.side&&!hit?.band)||(hit.side==='center'&&!hit.band))return;
    const parts=cleanParts(shot.layout).filter(t=>{
        if(centered.test(t))return false;
        const side=normalize(t).match(/^(?:subject |figure )?(?:on (?:the )?|at |screen )?(left|right|center)(?: side)?(?: of the frame)?$/)?.[1];
        return !side||!hit.side||hit.side===side;
    });
    shot.layout=parts.join(', ');
}
export function composeFrame(scene,input,protocol,positions){
    const {shot,characters}=scene;
    const tags=protocol==='nai'||protocol==='comfy'&&input.promptFormat!=='prose';
    const frame=canvas(input);
    const layout=normalText(shot.layout);
    const framing=normalText(shot.framing);
    const narrow=frame==='portrait',wide=frame==='landscape';
    const context=normalText([scene.base,scene.sceneStructure?.environment,shot.layout].filter(Boolean).join(', '));
    const clearance=normalText([shot.framing,shot.layout,scene.sceneStructure?.clearance].filter(Boolean).join(', '));
    const tight=confined.test(context);
    const full=capture.test(framing)&&!cut.test(framing)&&!/(?:avoid|no|not) full/.test(framing);
    const requests=input.observations??[];
    if(requests.some(r=>['camera','composite'].includes(r.type)))return;
    pruneLayout(scene,positions);
    if(weighting.test(layout))return;
    const place=cue=>{shot.layout=bounded(shot.layout||'',cue);};
    const contact=scene.interactions?.length||scene.sceneStructure?.relations?.some(r=>r.kind==='contact');
    const overlap=/overlap|embrac|hugg|silhouette over|superimpos|behind one another|stacked|crowd|back to back|occlu|遮挡|拥抱|重叠/.test(
        context+' '+characters.map(r=>r.pose).join(' ').toLowerCase())||scene.sceneStructure?.relations?.some(r=>r.kind==='occlusion');
    const locked=normalText(input.lockedArtistPrompt?.positiveTemplate);
    if(cut.test(framing)||/macro|detail shot|extreme close|isolated (?:hands?|feet)/.test(framing)||cut.test(locked))return;
    if(full&&characters.length&&!/margin|room (?:above|below|around)|headroom|breathing room|space (?:above|below)|deliberate(?:ly)? crop|partly out|outside (?:the )?frame|留白|画外/.test(clearance)&&
        (characters.length===1||!layout||positions.size)&&!scene.sceneStructure?.clearance){
        place(tags?'full silhouette inside frame, narrow margins':'Leave a slim margin above and below each full silhouette');
    }
    if(tight&&!/parallel|vanishing|receding|along the|corridor axis|parallel lines|透视|消失点/.test(clearance)){
        const corridor=/corridor|alley|hallway|passage|狭长|走廊/.test(context);
        if(corridor)place(tags?'receding walls, shared vanishing point':'Keep the walls close, with floor and ceiling edges receding to the same vanishing point');
        else place(tags?'near walls, compact interior':'Keep the enclosing walls close and show the actual limits of the space');
    }else if(open.test(context)&&!tight&&!/horizon|scale|receding|layer|vanishing|远近|层次/.test(clearance)){
        place(tags?'layered distance, diminishing scale':'Separate near and distant shapes by overlap and diminishing scale');
    }
    if(characters.length>=2&&!contact&&!overlap&&!scene.sceneStructure?.clearance&&!/spacing|stagger|separate|negative space|clear gap|room between|错开/.test(layout)){
        const fixedDepth=characters.every(r=>r.depth&&r.depth!=='auto');
        const distinctDepth=new Set(characters.map(c=>c.depth)).size>1;
        const canStagger=!fixedDepth&&!/same (?:depth|plane)|side by side|in a row|lineup|并排|同排|同一平面/.test(context+' '+locked);
        if(narrow&&canStagger)place(tags?'staggered silhouettes, faces apart':'Stagger silhouettes in depth within the narrow frame, keeping faces distinct');
        else if(wide)place(tags?'lateral spacing, clear silhouettes':'Use the available width to separate visible silhouettes without moving the assigned sides');
        else if(distinctDepth)place(tags?'clear faces across planes':'Offset the nearer silhouette so the farther face stays readable');
        else place(tags?'separate silhouettes':'Leave a small gap between silhouettes where the action allows');
    }
}
