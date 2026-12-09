import {createVisualResourceRepository,visualClone,visualText,visualId} from './visual-resource-store.js';
import {appearance} from './scene.js';
import {archiveBaseInScope} from './archive-cast.js';
import {workComicFingerprint} from './private-work-records.js';
import {aliasKey,matchingCharacters} from './identity.js';

export const VISUAL_IDENTITY_KINDS={player:'玩家',support:'配角',archive:'正式角色的固定外貌'};
export const VISUAL_IDENTITY_FIELDS={appearance:'外貌与身体特征',hair:'发型与发色',face:'五官与神态',outfit:'常用服装',tags:'生图标签（可选）',notes:'补充说明'};
const fields=raw=>Object.fromEntries(Object.keys(VISUAL_IDENTITY_FIELDS).map(key=>[key,visualText(raw?.[key],{label:VISUAL_IDENTITY_FIELDS[key],max:64000})]));
function normalize(raw){
    if(raw.kind!==undefined&&!Object.hasOwn(VISUAL_IDENTITY_KINDS,raw.kind))throw Error('入画人物类别不正确，请选择玩家、配角或正式角色。');
    if(raw.aliases!==undefined&&(!Array.isArray(raw.aliases)||raw.aliases.some(value=>typeof value!=='string')))throw Error('人物别名需要使用文字列表。');
    if(raw.referenceIds!==undefined&&(!Array.isArray(raw.referenceIds)||raw.referenceIds.some(value=>typeof value!=='string')))throw Error('人物参考图编号列表不正确。');
    if(raw.fields!==undefined&&(!raw.fields||Array.isArray(raw.fields)||typeof raw.fields!=='object'||Object.values(raw.fields).some(value=>typeof value!=='string')))throw Error('人物外貌各项需要填写文字。');
    if(raw.chatOverrides!==undefined&&(!raw.chatOverrides||Array.isArray(raw.chatOverrides)||typeof raw.chatOverrides!=='object'))throw Error('聊天变化记录格式不正确。');
    const kind=Object.hasOwn(VISUAL_IDENTITY_KINDS,raw.kind)?raw.kind:'support';
    const aliases=[...new Set((Array.isArray(raw.aliases)?raw.aliases:[]).map(v=>visualText(v,{label:'别名',max:120})).filter(Boolean))];
    if(aliases.length>40)throw Error('别名最多40个，请保留常用叫法。');
    const overrides={};for(const [scope,value]of Object.entries(raw.chatOverrides??{})){
        visualId(scope,'聊天编号');if(!value||typeof value!=='object'||Array.isArray(value)||!value.fields||typeof value.fields!=='object'||Array.isArray(value.fields)||Object.values(value.fields).some(v=>typeof v!=='string'))throw Error('聊天中的人物外貌变化格式不正确。');overrides[scope]={fields:fields(value.fields),enabled:value.enabled!==false,updatedAt:Number(value.updatedAt)||0};
    }
    const referenceIds=[...new Set((raw.referenceIds??[]).map(v=>visualId(v,'参考图编号')))];
    const archiveId=kind==='archive'?visualId(raw.archiveId,'正式角色编号'):'';
    return {id:raw.id,kind,name:visualText(raw.name,{label:'人物名称',required:true,max:120}),aliases,
        archiveId,frozen:raw.frozen!==false,fields:fields(raw.fields),referenceIds,chatOverrides:overrides,
        ...(raw.archiveSnapshot?{archiveSnapshot:visualClone(raw.archiveSnapshot)}:{}),
        source:raw.source?visualClone(raw.source):{kind:'user'},version:1};
}
function resolved(record,scope){
    const override=scope?record.chatOverrides?.[scope]:undefined;
    const active=override?.enabled===true;
    const merged=active?{...record.fields,...Object.fromEntries(Object.entries(override.fields).filter(([,value])=>value!==''))}:record.fields;
    return {...visualClone(record),fields:visualClone(merged),effectiveScope:active?scope:'global',overrideActive:active};
}
function personFromRecord(record,base){
    const f=record.fields;
    const frozen=record.archiveSnapshot?.appearance;
    const looks=base??frozen??{};
    const facts=visualClone(looks.facts??{});
    const literature=visualClone(looks.literature??{});
    if(record.kind==='archive'&&record.frozen&&frozen){
        for(const key of ['overview','beauty','body']){
            if(frozen.facts?.[key])facts[key]=visualClone(frozen.facts[key]);
            if(frozen.literature?.[key])literature[key]=visualClone(frozen.literature[key]);
        }
    }
    // Frozen identity is a separate visual layer; the untouched complete formal
    // archive is retained as archiveEvidence for time-specific clothes and props.
    const visualOverride={...f,scope:record.effectiveScope,frozen:record.frozen,revision:record.revision};
    const out={...visualClone(looks),id:record.kind==='archive'?record.archiveId:record.id,name:record.name,
        aliases:[...new Set([...(looks.aliases??[]),...record.aliases])],facts,literature,
        visualIdentity:visualOverride,visualIdentityId:record.id,visualIdentityRevision:record.revision,
        sourceKind:record.kind==='archive'?'archive-with-visual-base':record.kind};
    if(record.kind!=='archive'){
        out.facts={...facts,visualIdentity:Object.fromEntries(Object.entries(f).filter(([,v])=>v))};
        out.literature={...literature,visualIdentity:{description:[f.appearance,f.hair,f.face,f.outfit,f.notes].filter(Boolean).join('\n')}};
    }else if(base){out.archiveEvidence=visualClone(base);}
    return out;
}

export function createVisualIdentityStore(host,options={}){
    const repo=createVisualResourceRepository(host,{namespace:'identities',normalize,...options});
    async function resolve(id,scope){const record=await repo.get(id);return record?resolved(record,scope):undefined;}
    async function saveChatOverride(id,scope,value,{expectedRevision}={}){
        visualId(scope,'当前聊天');const current=await repo.get(id);if(!current)throw Error('找不到这位入画人物。');
        const next={...current,revision:expectedRevision??current.revision,chatOverrides:{...current.chatOverrides,
            [scope]:{fields:fields(value.fields??value),enabled:value.enabled!==false,updatedAt:Date.now()}}};return repo.save(next);
    }
    async function clearChatOverride(id,scope,{expectedRevision}={}){
        const current=await repo.get(id);if(!current)throw Error('找不到这位入画人物。');
        const overrides={...current.chatOverrides};delete overrides[scope];
        return repo.save({...current,revision:expectedRevision??current.revision,chatOverrides:overrides});
    }
    async function freezeArchive(summary,{name,aliases,scope='global',fromLegacyId}={}){
        const profile=summary?.selected,id=profile?.character_id??profile?.id;
        if(!id)throw Error('请先读取这位角色的完整档案。');
        const records=await repo.list();
        const existing=records.find(r=>r.archiveId===id&&archiveBaseInScope(r,scope==='global'?'':scope));
        const legacy=fromLegacyId&&records.find(row=>row.id===fromLegacyId&&row.archiveId===id&&archiveBaseInScope(row,''));
        if(fromLegacyId&&(!legacy||scope==='global'))throw Error('旧资料的角色编号与当前档案不一致。请选择对应角色。');
        if(fromLegacyId&&existing)throw Error('本聊天已有这位角色的固定外貌。旧资料仍保留，可选择当前记录编辑。');
        const original=existing||legacy;
        const recordId=scope==='global'?'archive:'+id:'archive:'+workComicFingerprint(JSON.stringify([scope,id]));
        const snapshot=appearance(profile);
        const record={...existing,id:existing?.id??recordId,kind:'archive',archiveId:id,name:name??original?.name??profile.name??summary.characters?.find(c=>c.character_id===id)?.name??id,
            aliases:aliases??original?.aliases??[],frozen:true,fields:original?.fields??{},archiveSnapshot:{appearance:snapshot,profile:visualClone(profile),
                revision:summary.runtime?.revision,messageId:summary.runtime?.last_processed_message_id},
            source:{kind:'archive-freeze',archiveId:id,scope,revision:summary.runtime?.revision}};
        return repo.save(record);
    }
    async function looksForSource(looks,source,{scope='',selectedIds=[],castIds}={}){
        const records=(await repo.list()).map(r=>resolved(r,scope));
        const result=visualClone(looks??[]);
        // Match bound archive IDs only. Equal names never overwrite a character.
        for(let index=0;index<result.length;index++){
            const record=records.find(r=>archiveBaseInScope(r,scope)&&r.archiveId===result[index].id&&r.frozen);
            if(record)result[index]=personFromRecord(record,result[index]);
        }
        const extras=records.filter(r=>r.kind!=='archive');
        if(castIds){
            for(const record of extras)if(castIds.includes(record.id))result.push(personFromRecord(record));
            return result;
        }
        const text=source?.selectedText??source?.visualText??source?.text??'';
        const matched=new Set(matchingCharacters(extras.map(r=>({id:r.id,name:r.name,aliases:r.aliases})),text,source?.speaker??''));
        const keys=new Map();for(const person of [...result,...extras])for(const name of [person.name,...(person.aliases??[])]){
            const key=aliasKey(name);if(!key)continue;const ids=keys.get(key)??new Set();ids.add(person.id);keys.set(key,ids);
        }
        for(const record of extras){
            if(!matched.has(record.id)||selectedIds.includes(record.id))continue;
            const ambiguous=[record.name,...record.aliases].find(name=>keys.get(aliasKey(name))?.size>1&&aliasKey(text).includes(aliasKey(name)));
            if(ambiguous&&!selectedIds.some(id=>keys.get(aliasKey(ambiguous)).has(id)))throw Error('“'+ambiguous+'”对应多位人物，请在本次创作中明确选择，避免画错角色。');
            if(ambiguous&&!selectedIds.includes(record.id))matched.delete(record.id);
        }
        for(const record of extras){if(matched.has(record.id)||selectedIds.includes(record.id))result.push(personFromRecord(record));}
        return result;
    }
    async function findByName(name,{scope=''}={}){const key=aliasKey(name);return (await repo.list()).filter(r=>[r.name,...r.aliases].some(n=>aliasKey(n)===key)).map(r=>resolved(r,scope));}
    function exportPackage(records){return {format:'avs-visual-identities',version:1,records:records.map(r=>{const out=visualClone(r);delete out.revision;delete out.createdAt;delete out.updatedAt;return out;})};}
    async function importPackage(raw){
        if(raw?.format!=='avs-visual-identities'||raw.version!==1||!Array.isArray(raw.records))throw Error('请选择AVS入画人物资料包。');
        if(raw.records.length>500)throw Error('一次最多导入500位人物，请分批导入。');
        const records=raw.records.map(r=>normalize({...r,id:undefined}));
        // Imported records receive new IDs; existing identities are not overwritten.
        return records.length?repo.saveMany(records):[];
    }
    return {...repo,resolve,saveChatOverride,clearChatOverride,freezeArchive,looksForSource,findByName,exportPackage,importPackage};
}
