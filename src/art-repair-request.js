import {gptCapabilityRoute} from './gpt-capabilities.js';
import {assertNaiRelayConnection,NAI_MODEL_IDS,naiModelFormat,resolveNaiConnection} from './nai-relay.js';
import {normalizeNaiAdvanced} from './nai-advanced.js';
import {workConnectionFingerprint} from './private-work-records.js';

const MiB=1024*1024;
const MISSING='所选版本没有完整的已审阅原请求，无法从这张图安全建立定点返工。原图仍可查看。';
const ROUTE_CHANGED='所选版本的接入点、协议或型号已变更。请切回原线路，返工草稿仍保留。';
const GENERATIONS='/images/generations',EDITS='/images/edits';
const NAI_NATIVE='/ai/generate-image',NAI_STREAM='/ai/generate-image-stream';
const naiPaths=new Set([NAI_NATIVE,NAI_STREAM,GENERATIONS]);
const images=new Set(['image/png','image/jpeg','image/webp']);
const modelId=/^[a-z\d][a-z\d_.:/-]{0,159}$/i;
const id=/^[a-z\d][a-z\d_:-]{0,159}$/i;
const fingerprint=/^[a-f\d]{16}$/;
const object=value=>value!==null&&typeof value==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(value));
const string=(value,limit=250000)=>typeof value==='string'&&value.length<=limit;
const bool=value=>typeof value==='boolean';
const number=value=>typeof value==='number'&&Number.isFinite(value);
const integer=value=>Number.isSafeInteger(value)&&value>=0;
const count=value=>Number.isSafeInteger(value)&&value>0;
const oneOf=(...options)=>value=>options.includes(value);
const endpointAddress=value=>{
    if(typeof value!=='string')return;
    try{
        const url=new URL(value);
        if(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password&&!url.search&&!url.hash)return url;
    }catch{}
};
const check=(condition)=>{if(!condition)throw Error(MISSING);};

/** Only the local binding is kept. Authentication and the original endpoint are read afresh on dispatch. */
export function artRepairRoute(connection) {
    try{
        const config=resolveNaiConnection(connection);
        if(config.imageProtocol==='openai')return gptCapabilityRoute(config);
        if(config.imageProtocol!=='nai')return;
        assertNaiRelayConnection(config);
        const model=config.imageModel??config.naiModel,format=naiModelFormat(config.naiModel??model);
        const provider=config.imageProvider??'other';
        const transport=provider==='official'?'official':config.naiRelayTransport;
        const payload=config.naiRelayPayload??'native';
        const url=endpointAddress(config.imageBase??config.naiBase);
        if(!url||!format||!modelId.test(model)||model.includes('://')||!['official','other'].includes(provider))return;
        url.pathname=url.pathname.replace(/\/+$/,'').replace(/\/(?:ai\/generate-image(?:-stream)?|images\/generations)$/,'');
        const endpoint=workConnectionFingerprint('nai/repair/v1',url.href);
        const station=config.naiEndpointId,revision=config.naiEndpointRevision;
        return routeValue({protocol:'nai',endpoint,model,format,provider,transport,payload,
            ...(station!==undefined&&{station,revision})});
    }catch{}
}

function routeValue(value) {
    check(object(value)&&typeof value.model==='string'&&modelId.test(value.model)&&!value.model.includes('://')&&
        typeof value.endpoint==='string'&&fingerprint.test(value.endpoint));
    const {protocol,endpoint,model}=value;
    if(protocol==='openai'){
        const {mode,source}=value;
        check(['auto','edits'].includes(mode)&&['local','official','relay'].includes(source));
        return {protocol,endpoint,model,mode,source};
    }
    const {format,provider,transport,payload,station,revision}=value;
    check(protocol==='nai'&&NAI_MODEL_IDS.includes(format)&&['official','other'].includes(provider)&&
        (provider==='official'?transport==='official':['native','stream','generations'].includes(transport))&&
        ['native','nai-extension'].includes(payload)&&(payload!=='nai-extension'||transport==='generations'));
    check(station===undefined?revision===undefined:typeof station==='string'&&id.test(station)&&
        typeof revision==='string'&&fingerprint.test(revision));
    return {protocol,endpoint,model,format,provider,transport,payload,...(station!==undefined&&{station,revision})};
}

const gptValues={
    model:(value)=>typeof value==='string'&&modelId.test(value),
    prompt:value=>string(value)&&!!value.trim(),
    negative_prompt:string,
    n:oneOf(1,'1'),
    size:value=>typeof value==='string'&&/^(?:auto|[1-9]\d{0,4}x[1-9]\d{0,4})$/.test(value),
    quality:oneOf('auto','low','medium','high','standard','hd'),
    background:oneOf('auto','transparent','opaque'),
    output_format:oneOf('png','jpeg','webp'),
    output_compression:value=>/^\d{1,3}$/.test(value)&&Number(value)<=100,
    input_fidelity:oneOf('low','high'),
    response_format:oneOf('url','b64_json'),
};
const isBlob=value=>value instanceof Blob&&images.has(value.type)&&value.size>0&&value.size<=50*MiB;
const isAttachment=key=>['image','image[]','mask'].includes(key);

function copyGptBody(raw,route,path) {
    if(path===GENERATIONS){
        check(object(raw)&&raw.model===route.model&&gptValues.prompt(raw.prompt));
        for(const [key,value] of Object.entries(raw))check(Object.hasOwn(gptValues,key)&&gptValues[key](value));
        return {body:{...raw},operation:'text',attachmentCount:0};
    }
    check(path===EDITS&&Array.isArray(raw)&&raw.length>=3&&raw.length<=18);
    const found=new Set();let attachmentCount=0,hasMask=false,size=0;
    const body=raw.map(item=>{
        check(object(item)&&Object.keys(item).every(key=>['key','value','filename'].includes(key)));
        const {key,value,filename}=item;
        if(isAttachment(key)){
            check(isBlob(value)&&typeof filename==='string'&&/^[A-Za-z0-9._ -]{1,100}$/.test(filename));
            if(key==='mask'){
                check(!hasMask&&value.type==='image/png');
                hasMask=true;
            }else{attachmentCount++;}
            size+=value.size;
            return {key,value:value.slice(0,value.size,value.type),filename};
        }
        check(filename===undefined&&typeof value==='string'&&Object.hasOwn(gptValues,key)&&gptValues[key](value)&&!found.has(key));
        if(key==='model')check(value===route.model);
        found.add(key);
        return {key,value};
    });
    check(attachmentCount>=1&&attachmentCount<=(hasMask?5:4)&&size<=64*MiB&&found.has('model')&&found.has('prompt'));
    return {body,operation:hasMask?'mask':'reference',attachmentCount};
}

const naiScalars={
    params_version:oneOf(3,4),width:count,height:count,steps:count,scale:number,sampler:value=>string(value,80),
    noise_schedule:value=>string(value,80),n_samples:oneOf(1),seed:integer,image_format:oneOf('png','webp'),
    qualityToggle:bool,cfg_rescale:number,negative_prompt:string,use_coords:bool,dynamic_thresholding:bool,
    prefer_brownian:bool,deliberate_euler_ancestral_bug:bool,straight_alpha:bool,ucPreset:integer,tag_hint_qt:integer,
    tag_hint_uc_preset:integer,skip_cfg_above_sigma:value=>value===null||number(value),stream:oneOf('msgpack'),
    strength:number,noise:number,extra_noise_seed:integer,add_original_image:bool,inpaintImg2ImgStrength:number,
    normalize_reference_strength_multiple:bool,
};
const imageFields=new Set(['image','mask']);
const imageLists=new Set(['director_reference_images','reference_image_multiple']);
const numberLists=new Set(['director_reference_information_extracted','director_reference_strength_values',
    'director_reference_secondary_strength_values','reference_strength_multiple','reference_information_extracted_multiple']);
const keysOnly=(value,keys)=>object(value)&&Object.keys(value).every(key=>keys.includes(key));
const center=value=>keysOnly(value,['x','y'])&&[value.x,value.y].every(coord=>number(coord)&&coord>=0&&coord<=1);
function caption(value) {
    return keysOnly(value,['base_caption','char_captions'])&&string(value.base_caption)&&Array.isArray(value.char_captions)&&
        value.char_captions.length<=22&&value.char_captions.every(row=>keysOnly(row,['char_caption','centers'])&&string(row.char_caption)&&
            Array.isArray(row.centers)&&row.centers.length<=16&&row.centers.every(center));
}
function captionField(value) {
    return keysOnly(value,['caption','use_coords','use_order','legacy_uc'])&&caption(value.caption)&&
        ['use_coords','use_order','legacy_uc'].every(key=>value[key]===undefined||bool(value[key]));
}
function naiCharacters(value) {
    return Array.isArray(value)&&value.length<=22&&value.every(row=>keysOnly(row,['prompt','uc','center'])&&
        string(row.prompt)&&string(row.uc)&&center(row.center));
}
function copyNaiBody(raw,route,path) {
    const allowedPath=route.transport==='official'?path===NAI_NATIVE||path===NAI_STREAM:
        route.transport==='generations'?path===GENERATIONS:route.transport==='stream'?path===NAI_STREAM||path===NAI_NATIVE:path===NAI_NATIVE;
    check(naiPaths.has(path)&&allowedPath&&keysOnly(raw,['input','prompt','model','action','parameters'])&&
        raw.model===route.model&&string(raw.input)&&!!raw.input.trim()&&(raw.prompt===undefined||raw.prompt===raw.input)&&
        ['generate','img2img','infill'].includes(raw.action)&&object(raw.parameters));
    const params=raw.parameters;
    check(params.params_version===(route.format===NAI_MODEL_IDS[1]?4:3)&&count(params.width)&&count(params.height)&&
        count(params.steps)&&params.n_samples===1&&string(params.negative_prompt)&&captionField(params.v4_prompt)&&
        captionField(params.v4_negative_prompt)&&naiCharacters(params.characterPrompts));
    check(params.v4_prompt.caption.base_caption===raw.input&&params.v4_negative_prompt.caption.base_caption===params.negative_prompt&&
        params.v4_prompt.caption.char_captions.length===params.characterPrompts.length&&
        params.v4_negative_prompt.caption.char_captions.length===params.characterPrompts.length&&
        params.characterPrompts.every((role,index)=>params.v4_prompt.caption.char_captions[index].char_caption===role.prompt&&
            params.v4_negative_prompt.caption.char_captions[index].char_caption===role.uc));
    const extras={};let attachmentCount=0,imageCharacters=0;
    const imageData=value=>{
        if(!string(value,45*MiB)||!value.length||!/^[\w+/\-]+={0,2}$/.test(value))return false;
        imageCharacters+=value.length;return imageCharacters<=86*MiB;
    };
    for(const [key,value] of Object.entries(params)){
        if(Object.hasOwn(naiScalars,key))check(naiScalars[key](value));
        else if(imageFields.has(key)){check(imageData(value));if(key==='image')attachmentCount++;}
        else if(imageLists.has(key)){
            check(Array.isArray(value)&&value.length<=16&&value.every(imageData));attachmentCount+=value.length;
        }else if(numberLists.has(key))check(Array.isArray(value)&&value.length<=16&&value.every(number));
        else if(key==='director_reference_descriptions')check(Array.isArray(value)&&value.length<=16&&value.every(captionField));
        else if(key==='img2img')check(keysOnly(value,['strength','color_correct'])&&number(value.strength)&&bool(value.color_correct));
        else if(!['v4_prompt','v4_negative_prompt','characterPrompts'].includes(key))Object.defineProperty(extras,key,{value,enumerable:true});
    }
    check((raw.action==='infill')===Object.hasOwn(params,'mask')&&(raw.action!=='generate')===Object.hasOwn(params,'image'));
    if(Object.keys(extras).length){
        // Use the same protected-field checks as the original expert panel.
        normalizeNaiAdvanced({extraJson:extras},route.format);
        check(Object.values(extras).every(value=>typeof value!=='string'||!/(?:https?:\/\/|^data:)/i.test(value)));
    }
    return {body:structuredClone(raw),operation:raw.action==='infill'?'mask':attachmentCount?'reference':'text',attachmentCount};
}

function references(value) {
    if(!object(value)||!['nai-precise','openai-multipart'].includes(value.method)||
        !bool(value.style)||!integer(value.characters)||value.characters>22)return;
    const {method,style,characters,fit,sourceHash}=value;
    const purposes=Array.isArray(value.purposes)&&value.purposes.length<=22?value.purposes.flatMap(row=>{
        if(!object(row)||!count(row.image)||!count(row.subject)||!['identity','outfit','pose'].includes(row.purpose))return [];
        const {image,subject,purpose,referenceId,description}=row;
        return [{image,subject,purpose,...(typeof referenceId==='string'&&id.test(referenceId)&&{referenceId}),
            ...(string(description,4000)&&{description})}];
    }):undefined;
    return {method,style,characters,...(purposes?.length&&{purposes}),
        ...(['contain','cover'].includes(fit)&&{fit}),...(typeof sourceHash==='string'&&/^[a-f\d]{64}$/.test(sourceHash)&&{sourceHash})};
}

function styleTrace(value) {
    if(!object(value)||!['artist','reference','default'].includes(value.mode)||!string(value.name,240)||
        !bool(value.requestedImage)||!bool(value.attachedImage)||!integer(value.imageCount)||value.imageCount>32||
        !['text-only','image-input','openai-multipart','nai-precise'].includes(value.method))return;
    const {mode,name,requestedImage,attachedImage,method,imageCount}=value;
    return {mode,name,requestedImage,attachedImage,method,imageCount,verification:'client-request'};
}

function readSnapshot(value) {
    check(object(value)&&value.version===1);
    const route=routeValue(value.route),path=value.path;
    const request=route.protocol==='openai'?copyGptBody(value.body,route,path):copyNaiBody(value.body,route,path);
    const referenceUsage=references(value.referenceUsage),trace=styleTrace(value.styleTrace);
    return {version:1,route,path,...request,...(referenceUsage&&{referenceUsage}),...(trace&&{styleTrace:trace}),
        ...(value.styleImage===true&&{styleImage:true})};
}

/** Read backup and IndexedDB data through the same allowlist used at capture. */
export function normalizeArtRepairRequest(value) {
    try{return readSnapshot(value);}catch{return undefined;}
}

function promptFields(snapshot) {
    const {route,body}=snapshot;
    if(route.protocol==='nai'){
        const p=body.parameters;
        return {positive:body.input,negative:p.negative_prompt,...Object.fromEntries(p.characterPrompts.flatMap((row,index)=>
            [['character:'+index,row.prompt],['character-negative:'+index,row.uc]]))};
    }
    const form=Array.isArray(body)?Object.fromEntries(body.filter(row=>typeof row.value==='string').map(row=>[row.key,row.value])):body;
    return {positive:form.prompt,...(Object.hasOwn(form,'negative_prompt')&&{negative:form.negative_prompt})};
}

/** Freeze the admitted fields of the approved request, never a draft, URL, provider payload or credential. */
export function captureArtRepairRequest(request,connection) {
    try{
        if(!request?.promptReview?.fields)return;
        const route=artRepairRoute(connection);
        if(!route||route.model!==request.model)return;
        const body=request.body instanceof FormData?[...request.body].map(([key,value])=>typeof value==='string'?{key,value}:
            {key,value,filename:value.name}):request.body;
        const saved=readSnapshot({version:1,route,body,path:request.path,referenceUsage:request.referenceUsage,
            styleTrace:request.styleTrace,styleImage:request.styleImage});
        const actual=promptFields(saved),reviewed=request.promptReview.fields;
        if(Object.keys(actual).length!==Object.keys(reviewed).length||Object.entries(actual).some(([key,value])=>reviewed[key]!==value))return;
        return saved;
    }catch{}
}

export function inspectArtRepairRequest(record,connection) {
    const snapshot=normalizeArtRepairRequest(record?.repairRequest);
    if(!snapshot)throw Error(MISSING);
    const current=artRepairRoute(connection);
    if(!current||JSON.stringify(snapshot.route)!==JSON.stringify(routeValue(current)))throw Error(ROUTE_CHANGED);
    return snapshot;
}

/** An empty instruction opens the exact, still unapproved parent request for inspection.
 * With a repair instruction this builds a new draft for the existing final review.
 */
export function openArtRepairRequest(record,connection,instruction='') {
    const snapshot=inspectArtRepairRequest(record,connection);
    const {route,path,styleImage,styleTrace,referenceUsage,operation,attachmentCount}=snapshot;
    if(!string(instruction,16000))throw Error('修复要求最多 16000 字。');
    const text=instruction.trim(),original=promptFields(snapshot).positive;
    const prompt=text?original+(route.protocol==='nai'?'\n':'\n\nRequested repair: ')+text:original;
    const body=snapshot.body;
    let requestBody;
    if(Array.isArray(body)){
        requestBody=new FormData();
        for(const {key,value,filename} of body){
            if(typeof value==='string')requestBody.append(key,key==='prompt'?prompt:value);
            else requestBody.append(key,value,filename);
        }
    }else if(route.protocol==='nai'){
        body.input=prompt;
        if(Object.hasOwn(body,'prompt'))body.prompt=prompt;
        body.parameters.v4_prompt.caption.base_caption=prompt;
        requestBody=body;
    }else requestBody={...body,prompt};
    return {body:requestBody,path,model:route.model,prompt,styleImage,styleTrace,referenceUsage,operation,attachmentCount};
}
