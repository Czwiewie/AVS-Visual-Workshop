import {portableResource,encodePortable,decodePortable} from './full-backup.js';

export const RESOURCE_PACKAGE_LIMIT=64*1024*1024;
export const RESOURCE_KINDS=Object.freeze({prompt:'提示词与创作模板',artist:'画师串',style:'图片画风',outfit:'服装设计',comic:'漫画项目',excerpt:'图文摘录',identity:'人物视觉身份',layout:'漫画布局',material:'创作素材'});
const text=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';
const id=()=>globalThis.crypto?.randomUUID?.()??'resource-'+Date.now()+'-'+Math.random().toString(36).slice(2);
export function readCatalogResource(raw,{newId=false,uniqueId=id}={}) {
    if(!raw||typeof raw!=='object'||Array.isArray(raw)||!Object.hasOwn(RESOURCE_KINDS,raw.kind))throw Error('请选择支持的素材类型。');
    const name=text(raw.name,120);if(!name)throw Error('请给这份素材起个名字。');
    const resourceId=newId?uniqueId():text(raw.id,200)||uniqueId();
    if(!resourceId)throw Error('素材编号无效。');
    let source=text(raw.source,4000);
    if(source){try{const url=new URL(source);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error();for(const key of [...url.searchParams.keys()]){
        if(/(?:signature|credential|password|token|api[_-]?key|authorization|^key$|^auth$|^sig$)/i.test(key))url.searchParams.delete(key);
    }source=url.href;}catch{throw Error('来源请填写网页链接，或留空。');}}
    const tags=Array.isArray(raw.tags)?[...new Set(raw.tags.map(value=>text(value,40)).filter(Boolean))].slice(0,24):[];
    const category=typeof raw.category==='string'?text(raw.category,80):typeof raw.payload?.category==='string'?text(raw.payload.category,80):undefined;
    let licenseUrl=text(raw.licenseUrl,4000);if(licenseUrl){try{const url=new URL(licenseUrl);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error();licenseUrl=url.href;}catch{throw Error('许可来源请填写不含账号信息的网页链接，或留空。');}}
    const authors=(Array.isArray(raw.authors)?raw.authors:typeof raw.author==='string'?[raw.author]:[]).map(value=>text(value,200)).filter(Boolean).slice(0,24);
    return {id:resourceId,kind:raw.kind,name,description:text(raw.description,16000),tags,source,...(category?{category}:{}),
        ...(typeof raw.license==='string'&&raw.license.trim()?{license:text(raw.license,1000)}:{}),
        ...(licenseUrl?{licenseUrl}:{}),...(authors.length?{authors}:{}),
        ...(raw.spoiler===true?{spoiler:true}:{}),...(text(raw.releaseNotes,1800)?{releaseNotes:text(raw.releaseNotes,1800)}:{}),
        contentVersion:Number.isSafeInteger(raw.contentVersion)&&raw.contentVersion>0?raw.contentVersion:1,
        payload:portableResource(raw.payload??{}, {sharing:true}),favorite:!!raw.favorite,createdAt:Number(raw.createdAt)||Date.now(),updatedAt:Date.now(),
        provenance:raw.provenance?{importedFrom:text(raw.provenance.importedFrom,200),importedAt:Number(raw.provenance.importedAt)||Date.now()}:undefined};
}

export async function exportResourcePackage(resources,{title='AVS创作素材'}={}) {
    if(!Array.isArray(resources)||!resources.length||resources.length>2000)throw Error('请选择1—2000份素材。');
    const rows=resources.map(resource=>readCatalogResource(resource));
    const raw={format:'avs-resource-package',version:1,title:text(title,120),createdAt:new Date().toISOString(),
        resources:await encodePortable(rows.map(resource=>portableResource(resource,{sharing:true}))),
        notice:'仅供作为创作素材导入；不会自动改写正式角色档案或替换连接配置。'};
    const blob=new Blob([JSON.stringify(raw)],{type:'application/json'});
    if(blob.size>RESOURCE_PACKAGE_LIMIT)throw Error('分享包超过64 MiB，请减少原图数量。');
    return blob;
}

export function parseResourcePackage(textValue,{uniqueId=id}={}) {
    if(typeof textValue!=='string'||new Blob([textValue]).size>RESOURCE_PACKAGE_LIMIT)throw Error('素材包超过64 MiB。');
    let raw;try{raw=JSON.parse(textValue,(key,value)=>{if(['__proto__','constructor','prototype'].includes(key))throw Error();return value;});}catch{throw Error('素材包不是有效JSON。');}
    if(raw?.format!=='avs-resource-package'||raw.version!==1||!Array.isArray(raw.resources)||!raw.resources.length||raw.resources.length>2000)throw Error('不是支持的AVS素材包。');
    const rows=decodePortable(raw.resources);
    const resources=rows.map(row=>readCatalogResource({...row,provenance:{importedFrom:String(row.id??''),importedAt:Date.now()}},{newId:true,uniqueId}));
    if(new Set(resources.map(row=>row.id)).size!==resources.length)throw Error('导入编号重复，请重试。');
    return {format:raw.format,title:text(raw.title,120),resources};
}

/** Optional service contract: a public JSON feed. Local resources never depend on it. */
export async function fetchSharedCatalog(address,{fetcher=globalThis.fetch,signal,uniqueId=id}={}) {
    let url;try{url=new URL(address);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error();}catch{throw Error('共享目录请填写完整的HTTP或HTTPS地址。');}
    let response;try{response=await fetcher(url.href,{method:'GET',signal,credentials:'omit',headers:{Accept:'application/json'}});}catch(error){throw Error(signal?.aborted?'共享目录读取已停止或超时。本机素材仍可使用。':'共享目录暂时无法连接。本机素材仍可使用。');}
    if(!response.ok)throw Error('共享目录暂时无法读取：HTTP '+response.status+'。本机素材仍可使用。');
    const size=Number(response.headers?.get?.('content-length'));
    if(size>RESOURCE_PACKAGE_LIMIT)throw Error('共享目录过大。');
    const value=await response.text();if(new Blob([value]).size>RESOURCE_PACKAGE_LIMIT)throw Error('共享目录过大。');
    return parseResourcePackage(value,{uniqueId});
}

/** Existing IDs are compared inside the library write lock. A copy always gets a new ID. */
export function planResourceImport(resources,local,{kind='',conflict='copy',imageImport=false}={}) {
    if(!['copy','skip','replace'].includes(conflict))throw Error('请选择有效的冲突处理方式。');
    const byId=new Map(local.map(row=>[row.id,row]));
    const planned=[],counts={added:0,replaced:0,skipped:0};
    for(const row of resources){
        if(kind&&row.kind!==kind)continue;
        const originalId=imageImport?row.id:row.provenance?.importedFrom;
        const current=byId.get(originalId);
        if(current&&(imageImport||conflict==='skip')){
            counts.skipped++;
            continue;
        }
        if(current&&conflict==='replace'){
            if(current.kind!==row.kind)throw Error('同编号素材类型不同，请改用另存或跳过。');
            planned.push({...row,id:current.id,createdAt:current.createdAt,updatedAt:Date.now(),favorite:current.favorite});
            counts.replaced++;
        }else{
            if(byId.has(row.id))throw Error('导入编号与本机素材冲突，请重新读取素材包。');
            planned.push(row);
            counts.added++;
        }
    }
    if(new Set(planned.map(row=>row.id)).size!==planned.length)throw Error('所选素材包含有重复的覆盖目标。');
    return {resources:planned,counts};
}

const splitFilter=value=>String(value??'').split(/[,，]/).map(part=>part.trim().toLocaleLowerCase()).filter(Boolean);
export function filterSharedResources(resources,{query='',blockedAuthors='',blockedTags='',hideSpoilers=true}={}) {
    const term=query.trim().toLocaleLowerCase(),authors=new Set(splitFilter(blockedAuthors)),tags=new Set(splitFilter(blockedTags));
    return resources.filter(row=>{
        const authorNames=(row.authors??[]).map(value=>value.toLocaleLowerCase());
        const labels=(row.tags??[]).map(value=>value.toLocaleLowerCase());
        return !(hideSpoilers&&row.spoiler||authorNames.some(value=>authors.has(value))||labels.some(value=>tags.has(value)))
            && (!term||[row.name,row.description,...authorNames,...labels].join(' ').toLocaleLowerCase().includes(term));
    });
}
