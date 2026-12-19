// Separate the acting, the cause of the movement and the surface that receives it.
// Shot-level information stays on the storyboard, never in the character archive.
export const actingGuide=`
Read requestedFocus, this instant of selectedReply and the acting character's own optionalAppearance/cardCanon. A high rank, a great destructive result or combat skill alone does not imply physical strength. For heroines, show mastery through precise effortless motion, light limbs, serene posture, intent eyes and the environment taking the impact. Show a feat of brute force only if that actor's physical strength is positively established. Preserve design and silhouette even then. Do not add muscle definition, bulging veins, a sprinter's loaded crouch or a flexed calf to sell supernatural power. Respect the actual power system. When unnamed use technique and leave its cause implicit. Never invent a spell, a shockwave, damage or a crater.
Separate visible contact from the origin of force. On a planted high heel show the whole forefoot sole flush to the support and the heel shaft under the anatomical heel, its tip on the same plane. No shift behind the heel cup. When airborne keep the shoe a single rigid object attached to the foot. A support pose applies only while planted. No mandatory lunge or push from a toe. Keep explicit turns, heel lifts, missing shoes or different footwear as written.
Design a sound rhythm across the sequence. An audible environment, a small movement, pressure before impact, a strong accent, decay and a deliberate rest each have a place. Use only those present and let the motif return where appropriate. Letters are host-rendered, never include glyphs in scene prompts. Use soundKind ambient|motion|tension|impact|echo and a specific effectSource on sfx. Destruction belongs to the struck surface, not a planted shoe. No blanket noise or explanatory captions. `;
export const scoreGuide=`
每格另给 acting 和 sound，均按这一瞬间判定，未发生的事不提前画。
acting={"actor":"出手者的 archiveId 或姓名","power":"skill|resonance|magic|qi|strength|other|none","proof":"属于这个人的档案或正文原话","heel":"planted|air|moving|none","result":"English, visible effect on the actual receiver only"}。只在需要时填写。按用户指示、当前剧情和出场角色自己的档案识别能力。女角色的强默认通过技巧、修为、共鸣力等已有设定和环境反应表现。只有角色明确以身体力量见长才用 strength，附原话。不以等级、战力、伤害规模推断怪力。未说明力量体系时不添加法术。身姿舒展轻灵，动作可极快，力量集中在受击处，保留服装与鞋履结构。比如原文明确写共鸣力下砸开圆坑并反推升空，先以贴地的鞋底和轻颤的浮尘提示准备，再用高位远景同时拍到正下方以她为圆心的深坑、向下的声环和轻盈上升的身影。此例不套用其他动作。
sound 为 0 到 2 个 {"text":"短拟声字","kind":"ambient|motion|tension|impact|echo","source":"格内具体声源或气氛位置","anchor":"auto|tl|tr|bl|br","flow":"vertical|horizontal"}。用简短中文环境音、动作声、气氛字、冲击字或余响，不写声源说明当字。先听完整段再安排音量、方向、间歇和首尾呼应。声字依附风口、弦、纸、裂开的地面等具体位置，给它预留负空间。明写无声或有意抽去声音的格给 sound:"rest"。安静反应格可以留白。避免整卷无声，也避免每格填满，不能替旁人说话。`;

const clean=(s,n=96)=>typeof s==='string'?Array.from(s.trim()).slice(0,n).join(''):'';
const physical=/力气(?:很|极|非常|特别)?大|天生神力|天生怪力|臂力过人|怪力|蛮力|巨力无双|physical strength|brute strength|superhuman strength/iu;
const denies=/没有|并非|不是|未曾|不靠|不用|不凭|不以|毫无|缺乏|并不|称不上|非靠|绝非|\b(?:not|without|no)\b/iu;
const planted=/贴地|着地|踏稳|落地|站定|踩实|脚掌平放|前掌贴|支撑脚|足底贴|planted|flush (?:on|against)|flat on/iu;
const airborne=/腾空|悬空|已离地|凌空|空中|升空|飞离|离开地面|airborne|aloft|in midair/iu;
const high=/高跟鞋|高跟靴|细高跟|高跟凉鞋|stiletto|high[- ]heel/iu;
const forceCue=/跃起|跳起|腾空|升空|起跳|蹬地|斩出|突进|发力|击碎|震碎|打出|轰碎|出剑|拔剑|剑气|挥剑|凌空|挥刀/u;
const hasPit=s=>/(?:深坑|巨坑|圆坑|凹坑|陨坑|大坑|crater)/iu.test(s);
const pitCue=s=>hasPit(s)&&/(?:圆|环|circular|round)/iu.test(s);
const hitting=s=>/下砸|砸(?:向|至|在|进|落)|向下|反推|反向|反冲|压入|轰入|downward|recoil/iu.test(s);
export const deliberateRest=t=>/万籁俱寂|一片死寂|鸦雀无声|无声|悄然无息|悄无声息|寂静无声|一丝声响也没有|余音断|声响戛然而止|声音消失|silently|soundless/iu.test(t);
function strengthEvidence(proof,evidence){
    if(!physical.test(proof)||denies.test(proof))return false;
    // Never accept a substring taken out of a negated sentence.
    return evidence.some(t=>String(t??'').split(/[。！？\n。.!?]/u).some(line=>line.includes(proof)&&!denies.test(line.slice(Math.max(0,line.indexOf(proof)-12),line.indexOf(proof)+proof.length+6))));
}
// Resolve evidence for the acting person, not the strongest person in a crowd.
function roleEvidence(input,actor,quote){
    const cast=input?.optionalAppearance??[];
    const aliases=c=>[c.name,...(Array.isArray(c.aliases)?c.aliases:[])].filter(Boolean);
    const matches=cast.filter(c=>actor?(actor===c.archiveId||aliases(c).includes(actor)):aliases(c).some(n=>quote.includes(n)));
    const who=matches.length===1?matches[0]:undefined;
    const values=[];
    const read=v=>{
        if(typeof v==='string')values.push(v);
        else if(v&&typeof v==='object')Object.values(v).forEach(read);
    };
    if(who)read(who);
    if(!cast.length&&actor&&input?.cardCanon?.name===actor)read(input.cardCanon);
    return {values,who};
}
export function shotActing(raw,quote,source={},input={}){
    const a=raw?.acting??{},proof=clean(a.proof,96),motion=clean(raw?.motion,200);
    const actor=clean(a.actor,120);
    const {values:evidence,who}=roleEvidence(input,actor,quote);
    const focus=clean(source.focus,2000);
    const actorName=who?.name||actor;
    const focused=actorName&&focus.includes(actorName)?focus:!actorName&&quote.length&&focus.includes(quote)?focus:'';
    const shot=quote+' '+motion,action=forceCue.test(quote)||['drive','contact','release'].includes(raw?.stage);
    const stored=proof.length>=2&&(quote.includes(proof)||focused.includes(proof)||evidence.some(s=>s.includes(proof)))?proof:'';
    const basis=quote+' '+stored;
    const cues=basis+' '+(action?focused:'');
    const powerMark=/(?:共鸣力|共鸣能力|共鸣技能|resonance)/iu;
    const denied=/(?:不靠|没有|不用|未用|失去|无法使用|未发动|无法动用|不使用|并无)(?:任何|了)?共鸣/u;
    // A missing citation may be recovered from the correct profile if the direction
    // already calls for that power. Owning it does not turn every movement into an attack.
    const resonance=!denied.test(cues)&&(powerMark.test(cues)||a.power==='resonance'&&
        evidence.some(line=>powerMark.test(line)&&!denied.test(line)));
    let power=['strength','skill','resonance','qi','magic','other'].includes(a.power)?a.power:'';
    if(power==='strength'&&!strengthEvidence(stored,[quote,focused,...evidence]))power='skill';
    if(power==='resonance'&&!resonance)power='skill';
    if(action&&resonance)power='resonance';
    if(!power&&action&&/法力|术法|魔法|功法|内力|灵力/u.test(basis))power=/内力|功法|灵力/u.test(basis)?'qi':'magic';
    if(!power&&forceCue.test(quote))power='skill';
    let heel=['planted','air','moving'].includes(a.heel)?a.heel:'';
    if(/(?:脱去|脱下|没穿|赤脚|赤足|未穿|光脚|没有穿|平底鞋|barefoot)/iu.test(quote))heel='';
    else if(high.test(shot)||heel){
        if(/前掌贴|鞋跟着地|前掌和鞋跟/u.test(quote)&&!airborne.test(quote))heel='planted';
        else if(airborne.test(shot)&&raw.stage!=='setup')heel='air';
        else if(!heel)heel=planted.test(shot)?'planted':'moving';
    }
    let result=clean(a.result,176);
    const pitEvidence=[quote,...(action&&airborne.test(shot)?[focused]:[])].join(' ');
    // A preparation detail never inherits damage from a subsequent shot.
    const forbidPit=/(?:没有|不会|未曾|禁止|不要|未能|避免|不能|并未).{0,10}(?:坑|塌陷)/u.test(pitEvidence);
    if(hasPit(result)&&(forbidPit||!hasPit(pitEvidence)||raw.stage==='setup'||heel==='planted'&&!hasPit(quote)))result='';
    const recoil=!forbidPit&&power==='resonance'&&heel!=='planted'&&raw.stage!=='setup'&&pitCue(pitEvidence)&&hitting(pitEvidence)&&airborne.test(shot);
    if(!heel&&!power&&!result)return;
    return {...(actor?{actor}:{}),power:power||'none',heel:heel||'none',...(stored?{proof:stored}:{}),...(result?{result}:{}),...(recoil?{recoil:true}:{})};
}
const strained=/(?:bulging|rippling|explosive|flexed|straining|swollen|tense|corded|tensed) (?:leg |calf |thigh )?(?:muscles?|calves|biceps|quads)|muscle (?:burst|explosion)|veins (?:popping|bulging)|肌肉(?:膨胀|隆起|暴起|爆发|鼓起)|小腿(?:肌肉)?绷紧|青筋暴起/giu;
const skew=/heel (?:tilted|slanting|kicked|shifted|angled) (?:backward|back)|heel behind (?:the )?(?:foot|heel cup)|鞋跟(?:后移|后倾|向后)|踮起脚尖|on (?:her )?tiptoes/giu;
export function stageMotion(motion,a){
    if(!a||typeof motion!=='string')return motion;
    let next=a.power==='strength'?motion:motion.replace(strained,'graceful unstrained movement');
    if(a.heel==='planted')next=next.replace(skew,'vertical heel beneath heel cup, sole planted');
    return next;
}
// Fix contradictory staging before image compilation, without touching the stored look,
// user-written prompts or other actors. Keep bounded pose fields within their contract.
export function alignAction(entry,a){
    if(!entry.scene||entry.scene.userDirected||!a)return entry;
    const scene={...entry.scene};
    const cleanMotion=t=>typeof t==='string'?stageMotion(t,a):t;
    const cast=scene.characters??[];
    if(cast.length<=1&&typeof scene.base==='string')scene.base=cleanMotion(scene.base);
    if(cast.length)scene.characters=cast.map(c=>{
        if((a.actor&&![c.archiveId,c.label,c.id].includes(a.actor))||(!a.actor&&cast.length>1))return c;
        const next={...c};
        for(const k of ['pose','positive'])if(c[k]){
            const value=cleanMotion(c[k]);
            if(value.length<=Math.max(k==='pose'?280:420,c[k].length))next[k]=value;
        }
        return next;
    });
    return {...entry,scene};
}
export function actingBrief(a){
    if(!a)return '';
    const cues=[];
    if(a.power!=='none'&&a.power!=='strength')cues.push('graceful weightless poise, relaxed slender limbs, effortless precision');
    if(a.power==='resonance')cues.push('resonance-driven motion');
    if(a.recoil)cues.push('soaring straight up above the exact center of a vast deep circular crater below, sound rings punching downward into shattered ground, broken steep inner walls, debris blasting outward, trailing fabric streaming down');
    else if(a.result)cues.push(stageMotion(a.result,a));
    if(a.heel==='planted')cues.push('planted high heel in profile, forefoot outsole flush on ground, heel post vertical directly under heel cup, heel tip on same ground plane');
    if(a.heel==='air')cues.push('airborne high heel fixed to foot, shaft aligned beneath heel cup');
    if(a.heel==='moving')cues.push('rigid high heel aligned under heel cup throughout foot rotation');
    return cues.join(', ');
}
export function actionWarning(panel){
    const a=panel.direction?.acting;
    if(!a||panel.scene?.userDirected)return '';
    const visible=[panel.direction?.motion,a.result,panel.scene?.base,...(panel.scene?.characters??[]).map(c=>[c.pose,c.positive].join(' '))].join(' ');
    if(a.power!=='strength'&&visible.match(strained))return '检查发力方式，角色的能力应在动作和受力处体现';
    if(a.heel==='planted'&&visible.match(skew))return '核对前掌贴地和鞋跟位置，保持鞋跟在后跟下方';
    return '';
}

