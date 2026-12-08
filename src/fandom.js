import {aliasKey, archiveScope, matchingCharacters, publicSource} from './identity.js';
import {parsePromptObject} from './planning.js';
import {readSourceSelection,normalizeSourceSelection,SOURCE_CARD_FIELDS} from './source-selection-store.js';
import {externalEvidencePacket} from './source-evidence.js';
import {stripWorkshopMarkers,worldInfoApplicability} from './host-world-info.js';
import {creationIdentityRoster} from './creation-identity.js';

const shortText = (value, limit) => typeof value === 'string' ? value.trim().slice(0,limit) : '';
const asList = value => Array.isArray(value) ? value : [];

export const FANDOM_WORK_TYPES = {screen:'影视作品',comic:'漫画作品',game:'游戏作品',novel:'小说作品'};

const titleKey = value => aliasKey(value).replace(/^[《〈「『]+|[》〉」』]+$/g,'').trim();

export function configuredFandomWorks(config) {
    if (config !== true && config?.enabled !== true) return {works:[]};
    const types = Object.keys(FANDOM_WORK_TYPES).filter(type=>config.works?.[type]?.selected);
    if (!types.length) return {works:[],issue:'请选择同人作品类型。'};
    const works = [];
    for (const type of types) {
        const entry = config.works[type], title = shortText(entry.title,100);
        if (!titleKey(title)) return {works:[],issue:'请填写'+FANDOM_WORK_TYPES[type]+'的作品名称。'};
        let url;
        try { url = publicSource(shortText(entry.url,500)); }
        catch { return {works:[],issue:FANDOM_WORK_TYPES[type]+'链接须为有效的网页地址，或留空。'}; }
        works.push({type,title,url,characters:shortText(entry.characters,400)});
    }
    return {works};
}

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
            const linked = await owner.getCharWorldbookNames?.(card.avatar || name);
            for (const book of [linked?.primary,...asList(linked?.additional)]) if (knownWorldBook(book)) books.add(book);
        } catch { /* Embedded card settings remain available in the ordinary extension. */ }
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
        for (const book of asList(await owner.getGlobalWorldbookNames?.())) if (knownWorldBook(book)) books.add(book);
    } catch { /* The standalone extension can still read the card's own book. */ }
    const linkedBooks=[...books].slice(0,6);
    if(books.size>6)warnings.push('为减少等待，本次只读前6本已关联世界书。');
    const loaded = await Promise.all(linkedBooks.map(async book=>{
        const loader = typeof owner.getWorldbook==='function' ? ()=>owner.getWorldbook(book) :
            typeof context.loadWorldInfo==='function' ? ()=>context.loadWorldInfo(book) : undefined;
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

const cardGender = value => {
    const match = /(?:性别|性別|gender|sex)\s*[:：=]\s*(女性|男性|女|男|female\b|male\b)/i.exec(value);
    return match && /^(?:女|female)/i.test(match[1]) ? 'female' : match ? 'male' : '';
};

export function adaptedDrawingCard(canon) {
    const context = [...(canon?.lore ?? []),...(canon?.cards ?? []).flatMap(card=>[card.description,card.scenario,card.notes,...card.tags])].join('\n');
    return /性转|性轉|男转女|女转男|男[变變]女|女[变變]男|gender[\s-]*swap/i.test(context);
}

export function fandomResponse(data, visible, canon, works) {
    const output = asList(data?.output);
    if (!output.some(item=>item.type==='web_search_call' && item.status==='completed')) return [];
    const messages = output.filter(item=>item.type==='message').flatMap(item=>asList(item.content))
        .filter(item=>item.type==='output_text');
    const citations = new Set(messages.flatMap(item=>asList(item.annotations))
        .filter(item=>item.type==='url_citation').map(item=>item.url));
    let models;
    try {
        models=parsePromptObject({output:messages.map(item=>item.text).join('\n')},result=>{
            if (!Array.isArray(result.characters)) throw Error('缺少原作候选。');
            return result;
        });
    } catch { return []; }
    const setting = [visible,...canon.lore,...canon.cards.flatMap(card=>[card.description,card.scenario,card.notes,...card.tags])];
    const matches = asList(models?.characters).slice(0,8).flatMap(row=>{
        const {compatible,originalGender} = row ?? {};
        const name=shortText(row?.name,80), work=shortText(row?.work,100), quote=shortText(row?.quote,120);
        const sceneName=shortText(row?.sceneName,80);
        if (compatible!==true || !name || !work || !quote || !visible.includes(quote) || !sceneName || !quote.includes(sceneName)) return [];
        const configured = Number.isInteger(row.workIndex) && works[row.workIndex-1];
        const workLabel = shortText(row.workLabel,100);
        if (!configured || ![work,workLabel].some(title=>titleKey(title)===titleKey(configured.title))) return [];
        const workEvidence = shortText(row.workEvidence,150);
        if (workEvidence!==configured.title && (workEvidence.length<2 || !setting.some(text=>text.includes(workEvidence)))) return [];
        let source;
        try { source=publicSource(row.source); } catch { return []; }
        if (!source || !citations.has(row.source)) return [];
        const card = canon.cards.find(item=>aliasKey(item.name)===aliasKey(sceneName));
        const currentGender = card && cardGender(card.description+'\n'+card.scenario+'\n'+card.notes);
        if (currentGender && originalGender!==currentGender) return [];
        const aliases = asList(row.aliases).map(alias=>shortText(alias,80)).filter(Boolean).slice(0,8);
        return [{sceneName,identity:{type:'fan',name,work,workLabel:configured.title,workType:configured.type,
            aliases:[...new Set([sceneName,...aliases])],romanName:shortText(row.romanName,80),
            features:shortText(row.features,460),source}}];
    });
    return matches.filter(match=>{
        const sameName = matches.filter(row=>aliasKey(row.sceneName)===aliasKey(match.sceneName));
        const {work,workType,name} = match.identity;
        return sameName[0]===match && sameName.every(({identity})=>identity.workType===workType &&
            titleKey(identity.work)===titleKey(work) && aliasKey(identity.name)===aliasKey(name));
    });
}

export function mergeFandomLooks(looks, discovered) {
    const people = [...looks];
    for (const [index, row] of discovered.entries()) {
        const ids=matchingCharacters(people,row.sceneName);
        if (ids.length>1) continue;
        const existing=people.find(person=>person.id===ids[0]);
        if (existing?.identity) continue;
        if (existing) people[people.indexOf(existing)]={...existing,identity:row.identity};
        else people.push({id:'fandom-'+(index+1),name:row.sceneName,facts:{},items:[],identity:row.identity});
    }
    return people;
}

export function scopeFandom(plan, works = []) {
    const roles=plan.characters.map(role=>{
        const titles = [role.identity?.work,role.identity?.workLabel,role.drawIdentity?.work].map(titleKey);
        const type = role.identity?.workType;
        if (works.some(work=>(!type || work.type===type) && titles.includes(titleKey(work.title)))) return role;
        // Manga v2 assigns a local cast ID and a readable speaker name. That
        // label is not the legacy, already-merged fandom prompt marker.
        const comicName=typeof role.comicCastId==='string'&&!!role.comicCastId&&typeof role.label==='string'&&!!role.label;
        if (role.label && !role.drawIdentity && !role.identityBase && !comicName) {
            throw Error('旧草稿含已合并的原作提示词。请从原文重新提取画面。');
        }
        const {drawIdentity,identity,imageToken,useReferenceImage,appearanceChanged,identityBase,fandomSource,label,...rest} = role;
        const prefix = identityBase?.prefixed && identityBase.original ?
            identityBase.prefixed.slice(0,identityBase.prefixed.length-identityBase.original.length) : '';
        const positive = prefix && rest.positive.startsWith(prefix) ? rest.positive.slice(prefix.length) : rest.positive;
        return {...rest,positive,...(comicName?{label:role.label}:{})};
    });
    return {...plan,characters:roles};
}
