import {normalizeSceneStructure} from '../scene-structure.js';
import {includesCue,normalText} from './nai-vocabulary.js';
import {affirmativeWords} from './nai-terms.js';

// The planner already owns sceneStructure. Use the same pose fields for every
// provider; no second schema, extra request, or reconstruction from a saved plan.
export const BODY_GUIDANCE=' For each visible actor freeze one action phase. Use their anatomical left/right, independent of screen side. '+
    'Put short, comma-separated actions in pose and keep any sceneStructure.poses consistent by actor id. '+
    'Locate the support first (seat, supporting foot, knee or airborne), then the turn of the ribcage against the hips. '+
    'Trace each active arm from its own shoulder through one elbow and wrist to its actual target. Fit the reach by elbow bend, torso turn and depth. '+
    'Preserve the character’s limb lengths and hand/foot scale; shorten projections in depth instead of stretching a limb. '+
    'For a seated figure keep the pelvis on the stated seat, thighs leading to knees, shins connected to ankles. '+
    'Preserve planted and lifted sides. Do not add ground contact to a suspended foot. '+
    'Describe visible details only. Distinguish a resting hand, an empty hand and an obscured one. Omit unseen parts; respect crops and intentional stylization. '+
    'Keep support and gesture on their own actor. Do not print this checklist. ';

const hidden=/\b(?:hidden|occluded|concealed|out of (?:the )?(?:frame|view|shot)|outside (?:the )?(?:frame|view|shot)|not visible|behind (?:the |her |his )?back|covered from view)\b/;
const mention={
    hand:/\b(?:hands?|arms?|palms?|wrists?|fingers?)\b/,
    leg:/\b(?:feet|foot|legs?|knees?|ankles?|heels?|boots?|shoes?)\b/
};
const headOnly=/\b(?:eyes? only|face only|(?:eyes?|face|facial|extreme) close ?up|close ?up (?:on|of) (?:the |her |his )?(?:eyes?|face))\b|只画脸|[脸面眼]部?特写/;
const handDetail=/\b(?:(?:hands?|fingers?|palms?|wrists?) (?:only|detail|close ?up)|close ?up (?:on|of) (?:the |her |his |left |right )*(?:hands?|fingers?|palms?|wrists?))\b|手(?:部|指|腕|掌)?特写|指[尖腹]特写|只画手/;
const footDetail=/\b(?:(?:foot|feet|shoes?|boots?|ankles?|toes?|soles?) (?:only|detail|close ?up)|close ?up (?:on|of) (?:the |her |his |left |right )*(?:feet|foot|shoes?|boots?|toes?|soles?))\b|[脚足鞋]部?特写|脚趾特写|足底特写|只画鞋/;
export function poseScope(scene,role){
    const p=scene.sceneStructure?.poses?.find(p=>p.actor===role.id);
    const crop=normalText(scene.shot?.framing);
    const hand=handDetail.test(crop),foot=footDetail.test(crop);
    const face=!hand&&!foot&&headOnly.test(crop);
    const detail=!hand&&!foot&&!face&&/\b(?:object|product|prop) (?:only|detail|close ?up)\b|物[品件]特写/.test(crop);
    const head=!hand&&!foot&&!face&&!detail&&/head ?shot|head and shoulders|close ?up|头像|大头照|头肩|特写/.test(crop);
    const upper=head||/\b(?:upper body|waist up|chest up|half body|bust shot|medium (?:close )?shot)\b|半身|胸像|腰部以上/.test(crop);
    const knee=/\b(?:knees? up|thighs? up|cowboy shot|three quarter length)\b|膝上|大腿以上/.test(crop);
    const visibility=[p?.visibility,p?.limbs,role.pose,role.positive].filter(Boolean).flatMap(t=>normalText(t).split(/[,;，；.。]/));
    const blocked=(part,side='both')=>{
        if(face||detail||part==='hand'&&foot||part==='leg'&&(upper||hand))return true;
        if((hand||foot)&&side!=='both'&&new RegExp('\\b'+(side==='left'?'right':'left')+' (?:hand|foot|wrist|shoe|palm)\\b').test(crop))return true;
        return visibility.some(s=>{
            if(part==='hand'&&/双手(?:被遮|藏在|在画外)|手部不入镜/.test(s))return true;
            if(part==='leg'&&/双[腿脚](?:被遮|藏在|在画外)|下半身不入镜/.test(s))return true;
            if(!hidden.test(s)||!mention[part].test(s))return false;
            return side==='both'||!(/\bleft\b/.test(s)||/\bright\b/.test(s))||includesCue(s,side);
        });
    };
    return {p,crop,face,head,upper,hand,foot,knee,detail,blocked};
}
const ambiguous=/\b(?:or|maybe|instead|before|after|then|not|never|no|without|other|someone|another|screen|viewer's)\b|[{}\[\]:<>]/i;
const bodyStatus=/^(?:composed )?(?:standing|sitting|seated|kneeling|crouching|floating|airborne|mid jump)(?: pose| upright| in midair| (?:on|in) (?:a |the )?(?:chair|seat|bench|armchair|sofa|ground|steps|throne))?$/i;
const sameState=(a,b)=>a.replace(/^(?:composed )?seated/,'sitting').replace(/^composed /,'').split(' ')[0]===b.split(' ')[0];
const targetKey=s=>normalText(s).replace(/^(?:the |a |an |her |his |own )/,'');
const grip=/^(left|right) hand (holding|gripping|carrying|resting on|placed on|braced on|touching|supporting|offering|reaching (?:toward|for)) (.+)$/;
const itemMood=v=>/^(holding|gripping|carrying|offering)$/.test(v)?'grip':/^reaching/.test(v)?'reach':'contact';
const asAction=mode=>['hold','offer'].includes(mode)?'grip':['reach','gap'].includes(mode)?'reach':'contact';
const stanceTarget=/\b(?:standing|seated|sitting|kneeling|airborne|jumping|floating|mid jump|crouching|walking|flying|running)\b/;
const airborne=/\b(?:airborne|floating|flying|hovering|jumping|mid jump|midair|in mid air|levitating)\b/;
const withGravity=/weight on|weight borne|bearing weight|planted|on the ground|touching the ground|feet flat/;
const weightSide=/\bweight (?:rests |is )?on (?:the |her |his )?(left|right) (?:leg|foot)\b/;
const lifted=/\b(left|right) (?:leg|foot) (?:is )?(?:slightly )?(?:raised|off the ground|lifted|in the air)\b/;
const poseText=(r,p)=>[r.pose,p?.phase,p?.limbs,p?.support,p?.orientation].filter(Boolean).join(', ');

// Only exact planner clauses backed by this actor's literal action can change.
// Leave weighted prompts, free prose, uncertain targets and denials untouched.
function repairClause(value,facts,bounds,excluded){
    if(!value||!facts)return value;
    return value.split(/([,;，；])/).map(chunk=>{
        const raw=chunk.trim(),s=normalText(raw);
        if(!s||ambiguous.test(s))return chunk;
        let next='';
        if(airborne.test(facts.stance)&&/^(?:(?:both )?feet (?:flat |planted )?(?:on (?:the )?(?:floor|ground)|planted)|(?:left|right) foot (?:planted|on the ground)|weight on (?:left|right) (?:leg|foot))$/.test(s))
            next='feet clear of the ground';
        if(/^(?:left|right) (?:foot|heel|leg|knee) (?:raised|planted|off the ground|on the ground|flat on the ground|lifted|bent|straight)$/.test(s)){
            const limb=s.split(' ').slice(0,2).join(' ');
            const match=facts.extra.find(v=>v.startsWith(limb+' '));
            if(match)next=match;
        }
        if(facts.stance&&bodyStatus.test(s)&&(!sameState(s,facts.stance)||/^(?:standing|sitting|seated|kneeling)$/.test(s)))
            next=facts.stance;
        if(facts.support&&weightSide.test(facts.support)&&/^weight on (?:left|right) (?:foot|leg)$/.test(s))next=facts.support;
        const held=s.match(grip);
        if(held){
            const [,side,verb,obj]=held;
            const matches=facts.hands.filter(([,mode,name])=>name&&targetKey(name)===targetKey(obj)&&asAction(mode)===itemMood(verb));
            if(matches.length===1&&matches[0][0]!==side&&matches[0][0]!=='both'&&!bounds.blocked('hand',side)){
                const wanted=matches[0][0];
                if(!bounds.blocked('hand',wanted))next=raw.replace(/^(left|right)/i,wanted);
            }
        }
        return next&&!excluded(next)?chunk.replace(raw,next):chunk;
    }).join('');
}
function hiddenSide(side,part,bounds){
    if(part==='hand')return bounds.blocked('hand',side);
    if(bounds.foot&&part!=='foot'&&part!=='heel'&&part!=='toes'&&part!=='feet')return true;
    if(bounds.knee&&/foot|heel|toes|feet/.test(part))return true;
    return bounds.blocked('leg',side);
}

export function resolveBodyFacts(scene,role,source,bounds,locked,excluded){
    if(!source||bounds.face||bounds.detail)return;
    const {p,head,upper,hand,foot}=bounds;
    const hands=source.hands.filter(([side,mode,name])=>!bounds.blocked('hand',side)&&
        (!head||/cheek|chin|face|hair|mouth|eyes?|head|ear|v sign/.test(name))&&
        !excluded((side==='both'?'both hands':side+' hand')+' '+name)&&
        !locked.split(/[,;]/).some(s=>mention.hand.test(s)&&(includesCue(s,side)||/both hands/.test(s)||side==='both')));
    const stance=upper||hand||foot||stanceTarget.test(locked)||excluded(source.stance)?'':source.stance;
    let support=head||hand||foot||excluded(source.support)||weightSide.test(locked)?'':source.support;
    if(weightSide.test(support)&&(upper||bounds.knee||bounds.blocked('leg',support.match(weightSide)[1])))support='';
    const limbs=[];
    for(const [name,state] of source.limbs??[]){
        const [side,part]=name.split(' ');
        const word=part?name+' '+state:state;
        if(excluded(word)||includesCue(locked,name))continue;
        if(name==='torso'){if(head||hand||foot)continue;}
        else if(part==='elbow'){if(head||hand||bounds.blocked('hand',side))continue;}
        else if(hiddenSide(part?side:'both',part||name,bounds))continue;
        limbs.push(word);
    }
    const air=airborne.test(stance||poseText(role,p));
    const bearing=weightSide.exec(support)?.[1];
    const supporting=limbs.some(s=>withGravity.test(s));
    if((air&&(supporting||bearing))||bearing&&limbs.some(s=>lifted.exec(s)?.[1]===bearing||s==='feet clear of the ground')){
        support='';limbs.splice(0,limbs.length);
    }
    const facts={...source,hands,stance,support,extra:limbs};
    const before=poseText(role,p);
    if(ambiguous.test(before)||bounds.head)return facts;
    // Avoid moving a hand onto an already occupied side unless the paired
    // clauses form a complete, independently witnessed left/right exchange.
    const pieces=before.split(/[,;，；]/).map(s=>normalText(s));
    const after=pieces.map(s=>repairClause(s,facts,bounds,excluded));
    const collision=['left','right'].some(side=>after.filter(s=>s.startsWith(side+' hand ')).length>1);
    if(collision)facts.hands=[];
    const next=repairClause(role.pose,facts,bounds,excluded);
    if(next?.length>1200)return;
    if(p){
        const fields=['phase','limbs','support'];
        const updated=Object.fromEntries(fields.map(k=>[k,repairClause(p[k],facts,bounds,excluded)]));
        if(fields.some(k=>p[k]!==updated[k])){
            // A swap must fit both the per-field and aggregate limits. Either
            // the entire correction applies or the original plan survives.
            const poses=scene.sceneStructure.poses.map(row=>row===p?{...row,...updated}:row);
            try{normalizeSceneStructure({...scene.sceneStructure,poses},scene.characters);}
            catch{return;}
            Object.assign(p,updated);
        }
    }
    if(next!==role.pose)role.pose=next;
    return facts;
}

// These are short drawing cues on a fresh role, not a permanent negative list.
// Never describe an invisible limb just to complete a generic human silhouette.
export function refinePose(scene,role,bounds,facts,tags,locked,excluded,allowance){
    const {p,crop,face,detail,hand,head,foot,upper,knee,blocked}=bounds;
    if(face||detail||head)return 0;
    const before=role.pose||'';
    const seen=()=>normalText([role.positive,poseText(role,p),locked].filter(Boolean).join(', '));
    const notes=[];
    function add(word,label,important=false){
        if(!word||includesCue(seen(),word)||excluded(word))return;
        const next=[role.pose,word].filter(Boolean).join(', ');
        if(next.length>1200||!important&&next.length-before.length>allowance)return;
        role.pose=next;notes.push({label,word});
    }
    const current=seen();
    const air=airborne.test(current);
    const weight=weightSide.exec(current)?.[1];
    for(const word of facts?.extra??[]){
        if(air&&withGravity.test(word)||weight&&lifted.exec(word)?.[1]===weight)continue;
        if(word==='feet clear of the ground'&&(weight||withGravity.test(current)))continue;
        const joint=word.match(/^(left|right) (foot|leg|knee|heel|toes|elbow)\b/);
        if(joint&&includesCue(seen(),joint[0]))continue;
        if(/crossed/.test(word)&&/crossed|spread apart|uncrossed/.test(current))continue;
        if(/^feet |^both feet/.test(word)&&/feet|foot|barefoot on/.test(current))continue;
        if(word==='leaning forward'&&/leaning|reclining/.test(current))continue;
        add(word,'肢体与支撑',true);
    }

    const t=seen(),single=scene.characters.length===1;
    const motion=normalText(poseText(role,p));
    const close=normalText([scene.shot?.focus,scene.shot?.camera].join(' '));
    const full=/\b(?:full (?:body|length|figure)|whole (?:body|figure)|head to (?:toe|foot|shoes))\b|全身/.test(crop);
    const projected=/\b(?:toward(?:s)? (?:the )?(?:viewer|camera|lens)|at the camera|near (?:the )?lens|projects? forward|foreshortened|coming at viewer)\b|伸向镜头|朝向镜头/.test(motion+(single?' '+close:''));
    const seated=/\b(?:sitting|seated)\b|坐姿|坐在/.test(motion);
    const two=/\bboth hands\b|双手/.test(motion)||/\bleft (?:hand|palm)\b/.test(motion)&&/\bright (?:hand|palm)\b/.test(motion);
    const visibleArms=!blocked('hand');
    const visibleLegs=!upper&&!knee&&!blocked('leg');
    const openPalm=/\b(?:open palm|fingers (?:spread|extended|splayed)|splayed fingers|palm facing)\b|五指张开|掌心向/.test(t);
    const handPose=/\b(?:hands?|palms?|fingers?|arms?|wrists?)\b/.test(motion);
    const stylized=/\b(?:chibi|super deformed|doll proportions|elongated (?:arms|limbs)|oversized hands|extra arms|four arms|one armed|tentacles|quadruped|mermaid|prosthetic)\b|兽形|非人形|多臂|机械臂|夸张比例/.test(t);
    if(!stylized&&!ambiguous.test(motion)&&motion.length<720){
        if(hand&&visibleArms){
            if(projected)add(tags?'foreshortening':'Overlap the fingers in depth toward the wrist','手部透视');
            else if(openPalm&&!/fist|curled|gripping|folded|bent fingers|mitten/.test(t+' '+normalText(role.outfit)))
                add(tags?'tapered fingers':'At equal depth the extended middle finger leads a shallow fingertip arc, thumb offset from palm','指尖弧线');
            else if(!tags&&handPose)add('Keep the palm continuous with the wrist and the visible fingers distinct','手掌与手腕');
        }else if(foot&&visibleLegs){
            if(!tags)add('Keep heel, arch and forefoot in one perspective from the ankle','脚踝与足部');
            else if(projected)add('foreshortening','足部透视');
        }else{
            if(visibleArms&&handPose&&projected){
                add(tags?'foreshortening':'Foreshorten the reaching forearm by overlap, scaling the near hand with depth','手臂透视');
            }else if(visibleArms&&two&&!tags){
                add(/armrest|chair arm/.test(motion)?
                    'Bend the resting elbow to meet the armrest, matching palm sizes at equal depth':
                    'Keep both palms comparable at equal depth, each wrist aligned with its own forearm','双手尺度');
            }else if(visibleArms&&single&&handPose&&/armrest|chair arm/.test(motion)&&!tags){
                add('Bend the elbow so the forearm reaches the armrest without stretching','肘腕与扶手');
            }else if(full&&visibleArms&&/arms? (?:relaxed |hanging )?(?:at|by) (?:her |his |the )?sides?/.test(motion)&&!tags){
                add('For relaxed arms keep elbows near waist height and wrists near the hips','放松垂臂');
            }
            if(visibleLegs&&air&&!withGravity.test(t)){
                if(!tags&&!/water|swimming|underwater|clear of the ground|feet off the ground/.test(t))add('Keep the legs clear of the ground through the airborne phase','腾空');
            }else if(full&&visibleLegs&&!air&&seated&&(single||two)&&!/crossed|lotus|kneel|reclin|on (?:the )?ground/.test(motion)){
                if(!tags)add('Anchor hips to the seat and foreshorten thighs toward the knees','坐姿');
            }else if(visibleLegs&&weight&&!air&&!seated){
                if(!tags)add('Balance the pelvis over the supporting '+weight+' leg','重心');
            }else if(!tags&&single&&full&&visibleLegs&&/\bstanding\b/.test(motion)&&
                !/bent|leaning|running|walking|kneel|crouch|raised|crossed|squatting|kicking|jump|floating|off the ground/.test(t)){
                add('Balance thigh and shin lengths along each straight leg in perspective','站姿比例');
            }
        }
    }
    if(role.naiMotion&&notes.length){
        role.naiMotion.pose=role.pose;
        role.naiMotion.actions.push(...notes);
    }
    return (role.pose||'').length-before.length;
}

export function motionPolicy(input,role,scene){
    const template=input.lockedArtistPrompt;
    const locked=normalText(affirmativeWords(template?.positiveTemplate));
    const neg=[role.negative,scene.negative,template?.negativeTemplate,input.drawingBrief?.omit].filter(Boolean)
        .flatMap(s=>normalText(affirmativeWords(s)).split(/[,;，；\n]/).map(t=>t.trim()).filter(t=>t.length>2));
    return {locked,excluded:word=>!!word&&neg.some(term=>includesCue(word,term)||includesCue(term,word))};
}
