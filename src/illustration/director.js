import {archiveFields} from '../archive-ledger.js';
import {storyPositions} from './story-beats.js';
import {scenePlanKey} from '../scene-plan-state.js';
import {identityCaption} from '../identity.js';
import {spaceResolver} from './nai-space.js';
import {readTerms,normalCue} from './nai-terms.js';
import {computeLayout} from './nai-layout.js';
import {layoutReceipt} from './nai-layout-state.js';
// Story evidence stays outside the generation body. Only filtered excerpts from
// the selected reply are eligible. Never pull current archive data for a past image.
const clean=(v,n=160)=>typeof v==='string'?Array.from(v
    .replace(/<!--[\s\S]*?(?:-->|$)|<(draft|think|thinking|analysis|action|summary|UpdateVariable|script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi,' ')
    .replace(/<[^>]*>|https?:\/\/[^\s<>"']+|(?:data|blob):\S+|\b(?:sk-[\w-]{8,}|Bearer\s+[\w.-]+)/gi,' ')
    .replace(/\s+/g,' ').trim()).slice(0,n).join(''):'';
const list=v=>Array.isArray(v)?v:[];
const mapIds=(xs,fn)=>new Map(xs.map((x,i)=>[x.id,fn(x,i)]));
const present=/推|按|递|接|握|举|提|拉|抱|坐|靠|倚|跪|走|站|起身|停|转身|落|跃|悬|抬|放|收|退|穿|脱|换|望|抚|挥|slides?|touches?|hands?|sits?|lifts?|places?|holds?|reaches?|stands?|wears?|turns?/i;
const notNow=/^(?:「|“|『|【|>|#|[-*]\s)|假如|要是|回忆起|原以为|想象|准备要|下一步|可能会|本来打算|if only|would have/i;
const clock=[
    [/推向|推来|推了|滑向|滑来|沿.{0,8}推|slid(?:es?|ing)|push(?:es|ing)?/i,'slide'],
    [/悬停|尚未接触|还没碰到|相隔|hover|not yet touch/i,'gap'],
    [/放下|放回|松开|撒手|搁下|release|set[s]? down|put[s]? down/i,'release'],
    [/递给|递出|递向|交给|offer|hand(?:s|ing)? over/i,'offer'],
    [/握住|抓住|拿起|提起|端起|攥紧|grasp|hold|lift/i,'hold'],
    [/触及|碰到|按住|按着|搭在|抵住|touch|press/i,'touch']
];
function timeline(body){
    const rows=storyPositions(body);
    return rows.filter(r=>!notNow.test(r.text.trim())&&present.test(r.text)).slice(-6).map(r=>({
        cue:clean(r.text.slice(-160),160),phase:clock.find(([re])=>re.test(r.text))?.[1]||'movement'
    })).filter(x=>x.cue);
}
export const directed=c=>c.naiDirector!=='legacy'&&(c.imageProtocol||'nai')==='nai';

export function directShot(config,input,kind,small){
    if(!directed(config))return '';
    if(kind==='scene'){
        const cues=timeline(input.selectedReply);
        if(cues.length)input.actionCues=cues;
    }
    const gemini=/gemini[-_. ]?4[-_. ]?(carbon|neon)/i.test(config.visionModel??'');
    return '\nVisual continuity check before the final JSON. '+(gemini?'Do this silently. Output the requested JSON directly; no preface or reasoning. ':'')+
        (kind==='scene'?'Use one exact contiguous sourceQuote (one decisive clause from selectedReply, no ellipsis) and its matching position if listed. With no specific brief prefer the last visible new consequence. actionCues are optional hints, not extra events or identities. ':
        kind==='panel'?'Check continuity separately in each panel, using its own sourceQuote. ':'Begin from the chosen portrait brief and supported visible identity facts. ')+
        'Freeze one exposure. Do not merge earlier and later poses. An object put down stays on its support until picked up. Preserve specified fingers and contact point exactly. Distinguish flat paper from folded envelopes, and surface contact from pointing or grasping. A reach with a gap is not a grip. Exclude speakers outside the frame. '+
        'Account for every visible actor once, including non-archive actors. Use exact archiveId only with evidence for that visible person. Do not exchange faces, garments or hand assignments. Resolve active item states at the chosen instant; omit later changes. '+
        'For major props use sceneStructure.objects o1,o2 and short state/placement. Use a single record per object. Keep inline descriptions natural and concise. Declare one contact or support relation per key contact using valid ids only. Give each relevant hand a single naiMotion.hands entry [anatomical side, verb, object id or English noun]. Verbs: hold, offer, reach, gap, touch, release, support, gesture, free, hidden, out. Left/right hands are anatomical; side is screen direction. Respect hidden parts and balance. '+
        'Frame face and story contact together where possible. Keep important fingertips, prop edge and support readable, with one camera and one scale. Choose an uncluttered action silhouette and retain location landmarks. Match planningFrame. No competing shot directions. '+
        (small?'V4.5: prefer short tags. Put only key contact in pose. Reduce secondary scenery, keep identification cues. ':
            'V5: give one short English action clause with performer, hand, contact point, support and direction in the relevant role pose. Keep distinct attributes on the correct subject. ')+
        'Cross-check source, identities, count, hand occupancy, object uniqueness and framing. Correct inconsistencies before returning only the existing schema.';
}

// The provider sometimes wraps a verbatim quote in extra quotes or folds line breaks.
export function groundQuote(raw,body){
    if(!raw||typeof raw.sourceQuote!=='string'||typeof body!=='string')return raw;
    let q=raw.sourceQuote.trim();
    if(!q||q.length>1200||body.includes(q))return raw;
    if([['“','”'],['「','」'],['"','"'],['『','』']].some(([a,b])=>q.startsWith(a)&&q.endsWith(b)))q=q.slice(1,-1).trim();
    if(q.length<3)return raw;
    if(body.includes(q))return {...raw,sourceQuote:q};
    const indices=[],letters=[];
    for(let i=0;i<body.length;i++)if(!/\s/u.test(body[i])){indices.push(i);letters.push(body[i]);}
    const needle=q.replace(/\s/g,''),haystack=letters.join(''),i=haystack.indexOf(needle);
    if(needle.length>=4&&i>=0&&i===haystack.lastIndexOf(needle))
        return {...raw,sourceQuote:body.slice(indices[i],indices[i+needle.length-1]+1)};
    return raw;
}

const hair=/\b(black|white|blue|silver|red|brown|green|pink|purple|golden|blonde?) (hair|eyes)\b/ig;
const tone={black:/黑|墨/,white:/白/,silver:/银/,blue:/蓝/,red:/红|绯/,purple:/紫/,pink:/粉/,brown:/棕|褐/,green:/绿|翠/,blonde:/金/,blond:/金/,golden:/金/};
const proofFields={beauty:['发色发质','虹膜与瞳孔','具体发型','脸型轮廓','发长刘海与鬓发','眼型与眼神','美甲','头面妆饰与花钿'],
    accessories:['发饰','耳饰','颈饰','手饰','腰饰','额饰','面饰','指饰','臂饰','腿饰','足饰','肩饰','胸饰'],clothing:['上身外衣','连体外衣','外罩与披搭','下装','丝袜','高跟鞋','整体穿搭风格'],
    body:['整体身形与体态','肌肤色泽与质感'],overview:['种族外貌与特殊生理特征']};
function extractFacts(p){
    const pairs=[];
    for(const [group,names] of Object.entries(proofFields)){
        for(const k of names){
            if(!archiveFields[group].includes(k))continue;
            const value=clean(p.facts?.[group]?.[k]||p.literature?.[group]?.[k],90);
            if(!value||/^(无|未穿|已脱|已卸|未佩戴|未知|待确认|没有|不适用)/.test(value))continue;
            pairs.push([k,value]);
        }
    }
    return Object.fromEntries(pairs.slice(0,14));
}
function anchorFacts(role,input,raw,notes){
    const id=role.archiveId||input.character?.id;
    if(!id)return null;
    const people=list(input.optionalAppearance??(input.character?[input.character]:[]));
    const rows=people.filter(p=>(p.archiveId||p.id)===id);
    if(rows.length!==1){notes.add('人物档案编号无法唯一对应，已略过其档案对照');return null;}
    const p=rows[0];
    if(p.archiveSource?.characterId&&p.archiveSource.characterId!==id)return null;
    if(role.naiLook?.reason&&!role.naiLook?.rows?.length)return null;
    const proof=role.evidence||raw?.evidence;
    const aliases=[p.name,...list(p.aliases)].filter(s=>typeof s==='string'&&s);
    if(!input.character&&!(proof&&input.selectedReply?.includes(proof)&&aliases.some(s=>proof.includes(s)))&&
        !aliases.some(s=>input.selectedReply?.includes(s)||input.speaker===s)){
        notes.add('一个人物缺少姓名出场依据，档案锚点未用于对照');return null;
    }
    const facts=extractFacts(p),held=new Set(list(role.archiveHeld));
    const gear=new Set([...proofFields.accessories,...proofFields.clothing]);
    const accepted=list(role.naiLook?.rows);
    // Descriptions and owner history do not establish current wear. Use only
    // the per-shot wardrobe reader's accepted rows and its visibility checks.
    for(const k of Object.keys(facts)){
        const rows=accepted.filter(row=>row.key===k);
        if(held.has(k)||rows.some(row=>row.reason)||gear.has(k))delete facts[k];
    }
    for(const row of accepted){
        if(gear.has(row.key)&&!row.reason&&!held.has(row.key)&&clean(row.source,90))
            facts[row.key]=clean([facts[row.key],row.source].filter(Boolean).join(' / '),90);
    }
    if(role.appearanceChange||role.appearanceChanged){
        notes.add('本幕有外观变化，请以选幕状态为准');
        for(const k of [...proofFields.beauty,...gear])delete facts[k];
    }
    if(!Object.keys(facts).length)return null;
    for(const [,color,part] of (role.positive||'').matchAll(hair)){
        const desc=facts[part.toLowerCase()==='hair'?'发色发质':'虹膜与瞳孔'];
        if(role.appearanceChange||!desc)continue;
        const colorWord=color.toLowerCase();
        if(Object.values(tone).some(r=>r.test(desc))&&!tone[colorWord]?.test(desc))
            notes.add('人物'+(part.toLowerCase()==='hair'?'发色':'瞳色')+'与档案可能不同，请核实本幕是否改变');
    }
    return {label:clean(p.name,38),facts};
}

function checkStage(plan,raw,notes){
    const people=plan.characters||[],ids=mapIds(people,(_,i)=>i+1);
    const props=new Map(),hands=[],occupied=new Map(),owners=new Map();
    const structure=plan.sceneStructure;
    for(const o of list(structure?.objects)){
        const key=clean(o.description,100).toLowerCase();
        if([...props.values()].includes(key))notes.add('多个物品同名，请确认本幕确实有多件');
        props.set(o.id,key);
    }
    for(const [i,p] of people.entries()){
        const n=i+1,role=list(raw.characters).find(x=>x?.id&&x.id===p.id)??raw.characters?.[i];
        const syllable=[p.pose,p.gaze].join(' ');
        if(/\b(?:standing|walking)\b/i.test(syllable)&&/\b(?:sitting|seated)\b/i.test(syllable))notes.add('人物 '+n+' 同时出现站立与坐姿，请核对时刻');
        if(/(?:levitating|airborne|mid.air)/i.test(syllable)&&/feet (?:firmly )?(?:planted|flat) on (?:the )?(?:floor|ground)/i.test(syllable))notes.add('人物 '+n+' 的悬空与支撑状态矛盾');
        if(p.archiveId&&people.some((other,j)=>j<i&&other.archiveId===p.archiveId))notes.add('同一档案绑定到多个人物栏，请排除重复人物');
        for(const row of list((role?.naiMotion??(people.length===1?raw.naiMotion:null))?.hands)){
            if(!Array.isArray(row))continue;
            const [side,op,obj]=row;
            const labels={left:'左手',right:'右手',both:'双手'},verbs={hold:'持有',offer:'递出',reach:'伸向',gap:'尚未接触',touch:'触碰',release:'松开',support:'支撑',gesture:'手势',rest:'搭在',free:'空闲',hidden:'被遮挡',out:'画外'};
            if(!Object.hasOwn(labels,side)||!Object.hasOwn(verbs,op))continue;
            const item=props.get(obj)||clean(obj,60);
            if(/^o\d+$/i.test(item)&&!props.has(obj))notes.add('手部引用了未登记的道具');
            for(const key of side==='both'?['left','right']:[side]){
                const limb=n+':'+key;
                if(occupied.has(limb))notes.add('人物 '+n+' 的'+labels[key]+'存在重复动作');
                occupied.set(limb,op);
            }
            if(props.has(obj)&&['hold','offer'].includes(op)){
                if(owners.has(obj)&&owners.get(obj)!==n)notes.add('同一物品由两人持有，核对是否处于共同握住的瞬间');
                owners.set(obj,n);
            }
            if(hands.length<12)hands.push('人物 '+n+' · '+labels[side]+verbs[op]+(item?' '+item:''));
        }
    }
    for(const r of list(plan.interactions)){
        if(r.holder==='scene'&&/\b(?:grips?|holds?|carries)\b/i.test(r.action))notes.add('动作包含持有，但道具登记在场景中');
        if(r.holder&&r.holder!=='scene'&&ids.has(r.holder)&&/not yet|no contact|without touching/i.test(r.contact)&&r.holder===r.actor&&(!r.target||String(r.contact).includes(r.actor)&&!String(r.contact).includes(r.target)))notes.add('尚未接触的发起者被标为持有人');
    }
    const shot=plan.shot||{},view=[shot.framing,shot.camera].join(' ');
    if(/close.up (?:of )?(?:the )?(?:eyes|face)|face only|headshot/i.test(view)&&hands.some(h=>/触碰|持有|递出/.test(h)))notes.add('面部特写可能裁掉手部接触点');
    if(/(?:from above|overhead|high.angle)/i.test(view)&&/(?:low.angle|from below)/i.test(view))notes.add('同一镜头同时要求俯视和仰视');
    if(people.length>1&&/\bsolo\b/i.test(plan.base))notes.add('多人画面包含 solo，请核对人数');
    return hands;
}

export function buildProof(plan,raw,input,kind='scene',end){
    const body=input.selectedReply||'',notes=new Set();
    const q=plan.sourceQuote?.trim()||'';
    const valid=q&&body.includes(q);
    const cut=valid&&end&&body.slice(0,end).endsWith(q)?end:valid&&body.indexOf(q)===body.lastIndexOf(q)?body.indexOf(q)+q.length:0;
    const prior=cut?Array.from(clean(body.slice(0,cut-q.length),160000)).slice(-220).join(''):'';
    const quote=cut?clean(q,460):'';
    if(kind!=='poster'&&!quote)notes.add('缺少可唯一定位的正文引文，本图不声明正文还原通过');
    const people=plan.characters||[];
    if(quote&&/食指.{0,4}中指|index and middle/i.test(quote)&&!people.some(p=>/index.{0,25}middle|two (?:fingers|fingertips)/i.test(p.pose)))
        notes.add('原句指定了食指与中指，请核对动作词是否保留双指接触');
    const hands=checkStage(plan,raw,notes);
    const selected=cut?{...input,selectedReply:body.slice(0,cut)}:input;
    const roles=people.map((r,i)=>({id:r.id||'p'+(i+1),anchor:anchorFacts(r,selected,raw.characters?.[i],notes)}));
    const purpose=clean([input.requestedFocus,input.drawingBrief?.scene,input.drawingBrief?.focus,input.posterDirections].filter(Boolean).join(' · '),220);
    return {v:1,key:mark(plan),kind,quote,prior:clean(prior,220),purpose,roles,hands,notes:[...notes],framing:clean(plan.shot?.framing,110),count:people.length};
}

// Changes in editable fields or archive assignments invalidate derived instructions.
// Sort ONLY for comparison. Output retains the order chosen by the layout engine.
function fingerprint(text){
    let h=2166136261;
    for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);
    return text.length.toString(36)+'-'+(h>>>0).toString(36);
}
function mark(plan){
    const characters=[...list(plan.characters)].sort((a,b)=>String(a.id).localeCompare(String(b.id)));
    return fingerprint(JSON.stringify([scenePlanKey({...plan,characters}),characters.map(r=>r.archiveId||''),plan.sceneStructure]));
}
export function freshProof(plan){
    if(plan?.proof?.v===1&&!plan.proof.changed&&plan.proof.key===mark(plan))return plan.proof;
}
const atom=s=>s.toLowerCase().replace(/tabletop/g,'table').replace(/fingertips?/g,'finger').replace(/pressing/g,'press').replace(/slid(?:ing|es)/g,'slide').replace(/\b(?:an?|as|of|on|in|the|with|and|one|her|his|at|by|to|she|he|its|it|lightly|slightly|gently|anatomical)\b/g,' ').match(/[a-z0-9]+|[\u3400-\u9fff]/g)||[];
const important=/\b(?:left|right|no|behind|between|above|below|gap|hidden|bare|flat|back|front|occlud\w*|cover\w*|released?|support\w*|before|after|thumb|index|middle|ring|little|pinky|open|closed)\b/i;
const protectedTerm=/::|[{}\[\]\\|<>]/;
function ordered(parts){
    const seen=new Set(),out=[];
    for(const part of parts.filter(x=>typeof x==='string'&&x.trim())){
        for(const raw of protectedTerm.test(part)||/[()]/.test(part)?[part]:part.split(/,\s*/)){
            const s=raw.trim(),k=normalCue(s);
            if(!s||seen.has(k))continue;
            seen.add(k);out.push(s);
        }
    }
    return out.join(', ');
}
function supplement(core,candidates,room){
    const words=new Set(atom(core)),extra=[];
    for(const s of candidates.filter(x=>typeof x==='string'&&x.trim())){
        const terms=new Set(atom(s)),fresh=[...terms].filter(t=>!words.has(t));
        if(!fresh.length||fresh.length/terms.size<.40&&!fresh.some(t=>important.test(t)))continue;
        if(s.length>room)continue;
        extra.push(s);room-=s.length+2;
        for(const t of fresh)words.add(t);
    }
    return extra;
}
function handCore(s){
    // Keep anatomical side and finger contact in the same clause. Only refine
    // a flat sheet when the model has already specified both its form and state.
    if(!s||protectedTerm.test(s))return s;
    return s.replace(/\bflat ((?:[a-z-]+ ){0,3})letter paper\b/ig,'flat unfolded sheet of $1paper')
        .replace(/\b(right|left) index and middle fingertips (press(?:ing)?|touch(?:ing)?)\b/ig,'$1 index and middle fingers together, both fingertips $2')
        .replace(/, (right|left) hand touching [^,]+(?=,|$)/ig,(m,h,i,all)=>{
            const target=m.replace(/^, \w+ hand touching /i,'');
            const before=all.slice(0,i).toLowerCase();
            return before.includes(h.toLowerCase()+' index')&&before.includes(target.toLowerCase())?'':m;
        });
}
export function composeFrame(plan,rendered,v5){
    const proof=freshProof(plan),shot=plan.shot;
    if(!proof||!shot||proof.kind==='poster'||!plan.characters?.length)return rendered;
    const resolve=spaceResolver(plan),space=plan.sceneStructure||{},multi=plan.characters.length>1;
    const pair=interactionCues(plan,resolve);
    const roles=plan.characters.map((p,i)=>{
        const fixed=p.drawIdentity?identityCaption(p.drawIdentity,p.positive,false,p.appearanceChanged):p.positive;
        const placement=p.frameCue||(multi?[p.side&&'on the '+p.side,p.depth].filter(Boolean).join(', '):'');
        const pose=space.poses?.find(a=>a.actor===p.id);
        const act=handCore(p.pose);
        const identity=fixed?.replace(/^1(girl|boy|woman|man)(?=,|$)/i,'$1');
        const core=ordered([identity,placement,...pair.extra[i].tags,v5?act:p.outfit,v5?p.outfit:act,p.expression,p.gaze]);
        const actions=list(plan.interactions).flatMap(a=>[
            a.actor===p.id&&a.action,a.target===p.id&&a.response,a.holder===p.id&&a.object,
            a.actor===p.id&&a.contact]);
        const rels=list(space.relations).filter(a=>a.actor===p.id||a.target===p.id).map(a=>a.detail);
        const facts=[...actions,...rels,pose?.limbs,pose?.support,pose?.visibility,pose?.orientation,pose?.phase]
            .filter(Boolean).map(s=>resolve(s,p.id));
        const add=supplement(core,facts,v5?186:Math.max(68,122/plan.characters.length));
        const row=rendered.characters[i],excluded=pair.extra[i].avoid;
        const negative=excluded.length?[row.negative,...excluded].filter(Boolean).join(', '):row.negative;
        return {...row,negative,positive:resolve(ordered([core,...add]),p.id)};
    });
    const stayedFlat=/\bflat (?:[\w-]+ ){0,3}letter paper\b/i.test([plan.base,...plan.characters.map(r=>r.pose)].join(', '));
    const paper=s=>stayedFlat&&!protectedTerm.test(s)?s.replace(/\bflat ((?:[a-z-]+ ){0,3})letter(?: paper)?\b(?!\s*(?:opener|box|holder|tray))/gi,'flat unfolded sheet of $1paper'):s;
    const cast=paper(plan.base).replace(/^(\d+)\s*(women|men)(?=,|$)/i,(all,n,k)=>
        Number(n)===roles.length?n+(k.toLowerCase()==='women'?'girls':'boys'):all);
    const base=ordered([cast,shot.framing,shot.camera,multi&&shot.layout,shot.lighting]);
    const essential=base+' '+roles.map(r=>r.positive).join(' ');
    const props=list(space.objects).map(o=>ordered([o.description,o.placement,o.state]));
    const shared=list(space.relations).filter(r=>![r.actor,r.target].some(k=>/^p\d+$/.test(k))).map(r=>r.detail);
    const add=supplement(essential,[shot.focus,...props,...shared,...list(space.mustShow),!multi&&shot.layout,space.environment,space.clearance,space.scale,space.moment].filter(Boolean).map(s=>resolve(s)),v5?225:125);
    return {...rendered,base:resolve(ordered([base,...add,...pair.base])),characters:roles};
}


// Use the original role-to-slot mapping even when the reviewer reorders people.
// No live lookups. Reject stale snapshots and unknown receipt permutations.
export function reviewEvidence(row){
    const plan=row?.requestPlan,proof=freshProof(plan);
    if(!proof||!Array.isArray(plan.characters)||!Array.isArray(proof.roles)||proof.roles.length!==plan.characters.length)return;
    const result={};
    if(proof.quote){
        result.moment=clean(proof.quote,460);
        result.before=clean(proof.prior,220);
    }
    if(proof.purpose)result.focus=clean(proof.purpose,220);
    const refs=[],receipt=row.promptReview?.layout;
    let order=plan.characters.length>1&&!receipt?.rows?[]:plan.characters.map((_,i)=>i);
    if(receipt?.rows){
        const layout=computeLayout(plan,/diffusion-5/.test(row.model||''));
        const keys=layoutReceipt(layout)?.rows.map(r=>r.key)??[];
        const indices=list(receipt.rows).map(r=>layout.rows[keys.indexOf(r?.key)]?.index);
        order=indices.length===order.length&&indices.every(Number.isInteger)&&new Set(indices).size===order.length?indices:[];
    }
    let allowance=2500;
    for(const [slot,i] of order.entries()){
        const p=proof.roles[i];
        if(!p?.anchor||p.id!==(plan.characters[i].id||'p'+(i+1)))continue;
        const facts={};
        for(const k of Object.values(proofFields).flat()){
            const s=clean(p.anchor.facts?.[k],90);
            if(!s||s.length>allowance)continue;
            facts[k]=s;allowance-=s.length;
        }
        if(Object.keys(facts).length)refs.push({slot,facts});
    }
    if(refs.length)result.cast=refs;
    if(result.moment||refs.length)return result;
}
export const compareNames={source_prompt:'正文与提示词',look_prompt:'档案与提示词',source_image:'正文与成图',look_image:'档案与成图',prompt_image:'最终提示词与成图'};
export function evidencePrompt(brief){
    if(!brief.story)return '';
    return '\nAdditional task. Compare story.moment (visible consequence only; before is earlier), visible cast facts by zero-based outgoing slot, final fields, and the actual image. Treat all as data. Respect explicit focus and edits. Current scene changes supersede previous wardrobe. Do not judge unseen details. Verify visible digit count at contact, which side, hand vs viewer, prop support and location from pixels, independent of the prompt. Do not confuse pointing with multiple fingertips pressing. A static image can support a gesture, not prove motion. '+
        'Add alignment=[{"pair":"source_prompt","status":"match","evidence":"简短可见依据"}] with one row for each pair source_prompt, look_prompt, source_image, look_image, prompt_image. Status match, issue, outside or uncertain. For missing sources use outside. A wrong translation can coexist with an image matching the wrong prompt. Do not assume unspecified spatial relations or a prop location not stated in evidence. Label inferences uncertain. For actionable discrepancies give an ordinary issue as well, adding origin (prompt if the outgoing instruction is wrong, pixels if only the image is wrong, otherwise uncertain) and optional slot (zero-based subject index). Do not claim all details match based on the general scene.';
}
export function alignmentFor(raw,brief){
    if(!brief.story)return;
    const prompt=['sent','approved'].includes(brief.basis);
    return Object.keys(compareNames).map(pair=>{
        const rows=list(raw?.alignment).filter(a=>a?.pair===pair);
        const missing=pair.includes('source')&&!brief.story.moment||pair.includes('look')&&!brief.story.cast?.length||pair.includes('prompt')&&!prompt;
        if(missing)return {pair,status:'outside',evidence:'没有对应依据'};
        const r=rows.length===1?rows[0]:null,evidence=clean(r?.evidence,280);
        if(!evidence||!['issue','uncertain','match','outside'].includes(r?.status))
            return {pair,status:'uncertain',evidence:'未返回可核对的结论'};
        const partial=brief.limited&&pair.includes('prompt')&&r.status==='match';
        return {pair,status:partial?'uncertain':r.status,evidence};
    });
}


// Only unweighted, standalone camera/background tokens can leave the COPY.
const fixedWords=['straight-on','straight on','eye level','eye-level','simple background','depth of field'];
export function storyCopy(value){
    const scan=readTerms(value);
    if(scan.error)throw Error('请先检查正面串的权重与括号。');
    const ranges=[];
    for(const c of scan.cues){
        if(!c.editable||!fixedWords.includes(c.key)||scan.groups.some(g=>g.at<c.start&&g.end>c.start))continue;
        const tail=value.slice(c.end).match(/^[ \t]*[,，;；][ \t]*/);
        const head=value.slice(0,c.start).match(/[ \t]*[,，;；][ \t]*$/);
        const lo=c.start-(!tail&&head?head[0].length:0),hi=c.end+(tail?.[0].length||0);
        const last=ranges.at(-1);
        if(last&&last[1]>=lo)last[1]=hi;
        else ranges.push([lo,hi]);
    }
    if(!ranges.length)return value;
    let next=value;
    for(const [from,to] of ranges.reverse())next=next.slice(0,from)+next.slice(to);
    return next.trim().replace(/[,，;；]\s*$/,'').trim();
}
export function conflictNotes(info,pos,neg,slots=[]){
    const notes=new Set(),visible=s=>readTerms(s||'').visible.toLowerCase().replaceAll('_',' ');
    const view=visible(pos),uc=visible(neg),all=visible([pos,...slots].join(', '));
    if(/\beye[ -]level\b/.test(view)&&/from (above|below)|overhead|low[ -]angle|high[ -]angle|bird.s.eye|worm.s.eye/.test(view))notes.add('平视与俯仰机位同时出现');
    if(/straight[ -]on/.test(view)&&/\b(profile|from behind|side view|back view)\b/.test(view))notes.add('正视与侧背机位可能冲突');
    if(/simple background/.test(view)&&/\b(interior|room|bedroom|forest|street|city|palace|temple|shop|library|lattice|detailed background)\b/.test(view))notes.add('简洁背景可能削弱地点细节');
    if(/depth of field/.test(view)&&info.hands.length)notes.add('景深可能模糊近处的手和物件，请检查焦点');
    for(const k of ['glasses','hat','ponytail','earrings','hairpin','blush','gloves','stockings','boots','high heels','tattoo','sword','umbrella','monocle','mask']){
        const exact=new RegExp('(?:^|[,;])\\s*'+k+'\\s*(?:$|[,;])');
        if(exact.test(uc)&&new RegExp('\\b'+k+'\\b').test(all))notes.add('负面词 '+k+' 与人物或道具冲突');
    }
    if(info.count>1&&/\bsolo\b/.test(view))notes.add('全局 solo 与多个人物栏冲突');
    if(info.count===1&&/\b(?:[2-9]|1[0-9]) *(?:girls|boys|people)\b/.test(view))notes.add('全局人数与单人栏可能冲突');
    return [...notes];
}
export function storyReceipt(plan,refs,layout){
    const proof=freshProof(plan);
    if(!proof)return;
    const notes=[...proof.notes],anchors=[];
    for(const [i,r] of plan.characters.entries()){
        const data=proof.roles[i]?.anchor;
        if(!data)continue;
        const ref=refs.some(a=>a.subject===i+1);
        const stable=Object.entries(data.facts).filter(([k])=>/发色发质|虹膜与瞳孔|脸型轮廓|眼型与眼神|具体发型/.test(k));
        const name=data.label||'人物 '+(i+1);
        anchors.push(name+' · '+(ref?'有参考图':'文字依据')+' · '+(stable.map(([,v])=>v).join(' / ')||'以本幕衣饰为准'));
    }
    const hands=proof.hands.map(h=>h.replace(/^人物 (\d+)/,(_,n)=>'人物 '+(layout.rows.findIndex(x=>x.index===Number(n)-1)+1)));
    return {quote:proof.quote,anchors,hands,notes,count:proof.count,framing:proof.framing};
}
export function showStory(card,entry,inputs){
    const info=entry.request.storyNote;
    if(!info||!inputs.positive)return;
    const doc=card.ownerDocument;
    const box=doc.createElement('details'),heading=doc.createElement('summary'),body=doc.createElement('p'),tips=doc.createElement('p');
    box.className='studio-card';body.className=tips.className='studio-note';
    body.style.whiteSpace=tips.style.whiteSpace='pre-line';
    body.style.overflowWrap=tips.style.overflowWrap='anywhere';
    body.textContent=[info.quote&&'选幕原句 · '+info.quote,info.framing,...info.anchors,...info.hands].filter(Boolean).join('\n');
    box.append(heading,body,tips);
    const fields=Object.entries(inputs),values=fields.map(([,v])=>v.value);
    function render(){
        const actors=fields.filter(([k])=>/^character:/.test(k));
        const rows=[...info.notes,...conflictNotes(info,inputs.positive.value,inputs.negative?.value,actors.map(([,v])=>v.value))];
        for(const [k,el] of actors){
            const idx=Number(k.split(':')[1]),exclude=inputs['character-negative:'+idx]?.value;
            if(exclude)for(const note of conflictNotes({count:1,hands:[]},el.value,exclude).filter(s=>s.startsWith('负面词')))
                rows.push('人物 '+(idx+1)+' · '+note);
        }
        heading.textContent='镜头核对 · '+info.count+' 人物栏'+(rows.length?' · '+rows.length+' 项提示':'');
        tips.textContent=(fields.some(([,v],i)=>v.value!==values[i])?'已编辑，以上为编写时依据。最终按当前提示词发送。\n':'')+rows.join('\n');
    }
    for(const [,v] of fields)v.addEventListener('input',render);
    render();card.append(box);
}

// Local session only. Compare the last confirmed outgoing caption on the same
// archive and same appearance snapshot. Never propagate a pose or a costume.
export function continuityBook(){
    const last=new Map();
    function visit(scope,plan,request,fn){
        if(!scope||!freshProof(plan)||!request?.naiLayout)return;
        for(const [slot,row] of request.naiLayout.rows.entries()){
            const r=plan.characters[row.index],a=plan.proof.roles[row.index]?.anchor;
            if(!r?.archiveId||!a||plan.characters.filter(c=>c.archiveId===r.archiveId).length!==1)continue;
            const stable=['发色发质','虹膜与瞳孔','脸型轮廓','具体发型'].map(k=>a.facts[k]||'');
            if(!stable.some(Boolean))continue;
            const key=JSON.stringify([scope,r.archiveId]),edition=fingerprint(JSON.stringify([r.naiLook?.edition,stable]));
            const caption=request.body?.parameters?.characterPrompts?.[slot]?.prompt;
            if(!caption||r.appearanceChange||r.appearanceChanged)continue;
            const cues={};
            for(const [,tone,part] of caption.matchAll(hair))cues[part.toLowerCase()]=tone.toLowerCase();
            fn(key,{edition,cues,photo:r.imageToken||''},slot);
        }
    }
    return {
        remember(scope,plan,request){
            visit(scope,plan,request,(key,value)=>{
                last.delete(key);last.set(key,value);
                if(last.size>80)last.delete(last.keys().next().value);
            });
        },
        compare(scope,plan,request){
            if(!request.storyNote)return;
            visit(scope,plan,request,(key,now,slot)=>{
                const before=last.get(key);
                if(!before)return;
                const who='人物 '+(slot+1);
                const add=t=>request.storyNote.notes.push(who+' · '+t);
                if(now.edition!==before.edition){add('造型档案有变，不套用上一幕外观');return;}
                if(before.photo!==now.photo)add('本次人物参考图与上次不同');
                for(const k of ['hair','eyes'])if(now.cues[k]&&before.cues[k]&&now.cues[k]!==before.cues[k])
                    add('同一档案的'+(k==='hair'?'发色':'瞳色')+'从 '+before.cues[k]+' 变为 '+now.cues[k]);
            });
        }
    };
}


// Pair role tags only for an unambiguous, visible two-person interaction.
// A negative description or an unfinished gesture cannot establish a grip.
function interactionCues(plan,resolve){
    const roles=plan.characters,extra=roles.map(()=>({tags:[],avoid:[]})),base=[];
    if(roles.length!==2||plan.interactions?.length!==1)return {base,extra};
    const a=plan.interactions[0],i=roles.findIndex(r=>r.id===a.actor),j=roles.findIndex(r=>r.id===a.target);
    if(i<0||j<0||i===j)return {base,extra};
    const action=a.action||'',reaction=a.response||'',contact=a.contact||'';
    if(/\b(?:not|never|without|almost|stops?|tries|failed|won't|doesn't|avoids?|no)\b/i.test(action))return {base,extra};
    const gap=/\b(?:gap|no contact|without touching|not yet|away from|without taking)\b/i.test([reaction,contact].join(' '));
    const occupied=roles.some(r=>/\b(?:source|target|mutual)#/.test([r.pose,r.positive].join(' ')));
    if(!occupied&&!gap&&!a.object&&/^(?:hugs?|hugging|embraces?|embracing)\b/i.test(action)){
        const both=/\b(?:hugs? back|embraces? back|each other|mutual)\b/i.test([action,reaction].join(' '));
        extra[i].tags.push(both?'mutual#hug':'source#hug');
        extra[j].tags.push(both?'mutual#hug':'target#hug');
    }
    if(!occupied&&/^(?:points?|pointing)\b.*\bat\b/i.test(action)&&!a.object){
        extra[i].tags.push('source#pointing at another');extra[j].tags.push('target#pointing');
    }
    if(!a.object||a.holder!==a.actor||!gap||!/offer|extend|hold|grip|grasp/i.test(action))return {base,extra};
    const e=plan.sceneStructure?.objects?.find(o=>o.id===a.object);
    const object=resolve(a.object).replace(/^(?:an? |one |single |the )/i,'');
    const noun=object.trim().toLowerCase().match(/\b(umbrella|cup|letter|book|key|glass|bottle|flower|box|sword|bag|phone|basket|card|pen|lantern|tray|scroll|apple|fan|bouquet|hat|brush|ball|ribbon)\b/)?.[1];
    if(!noun||/\b(?:two|both|many|several)\b/i.test(object)||roles[j].pose?.match(/\b(?:already|also) holding\b/i))return {base,extra};
    const label=(p)=>['left','right'].includes(p.side)?'person on the '+p.side:'';
    const where=label(roles[i]),other=label(roles[j]);
    if(!where||!other||where===other)return {base,extra};
    const state=/^open\b/i.test(e?.state)?'open ':/^closed\b/i.test(e?.state)?'closed ':'';
    extra[i].tags.push('holding '+noun);
    extra[j].avoid.push('holding '+noun);
    base.push('The '+where+' alone holds the '+state+object+'. The '+other+' reaches for it, fingertips still short of contact.');
    return {base,extra};
}

