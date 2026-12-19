import {readTerms,normalCue} from './illustration/nai-terms.js';
import {negativeDefaults} from './bai-defaults.js';
import {NAI_MODEL_IDS,naiModelFormat,naiRelayFormatHint} from './nai-relay.js';

const tones=['halftone','screentone','screen tone','halftones','screentones','monochrome','greyscale','grayscale','black and white'];
const divisions=['comic','comic page','comic panel','comic panels','manga','manga page','multiple views','multiple scenes','panels','panel borders','gutter','gutters','4koma','2koma','cut-in','border','frame','white border','black border','margins','sequence','full page comic'];
const reserved=new Set(['negative space','empty space','copy space']);
const names={panel:'单格漫画',sheet:'整页漫画',poster:'角色海报',scene:'剧情插图'};
export function editionSettings(v={}){
    return {filter:['original','smart','copy'].includes(v?.filter)?v.filter:'smart',
        canvas:['original','smart','fit'].includes(v?.canvas)?v.canvas:'smart',
        max:Number.isInteger(v?.max)&&v.max>=1&&v.max<=128?v.max:0,
        zoom:v?.zoom===true,relayPages:v?.relayPages===true};
}
export function naiTask(config,plan){
    const kind=plan?.naiEdition?.kind??config?.naiParameterContext?.kind;
    return kind==='sheet'?'sheet':kind==='comic'||kind==='panel'?'panel':kind==='poster'?'poster':'scene';
}
export function isFullFive(config){
    const id=config.baiPlan?.model||config.imageModel||config.naiModel;
    return (naiModelFormat(id)||naiRelayFormatHint(id)||config.naiModel)===NAI_MODEL_IDS[1]&&!/(?:curated|medium)/i.test(id);
}
export function editionGuide(config,kind){
    if(config.imageProtocol!=='nai')return '';
    const v5=isFullFive(config)||config.naiModel===NAI_MODEL_IDS[1]||/diffusion-5/.test(config.imageModel);
    const base=v5?'NAI V5. Use concise English tags plus one natural clause for ambiguous contact, spatial cause or camera direction. Keep position cues consistent with the order of subjects. Give each visible person a distinct character caption. On a page use only local panel coordinates, since the app projects them into the page.':
        'NAI V4.5. Spend the shared T5 space on visible facts. Use short English tags and compact relations. Reserve subject slots for the visible cast. Use the five-by-five placement grid where relevant.';
    const specific={
        scene:'Choose one instant from the supplied reply. Preserve owner, held object and the receiving hand. Frame the contact or expression first. Secondary light and scenery come last. Keep the next action off screen.',
        poster:'Design a character key visual with one strong silhouette. Balance one motif from this person with quiet space and foreground depth. Preserve chosen crop. For a full figure keep room beyond hair ornaments, weapon tips and footwear. Keep the heel post beneath its cup. Separate metal, sheer textile and satin by highlight shape. Keep designed negative space clear for later titles.',
        panel:'Describe only this instant, no typography or gutters. Depict only visible parts in inserts. Put power in the acting medium and in its environmental consequence when specified. Keep the setup pristine until contact. For a planted shoe insert choose a low, side-on detail including the forefoot outsole, heel post and the same support plane. At lift-off pull back to show the axis of ascent and the actual source of force below. Reserve quiet space close to the indicated sound source, clear of face, grip and planted shoe.',
        score:'Design the strongest page for the event, with a distinct reading path and one primary beat. Link adjacent frames by a gaze, held object or a changed landmark. Choose quiet panels deliberately. Vary geometry when the story asks for it. The application decides how to render each page.'
    };
    return '\n'+base+' '+specific[kind]+' Do not write artist names, quality presets, weighting syntax, production instructions or invisible archive history into generated tags.';
}

// Parse first and only rewrite whole, positively weighted, literal terms. Rebuild
// affected groups from their original delimiters. Reject unsupported syntax.
export function editNegative(raw,banned){
    const scan=readTerms(raw),removed=new Set();
    const skip={value:raw,removed:[],error:scan.error?.reason};
    if(scan.error||raw.includes('\\')||scan.cues.some(c=>c.verbatim)||raw.includes('|'))return skip;
    if(scan.cues.length>2400||scan.groups.length>400)return {...skip,error:'长负向已保留，请手动核对'};
    const nodes=[...scan.groups].sort((a,b)=>a.at-b.at);
    const remove=scan.cues.filter(c=>c.weight>0&&banned.has(c.key)&&!nodes.some(g=>g.factor<=0&&g.at<c.start&&g.end>=c.end));
    if(!remove.length)return skip;
    const hits=new Set(remove);
    const pattern=/^[,\s，;；]*$/u;
    let bad=false;
    function walk(start,end){
        const parts=[];let cursor=start;
        for(const g of nodes){
            if(g.at<cursor||g.end>end)continue;
            parts.push({a:g.at,b:g.end,g});cursor=g.end;
        }
        for(const c of scan.cues)if(c.start>=start&&c.end<=end&&!parts.some(p=>p.g&&p.a<c.start&&p.b>=c.end))parts.push({a:c.start,b:c.end,c});
        parts.sort((a,b)=>a.a-b.a);cursor=start;
        const out=[];
        for(const {a,b,c,g} of parts){
            const gap=raw.slice(cursor,a);
            if(!pattern.test(gap)||cursor!==start&&!/[,，;；\r\n]/.test(gap))bad=true;
            cursor=b;
            if(c){
                if(hits.has(c))removed.add(c.key);
                else out.push(raw.slice(a,b));
            }else{
                const lo=a+g.span,hi=b-(g.kind==='::'?2:1);
                const inside=walk(lo,hi);
                if(inside)out.push(raw.slice(a,lo)+inside+raw.slice(hi,b));
            }
        }
        if(!pattern.test(raw.slice(cursor,end)))bad=true;
        return out.join(', ');
    }
    const value=walk(0,raw.length);
    const after=readTerms(value),signature=arr=>arr.map(c=>[c.value,c.weight]);
    if(bad||after.error||JSON.stringify(signature(after.cues))!==JSON.stringify(signature(scan.cues.filter(c=>!hits.has(c)))))
        return {...skip,error:'混合权重已保留，请手动核对'};
    return {value,removed:[...removed]};
}

export function conflicts(kind,ink,positive){
    const comic=kind==='panel'||kind==='sheet';
    const banned=new Set(comic?['comic','manga']:[]);
    if(comic&&ink)for(const k of tones)banned.add(k);
    if(kind==='sheet')for(const k of divisions)banned.add(k);
    if(comic||kind==='poster'||/\b(?:negative space|copy space)\b/i.test(positive))for(const k of reserved)banned.add(k);
    // A cropped insert can legitimately exclude a full body.
    if(kind==='poster'&&/\bfull[- ]body\b/i.test(positive))banned.add('full body');
    return banned;
}
export function finishEdition(config,plan,style,request){
    if(!config.naiStudio&&!plan.naiEdition&&!config.baiPlan)return;
    if(!style?.artist||plan.userDirected||config.naiReplay)return;
    const {body}=request,p=body.parameters,kind=naiTask(config,plan);
    const ink=plan.naiEdition?.ink??(/\b(?:screentone|monochrome|black and white)\b/i.test(body.input));
    const pref=editionSettings(config.naiStudio);
    const banned=conflicts(kind,ink,body.input),origin=p.negative_prompt;
    const edit=editNegative(origin,banned);
    const auto=(config.baiPlan?.autoNegative||config.baiPlan?.medium)&&config.baiPlan.artistId===style.artist.id&&
        style.artist.negative===negativeDefaults[config.baiPlan.model]&&origin.startsWith(style.artist.negative);
    const apply=edit.removed.length&&(pref.filter==='copy'||(pref.filter==='smart'&&auto));
    const notes=[],warnings=[];
    if(apply){
        p.negative_prompt=p.v4_negative_prompt.caption.base_caption=edit.value;
        notes.push('本次负向副本已移除 '+edit.removed.join('、'));
    }else if(edit.removed.length&&pref.filter!=='original')warnings.push('负向可能压制 '+edit.removed.join('、'));
    if(edit.error)warnings.push(edit.error);
    const pos=readTerms(body.input);
    const positives=pos.cues.filter(c=>c.weight>0);
    const n=pos.groups.filter(g=>g.kind==='::').length+p.characterPrompts.reduce((n,r)=>n+readTerms(r.prompt).groups.filter(g=>g.kind==='::').length,0);
    if(n>=8&&p.params_version===3)warnings.push('共 '+n+' 组数字权重，保留原值，可在同种子对照中试减');
    if(pos.error)warnings.push(pos.error.reason);
    if(positives.some(c=>c.key==='solo')&&positives.some(c=>/^[2-9]\d*\+?(girls|boys|others)$/.test(c.key)))warnings.push('单人词与多人数量同时存在');
    if(ink&&['panel','sheet'].includes(kind)&&positives.some(c=>['vivid colors','full color','colorful','vibrant colors'].includes(normalCue(c.key))))warnings.push('彩色画风与黑白漫画同时存在');
    if(p.characterPrompts.some(r=>readTerms(r.uc||'').cues.some(c=>banned.has(c.key))))warnings.push('人物负向可能影响构图，已保留人物原文');
    if(p.director_reference_images?.length>1)warnings.push('多张人物参考可能混合特征，请核对用途');
    if(config.naiParameterContext?.kind==='comic'){
        if(Number.isFinite(config.naiParameterContext.aspect)&&Math.abs(Math.log(p.width/p.height/config.naiParameterContext.aspect))>.32)warnings.push('当前画布与画格比例不同，可在漫画选项中按格适配');
        if(kind==='sheet')notes.push('整页一次绘制，按回图格线拆分');
    }
    if(config.imageProvider==='other'&&p.use_coords)notes.push('已保留坐标，请核对中转是否支持');
    request.naiEdition={kind,ink,label:names[kind],notes,warnings,changed:!!apply,limit:pref.max,
        ...(edit.removed.length&&pref.filter!=='original'?{original:origin,suggestion:edit.value,removed:edit.removed}:{})};
}

export function editionReview(card,entry,inputs){
    const info=entry.request.naiEdition;
    if(!info||entry.trial||!inputs.negative)return;
    const doc=card.ownerDocument,box=doc.createElement('div');
    box.className='studio-note avs-edition-note';
    const n=inputs.negative,p=entry.request.body.parameters;
    const detail=doc.createElement('p');
    const caption=()=>{
        const terms=info.suggestion===undefined?'':n.value===info.suggestion?'使用本图负向副本':n.value===info.original?'保留原负向':'已手动修改负向';
        detail.textContent=[info.label,p.width+'×'+p.height,terms,...info.notes.filter(s=>!s.startsWith('本次负向')),
            ...info.warnings.filter(s=>!s.startsWith('负向可能'))].filter(Boolean).join(' · ');
    };
    caption();n.addEventListener('input',caption);box.append(detail);
    if(info.suggestion!==undefined){
        const compare=doc.createElement('details'),label=doc.createElement('summary');
        label.textContent='对照负向词 · '+(info.removed||[]).join('、');
        compare.append(label);
        for(const [title,value] of [['原词',info.original],['本图建议',info.suggestion]]){
            const line=doc.createElement('p');line.textContent=title+'　'+(value||'空');line.style.overflowWrap='anywhere';compare.append(line);
        }
        box.append(compare);
        const button=doc.createElement('button');button.type='button';
        const update=()=>{
            const applied=n.value===info.suggestion;
            button.textContent=applied?'恢复本图原负向':'仅本图移除冲突词';
            button.disabled=!applied&&n.value!==info.original;
        };
        button.onclick=()=>{
            n.value=n.value===info.suggestion?info.original:info.suggestion;
            n.dispatchEvent(new doc.defaultView.Event('input',{bubbles:true}));update();
        };
        n.addEventListener('input',update);update();box.append(button);
    }
    n.parentNode.before(box);
}
export function editionCost(entries){
    const batch=entries.filter(e=>e.request?.naiEdition||e.connection?.naiStudio&&e.request?.body?.parameters?.v4_prompt);
    if(!batch.length)return '';
    const cap=Math.min(...batch.map(e=>e.request.naiEdition?.limit||editionSettings(e.connection?.naiStudio).max||Infinity));
    if(batch.length>cap)throw Error('本批需要 '+batch.length+' 次 NAI 出图，超过设置的 '+cap+' 次。请减少画格范围或调整上限。尚未提交。');
    let steps=0,refs=0,pixels=0;
    for(const e of batch){
        const p=e.request.body.parameters;
        steps+=p.steps;pixels+=p.width*p.height;
        refs+=p.director_reference_images?.length||p.director_reference_images_cached?.length||0;
    }
    return 'NAI 共 '+batch.length+' 次，'+steps+' 步，约 '+(pixels/1e6).toFixed(2)+' 百万像素，精确参考 '+refs+' 张次。费用依线路而定。';
}

// Compare against the outgoing body, never against the pre-adaptation form.
export function sizeReceipt(request,width,height){
    const p=request?.body?.parameters;
    if(!p?.v4_prompt||![width,height,p.width,p.height].every(n=>Number.isInteger(n)&&n>0))return;
    const expected=p.width+'×'+p.height,actual=width+'×'+height;
    const different=expected!==actual,ratio=width*height/(p.width*p.height);
    const warning=different?'NAI 请求 '+expected+'，收到 '+actual+(ratio<.36?'，可能是缩略图':'')+'。已保留回图，未自动重试。':'';
    return {expected,actual,different,warning};
}
