import {locate} from './geometry.js';
// Sheet geometry is authoritative for planning, live generation, queued jobs and export.
// Even on asymmetrical pages, reversing the reading direction keeps each beat's footprint.
const ordered=(cells,rtl)=>cells.map(c=>[...c]).sort((a,b)=>a[1]-b[1]||(rtl?b[0]-a[0]:a[0]-b[0]));
export const singlePage=[[0,0,.61,.38],[.61,0,.39,.38],[0,.38,1,.62]];
function serialPage(page,pages){
    if(page===pages-1)return singlePage;
    if(page===0)return [[0,0,1,.45],[.53,.45,.47,.55],[0,.45,.53,.55]];
    return [[.56,0,.44,.55],[0,0,.56,.55],[0,.55,1,.45]];
}
export function serialSheets(pages,direction){
    const rtl=direction==='rtl';
    return Array.from({length:pages},(_,i)=>{
        const cells=serialPage(i,pages);
        return ordered(rtl?cells:cells.map(([x,y,w,h])=>[+(1-x-w).toFixed(4),y,w,h]),rtl);
    });
}
export const pageCells=(spec,page)=>spec.sheets?.[page]??spec.cells;
export const panelCell=(spec,index)=>{const {page,slot}=locate(spec,index);return pageCells(spec,page)[slot];};
export const MANGA_PACING=`
Use requestedComic.cutList as a composition guide in reading order. It proposes functions, not extra facts. The timeline lists candidate visual evidence from selectedReply. You may choose a stronger connected sequence in the same text. Follow the user's focus first. Give the biggest frame to a real change in action or emotional stakes, not a posed character introduction. For a single quiet instant change the view, not the facts. Match gaze or prop shape across cuts, keep travel direction and screen geography stable, widen only to reset a changed space. A page turn should pay off the preceding action. Avoid repeating distance, gesture and view together. Vary ink weight, lighting contrast and negative space through composition, respecting the selected rendering style.
For narrow frames show a readable expression or single point of contact. Leave an unoccupied corner on the entry side for the first line, not an empty strip. Preserve silence when action already explains the beat. Prefer one short exchange; do not repeat an earlier speaker's line as narration. Dialogue belongs to its source moment. Preserve the original language, choose a short exact sourceQuote even when condensing. Never put voice, motion history, later actions, panel instructions or lettering in drawable fields.
`;
const trim=s=>String(s??'').trim();
const eventKinds=[
 ['转折',/突然|忽然|猛地|却|竟然|顿时|骤然|霎时|刹那|瞬间|终于|猝然|随即|\bsuddenly\b/iu,6],
 ['动作',/递|接过|握|攥|触|拍|推|拉|伸|扶|抛|掷|摔|碎|裂|跌|落|扑|冲|奔|跃|击|抱|抓|按|甩|挡|躲|闪|退|转身|松开|\b(?:grabs?|hands?|drops?|leaps?|turns?)\b/iu,5],
 ['反应',/望|瞪|眼|抬头|回头|侧过脸|愣|僵|颤|笑|哭|惊|眨|怔|停住|沉默|屏息|\b(?:gasps?|stares?|flinches?|pauses?)\b/iu,4],
 ['对白',/[“「『"]|说道|低声|喊|喃喃|问道|答道/u,2],
 ['场景',/灯|光|影|街|房间|门|窗|桥|庭|雨|雾|风|雪|河流|楼梯|大厅|站台|夜/u,2]
];
function beats(text){
    const a=[];
    for(const m of text.matchAll(/[^。！？!?\n；;]+[。！？!?；;]*[”」』"]*/gu)){
        const t=m[0].trim();
        if(!t||/^\s*(?:[-*]?\s*(?:选项|可选行动|下一步选择)|[A-DＡ-Ｄ][.．、)）]|<\/?(?:wave_options|choices|options)\b)/iu.test(t))continue;
        const hits=eventKinds.filter(([,p])=>p.test(t));
        const score=hits.reduce((n,v)=>n+v[2],0);
        const label=hits[0]?.[0]??'衔接';
        let start=0;
        if(t.length>90&&hits.length)start=Math.max(0,t.search(hits[0][1])-24);
        // Exact UTF-16 slices with whole code points for non-BMP names.
        if(start&&/[\uDC00-\uDFFF]/u.test(t[start]))start--;
        const quote=Array.from(t.slice(start,start+150)).slice(0,72).join('');
        a.push({quote,label,score});
    }
    return a;
}
export function sequenceCandidates(text,count){
    const src=String(text??'').replace(/<(wave_options|choices|options|think|thinking|analysis)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/giu,'\n');
    const rows=beats(src);
    if(!rows.some(r=>r.score))return [];
    // Score contiguous windows so a cause and its reaction stay together. Spread across
    // longer replies by making the window up to 2 frames wider than the panel budget.
    const length=Math.min(count+2,rows.length);
    let best=0,bestScore=-1,sum=0;
    for(const [i,row] of rows.entries()){
        sum+=row.score;
        if(i>0&&rows[i-1].label==='动作'&&row.label==='反应')sum+=3;
        if(i>=length){
            sum-=rows[i-length].score;
            if(i-length+1>0&&rows[i-length].label==='动作'&&rows[i-length+1].label==='反应')sum-=3;
        }
        if(i>=length-1&&sum>bestScore){best=i-length+1;bestScore=sum;}
    }
    return rows.slice(best,best+length).map(({label,quote})=>({label,quote}));
}
export function cutList(spec){
    
    return Array.from({length:spec.count},(_,i)=>{
        const {page,slot:at}=locate(spec,i),cell=panelCell(spec,i),cells=pageCells(spec,page),n=cells.length;
        const areas=cells.map(([, ,w,h])=>w*h);
        const major=Math.max(...areas)>1.22*Math.min(...areas)&&areas[at]===Math.max(...areas);
        const role=i===0?'交代人物与空间':i===spec.count-1?'落点或余韵':at===0?'承接前页动作':
            at===n-1?'翻页前的悬点':major?'关键变化':at%2?'动作或接触':'反应与视线';
        const aspect=cell[2]/cell[3]*2/3;
        const framing=aspect>1.25?'横向空间关系':aspect<.58?'表情或手部特写':major?'突出动作或情绪焦点':'中近景与视线';
        return {page:page+1,slot:at+1,role,framing,major,cell};
    });
}
// Keep attachment and render settings independent. Never feed free-form planner notes
// or the source dialogue to the image model.
export function comicDirection(panel,cell){
    if(!panel?.paced||panel.scene?.userDirected)return '';
    const lines=(panel.letters||[]).filter(l=>trim(l.text)&&l.anchor!=='margin'&&l.type!=='sfx');
    const hint=lines.find(l=>['tl','tr','bl','br'].includes(l.anchor))?.anchor;
    const corner={tl:'upper left',tr:'upper right',bl:'lower left',br:'lower right'}[hint];
    const ratio=cell[2]/cell[3]*2/3;
    const flow=ratio>1.22?'wide lateral staging, separated foreground and distance':ratio<.58?
        'strong vertical silhouette, uncluttered contours':'clear focal silhouette against simplified secondary shapes';
    const sound=(panel.letters||[]).find(e=>e.type==='sfx'&&e.soundKind&&e.text?.trim()&&e.anchor!=='margin');
    const side={tl:'upper left',tr:'upper right',bl:'lower left',br:'lower right'}[sound?.anchor];
    const air=sound?', clear breathing room '+(side?'towards the '+side:'beside the origin of movement')+', away from faces and key props':'';
    return ', '+flow+air+(lines.length?', quiet negative space '+(corner?'at '+corner:'beside the focal silhouette')+', faces and hand contact unobstructed':'');
}
export function pacingWarnings(panels,i){
    const p=panels[i],before=panels[i-1];
    if(!p?.paced)return '';
    const words=(p.letters??[]).filter(l=>l.type!=='sfx'&&trim(l.text));
    const prev=before?.scene;
    if(words.some(l=>l.speaker&&/^p\d+$/.test(l.speaker)&&!p.scene.characters.some(a=>a.id===l.speaker)))return '说话者未出镜，请核对画外音';
    if(words.some(l=>l.type==='dialogue'&&(before?.letters??[]).some(b=>b.type===l.type&&trim(b.text)===trim(l.text))))return '相邻格重复同一句对白';
    if(words.reduce((n,l)=>n+Array.from(l.text).length,0)>60)return '对白较密，检查是否需要分到邻格';
    if(prev&&trim(p.scene.sourceQuote)&&p.scene.sourceQuote===prev.sourceQuote&&['framing','camera','focus'].every(k=>trim(prev.shot?.[k])===trim(p.scene.shot?.[k])))return '取材与镜头重复，可把一格改为反应或细节';
    return '';
}

// Cells are indexed in reading order, including when the page is mirrored.
export function pulseSheets(pages,direction){
    const first=[[0,0,1,.34],[0,.34,.38,.26],[.38,.34,.62,.26],[0,.6,1,.4]];
    const middle=[[0,0,.63,.46],[.63,0,.37,.46],[0,.46,.38,.54],[.38,.46,.62,.54]];
    const last=[[0,0,.47,.25],[.47,0,.53,.25],[0,.25,1,.49],[0,.74,1,.26]];
    return Array.from({length:pages},(_,i)=>{
        const cells=i===0?first:i===pages-1?last:middle;
        return cells.map(([x,y,w,h])=>[direction==='rtl'?+(1-x-w).toFixed(4):x,y,w,h]);
    });
}
