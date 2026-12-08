import {assertNaiArtist} from './nai-artist-policy.js';
import {resolveNaiConnection} from './nai-relay.js';

const modelsSource='https://docs.novelai.net/en/image/models/';
const qualitySource='https://docs.novelai.net/en/image/qualitytags/';
const imagePaths=new Set(['/ai/generate-image','/ai/generate-image-stream']);
const tags=new Set(['best quality','amazing quality','masterpiece','top aesthetic','very aesthetic']);
const limits={
    'nai-diffusion-4-5-full':{value:512,unit:'T5 tokens',scope:'全局与逐角色提示词合用'},
    'nai-diffusion-5-full':{value:1471,unit:'有效 tokens',scope:'全局提示词，未公布逐角色额度'},
};
const count=text=>[...text].length;
const textBoundary=/(?:^|[\s,])text\s*:/i;
const editorText=text=>text.replace(/\r\n?/g,'\n');

function officialRoute(connection,request) {
    if(connection.imageProvider!=='official'||!imagePaths.has(request.path))return false;
    try {
        const url=new URL(connection.imageBase||connection.naiBase);
        return url.origin==='https://image.novelai.net'&&!url.username&&!url.password&&!url.search&&!url.hash&&
            (url.pathname==='/'||imagePaths.has(url.pathname.replace(/\/$/,'')));
    }catch{return false;}
}

export function naiPromptBudgetRoute(connection,request) {
    if(!connection)return;
    const route=resolveNaiConnection(connection),parameters=request.body?.parameters??request.body?.nai?.parameters;
    if(route.imageProtocol!=='nai'||!parameters||!request.model||request.body.model!==request.model)return;
    const isOfficial=officialRoute(route,request),published=isOfficial&&Object.hasOwn(limits,request.model)?limits[request.model]:undefined;
    const transport=request.path==='/ai/generate-image-stream'?'流式原生':
        request.path==='/images/generations'?(route.naiRelayPayload==='nai-extension'?'图片 JSON · NAI 扩展':'图片 JSON · 原生参数'):'原生 JSON';
    return {model:request.model,isOfficial,endpointLabel:route.naiEndpointLabel||(isOfficial?'NovelAI 官方':'当前 NAI 接入点'),
        transport,published,quality:parameters.qualityToggle===true};
}

// Only whole, unweighted, repeated decorative tags may be shortened. Ambiguous
// punctuation, literal rendered text, weighted syntax and all prose stay intact.
function topLevelParts(text) {
    const boundary=textBoundary.exec(text)?.index??text.length,parts=[],nesting=[];
    let start=0,quoted='',weighted=false;
    for(let i=0;i<boundary;i++){
        const c=text[i],last=nesting.at(-1);
        if(c==='\\'){i++;continue;}
        if(quoted){if(quoted===c)quoted='';continue;}
        if(c==='"'||c==='“'||c==='‘'||c==="'"&&!(/[\p{L}\p{N}]/u.test(text[i-1]??'')&&/[\p{L}\p{N}]/u.test(text[i+1]??''))){
            quoted=({'“':'”','‘':'’'})[c]??c;continue;
        }
        if(c===':'&&text[i+1]===':'){weighted=!weighted;i++;continue;}
        if(c==='('||c==='['||c==='{')nesting.push(({'(':')','[':']','{':'}'})[c]);
        else if(c===')'||c===']'||c==='}'){if(last!==c)return [];nesting.pop();}
        else if(c===','&&!weighted&&!nesting.length){parts.push({start,end:i});start=i+1;}
    }
    if(quoted||weighted||nesting.length)return [];
    if(boundary===text.length)parts.push({start,end:boundary});
    return parts;
}

function artistFragments(connection,style,baseline,key) {
    const artist=style?.artist??connection.artistString;
    if(!artist)return [];
    let template;
    try{template=assertNaiArtist(connection,artist)?.[key];}catch{return null;}
    const slot=key==='positive'?'{{scene}}':'{{negative}}';
    return (template??'').split(slot).filter(fragment=>fragment&&baseline.includes(fragment));
}

function artistSegments(fragments,current,forEditor=false) {
    if(fragments===null)return null;
    const spans=[];
    let previous=0;
    for(const fragment of fragments){
        const comparison=forEditor?editorText(fragment):fragment;
        const start=current.indexOf(comparison,previous);
        if(start<0)return null;
        spans.push({start,end:start+comparison.length,fragment});
        previous=start+comparison.length;
    }
    return spans;
}

/** Textareas normalize line endings; preserve byte-exact locked text on the wire. */
export function naiReviewInputValue(entry,field,value) {
    if(!naiPromptBudgetRoute(entry.connection,entry.request)||!field.value.includes('\r'))return value;
    if(value===editorText(field.value))return field.value;
    if(!['positive','negative'].includes(field.key))return value;
    const spans=artistSegments(artistFragments(entry.connection,entry.style,field.value,field.key),value,true);
    if(!spans?.length)return value;
    let cursor=0;
    return spans.map(({start,end,fragment})=>{const prefix=value.slice(cursor,start);cursor=end;return prefix+fragment;}).join('')+value.slice(cursor);
}

export function validateNaiBudgetArtist(entry,fields,values) {
    if(!naiPromptBudgetRoute(entry.connection,entry.request))return;
    for(const field of fields){
        if(!['positive','negative'].includes(field.key))continue;
        const value=values[field.key]??field.value;
        if(value!==field.value&&artistSegments(artistFragments(entry.connection,entry.style,field.value,field.key),value)===null)
            throw Error(field.label+'中的画师串已改变。请保留锁定原文与顺序；需换串时请返回画风设置。');
    }
}

function repeatedTags(text,locked) {
    if(locked===null)return [];
    const known=new Set(),removed=[];
    for(const {start,end} of topLevelParts(text)){
        const original=text.slice(start,end),tag=original.trim();
        if(!tags.has(tag))continue;
        if(known.has(tag)&&start>0&&!locked.some(span=>start-1<span.end&&end>span.start))removed.push({start:start-1,end,text:original.trim()});
        known.add(tag);
    }
    return removed;
}

function visibleTagCounts(text) {
    const known=topLevelParts(text).map(({start,end})=>text.slice(start,end).trim()).filter(tag=>tags.has(tag));
    return {entries:known.length,characters:known.reduce((sum,tag)=>sum+count(tag),0)};
}

function shorten(text,removed) {
    let cursor=0;
    return removed.map(({start,end})=>{const before=text.slice(cursor,start);cursor=end;return before;}).join('')+text.slice(cursor);
}

export function inspectNaiPromptBudget(entry,fields,target,resolvedFields) {
    const route=naiPromptBudgetRoute(entry.connection,entry.request);
    if(!route)return;
    const global=fields.find(row=>row.key==='positive'),globalValue=global?.value??'';
    const locked=artistSegments(artistFragments(entry.connection,entry.style,global?.baseline??'','positive'),globalValue);
    const removed=repeatedTags(globalValue,locked),after=shorten(globalValue,removed);
    // The field counts share a unit but the published model scopes need not.
    const removableCharacters=count(globalValue)-count(after);
    const rows=fields.map(({key,label,value})=>{
        const wireText=resolvedFields?.[key]??value,characters=count(wireText),visibleTags=visibleTagCounts(wireText);
        return {key,label,characters,visibleTags,otherCharacters:characters-visibleTags.characters,
            protectedCharacters:key==='positive'?Math.max(0,characters-removableCharacters):characters};
    });
    const total=rows.reduce((sum,row)=>sum+row.characters,0),overTarget=Number.isSafeInteger(target)&&target>0&&total>target;
    const overConfigured=fields.some(({key,value})=>{
        const limit=entry.request.promptCharacterLimits?.[key];
        return Number.isSafeInteger(limit)&&limit>0&&(resolvedFields?.[key]??value).length>limit;
    });
    const proposal=(overTarget||overConfigured)&&removed.length?{before:globalValue,after,removed:removed.map(row=>row.text)}:null;
    return {...route,rows,total,overTarget,overConfigured,proposal};
}

function element(document,tag,text) {
    const node=document.createElement(tag);
    if(text!==undefined)node.textContent=text;
    return node;
}

export function renderNaiPromptBudget(document,entry,fields,inputs,readReferences) {
    if(!naiPromptBudgetRoute(entry.connection,entry.request))return;
    const root=element(document,'details'),title=element(document,'summary','NAI 提示词预算');
    root.dataset.naiPromptBudget='';root.className='studio-card studio-stack';root.open=true;
    const route=element(document,'p'),method=element(document,'p'),sizes=element(document,'ul');
    const locked=element(document,'details'),lockedTitle=element(document,'summary','查看受保护内容'),
        description=element(document,'p','画师串原文与顺序、手写权重、人物归属、明确动作和自由文本保留。整理只建议移去重复、无权重的可选全局画质标签。');
    const artist=entry.style?.artist??entry.connection.artistString;
    locked.append(lockedTitle,description);
    if(artist){
        const raw=element(document,'pre',[artist.positive,artist.negative].filter(value=>typeof value==='string'&&value.length).join('\n\n'));
        raw.dataset.budgetArtistRaw='';raw.style.whiteSpace='pre-wrap';raw.style.overflowWrap='anywhere';
        locked.append(raw);
    }
    const label=element(document,'label','本次可选字符整理目标'),target=element(document,'input');
    target.type='number';target.min='1';target.max='250000';target.step='1';target.inputMode='numeric';target.dataset.budgetCharacterTarget='';
    label.append(target);
    const status=element(document,'p');status.className='studio-note';status.setAttribute('role','status');
    const preview=element(document,'button','预览一次整理');preview.type='button';preview.dataset.budgetPreview='';preview.hidden=true;
    const compare=element(document,'fieldset');compare.dataset.budgetDiff='';compare.hidden=true;
    const legend=element(document,'legend','全局正向对照'),beforeLabel=element(document,'label','原稿'),afterLabel=element(document,'label','整理后');
    const before=element(document,'textarea'),after=element(document,'textarea'),diffNote=element(document,'p');
    before.readOnly=after.readOnly=true;before.rows=after.rows=5;beforeLabel.append(before);afterLabel.append(after);
    const keep=element(document,'button','保留原稿'),apply=element(document,'button','采纳并重新确认');
    keep.type=apply.type='button';keep.dataset.budgetKeep='';apply.dataset.budgetApply='';
    const actions=element(document,'div');actions.className='studio-row';actions.append(keep,apply);
    compare.append(legend,diffNote,beforeLabel,afterLabel,actions);
    const exportLabel=element(document,'label','确认时下载本次实际审阅稿（含提示词）'),exportBox=element(document,'input');
    exportBox.type='checkbox';exportBox.dataset.reviewExport='';exportLabel.className='studio-check';exportLabel.prepend(exportBox);

    let offered=false,last;
    const report=()=>{
        const preview=readReferences?.().values,draft=fields.map(field=>({...field,baseline:field.value,
            value:naiReviewInputValue(entry,field,inputs[field.key].value)}));
        const resolved=preview&&Object.fromEntries(fields.map(field=>[field.key,naiReviewInputValue(entry,field,preview[field.key])]));
        return inspectNaiPromptBudget(entry,draft,target.valueAsNumber,resolved);
    };
    function update(){
        const data=report();
        route.textContent=data.endpointLabel+' · '+data.transport+' · '+data.model;
        method.replaceChildren(document.createTextNode(data.published?
            '官方估算上限约 '+data.published.value+' '+data.published.unit+'（'+data.published.scope+'）。':
            '当前线路及确切型号的 token 上限未知。'));
        if(data.published){
            const source=element(document,'a','NovelAI 官方型号说明');source.href=modelsSource;source.target='_blank';source.rel='noopener noreferrer';
            method.append(' ',source);
        }
        if(data.quality&&data.isOfficial){
            const source=element(document,'a','官方画质预设占用说明');source.href=qualitySource;source.target='_blank';source.rel='noopener noreferrer';
            method.append(' 开启了额外画质标签。 ',source);
        }
        method.append(' 标签和自然语言均计 Unicode 字符。仅单列能明确识别的裸画质标签，其他标签、自然语言与分隔符合计。未找到可核验的分词与拼接契约，已用 token 和剩余额度未知。');
        sizes.replaceChildren(...data.rows.map(row=>{
            const tags=row.visibleTags.entries?' · 明确画质标签 '+row.visibleTags.entries+' 项（'+row.visibleTags.characters+' 字符） · 其余 '+row.otherCharacters+' 字符':'';
            const item=element(document,'li',row.label+' '+row.characters+' 字符'+tags+' · 本地整理保护 '+row.protectedCharacters+' 字符');
            item.dataset.budgetField=row.key;
            return item;
        }));
        const references=readReferences?.();
        status.textContent='合计 '+data.total+' 字符。'+(references?.pending?' 人物或套装引用未完成预览，暂计草稿字符。':
            references?.values?' 已计入人物或套装引用展开后的发送文本。':'')+(data.overTarget?' 超过本次字符整理目标。':
            data.overConfigured?' 超过当前连接登记的字符限制。':' 字符整理目标由本次审阅自行设定。')+
            ((data.overTarget||data.overConfigured)&&!data.proposal?' 未找到可自动整理的重复画质标签，仍可手动编辑。':'');
        preview.hidden=offered||!data.proposal;
        if(last&&JSON.stringify(last)!==JSON.stringify(data.proposal)){
            compare.hidden=true;last=null;
            status.append(' 内容已变化，原整理预览已失效。');
        }
    }
    preview.onclick=()=>{
        const data=report();
        if(offered||!data.proposal)return;
        offered=true;last=data.proposal;compare.hidden=false;preview.hidden=true;
        before.value=last.before;after.value=last.after;
        diffNote.textContent='建议移去重复标签：'+last.removed.join('、')+'。人物字段和负向原样保留。';
    };
    keep.onclick=()=>{compare.hidden=true;last=null;update();status.append(' 已保留当前原稿。');};
    apply.onclick=()=>{
        if(!last||JSON.stringify(last)!==JSON.stringify(report().proposal))return;
        const selected=last;compare.hidden=true;last=null;
        inputs.positive.value=selected.after;inputs.positive.dispatchEvent(new Event('input',{bubbles:true}));
        update();status.append(' 整理已写入草稿。核对实际字段后请再次确认。');
    };
    for(const input of [...Object.values(inputs),target])input.addEventListener('input',update);
    root.append(title,route,method,sizes,locked,label,status,preview,compare,exportLabel);
    update();
    return {root,exportBox,update,pending:()=>Boolean(last)};
}
