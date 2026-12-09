import {aliasKey,archiveScope} from './identity.js';
import {archiveBaseInScope} from './archive-cast.js';
import {buildPromptOutfitIndex,findPromptOutfits} from './prompt-outfit-references.js';

const marker=/\{\{[\t ]*(角色[\t ]*id|character[\t ]*id|套装[\t ]*id|outfit[\t ]*id|角色|character|套装|outfit)[\t ]*[:：]/gi;
const escaped=(text,start)=>{
    let before=start-1;
    while(before>=0&&text[before]==='\\')before--;
    return (start-before-1)%2===1;
};

export function hasPromptCharacterReferences(text) {
    const value=String(text??'');
    for(const match of value.matchAll(marker))if(!escaped(value,match.index))return true;
    return false;
}

export function buildPromptCharacterIndex(records) {
    const byName=new Map(),byId=new Map();
    for(const record of records) {
        if(!record?.id||!record.name||!record.source)continue;
        const candidate={id:record.id,name:record.displayName??record.name,source:structuredClone(record.source),caption:record.caption||record.name,
            ...(record.appearanceSource?{appearanceSource:structuredClone(record.appearanceSource)}:{})};
        if(!byId.has(record.id))byId.set(record.id,candidate);
        for(const key of new Set([record.name,...(record.aliases??[])].map(aliasKey).filter(Boolean))) {
            if(!byName.has(key))byName.set(key,new Map());
            const bucket=byName.get(key);
            if(!bucket.has(record.id))bucket.set(record.id,candidate);
        }
    }
    return {byName,byId};
}

function* scanReferences(value) {
    let line=1,lineStart=0;
    const lineBreaks=value.matchAll(/\r\n|[\n\r]/g);
    let nextBreak=lineBreaks.next().value;
    for(const match of value.matchAll(marker)) {
        const start=match.index;
        if(escaped(value,start))continue;
        while(nextBreak&&nextBreak.index<start) {
            line++;
            lineStart=nextBreak.index+nextBreak[0].length;
            nextBreak=lineBreaks.next().value;
        }
        const bodyStart=start+match[0].length;
        const closing=/\}\}|\{\{|[\n\r]/g;
        closing.lastIndex=bodyStart;
        const boundary=closing.exec(value);
        const closed=boundary?.[0]==='}}';
        const end=closed?boundary.index+2:(boundary?.index??value.length);
        const name=value.slice(bodyStart,closed?end-2:end).trim();
        yield {start,end,line,column:start-lineStart+1,name,token:value.slice(start,end),
            malformed:!closed||!name,byId:/id$/i.test(match[1]),outfit:/^(套装|outfit)/i.test(match[1])};
    }
}

function outfitChoice(mark,location,index,choices,id) {
    const parts=mark.name.split('|').map(piece=>piece.trim());
    const [characterId,name]=parts;
    if(mark.malformed||parts.length!==2||!characterId||!name)
        return {issue:{...location,id,code:'outfit-format',outfit:true,candidates:[]}};
    if(!index.byId.has(characterId))
        return {issue:{...location,id,code:index.archiveIssue?'archive-stale':'outfit-role',outfit:true,candidates:[]}};
    const candidates=findPromptOutfits(index,characterId,name,mark.byId);
    const chosen=candidates.length===1?candidates[0]:candidates.find(row=>Object.hasOwn(choices,id)&&row.id===choices[id]);
    if(!chosen?.snapshot) {
        const code=chosen?'outfit-source':candidates.length?'outfit-ambiguous':index.outfitSourceIssue?'outfit-source':'outfit-unknown';
        return {issue:{...location,id,characterId,code,outfit:true,candidates:candidates.length>1?candidates:[]}};
    }
    return {chosen,reference:{...location,id:chosen.id,characterId,displayName:chosen.name,
        source:structuredClone(chosen.source),snapshot:structuredClone(chosen.snapshot)}};
}

export function resolvePromptCharacterReferences(fields,index,choices={}) {
    const references=[],outfitReferences=[],issues=[];
    const values=Object.fromEntries(fields.map(({key,value})=>[key,value]));
    for(const {key,label,value} of fields) {
        let start=0;
        const parts=[];
        for(const mark of scanReferences(value)) {
            const location={key,label,name:mark.name,token:mark.token,start:mark.start,end:mark.end,line:mark.line,column:mark.column};
            const id=JSON.stringify([key,mark.start,mark.token]);
            if(mark.outfit) {
                const result=outfitChoice(mark,location,index,choices,id);
                if(result.issue)issues.push(result.issue);
                else {
                    parts.push(value.slice(start,mark.start),result.chosen.caption);start=mark.end;
                    outfitReferences.push(result.reference);
                }
                continue;
            }
            const direct=mark.byId?index.byId.get(mark.name):undefined;
            const candidates=mark.malformed?[]:mark.byId?(direct?[direct]:[]):[...index.byName.get(aliasKey(mark.name))?.values()??[]];
            const person=candidates.length===1?candidates[0]:candidates.find(candidate=>Object.hasOwn(choices,id)&&candidate.id===choices[id]);
            if(!person) {
                issues.push({...location,id,code:mark.malformed?'malformed':candidates.length?'ambiguous':index.archiveIssue?'archive-stale':'unknown',candidates});
                continue;
            }
            parts.push(value.slice(start,mark.start),person.caption);
            references.push({...location,id:person.id,displayName:person.name,source:structuredClone(person.source),
                ...(person.appearanceSource?{appearanceSource:structuredClone(person.appearanceSource)}:{})});
            start=mark.end;
        }
        if(parts.length)values[key]=parts.join('')+value.slice(start);
    }
    return {fields:values,references,outfitReferences,issues};
}

const promptCue=value=>typeof value==='string'?value.replace(/[{}\[\]()\r\n]/g,' ').trim().slice(0,150):'';
const caption=(name,cues)=>[...new Set([name,...cues].map(promptCue).filter(Boolean))].join(', ');

const archiveRoot=context=>context?.chatMetadata?.variables?.acgn_visual_v4;
const workshopRevisions=people=>JSON.stringify(people.map(({id,revision})=>[id,revision]).sort(([left],[right])=>left.localeCompare(right)));
const designRevisions=wardrobe=>workshopRevisions(wardrobe.map(row=>({id:row.id,revision:row.designRevision??row.revision})));

export async function loadPromptCharacterIndex(getContext,listWorkshop,scope,{listWardrobe,includeArchive=true,verifyArchive}={}) {
    const readWardrobe=async()=>{
        if(!listWardrobe)return {rows:[]};
        try{return {rows:await listWardrobe()};}catch{return {rows:[],unavailable:true};}
    };
    async function readProjection(context){
        const state=includeArchive?formalRoster(context,scope):null;
        if(!state||!verifyArchive)return {state};
        const verified=await verifyArchive();
        const runtime=verified?.runtime;
        if(!runtime||runtime.requires_sync||runtime.rebuild_required||runtime.history_quarantined||runtime.revision!==state.meta.state_revision)
            return {state:null,issue:'档案与当前聊天分支尚未同步，请核对后重新预览角色或衣橱。'};
        const characters={};
        for(const row of verified.characters??[]){
            const record=state.characters[row.character_id];
            if(!row.blocked&&record?.character_id===row.character_id&&record.identity?.name===row.name)characters[row.character_id]=record;
        }
        return {state:{...state,characters},stamp:JSON.stringify([runtime.revision,runtime.active_head,Object.keys(characters).sort()])};
    }
    const [workshop,wardrobe,projection]=await Promise.all([listWorkshop(),readWardrobe(),readProjection(getContext())]);
    const context=getContext(),root=archiveRoot(context),revision=root?.meta?.state_revision;
    const actualScope=archiveScope(context??{});
    if(actualScope&&actualScope!==scope)throw Error('当前聊天已改变，请重新打开引用预览。');
    const workshopRevision=workshopRevisions(workshop);
    const wardrobeRevision=designRevisions(wardrobe.rows);
    const state=projection.state;
    const index=buildPromptCharacterIndex(characterRecords(state,workshop,scope));
    index.outfits=buildPromptOutfitIndex(index,state,wardrobe.rows,scope,context?.chat);
    index.archiveIssue=projection.issue;
    index.outfitSourceIssue=!!projection.issue||wardrobe.unavailable===true||!!(state&&!state.ng_wardrobe);
    return {index,
        async isCurrent(outfitReferences=[]){
            const [latestWorkshop,latestWardrobe]=await Promise.all([listWorkshop(),outfitReferences.length?readWardrobe():Promise.resolve(wardrobe)]);
            const latestContext=getContext(),latest=archiveRoot(latestContext);
            if(archiveScope(latestContext??{})!==actualScope||latest!==root||latest?.meta?.state_revision!==revision||
                workshopRevisions(latestWorkshop)!==workshopRevision)return false;
            const current=verifyArchive?await readProjection(latestContext):projection;
            if(current.stamp!==projection.stamp||current.issue!==projection.issue||archiveScope(getContext()??{})!==actualScope)return false;
            if(!outfitReferences.length)return true;
            if(latestWardrobe.unavailable!==wardrobe.unavailable||designRevisions(latestWardrobe.rows)!==wardrobeRevision)return false;
            const refreshed=buildPromptOutfitIndex(index,verifyArchive?current.state:includeArchive?formalRoster(latestContext,scope):null,latestWardrobe.rows,scope,latestContext?.chat);
            return outfitReferences.every(ref=>JSON.stringify(ref.snapshot)===JSON.stringify(refreshed.get(ref.characterId)?.byId.get(ref.id)?.snapshot));
        }};
}

function formalRoster(context,scope) {
    if(!scope)return null;
    const value=archiveRoot(context);
    if(value==null||value==='')return null;
    let state;
    try{state=typeof value==='string'?JSON.parse(value):value;}catch{}
    if(Number(state?.meta?.schema_version)!==6||!state?.characters||typeof state.characters!=='object'||Array.isArray(state.characters))throw Error('当前聊天的正式角色索引不可读，请核对角色档案后重试。');
    return state;
}

// AVS owns this chat variable. Read only its existing identity leaves from the
// host context. Core inspector calls may migrate an unopened legacy archive.
export function promptCharacterRecords(context,workshop,scope) {
    return characterRecords(formalRoster(context,scope),workshop,scope);
}
function characterRecords(state,workshop,scope) {
    const formal=new Map(),aliases=[],people=[];
    for(const [id,character] of Object.entries(state?.characters??{})) {
        const identity=character?.identity;
        if(!identity?.name||id!==character.character_id||character.status?.user_blocked||character.status?.detached_from_active_timeline)continue;
        const {physical_design:fixed,identity_signature:signature}=character.visual_canon??{};
        const record={id,name:identity.name,aliases:Array.isArray(identity.aliases)?identity.aliases:[],
            source:{kind:'archive',label:'正式角色档案',scope,revision:state.meta.state_revision},
            caption:caption(identity.name,[signature?.signature_hair||fixed?.natural_hair?.color,fixed?.natural_hair?.length,
                signature?.signature_face||fixed?.face?.iris, fixed?.appearance?.overall])};
        formal.set(id,record);
    }
    for(const person of workshop) {
        const override=person.chatOverrides?.[scope];
        const fields=override?.enabled?{...person.fields,...Object.fromEntries(Object.entries(override.fields??{}).filter(([,value])=>value))}:person.fields??{};
        const cues=[fields.appearance,fields.hair,fields.face,fields.tags];
        const source={kind:person.kind==='archive'?'archive-visual-alias':person.kind,
            label:person.kind==='archive'?'工坊固定外貌别名':person.kind==='player'?'工坊玩家':'工坊配角',
            ...(override?.enabled?{scope}:{}),recordId:person.id,revision:person.revision};
        if(person.kind==='archive') {
            if(!archiveBaseInScope(person,scope))continue;
            const base=formal.get(person.archiveId);
            if(!base)continue;
            const visualCaption=caption(base.name,cues);
            if(person.frozen!==false&&!base.appearanceSource&&visualCaption!==promptCue(base.name)) {
                base.caption=visualCaption;
                base.appearanceSource=source;
            }
            aliases.push({id:base.id,name:person.name,displayName:base.name,aliases:person.aliases,source});
        } else {
            people.push({id:person.id,name:person.name,aliases:person.aliases,source,caption:caption(person.name,cues)});
        }
    }
    return [...formal.values(),...aliases.map(alias=>({...alias,caption:formal.get(alias.id).caption,
        appearanceSource:formal.get(alias.id).appearanceSource})),...people];
}
