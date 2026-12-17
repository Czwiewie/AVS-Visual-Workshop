import {recordFix} from './scene-preflight.js';
import {motionPolicy,poseScope} from './body-pose.js';
import {contactEvents,matchContacts,itemKey,sameProp} from './contact-evidence.js';
import {normalText,includesCue} from './nai-vocabulary.js';

// Shared by the four planning entry points, before the body pass commits poses.
// No late reconstruction in the renderer: edits, imports and saved prompts win.
export const CONTACT_GUIDANCE=' Bind each visible contact to one actor and the exact part of its target. '+
    'On a pass, distinguish the approach gap, light touch, shared grip and release. Give one prop one continuous outline. '+
    'Put the initiating limb in action, the other person’s own limb in response, and shared contact geometry in contact. '+
    'Use holder for current physical possession only, scene for a supported prop, empty for a clearly shared grip. '+
    'Keep the same phase across pose, interactions and sceneStructure. For grips show fingers curling around an edge and thumb opposite; '+
    'for support show the weight on the palm or surface. A touch ends at the surface. Keep limbs distinct through occlusion. '+
    'Use these details only when supported and visible. Include both participants in the excerpt for an exchange. ';

const hand=s=>s==='both'?'both hands':s?s+' hand':'';
const conflict=(a,b)=>!a||!b||a==='both'||b==='both'||a===b;
const protectedText=/[{}\[\]<>]|::|\([^)]*:\s*\d/;
const shared=new Set(['gap','reach','touching','shared','passed','offer']);
const materialized=new Set(['brace','rest','palm','grip','touch']);
const fingerSurface=/^(?:table|tabletop|armrest|chair back|wall|railing|door frame|ground|bench|windowsill|table edge|counter)$/;
const flat=/^(?:card|paper|photograph|note|letter|envelope)$/;
const supported=/^(?:book|notebook|phone|tray|teacup|cup|glass|mug|coffee cup|porcelain cup|bowl|plate|box|cube|jade cube|green cube|jade block|saucer|bottle|water bottle)$/;
const handle=/handle|umbrella|suitcase|handbag/;
const verbs=/\b(?:release[ds]?|releasing|let go|holding|grab(?:bing)?|grasp(?:ing)?|gripp?ing|grips?|reaches?|reaching|receiv(?:ed|ing|es)|offering|holds?|touch(?:es|ing)?|pass(?:es|ing)?|hands? over|contact|transfer|handover|empty|clasp(?:ing)?|shake|hug(?:ging)?|embrac(?:e|ing)|high five)\b/;
const unsafe=/\b(?:maybe|instead|either|alternative|or|other hand|imagined|refuses?|mirror(?:ed)?|reflection|out of frame|hidden|concealed|invisible)\b/;
const slot=(actor,side,mode,prop)=>({actor,side,mode,prop});
function geometry(event,tags){
    const {prop,side,kind}=event;
    if(!prop||prop.startsWith('own '))return '';
    if(kind==='brace')return tags?'palm bearing weight on surface':'Plant the heel of the palm on the supporting surface with the wrist above it';
    if(kind==='rest')return tags?'relaxed contact on surface':'Let the resting hand follow the surface with a small contact shadow';
    if(kind==='touch')return tags?'light fingertip contact':'End the touching fingertips at the outer contour';
    if(fingerSurface.test(prop))return '';
    if(side==='both'&&/^(?:palm|grip)$/.test(kind))return kind==='palm'?tags?'both palms beneath one base':'Cup one base between two palms with the fingers rising around its sides':
        tags?'two distinct grips on one object':'Place the hands on separate contact patches of one continuous object';
    if(kind==='palm'&&supported.test(prop))return tags?'base supported on palm':'Set the base on the palm with the fingers curving around the lower edge';
    if(kind!=='grip')return '';
    if(flat.test(prop))return tags?'pinched edge between thumb and finger':'Pinch one thin edge between the thumb and a finger on opposite faces';
    if(handle.test(prop))return tags?'fingers around handle, opposed thumb':'Curve fingers around the handle with the thumb opposing them and the handle emerging past the grip';
    if(/key|card|phone|book|cup|glass|bottle|cube|box|fan|rose|bouquet|mug|folder|door knob/.test(prop))
        return tags?'thumb opposed to curved fingers':'Set the thumb opposite the curled fingers with the near fingers overlapping the solid contour';
    return '';
}
function describe(e,tags){
    const {actor,side,target='',receiver,prop='',kind}=e;
    const rel={actor,target,holder:'',action:'',response:'',object:prop,contact:''};
    const a=hand(side),b=hand(receiver?.side),hands=[];
    const put=(actor,side,mode,name)=>{if(side)hands.push(slot(actor,side,mode,name));};
    if(materialized.has(kind)){
        rel.holder=kind==='palm'||kind==='grip'?actor:'scene';
        rel.action=({palm:'supports',grip:'holds',brace:'braces against',rest:'rests on',touch:'touches'})[kind]+' the '+prop+' with the '+a;
        rel.contact=geometry(e,tags);
        put(actor,side,({grip:'hold',palm:'hold',brace:'support',rest:'rest',touch:'touch'})[kind],prop);
    }else if(shared.has(kind)){
        rel.holder=kind==='shared'?'':kind==='passed'?target:actor;
        const part=receiver?.prop||prop;
        const tip=part.endsWith(' handle')?'handle':'object';
        if(kind==='passed'){
            rel.action='has let go with the '+a;
            rel.response='now holds the '+prop+' with the '+b;
            rel.contact=tags?'one transferred object, former grip open':'A single object is supported by the receiving hand alone. The released fingers are clear';
            put(actor,side,'release',prop);put(target,receiver.side,'hold',prop);
        }else if(kind==='shared'){
            rel.action='still supports the '+prop+' with the '+a;
            rel.response='also grips the same '+prop+' with the '+b;
            rel.contact=tags?'separate grips on one shared object':'Both grips meet different points on one continuous object';
            put(actor,side,'hold',prop);put(target,receiver.side,'hold','the same '+prop);
        }else{
            rel.action=(e.retains?'keeps hold of':'presents')+' the '+prop+' with the '+a;
            put(actor,side,e.retains?'hold':'offer',prop);
            if(kind==='touching'){
                rel.response='lightly touches the '+tip+' with the '+b;
                rel.contact=tags?'fingertips touching, original grip retained':'The receiving fingertips just meet the surface while the original grip bears the weight';
                put(target,receiver.side,'touch',part);
            }else if(kind==='gap'||kind==='reach'){
                rel.response='reaches toward the '+tip+' with the '+b;
                rel.contact=kind==='gap'?(tags?'visible gap before contact':'Keep a visible gap between the reaching fingertips and the '+tip):
                    (tags?'one object, original grip retained':'Keep the original grip on the single object throughout this reach');
                put(target,receiver.side,kind,part);
            }else rel.contact='single object with a secure grip';
        }
    }else if(kind==='placed'){
        rel.action='has taken the '+a+' off the '+prop;
        rel.holder='scene';
        rel.contact=tags?prop+' resting on '+e.surface+', contact shadow':
            'Keep the base of the '+prop+' flush with the '+e.surface+' and anchor it with a contact shadow';
        put(actor,side,'release',prop);
    }else if(['hug','highfive','clasp'].includes(kind)){
        const lines={
            hug:['embraces the other person','is held in the embrace',tags?'overlapping arms, distinct shoulders':'Let the nearer forearm overlap the other torso. Keep the shoulders and arm contours distinct'],
            highfive:['meets the other palm','returns the high five',tags?'palm to palm contact':'Meet the palms on one contact plane with each wrist on its own side'],
            clasp:['holds the other person’s hand','returns the handclasp',tags?'joined hands, distinct wrists':'Join the hands at the palms with each wrist continuing to its own arm']
        }[kind];
        [rel.action,rel.response,rel.contact]=lines;
        put(actor,'both');put(target,'both');
    }else{
        const part=[e.targetSide,e.part].filter(Boolean).join(' ');
        const word={handclasp:'clasps',steady:'steadies',grasp:'holds',rest:'rests',touch:'touches'}[kind];
        rel.action=kind==='rest'?'rests the '+a+' on the other person’s '+part:word+' the other person’s '+part+' with the '+a;
        rel.response='receives contact on the '+part;
        rel.contact=kind==='handclasp'?(tags?'joined hands, distinct wrists':'Let the palms meet and keep the two wrists separate'):
            kind==='grasp'?(tags?'fingers around the '+e.part:'Curve the fingers around the visible contour of the '+part):
            (tags?'surface contact on '+part:'Meet the surface of the '+part+' with a clear overlap at the contact edge');
        put(actor,side);
        if(/^(?:wrist|hand|palm|forearm|arm|elbow|upper arm)$/.test(e.part))put(target,e.targetSide||'both');
    }
    return {rel,hands};
}
const itemNames=(scene,rel)=>scene.sceneStructure?.objects?.find(o=>o.id===rel.object)?.description||rel.object||'';
const link=(a,b)=>a.actor===b.actor&&a.target===b.target||a.actor===b.target&&a.target===b.actor;
const participant=(r,e)=>[r.actor,r.target,r.holder].filter(id=>id&&id!=='scene').every(id=>id===e.actor||id===e.target);
const personKind=s=>/\b(?:hug|embrac|touch|shoulder|wrist|hand|grasp|clasp|high five|steady|support|hold|grip|arm|elbow|cheek|back)\w*\b/.test(normalText(s));
function usable(scene,event,hands,raw,input,portrait){
    for(const id of [event.actor,event.target].filter(Boolean)){
        const role=scene.characters.find(r=>r.id===id);
        if(!role||role.identityOverride==='replace')return false;
        const {locked,excluded}=motionPolicy(input,role,scene),scope=poseScope(scene,role);
        if(scope.face||scope.detail||scope.foot||scope.head||scope.hand&&['hug','placed'].includes(event.kind))return false;
        if(protectedText.test([role.pose,scope.p?.limbs].join(' '))||/mirror image|mirrored (?:action|pose)|reflection only/.test(normalText(scene.shot.camera)))return false;
        if(scope.hand&&['shoulder','cheek','back'].includes(event.part))return false;
        if(locked&&(includesCue(locked,event.prop)||/\b(?:hand|hands|hugging|holding|embrace|grip|touching)\b/.test(locked)))return false;
        if((event.prop&&excluded(event.prop))||excluded(event.surface)||excluded(event.kind))return false;
        const fields=(portrait?raw:raw?.characters?.find(c=>c.id===id))?.naiMotion?.hands;
        for(const h of hands.filter(v=>v.actor===id)){
            if(scope.blocked('hand',h.side)||excluded(hand(h.side)))return false;
            if(Array.isArray(fields)&&fields.some(a=>Array.isArray(a)&&['hidden','out'].includes(a[1])&&conflict(h.side,a[0])))return false;
        }
    }
    return true;
}
function handMap(memo,hands){
    for(const h of hands){
        const prev=memo.get(h.actor)??{stance:'',support:'',limbs:new Map(),hands:[]};
        const next=prev.hands.filter(([s])=>!conflict(s,h.side));
        if(h.mode)next.push([h.side,h.mode,h.prop]);
        memo.set(h.actor,{...prev,hands:next});
    }
}
// Remove only short, unweighted contradictory clauses. Reject the whole repair
// when another object, a tied reading or a locked clause occupies that hand.
function cleanFor(scene,e,hands,obj,standalone=false){
    const who=new Set([e.actor,e.target].filter(Boolean));
    const matches=value=>{
        const name=itemKey(value).replace(/^(?:the |same |single )/,'');
        return (obj&&name===obj.id)||sameProp(name,e.prop);
    };
    let crossField=false;
    const canExtend=shared.has(e.kind)&&e.target&&e.prop;
    const quoted=/["“”「」『』]|\b(?:label|lettering|caption|sign reads|text|inscription|mirror|reflection)\b/i;
    const update=(text,id,required=false)=>{
        if(!text)return text;
        let changed=false;
        const kept=[];
        for(const original of text.split(/[,;，；]/)){
            const s=normalText(original).replace(/[.!]$/,'');
            const slots=hands.filter(h=>h.actor===id);
            const side=s.match(/\b(left|right|both) (?:hands?|palms?|fingers?|arms?)\b/)?.[1];
            const ours=side&&slots.some(h=>conflict(h.side,side));
            const held=s.match(/^(?:(?:left|right|both) (?:hands?|palms?|fingers?) (?:are |is )?)?(?:holding|holds|gripping|grasping|carrying|offering|passing|reaching for|reaching toward|touching|releasing|open after releasing|letting go of|receiving|taking|supporting|resting on|braced on) (.+)$/);
            const state=/^(?:(?:left|right|both) hands? )?(?:is |are )?(?:empty|open|free|released|grip maintained|small gap before contact|transfer complete|handover complete|gap before contact|both gripping|no contact yet)$/.test(s);
            const person=!e.prop&&personKind(s)&&/handshake|clasp|hugg|embrac|high five|(?:hand|arm|shoulder|wrist|back|cheek)$/.test(s)&&
                /gripp|holding|handshake|clasp|hugg|embrac|stead|touch|high five|resting on/.test(s);
            const related=e.prop&&held&&matches(held[1]);
            if(standalone&&id&&(related||person||!ours)){
                kept.push(original.trim());continue;
            }
            const handEnd=canExtend&&id&&!quoted.test(text)&&s.match(/^(.+?) (?:held )?in (?:the |her |his )?(left|right|both) hands?$/);
            const free=canExtend&&id&&!quoted.test(text)&&s.match(/^(?:empty|free|open) (left|right|both) hands?$/);
            const reverse=(handEnd&&matches(handEnd[1])&&slots.some(h=>conflict(h.side,handEnd[2])))||
                (free&&slots.some(h=>conflict(h.side,free[1])&&['hold','offer'].includes(h.mode)));
            if(reverse&&!protectedText.test(text)&&!unsafe.test(s)){crossField=true;changed=true;continue;}
            const old=related||state&&(!side||ours)||person&&(!side||ours)&&slots.length;
            if((old||ours&&verbs.test(s))&&(unsafe.test(s)||protectedText.test(original)))return null;
            if(old){changed=true;continue;}
            if(ours&&(held||verbs.test(s)&&!person))return null;
            kept.push(original.trim());
        }
        if(!changed)return text;
        const value=kept.filter(Boolean).join(', ');
        return !value&&required?null:value;
    };
    const patches=[];
    const field=(row,k,id,required=false)=>{
        if(!row||!row[k])return true;
        const value=update(row[k],id,required);
        if(value==null)return false;
        if(row[k]!==value)patches.push(()=>{row[k]=value;});
        return true;
    };
    const structure=scene.sceneStructure;
    const stale=v=>{
        const s=normalText(v).replace(/[.!]$/,'');
        if(canExtend&&!quoted.test(v)&&!protectedText.test(v)){
            const head=s.match(/^(?:subject|figure|character) ([1-9]\d?)(?:'s)? (?:left hand |right hand )?(?:holds?|grips?|holding|gripping|touching|receiving|releasing|has received) (.+)$/);
            const tail=s.match(/^(.+?) (?:held by|in the hands of) (?:subject|figure|character) ([1-9]\d?)$/);
            const number=head?.[1]||tail?.[2],id='p'+number;
            if(number&&who.has(id)&&scene.characters[Number(number)-1]?.id===id&&matches(head?.[2]||tail?.[1])){
                crossField=true;return true;
            }
            if(scene.interactions?.length===1&&scene.characters.length===2&&
                /^(?:handover complete|transfer complete|both gripping|grip maintained|small gap before contact|gap before contact|no contact yet)$/.test(s)){
                crossField=true;return true;
            }
        }
        const physical=s.match(/^(?:floating|hovering|unsupported) (.+?)$|^(.+?) (?:is )?(?:floating|hovering|in midair|suspended in midair|unsupported)(?: in (?:the )?(?:air|midair))?$/);
        if(physical&&matches(physical[1]||physical[2]))return true;
        const explicit=s.match(/^(p[1-9]\d*)(?:'s)? (?:left hand |right hand )?(?:holds?|grips?|holding|gripping|touching|receiving|releasing) (.+)$/);
        if(explicit&&who.has(explicit[1])&&matches(explicit[2]))return true;
        const attached=s.match(/^(.+?) (?:held by|in the hands of) (p[1-9]\d*)$/);
        return attached&&who.has(attached[2])&&matches(attached[1]);
    };
    if(e.prop){
        if(canExtend)for(const k of ['layout','focus']){
            const s=scene.shot?.[k];
            if(!s||quoted.test(s)||protectedText.test(s))continue;
            const terms=s.split(/[,;，；]/),keep=terms.filter(v=>!stale(v));
            if(keep.length<terms.length){
                const next=keep.map(v=>v.trim()).filter(Boolean).join(', ')||(k==='focus'?e.prop:'');
                if(next.length<=280)patches.push(()=>{scene.shot[k]=next;});
            }
        }
        const parts=(scene.base||'').split(/[,;，；]/);
        const kept=canExtend&&(quoted.test(scene.base)||protectedText.test(scene.base))?parts:parts.filter(t=>!stale(t)).map(t=>t.trim()).filter(Boolean);
        if(kept.length<parts.length&&parts.some(stale)&&!protectedText.test(scene.base||''))
            patches.push(()=>{scene.base=kept.join(', ')||e.prop;});
        if(structure?.mustShow?.some(stale))patches.push(()=>{structure.mustShow=structure.mustShow.filter(v=>!stale(v));});
    }
    for(const role of scene.characters.filter(r=>who.has(r.id))){
        const pose=structure?.poses?.find(r=>r.actor===role.id);
        if(!field(role,'pose',role.id)||!field(role,'positive',role.id,true)||
            !field(pose,'limbs',role.id)||!field(pose,'phase',role.id)||!field(pose,'support',role.id))return;
    }
    if(obj){
        // Explicit object-side contacts for this prop are represented by the
        // corrected interaction. Preserve all unrelated surfaces and occlusions.
        if(!field(obj,'state','')||!field(obj,'placement',''))return;
        for(const k of ['state','placement']){
            if(stale(obj[k])||/^(?:(?:held|gripped|carried) by p\d+|in p\d+(?:'s)? (?:left|right) hand|floating(?: in (?:the )?air)?|in midair|hovering|already transferred)$/.test(normalText(obj[k])))
                patches.push(()=>{obj[k]='';});
        }
    }
    if(structure){
        const edges=structure.relations.filter(r=>{
            if(standalone||!['support','contact'].includes(r.kind))return true;
            if(obj&&((who.has(r.actor)&&r.target===obj.id)||(who.has(r.target)&&r.actor===obj.id)))return false;
            return !(!e.prop&&link(r,e)&&personKind(r.detail));
        });
        if(edges.length!==structure.relations.length)patches.push(()=>{structure.relations=edges;});
    }
    if(crossField)patches.push(()=>recordFix(scene,'contact'));
    return patches;
}

function eligibility(scene,e){
    const objects=e.prop?(scene.sceneStructure?.objects??[]).filter(o=>sameProp(o.description,e.prop)):[];
    if(objects.length>1)return;
    const obj=objects[0];
    const rows=scene.interactions??[];
    const matches=rows.filter(r=>e.prop?(sameProp(itemNames(scene,r),e.prop)||!r.object&&link(r,e)&&verbs.test(normalText(r.action))):
        !r.object&&link(r,e)&&personKind(r.action+' '+r.response+' '+r.contact));
    if(matches.length>1||matches.some(r=>!participant(r,e)||protectedText.test([r.action,r.response,r.contact].join(' '))))return;
    if(matches.length===0&&rows.length>=12)return;
    if(obj&&scene.sceneStructure.relations.some(r=>['contact','support'].includes(r.kind)&&
        (r.actor===obj.id&&r.target.startsWith('p')&&![e.actor,e.target].includes(r.target)||
         r.target===obj.id&&r.actor.startsWith('p')&&![e.actor,e.target].includes(r.actor))))return;
    return {obj,index:matches.length?rows.indexOf(matches[0]):-1};
}
function supportDetail(e,source,tags,details){
    const row=source.get(e.actor);
    const fact=row?.hands.find(([side,,name])=>side===e.side&&sameProp(name,e.prop));
    const text=geometry(e,tags);
    if(!fact||!text)return;
    const notes=details.get(e.actor)??[];
    notes.push({...e,text});
    details.set(e.actor,notes);
}
function plannedContact(scene,input,raw,portrait,tags){
    // Free-form prop names from a consistent plan can still receive geometry.
    // This path never invents another participant, a side or a new holder.
    for(const r of scene.interactions??[]){
        if(!r.object||!r.target||r.contact||r.actor!==r.holder||!r.response)continue;
        if(protectedText.test([r.action,r.response,r.object].join(' ')))continue;
        const action=normalText(r.action),response=normalText(r.response);
        if(!/\b(?:offers?|offering|holds? out|presents?)\b/.test(action)||unsafe.test(action+' '+response))continue;
        if(!/\b(?:reaches?|reaching)\b/.test(response)||!/\b(?:stops? short|short of|gap|not yet touching|before contact)\b/.test(response))continue;
        if(/grabs?|grasps?|holding|takes?|already|releas|let go|not offering|refus/.test(action+' '+response))continue;
        const e={...r,prop:itemNames(scene,r)};
        if(!usable(scene,e,[slot(r.actor,'both'),slot(r.target,'both')],raw,input,portrait))continue;
        r.contact=tags?'one object, visible fingertip gap':'Show one continuous object and a sliver of background before the approaching fingertips';
    }
}
export function planContacts(scene,raw,input,people,portrait,literal,tags){
    const details=new Map(),reserved=new Map();
    const events=matchContacts(contactEvents(scene,input,people,portrait));
    for(const e of events){
        const solo=materialized.has(e.kind)&&!e.target;
        const old=solo&&scene.interactions?.some(r=>sameProp(itemNames(scene,r),e.prop));
        if(solo&&!old){
            // Keep solo contact details in the editable pose. A later manual
            // pose replacement must not resurrect an old object or gesture.
            const slots=[slot(e.actor,e.side)];
            if(!usable(scene,e,slots,raw,input,portrait))continue;
            const match=eligibility(scene,e);
            if(!match)continue;
            if(!literal.get(e.actor)?.hands.some(([side,,prop])=>side===e.side&&sameProp(prop,e.prop))&&
                !fingerSurface.test(e.prop)&&!e.prop.startsWith('own ')&&['grip','palm'].includes(e.kind)){
                const role=scene.characters.find(r=>r.id===e.actor);
                if(!role.pose||!new RegExp('(?:'+e.side+' hand|both hands)').test(normalText(role.pose)))handMap(literal,[slot(e.actor,e.side,'hold',e.prop)]);
            }
            if(!literal.get(e.actor)?.hands.some(([side,,prop])=>side===e.side&&sameProp(prop,e.prop)))continue;
            const role=scene.characters.find(r=>r.id===e.actor);
            // Preserve the earlier left/right swap pass, including two occupied
            // hands. Only remove a directly contradicted empty hand or float.
            if(role.pose?.length<980&&!scene.interactions?.length){
                const changes=cleanFor(scene,e,slots,match.obj,true);
                if(changes)for(const apply of changes)apply();
            }
            supportDetail(e,literal,tags,details);
            continue;
        }
        const match=eligibility(scene,e);
        if(!match)continue;
        const {rel,hands}=describe(e,tags);
        if(!usable(scene,e,hands,raw,input,portrait))continue;
        if(hands.some(h=>h.mode&&(scene.characters.find(r=>r.id===h.actor)?.pose?.length||0)>1030))continue;
        const changes=cleanFor(scene,e,hands,match.obj);
        if(!changes)continue;
        for(const apply of changes)apply();
        scene.interactions??=[];
        if(match.index===-1)scene.interactions.push(rel);else scene.interactions[match.index]=rel;
        handMap(literal,hands);
        for(const h of hands){
            const list=reserved.get(h.actor)??[];
            list.push(h);reserved.set(h.actor,list);
        }
    }
    if(!input.drawingBrief?.omit&&!input.observations?.some(o=>['pose','props','composite'].includes(o.type)))plannedContact(scene,input,raw,portrait,tags);
    return {
        spec(id,rawSpec){
            const set=reserved.get(id);
            if(!set||!Array.isArray(rawSpec?.hands))return rawSpec;
            return {...rawSpec,hands:rawSpec.hands.filter(row=>!Array.isArray(row)||!set.some(h=>conflict(row[0],h.side)||h.prop&&sameProp(row[2],h.prop)))};
        },
        finish(role){
            const facts=details.get(role.id)??[];
            for(const f of facts){
                const cue=f.text,pose=role.pose||'';
                const relevant=normalText(pose).split(/[,;]/).some(s=>includesCue(s,hand(f.side))&&includesCue(s,f.prop));
                if(!relevant||includesCue(pose,cue)||protectedText.test(pose)||facts.filter(r=>r.text===cue).length>1)continue;
                const next=[pose,cue].filter(Boolean).join(', ');
                if(next.length>1200)continue;
                if(role.naiMotion?.pose===pose)role.naiMotion={...role.naiMotion,pose:next};
                role.pose=next;
            }
        }
    };
}
