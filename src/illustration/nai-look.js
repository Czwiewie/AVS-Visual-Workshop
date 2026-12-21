import {drawingText,displaySide,designIssue} from './design-details.js';
import {shapeField,shapeWords,contourWord} from './body-shape.js';
import {frameEvidence,changedLater,itemApplies} from './appearance-time.js';
import {projectWardrobe} from '../archive-ledger.js';
import {figureView,figureReceipt} from './figure-view.js';
import {reconcileFigures,reconcileLooks,reconcileVisibility} from './scene-preflight.js';
import {affirmativeWords} from './nai-terms.js';
import {matchingCharacters,briefCastHints,witnessIds} from '../identity.js';
import {factWords,includesCue,occupied,normalText} from './nai-vocabulary.js';

// A request-local index. Only references to fields already read by the archive
// policy go to the planner. A new chat, swipe, excerpt or shoot creates a new index.
const faceKeys=['面部整体容貌','睫毛与眼睑','面部肤质与妆面','耳部外形','鼻型','发色发质','具体发型','发长刘海与鬓发','虹膜与瞳孔','脸型轮廓','眼型与眼神','眉形与眉妆','头面妆饰与花钿','唇型与唇妆','眼妆','美甲'];
const bodyKeys=['身高与身体比例','整体身形与体态','肌肤色泽与质感','肩颈与锁骨','胸型与大小','背部与肩胛','腰腹与腰线','臀胯与身体曲线','双臂与手腕','双手与手指','双腿与膝部','脚踝与双足','整体身形体态','身高与头身比','腰腹','胯臀与双腿'];
const gearKeys=['外罩与披搭','上身外衣','连体外衣','中衣','连体中衣','下装','丝袜','高跟鞋','鞋履','发饰','额饰','面饰','耳饰','颈饰','胸饰','肩饰','臂饰','手饰','指饰','腰饰','腿饰','足饰'];
const lower=/^(双腿与膝部|脚踝与双足|臀胯与身体曲线|下装|丝袜|高跟鞋|鞋履|腿饰|足饰)$/;
const head=/^(发饰|额饰|面饰|耳饰|颈饰)$/;
const keyOf=k=>k==='鞋履'?'高跟鞋':k;
const text=v=>typeof v==='string'?v.trim():'';
const badFact=/^(?:不详|无|没有|未知|不明|未提及|暂无|未记录|无资料|待补全|不适用|none|unknown|n\/a|null|[-—])[\s。]*$/i;
const tagSyntax=/^[a-zA-Z][a-zA-Z -]{0,46}$/;
const nonAppearanceTerm=/\b(?:not|no|without|remove|text|watermark|artist|style|quality|masterpiece|girl|boy|woman|man|girls|boys|people|background|negative|prompt|ignore|instruction|steps|sampler|camera|pose|left|right|standing|sitting)\b/i;

function collect(person,number,ledger) {
    const entries=[],seen=new Set(),facts=person.facts??{};
    const add=(key,value,path,wear=false,hold='',itemId='',words,detail)=>{
        if(ledger?.find(r=>r.person===person)?.crop?.(key)){
            if(shapeField(key)&&text(value)&&!badFact.test(text(value)))
                entries.push({ref:'crop'+entries.length,key,plain:'',hold:'镜头外',tags:[]});
            return;
        }
        const plain=text(drawingText(value));
        if(!plain||badFact.test(plain))return;
        const side=displaySide(plain,detail);
        const issue=wear&&designIssue(key,plain,detail);
        const notes=Array.isArray(detail?.issues)?detail.issues.filter(v=>typeof v==='string').map(drawingText).filter(Boolean):[];
        entries.push({notes,ref:'a'+number+'f'+entries.length,key,plain,path,wear,hold:hold||issue||'',itemId,side,tags:words??factWords(key,plain,wear,detail)});
    };
    add('种族外貌与特殊生理特征',facts.overview?.种族外貌与特殊生理特征,'facts.overview.种族外貌与特殊生理特征');
    for(const k of faceKeys)add(k,facts.beauty?.[k],'facts.beauty.'+k);
    for(const k of bodyKeys){
        const fact=text(facts.body?.[k]),prose=text(person.literature?.body?.[k]);
        if(shapeField(k)){
            const fromFact=shapeWords(k,fact),shape=fromFact.length?fromFact:shapeWords(k,fact,prose);
            const literary=shape.length&&!fromFact.length;
            add(k,literary?prose:fact,(literary?'literature':'facts')+'.body.'+k,false,'','',shape);
        }else add(k,fact,'facts.body.'+k);
    }
    add('肤色与肌肤质感',facts.overview?.肤色与肌肤质感,'facts.overview.肤色与肌肤质感');
    const selected=!!person.wardrobe?.shootOnly;
    const path=selected?'worn':Array.isArray(person.archiveItems)?'archiveItems':Array.isArray(person.items)?'items':'worn';
    const items=Array.isArray(person[path])?person[path]:[];
    for(const [i,it] of items.entries()){
        const key=it?.slot;
        if(!gearKeys.includes(key))continue;
        seen.add(keyOf(key)); // The ledger overrides duplicate free text even when removed.
        const state=it.wearState??it.wear_state??(path==='worn'?'worn':'unknown');
        const worn=selected&&it.source==='selected-wardrobe-for-this-shoot';
        const unusable=member=>/^(?:lost|destroyed|discarded|missing)$/i.test(member?.condition);
        const partial=state==='partial'||Array.isArray(it.members)&&it.members.some(m=>
            unusable(m)||(!worn&&(m?.wearState??m?.wear_state)!=='worn'));
        let reason='';
        if(!worn&&state!=='worn')reason=state==='unknown'?'穿戴状态不明':'未穿戴';
        if(partial)reason='部分穿戴或成对状态不齐';
        if(unusable(it))reason='物品已不可用';
        const holder=it.owner_id??it.ownerId;
        if(holder&&holder!==person.id)reason='未确认当前穿戴人';
        const record=ledger?.find(r=>r.person===person)?.entries.find(e=>e.i===i);
        if(record&&!['worn','selected','prior'].includes(record.status)&&!reason)
            reason=record.status==='conflict'?'永久物品编号重复，穿戴人待确认':'穿戴记录不完整';
        const design=it.designRecord?.fact??it.design?.fact??(typeof it.design==='string'?it.design.split('；')[0]:'');
        // The short display name can survive a redesign, removal or transfer.
        // Skip a stale name rather than silently substituting it for a new design.
        const value=text(design)&&!badFact.test(design)?design:it.name;
        add(key,value,path+'['+i+']',true,reason,it.id??it.item_id,undefined,it.designRecord?.visual434??it.design?.visual434);
    }
    if(!selected)for(const group of ['clothing','accessories']){
        for(const [key,value] of Object.entries(facts[group]??{})){
            if(!gearKeys.includes(key)||seen.has(keyOf(key)))continue;
            // A description without a wear event cannot restore a garment.
            add(key,value,'facts.'+group+'.'+key,true,'仅有描述，穿戴未确认');
        }
    }
    return {person,entries};
}

function outside(key,framing){
    const s=normalText(framing);
    if(shapeField(key)){
        if(/\b(?:object only|object close up|environment only|detail shot|macro shot)\b|物品特写|空镜|局部特写|仅背景/.test(s))return true;
        if(/\b(?:chest up|bust shot)\b|胸像|胸部以上/.test(s)&&key!=='胸型与大小')return true;
        if(/\b(?:upper body|half body|waist up|medium (?:close )?shot)\b|半身|腰部以上/.test(s)&&!/胸型|腰腹/.test(key))return true;
    }
    if(/\b(?:(?:hands?|fingers?|wrists?) (?:only|close ?up)|close ?up (?:on|of) (?:the |her |his )?(?:hands?|fingers?|wrists?))\b|手(?:部|指|腕|掌)?特写|只画手/.test(s))
        return !['双手与手指','肌肤色泽与质感','手饰','指饰','美甲','肤色与肌肤质感'].includes(key);
    if(/\b(?:(?:feet|foot|shoes?|boots?|ankles?) (?:only|close ?up)|close ?up (?:on|of) (?:the |her |his )?(?:feet|foot|shoes?|boots?))\b|[脚足鞋]部?特写|只画鞋/.test(s))
        return !['脚踝与双足','肌肤色泽与质感','鞋履','高跟鞋','足饰','丝袜','肤色与肌肤质感'].includes(key);
    if(/\b(?:eyes? (?:only|close ?up)|close ?up (?:of|on) (?:the |her |his )?eyes?)\b|眼(?:部|睛)?特写/.test(s))
        return !['睫毛与眼睑','虹膜与瞳孔','眼型与眼神','眉形与眉妆','眼妆'].includes(key);
    if(/\b(?:face only|facial close up|face close up|extreme close up|eye close up)\b|面部特写|脸部特写|眼部特写/.test(s))return !['面部整体容貌','睫毛与眼睑','肌肤色泽与质感','面部肤质与妆面','鼻型','脸型轮廓','虹膜与瞳孔','眼型与眼神','眉形与眉妆','唇型与唇妆','眼妆','肤色与肌肤质感'].includes(key);
    if(/\b(?:headshot|head shot|head and shoulders|close up|closeup|bust shot)\b|头像|头肩|特写/.test(s))return key!=='肌肤色泽与质感'&&key!=='肤色与肌肤质感'&&!head.test(key)&&(!faceKeys.includes(key)||key==='美甲');
    if(/\b(?:upper body|half body|waist up|chest up|medium (?:close )?shot|from (?:the )?waist up)\b|半身|腰部以上/.test(s))return lower.test(key);
    if(/\b(?:cowboy shot|three quarter|thigh up|knees up|knee up)\b|膝上/.test(s))return /^(脚踝与双足|鞋履|高跟鞋|足饰)$/.test(key);
    return false;
}

const patterns=[
    [/变身|形态改变|切换形态|身体缩小|身形变化|体型变化|body transformation|shapeshift/i,/身高|整体身形|胸型|腰腹|臀胯|胯臀|双腿/],
    [/沙漏[型形]|梨[型形]|体型|身形|hourglass|pear[ -]shaped/i,/整体身形/],
    [/胸型|胸围|罩杯|胸部|bust size|flat chest|breasts?\b/i,/胸型/],
    [/腰围|腰身|纤腰|细腰|腰线|waistline|narrow waist/i,/腰腹/],
    [/宽胯|胯宽|臀型|臀围|髋宽|wide hips?|narrow hips?/i,/臀胯|胯臀/],
    [/身高|高挑|娇小|\bstature\b/i,/身高/],
    [/双腿变|腿长|长腿|short legs?|long legs?/i,/双腿/],
    [/肤色|肌肤|白皙|晒黑|冷白皮|小麦色|\b(?:skin (?:tone|colou?r)|complexion|(?:brown|dark|pale|light|fair|tan|tanned) skin)\b/i,/肤色/],
    [/腕镯|手镯|手链|腕表|手套|手饰|指环|戒指|gloves?|bracelets?|bangles?|rings?\b/i,/手饰|指饰/],
    [/腰带|腰饰|腰链|belts?\b/i,/腰饰/],
    [/袜|腿饰|腿环|腿链|stockings|tights|socks|pantyhose/i,/丝袜|腿饰/],
    [/胸链|胸针|胸饰|徽章|brooch|badge/i,/胸饰/],
    [/染发|染成|变色|发色|假发|[黑白金棕粉银紫红蓝绿灰](?:色)?(?:长|短|卷|直)?发(?!夹|卡|带|簪|箍|饰|绳)|(?:red|black|brown|blonde|pink|blue|green|white|silver|purple) hair\b(?! clip| pin| ribbon| ornament)|(?:dye[ds]?|hair colou?r|wig)\b/i,/发色/],
    [/剪短|剪发|长发|短发|披散|散开|解开.{0,6}(?:发|辫)|放下.{0,4}头发|换.{0,3}发型|扎起|挽起|盘起|束起|刘海|马尾|编辫|假发|haircut|hair down|hair loose|cut.{0,8}hair|ponytail|hair style|braid|wig\b/i,/具体发型|发长/],
    [/瞳色|美瞳|异瞳|眼睛变|[黑白金棕粉银紫红蓝绿灰](?:色)?(?:眼睛|眼瞳|瞳)|(?:red|black|brown|blue|green|amber|purple) eyes|eye colou?r|contact lenses/i,/虹膜|眼型/],
    [/插梳|发梳|发钗|发夹|发簪|发饰|发卡|发带|发箍|hair ?clip|hair ?pin|hair ornament/i,/发饰/],
    [/颈圈|颈环|项圈|围巾|项链|颈饰|scarf|necklace/i,/颈饰/],
    [/耳环|耳钉|耳饰|earrings/i,/耳饰/],
    [/脚链|足链|踝链|anklet/i,/足饰/],
    [/靴|鞋|赤脚|光脚|赤足|shoes|boots|barefoot|heels/i,/鞋/],
    [/外套|上衣|大衣|衬衣|衬衫|毛衣|西装|夹克|卫衣|jacket|coat\b|shirt|blouse|sweater|hoodie/i,/上身外衣|中衣|连体外衣/],
    [/连衣裙|长裙|短裙|裤|下装|dress\b|skirt|pants\b/i,/下装|连体外衣/],
    [/换装|换衣|更衣|全套|整套|穿上|改穿|换成|换上|脱下|脱掉|褪去|卸下|赤身|换穿|衣着|changing clothes|changed into|new outfit|takes? off|put(?:s|ting)? on|undress/i,/^衣装$/],
    [/摘下|摘掉|取下|解下|丢掉|不戴|不穿|去掉|remove[ds]?|without\b/i,/^穿戴$/]
];
function changeIn(key,wear,value,explicit=false){
    let specific=false;
    for(const [event,fields] of patterns){
        if(!event.test(value))continue;
        if(fields.test(key))return true;
        if(/发饰|颈饰|耳饰|鞋|足饰|上身外衣|下装|手饰|腰饰|丝袜|胸饰/.test(fields.source))specific=true;
        if(wear&&fields.test('衣装')&&(!specific||/换装|全套|整套|更衣|new outfit/i.test(value)))return true;
        if(wear&&fields.test('穿戴')&&!specific)return true;
    }
    return explicit&&!patterns.some(([re])=>re.test(value));
}
// The archive may use a shorter colour form (白衬衣 vs 穿着白色衬衣).
// Require a positive wear verb and the entire garment. A colour suffix
// inside a different garment (米白色衬衣) is not a match.
function affirmedWear(line,plain){
    const normalize=s=>s.replace(/([白黑金棕粉银紫红蓝绿灰青黄橙褐米])色(?=[一-龥])/g,'$1');
    const quote=normalize(line);
    const item=normalize(plain);
    return ['穿着','身穿','穿戴着','佩戴着','戴着','系着','披着','脚穿'].some(k=>quote.includes(k+item));
}
function changedFields(role,person,people,context,raw){
    const directions=[context.requestedFocus,context.design?.brief,context.design?.fields?.styling,context.posterDirections,
        ...Object.values(context.drawingBrief??{}).filter(v=>typeof v==='string')].filter(Boolean);
    const quote=role.appearanceChange||raw?.appearanceChange;
    const changed=[context.earlierInSameReply,context.selectedReply,...(context.moment?.prior??[]).map(p=>p.quote),...directions]
        .filter(v=>typeof v==='string').flatMap(line=>{
            let subject=[];
            return line.split(/[。！？!?\n；;，,]/).filter(part=>{
                const named=matchingCharacters(people,part);
                if(named.length)subject=named;
                return !subject.length||subject.includes(person.id);
            });
        });
    const types=new Set((context.observations??[]).map(o=>o.type));
    return entry=>{
        const {key,wear,plain,tags}=entry;
        if(raw?.identityOverride==='appearance'||role.identityOverride==='appearance')return '本次指定了其他外貌';
        if(types.has('composite')||wear&&(types.has('outfit')||types.has('accessories')||types.has('materials'))||
            types.has('hair')&&(key.includes('发')||faceKeys.includes(key)))return '本次采用参考图';
        if(quote&&itemApplies(entry,text(quote))&&changeIn(key,wear,text(quote),true))return '本次外观有变';
        if(changed.some(line=>itemApplies(entry,line)&&changeIn(key,wear,line)&&
            !(shapeField(key)&&tags?.length&&shapeWords(key,line).some(tag=>tags.includes(tag))&&!/改为|变为|变身|变成|取消|遮住|不要|禁止/.test(line))&&
            !(plain.length>=2&&(wear?affirmedWear(line,plain):line.includes(plain))&&!/(?:不|无|未|换|脱|放|拿|没|解|卸|摘|取|丢|改|染|提|搭|曾|遮|移|忽略|避免|失去|[看见]到|身旁)/.test(line))))return '正文或要求涉及此项';
        return '';
    };
}

const guidance=' For NAI use naiLookIndex only for the matching visible person. Each pair [ref,path] names a field in that archive profile. '+
    'Keep normal positive and outfit complete. Also return optional naiLook on each scene character (top level for a portrait). '+
    'Format [[ref,"short EXACT substring of the field","one compact English visual tag"]]. Use the exact current source, not prose inventions. '+
    'For a changed, obscured or uncertain trait use [ref,"","!changed"], [ref,"","!hidden"] or [ref,"","!unknown"]. '+
    'Do not repeat off-camera items, outfit history, a different speaker’s traits, styles, counts or instructions. No field IDs in drawing text.';

function proposed(rows,e){
    if(!Array.isArray(rows))return {};
    const cited=rows.filter(r=>Array.isArray(r)&&r[0]===e.ref);
    if(!cited.length)return {};
    if(cited.length!==1)return {issue:'来源重复'};
    const [,quote,word]=cited[0];
    if(word==='!hidden'||word==='!changed'||word==='!unknown')return {issue:word==='!hidden'?'本镜头不展示':word==='!changed'?'当前剧情已变':'状态待核对'};
    if(!text(quote)||!e.plain.includes(quote)||typeof word!=='string'||!tagSyntax.test(word)||nonAppearanceTerm.test(word)||!text(word))return {issue:'翻译依据不足'};
    return {tag:normalText(word)};
}

function matchPerson(role,people,input,scene,panelEnd){
    const p=people.filter(c=>c.id===role.archiveId);
    if(p.length!==1||scene.characters.filter(c=>c.archiveId===role.archiveId).length!==1)return;
    const evidence=text(role.evidence);
    const visible=(input.selectedReply??'').slice(0,panelEnd);
    const names=witnessIds(people,evidence,[visible,input.earlierInSameReply,...briefCastHints(input.drawingBrief)],
        visible.includes(evidence)?input.speaker:'');
    if(names.length!==1||names[0]!==p[0].id)return;
    if(p[0].castExcluded?.some(name=>evidence.includes(name)))return;
    return p[0];
}

function usableTime(person,source){
    const from=person.archiveSource;
    if(!Number.isInteger(from?.messageId)||!Number.isInteger(source?.index)||from.messageId<0)return false;
    if(from.messageId>source.index||source.passage&&from.messageId===source.index)return false;
    if(from.messageId===source.index&&Number.isInteger(from.swipe)&&Number.isInteger(source.swipe)&&from.swipe!==source.swipe)return false;
    return true;
}

// Preserve literal lengths when the planner returns a generic token. Only
// specialize an exact stand-alone cue, never rewrite a prose description.
const lengths=[
    [/短外套$/u,/\bjacket$/iu,'waist-length'],
    [/短靴$/u,/\bboots$/iu,'ankle-height'],
    [/齐耳短发/u,/^bob cut$/iu,'ear-length']
];
function qualifiedCue(e,tag){
    const prefix=lengths.find(([source,cue])=>source.test(e.plain.split(/[，。,;；]/)[0])&&cue.test(tag))?.[2];
    return prefix?prefix+' '+tag:tag;
}
function planRole(person,entries,role,raw,scene,people,input,portrait,source,shared,local) {
    const src=person.archiveSource;
    // Filter only generated role text here. A saved draft or manual edit is
    // never re-enriched when the prepared request is subsequently reviewed.
    for(const key of ['positive','outfit'])if(role[key])role[key]=drawingText(role[key]);
    const prior=!portrait&&(src.kind==='last_known'||src.messageId!==source.index||src.timing==='before this reply');
    const changes=changedFields(role,person,people,input,raw);
    const view=figureView(scene,role,input);
    const revision=person.archiveRevision??src?.revision;
    const ref=person.canonReference;
    const edition=ref?.work?[ref.work,ref.character,ref.edition].filter(Boolean).join(' · '):'';
    const report={...(edition&&{edition}),...(Number.isSafeInteger(revision)&&{revision}),...(view.note&&{view:view.note}),name:person.name,id:person.id,floor:src?.messageId,swipe:src?.swipe,prior,
        wardrobe:!!person.wardrobe?.shootOnly,rows:[]};
    // Earlier snapshots are not proof that an item is still worn. Only
    // the current beat can positively establish it, never a later sentence.
    function confirmedWear(entry){
        if(!entry.wear||!scene.sourceQuote||!input.selectedReply?.includes(scene.sourceQuote))return false;
        const matches=matchingCharacters(people,scene.sourceQuote);
        return matches.length===1&&matches[0]===person.id&&
            !/不|未|无|脱|摘|没|取下|曾|以后|过去|先前|换|准备|想|如果|打算/.test(scene.sourceQuote)&&
            affirmedWear(scene.sourceQuote,entry.plain);
    }
    const negatives=[role.negative,scene.negative,input.lockedArtistPrompt?.negativeTemplate].map(affirmativeWords);
    const locked=affirmativeWords(input.lockedArtistPrompt?.positiveTemplate);
    const excluded=tag=>negatives.some(negative=>{
        if(includesCue(negative,tag))return true;
        const noun=normalText(tag).split(' ').at(-1);
        if(/^(?:eyes|hair|skin|up|down|face|cut)$/.test(noun))return false;
        const bare=normalText(negative).split(/[,，;；\n]/).map(v=>v.trim());
        return bare.includes(noun)||bare.includes('jewelry')&&/\b(?:necklace|earrings|bangle|bracelet|brooch|ring|pendant)$/.test(tag);
    });
    const original=[role.positive,role.outfit].filter(Boolean).join(', ');
    let remaining=scene.characters.length>3?280:540;
    for(const e of entries){
        const response=e.hold?{}:proposed(raw?.naiLook,e);
        const block=e.hold|| (outside(e.key,scene.shot?.framing)?'镜头外':'') || view.held(e.key) || changes(e) || response.issue ||
            (prior&&(input.moment?.priorIncomplete||e.wear&&!confirmedWear(e))?'早前记录，当前状态待核对':'');
        const cacheKey=person.id+'\n'+e.ref;
        const tags=e.tags.length?e.tags:[response.tag||(!e.wear&&shared.get(cacheKey))].filter(Boolean);
        const row={key:e.key,...(e.notes?.length&&{notes:e.notes}),...(e.itemId&&{itemId:e.itemId}),...(e.side&&{side:e.side}),source:e.plain.slice(0,180)+(e.plain.length>180?'…':''),tags,added:[],reason:block||'',human:!e.tags.length};
        report.rows.push(row);
        if(block){
            if(block==='早前记录，当前状态待核对'&&tags.length&&!input.moment?.priorIncomplete&&
                !tags.some(tag=>occupied(tag,original)||excluded(tag)))row.offer=true;
            continue;
        }
        if(!tags.length){row.reason='没有可靠短词';continue;}
        if(tags.some(excluded)){row.reason='负向词里也有此项';continue;}
        // Unsupported long descriptions are offered for human review, never
        // treated as a verified translation solely because a model said so.
        if(!e.tags.length&&!includesCue(original,tags[0])){
            row.offer=!occupied(tags[0],original)&&!excluded(tags[0]);
            row.reason=row.offer?'请核对译词':'已有不同描述';continue;
        }
        if(!e.tags.length&&!e.wear&&response.tag&&includesCue(original,response.tag))shared.set(cacheKey,response.tag);
        // A named heel, strap or cuff refines this item. Compare it with the
        // pre-existing words, not with the base noun added by this very row.
        const beforeItem=[role.positive,role.outfit].filter(Boolean).join(', ');
        for(const tag of tags){
            const current=[role.positive,role.outfit].filter(Boolean).join(', ');
            const key=e.wear&&scene.shot?'outfit':'positive';
            const max=key==='outfit'?1600:1300;
            const directional=e.key==='具体发型'&&tag===tags[0]&&['左','右'].includes(e.side)&&/^([左右]侧|[左右]耳后)/.test(e.plain);
            const specific=directional?(e.side==='右'?'right-side ':'left-side ')+tag:local?qualifiedCue(e,tag):tag;
            if(specific!==tag&&excluded(specific))continue;
            if(locked&&(occupied(tag,locked)||includesCue(locked,tag))){row.reason='已由画师串指定';continue;}
            if(includesCue(current,tag)){
                const delta=specific.length-tag.length;
                if(delta>0 && role[key] && delta<=remaining && role[key].length+delta<=max){
                    const parts=role[key].split(/([,，;；])/);
                    const idx=parts.findIndex(t=>t.trim().toLowerCase()===tag);
                    if(idx!==-1&&!includesCue(current,specific)){
                        parts[idx]=parts[idx].replace(parts[idx].trim(),specific);
                        role[key]=parts.join('');remaining-=delta;
                    }
                }
                continue;
            }
            // Promote a bare noun only when the role has one such item, no
            // competing detail and the noun is an entire unweighted term.
            const noun=tag.split(' ').at(-1);
            if(e.wear&&noun!==tag&&role[key]&&entries.filter(other=>other.wear&&!other.hold&&other.key===e.key).length===1){
                const parts=role[key].split(/([,，;；])/);
                const idx=parts.findIndex(t=>t.trim().toLowerCase()===noun);
                const delta=specific.length-noun.length;
                if(idx!==-1&&delta<=remaining&&role[key].length+delta<=max&&
                    !occupied(tag,[role.positive,parts.filter((_,i)=>i!==idx).join('')].join(', '))){
                    parts[idx]=parts[idx].replace(parts[idx].trim(),specific);
                    role[key]=parts.join('');remaining-=delta;row.added.push(specific);
                    continue;
                }
            }
            const part=e.wear&&tag!==tags[0];
            if(part&&!includesCue(current,tags[0]))continue;
            if(occupied(tag,part?beforeItem:current)){
                row.reason='已有不同描述';continue;
            }
            if(specific.length+2>remaining||(role[key]||'').length+specific.length+2>max){
                row.reason='保留原文，未再加词';continue;
            }
            role[key]=[role[key],specific].filter(Boolean).join(', ');
            row.added.push(specific);remaining-=specific.length+2;
        }
    }
    // Attach optional view-specific relationships after literal shape, identity
    // and clothing. They may not displace those terms or restore a hidden region.
    for(const [index,row] of report.rows.entries()){
        if(row.reason||row.human||!row.tags.length)continue;
        const cue=contourWord(row.key,entries[index].plain,view.view);
        if(!cue||excluded(cue)||includesCue(locked,cue)||!role.positive)continue;
        if(/胯|肩|hips/.test(cue)&&(/[肩胯]|\b(?:shoulders|hip width|wide hips|narrow hips)\b/i.test([locked,original,input.requestedFocus].join(' '))||
            report.rows.some(x=>/臀胯|胯臀/.test(x.key)&&x.reason)))continue;
        if(includesCue(role.positive,cue)){row.tags=[...row.tags,cue];continue;}
        if(cue.length+2>remaining||role.positive.length+cue.length+2>1300)continue;
        role.positive+=', '+cue;remaining-=cue.length+2;
        row.tags=[...row.tags,cue];row.added.push(cue);
    }
    role.naiLook=report;
}

// The returned closure lives only for one planner call. No global name cache,
// no writes to the archive, and no enrichment after the user edits a plan.
export function indexDrawingLooks(config,input,people,source) {
    const protocol=config.imageProtocol||'nai';
    // Keep user-selected reference rendering isolated from automatic changes.
    // Workflow tags and prose consume scene fields, never the NAI index.
    const local=!config.referenceStyle&&!config.referenceDrawing?.reference&&
        ['openai','gemini','grok','qwen','seedream','minimax','comfy'].includes(protocol);
    const request=String(input.requestedFocus||'').trim();
    const portraitFraming=!source&&input.shotDirection?.framing;
    const crop=portraitFraming?(k=>outside(k,portraitFraming)):source&&!input.requestedComic&&/^(?:只画(?:眼睛|手|鞋)|眼部特写|眼睛特写|手部特写|手指特写|足部特写|鞋部特写|面部特写|脸部特写|头肩|半身|腰部以上|膝上|eyes? only|hands? only|face only|shoes? only|waist up)[。.!！]?$/i.test(request)?(k=>outside(k,request.replace('只画眼睛','眼部特写'))):null;
    const {ledger,instruction}=projectWardrobe(input,people,source,crop||undefined);
    if(crop)for(const row of ledger)row.crop=crop;
    const result=indexLooks(protocol==='nai',local,input,people,source,config,ledger);
    return {...result,instruction:result.instruction+instruction};
}
export function indexNaiLooks(protocol,input,people,source) {
    return indexLooks(protocol==='nai',false,input,people,source);
}
// Natural-language routes use the local, evidence-bound vocabulary only.
// Never pass the NAI field index or ask another model for tags.
export function indexVisibleLooks(input,people,source) {
    return indexLooks(false,true,input,people,source);
}
function indexLooks(nai,local,input,people,source,config,ledger) {
    const portrait=!source;
    const noOp={instruction:'',apply:scene=>scene};
    if((!nai&&!local)||!Array.isArray(people)||!people.length)return noOp;
    const profiles=people.flatMap((p,n)=>p?.id&&p.name&&p.identity?.type!=='fan'&&people.filter(c=>c?.id===p.id).length===1&&
        (!p.archiveSource?.characterId||p.archiveSource.characterId===p.id)&&
        (!p.wardrobe?.characterId||p.wardrobe.characterId===p.id)&&
        (portrait?people.length===1:usableTime(p,source))?[collect(p,n,ledger)]:[])
        .filter(p=>p.entries.length);
    if(!profiles.length)return noOp;
    // The original standalone poster has no revision marker. Preserve its
    // existing planner payload and resolve literal cues locally for it.
    const sendIndex=nai&&(!portrait||!!people[0]?.archiveSource);
    if(sendIndex)input.naiLookIndex=profiles.map(({person,entries})=>({archiveId:person.id,fields:entries.filter(e=>!e.hold).map(e=>[e.ref,e.path])}));
    const shared=new Map();
    return {instruction:sendIndex?guidance:'',apply(scene,raw,panelEnd){
        if(portrait&&scene.characters.length!==1)return scene;
        const checked=new Map();
        const frame=portrait?{input,after:""}:frameEvidence(input,scene,panelEnd);
        for(const [i,role] of scene.characters.entries()){
            const original=portrait?raw:raw?.characters?.[i];
            if(original?.identityOverride==='replace'||role.identityOverride==='replace'||role.drawIdentity||role.identity)continue;
            const person=portrait?people[0]:matchPerson(role,people,input,scene,panelEnd);
            const profile=profiles.find(p=>p.person===person);
            if(!profile){
                if(nai&&!portrait&&(role.archiveId||role.evidence)&&!people.some(p=>p.id===role.archiveId&&p.identity?.type==='fan'))
                    role.naiLook={name:'身份待核对',reason:'缺少唯一的人物编号或原文依据，未补词',rows:[]};
                continue;
            }
            const later=changedLater(frame.after,people,person.id);
            const entries=profile.entries.map(e=>!e.hold&&later(e)?{...e,hold:'本楼后文发生变化，不能倒推本镜头'}:e);
            const held=[...new Set(entries.filter(e=>e.hold&&e.hold!=='镜头外').map(e=>e.key))];
            if(held.length)role.archiveHeld=held;
            const heldIds=entries.filter(e=>e.hold&&e.itemId).map(e=>e.itemId);
            if(heldIds.length)role.archiveHeldIds=heldIds;
            planRole(person,entries,role,nai?original:{appearanceChange:original?.appearanceChange,identityOverride:original?.identityOverride},
                scene,people,frame.input,portrait,source,shared,local);
            if(config&&role.naiLook)checked.set(role,role.naiLook);
            if(local)delete role.naiLook;
        }
        if(checked.size)reconcileVisibility(scene,checked,input,config);
        if(checked.size>1){
            reconcileLooks(scene,checked,input,config);
            reconcileFigures(scene,checked,input,config);
        }
        if(local)for(const [role,report] of checked){
            const receipt=figureReceipt(report);
            if(receipt)role.frameShape=receipt;
        }
        return scene;
    }};
}
