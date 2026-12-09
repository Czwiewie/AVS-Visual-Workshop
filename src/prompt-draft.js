// A project draft is editable. A confirmed task is a separate immutable copy.
// Source records contain version identifiers only, never API credentials or pixels.
const kinds=new Set(['illustration','poster','comic']);
const blocked=/^(?:__proto__|constructor|prototype)$/;
const secret=/(?:password|authorization|cookie|api[_-]?key|access[_-]?token|secret|credentials|imageData|base64)/i;
const clone=value=>structuredClone(value);

function safeRecord(value,label) {
    if(!value || typeof value!=='object' || Array.isArray(value) || ![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw Error(label+'格式不正确。');
    for(const key of Object.keys(value))if(blocked.test(key))throw Error(label+'含无效字段。');
    return value;
}
function sourceValue(value,depth=0) {
    if(depth>12)throw Error('资料版本层级过多。');
    if(value===null || ['string','boolean'].includes(typeof value))return value;
    if(typeof value==='number' && Number.isFinite(value))return value;
    if(Array.isArray(value))return value.map(item=>sourceValue(item,depth+1));
    safeRecord(value,'资料版本');
    return Object.fromEntries(Object.keys(value).sort().map(key=>{
        if(secret.test(key) || key==='key' || key==='token')throw Error('资料版本中不能保存密钥或图片内容。');
        return [key,sourceValue(value[key],depth+1)];
    }));
}
export function promptSourceVersion(source) {
    return sourceValue(safeRecord(source,'资料版本'));
}
export function promptSourceKey(source) {return JSON.stringify(promptSourceVersion(source));}
function fieldsValue(raw) {
    safeRecord(raw,'提示词字段');
    const entries=Object.entries(raw);
    if(entries.length>200)throw Error('提示词字段过多。');
    return Object.fromEntries(entries.map(([key,value])=>{
        if(!key || key.length>200 || typeof value!=='string' || value.length>250000)throw Error('提示词字段无效或过长。');
        return [key,value];
    }));
}

export function createPromptDraft({id,kind='illustration',source={},fields={},manual=false,now=Date.now()}={}) {
    if(typeof id!=='string' || !id || id.length>200 || !kinds.has(kind))throw Error('提示词草稿缺少有效项目。');
    const generated=fieldsValue(fields);
    return {version:1,id,kind,manual:manual===true,revision:1,source:promptSourceVersion(source),
        generated:clone(generated),fields:clone(generated),updatedAt:now,sourceChoice:'current',conflicts:[]};
}
export function editPromptDraft(draft,values,{now=Date.now()}={}) {
    const incoming=fieldsValue(values);
    for(const key of Object.keys(incoming))if(!Object.hasOwn(draft.fields,key))throw Error('这项提示词字段已不在当前请求中，请更新后再编辑。');
    return {...clone(draft),fields:{...draft.fields,...incoming},revision:draft.revision+1,updatedAt:now};
}
export function assessPromptDraft(draft,currentSource) {
    const current=promptSourceVersion(currentSource),changed=[];
    for(const key of new Set([...Object.keys(draft.source),...Object.keys(current)])) {
        if(JSON.stringify(draft.source[key])!==JSON.stringify(current[key]))changed.push(key);
    }
    return {changed:changed.length>0,changedSources:changed,
        userEdited:Object.keys(draft.fields).some(key=>draft.fields[key]!==draft.generated[key]),
        message:changed.length?'资料变了，请更新这份提示词，或明确保留原来的版本。':''};
}

/** Three-way merge. User edits win; changed generated fields become visible conflicts. */
export function refreshPromptDraft(draft,{source,fields,now=Date.now()}={}) {
    const next=fieldsValue(fields),merged={},conflicts=[];
    for(const key of new Set([...Object.keys(draft.fields),...Object.keys(next)])) {
        const oldGenerated=draft.generated[key],user=draft.fields[key];
        const edited=user!==oldGenerated;
        if(edited) {
            merged[key]=user;
            if(!Object.hasOwn(next,key))conflicts.push({key,kind:'removed-field',previous:oldGenerated??'',user,generated:null});
            else if(next[key]!==oldGenerated && next[key]!==user)conflicts.push({key,kind:'both-changed',previous:oldGenerated??'',user,generated:next[key]});
        } else if(Object.hasOwn(next,key))merged[key]=next[key];
    }
    return {...clone(draft),source:promptSourceVersion(source),generated:clone(next),fields:merged,
        sourceChoice:'current',conflicts,revision:draft.revision+1,updatedAt:now};
}

/** Explicitly keep the old sources. The choice does not silently adopt new facts. */
export function retainPromptDraftSource(draft,currentSource,{now=Date.now()}={}) {
    return {...clone(draft),sourceChoice:'retained',retainedAgainst:promptSourceVersion(currentSource),
        revision:draft.revision+1,updatedAt:now};
}
export function resolvePromptDraftConflict(draft,key,choice,{now=Date.now()}={}) {
    const row=draft.conflicts.find(item=>item.key===key);
    if(!row || !['user','generated'].includes(choice))throw Error('请为这项变化选择使用哪一份文字。');
    const next=clone(draft);
    if(choice==='generated') {
        if(row.generated===null)delete next.fields[key];
        else next.fields[key]=row.generated;
    }
    next.conflicts=next.conflicts.filter(item=>item.key!==key);next.revision++;next.updatedAt=now;return next;
}

export function confirmPromptDraft(draft,currentSource,{now=Date.now()}={}) {
    const state=assessPromptDraft(draft,currentSource);
    const retained=draft.sourceChoice==='retained' && promptSourceKey(draft.retainedAgainst)===promptSourceKey(currentSource);
    if(state.changed && !retained)throw Error(state.message);
    if(draft.conflicts?.length)throw Error('先处理提示词里尚未确认的变化。');
    // The returned object is independent of the live editor and source records.
    return {version:1,draftId:draft.id,draftRevision:draft.revision,kind:draft.kind,confirmedAt:now,
        source:clone(draft.source),sourceChoice:draft.sourceChoice,fields:clone(draft.fields)};
}
