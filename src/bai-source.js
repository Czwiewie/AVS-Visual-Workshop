// BaiBai 0.3.9 / SillyTavern extension_settings. Only copy the image extension and its three shared stores.
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const keyNames=/^(?:.*(?:key|password|authorization|cookie|token|secret|credential)s?|auth|headers?|session|bearer)$/i;
const fields=['enabled','ui','storage','defaultBackend','webui','comfyui','nai','channels','assignments','apiPresets','excludes','autoTag','taskPresets','recipes','presets'];
export const arr=x=>Array.isArray(x)?x:[];
export const str=(x,fallback='')=>typeof x==='string'?x:fallback;
export function baseUrl(value){
    if(!value)return '';
    try{
        const u=new URL(value);
        if(!['https:','http:'].includes(u.protocol)||u.username||u.password)return '';
        return (u.origin+u.pathname).replace(/\/+$/,'');
    }catch{return '';}
}
export function contentId(value){
    const text=JSON.stringify(value,(_key,x)=>record(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);let a=2166136261,b=0x9747b28c;
    for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b^c,2246822519)^(b>>>15);}
    return (a>>>0).toString(36)+'-'+(b>>>0).toString(36);
}
export function cleanBai(value,depth=0,graph=false){
    if(depth>35)throw Error('柏宝绘配置嵌套过深。');
    if(Array.isArray(value))return value.map(item=>cleanBai(item,depth+1,graph));
    if(!record(value))return value;
    const out={};
    for(const k of Object.keys(value)){
        if(['__proto__','prototype','constructor'].includes(k))throw Error('柏宝绘配置字段无效。');
        if(!['maxTokens','max_tokens','maxCompletionTokens','modelKeys','cardKey','groupKey','fingerprint'].includes(k)&&keyNames.test(k)){
            if(graph&&value[k])throw Error('工作流内含连接凭据，请先移除后再导入。');
            continue;
        }
        let v=value[k];
        if(typeof v==='function'||v===undefined)continue;
        if(typeof v==='string'&&/^(?:baseUrl|url|base|endpoint|apiUrl)$/i.test(k))v=baseUrl(v);
        if(k==='workflow'&&typeof v==='string'&&v.trim()){
            let graphData;try{graphData=JSON.parse(v);}catch{throw Error('柏宝绘工作流 JSON 无效，请修复后重试。');}
            v=JSON.stringify(cleanBai(graphData,depth+1,true));
        }
        if(typeof v==='string'&&v.length>2097152)throw Error('柏宝绘单项配置超过 2 MiB，请拆分后导入。');
        out[k]=cleanBai(v,depth+1,graph||k==='workflow');
    }
    return out;
}
export function readBaiSource(input){
    let raw=input;
    if(typeof input==='string')try{raw=JSON.parse(input.replace(/^\uFEFF/,''));}catch{throw Error('请选择有效的 JSON 文件。');}
    const ext=raw?.extension_settings??raw?.extensionSettings??raw?.settings?.extension_settings??raw?.settings??raw;
    let src=ext?.baibai_image??ext;
    if(typeof src==='string')try{src=JSON.parse(src);}catch{throw Error('柏宝绘设置无法解析。');}
    if(Array.isArray(src))src={artistPresets:src};
    if(!record(src))throw Error('没有找到柏宝绘设置。');
    const scoped=Object.fromEntries(fields.filter(k=>Object.hasOwn(src,k)).map(k=>[k,src[k]]));
    if(!record(src.nai)&&(src.artistPresets||src.artists||src.plans||src.activeArtistId)){
        scoped.nai=Object.fromEntries(['artistPresets','plans','model','activePlanId','activeArtistId','activeEndpointId','endpoints','vibeIds','usePreciseRefs','negativePrompt','recipes','url','steps','sampler','scale','cfgRescale','noiseSchedule','seed','qualityTags','undesiredContent','varietyBoost','vibes','preciseRefs','cardPreciseRefs','orientationLock','portraitSize','landscapeSize','resolution','naturalLanguage','normalizeRefStrength'].filter(k=>Object.hasOwn(src,k)).map(k=>[k,src[k]]));
        scoped.nai.artistPresets??=src.artists;
    }
    if(ext.baibai_image){
        const shared=ext.baibai_api_channels;
        if(Array.isArray(shared?.channels??shared))scoped.channels=shared.channels??shared;
        if(ext.baibai_api_preset_settings)scoped.apiPresets=ext.baibai_api_preset_settings;
        if(ext.baibai_exclude_settings)scoped.excludes=ext.baibai_exclude_settings;
    }
    const source=cleanBai(scoped);
    if(source.nai?.artistPresets?.some?.(a=>typeof a==='string'))source.nai.artistPresets=source.nai.artistPresets.map((a,i)=>typeof a==='string'?{id:'entry-'+i,name:'画师 '+(i+1),prompt:a}:a);
    for(const [entry,label] of [[source.nai?.artistPresets,'画师串'],[source.nai?.plans,'出图方案'],[source.nai?.endpoints,'NAI 渠道'],[source.channels,'提示词渠道'],[source.comfyui?.workflows,'工作流']]){
        if(entry==null)continue;
        if(!Array.isArray(entry))throw Error(label+'列表格式无效。');
        const seen=new Set();
        for(const row of entry){
            if(!record(row))throw Error(label+'条目格式无效。');
            if(row.id&&seen.has(row.id))throw Error(label+'存在重复编号，无法确定绑定关系。');
            if(row.id)seen.add(row.id);
        }
    }
    if(!source.nai?.artistPresets?.length&&!source.nai?.plans?.length&&!source.nai?.endpoints?.length&&!source.comfyui?.workflows?.length&&!source.autoTag?.prompts&&!source.taskPresets&&!source.recipes&&!ext.baibai_image&&!source.comfyui?.workflow)throw Error('未识别到柏宝绘数据。可选酒馆 settings.json、baibai_image 或画师列表。');
    return source;
}
export function baiTasks(s){
    const result=[],prompts=s.autoTag?.prompts??{};
    function add(name,body,tag='',target='illustration'){
        const text=body.filter(x=>typeof x==='string'&&x.trim()).join('\n\n');
        if(!text)return;
        if(text.length>524288)throw Error(name+' 超过 512 Ki 字符，请先拆分。');
        result.push({id:'btt-'+contentId([tag,name,text,target]),name,text,tag,target});
    }
    for(const [tag,name] of [['naiV5','NAI 4.5 / 5'],['nai','旧版 NAI'],['comfy','ComfyUI']])
        if(prompts[tag+'Spec']||prompts[tag+'Thinking'])add(name+' · 提示词',[prompts.jailbreak,prompts[tag+'Spec'],prompts[tag+'Thinking']],tag);
    if(prompts.jailbreak&&!result.length)add('通用提示词',[prompts.jailbreak],'common');
    for(const p of arr(s.comfyui?.promptSets))if(p)add('ComfyUI · '+(p.name||p.id),[prompts.jailbreak,p.spec,p.thinking],'set-'+p.id,p.kind==='comic'?'comic':'illustration');
    for(const [id,v] of Object.entries(s.taskPresets??s.autoTag?.taskPresets??{})){
        const target=v?.task??v?.type??id;
        add(v?.name||id,[typeof v==='string'?v:v?.text??v?.prompt??v?.content],id,['illustration','poster','comic','style'].includes(target)?target:'illustration');
    }
    return result;
}
export function baiChannels(s){
    const ids=arr(s.channels).filter(c=>c.id&&c.id!=='main').map(c=>({...c,url:baseUrl(c.url).replace(/\/chat\/completions$/i,''),pref:s.apiPresets?.channels?.[c.id]}));
    if(s.apiPresets?.mainApi||s.assignments?.tagGen==='main'||s.assignments?.tagGen==='')ids.unshift({id:'main',name:'跟随酒馆主 API',pref:s.apiPresets?.mainApi});
    return ids;
}
