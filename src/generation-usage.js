import {NAI_MODEL_IDS} from './nai-relay.js';

const officialNai='https://image.novelai.net';
const officialOpenAI='https://api.openai.com';
const preciseSource={label:'NovelAI 官方 · 精确参考',url:'https://docs.novelai.net/en/image/precisereference/'};
const opusSource={label:'NovelAI 官方 · 订阅条件',url:'https://docs.novelai.net/en/subscription/'};
const naiPaths=new Set(['/ai/generate-image','/ai/generate-image-stream']);
const standardNaiParameters=new Set(['params_version','width','height','steps','scale','sampler','noise_schedule','n_samples',
    'seed','image_format','qualityToggle','cfg_rescale','negative_prompt','use_coords','dynamic_thresholding','prefer_brownian',
    'deliberate_euler_ancestral_bug','characterPrompts','v4_prompt','v4_negative_prompt','stream','ucPreset']);
const standardNaiSamplers=new Set(['k_euler','k_euler_ancestral','k_dpmpp_2m']);
const integer=value=>typeof value==='number'&&Number.isSafeInteger(value)&&value>0?value:
    typeof value==='string'&&/^\d{1,6}$/.test(value)&&Number(value)>0?Number(value):null;
const items=value=>Array.isArray(value)?value.filter(item=>item!=null&&item!=='').length:0;

function routeKind(connection){
    if(connection.imageProtocol==='comfy')return 'workflow';
    try{
        const url=new URL(connection.imageBase||connection.naiBase);
        const clean=!url.username&&!url.password&&!url.search&&!url.hash;
        if(clean&&url.origin===officialNai&&connection.imageProtocol==='nai'&&connection.imageProvider==='official'&&
            (url.pathname==='/'||naiPaths.has(url.pathname.replace(/\/$/,''))))return 'official-nai';
        if(clean&&url.origin===officialOpenAI&&connection.imageProtocol==='openai'&&/^\/(?:v1(?:\/images\/(?:generations|edits))?\/?)?$/.test(url.pathname))return 'official-openai';
    }catch{/* A route without a verified origin has no published estimate. */}
    return 'unverified';
}

function sizeText(size){
    const pixels=typeof size==='string'&&/^(\d{1,5})[x×](\d{1,5})$/i.exec(size);
    if(pixels)return pixels[1]+'×'+pixels[2];
    return typeof size==='string'&&/^(?:0\.5|1|2|4)K$/i.test(size)?size.toUpperCase():'';
}

function dimensions(request,body,parameters,form){
    if(request.comfy)return '由工作流决定';
    const width=integer(parameters?.width??body.width),height=integer(parameters?.height??body.height);
    if(width&&height)return width+'×'+height;
    const size=form?body.get('size'):body.size??parameters?.size;
    if(sizeText(size))return sizeText(size);
    const config=body.generationConfig?.imageConfig??body.response_format;
    const aspect=body.aspect_ratio??config?.aspectRatio??config?.aspect_ratio;
    const resolution=body.resolution??body.area??config?.imageSize??config?.image_size;
    const specified=[typeof aspect==='string'&&/^\d{1,3}:\d{1,3}$/.test(aspect)?'比例 '+aspect:'',sizeText(resolution)].filter(Boolean);
    const inputWidth=integer(request.inpaint?.width),inputHeight=integer(request.inpaint?.height);
    if(inputWidth&&inputHeight)specified.push('底图 '+inputWidth+'×'+inputHeight);
    return specified.length?specified.join(' · '):'由接口决定';
}

function references(request,body,parameters,form){
    if(request.comfy)return '由工作流决定';
    const mask=request.inpaint||parameters?.mask||body.mask||(form&&body.get('mask'))?1:0;
    const base=mask||parameters?.image||body.action==='img2img'||body.nai?.action==='img2img'?1:0;
    const rawPrecise=items(parameters?.director_reference_images);
    const cachedPrecise=items(parameters?.director_reference_images_cached);
    const encoded=items(parameters?.reference_image_multiple);
    const uploads=form?[...body.getAll('image'),...body.getAll('image[]')].filter(value=>typeof value==='object'&&value?.size>0).length:0;
    const declared=integer(request.styleTrace?.imageCount)??(integer(request.referenceUsage?.characters)??0)+Number(request.styleImage===true);
    const plain=rawPrecise||cachedPrecise?0:Math.max(0,declared,uploads-base);
    const labels=[[rawPrecise+cachedPrecise,'精确参考原图'],[encoded,'已编码氛围参考'],[plain,'参考原图'],[base,'底图'],[mask,'遮罩']];
    return {text:labels.filter(([count])=>count).map(([count,label])=>label+' '+count+' 张').join('、')||'无',
        rawPrecise,cachedPrecise,encoded,plain,base,mask};
}

function price(request,route,parameters,count,inputs){
    if(route==='workflow')return {text:'当前工作流费用未知。'};
    if(route==='unverified')return {text:'第三方线路费用未知。'};
    if(route==='official-openai')return {text:'当前请求没有可核对的估算，费用由接口结算。'};
    if(naiPaths.has(request.path)&&NAI_MODEL_IDS.includes(request.model)&&request.body.model===request.model&&parameters&&count!==null){
        const steps=integer(parameters.steps);
        if(inputs.rawPrecise&&!inputs.cachedPrecise&&!inputs.encoded){
            const amount=inputs.rawPrecise*count*5;
            return {text:'精确参考附加费用约 '+amount+' Anlas（'+inputs.rawPrecise+' 张参考×'+count+' 张出图×5）。基础生成费用及余额未知。',
                kind:'precise-add-on',amount,source:preciseSource};
        }
        if(request.model===NAI_MODEL_IDS[0]&&request.body.action==='generate'&&count===1&&
            parameters.width===1024&&parameters.height===1024&&steps!==null&&steps<=28&&
            !inputs.cachedPrecise&&!inputs.encoded&&!inputs.plain&&!inputs.base&&!inputs.mask&&
            standardNaiSamplers.has(parameters.sampler)&&Object.keys(parameters).every(key=>standardNaiParameters.has(key)))
            return {text:'若账户已订阅 Opus，官方条件下此 4.5 单张基础生成可用 0 Anlas。适用于 1024×1024、最多 28 步、无底图与附加功能。订阅与余额均未读取。',
                kind:'opus-conditional-base',amount:0,source:opusSource};
    }
    return {text:'当前参数没有可核对的估算，基础生成费用未知。'};
}

/** Read usage facts from the same prepared request the user is about to confirm. */
export function generationUsage({request,connection}){
    const body=request.body??{},form=typeof body.get==='function'&&typeof body.getAll==='function';
    const parameters=body.parameters??body.nai?.parameters;
    const count=request.comfy?null:integer(form?body.get('n'):parameters?.n_samples??body.n??body.num_images)??1;
    const steps=request.comfy?'由工作流决定':integer(form?body.get('steps'):parameters?.steps??body.steps);
    const inputs=references(request,body,parameters,form);
    const route=routeKind(connection??{});
    return {count,dimensions:dimensions(request,body,parameters,form),steps,
        references:request.comfy?inputs:inputs.text,price:price(request,route,parameters,count,inputs)};
}

export function renderGenerationUsage(document,entries){
    const usage=entries.map(generationUsage),overall=usage.reduce((sum,row)=>sum+(row.count??0),0);
    const area=document.createElement('section');area.dataset.reviewUsage='';area.className='studio-card studio-stack';area.ariaLabel='本轮用量';
    const total=document.createElement('strong');
    total.textContent='本轮用量 · '+entries.length+' 个请求 · '+(usage.some(row=>row.count===null)?
        (overall?overall+' 张已明确，另有工作流出图数量未确认':'出图数量由工作流决定'):'计划 '+overall+' 张');
    const rows=document.createElement('ol');rows.style.paddingInlineStart='1.4em';
    for(const row of usage){
        const item=document.createElement('li');item.dataset.reviewUsageItem='';
        const config=document.createElement('span');
        config.textContent='画幅 '+row.dimensions+' · 步数 '+(typeof row.steps==='number'?row.steps+' 步':row.steps??'未在请求中指定')+
            ' · 参考 '+row.references+' · '+(row.count===null?'数量由工作流决定':row.count+' 张');
        const fee=document.createElement('p');fee.className='studio-note';fee.dataset.reviewUsagePrice='';fee.textContent=row.price.text;
        if(row.price.source){
            const source=document.createElement('a');source.href=row.price.source.url;source.textContent=row.price.source.label;
            source.target='_blank';source.rel='noopener noreferrer';fee.append(' ',source);
        }
        item.append(config,fee);rows.append(item);
    }
    const account=document.createElement('p');account.dataset.reviewUsageAccount='';account.className='studio-note';
    account.textContent='余额不可读 · 当前线路没有已配置的公开只读账户接口。';
    area.append(total,rows,account);return area;
}
