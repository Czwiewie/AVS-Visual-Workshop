import {stripWorkshopMarkers} from './host-world-info.js';

export const PROMPT_CONTEXT_VERSION=1;
export const PROMPT_CONTEXT_TASKS={illustration:'插画提示词',comic:'漫画分镜',poster:'海报设计',style:'图片画风提取','reference-elements':'图片内容提取','art-review':'成图检查','comic-layout':'参考漫画版式','comic-dialogue':'已有图漫画对白','appearance-observation':'图片读取外貌','outfit-observation':'多图读取服装','wardrobe-proposal':'成图衣橱提案','pose-observation':'全图姿势观察','pose-refinement':'局部姿势复核',revision:'修改提示词'};
export const PROMPT_MACROS=Object.freeze({char:'角色卡名称',user:'玩家名称',selected_reply:'本轮正文',drawing_brief:'本轮要求',character_archive:'完整角色档案',world_info:'本次采用的资料条目'});
const creative=new Set(['illustration','comic','poster','revision']);
const text=(value,max,label)=>{
    if(typeof value!=='string'||value.length>max)throw Error(label+'须为文字，且不超过'+max+'字符。');return value;
};
const id=(value,label)=>{
    if(typeof value!=='string'||!value.trim()||value.length>200||['__proto__','prototype','constructor'].includes(value))throw Error(label+'无效。');return value;
};
const strings=(value,max,label)=>{
    if(!Array.isArray(value)||value.length>max||value.some(v=>typeof v!=='string'||v.length>300))throw Error(label+'格式不正确。');return [...new Set(value.filter(Boolean))];
};
const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
const copy=value=>structuredClone(value);

export function normalizePromptProfile(raw={}){
    if(!record(raw))throw Error('任务预设格式不正确。');
    const messages=raw.messages??[];
    if(!Array.isArray(messages)||messages.length>40)throw Error('每项任务最多40条预设消息。');
    const seen=new Set();let length=0;
    const normalized=messages.map((row,index)=>{
        if(!record(row)||!['system','user','assistant'].includes(row.role))throw Error('第'+(index+1)+'条消息角色无效。');
        const rowId=id(row.id??'message-'+index,'消息编号');if(seen.has(rowId))throw Error('消息编号重复。');seen.add(rowId);
        const content=text(row.content??'',64000,'预设消息');length+=content.length;
        return {id:rowId,role:row.role,enabled:row.enabled!==false,content};
    });
    if(length>250000)throw Error('任务预设文字过多，请拆成更少的适用条目。');
    const sampling={};
    for(const [key,min,max]of [['temperature',0,2],['top_p',0,1],['presence_penalty',-2,2],['frequency_penalty',-2,2]]){
        if(raw.sampling?.[key]===undefined)continue;
        const value=raw.sampling[key];if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)throw Error(key+'数值无效。');sampling[key]=value;
    }
    for(const key of ['max_tokens','max_completion_tokens']){
        const value=raw.sampling?.[key];if(value===undefined)continue;
        if(!Number.isInteger(value)||value<128||value>262144)throw Error('输出预算请用128—262144之间的整数，并以当前模型支持值为准。');sampling[key]=value;
    }
    if(sampling.max_tokens&&sampling.max_completion_tokens)throw Error('一次只能使用一种输出预算字段。');
    return {version:1,revision:Number.isInteger(raw.revision)&&raw.revision>0?raw.revision:1,enabled:raw.enabled===true,
        messages:normalized,sampling,stream:raw.stream===true};
}

export function normalizePromptSourceEntries(raw){
    if(!Array.isArray(raw)||raw.length>2000)throw Error('资料条目请使用数组，每次最多2000条。');
    const seen=new Set();let total=0;
    const rows=raw.map((row,index)=>{
        if(!record(row))throw Error('第'+(index+1)+'条资料格式不正确。');
        const rowId=id(String(row.id??row.uid??'entry-'+index),'资料编号'),book=String(row.book??row.bookName??'导入资料');
        const key=book+'\n'+rowId;if(seen.has(key))throw Error('同一本资料中的条目编号重复。');seen.add(key);
        const content=text(row.content??'',250000,'资料正文');total+=content.length;
        return {id:rowId,book:text(book,300,'资料名称'),title:text(String(row.title??row.comment??row.name??rowId),500,'条目名称'),
            content,keys:strings(row.keys??row.key??[],200,'触发词'),secondary:strings(row.secondary??row.keysecondary??[],200,'附加触发词'),
            constant:row.constant===true,disabled:row.disabled===true||row.disable===true,caseSensitive:row.caseSensitive===true,
            logic:row.logic==='and'?'and':'or',characterId:typeof row.characterId==='string'?row.characterId:'',
            revision:Number.isInteger(row.revision)&&row.revision>0?row.revision:1};
    });
    if(total>2*1024*1024)throw Error('导入资料正文超过2MB，请分开保存。');
    return rows;
}

export function normalizePromptSources(raw={}){
    if(!record(raw))throw Error('资料设置格式不正确。');
    return {version:1,enabled:raw.enabled===true,entries:normalizePromptSourceEntries(raw.entries??[]),
        selectedBooks:strings(raw.selectedBooks??[],200,'已选资料'),excludedIds:strings(raw.excludedIds??[],2000,'排除条目'),
        excludedCharacters:strings(raw.excludedCharacters??[],500,'排除人物'),maxCharacters:Number.isInteger(raw.maxCharacters)&&raw.maxCharacters>=1000&&raw.maxCharacters<=1000000?raw.maxCharacters:100000};
}

/** Explicitly supported local rules only; this does not emulate ST's entire lore engine. */
export function activatePromptSources(raw,selectedReply=''){
    const settings=normalizePromptSources(raw),adopted=[],receipt=[];
    const scan=stripWorkshopMarkers(selectedReply),folded=scan.toLocaleLowerCase();
    for(const entry of settings.entries){
        const key=entry.book+'\n'+entry.id;
        let state='inactive',reason='本轮没有命中触发词';
        const haystack=entry.caseSensitive?scan:folded;
        const matches=values=>values.filter(value=>haystack.includes(entry.caseSensitive?value:value.toLocaleLowerCase()));
        const primary=matches(entry.keys),secondary=matches(entry.secondary);
        if(!settings.enabled)reason='尚未开启这组资料';
        else if(!settings.selectedBooks.includes('*')&&!settings.selectedBooks.includes(entry.book))reason='未选择这本资料';
        else if(entry.disabled){state='excluded';reason='条目已停用';}
        else if(settings.excludedIds.includes(key)||settings.excludedIds.includes(entry.id)){state='excluded';reason='已在本次排除名单中';}
        else if(entry.characterId&&settings.excludedCharacters.includes(entry.characterId)){state='excluded';reason='人物已在排除名单中';}
        else if(entry.constant){state='adopted';reason='常驻条目';}
        else if(primary.length&&(!entry.secondary.length||(entry.logic==='and'?secondary.length===entry.secondary.length:secondary.length>0))){state='adopted';reason='命中触发词：'+[...primary,...secondary].join('、');}
        if(state==='adopted'){
            const content=stripWorkshopMarkers(entry.content);
            if(content.trim())adopted.push({id:entry.id,book:entry.book,title:entry.title,revision:entry.revision,content});
            else {state='excluded';reason='条目只有 AVS 工具标记';}
        }
        receipt.push({id:entry.id,book:entry.book,title:entry.title,revision:entry.revision,state,reason});
    }
    const characters=adopted.reduce((n,row)=>n+row.content.length,0);
    return {adopted,receipt,characters,overBudget:characters>settings.maxCharacters,maxCharacters:settings.maxCharacters,
        ruleScope:'仅支持常驻、文字触发词、附加词和显式排除；不是酒馆完整世界书激活规则'};
}

export function expandPromptMacros(content,values={}){
    const unresolved=new Set();
    const expanded=content.replace(/\{\{([^{}]*)\}\}/g,(whole,name)=>{
        const key=name.trim().toLowerCase();
        if(!Object.hasOwn(PROMPT_MACROS,key)){unresolved.add(whole);return whole;}
        const value=values[key]??'';
        return typeof value==='string'?value:JSON.stringify(value);
    });
    return {content:expanded,unsupported:[...unresolved]};
}

export function preparePromptContext(config={},task,content){
    const enabledTask=Object.hasOwn(PROMPT_CONTEXT_TASKS,task);
    const profile=normalizePromptProfile(enabledTask?config.taskPromptProfiles?.[task]??{}:{});
    let input={},parsed=false;if(typeof content==='string'){try{input=JSON.parse(content);parsed=record(input);if(!parsed)input={};}catch{}}
    const selectedReply=typeof input.selectedReply==='string'?input.selectedReply:'';
    const sources=creative.has(task)?activatePromptSources(config.promptSources??{},selectedReply):{adopted:[],receipt:[],characters:0,overBudget:false};
    if(sources.overBudget)throw Error('本轮采用的资料有'+sources.characters+'字符，超过已设的'+sources.maxCharacters+'字符。请减少资料条目；正文和角色档案没有被删减。');
    let finalContent=content;
    if(sources.adopted.length&&parsed)finalContent=JSON.stringify({...input,selectedWorldInfo:sources.adopted,worldInfoScope:sources.ruleScope});
    const values={char:String(config.promptMacroContext?.char??''),user:String(config.promptMacroContext?.user??''),selected_reply:selectedReply,
        drawing_brief:input.drawingBrief??input.design?.brief??input.posterDirections??input.directions??'',
        character_archive:input.optionalAppearance??input.character??[],world_info:sources.adopted};
    const warnings=[];
    const messages=profile.enabled?profile.messages.filter(row=>row.enabled&&row.content.trim()).map(row=>{
        const expanded=expandPromptMacros(row.content,values);warnings.push(...expanded.unsupported);return {role:row.role,content:expanded.content};
    }):[];
    return {content:finalContent,messages,sampling:profile.enabled?profile.sampling:{},stream:profile.enabled?profile.stream:undefined,
        profileEnabled:profile.enabled,receipt:{kind:'prompt-context',version:1,task,profileRevision:profile.enabled?profile.revision:null,
            messages:messages.map((row,index)=>({index,role:row.role,characters:row.content.length})),unsupportedMacros:[...new Set(warnings)],sources:sources.receipt,sourceCharacters:sources.characters}};
}

export function createPromptContextStore(host,{onError=()=>{}}={}){
    const key='avs-prompt-context-v1';let state={version:1,profiles:{},sources:normalizePromptSources()};
    const restores=new WeakMap();
    try{
        const raw=JSON.parse(host.localStorage?.getItem(key)??'null');
        if(raw){for(const [task,profile]of Object.entries(raw.profiles??{}))if(Object.hasOwn(PROMPT_CONTEXT_TASKS,task))state.profiles[task]=normalizePromptProfile(profile);state.sources=normalizePromptSources(raw.sources??{});}
    }catch{onError('提示词任务设置未能完整读取，原记录未删除。');}
    function persist(){try{state.writeToken=host.crypto?.randomUUID?.()??String(Date.now())+'-'+Math.random().toString(36);host.localStorage.setItem(key,JSON.stringify(state));return true;}catch{onError('任务设置还没存好，当前填写仍保留。请检查本机存储。');return false;}}
    return {read:()=>copy(state),readForTask:task=>copy(state.profiles[task]??normalizePromptProfile()),
        connectionSettings:()=>({taskPromptProfiles:copy(state.profiles),promptSources:copy(state.sources)}),
        saveProfile(task,value){if(!Object.hasOwn(PROMPT_CONTEXT_TASKS,task))throw Error('请选择有效任务。');const next=normalizePromptProfile(value);next.revision=(state.profiles[task]?.revision??0)+1;state.profiles[task]=next;return persist();},
        saveSources(value){state.sources=normalizePromptSources(value);return persist();},
        export:()=>({format:'avs-prompt-context',version:1,...copy(state)}),
        import(raw){if(!record(raw)||raw.format!=='avs-prompt-context'||raw.version!==1)throw Error('这不是支持的AVS任务设置文件。');const next={version:1,profiles:{},sources:normalizePromptSources(raw.sources??{})};for(const [task,value]of Object.entries(raw.profiles??{}))if(Object.hasOwn(PROMPT_CONTEXT_TASKS,task))next.profiles[task]=normalizePromptProfile(value);state=next;return persist();},
        importWithReceipt(raw){
            const stored=host.localStorage?.getItem(key)??null,before=stored?JSON.parse(stored):{version:1,profiles:{},sources:normalizePromptSources()};
            const prior=copy(state);if(!this.import(raw)){state=prior;throw Error('提示词任务设置未能保存。');}
            const receipt=Object.freeze({kind:'prompt-context-restore'});restores.set(receipt,{before,expectedRaw:host.localStorage.getItem(key),rolledBack:false});return receipt;
        },
        rollbackRestore(receipt){
            const saved=restores.get(receipt);if(!saved)throw Error('提示词任务设置缺少本次回退凭据。');if(saved.rolledBack)return;
            if(host.localStorage.getItem(key)!==saved.expectedRaw)throw Error('提示词任务设置在恢复后又有新修改，已保留新内容，不覆盖回退。');
            const prior=copy(state);state=copy(saved.before);if(!persist()){state=prior;throw Error('提示词任务设置未能回退。');}saved.rolledBack=true;
        }};
}
