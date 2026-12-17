// Read only the BaiBai user preset fields. The source is neither cloned nor persisted.
// baibai-git/ST-BaiBai-Image 0.3.9, src/state/settings.ts (NaiPlan)
// and src/backends/nai.ts (naiQualityTags, naiUndesiredContent).
// Only pre-plan exports can inherit old channel-wide text.
import {ARTIST_NAME_LIMIT} from './anime-art.js';
import {artistEditorEntry} from './artist-editor-state.js';

const value=(o,k)=>o&&typeof o==='object'?Object.getOwnPropertyDescriptor(o,k)?.value:undefined;
const txt=(o,k)=>{const x=value(o,k);return typeof x==='string'?x:'';};
const first=(...args)=>args.find(x=>x?.trim())||'';
const sensitive=/(?:https?:\/\/|data:[\w+./-]+;base64,|\b(?:bearer|basic)\s+\S{8,}|\b(?:sk-|ghp_|github_pat_)[\w-]{6,}|(?:api[-_ ]?key|access[-_ ]?token|authorization|password|cookie)\s*["']?\s*[:=]|\beyJ[\w-]+\.[\w-]+\.[\w-]+)/i;
const keyFor=r=>JSON.stringify([r.positive?.trim(),r.negative?.trim()||'',r.importedRecipe?.qualityText?.trim()||'']);
const cleanName=s=>s.replace(/[\u0000-\u001f\u007f]/g,' ').trim();
const cut=(s,n)=>s.slice(0,n).replace(/[\uD800-\uDBFF]$/,'').trimEnd();
const MAX_FILE=16*1024*1024;
export const MIGRATION_LIMIT=2000; // same bound as the AVS workshop backup reader

export async function readBaiBaiFile(file){
    if(!file||file.size>MAX_FILE)throw Error('请选 16 MiB 以内、含柏宝绘画师串的 JSON。');
    try{return JSON.parse((await file.text()).replace(/^\uFEFF/,''));}
    catch{throw Error('读取 JSON 失败。请选择原始 JSON 文件。');}
}

function sourceNai(source,live){
    if(live)return value(value(source,'baibai_image'),'nai');
    if(Array.isArray(source))return {artistPresets:source};
    const extensions=value(source,'extension_settings')??value(source,'extensionSettings')??source;
    const target=value(extensions,'baibai_image')??extensions;
    return value(target,'nai')??target;
}

function chooseName(label,names,cursors){
    const base=cut(label,ARTIST_NAME_LIMIT);
    if(!names.has(base))return base;
    let n=cursors.get(base)??1;
    for(;;){
        const suffix=' · '+(++n);
        const name=cut(base,ARTIST_NAME_LIMIT-suffix.length)+suffix;
        if(!names.has(name)){cursors.set(base,n);return name;}
    }
}

export function planBaiBai(source,existing=[],live=false){
    const nai=sourceNai(source,live),list=value(nai,'artistPresets');
    if(!Array.isArray(list))throw Error(live?'本酒馆没有读到柏宝绘用户库。请先在柏宝绘保存画师串，或在下方读取现有 JSON。':'未找到柏宝绘的 nai.artistPresets 画师串列表。');
    const plans=value(nai,'plans');
    if(list.length>10000||Array.isArray(plans)&&plans.length>10000)throw Error('来源条目过多，请分批读取。');
    const rows=[],destinations=new Set(existing.map(a=>a.name)),cursors=new Map();
    const seen=new Map(existing.map(a=>[keyFor(a),a.name]));
    const legacy=!Array.isArray(plans);
    let active='';
    if(legacy)active=txt(nai,'activeArtistId');
    else {
        // Match activeNaiPlan() in BaiBai. An empty artistId deliberately
        // selects no artist. Never borrow an artist from an inactive plan.
        const selected=txt(nai,'activePlanId');
        let plan=value(plans,0);
        for(let i=0;selected&&i<plans.length;i++){
            const candidate=value(plans,i);
            if(txt(candidate,'id')===selected){plan=candidate;break;}
        }
        active=txt(plan,'artistId');
    }
    let byteCount=0,matched=false;
    const add=(item,idx)=>{
        const current=!!active&&!matched&&txt(item,'id')===active;
        if(current)matched=true;
        const reason=message=>rows.push({status:'skip',name:'来源第 '+(idx+1)+' 条',message});
        if(!item||typeof item!=='object'||Array.isArray(item))return reason('格式无效');
        const prompt=txt(item,'prompt');
        if(!prompt.trim())return reason('空串');
        const source=legacy?nai:null;
        const quality=first(txt(item,'quality'),txt(source,'qualityTags'));
        const negative=first(txt(item,'negative'),txt(source,'undesiredContent'),txt(source,'negativePrompt'));
        const group=cleanName(first(txt(item,'group'),txt(item,'groupName')));
        const title=cleanName(txt(item,'name'))||'柏宝绘画师串 '+(idx+1);
        const label=(group?group+' · ':'')+title;
        if([label,prompt,quality,negative].some(v=>sensitive.test(v)))return reason('包含网址、图片数据或疑似凭据');
        let entry;
        try{
            const name=cut(label,ARTIST_NAME_LIMIT);
            entry=artistEditorEntry({name,positive:prompt,negative,adaptive:false,
                importedRecipe:{version:1,naiSource:true,source:{kind:'file',label:'柏宝绘 · 用户画师串',producer:'ST-BaiBai-Image'},
                    ...(quality?{qualityText:quality}:{}),useSeed:false,useCount:false}});
        }catch{return reason('画师串格式或长度不符合工坊限制，未截断');}
        const key=keyFor(entry);
        if(seen.has(key)){
            rows.push({status:'same',current,name:cut(label,ARTIST_NAME_LIMIT),message:'与「'+seen.get(key)+'」内容相同'});
            return;
        }
        entry.name=chooseName(label,destinations,cursors);
        byteCount+=new TextEncoder().encode(JSON.stringify(entry)).byteLength;
        if(byteCount>MAX_FILE)throw Error('迁移后的画师库超过 16 MiB，请分批读取。');
        seen.set(key,entry.name);destinations.add(entry.name);
        rows.push({status:'new',name:entry.name,entry,current,renamed:label!==entry.name});
    };
    for(let i=0;i<list.length;i++)add(value(list,i),i);
    return {rows,sourceCount:list.length,available:Math.max(0,MIGRATION_LIMIT-existing.length)};
}

// Keep writes separate from preview. Recheck conflicts immediately before saving.
export function applyBaiBai({batch,selected,settings,uniqueId,save}){
    const old=settings.artistStrings,existing=old??[];
    if(!Array.isArray(existing))throw Error('工坊画师串列表不可用，请先核对备份。');
    const names=new Set(existing.map(r=>r.name)),ids=new Set(existing.map(r=>r.id)),keys=new Set(existing.map(keyFor));
    const additions=[];
    for(const [i,row] of batch.rows.entries()){
        if(!selected.has(i)||row.status!=='new')continue;
        const entry=artistEditorEntry(row.entry);
        const key=keyFor(entry),id=uniqueId();
        if(names.has(entry.name)||keys.has(key)||ids.has(id)||!id)throw Error('画师库已变化，请重新读取预览。');
        names.add(entry.name);keys.add(key);ids.add(id);
        additions.push({...entry,id});
    }
    if(!additions.length)throw Error('请先选择要迁移的画师串。');
    if(existing.length+additions.length>MIGRATION_LIMIT)throw Error('本次超过工坊备份的 2000 条容量，请减少勾选。');
    const next=[...existing,...additions];
    settings.artistStrings=next;
    try{save();}
    catch{
        if(old===undefined)delete settings.artistStrings;else settings.artistStrings=old;
        throw Error('酒馆保存失败，本次写入已撤回。');
    }
    return additions;
}
