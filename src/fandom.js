import {aliasKey, archiveScope, matchingCharacters} from './identity.js';
import {readSourceSelection,normalizeSourceSelection,SOURCE_CARD_FIELDS} from './source-selection-store.js';
import {externalEvidencePacket} from './source-evidence.js';
import {stripWorkshopMarkers,worldInfoApplicability} from './host-world-info.js';
import {creationIdentityRoster} from './creation-identity.js';

const shortText = (value, limit) => typeof value === 'string' ? value.trim().slice(0,limit) : '';
const asList = value => Array.isArray(value) ? value : [];

const titleKey = value => aliasKey(value).replace(/^[《〈「『]+|[》〉」』]+$/g,'').trim();

export function fandomCardKey(context) {
    if (context.groupId) return 'group:' + context.groupId;
    const card = context.characters?.[context.characterId];
    if (card?.avatar) return 'card:' + card.avatar;
    return context.characterId == null ? '' : 'character:' + context.characterId;
}

const sourceFingerprint=value=>{let hash=2166136261;for(const char of String(value)){hash^=char.charCodeAt(0);hash=Math.imul(hash,16777619);}return (hash>>>0).toString(16);};
const cardSourceId=card=>'card:'+String(card.avatar||card.name||card.data?.name||'unnamed');
const entryList=value=>Array.isArray(value)?value:Object.values(value?.entries??value??{}).filter(x=>x&&typeof x==='object');
const knownWorldBook=value=>typeof value==='string'&&value.trim().length>0&&value.length<=512;
function cardFileStem(card){
    const name=card?.avatar;
    return typeof name==='string'&&name.length<=1000&&!/[\\/\u0000-\u001f]/.test(name)?name.replace(/\.[^/.]+$/,''):'';
}
function sourceCardIndex(roster){
    const index=new Map();
    for(const card of roster){
        const file=cardFileStem(card);
        if(!file)continue;
        const roles=index.get(file)??[];
        roles.push({id:cardSourceId(card),name:shortText(card.data?.name||card.name,100)||card.avatar});
        index.set(file,roles);
    }
    return index;
}
function describeApplicability(index,filter){
    if(!filter)return undefined;
    const cards=[],unresolvedCards=[];
    for(const name of filter.cardNames){
        const matches=index.get(name);
        if(matches?.length===1)cards.push(matches[0]);else unresolvedCards.push(name);
    }
    return {mode:filter.mode,cards,unresolvedCards,tagIds:[...filter.tagIds]};
}
const unknownOwnership=()=>({state:'unknown',reason:'角色归属未知：尚无可核验的 AVS 角色绑定'});
function entryBindingFingerprint(entry){
    const raw=JSON.stringify([entry.id,entry.title,entry.text.trim()]);
    let a=2166136261,b=5381;
    for(let i=0;i<raw.length;i++){
        const code=raw.charCodeAt(i);
        a=Math.imul(a^code,16777619);
        b=Math.imul(b,33)^code;
    }
    return 'world-entry-v1:'+raw.length+':'+[a,b].map(n=>(n>>>0).toString(16).padStart(8,'0')).join('');
}
function catalogEntry(entry,book,index,{provenance,applicability}={}){
    const text=typeof entry.content==='string'?stripWorkshopMarkers(entry.content):'',keys=asList(entry.keys??entry.key??entry.strategy?.keys).filter(x=>typeof x==='string');
    const local=entry.uid??entry.id??sourceFingerprint([entry.comment??entry.name??'',keys,text].join('\n'));
    return {id:book+'#'+String(local),book,title:shortText(entry.comment||entry.name||keys.join('、')||'条目 '+(index+1),200),
        text,keys,enabled:entry.enabled!==false&&!entry.disable,constant:!!(entry.constant||entry.strategy?.type==='constant'),index,ownership:unknownOwnership(),
        ...(provenance&&{provenance}),
        ...(applicability&&{applicability})};
}

export async function collectDrawingSources(context, owner={}, source={}, signal, {hostActivation}={}) {
    const roster = asList(context.characters);
    const cardIndex = sourceCardIndex(roster);
    const group = context.groupId && asList(context.groups).find(item=>String(item.id)===String(context.groupId));
    const visible = source.selectedText ?? source.visualText ?? source.text;
    const selected = group ? roster.filter(card=>asList(group.members).includes(card.avatar) &&
        matchingCharacters([{id:1,name:card.name}],visible,source.speaker).length).slice(0,4) :
        [roster[context.characterId]].filter(Boolean);
    const entries = [], books = new Set(),warnings=[];
    const chatBook = context.chatMetadata?.world_info;
    if (knownWorldBook(chatBook)) books.add(chatBook);
    const cards = [];
    for(const card of selected){
        const data = card.data || card;
        const name = shortText(data.name || card.name,100);
        const primary = data.extensions?.world;
        if (knownWorldBook(primary)) books.add(primary);
        try {
            const linked = card.avatar?await owner.cardBooks?.(card.avatar):[];
            for (const book of asList(linked)) if (knownWorldBook(book)) books.add(book);
        } catch { warnings.push('未能核实本卡附加世界书，已保留卡内设定。'); }
        const id=cardSourceId(card);
        entries.push(...entryList(data.character_book?.entries??[]).map((entry,index)=>catalogEntry(entry,id+'/embedded',index,{
            provenance:{kind:'embedded-card',cardId:id,cardName:name},
            applicability:describeApplicability(cardIndex,worldInfoApplicability(entry))
        })));
        cards.push({id,name,description:typeof (data.description||card.description)==='string'?(data.description||card.description):'',
            scenario:typeof (data.scenario||card.scenario)==='string'?(data.scenario||card.scenario):'',
            tags:asList(data.tags||card.tags).filter(x=>typeof x==='string'),notes:typeof data.creator_notes==='string'?data.creator_notes:''});
    }
    try {
        for (const book of asList(await owner.globalBooks?.())) if (knownWorldBook(book)) books.add(book);
    } catch { warnings.push('未能核实酒馆的全局世界书。'); }
    const linkedBooks=[...books].slice(0,6);
    if(books.size>6)warnings.push('为减少等待，本次只读前6本已关联世界书。');
    const loaded = await Promise.all(linkedBooks.map(async book=>{
        const loader = typeof context.loadWorldInfo==='function' ? ()=>context.loadWorldInfo(book) : undefined;
        if (!loader){warnings.push('当前宿主未提供世界书读取接口：'+book);return [];}
        // Each call reads an existing local Tavern book. A missing book must not block drawing.
        let timeout;
        try {
            const raw = await Promise.race([Promise.resolve().then(loader),
                new Promise(resolve=>{timeout=setTimeout(resolve,1250);})]);
            if(!raw){warnings.push('世界书暂时没有读出来：'+book);return [];}
            return entryList(raw).map((entry,index)=>catalogEntry(entry,'book:'+book,index,{
                applicability:describeApplicability(cardIndex,worldInfoApplicability(entry))
            }));
        } catch { warnings.push('世界书暂时没有读出来：'+book);return []; }
        finally { clearTimeout(timeout); }
    }));
    entries.push(...loaded.flat());
    signal?.throwIfAborted();
    // Identical source IDs are only merged when their actual contents match.
    const seen=new Map(),catalog=[];
    for(const entry of entries){const previous=seen.get(entry.id);if(previous&&previous.text===entry.text)continue;const next=previous?{...entry,id:entry.id+':'+entry.index+':'+sourceFingerprint(entry.text)}:entry;seen.set(next.id,next);catalog.push(next);}
    if(typeof hostActivation==='function')hostActivation=hostActivation();
    const active=new Map((hostActivation?.state==='captured'?asList(hostActivation.rows):[]).map(row=>[row.id,
        {...row,applicability:describeApplicability(cardIndex,row.applicability)}]));
    for (const [id,row] of active) {
        books.add(row.world);
        if (seen.has(id)) continue;
        catalog.push({...catalogEntry({uid:row.uid,comment:row.title,content:row.text},'book:'+row.world,catalog.length,{
            applicability:row.applicability
        }),hostOnly:true});
    }
    for(const entry of catalog)entry.bindingFingerprint=entryBindingFingerprint(entry);
    const batchBooks=[...books].map(book=>({id:'book:'+book,name:book}));
    const bindingScope=archiveScope(context);
    const bindingRoles=(bindingScope?creationIdentityRoster(context,[],bindingScope):[]).filter(role=>typeof role?.id==='string'&&role.id&&typeof role.name==='string'&&role.name)
        .map(role=>({id:'avs-role:'+role.id,name:role.name}));
    return {cards,entries:catalog,warnings,linkedBooks,batchBooks,bindingScope,bindingRoles,...(hostActivation&&{hostActivation,active})};
}

function entryOwnership(catalog,entry,policy){
    const binding=policy.mode==='custom'&&policy.entryRoleBindings?.[entry.id];
    if(!binding)return entry.ownership??unknownOwnership();
    const role=catalog.bindingRoles?.find(item=>item.id===binding.roleId);
    if(!role||binding.chatScope!==catalog.bindingScope||binding.fingerprint!==entry.bindingFingerprint){
        return {state:'unknown',reason:'原角色归属绑定待复核：聊天、条目内容或 AVS 角色已变更'};
    }
    return {state:'verified',method:'explicit-avs-binding',roles:[role]};
}
export function worldInfoOwnershipRoles(catalog,policy){
    return [...new Map(catalog.entries.flatMap(entry=>
        (entryOwnership(catalog,entry,policy).roles??[]).map(role=>[role.id,role]))).values()];
}

function automaticallyUsedEntry(entry,scan){
    if(entry.hostOnly||!entry.enabled||!entry.text.trim())return false;
    return entry.constant||entry.keys.some(key=>{const word=aliasKey(key);return word.length>=2&&scan.includes(word);});
}
export function hostActivationPreview(capture,enabled=false) {
    switch(capture?.state) {
    case 'captured':
        return '第 '+capture.floor+' 楼 · 回复版本 '+(capture.swipe+1)+' · 酒馆本次会话记录 '+capture.rows.length+' 条激活。'+
            (enabled?'自动读取使用这份记录。':'当前采用手动或工坊常驻／关键词规则。')+' 酒馆事件不提供实际命中词。';
    case 'unavailable': return '当前宿主没有可订阅的世界书激活事件，沿用手动及工坊规则。';
    case 'unbound': return '当前创作没有绑定有效楼层，沿用手动及工坊规则。';
    default: return '当前楼层的这版回复没有可核对的酒馆激活记录。旧楼、刷新前结果及零命中无法补查，沿用手动及工坊规则。';
    }
}
export function selectDrawingSources(catalog,source={},selection){
    if(selection?.mode==='disabled')return {cards:[],lore:[],referenceEvidence:[],sourceReceipt:{version:1,mode:'disabled',characters:0,
        budget:selection.maxCharacters??32000,warnings:[],entries:[],external:[],activation:'disabled'}};
    const visible=source.selectedText??source.visualText??source.text??'';
    const legacyCards=catalog.cards.map(card=>({name:card.name,description:shortText(card.description,2600),scenario:shortText(card.scenario,1600),
        tags:card.tags.slice(0,16).map(x=>x.slice(0,80)),notes:shortText(card.notes,700)}));
    const scan = aliasKey(stripWorkshopMarkers([visible,source.earlierInReply,...catalog.cards.map(card=>card.name),source.speaker].filter(Boolean).join('\n')));
    const automatically=catalog.entries.filter(entry=>automaticallyUsedEntry(entry,scan));
    if(!selection)return {cards:legacyCards,lore:[...new Set(automatically.map(entry=>shortText(entry.text,850)).filter(Boolean))].slice(0,8)};
    const policy=normalizeSourceSelection(selection),custom=policy.mode==='custom';
    const preferHost=policy.useHostActivation&&catalog.hostActivation?.state==='captured';
    const excludedBooks=new Set(custom?policy.excludedBooks:[]),excludedRoles=new Set(custom?policy.excludedRoles:[]);
    const cards=custom?catalog.cards.map(card=>{
        const fields=Object.hasOwn(policy.cardFields,card.id)?policy.cardFields[card.id]:Object.keys(SOURCE_CARD_FIELDS);
        return {name:card.name,...Object.fromEntries(Object.keys(SOURCE_CARD_FIELDS).map(key=>[key,fields.includes(key)?card[key]:key==='tags'?[]:'']))};
    }):legacyCards;
    const selected=[],receipt=[];
    for(const entry of catalog.entries){
        const choice=custom?policy.entryChoices[entry.id]:undefined,host=catalog.active?.get(entry.id);
        const explicitInclude=choice==='include'&&entry.text.trim();
        const ownership=entryOwnership(catalog,entry,policy);
        const applicability=(preferHost&&!explicitInclude?host?.applicability:undefined)??entry.applicability;
        const roles=(ownership.roles??[]).map(role=>role.id).filter(id=>excludedRoles.has(id));
        let text=entry.text,adopted=false,reason;
        if(choice==='exclude')reason='你已排除';
        else if(excludedBooks.has(entry.book))reason='整本世界书已排除';
        else if(roles.length)reason='可核验角色已批量排除';
        else if(explicitInclude){adopted=true;reason=entry.enabled?'你明确选用':'你明确选用（来源本来停用）';}
        else if(preferHost){
            if(host?.blocked)reason=host.blocked;
            else if(host?.text){adopted=true;text=host.text;reason='酒馆记录已激活';}
            else reason='酒馆未报告该条目激活';
        }else if(automaticallyUsedEntry(entry,scan)){adopted=true;reason=entry.constant?'常驻资料':'字面关键词命中';}
        else reason=entry.hostOnly?'酒馆记录已激活，尚未选用':'本轮未命中，未采用';
        receipt.push({id:entry.id,book:entry.book,title:entry.title,adopted,reason,ownership,
            ...(entry.provenance&&{provenance:entry.provenance}),
            ...(applicability&&{applicability}),
            ...(excludedBooks.has(entry.book)&&{excludedBook:entry.book}),...(roles.length&&{excludedRoles:roles}),
            ...(host&&{hostActivation:{floor:catalog.hostActivation.floor,swipe:catalog.hostActivation.swipe,
                source:host.world,uid:host.uid,blocked:host.blocked,...(host.applicability&&{applicability:host.applicability})}})});
        if(adopted)selected.push({...entry,text});
    }
    const known=new Set(catalog.entries.map(e=>e.id));if(custom)for(const [id,choice]of Object.entries(policy.entryChoices))if(!known.has(id))receipt.push({id,adopted:false,reason:choice==='include'?'已选条目目前未读到，请检查关联世界书':'原排除条目目前未读到'});
    const lore=custom?[...new Set(selected.map(e=>e.text).filter(Boolean))]:[...new Set(selected.map(e=>shortText(e.text,850)).filter(Boolean))].slice(0,8);
    const evidence=externalEvidencePacket(policy.externalRecords,source);
    const characters=cards.reduce((n,c)=>n+[c.description,c.scenario,c.notes,...c.tags].join('\n').length,0)+lore.join('\n').length+evidence.adopted.map(e=>e.text).join('\n').length;
    if(custom&&characters>policy.maxCharacters)throw Error('所选资料共'+characters+'字，超过本次'+policy.maxCharacters+'字上限。请减少条目或调整上限；当前选择仍保留，没有静默删减。');
    return {cards,lore,sourceReceipt:{version:1,mode:policy.mode,characters,budget:policy.maxCharacters,warnings:catalog.warnings,
        entries:receipt,external:evidence.receipt,activation:preferHost?'SillyTavern WORLD_INFO_ACTIVATED snapshot for exact captured reply':'constant-and-literal-keywords; not the host complete activation engine',
        ...(catalog.hostActivation&&{hostActivationPreview:hostActivationPreview(catalog.hostActivation,preferHost)})},referenceEvidence:evidence.adopted};
}

export async function readDrawingCanon(context,owner,source,signal,options={}){
    const selection=Object.hasOwn(options,'selection')?options.selection:readSourceSelection(context);
    signal?.throwIfAborted();
    if(selection?.mode==='disabled')return selectDrawingSources(null,source,normalizeSourceSelection(selection));
    const catalog=await collectDrawingSources(context,owner,source,signal,options);
    const result=selectDrawingSources(catalog,source,selection);
    if(result.sourceReceipt?.entries.some(row=>row.reason==='已选条目目前未读到，请检查关联世界书'))throw Error('你选用的世界书条目目前没有读到。请打开资料选择，检查关联世界书或取消失效选择；本轮未发送模型。');
    return result;
}

// Keep exclusion receipts and raw host activation metadata in the local preview.
export function drawingCanonForModel(canon) {
    return {cards:canon.cards,lore:canon.lore};
}

export function scopeFandom(plan, works = []) {
    const roles=plan.characters.map(role=>{
        const titles = [role.identity?.work,role.identity?.workLabel,role.drawIdentity?.work].map(titleKey);
        const type = role.identity?.workType;
        if (works.some(work=>(!type || work.type===type) && titles.includes(titleKey(work.title)))) return role;
        // A display name identifies a speaker, archive character or poster subject.
        // Only explicit original-work provenance identifies previously merged generated cues.
        if (!role.drawIdentity && !role.identity && !role.identityBase && !role.fandomSource && !role.imageToken) return role;
        if (!role.drawIdentity && !role.identityBase) throw Error('旧草稿含已合并的原作提示词。请从原文重新提取画面。');
        const {drawIdentity,identity,imageToken,useReferenceImage,appearanceChanged,identityBase,fandomSource,...rest} = role;
        if (!identityBase) return rest;
        const {original,prefixed}=identityBase;
        if (typeof original!=='string' || typeof prefixed!=='string' || !prefixed.endsWith(original)) {
            throw Error('旧草稿的原作提示词缺少原文记录，请从原文重新提取画面。');
        }
        const prefix=prefixed.slice(0,prefixed.length-original.length);
        if (typeof rest.positive!=='string' || !rest.positive.startsWith(prefix)) {
            throw Error('旧草稿的原作提示词已被编辑。请先将要保留的文字复制到手写草稿，再审阅。');
        }
        return {...rest,positive:rest.positive.slice(prefix.length)};
    });
    return {...plan,characters:roles};
}

export function scopeProjectFandom(plan,receipt) {
    if(!receipt?.roles?.length)return scopeFandom(plan);
    const choices=new Map(receipt.roles.map(role=>[role.characterId,role]));
    return {...plan,characters:plan.characters.map(role=>{
        if(!role.drawIdentity&&!role.identity&&!role.identityBase&&!role.fandomSource&&!role.imageToken)return role;
        const choice=choices.get(role.archiveId);
        const evidence=choice?.evidence;
        const identity=role.identity??role.drawIdentity;
        const source=evidence?.label||evidence?.url;
        const matches=choice?.origin==='fan'&&choice.base==='fan-evidence'&&source&&
            role.fandomSource===source&&identity?.name===choice.workPerson&&
            identity.work===choice.work&&identity.features===evidence.text;
        const selected=matches?[{title:choice.work}]:[];
        return scopeFandom({characters:[role]},selected).characters[0];
    })};
}
