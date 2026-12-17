import {passageRanges} from '../scene.js';
import {inspectBeats} from '../illustration/beat-ranking.js';
const hardCut=/^(?:与此同时|另一边|场景切换|转场|翌日|第二天|几天后|数日后|次日|镜头切至|画面一转|meanwhile\b|next day\b)/i;
const types=[
 ['结果',/碎裂|掉落|熄灭|裂开|倒下|露出|掉在|冲开|崩开|染红|洒出|停在|终于|亮起|合上|弹开|破碎|shatter|breaks? apart|lights? up/i,7],
 ['接触',/接过|推开|撞上|握住|塞进|抓住|接住|攥|按住|扣住|抵住|拍在|触到|碰到|放下|接到|递给|拦住|牵住|catches|touches|grabs|presses/i,7],
 ['反应',/愣|怔|僵|颤|睁大|瞪|回头|回眸|一笑|抿唇|屏息|垂眼|僵住|停住|侧过脸|抬眼|眉|惊讶|笑了|落泪|flinch|gasps?|smiles?/i,5],
 ['起势',/伸出|伸手|递出|举起|抬手|转身|扑向|扑来|飞向|冲向|奔向|扬起|跃起|探身|倾身|抽出|抛出|reaches|rushes|raises|turns/i,4],
 ['环境',/灯|光|影|街|房间|门|窗|桥|庭|雨|雾|风|雪|河流|楼梯|大厅|站台|夜/u,1]
];
const classify=s=>types.find(([,pattern])=>pattern.test(s))??['衔接',null,0];
const pair=(a,b)=>({'起势接触':9,'接触结果':8,'接触反应':8,'结果反应':7,'环境起势':2,'反应起势':3,'对白反应':4})[a+b]||0;
const views={'环境':'远景交代空间','起势':'中景保留运动方向','接触':'靠近动作接触点','结果':'展示动作后果','反应':'表情与视线','对白':'保留对话视线','衔接':'沿用上一格的空间关系'};
export const sequenceGuide=' Map requestedComic.timeline in story order. Its view and label are optional editorial notes. Never invent a consequence or a speaker. On a repeated moment change framing, not posture or ownership. Use a page break after a question or gesture, then show the actual result if present. Leave at least one silent reaction when the text supports it. Keep each sourceQuote verbatim.';
export function selectedSequence(text,count,focus=''){
    if(typeof text!=='string'||!text.trim()||text.length>160000)return [];
    const body=text.replace(/<(wave_options|choices|options|think|thinking|analysis)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/giu,s=>' '.repeat(s.length));
    const rows=inspectBeats(passageRanges(body),body);
    const chunks=[[]];
    for(const r of rows){
        if(r.administrative)continue;
        if(hardCut.test(r.line.text.trim())&&chunks.at(-1).length)chunks.push([]);
        const parts=r.parts.map(p=>p.text);
        if(!parts.length&&/^(?:[^。！？“「]{0,8}(?:说|喊|问|答)道?[：:]?)?[“「][^”」]{1,90}[”」]$/u.test(r.line.text.trim()))parts.push(r.line.text.trim());
        for(const part of parts){
            const visible=part.replace(/“[^”]*”|「[^」]*」/gu,'');
            let [label,pattern,score]=classify(visible);
            if(!score&&/[“「]/u.test(part)){label='对白';score=2;}
            const at=Math.max(0,(pattern?part.search(pattern):0)-24);
            const quote=Array.from(part.slice(at&&/[\uDC00-\uDFFF]/u.test(part[at])?at-1:at)).slice(0,84).join('').trim();
            if(!quote||chunks.at(-1).at(-1)?.quote===quote)continue;
            const chosen=typeof focus==='string'&&focus.trim().length>1&&quote.includes(focus.trim());
            chunks.at(-1).push({label,quote,score:score+(chosen?300:0),view:views[label]});
        }
    }
    const limit=Math.max(1,Math.min(14,(Number(count)||1)+2));
    let best=[],grade=0;
    for(const group of chunks)for(let start=0;start<group.length;start++){
        const seq=group.slice(start,start+limit);
        const total=seq.reduce((sum,v,i)=>sum+v.score+(i?pair(seq[i-1].label,v.label):0),0);
        if(total>grade){grade=total;best=seq;}
    }
    return best.map(({label,quote,view})=>({label,quote,view}));
}
export function beatHint(panel,previous){
    if(!panel?.paced||!panel.scene?.sourceQuote||panel.scene.userDirected)return '';
    const raw=panel.scene.sourceQuote;
    if(raw===previous?.scene?.sourceQuote)return '同一瞬间，改用细节或反应镜头';
    const [label]=classify(raw.replace(/“[^”]*”|「[^」]*」/gu,''));
    return label==='衔接'?'':label+' · '+views[label];
}
