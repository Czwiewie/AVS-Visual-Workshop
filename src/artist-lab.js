import {readArtistString} from './anime-art.js';
import {artistTemplateInput} from './artist-template.js';

export const ARTIST_LAB_TYPES=Object.freeze({auto:'自动识别',single:'单画师',mix:'组合画师串',style:'普通风格词'});
const string=(value,label,max)=>{if(value===undefined)return '';if(typeof value!=='string'||value.length>max)throw Error(label+'无效或过长，原文未截断。');return value;};
const id=value=>{const result=string(value,'画师串编号',200);if(!result||['__proto__','prototype','constructor'].includes(result))throw Error('画师串缺少有效稳定编号。');return result;};
export function artistRecipeSignature(raw){
    const value=JSON.stringify([id(raw.id),raw.positive,raw.negative??'',raw.mode??'raw']);
    let a=2166136261,b=2246822519;for(let i=0;i<value.length;i++){a=Math.imul(a^value.charCodeAt(i),16777619);b=Math.imul(b^value.charCodeAt(i),3266489917);}
    return 'artist-lab-v1:'+value.length+':'+(a>>>0).toString(16)+':'+(b>>>0).toString(16);
}
export function classifyArtistRecipe(raw){
    readArtistString(raw);const count=[...raw.positive.matchAll(/\bartist\s*:/gi)].length;
    return {type:count>1?'mix':count===1?'single':'style',explicitArtistTags:count,explanation:count?'按原串中显式 artist: 标签统计；不改原权重。':'未发现显式 artist: 标签；普通质量词、年份不当作画师。可手动指定分类。'};
}
export function normalizeArtistLabState(raw={version:1}){
    if(raw.version!==1||raw.entries!==undefined&&(!raw.entries||typeof raw.entries!=='object'||Array.isArray(raw.entries))||raw.blacklist!==undefined&&!Array.isArray(raw.blacklist))throw Error('画师管理资料格式不正确。');
    const entries={};for(const [key,value]of Object.entries(raw.entries??{})){
        id(key);if(!value||typeof value!=='object'||Array.isArray(value)||value.type!==undefined&&!Object.hasOwn(ARTIST_LAB_TYPES,value.type))throw Error('画师管理条目无效。');
        if(value.tags!==undefined&&!Array.isArray(value.tags)||value.exampleIds!==undefined&&!Array.isArray(value.exampleIds))throw Error('画师标签或例图编号无效。');
        const tags=[...new Set((value.tags??[]).map(row=>string(row,'标签',50).trim()).filter(Boolean))];if(tags.length>24)throw Error('每项最多24个标签。');
        const exampleIds=[...new Set((value.exampleIds??[]).map(id))];if(exampleIds.length>24)throw Error('每项最多24张例图。');
        const lastUsedAt=value.lastUsedAt??0,useCount=value.useCount??0;if(!Number.isFinite(lastUsedAt)||lastUsedAt<0||!Number.isSafeInteger(useCount)||useCount<0)throw Error('最近使用记录无效。');
        entries[key]={type:value.type??'auto',note:string(value.note,'备注',4000),tags,favorite:value.favorite===true,exampleIds,lastUsedAt,useCount};
    }
    if(Object.keys(entries).length>2000)throw Error('画师管理条目超过2000项。');
    const blacklist=[...new Set((raw.blacklist??[]).map(id))];if(blacklist.length>2000)throw Error('暂停参与名单过大。');
    return {version:1,entries,blacklist};
}
export function artistLabRows(artists,state,{query='',type='',favorite=false,showBlocked=false,sort='name'}={}){
    const settings=normalizeArtistLabState(state),needle=String(query).trim().toLocaleLowerCase(),known=new Set();
    const result=artists.map(artist=>{
        const key=id(artist.id);if(known.has(key))throw Error('画师串编号重复，请检查已保存资料。');known.add(key);const detected=classifyArtistRecipe(artist),meta=settings.entries[key]??{type:'auto',note:'',tags:[],favorite:false,exampleIds:[]};
        return {artist,meta,detected,type:meta.type==='auto'?detected.type:meta.type,blocked:settings.blacklist.includes(key),signature:artistRecipeSignature(artist)};
    }).filter(row=>(showBlocked||!row.blocked)&&(!favorite||row.meta.favorite)&&(!type||row.type===type)&&(!needle||[row.artist.name,row.artist.positive,row.meta.note,...row.meta.tags].some(value=>value.toLocaleLowerCase().includes(needle))));
    if(!['name','recent','leastRecent'].includes(sort))throw Error('画师列表排序无效。');
    return result.sort((a,b)=>sort==='recent'?(b.meta.lastUsedAt??0)-(a.meta.lastUsedAt??0)||a.artist.name.localeCompare(b.artist.name):sort==='leastRecent'?(a.meta.lastUsedAt??0)-(b.meta.lastUsedAt??0)||a.artist.name.localeCompare(b.artist.name):a.artist.name.localeCompare(b.artist.name));
}
export function updateArtistLabMetadata(state,artistId,patch){
    const next=normalizeArtistLabState(state),key=id(artistId);next.entries[key]={...(next.entries[key]??{}),...patch};return normalizeArtistLabState(next);
}
export function setArtistLabBlocked(state,artistId,blocked){
    const next=normalizeArtistLabState(state),key=id(artistId),set=new Set(next.blacklist);blocked?set.add(key):set.delete(key);next.blacklist=[...set];return normalizeArtistLabState(next);
}
export function recordArtistLabUsage(state,artistIds,now=Date.now()){
    if(!Number.isFinite(now)||now<0)throw Error('使用时间无效。');let next=normalizeArtistLabState(state);
    for(const artistId of new Set(artistIds)){const key=id(artistId),current=next.entries[key]??{};next=updateArtistLabMetadata(next,key,{lastUsedAt:now,useCount:(current.useCount??0)+1});}
    return next;
}
export function sampleArtistLabIds(artists,state,{count=2,seed=0}={}){
    const settings=normalizeArtistLabState(state),eligible=artists.map(row=>id(row.id)).filter(key=>!settings.blacklist.includes(key));
    if(!Number.isInteger(count)||count<1||count>8||!Number.isInteger(seed)||seed<0||seed>4294967295)throw Error('随机勾选数量或种子无效。');
    if(new Set(eligible).size!==eligible.length)throw Error('画师串编号重复，请先核对资料。');if(eligible.length<count)throw Error('可参与的方案不足'+count+'份，请手动勾选或解除暂停。');
    let n=seed>>>0;const random=()=>{n=(n+0x6D2B79F5)>>>0;let v=Math.imul(n^(n>>>15),1|n);v^=v+Math.imul(v^(v>>>7),61|v);return ((v^(v>>>14))>>>0)/4294967296;};
    for(let i=eligible.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[eligible[i],eligible[j]]=[eligible[j],eligible[i]];}
    return eligible.slice(0,count);
}
function weightedPositive(artist,weight){
    if(!Number.isFinite(weight)||weight<.1||weight>3||Math.round(weight*1000)!==weight*1000)throw Error('正向原串权重须为0.1—3，最多三位小数。');
    if(weight===1)return artist.positive;
    if(/\{\{(?:scene|negative)\}\}/.test(artist.positive))throw Error('含场景占位符的画师串不能整体加权。先在原编辑器拆开画风与画面，原串仍保留。');
    artistTemplateInput(artist);return String(weight)+'::'+artist.positive+'::';
}
/** This is a reviewable plan only; no model, image API or queue is started here. */
export function buildArtistExperiment({artists,state,selectedIds,scene,seeds=[7],mode='compare',weights=[.8,1,1.2],mixWeights,includeOriginal=true}={}){
    const setting=normalizeArtistLabState(state);if(!Array.isArray(artists)||!Array.isArray(selectedIds)||!selectedIds.length||selectedIds.length>8)throw Error('请选择1—8份现有画师方案。');
    if(new Set(selectedIds).size!==selectedIds.length)throw Error('同一画师方案不可重复选择。');
    if(!['compare','mix','rotate'].includes(mode))throw Error('请选择权重对照、原串组合或本次按图轮换。');
    const brief=string(scene,'同题测试画面',2400).trim();if(!brief)throw Error('请填写本次所有方案共用的测试画面。');
    if(!Array.isArray(seeds)||!seeds.length||seeds.length>2||new Set(seeds).size!==seeds.length||seeds.some(seed=>!Number.isInteger(seed)||seed<0||seed>4294967295))throw Error('请填写1—2个不同的固定种子（0—4294967295）。');
    const rows=selectedIds.map(key=>{id(key);const matches=artists.filter(row=>row.id===key);if(matches.length!==1)throw Error('所选画师串已移除或编号重复，请刷新列表。');if(setting.blacklist.includes(key))throw Error('所选方案已暂停参与组合，请先明确解除暂停。');const artist=matches[0];readArtistString(artist);return artist;});
    const variants=[],warnings=[];
    const append=(label,positive,negative,sourceIds,weightLabel)=>{
        const name='组合实验 '+(variants.length+1),value={...readArtistString({name,positive,negative}),mode:'raw'};
        artistTemplateInput(value);
        variants.push({id:'artist-lab-variant-'+(variants.length+1),label,artist:value,sourceIds:[...sourceIds],weightLabel});
    };
    if(mode==='rotate'){
        for(const artist of rows)append(artist.name+' · 本次逐图轮换',artist.positive,artist.negative??'',[artist.id],'原串原文，不自动加权');
        warnings.push('按图轮换仅限本次列出的实验顺序，不自动改剧情生图或角色卡的全局画风。');
    }else if(mode==='mix'){
        const scales=mixWeights??rows.map(()=>1);if(!Array.isArray(scales)||scales.length!==rows.length)throw Error('组合权重须与所选原串数量一致。');
        if(includeOriginal)for(const artist of rows)append(artist.name+' · 原串',artist.positive,artist.negative??'',[artist.id],'原串原文');
        append('按所选顺序组合',rows.map((artist,index)=>weightedPositive(artist,scales[index])).join(', '),rows.map(artist=>artist.negative??'').filter(Boolean).join(', '),rows.map(row=>row.id),'正向原串权重 '+scales.join(' / '));
    }else{
        if(!Array.isArray(weights)||!weights.length||weights.length>8||new Set(weights).size!==weights.length)throw Error('请填写1—8个不同的权重。');
        for(const artist of rows){
            if(includeOriginal)append(artist.name+' · 原串',artist.positive,artist.negative??'',[artist.id],'原串原文');
            for(const weight of weights){if(weight===1&&includeOriginal){warnings.push('原串与×1相同，合并为同一方案。');continue;}append(artist.name+' · 正向整体×'+weight,weightedPositive(artist,weight),artist.negative??'',[artist.id],'正向原串整体×'+weight);}
        }
    }
    const total=variants.length*seeds.length;if(total>8)throw Error('本次共需'+total+'张，超过8张上限。请减少方案、权重或种子；没有偷偷减少或扩大张数。');
    warnings.push('测试沿用当前生图连接、画幅及参数。正向整体权重也会影响原串内已有画面词；本工具不删改它们。','确认这里只加入待审阅队列，不立即调用模型。失败不会自动增加方案或张数。');
    const schedule=seeds.flatMap(seed=>variants.map(variant=>({sequence:0,variantId:variant.id,seed}))).map((row,index)=>({...row,sequence:index+1}));
    return {format:'avs-artist-experiment',version:1,scene:brief,seeds:[...seeds],variants,total,mode,schedule,warnings:[...new Set(warnings)],sourceSignatures:rows.map(row=>({id:row.id,signature:artistRecipeSignature(row)}))};
}
export function validateArtistExperimentSources(plan,artists){
    if(plan?.format!=='avs-artist-experiment'||plan.version!==1)throw Error('请重新预览实验方案。');
    for(const source of plan.sourceSignatures??[]){const matches=artists.filter(row=>row.id===source.id);if(matches.length!==1||artistRecipeSignature(matches[0])!==source.signature)throw Error('实验引用的画师串已改变或移除，请重新预览。原方案仍保留。');}
    return true;
}
