// Explicit client-side adapters. Never probes a paid endpoint or retries one
// generation against another route. Model aliases still require a NAI format.
export const NAI_MODEL_IDS=['nai-diffusion-4-5-full','nai-diffusion-5-full'];
export const NAI_RELAY_MODES=['nai-json','nai-envelope','nai-native','nai-native-full','nai-stream'];
const transports=['native','stream','generations'];
const payloads=['native','nai-extension','native-full'];
const leaf=/\/(?:images\/(?:generations|edits)|(?:ai\/)?generate-image(?:-stream)?)\/?$/;
// Only the terminal routing segment belongs to the API. Never touch
// tenant names or a version prefix elsewhere in the path.
const routeEnd=/\/(?:images(?:\/(?:generations|edits))?|edits|ai|(?:ai\/)?generate-image(?:-stream)?)$/;
const foreignLeaf=/\/(?:chat\/completions|responses|completions|models|models\/[^/]+:generateContent|interactions|prompt|image_generation|(?:text2image|image2image)\/image-synthesis|multimodal-generation\/generation|ai\/encode-vibe|user\/subscription|ai\/user\/subscription)$/;
const invalidAddress='请填写中转站的 HTTP(S) 基础地址或完整图片端点。请将密钥单独填入 API 密钥栏，不要在地址中放入登录信息、查询参数或片段。';
const foreignAddress='当前填写的是聊天、模型列表或其他功能端点。请改用 NAI 中转基础地址或完整生图端点。';

export function naiModelFormat(model) {
    return typeof model==='string'?NAI_MODEL_IDS.find(id=>id===model.trim().toLowerCase()):undefined;
}

// Recognize an entire, unambiguous relay label. A partial brand/version
// match is not sufficient to change the wire protocol. This value selects
// parameters only; the relay's opaque model name remains in imageModel.
export function naiRelayFormatHint(model) {
    if(typeof model!=='string'||model.length>180||/[\x00-\x1f\x7f]/.test(model))return '';
    const match=/^(?:nai|novel[ _-]?ai)(?:[ _-]?diffusion)?[ _-]?(?:v[ _-]?)?(4[._-]5|5)[ _-]?full$/i.exec(model.trim());
    return match?NAI_MODEL_IDS[match[1]==='5'?1:0]:'';
}

function connectionFormat(connection) {
    return connection.imageProvider==='official'?naiModelFormat(connection.imageModel):naiRelayFormatHint(connection.imageModel);
}

export function naiConnectionProtocol(connection={}) {
    const protocol=connection.imageProtocol || 'nai';
    if(protocol==='nai-baibai')return 'nai';
    return protocol==='openai' && (connectionFormat(connection) || NAI_RELAY_MODES.includes(connection.openaiReferenceMode))?'nai':protocol;
}

function parsedBase(base) {
    try {
        const value=base?.trim();
        if(!/^https?:\/\//i.test(value)||/[?#\\\r\n]/.test(value))return null;
        const url=new URL(value);
        if(!['http:','https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)return null;
        return url;
    }catch{return null;}
}

/** A neutral prefix/model key also accepts explicit native NAI endpoint URLs. */
export function imageConnectionBindingKey(base,model) {
    if(typeof model!=='string' || !model.trim())return '';
    const url=parsedBase(base);if(!url)return '';
    const path=url.pathname.replace(/\/+$/,'').replace(leaf,'');
    return url.origin+path+'\n'+model.trim();
}

function inferredTransport(path,protocol) {
    const end=path.match(routeEnd)?.[0];
    if(end?.endsWith('generate-image-stream'))return 'stream';
    if(end==='/ai'||end?.endsWith('generate-image'))return 'native';
    if(end)return 'generations';
    return protocol==='openai'?'generations':'native';
}

export function naiRelayAddress(base,transport) {
    const url=parsedBase(base);if(!url)return base;
    const path=url.pathname.replace(/\/+$/,'');
    if(foreignLeaf.test(path))return base;
    const end=path.match(routeEnd)?.[0]||'';
    const prefix=path.slice(0,path.length-end.length);
    // A full /generate-image URL can be a short third-party route. Switching
    // between native and stream must not insert /ai on that route.
    const short=end.startsWith('/generate-image');
    const target=transport==='generations'?
        (path?'':'/v1')+'/images/generations':
        (short?'':'/ai')+'/generate-image'+(transport==='stream'?'-stream':'');
    url.pathname=prefix+target;return url.href;
}

/** Resolve before planning/building; keeps provider, model ID and key intact. */
export function resolveNaiConnection(connection={}) {
    if(naiConnectionProtocol(connection)!=='nai')return connection;
    // Read AE1 sessions once. New connections use the same OpenAI editor and model-bound options.
    const full=connection.imageProtocol==='nai-baibai' || ['baibai','native-full'].includes(connection.naiRelayPayload) ||
        (connection.imageProtocol==='openai' && connection.openaiReferenceMode==='nai-native-full' &&
            connection.naiRelayTransport===undefined && connection.naiRelayPayload===undefined);
    const canonical=connectionFormat(connection);
    const next={...connection,imageProtocol:'nai',naiModel:canonical || connection.naiModel};
    if(connection.imageProvider==='official'){
        if(full)throw Error('原生完整参数只用于 NovelAI 中转。');
        return next;
    }
    const source=connection.imageBase || connection.naiBase;
    const path=parsedBase(source)?.pathname.replace(/\/+$/,'') || '';
    const mode=connection.imageProtocol==='openai' ? connection.openaiReferenceMode || 'auto' : 'auto';
    const explicit=NAI_RELAY_MODES.includes(mode);
    if(full) {
        // Never rewrite a saved generations/stream URL as a new billed route.
        next.imageProvider='other';
        next.naiRelayPayload='native-full';
        next.naiRelayTransport=connection.naiRelayTransport ?? 'native';
        if(/\/(?:images(?:\/(?:edits|generations))?|edits|generate-image-stream)$/.test(path)) {
            next.naiFullAddressConflict=true;
        }else if(source)next.imageBase=naiRelayAddress(source,'native');
        return next;
    }
    const selected=connection.naiRelayTransport;
    const transport=selected ?? (explicit?(mode==='nai-native'?'native':mode==='nai-stream'?'stream':'generations'):
        inferredTransport(path,connection.imageProtocol));
    const payload=connection.naiRelayPayload ?? (mode==='nai-envelope'?'nai-extension':'native');
    next.imageProvider=connection.imageProvider || 'other';
    next.naiRelayTransport=transport;next.naiRelayPayload=payload;
    // A conflicting explicit GPT/Qwen/etc. choice is actionable rather than
    // permission to silently send a different wire contract.
    if(connection.imageProtocol==='openai' && canonical && mode!=='auto' && !explicit)next.naiRelayConflict=mode;
    if(source)next.imageBase=naiRelayAddress(source,transport);
    return next;
}

export function assertNaiRelayConnection(connection) {
    if(connection.imageProtocol!=='nai')return;
    if(connection.imageProvider==='other'&&connection.imageBase){
        const url=parsedBase(connection.imageBase);
        if(!url)throw Error(invalidAddress);
        if(foreignLeaf.test(url.pathname.replace(/\/+$/,'')))throw Error(foreignAddress);
    }
    if(connection.naiRelayPayload==='native-full' && (connection.naiRelayTransport!=='native' || connection.naiFullAddressConflict))
        throw Error('原生完整参数使用 /ai/generate-image。请填接入点根地址或完整的非流式生图地址。');
    if(connection.naiRelayConflict)throw Error('当前是 NovelAI 型号，但显式选择了其他模型的图片格式。请选择“自动识别 GPT／NAI”或“NovelAI 中转 JSON”，继续使用当前中转地址和密钥。');
    if(connection.naiRelayTransport!==undefined && !transports.includes(connection.naiRelayTransport))throw Error('NAI 中转端点类型无效，请重新选择对应接口。');
    if(connection.naiRelayPayload!==undefined && !payloads.includes(connection.naiRelayPayload))throw Error('NAI 中转参数包装无效。');
    if(connection.naiRelayPayload==='nai-extension' && connection.naiRelayTransport!=='generations')throw Error('NAI 扩展 JSON 需要 images/generations 端点。');
}

/** Lossless native parameters or an explicitly selected nai.parameters envelope.
 * Primary envelope reference: https://nai.rinko.ai/api-reference
 */
export function naiRelayWireBody(connection,body) {
    if(connection.naiRelayPayload==='native-full')return nativeNaiParameters(connection,body);
    if(connection.naiRelayTransport!=='generations')return body;
    const prompt=body.input ?? body.prompt;
    if(connection.naiRelayPayload!=='nai-extension')return {...body,prompt};
    const p=body.parameters;
    if(!p || typeof prompt!=='string' || !prompt.trim())throw Error('NAI 扩展 JSON 缺少完整的原生参数。');
    return {model:body.model,prompt,size:p.width+'x'+p.height,n:p.n_samples ?? 1,response_format:'b64_json',nai:{
        action:body.action || 'generate',
        ...Object.fromEntries(['steps','sampler','scale','seed','negative_prompt','noise_schedule','ucPreset','qualityToggle','cfg_rescale']
            .filter(key=>p[key]!==undefined).map(key=>[key,p[key]])),parameters:p}};
}

// A model lookup is optional. It shares the generation service prefix, but
// never authorizes a particular payload, reference upload or fallback request.
export function naiRelayGuide({base,model,protocol,mode,format}){
    const hint=naiRelayFormatHint(model);
    const alias=protocol==='openai'&&!hint&&!NAI_RELAY_MODES.includes(mode);
    const pending=!!model&&alias;
    const status=message=>({message,pending,ready:false,modelsBase:''});
    if(!base)return status('填写接口地址后可在这里核对路径。获取模型为可选操作。');
    if(!parsedBase(base))return status(invalidAddress);
    const route=resolveNaiConnection({imageProvider:'other',imageBase:base,imageProtocol:protocol,
        imageModel:alias?NAI_MODEL_IDS[0]:model,naiModel:format,openaiReferenceMode:mode});
    try{assertNaiRelayConnection(route);}catch(e){return status(e.message);}
    const modelsBase=route.imageBase;
    if(!model)return {...status('可点击「填入标准型号」，也可手填中转商提供的型号。无需先获取模型列表。'),modelsBase};
    if(pending)return {...status('这个别名需要确认参数格式。请在「参考图与中转参数」选择对应的 NovelAI 中转 JSON 或原生转发，再选 4.5 或 5 参数格式。'),modelsBase};
    if(!naiModelFormat(route.naiModel))return {...status('请先确认中转商要求的 4.5 Full 或 5 Full 参数格式。'),modelsBase,pending:true};
    const path=new URL(modelsBase).pathname;
    const tail=path.match(leaf)?.[0];
    const suffix=path==='/v1/images/generations'?path:tail;
    const kind=route.naiRelayPayload==='native-full'?'NovelAI 原生完整参数':route.naiRelayTransport==='generations'?(route.naiRelayPayload==='nai-extension'?'nai 扩展 JSON':'NovelAI 参数 JSON'):
        route.naiRelayTransport==='stream'?'NovelAI 流式转发':'NovelAI 原生参数转发';
    const summary='发送路径 '+(suffix===path?'':'…')+suffix+' · '+kind+' · '+(route.naiModel===NAI_MODEL_IDS[1]?'5':'4.5')+' Full。'+
        (hint&&!naiModelFormat(model)?'已按别名识别参数格式，发送时保留原型号。':'');
    return {modelsBase,ready:true,pending:false,summary,message:summary+'仅本地核对，未向服务商发送请求。'};
}

// Operates on a submission copy only, after review of all original captions.
function nativeNaiParameters(connection, body) {
    // Keep masks and any specialized editing contract intact.
    if (body.action !== 'generate') return body;
    const p=body.parameters;
    if (!p || ![3,4].includes(p.params_version) || !p.v4_prompt?.caption || !p.v4_negative_prompt?.caption)
        throw Error('原生完整参数需要完整的 NAI 4.5 或 5 提示词。未提交。');
    const values={controlnet_strength:1,legacy:false,legacy_uc:false,add_original_image:true,legacy_v3_extend:false,
        skip_cfg_above_sigma:p.params_version===4?null:58*Math.sqrt(p.width*p.height/1011712),
        reference_strength_multiple:[],normalize_reference_strength_multiple:true,reference_image_multiple_cached:[],
        ucPreset:3,...p,stream:'msgpack',characterPrompts:[]};
    // V4 caption arrays retain AVS's reviewed text, role order and coordinates.
    // Empty characterPrompts prevents servers from applying the same roles twice.
    // Explicit quality settings from an imported artist take precedence.
    values.qualityToggle=connection.naiImportedQuality?.qualityToggle ?? true;
    delete values.image_format;
    delete values.straight_alpha;
    if (values.sampler!=='k_euler_ancestral') {
        delete values.prefer_brownian;
        delete values.deliberate_euler_ancestral_bug;
    }
    if (p.reference_image_multiple?.length) {
        if (p.params_version!==3 || p.reference_image_multiple_cached?.length ||
            p.reference_image_multiple.length!==p.reference_strength_multiple?.length)
            throw Error('原生完整参数的氛围编码与型号或强度不匹配。未提交。');
        values.reference_image_multiple_cached=p.reference_image_multiple.map(data=>({
            cache_secret_key:cacheId(),data
        }));
        const sum=p.reference_strength_multiple.reduce((a,b)=>a+b,0);
        if(values.normalize_reference_strength_multiple && sum>1)
            values.reference_strength_multiple=p.reference_strength_multiple.map(n=>n/sum);
        delete values.reference_image_multiple;
        delete values.reference_information_extracted_multiple;
    }
    return {input:body.input,model:body.model,action:body.action,parameters:values,use_new_shared_trial:true};
}

function cacheId() {
    if (globalThis.crypto.randomUUID) return crypto.randomUUID();
    const bytes=crypto.getRandomValues(new Uint8Array(16));
    bytes[6]=(bytes[6]&15)|64;
    bytes[8]=(bytes[8]&63)|128;
    const hex=Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
    return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
