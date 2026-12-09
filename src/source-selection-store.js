import {archiveScope} from './identity.js';
import {normalizeSourceEvidence,sourceEvidenceFingerprint,isRetiredDiscoveredEvidence} from './source-evidence.js';

export const SOURCE_SELECTION_KEY='avsSourceSelection';
export const SOURCE_CARD_FIELDS=Object.freeze({description:'人物描述',scenario:'场景设定',tags:'标签',notes:'作者备注'});
const copy=value=>JSON.parse(JSON.stringify(value));
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const safeId=value=>typeof value==='string'&&!!value&&value.length<=3000&&!['__proto__','prototype','constructor'].includes(value);
function batchIds(value,...prefixes){
    if(value===undefined)return [];
    if(!Array.isArray(value)||value.length>300||value.some(id=>!safeId(id)||!prefixes.some(prefix=>id.startsWith(prefix)&&id.length>prefix.length))){
        throw Error('世界书批量排除的编号无效或超过300条。');
    }
    return [...new Set(value)];
}
function ownershipBindings(value={}){
    if(!object(value)||Object.keys(value).length>300)throw Error('世界书角色归属绑定格式无效或超过300条。');
    return Object.fromEntries(Object.entries(value).map(([id,binding])=>{
        if(!safeId(id)||!object(binding)||!safeId(binding.chatScope)||!safeId(binding.roleId)||!binding.roleId.startsWith('avs-role:')||
            binding.roleId.length===9||typeof binding.fingerprint!=='string'||!/^world-entry-v1:[0-9]+:[0-9a-f]{16}$/.test(binding.fingerprint)){
            throw Error('世界书角色归属绑定缺少稳定编号或条目指纹。');
        }
        return [id,{roleId:binding.roleId,chatScope:binding.chatScope,fingerprint:binding.fingerprint}];
    }));
}
export function sourceCardKey(context){
    if(context.groupId)return 'group:'+context.groupId;
    const card=context.characters?.[context.characterId];
    return card?.avatar?'card:'+card.avatar:context.characterId==null?'':'character:'+context.characterId;
}
export function sourceSelectionScope(context,mode='chat'){
    const key=mode==='card'?sourceCardKey(context):archiveScope(context);
    if(!key)throw Error(mode==='card'?'请先打开角色卡。':'请先打开已保存的聊天。');
    return mode+':'+key;
}
export function normalizeSourceSelection(raw={}){
    if(!object(raw)||!['auto','custom','disabled'].includes(raw.mode??'auto'))throw Error('资料读取方式无效。');
    const cardFields={},entryChoices={};
    if(raw.cardFields!==undefined&&!object(raw.cardFields))throw Error('角色卡字段选择无效。');
    for(const [id,fields]of Object.entries(raw.cardFields??{})){
        if(!safeId(id)||!Array.isArray(fields)||fields.some(f=>!Object.hasOwn(SOURCE_CARD_FIELDS,f)))throw Error('角色卡字段选择无效。');
        cardFields[id]=[...new Set(fields)];
    }
    if(Object.keys(cardFields).length>20||raw.entryChoices!==undefined&&!object(raw.entryChoices))throw Error('资料选择条目过多或格式无效。');
    for(const [id,choice]of Object.entries(raw.entryChoices??{})){
        if(!safeId(id)||!['include','exclude'].includes(choice))throw Error('世界书条目选择无效。');entryChoices[id]=choice;
    }
    if(Object.keys(entryChoices).length>2000)throw Error('世界书选择最多保存2000条。');
    const excludedBooks=batchIds(raw.excludedBooks,'book:'),excludedRoles=batchIds(raw.excludedRoles,'card:','avs-role:');
    const entryRoleBindings=ownershipBindings(raw.entryRoleBindings);
    const records=raw.externalRecords??[];
    if(!Array.isArray(records)||records.length>80)throw Error('辅助资料最多80条。');
    const maxCharacters=Number(raw.maxCharacters??32000);
    if(!Number.isInteger(maxCharacters)||maxCharacters<4000||maxCharacters>100000)throw Error('资料字数上限须为4000～100000。');
    return {version:1,revision:Number.isInteger(raw.revision)&&raw.revision>0?raw.revision:0,mode:raw.mode??'auto',cardFields,entryChoices,
        ...(raw.useHostActivation===true&&{useHostActivation:true}),
        ...(excludedBooks.length&&{excludedBooks}),...(excludedRoles.length&&{excludedRoles}),
        ...(Object.keys(entryRoleBindings).length&&{entryRoleBindings}),
        externalRecords:records.filter(row=>!isRetiredDiscoveredEvidence(row)).map(normalizeSourceEvidence),maxCharacters};
}
function registry(context){
    const raw=context?.extensionSettings?.[SOURCE_SELECTION_KEY];
    if(!raw)return {version:1,revision:0,scopes:{}};
    if(raw.version!==1||!object(raw.scopes))throw Error('资料读取设置版本不支持，原记录仍保留。');
    return raw;
}
const nextRevision=saved=>Math.max(Number.isInteger(saved.revision)?saved.revision:0,0,...Object.values(saved.scopes).map(row=>Number.isInteger(row.revision)?row.revision:0))+1;
const content=row=>JSON.stringify({...row,revision:0});
export function readSourceSelection(context,{scope='effective'}={}){
    const saved=registry(context);
    if(scope!=='effective')return normalizeSourceSelection(saved.scopes[sourceSelectionScope(context,scope)]);
    for(const kind of ['chat','card']){
        let key;try{key=sourceSelectionScope(context,kind);}catch{continue;}
        if(saved.scopes[key])return {...normalizeSourceSelection(saved.scopes[key]),selectedScope:kind};
    }
    return null;
}
export function sourceSelectionTarget(context,source){
    const scope=archiveScope(context);
    if(!scope||!Number.isInteger(source?.index)||source.index<0||typeof source.key!=='string'||!source.key)return '';
    const ranges=source.passage?.ranges??(source.passage?[source.passage]:[]);
    return JSON.stringify([scope,source.key,sourceEvidenceFingerprint(source),ranges.map(({start,end})=>[start,end])]);
}
export function createSourceSelectionStore(host,{getContext=()=>host.SillyTavern?.getContext?.()}={}){
    const importPlans=new WeakMap();
    let oneUse;
    const notify=()=>{try{host.dispatchEvent(new host.CustomEvent('avs-source-selection-changed'));}catch{}};
    function current(){const ctx=getContext();if(!ctx?.extensionSettings)throw Error('当前宿主还不能保存资料设置。');return ctx;}
    function commit(ctx,next){const had=Object.hasOwn(ctx.extensionSettings,SOURCE_SELECTION_KEY),before=ctx.extensionSettings[SOURCE_SELECTION_KEY];ctx.extensionSettings[SOURCE_SELECTION_KEY]=next;try{ctx.saveSettingsDebounced?.();}catch(error){if(had)ctx.extensionSettings[SOURCE_SELECTION_KEY]=before;else delete ctx.extensionSettings[SOURCE_SELECTION_KEY];throw Error('读取设置没有保存成功，当前选择仍保留。'+error.message);}notify();}
    return {
        read:(options={})=>readSourceSelection(current(),options),
        resolved(source,{includeOnce=true}={}){
            const ctx=current();
            if(includeOnce&&oneUse?.target===sourceSelectionTarget(ctx,source))return {policy:copy(oneUse.policy),origin:'once',token:oneUse.token};
            const policy=readSourceSelection(ctx);
            return {policy,origin:policy?.selectedScope??'fallback'};
        },
        armOneUse(value,source){
            const ctx=current(),target=sourceSelectionTarget(ctx,source);
            if(!target)throw Error('请先选择一个已保存聊天的有效 AI 回复。');
            oneUse={target,scope:archiveScope(ctx),policy:normalizeSourceSelection(value),token:{}};
            notify();
        },
        cancelOneUse(){
            if(!oneUse||oneUse.scope!==archiveScope(current()))return false;
            oneUse=undefined;notify();return true;
        },
        takeOneUse(token,source){
            if(!oneUse||oneUse.token!==token||oneUse.target!==sourceSelectionTarget(current(),source))return false;
            oneUse=undefined;notify();return true;
        },
        save(value,{scope='chat',expectedRevision}={}){
            const ctx=current(),key=sourceSelectionScope(ctx,scope),saved=registry(ctx),before=saved.scopes[key];
            if(expectedRevision!==undefined&&(before?.revision??0)!==expectedRevision)throw Error('这份读取设置已在另一处修改。当前选择已保留，请重新载入后再保存。');
            const row=normalizeSourceSelection(value);row.revision=nextRevision(saved);
            const next={version:1,revision:row.revision,scopes:{...saved.scopes,[key]:row}};
            if(Object.keys(next.scopes).length>300)throw Error('资料设置已保存300个范围，请先导出并整理旧配置。');
            commit(ctx,next);return copy(row);
        },
        clear({scope='chat',expectedRevision}={}){
            const ctx=current(),key=sourceSelectionScope(ctx,scope),saved=registry(ctx),before=saved.scopes[key];
            if(expectedRevision!==undefined&&(before?.revision??0)!==expectedRevision)throw Error('读取设置已改变，请重新载入。');
            const scopes={...saved.scopes};delete scopes[key];commit(ctx,{version:1,revision:nextRevision(saved),scopes});
        },
        export(){return {format:'avs-source-selection',...this.validate({format:'avs-source-selection',...copy(registry(current()))})};},
        validate(raw){if(raw?.format!=='avs-source-selection'||raw.version!==1||!object(raw.scopes)||Object.keys(raw.scopes).length>300)throw Error('资料读取备份格式不完整。');const scopes={};for(const [key,row]of Object.entries(raw.scopes)){if(!safeId(key))throw Error('资料读取范围编号无效。');scopes[key]=normalizeSourceSelection(row);}return {version:1,revision:Number.isInteger(raw.revision)?raw.revision:0,scopes};},
        prepareImport(raw,{mode='merge'}={}){
            const incoming=this.validate(raw),before=registry(current());if(!['merge','replace'].includes(mode))throw Error('请选择合并或替换。');
            if(mode==='merge')for(const [key,row]of Object.entries(incoming.scopes))if(before.scopes[key]&&content(before.scopes[key])!==content(row))throw Error('同一聊天的资料读取设置与本机不同，合并已停止。');
            if(Object.keys(mode==='replace'?incoming.scopes:{...incoming.scopes,...before.scopes}).length>300)throw Error('合并后资料设置超过300个范围。');
            const plan=Object.freeze({mode,expectedRevision:before.revision??0});importPlans.set(plan,{raw:copy(raw),before:this.export(),appliedRevision:null});return plan;
        },
        applyPreparedImport(plan){
            const prepared=importPlans.get(plan);if(!prepared||prepared.appliedRevision!==null)throw Error('资料读取恢复计划已失效。');
            this.import(prepared.raw,{mode:plan.mode,expectedRevision:plan.expectedRevision});prepared.appliedRevision=registry(current()).revision;return {revision:prepared.appliedRevision};
        },
        rollbackPreparedImport(plan){
            const prepared=importPlans.get(plan);if(!prepared||prepared.appliedRevision===null)return;
            this.import(prepared.before,{mode:'replace',expectedRevision:prepared.appliedRevision});prepared.appliedRevision=null;
        },
        import(raw,{mode='merge',expectedRevision}={}){
            const incoming=this.validate(raw),ctx=current(),before=registry(ctx);if(!['merge','replace'].includes(mode))throw Error('请选择合并或替换。');
            if(expectedRevision!==undefined&&(before.revision??0)!==expectedRevision)throw Error('资料读取设置在恢复期间有新修改，已停止覆盖，请重新检查备份。');
            if(mode==='merge')for(const [key,row]of Object.entries(incoming.scopes))if(before.scopes[key]&&content(before.scopes[key])!==content(row))throw Error('同一聊天的资料读取设置与本机不同，合并已停止。请先备份本机，再明确选择替换。');
            const scopes=mode==='replace'?incoming.scopes:{...incoming.scopes,...before.scopes};if(Object.keys(scopes).length>300)throw Error('合并后资料设置超过300个范围。');
            const revision=Math.max(nextRevision(before),nextRevision(incoming));for(const [key,row]of Object.entries(scopes))if(mode==='replace'||!before.scopes[key])row.revision=revision;
            commit(ctx,{version:1,revision,scopes});
        },
    };
}
