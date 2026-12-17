// Side of the frame and side of the body are independent. Only derive a
// foreground arm for an unambiguous, unmirrored two-person profile.
const skip=/\b(?:mirror(?:ed)?|reflection|reflected|reverse angle|turned away|back to back|from behind|front view|rear view|oblique|three.quarter|over the shoulder|overhead|occluded|hidden|cropped arms?|crossed|multiple views?|out of frame|not facing|facing away|both hands|close.up of the face|face only|not offering|fake handoff)\b|镜像|镜面|倒影|背向|背对|斜侧|俯视|仰视|遮挡|双手|面部特写|并未|拒绝/iu;
const transfer=/\b(?:offer(?:s|ing)?|pass(?:es|ing)?|hand(?:s|ing)? (?:over|to)|hold(?:s|ing)? out|extend(?:s|ed|ing)?)\b|递向|递给|递出|交给/iu;
const gap=/\b(?:gap before contact|(?:small )?gap (?:to|between) (?:the |her |his |their |receiving ){0,2}(?:fingertips?|fingers?|hands?)|(?:fingers?|fingertips?|hands?) (?:stop |remain )?just short of|not yet (?:in contact|touching)|no contact yet)\b|尚未碰到|还没碰到|(?:指尖|手指).{0,6}留有空隙/iu;
const reach=/\breach(?:es|ing)?\b|伸向|伸出|探向/iu;
const onSupport=/\b(?:hand|palm|arm|wrist) (?:rests? |resting |placed |flat )?(?:on|against|under|behind|beside|inside|by|at|in) (?:the |her |his )?(?:bench|seat|chair|table|ground|wall|hip|knee|lap|pocket|side)\b|[左右]手.{0,3}(?:扶|撑|垂|放在)/iu;
const conflicting=/\b(?:already took|already holding|now holds|has taken|swapped|released|let go|no longer|dropped|handover complete|does not|never|refuse\w*|decline\w*|not (?:reach|pass|offer|extend|hand|actually)|without (?:reaching|offering))\b|松开|已(?:经)?接|已交给|拒绝|并未伸|没有伸/iu;
const busy=/\b(?:other (?:arm|hand)|spare|far|free|both|hands|arms|pocket|waves?|waving|leans?|support\w*|embrac\w*|carrying|resting|rest\w* on|gripping|holding|together|visible|raised)\b|另[一只手]|双|支撑|撑住|挥手|扶|提着|拎|举起|抱住|两手|可见/iu;
function activeSide(text,action){
    if(onSupport.test(text))return '';
    if(/\b(?:without|never|not (?:the|his|her|using)|no|other hand|left or right|right or left|screen[- ](?:left|right))\b|不用|并非|不要|不是|没有|未用/iu.test(text))return '';
    const found=new Set();
    for(const m of text.matchAll(/\b(left|right)[- ](?:hand|palm|arm|fingers?|fingertips?|wrist)\b|(左|右)(?:手|掌|臂|腕)/giu)){
        // A solitary left/right reference may instead be the supporting arm.
        const clause=text.slice(0,m.index).split(/[,.;，。；]/).pop()+text.slice(m.index).split(/[,.;，。；]/)[0];
        if(!action.test(clause))return '';
        found.add(m[1]?.toLowerCase()||(m[2]==='左'?'left':'right'));
    }
    return found.size===1?[...found][0]:'';
}
export function exchangeCues(plan,interactions){
    if(plan.characters?.length!==2||interactions.length!==1||plan.userDirected)return '';
    const r=interactions[0],pair=plan.characters;
    if(!r?.object||!r.target||!r.actor||r.actor===r.target||r.holder!==r.actor||!transfer.test(r.action))return '';
    const who=pair.findIndex(p=>p.id===r.actor),other=pair.findIndex(p=>p.id===r.target);
    if(who<0||other<0)return '';
    const {camera='',framing='',layout=''}=plan.shot??{};
    const structure=plan.sceneStructure;
    const poses=structure?.poses??[];
    const fields=[camera,framing,layout,plan.base,r.action,r.response,r.contact,...pair.flatMap(p=>[p.pose,p.positive]),
        ...poses.flatMap(p=>[p.orientation,p.visibility,p.limbs,p.support,p.phase]),
        ...(structure?.relations??[]).map(p=>p.detail),...(structure?.mustShow??[])].join(' ');
    if(skip.test(plan.shot?.focus)||skip.test(fields)||conflicting.test(fields))return '';
    const recipient=[r.response,pair[other].pose].filter(Boolean).join(' ');
    if(!reach.test(recipient))return '';
    const sides=pair.map(p=>activeSide([p.pose,p.id===r.actor?r.action:r.response,poses.find(v=>v.actor===p.id)?.limbs].join(', '),p.id===r.actor?transfer:reach));
    const separated=gap.test([r.contact,recipient].join(' '));
    const rest=[r.contact,recipient,...(structure?.relations??[]).map(p=>p.detail)].join(' ').replace(/not yet (?:touching|in contact)/ig,'');
    if(separated&&/\b(?:touches|grasps|grips|touching (?:the|her|his)|receiving hand holds|in contact with|handshake|takes hold)\b|已经接触|已经握住/iu.test(rest))return '';
    const profile=/\b(?:side[- ](?:view|on)|profile view|in profile)\b|侧视|正侧面/iu.test(camera)&&
        /\b(?:facing (?:each other|one another)|face[- ]to[- ]face)\b|面对面|相向而立|相对而坐/iu.test(layout)&&
        new Set(pair.map(p=>p.side)).size===2&&pair.every(p=>['left','right'].includes(p.side));
    const solo=profile&&separated&&sides.every((side,i)=>side===(pair[i].side==='left'?'right':'left'))&&
        !busy.test(fields)&&!onSupport.test(fields)&&!poses.length&&!structure?.relations?.length&&!structure?.mustShow?.length;
    const description=[];
    if(solo){
        const arm=sides[other],edge=pair[other].side;
        description.push('Subject '+(other+1)+' on the '+edge+': the near '+arm+' arm is the foreground silhouette. From the outermost shoulder on the '+edge+' edge, this arm crosses over the torso toward the '+arm+', with the elbow overlapping the chest. The opposite arm is concealed by the body.',
            'Subject '+(who+1)+' on the '+pair[who].side+' extends the near '+sides[who]+' arm, hand firmly around the object.');
    }else{
        pair.forEach((p,i)=>{
            if(sides[i])description.push('Subject '+(i+1)+' '+(i===who?'holds the object':'reaches toward it')+' with their own '+sides[i]+' hand.');
        });
    }
    if(separated)description.push('Freeze before contact. Keep a sliver of background between Subject '+(other+1)+'’s fingertips and the object still held by Subject '+(who+1)+'.');
    return description.join(' ');
}
