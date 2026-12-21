import {literalShapeField,legacyBodyKeys} from './body-shape.js';
// Reconcile independently generated fields once, between planning and rendering.
// Only whole, unweighted clauses are eligible. Never parse a saved request as a
// new plan. The receipt stores category names and a fingerprint, no source text.
import {normalText} from './nai-vocabulary.js';
import {sceneFingerprint} from './prompt-priority.js';
const edits=new WeakMap();
export function recordFix(scene,code){
    if(!edits.has(scene))edits.set(scene,new Set());
    edits.get(scene).add(code);
}
export function sealChecks(scene){
    const values=edits.get(scene);
    if(values?.size){
        scene.frameCheck={version:1,key:sceneFingerprint(scene),fixes:[...values]};
        edits.delete(scene);
    }
    return scene;
}
export function provenFixes(scene){
    const mark=scene?.frameCheck;
    return mark?.version===1&&Array.isArray(mark.fixes)&&mark.key===sceneFingerprint(scene)?mark.fixes.slice():[];
}
const protectedField=/[\[\]{}<>()\\|\n"“”「」『』]|::|(?:^|[\s,，])(?:text|caption|inscription|reads|lettering|logo|sign|dialogue|reflection|flashback|before|later|afterward|instead|except|without|never|avoid|not|no|or)(?:\b|$)|引号|不要|并非|没有|而非|文字|字样|台词|镜中|倒影/iu;
const clean=v=>normalText(v).replace(/[.。]$/,'');
const skipScene=(config,input)=>!!(config?.referenceStyle||config?.referenceDrawing?.reference||input?.selectedStyle?.reference||
    input?.referenceDrawing?.reference||input?.cardCanon||input?.observations?.some(x=>x.type==='composite'||x.type==='style'));
const split=text=>text.split(/[,，;；]/).map(v=>v.trim());
const color=/^(?:black|silver|white|silver white|blue|red|pink|violet|purple|green|brown|gray|grey|orange|blonde?|gold|golden|amber|teal|aqua|turquoise|yellow|crimson) (hair|eyes)$/;
// Require a two-way exchange of TWO independent traits. A single different
// color can describe a deliberate change or light and is not enough.
export function reconcileLooks(scene,profiles,input,config){
    if(!scene.shot||profiles.size<2||skipScene(config,input)||scene.userDirected||input?.drawingBrief||
        /异色|挑染|双色|美瞳|假发|改变|互换|染发|染成|发色|瞳色|变色|变身|伪装|头发|眼睛|[发髮眸瞳]色|[黑白银红蓝绿金紫褐棕灰粉橙]色?[发髮眸瞳]|\b(?:eyes?|hair|wig|dyed|contacts?|disguise|swap)\b/i.test([scene.sourceQuote,input?.selectedReply,input?.requestedFocus,input?.lockedArtistPrompt?.positiveTemplate].join(' ')))return;
    const candidates=[];
    for(const [r,report] of profiles){
        if(report.prior||!r.archiveId||r.appearanceChange||r.appearanceChanged||r.identityOverride||
            protectedField.test(r.positive)||/\b(?:streaks?|highlights?|gradient|multicolored|heterochromia|ombre|two tone|wig|lenses)\b/i.test(r.positive))continue;
        const terms=split(r.positive);
        const keys=['hair','eyes'].map((kind,i)=>{
            const rows=report.rows.filter(x=>x.key===(i?'虹膜与瞳孔':'发色发质'));
            if(rows.length!==1||rows[0].human||rows[0].reason!=='已有不同描述')return;
            const row=rows[0];
            if(/或|渐变|挑染|异色|双色|不明|未知|混合|疑似|可能|染发/.test(row.source))return;
            const match=x=>clean(x).match(color)?.[1]===kind;
            const desired=row.tags.filter(match),found=terms.filter(match);
            if(found.length!==1||desired.length!==1||clean(found[0])===clean(desired[0]))return;
            return {row,old:clean(found[0]),next:desired[0],index:terms.indexOf(found[0])};
        });
        if(keys.every(Boolean))candidates.push({r,terms,keys});
    }
    swapPairs(scene,candidates,'identity');
}
function swapPairs(scene,candidates,kind){
    const partners=a=>candidates.filter(b=>a!==b&&a.keys.length===b.keys.length&&a.keys.every((k,i)=>k.old===clean(b.keys[i].next)&&clean(k.next)===b.keys[i].old));
    for(const a of candidates){
        const matches=partners(a),b=matches[0];
        if(matches.length!==1||partners(b).length!==1||candidates.indexOf(a)>candidates.indexOf(b))continue;
        const changes=[a,b].map(obj=>{
            const parts=[...obj.terms];
            for(const k of obj.keys)parts[k.index]=k.next;
            return parts.join(', ');
        });
        if(changes.some(t=>t.length>1300))continue;
        for(const [i,obj] of [a,b].entries()){
            obj.r.positive=changes[i];
            for(const k of obj.keys){
                k.row.added.push(k.next);k.row.reason='';if(kind==='figure')k.row.corrected=true;
            }
        }
        recordFix(scene,kind);
    }
}
// Remove only stand-alone generated clauses contradicted by framing or
// explicitly covered anatomy. Unsupported prose stays available for review.
export function reconcileVisibility(scene,profiles,input,config){
    if(skipScene(config,input)||scene.userDirected||input.drawingBrief||
        /镜中|倒影|多视图|\b(?:mirror|reflection|multiple views)\b/i.test(scene.base))return;
    const protect=[input.requestedFocus,input.lockedArtistPrompt?.positiveTemplate,input.design?.brief,
        input.posterDirections,scene.sourceQuote].map(clean).join(' ');
    const hidden=new Set(['被遮挡','背面不可见','轮廓被遮挡','镜头外','本镜头不展示']);
    for(const [r,report] of profiles){
        if(!r.positive||r.appearanceChanged||r.identityOverride||protectedField.test(r.positive))continue;
        const parts=split(r.positive);
        const visible=parts.filter(part=>{
            const key=literalShapeField(clean(part));
            if(!key||protect.includes(clean(part)))return true;
            const rows=report.rows.filter(x=>(legacyBodyKeys[x.key]||x.key)===key);
            return !rows.length||!rows.every(row=>hidden.has(row.reason));
        });
        if(visible.length<parts.length&&visible.some(Boolean)){
            r.positive=visible.join(', ');recordFix(scene,'crop');
        }
    }
}
// A repeated silhouette is valid. Require a unique, reciprocal exchange on
// at least two independent axes. Leave ambiguous or weighted text for review.
const shapeAxes=[
    ['整体身形与体态',/^(?:hourglass|pear shaped) figure$/],
    ['胸型与大小',/^(?:teardrop shaped|rounded) bust$/],
    ['臀胯与身体曲线',/^(?:inverted heart shaped|rounded) hips$/]
];
export function reconcileFigures(scene,profiles,input,config){
    if(!scene.shot||profiles.size<2||skipScene(config,input)||scene.userDirected||input?.drawingBrief||
        /变身|交换|互换|伪装|改变|体型|身形|梨型|沙漏|腰|胸|臀|胯|\b(?:figure|silhouette|disguise|swap|bust|hips?|waist|body type)\b/i
            .test([scene.sourceQuote,input?.selectedReply,input?.requestedFocus,input?.lockedArtistPrompt?.positiveTemplate,scene.base].join(' ')))return;
    const candidates=[];
    for(const [r,report] of profiles){
        if(report.prior||!r.archiveId||r.appearanceChange||r.appearanceChanged||r.identityOverride||
            protectedField.test(r.positive)||/\b(?:hips?|bust|figure)\b/i.test(r.outfit))continue;
        const terms=split(r.positive);
        const keys=[];
        for(const [field,pattern] of shapeAxes){
            const rows=report.rows.filter(row=>row.key===field);
            const row=rows[0];
            if(rows.length!==1||row.human||row.reason!=='已有不同描述'||row.tags.length!==1||!pattern.test(clean(row.tags[0])))continue;
            const found=terms.filter(v=>pattern.test(clean(v)));
            if(found.length!==1||clean(found[0])===clean(row.tags[0]))continue;
            keys.push({row,old:clean(found[0]),next:row.tags[0],index:terms.indexOf(found[0])});
        }
        if(keys.length>=2)candidates.push({r,terms,keys});
    }
    swapPairs(scene,candidates,'figure');
}
const distances=[
    ['full',/^(?:full (?:body|length|figure)(?: shot| view| portrait)?|head to toe|whole body|全身(?:像|照|立绘|入镜)?)$/],
    ['upper',/^(?:upper body|waist up(?: portrait)?|half body|bust shot|半身|上半身)$/],
    ['head',/^(?:headshot|head and shoulders(?: portrait)?|头像|头肩特写)$/],
    ['face',/^(?:face only|fac(?:e|ial) close ?up|只画脸|面部特写|脸部特写)$/],
    ['eye',/^(?:eyes? close ?up|眼部特写)$/],
    ['hand',/^(?:hands? close ?up|close ?up of (?:the )?hands?|手部特写)$/],
    ['foot',/^(?:feet close ?up|foot close ?up|足部特写|脚部特写)$/],
    ['wide',/^(?:wide shot|very wide shot|panoramic view|全景|远景)$/]
];
const angles=[
    ['high',/^(?:high angle(?: shot)?|from above|俯拍)$/],
    ['overhead',/^(?:overhead(?: view)?|top down(?: view)?|垂直俯拍)$/],
    ['low',/^(?:low angle(?: shot)?|from below|仰拍)$/],
    ['level',/^(?:eye level(?: view)?|平视)$/]
];
const classify=(s,groups)=>groups.find(([,re])=>re.test(clean(s)))?.[0];
function unique(text,groups){
    if(!text||protectedField.test(text))return;
    const hits=new Set(split(text).map(v=>classify(v,groups)).filter(Boolean));
    return hits.size===1?[...hits][0]:undefined;
}
const cut=/^(?:cropped (?:feet|legs|head|shoes)|(?:feet|foot|head|legs?|shoes?) (?:cropped|cut off|out of (?:the )?frame)|裁掉双脚|脚部出框)$/;
const shoes=/^(?:(?:black|white|red|blue|brown|green|silver|leather|high heeled|knee high|ankle) ){0,3}(?:high heels|heels|boots|sneakers|shoes|sandals|loafers|stockings|socks|tights|高跟鞋|长靴|短靴)$/;
const whole=/^(?:both feet visible|feet (?:in frame|visible)|head and feet visible|full silhouette in frame|双脚入镜)$/;
function outside(key,t){
    if(!key)return false;
    const other=classify(t,distances);
    if(other&&other!==key){
        if([other,key].includes('wide')&&[other,key].includes('full'))return false;
        if([other,key].every(k=>k==='face'||k==='eye'))return false;
        return true;
    }
    if(key==='full')return cut.test(t)||/^(?:close up|extreme close up|cropped at (?:the )?waist|大头照)$/.test(t);
    if(['upper','head','eye','face'].includes(key)&&(whole.test(t)||shoes.test(t)))return true;
    return false;
}
function position(text,scene,owner){
    let local=owner,t=text;
    const pref=t.match(/^(?:subject |figure |character |人物 ?|p)([1-9]\d?)\s*(?:is |stands |sits )?(.+)$/);
    if(pref){
        const id='p'+pref[1];
        // Never confuse a shuffled internal ID with a visible subject number.
        local=t.startsWith('p')?scene.characters.find(r=>r.id===id):scene.characters[+pref[1]-1];
        if(local?.id!==id)return false;
        t=pref[2];
    }
    if(!local)return false;
    const side=t.match(/^(?:(?:on|at|to) (?:the )?(?:screen |frame )?|(?:screen|frame) )(left|right|center)(?: side)?(?: of (?:the )?frame)?$/)?.[1]||
        ({__proto__:null,画面左侧:'left',画面右侧:'right',画面中央:'center'})[t];
    const depth=t.match(/^(?:in (?:the )?)?(foreground|background|midground)$/)?.[1]||
        ({__proto__:null,前景:'foreground',中景:'midground',后景:'background'})[t];
    return !!(side&&['left','center','right'].includes(local.side)&&side!==local.side||
        depth&&['foreground','midground','background'].includes(local.depth)&&depth!==local.depth);
}
const woman=r=>/\b(?:woman|girl|female|1girl)\b|女性|女子/i.test(r.positive);
const man=r=>/\b(?:man|boy|male|1boy)\b/i.test(r.positive);
const single=/^(?:solo|single character|one (?:person|figure|character)|only one person|单人|单人画面)$/;
export function reconcileShot(scene,input={},config={}){
    if(!scene?.shot||!scene.characters?.length||skipScene(config,input))return;
    const roles=scene.characters,n=roles.length,shot=scene.shot;
    const wholeScene=[scene.base,shot.framing,shot.layout,scene.sourceQuote,input.requestedFocus].join(' ');
    if(/\b(?:split screen|collage|multiple views|mirror(?:ed)?|reflection|inset|triptych|background crowd|passersby)\b|镜中|倒影|多人围观|人群|分屏|拼贴|多视图/i.test(wholeScene))return;
    const locked=input.lockedArtistPrompt?.positiveTemplate||'';
    const cameraLocked=input.observations?.some(o=>['camera','composite'].includes(o.type));
    const crop=cameraLocked||unique(locked,distances)?undefined:unique(shot.framing,distances);
    const angle=cameraLocked||unique(locked,angles)?undefined:unique(shot.camera,angles);
    const forbidden=[input.requestedFocus,locked,input.drawingBrief?.scene,input.drawingBrief?.focus,input.posterDirections,
        input.design?.brief,...Object.values(input.design?.fields||{})].filter(Boolean).map(clean);
    const female=roles.every(r=>woman(r)&&!man(r));
    const canCount=n>1&&n<=9&&!/(?:\b\d+\s*(?:boys?|others?)\b|crowd|bystander|路人|群众)/i.test(wholeScene);
    const total=config.imageProtocol==='nai'||config.imageProtocol==='comfy'&&config.comfyPromptMode!=='prose'?n+'girls':n+' women';
    function change(v,r,field){
        const t=clean(v);
        if(!t||forbidden.some(value=>value.includes(t)))return;
        if(!r&&/^(?:no humans|no people|empty of people|无人空镜)$/.test(t)&&roles.some(x=>woman(x)||man(x)))return ['count',''];
        if(canCount&&single.test(t))return ['count',''];
        if(canCount&&female&&!r&&/^(?:1 ?girl|one (?:adult )?woman|one girl)$/.test(t)){
            return ['count',total];
        }
        if(!cameraLocked&&position(t,scene,r))return ['position',''];
        if(outside(crop,t))return ['crop',''];
        const a=classify(t,angles);
        if(angle&&a&&angle!==a&&![a,angle].every(x=>x==='high'||x==='overhead'))return ['angle',''];
        if(!r||field!=='positive')return;
        const stance=/^(?:sitting|standing|seated|kneeling|lying down|crouching)$/;
        if(stance.test(t)&&!protectedField.test(r.pose||'')){
            const set=new Set(split(r.pose||'').map(clean).filter(s=>stance.test(s)).map(s=>s==='seated'?'sitting':s));
            if(set.size===1&&!set.has(t==='seated'?'sitting':t))return ['pose',''];
        }
    }
    function revise(obj,key,r,backup){
        const s=obj?.[key];
        if(!s||protectedField.test(s.replace(/(?:^|[,，;；])\s*no (?:humans|people)\s*(?=[,，;；]|$)/gi,',')))return;
        const terms=split(s),updates=terms.map(v=>change(v,r,key));
        if(!updates.some(Boolean))return;
        const parts=terms.map((v,i)=>updates[i]?updates[i][1]:v).filter(Boolean);
        const value=parts.filter((s,i)=>!updates.some(v=>v?.[1]===s)||parts.indexOf(s)===i).join(', ')||backup;
        if(value===undefined||value.length>(r?(key==='outfit'?1600:key==='pose'?1200:1300):obj===shot?280:Math.max(1300,s.length)))return;
        obj[key]=value;
        for(const [code] of updates.filter(Boolean))recordFix(scene,code);
    }
    revise(scene,'base',null,n>1?n+' people':'one person');
    revise(shot,'layout',null,'');
    revise(shot,'focus',null,shot.framing);
    for(const role of roles){
        if(role.identityOverride==='replace'||role.drawIdentity)continue;
        revise(role,'positive',role);
        revise(role,'outfit',role,'');
        const before=role.pose;
        revise(role,'pose',role,'');
        if(before&&before!==role.pose&&role.naiMotion?.pose===before)role.naiMotion.pose=role.pose;
    }
    // Independent scene constraints can otherwise resurrect the same crop
    // or an obsolete location after the individual fields have been cleaned.
    if(scene.sceneStructure?.mustShow?.length){
        scene.sceneStructure.mustShow=scene.sceneStructure.mustShow.filter(s=>{
            const hit=!protectedField.test(s)&&change(s,null,'mustShow');
            if(!hit||hit[1])return true;
            recordFix(scene,hit[0]);return false;
        });
    }
}
