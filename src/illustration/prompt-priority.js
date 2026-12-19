// Only newly planned, unchanged scene data is eligible for automatic fitting.
// A profile affects the writing and ordering of the scene, never the transport.
import {scenePlanKey} from '../scene-plan-state.js';
import {frameCues} from '../default-rendering.js';
import {measurePrompt,promptRoute} from './prompt-budget.js';
import {distributionHint} from './nai-distribution.js';

const recipes={
    openai:'Use a short establishing sentence, then complete subject clauses. Bind each contact and costume change to its owner. Put required wording in literal quotes only if the scene asks for writing.',
    gemini:'Anchor a single viewpoint. Keep one clause per numbered subject with distinguishing appearance, position and action together. Preserve image-to-subject assignments and explicitly name the visible change.',
    grok:'Lead with a brief action and the current holder. Use short active verbs, screen order and one depth cue per overlap. Omit repeated atmosphere.',
    qwen:'Use compact concrete phrases. Preserve count, framing, each identity, active hand, shared prop and exact garment colors before minor scenery. Give the last subject equal space.',
    seedream:'State the number and spatial order of subjects, then bind the action, silhouette, fabric and fasteners to each person. State one light source and the visible surface response once.',
    minimax:'Describe one frozen instant in clear subject-verb-object clauses. Put the decisive contact and each person’s identity early. Describe materials once on their actual object.',
    legacy:'Use very short visual phrases. Reserve space for all figures. No restatement of shot, lighting, appearance or gesture in other fields.',
    tags:'Use short independent English comma tags for a workflow text encoder. Place identity anchors, active pose and contact before detailing. Keep negative tags separate. Do not add weights or node names.',
    prose:'Write concise English clauses for a workflow text encoder. Keep positive composition and subject descriptions together. Keep exclusions only in negative fields. No node names or workflow syntax.',
    nai45:'Reserve shared positive space for the entire cast. Give each person a brief identity, visible costume and action. Put the subject count and shared environment in the base only.',
    nai5:'Use isolated character captions. Give each figure its own identity and current action, with common camera and spatial relationships in the base. No duplicated global costume cues.',
    nai:'Use short separate character captions and one shared base.'
};
export async function providerHint(config,template,kind){
    const {key,protocol}=promptRoute(config);
    const nai=protocol==='nai';
    const measured=nai?await distributionHint({...config,imageProtocol:'nai'},template,kind):'';
    const common='\nWrite for the selected image route. '+(recipes[key]||recipes.openai)+
        ' Keep every visible subject, unique prop, direction and contact state. Remove repetition before secondary background detail. Do not copy this instruction or any length target into scene fields.';
    if(nai)return measured+common;
    const fixed=String(template?.positiveTemplate??'').replaceAll('{{scene}}','');
    const budget=measurePrompt(config,fixed,false);
    if(!budget.limit)return common;
    // These are authoring targets. The complete formatted request including
    // references and any locked strings is measured independently below.
    const reserve=template?130:key==='legacy'?650:key==='qwen'?720:1000;
    const room=Math.max(0,budget.limit-budget.count-reserve);
    return common+' Aim for at most '+room+' '+(budget.estimated?'estimated tokens':'characters')+
        ' of combined scene descriptions per image after allowing for formatting. Keep the core facts even if this target is too small.';
}
const sensitive=/[\[\]{}()<>\\|"“”‘’「」『』:：\r\n;；!?。！？=]|(?:^|[\s,，])(?:not|no|without|never|except|avoid|instead|or|text|reads|caption|lettering|inscription|logo|sign|speech)(?:[\s,，]|$)|不要|没有|文字|招牌|字样|标语/iu;
const qualifier=/^(?:with|from|into|of|under|above|on|beside|along|that|while|and|but|over|at|in|which|whose|then|near|to|its|her|his|each|their)\s/i;
// Accept only self-contained generated lists. Compare whole phrases within
// one field of one subject. Never deduplicate across positive and negative.
export function distinctPhrases(s){
    if(typeof s!=='string'||s.length<95||sensitive.test(s)||/[.]/.test(s))return {value:s,removed:0};
    const chunks=s.split(/[,，]/).map(t=>t.trim()).filter(Boolean);
    if(chunks.length<4||chunks.some(t=>qualifier.test(t)||t.length>112))return {value:s,removed:0};
    const keep=[],seen=new Set();
    let removed=0;
    for(const text of chunks){
        const key=text.replace(/\s+/g,' ');
        // A repeated isolated word or number can carry rhythm or count.
        if(seen.has(key)&&key.length>=5&&!/\d|\b(?:pair|two|three|four|five|set of|both|another|second|third|alternating|repeated)\b/i.test(key))removed++;
        else {keep.push(text);seen.add(key);}
    }
    return {value:removed?keep.join(', '):s,removed};
}
export function sceneFingerprint(scene){
    const source=JSON.stringify([scenePlanKey(scene),scene.sceneStructure||null,!!scene.userDirected,
        (scene.characters||[]).map(r=>[r.archiveId||'',r.drawIdentity||null,!!r.appearanceChanged])]);
    let a=2166136261,b=5381;
    for(let i=0;i<source.length;i++){const u=source.charCodeAt(i);a=Math.imul(a^u,16777619);b=Math.imul(b,33)^u;}
    return source.length.toString(36)+'-'+(a>>>0).toString(36)+'-'+(b>>>0).toString(36);
}
export function planPriority(scene,config,input){
    if(!scene?.shot||typeof scene.base!=='string'||!Array.isArray(scene.characters)||input?.referenceDrawing?.reference||input?.selectedStyle?.reference||config?.referenceStyle)return scene;
    let duplicates=0;
    const tidy=(entry,k)=>{
        const result=distinctPhrases(entry[k]);
        if(result.removed){entry[k]=result.value;duplicates+=result.removed;}
    };
    // Only generated descriptive fields, before templates are inserted.
    // Pose and visibility carry temporal information; do not edit them.
    if(!scene.userDirected&&!input?.drawingBrief){
        tidy(scene,'base');
        for(const person of scene.characters){
            if(person.drawIdentity||person.identityOverride==='replace'||person.naiLook)continue;
            tidy(person,'positive');tidy(person,'outfit');
        }
    }
    const {key}=promptRoute(config);
    const length=scene.base.length+scene.characters.reduce((n,r)=>n+(r.outfit||'').length+(r.pose||'').length+(r.positive||'').length,0);
    const pressure=duplicates>0||length>1850||scene.base.length>650||scene.characters.some(r=>(r.outfit||'').length>420);
    if(pressure||['qwen','minimax','legacy','seedream'].includes(key)){
        scene.promptFit={version:1,key:sceneFingerprint(scene),pressure,duplicates};
    }
    return scene;
}
export function freshFit(scene){
    const m=scene?.promptFit;
    if(m?.version!==1||m.key!==sceneFingerprint(scene))return;
    return m;
}
export function orderFor(scene,config,style){
    if(style?.reference||!freshFit(scene)?.pressure)return '';
    return promptRoute(config).key;
}

// Build a shorter rendering instruction only when the full default text
// cannot fit. The scene, every subject, exclusions, captions, and reference
// mapping are required input. No user/artist content is cut to a character cap.
function compactFinish(plan,base,people){
    const c=frameCues(plan,base,people.map(p=>p.split(' Avoid for this subject: ')[0]),true);
    return [
        'Fine tinted lines, flat colors, broad cel shadows with selective soft painting. Keep the stated palette and proportions.',
        c.face&&!c.closed&&!c.coveredFace&&!c.back&&'Crisp upper lashes and layered irises.',
        c.hair&&'Layer thick hair locks with broken highlights.',
        c.skin&&(c.drySkin?'Preserve matte skin and its hue.':'Keep the original skin hue, local soft warmth and small broken highlights.'),
        c.garment&&'Curved tension folds, thin hems and deep overlaps.',
        /sheer|chiffon|gauze|薄纱/iu.test(c.wardrobe)&&'Let sheer layers transmit underlying color.',
        'Match reflections to each material.'
    ].filter(Boolean).join(' ');
}
export function fitDefaultText(config,scene,style,original,suffix='',images=false){
    const full=original+suffix;
    const baseResult={prompt:full,compact:false};
    const manualLegacy=config.minimaxLegacyFit===true&&promptRoute(config).key==='legacy';
    if(style||(!manualLegacy&&!freshFit(scene))||!scene.characters?.length||!measurePrompt(config,full,images).over)return baseResult;
    // Recognize only the internal default compiler's exact paragraph layout.
    // A reference block, embedded line break or unknown wrapper opts out.
    const blocks=original.split('\n\n'),n=scene.characters.length;
    if(![n+5,n+6].includes(blocks.length)||!blocks[0].includes('Azur Lane character splash art (2024 onward)')||
        !blocks[2].startsWith('Scene to illustrate: ')||!blocks.at(-1).startsWith('Exclude live-action photography')||
        (blocks.length===n+6&&!blocks.at(-2).startsWith('Scene exclusions: ')))return baseResult;
    const people=blocks.slice(3,3+n);
    if(!people.every((s,i)=>s.startsWith('Subject '+(i+1)+' in the scene. ')))return baseResult;
    if(!blocks[n+3].startsWith('Draw fine tapered outlines')||blocks.slice(0,n+3).some(t=>t.includes('\n')))return baseResult;
    if(!/^(?:Apply the style to the drawing only\.|Style only\.)/.test(blocks[1]))return baseResult;
    const end=blocks.slice(4+n);
    const brief=compactFinish(scene,blocks[2],people);
    const result=[blocks[0],blocks[2],...people,brief,...end].join('\n\n')+suffix;
    if(result.length<full.length&&!measurePrompt(config,result,images).over)return {prompt:result,compact:true};
    // At a very tight limit reduce only the fixed heading and finish. Even
    // here preserve the entire scene and the exact reference instructions.
    const terse=['2D anime, Azur Lane character splash art (2024 onward). Keep identity, gesture, colors and ornaments.',
        blocks[2],...people,'Tinted lines, broad cel shadows, selective soft paint. Match highlights to each visible material.',
        ...end].join('\n\n')+suffix;
    return terse.length<full.length&&!measurePrompt(config,terse,images).over?{prompt:terse,compact:true}:baseResult;
}
