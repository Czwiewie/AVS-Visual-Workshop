import {scoreGuide,alignAction,shotActing,stageMotion,actingBrief,actionWarning} from './performance.js';
import {shotSound,scoreLetters} from './sound.js';
import {sourceSpan} from './quote.js';
import {normalizePages,directedSpec,spanAt,locate} from './geometry.js';
import {continuityIssues} from './continuity.js';
import {pacingWarnings} from './direction.js';

export const directionPrompt=`你是长篇商业日漫的编剧、分镜师。先通读整段 selectedReply、出场人物档案、服装时点和 requestedFocus。只画这段已有的剧情，历史信息只用于连续性。自主决定取舍、页数、每页格数、镜头、气口、翻页位置。输出精简 JSON，禁止额外说明。
{"title":"篇名","adaptation":"改编重点","art":"ink","pages":[{"purpose":"此页读者应该发现什么","turn":"翻页时留给读者的问题","mood":"story","axis":"rows","black":false,"rows":[{"weight":1,"tilt":0,"shots":[{"quote":"直接复制正文中的连续短引文","beat":"这格推进什么","framing":"机位和景别","motion":"current physical action, line of force, support, contact or gaze in English","stage":"setup","weight":1,"tilt":0,"edge":"frame"}]}]}]}
这是字段说明，每页完全自主编排。quote 必须是正文中依出现顺序的原话或原句，宜 6 到 32 字，不写省略符。一个瞬间可以从不同角度复用相同原句。用足够的前后文区分重复出现的台词。不要泄露后续答案。每格一个可画瞬间。涉及跃起、突进、拔刀时，依能力来路给出起势、离地或逼近的距离。禁止冲击前就出现命中裂痕。近景对准目光和目标，出手前留清楚的间隙，命中才改变目标状态。接力动作要看得清由谁发起、另一人怎样接上。禁止重复凑数、拖页、把全部小说变成旁白。
按叙事因果拆戏。对白有听者反应和潜台词，日常允许细节或小比例喜剧插镜。悬疑考虑读者比角色早或晚知道什么，以空镜和物件变化组织停顿。初登场由人物性格和动作引出造型，保留群像关系。动作场面给出远景定轴、蓄力、位移、接触、后果、余势中真正必要的拍子，交代谁从哪里到哪里，能力来源、兵器握法、受力对象与衣发的运动方向。不可从摆姿势直接跳到摆造型。把大面积留给真正的转折或情绪，不要每页同构。重要冲击可用整页单格或相邻两页连续全景，翻页后才揭晓。紧张处可用黑底或斜切，静处留白。能用画面讲清就留静默。少用重复的对称正脸。
axis=rows 是分行，从上到下排列，各行 shots 按请求读向列出。columns 是分列，按读向排列列，列内自上而下。weight 决定行列与画格相对尺寸，通常 0.5 至 3。tilt 控制本行结束分割线和本格结束分割线的倾斜，-1 到 1。edge=frame 常规格，open 无框白场，break 顶部越框，inset 仅双格组第二格可用，必须保留第一格出口侧下角空白。mood 为 story/fight/tension/quiet/comic/reveal。stage 为 setup/drive/contact/release/reaction/pause/reveal。art 依文本选 ink 黑白或 color 彩色。每页 1 至 5 组，每组 1 至 4 格，每页共 1 至 8 格。每卷最多 32 页 128 格。长度依叙事而定，简短场面优先 1 页。`+scoreGuide;

const str=(x,n=100)=>typeof x==='string'?Array.from(x.trim()).slice(0,n).join(''):'';
export function readScore(raw,source,opts,input={}){
    const sheetPlan=normalizePages(raw?.pages);
    const text=source.selectedText??source.visualText??source.text??'';
    const art=opts.artChoice==='color'||opts.artChoice!=='ink'&&raw.art==='color'?'color':'ink';
    const spec=directedSpec(sheetPlan.length,{...opts,sheetPlan,ink:art==='ink'});
    let cursor=0;
    const beats=[];
    for (const [p,page] of raw.pages.entries())for (const row of page.rows)for(const v of row.shots){
        const quote=sourceSpan(text,str(v.quote??v.sourceQuote,180),cursor);
        const offset=quote?text.indexOf(quote,cursor):-1;
        if(offset<0)throw Error('第 '+(p+1)+' 页第 '+(beats.length-spec.offsets[p]+1)+' 格找不到顺序相符的正文依据。请保留原句。');
        cursor=offset;
        const i=beats.length;
        const f=spec.shapes[p][i-spec.offsets[p]];
        const acting=shotActing(v,quote,source,input);
        const sound=/(?:不要|不加|不用|去掉|取消|禁止|关闭)(?:一切|任何|所有|全部|全卷|漫画)?(?:拟声|音效字|环境字)/u.test(source.focus??'')?'rest':shotSound(v,quote);
        beats.push({quote,offset,beat:str(v.beat,72),framing:str(v.framing,90),motion:stageMotion(str(v.motion,200),acting),
            ...(acting?{acting}:{}),...(sound!==undefined?{sound}:{}),
            stage:['setup','drive','contact','release','reaction','pause','reveal'].includes(v.stage)?v.stage:'pause',
            mood:page.mood===sheetPlan[p].mood?page.mood:'story',art,holdCorner:!!f.holdCorner,edge:f.edge});
    }
    // Some services emit an empty array for every optional field. A deliberate
    // rest is always authoritative. If the entire score is blank, use literal cues.
    if(!beats.some(b=>Array.isArray(b.sound)&&b.sound.length))
        for(const beat of beats)if(Array.isArray(beat.sound))delete beat.sound;
    return {title:str(raw.title,54)||'剧情漫画',adaptation:str(raw.adaptation,1600),art,spec,beats};
}
export const detailPrompt=`\nOnly render the current batch of the approved storyboard in requestedComic.director. Use ONE entry for each numbered frame in order. Each supplied quote determines the pictured instant. The source may mention things not yet visible. No future revelations. Retain continuity from previousFrame and previousCast, including costume at this moment, facing, props, spatial axis, background landmarks, action follow-through and lighting. Make stage and camera visible in scene.shot, NOT titles in artwork. Use the upper or lower unoccupied space indicated by the layout for lettering. Leave the specified exit corner free for an inset. For two-person eyeline matches use opposite gazes unless both look at one object. Keep preparation, motion, impact and consequence distinct. Preserve the supplied acting.power, acting.heel and visible result for this instant only. Keep effects and negative space consistent with the planned sound. For "rest" or an empty sound list do not add effects. The host inserts planned sound separately, so omit it from letters when the score supplies it. Preserve exact dialogue. Give silent action and sound full room. Exact Chinese dialogue comes from the supplied text; no invented exposition. Return no text in rendered pixels.`;

// Chunk costly full scene schemas without sacrificing the global page design or the preceding actor state.
export async function directStory(score,source,expand,signal,stage=()=>{}){
    const {spec,beats}=score,panels=[],cast=new Map(),lastActors=new Map();
    let index=0;
    while(index<spec.count){
        signal?.throwIfAborted();
        const start=index,first=locate(spec,index).page;
        const cells=[],cut=[],chunks=[];
        do{
            const {page,slot}=locate(spec,index),span=spanAt(spec,page);
            const len=Math.min(5-cells.length,span.end-index);
            const piece=spec.sheets[page].slice(slot,slot+len);
            chunks.push(piece);
            for(const [j,cell] of piece.entries()){
                const shot=beats[index],layout=spec.sheetPlan[page];
                cut.push({...shot,page:page+1,slot:slot+j+1,purpose:layout.purpose,turn:layout.turn,cell,
                    polygon:spec.shapes[page][slot+j].points});
                cells.push(cell);index++;
            }
            if(index>=spec.count||cells.length>=5||spanAt(spec,page+1).size+cells.length>5)break;
        }while(true);
        stage('编写第 '+(first+1)+' 页起的分镜 · '+(start+1)+'–'+index+' / '+spec.count+' 格',start,spec.count);
        const prev=panels.at(-1);
        const director={frames:cut,totalPages:spec.pages,totalPanels:spec.count,firstPanel:start+1,
            previousFrame:prev&&{beat:prev.beat,blocking:prev.blocking,continuity:prev.continuity,
                framing:prev.scene.shot,stage:prev.direction?.stage,dialogue:prev.letters,priorMotion:prev.direction?.motion,priorActing:prev.direction?.acting},
            previousCast:[...lastActors.values()].slice(-16),castSheet:[...cast.values()].slice(-16).map(({id,label,appearance})=>({id,label,appearance:str(appearance,400)})),nextBeat:beats[index]?.beat};
        const batch=await expand({...spec,count:cells.length,sheets:chunks,cells:chunks[0],pages:chunks.length,offsets:chunks.map((_,i)=>chunks.slice(0,i).flat().length),director},signal);
        signal?.throwIfAborted();
        if(batch?.panels?.length!==cells.length)throw Error('第 '+(first+1)+' 页分镜数量与原计划不符。');
        for(const entry of batch.panels){
            const b=beats[panels.length];
            for(const a of entry.blocking?.actors??[]){lastActors.delete(a.id);lastActors.set(a.id,a);}
            const letters=scoreLetters(entry.letters??[],b,panels.at(-1));
            panels.push({...alignAction(entry,b.acting),letters,id:'panel-'+(panels.length+1),direction:b,beat:b.beat||entry.beat});
        }
        for(const person of batch.cast??[])if(!cast.has(person.id))cast.set(person.id,person);
    }
    return {layout:'director',documentVersion:3,sheetPlan:spec.sheetPlan,artDirection:score.art,ink:spec.ink,pages:spec.pages,
        readingDirection:spec.readingDirection,letteringStyle:spec.letteringStyle,letterFlow:spec.letterFlow,
        title:score.title,adaptation:score.adaptation,panels,cast:[...cast.values()]};
}
const moods={
 story:'expressive sequential art, consistent perspective and landmarks',
 quiet:'restrained facial acting, airy negative space, soft edge lighting',
 comic:'light rhythmic gestures, elastic facial acting, clean silhouettes',
 reveal:'strong focal silhouette, high contrast foreground and deep background',
 tension:'tight framing, isolated rim light, deep masses of ink, restrained gesture',
 fight:'dynamic foreshortening, directional cloth flow, readable action silhouette'
};
export function comicBrief(panel){
    const d=panel.direction;
    if(!d||panel.scene?.userDirected)return '';
    const clauses=[d.art==='color'?'limited color manga palette, crisp cel shading, unified color script':'black and white Japanese manga, tapered pen strokes, spotted blacks, delicate controlled screentone',
        d.mood==='fight'&&['setup','pause','reaction'].includes(d.stage)?
            (d.stage==='reaction'?'restrained reaction, eye line to the event':'poised stillness, crisp contact detail'):moods[d.mood],actingBrief(d.acting),stageMotion(d.motion||'',d.acting),d.holdCorner?'unoccupied lower exit corner for a reaction inset':'',
        d.edge==='break'?'focal silhouette near upper edge, clear of crop':'',
        d.stage==='contact'?'instant of impact, pressure on the receiving surface, controlled radial lines':
        d.stage==='drive'&&!d.acting?.recoil?'clear remaining gap to target, coherent trajectory, speed lines trailing motion, target intact before contact':
        d.stage==='release'?'follow through, secondary motion in hair fabric and debris':
        d.stage==='pause'?'still composition, deliberate negative space':''];
    return clauses.filter(Boolean).join(', ');
}
export function inspectDraft(record,spec){
    const p=record.panels,notes=continuityIssues(p).filter(x=>!x.explained).map(x=>({i:x.to,msg:x.message}));
    const note=(i,msg)=>notes.push({i,msg});
    p.forEach((panel,i)=>{
        const action=actionWarning(panel);if(action)note(i,action);
        const warning=pacingWarnings(p,i);
        if(warning)note(i,warning);
        const {page,slot}=locate(spec,i);
        const shape=spec.shapes?.[page]?.[slot];
        const cell=shape?.cell;
        const len=(panel.letters||[]).reduce((n,l)=>n+Array.from(l.text).length,0);
        if(cell&&len>Math.max(14,Math.floor(cell[2]*cell[3]*180)))note(i,'画格较窄，对白可能需要移到格外');
        if(panel.direction?.stage==='contact'&&!panel.direction.acting?.recoil&&i>0&&p[i-1].direction?.stage==='pause')note(i,'从静止直接切至命中，核对是否缺少位移');
        const actors=panel.blocking?.actors??[];
        const old=p[i-1]?.blocking;
        const face=v=>/^(?:left|右向左|向左|screen left)/i.test(v)?-1:/^(?:right|左向右|向右|screen right)/i.test(v)?1:0;
        const a=actors[0],b=old?.actors?.[0];
        if(actors.length===1&&old?.actors?.length===1&&a.id!==b.id&&old.space&&old.space===panel.blocking.space&&
            !panel.blocking.change&&face(a.gaze)&&face(a.gaze)===face(b.gaze)&&panel.letters?.length&&p[i-1].letters?.length)
            note(i,'正反打视线同向，核对两人是否在看同一目标');
    });
    return notes;
}

