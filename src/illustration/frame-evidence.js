import {matchingCharacters,witnessIds} from '../identity.js';

// Only the current beat and the current request can establish a camera position.
// A name in an earlier panel, a character's left hand or a gaze is not a side.
const uncertain=/曾经|然后|随后|回忆|原先|原本|想象|切到|转场|不要|禁止|别让|并非|没有|不在|而非|之前|之后|将要|准备|如果|或者|接着|后来|先前|下一(?:秒|刻|格)|[“”「」『』"？?]|\b(?:formerly|later|then|instead|before|after|unless|not|avoid|without|never|maybe|imagine)\b/iu;
const sentences=s=>typeof s==='string'&&s.length<=2400?s.split(/[。！？;；\n]/u)
    .filter(part=>part.length<=480&&!/[“”「」『』"？?]|然后|随后|下一格|转场/.test(part)).flatMap(part=>part.split(/[，,]/u))
    .map(v=>v.trim()).filter(part=>part&&!uncertain.test(part)):[];
export function frameTexts(scene,input={},portrait=false){
    const brief=input.drawingBrief,design=input.design;
    const directs=portrait?[design?.fields?.camera,design?.fields?.environment,design?.brief,input.posterDirections]:
        [brief?.scene,brief?.focus];
    const quote=scene.sourceQuote;
    const valid=!portrait&&!input.cardCanon&&!brief?.omit&&quote&&input.selectedReply?.includes(quote)&&
        (!input.selectedPassages?.length||input.selectedPassages.some(r=>r.text?.includes(quote)));
    const beat=valid&&!uncertain.test(quote)?sentences(quote):[];
    return {direct:directs.flatMap(sentences),focus:portrait?[]:sentences(input.requestedFocus),beat};
}

const namesOf=p=>[p.name,...(p.aliases??[]),p.identity?.name,p.identity?.romanName,...(p.identity?.aliases??[])].filter(n=>typeof n==='string'&&n.trim());
const depthNames={前景:'foreground',近景层:'foreground',中景:'midground',中景层:'midground',背景:'background',远景:'background',后景:'background',远处:'background'};
const directionNames={'左':'left','右':'right','中':'center','正中':'center','中央':'center','中间':'center','居中':'center'};
const sideOf=s=>s.includes('左')?'left':s.includes('右')?'right':directionNames[s];
const bandOf=s=>s.includes('上')?'upper':s.includes('下')?'lower':undefined;
const position=/^(?:正|仍|则)?(?:位于|站在|站到|坐在|悬浮在|停在|置于|处于|落在|安排在|放在|在|居)?(画面|画幅|镜头|构图|屏幕|画框)?的?(前景|近景层|中景层?|背景|远景|后景|远处)?(?:的)?(左上|左下|右上|右下|正中|中央|中间|居中|左|右|上|下|中)?(角|方|部|侧|边|偏中)?(?:的)?(前景|中景层?|背景|远景|后景|远处)?(?:$|\s|[。；，、,]|(?=站立|站着|坐着|端坐|面向|朝向|看向|手持|抬手|背对))/u;
const english=/^(?:(?:stands?|sits?|is|place[ds]?) )?(?:(?:on|at|in) (?:the )?)?(?:(screen|frame)[ -])?(?:(upper|lower|top|bottom)[ -])?(left|right|cent(?:er|re))?(?: (?:side|corner))?( of the (?:frame|screen))?(?: (?:in the )?)?(foreground|midground|background)?$/i;
function parsePlace(clause,direct){
    if(direct&&/^(?:居中|位于正中|位于中央|在中间|正中)$/.test(clause))return {side:'center'};
    const m=clause.match(position);
    if(m){
        const [,screen,first,dir='',suffix,last]=m;
        if(first&&last&&depthNames[first]!==depthNames[last])return;
        if(!screen&&!first&&!last&&!direct)return;
        if(!first&&!last&&!suffix&&!(screen&&/左|右/.test(dir))&&!['正中','中央','中间','居中'].includes(dir))return;
        if(/^(上|下|中)$/.test(dir)&&!suffix)return;
        return {side:sideOf(dir),band:bandOf(dir),depth:depthNames[first||last]};
    }
    const en=clause.toLowerCase().trim().match(english);
    if(!en||!direct&&!en[1]&&!en[4]&&!en[5])return;
    return {side:en[3]==='centre'?'center':en[3],band:en[2]&&(/upper|top/.test(en[2])?'upper':'lower'),depth:en[5]};
}

export const frameKey=(scene,r)=>JSON.stringify([scene.shot?.framing,scene.shot?.camera,scene.shot?.layout,r.side,r.depth,r.id,r.archiveId]);
export function bindBand(scene,role,hit){
    if(hit?.band)role.screenBand={value:hit.band,key:frameKey(scene,role)};
}
export function visibleSide(scene,role){
    const b=role.screenBand;
    if(!b||!['upper','lower'].includes(b.value)||b.key!==frameKey(scene,role))return '';
    return b.value+(['left','center','right'].includes(role.side)?' '+role.side:'');
}

// Conflicts on one axis do not invalidate a separately proven depth. An
// explicit request wins for that axis and uncertain ties stay with the planner.
export function frameEvidence(scene,input={},people=[],portrait=false){
    const {beat,focus,direct}=frameTexts(scene,input,portrait);
    const result=new Map();
    if(input.observations?.some(o=>['camera','composite'].includes(o.type)))return result;
    const actors=portrait&&input.character?[input.character]:people;
    const names=[...new Set(actors.flatMap(namesOf))].sort((a,b)=>b.length-a.length);
    const seen=new Map();
    for(const [lines,user] of [[beat,false],[focus,true],[direct,true]]){
        const set=new Map();
        for(let s of lines){
            const reversed=s.match(/^((?:画面|画幅|镜头|构图|屏幕|画框)(?:的)?(?:左上|右上|左下|右下|左|右|正中|中央|中间|前景|后景|背景)(?:角|方|边|侧|部)?(?:前景|后景|背景)?)(?:是|为|站着|坐着|有|安排)(.+)$/);
            if(reversed&&names.includes(reversed[2]))s=reversed[2]+'在'+reversed[1];
            const prefix=names.find(n=>s.startsWith(n)&&!(/^[A-Za-z]/.test(n)&&/[a-z0-9_]/i.test(s[n.length]||'')));
            let role;
            if(prefix){
                const ids=matchingCharacters(actors,prefix);
                if(ids.length!==1)continue;
                const candidates=portrait?scene.characters:scene.characters.filter(r=>r.archiveId===ids[0]);
                if(candidates.length!==1)continue;
                role=candidates[0];
                if(!user&&witnessIds(actors,role.evidence,[scene.sourceQuote])[0]!==ids[0])continue;
                if(actors.some(p=>p.id===ids[0]&&p.castExcluded?.includes(prefix)))continue;
                s=s.slice(prefix.length).trim();
            }else if(user&&scene.characters.length===1){
                if(s==='远景')continue; // Bare shot size is not a character depth.
                role=scene.characters[0];
                s=s.replace(/^(?:角色|人物|主体|主角|她|他)(?=在|位于|放在|居|站在|坐在)/,'');
            }
            if(!role||role.identityOverride==='replace')continue;
            const place=parsePlace(s,user);
            if(!place)continue;
            const row=set.get(role.id)??{};
            for(const field of ['side','band','depth']){
                const v=place[field];
                if(!v)continue;
                row[field]=row[field]===undefined||row[field]===v?v:null;
            }
            set.set(role.id,row);
        }
        for(const [id,row] of set){
            if(!Object.keys(row).length)continue;
            const prior=seen.get(id)??{};
            if(user&&Object.hasOwn(row,'side')&&!row.band)delete prior.band;
            const hit={...prior,...row,source:user?'本次指定':'当前片段'};
            seen.set(id,hit);
        }
    }
    for(const [id,hit] of seen)if(hit.side||hit.band||hit.depth)result.set(id,hit);
    return result;
}
