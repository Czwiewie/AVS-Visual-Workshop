import {publicSource} from './identity.js';
import {visualClone,visualId,visualText} from './visual-resource-store.js';

const text=(value,label,max,required=false)=>visualText(value,{label,max,required});
const positiveRevision=value=>Number.isSafeInteger(value)&&value>=0?value:undefined;
const readRecord=value=>value&&typeof value==='object'&&!Array.isArray(value)?value:undefined;

function fingerprint(value) {
    let first=2166136261,second=5381;
    for(const char of JSON.stringify(value)) {
        first=Math.imul(first^char.codePointAt(0),16777619);
        second=Math.imul(second,33)^char.codePointAt(0);
    }
    return [first,second].map(hash=>(hash>>>0).toString(16).padStart(8,'0')).join('');
}

export function creationIdentityRoster(context,workshop,scope,summary) {
    let saved=context?.chatMetadata?.variables?.acgn_visual_v4;
    if(typeof saved==='string')try{saved=JSON.parse(saved);}catch{saved=undefined;}
    const formal=Number(saved?.meta?.schema_version)===6?readRecord(saved.characters):undefined;
    const people=new Map();
    for(const [id,record] of Object.entries(formal??{})) {
        if(id!==record?.character_id||!record.identity?.name||record.status?.user_blocked||record.status?.detached_from_active_timeline)continue;
        const canon=record.visual_canon??{};
        people.set(id,{id,name:record.identity.name,kind:'archive',revision:positiveRevision(saved.meta.state_revision),
            traits:visualClone(canon.physical_design??{}),signature:visualClone(canon.identity_signature??{})});
    }
    if(summary!==undefined){
        // Core may expose an earlier verified branch or omit a withdrawn character.
        // The active bridge is authoritative over the metadata's last saved roster.
        people.clear();
        for(const row of summary?.characters??[]){
            const id=row.character_id;
            if(!id||!row.name||row.blocked)continue;
            const selected=summary.selected?.character_id===id?summary.selected:undefined;
            const canon=selected?.canon??{};
            people.set(id,{id,name:row.name,kind:'archive',revision:positiveRevision(summary.runtime?.revision),
                traits:visualClone(canon.physical_design??{}),signature:visualClone(canon.identity_signature??{})});
        }
    }
    for(const row of workshop) {
        if(row?.kind==='archive'||!row?.id||!row.name||people.has(row.id))continue;
        const override=row.chatOverrides?.[scope];
        const traits={...row.fields,...(override?.enabled?Object.fromEntries(Object.entries(override.fields??{}).filter(([,value])=>value)): {})};
        people.set(row.id,{id:row.id,name:row.name,kind:'workshop',revision:positiveRevision(row.revision),traits:visualClone(traits)});
    }
    return [...people.values()];
}

export function creationIdentityOutfits(index,characterId) {
    return [...(index.outfits?.get(characterId)?.byId.values()??[])].flatMap(({id,name,source,snapshot})=>{
        const version=source?.revision??source?.versionId??snapshot?.revision??snapshot?.version;
        return snapshot?.items?.length&&version!=null?[{id,name,characterId,revision:version,
            source:visualClone(source),snapshot:visualClone(snapshot)}]:[];
    });
}

export function creationIdentitySource(scope,project,source) {
    let key;
    try { key=JSON.parse(source?.key); } catch { /* Handwritten drafts have no reply anchor. */ }
    return {scope,project,key:source?.key??'',index:Number.isInteger(source?.index)?source.index:null,
        ...(Array.isArray(key)&&{chatId:key[2],swipe:key[4]}),...(source?.passage&&{passage:visualClone(source.passage.ranges??[source.passage])})};
}

export function snapshotCreationRole(input,{person,outfit,source}) {
    const id=visualId(input.characterId,'角色编号');
    if(person?.id!==id)throw Error('该角色来源已失效，请重新选择稳定角色编号。');
    if(!['original','fan'].includes(input.origin))throw Error('请选择这位角色为同人或非同人。');
    const origin=input.origin,base=origin==='original'?'archive':input.base;
    if(!['archive','fan-evidence'].includes(base))throw Error('请选择单一基础外貌来源。');
    const work=origin==='fan'?text(input.work,'原作名称',200,true):'';
    const workPerson=origin==='fan'?text(input.workPerson,'原作人物',200,true):'';
    const note=origin==='fan'?text(input.evidenceText,'原作证据摘要',1800):'';
    const rawUrl=origin==='fan'?text(input.evidenceUrl,'原作来源链接',1600):'';
    const url=publicSource(rawUrl);
    const label=origin==='fan'?text(input.evidenceLabel,'本地资料名称',200):'';
    if((note&&!(url||label))||((url||label)&&!note)||base==='fan-evidence'&& !((url||label)&&note))throw Error('请填写资料名称或来源网址，以及你核实过的原作摘要。');
    if(input.outfitId&&(outfit?.id!==input.outfitId||outfit.characterId!==id))throw Error('套装来源失效或属于其他角色，请重新选择。');
    const evidence=note?{...(url&&{url}),...(label&&{label}),text:note,
        fingerprint:fingerprint({url,note,work,workPerson,...(label&&{label})})}:undefined;
    const entry={characterId:id,name:person.name,origin,base,identity:visualClone(person),variant:text(input.variant,'本轮变体',1200),
        source:visualClone(source),...(work&&{work,workPerson}),...(evidence&&{evidence:{...evidence,id:'source:'+evidence.fingerprint}}),
        ...(outfit&&input.outfitId&&{outfit:visualClone(outfit)})};
    if(JSON.stringify(entry).length>98000)throw Error('本轮角色与套装快照超过 98,000 字符。请选择规模较小的来源。');
    return entry;
}

export function updateCreationIdentity(previous,entry,{remove=false}={}) {
    const roles=(previous?.roles??[]).filter(row=>row.characterId!==entry.characterId);
    if(!remove)roles.push(visualClone(entry));
    if(roles.length>10)throw Error('一个项目最多固定 10 位人物；可先移除未采用的人物。');
    return {version:1,roles};
}

export function normalizeCreationIdentity(receipt) {
    if(receipt===undefined)return undefined;
    if(receipt?.version!==1||!Array.isArray(receipt.roles)||receipt.roles.length>10)throw Error('项目人物来源格式不完整。');
    const seen=new Set();
    const roles=receipt.roles.map(row=>{
        const id=visualId(row?.characterId,'项目人物编号');
        if(seen.has(id)||row.identity?.id!==id||!['archive','workshop'].includes(row.identity.kind)||!readRecord(row.source))
            throw Error('项目人物来源缺少确切角色或出现重复。');
        seen.add(id);
        const entry=snapshotCreationRole({characterId:id,origin:row.origin,base:row.base,variant:row.variant,work:row.work,
            workPerson:row.workPerson,evidenceText:row.evidence?.text,evidenceUrl:row.evidence?.url,evidenceLabel:row.evidence?.label,outfitId:row.outfit?.id},
            {person:row.identity,outfit:row.outfit,source:row.source});
        if(row.evidence&&(entry.evidence?.id!==row.evidence.id||entry.evidence?.fingerprint!==row.evidence.fingerprint))
            throw Error('项目原作证据的指纹与已保存来源不符。');
        if(Array.isArray(row.inlineOutfits)) {
            if(row.inlineOutfits.length>20||row.inlineOutfits.some(ref=>ref.characterId!==id||ref.snapshot?.characterId!==id))
                throw Error('项目行内套装引用与人物来源不符。');
            entry.inlineOutfits=visualClone(row.inlineOutfits);
        }
        return entry;
    });
    return {version:1,roles};
}

export function applyCreationIdentity(looks,receipt) {
    if(!receipt?.roles?.length)return looks;
    const rows=new Map(looks.map(person=>[person.id,person]));
    for(const role of receipt.roles) {
        const prior=rows.get(role.characterId);
        const {identity,...rest}=prior??{id:role.characterId,name:role.name,facts:{},literature:{},items:[]};
        const selected=role.origin==='fan'&&role.base==='fan-evidence'&&role.evidence?
            {type:'fan',name:role.workPerson,work:role.work,workLabel:role.work,aliases:[role.name],features:role.evidence.text,source:role.evidence.label||role.evidence.url}:undefined;
        rows.set(role.characterId,{...rest,...(selected&&{identity:selected})});
    }
    return [...rows.values()];
}

export function creationIdentityForPlanner(receipt) {
    return receipt?.roles?.map(({characterId,name,origin,base,variant,identity,outfit,evidence,work,workPerson})=>({
        characterId,name,origin,base,variant,
        identity:base==='fan-evidence'?{work,person:workPerson,appearanceEvidence:evidence?.text}:
            {kind:identity?.kind,traits:identity?.traits,signature:identity?.signature},
        ...(outfit&&{outfit:{id:outfit.id,name:outfit.name,items:outfit.snapshot.items}}),
    }))??[];
}

export function creationIdentityWithInline(receipt,outfits) {
    if(!receipt?.roles?.length)return undefined;
    return {...visualClone(receipt),roles:receipt.roles.map(role=>{
        const rows=(outfits??[]).filter(item=>item.characterId===role.characterId);
        return {...visualClone(role),...(rows.length&&{inlineOutfits:visualClone(rows)})};
    })};
}
