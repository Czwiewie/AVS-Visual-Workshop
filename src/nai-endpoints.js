import {NAI_MODEL_IDS,NAI_RELAY_MODES,naiModelFormat,imageConnectionBindingKey,resolveNaiConnection} from './nai-relay.js';
import {workComicFingerprint} from './private-work-records.js';

export const OFFICIAL_NAI_ENDPOINT_ID='nai-official';
export const LEGACY_NAI_ENDPOINT_ID='nai-legacy-relay';
const routeTypes=new Set(['native','stream','generations']);
const payloadTypes=new Set(['native','nai-extension']);
const text=value=>typeof value==='string'?value.trim():'';
const namedId=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9._-]{0,159}$/i.test(value);

function address(value,{empty=false}={}) {
    const raw=text(value);
    if(!raw&&empty)return '';
    if(raw.length>900||!imageConnectionBindingKey(raw,'model'))throw Error('请填写有效的 HTTP(S) 接入点地址。凭据单独填写。');
    return raw;
}

function nameOf(value) {
    const name=text(value);
    if(!name||name.length>60||/[^\S ]|[\x00-\x1f\x7f]/.test(name))throw Error('请给接入点填写不超过 60 字的名称。');
    return name;
}

function normalRow(value,officialBase) {
    if(!namedId(value?.id))throw Error('接入点编号无效。');
    const {id}=value,name=nameOf(value.name);
    const format=naiModelFormat(value.format);
    if(!format)throw Error('请选择 NovelAI 4.5 或 5 的参数格式。');
    const model=text(value.model);
    if(model.length>160||/[\x00-\x1f\x7f]/.test(model))throw Error('接入点型号无效。');
    if(id===OFFICIAL_NAI_ENDPOINT_ID){
        if(model!==format)throw Error('官方 NovelAI 接入点需使用确切的官方型号。');
        return {id,name,service:'official',base:address(officialBase),model,format,protocol:'nai',mode:'auto',transport:'native',payload:'native',preciseBase:''};
    }
    if(!['nai','openai'].includes(value.protocol)||!routeTypes.has(value.transport)||!payloadTypes.has(value.payload))
        throw Error('请明确选择此 NovelAI 中转的协议。');
    const mode=text(value.mode)||'auto';
    if(mode!=='auto'&&!NAI_RELAY_MODES.includes(mode))throw Error('此参数包装不适用于 NovelAI 接入点。');
    if(value.payload==='nai-extension'&&value.transport!=='generations')throw Error('NAI 扩展参数需使用图片生成 JSON 接口。');
    return {id,name,service:'relay',base:address(value.base,{empty:true}),model,format,protocol:value.protocol,mode,
        transport:value.transport,payload:value.payload,preciseBase:address(value.preciseBase,{empty:true})};
}

function detectMode(transport,payload) {
    return transport==='native'?'nai-native':transport==='stream'?'nai-stream':payload==='nai-extension'?'nai-envelope':'nai-json';
}

export function captureNaiEndpoint(value,{id,name,service='relay',officialBase,legacy=false}={}) {
    if(service==='official')return normalRow({id:OFFICIAL_NAI_ENDPOINT_ID,name,model:value.naiModel,format:value.naiModel},officialBase);
    const protocol=value.otherProtocol||'nai',model=text(value.otherModel),base=address(value.otherBase,{empty:legacy});
    const bindingKey=imageConnectionBindingKey(base,model);
    let mode=bindingKey&&value.otherReferenceBinding?.key===bindingKey?value.otherReferenceBinding.mode:'auto';
    if(!legacy&&(!model||protocol==='openai'&&!NAI_RELAY_MODES.includes(mode)))
        throw Error('请填写确切型号；使用 OpenAI 兼容界面时须明确选择此站的 NovelAI 参数包装。');
    const format=naiModelFormat(model)??naiModelFormat(value.naiModel)??NAI_MODEL_IDS[0];
    const resolved=resolveNaiConnection({imageProvider:'other',imageProtocol:protocol,imageBase:base,imageModel:model,openaiReferenceMode:mode,naiModel:format});
    const transport=resolved.naiRelayTransport??(protocol==='openai'?'generations':'native'),payload=resolved.naiRelayPayload??'native';
    if(!legacy&&protocol==='nai'&&transport==='generations')throw Error('此完整地址属于 images/generations。请在连接选择对应的 NovelAI JSON 包装。');
    if(!legacy&&base){
        const path=new URL(base).pathname.replace(/\/+$/,'');
        const leaf=/\/ai\/generate-image-stream$/.test(path)?'stream':/\/ai\/generate-image$/.test(path)?'native':
            /\/images\/generations$/.test(path)?'generations':/\/images\/edits$/.test(path)?'edits':'';
        if(leaf&&leaf!==transport)throw Error('完整接入地址与选定协议不一致。请核对服务商给出的端点。');
    }
    if(legacy&&protocol==='openai'&&mode==='auto'&&resolved.imageProtocol==='nai')mode=detectMode(transport,payload);
    return normalRow({id,name,model,base,protocol,mode,transport,payload,format,preciseBase:value.naiReferenceRelayBase},officialBase);
}

export function openNaiEndpoints(saved,legacy,{officialBase,defaultModel=NAI_MODEL_IDS[0]}={}) {
    if(saved?.version===1&&Array.isArray(saved.rows)){
        const rows=saved.rows.map(row=>normalRow(row,officialBase));
        const ids=new Set(rows.map(row=>row.id));
        if(!ids.has(OFFICIAL_NAI_ENDPOINT_ID)||ids.size!==rows.length||rows.length>40)throw Error('保存的 NovelAI 接入点列表无效。');
        return {version:1,activeRelay:rows.some(row=>row.id===saved.activeRelay&&row.service==='relay')?saved.activeRelay:'',rows};
    }
    const official=captureNaiEndpoint({naiModel:naiModelFormat(legacy?.official?.naiModel)??defaultModel},
        {name:'NovelAI 官方',service:'official',officialBase,legacy:true});
    let relay;
    const previous=legacy?.relay;
    if(text(previous?.otherBase)||text(previous?.otherModel))try{
        relay=captureNaiEndpoint(previous,{id:LEGACY_NAI_ENDPOINT_ID,name:'旧单连接 · NovelAI 中转',officialBase,legacy:true});
    }catch{/* Keep an invalid old form in the legacy category; it cannot silently route. */}
    return {version:1,activeRelay:relay?.id??'',rows:relay?[official,relay]:[official]};
}

export function setNaiEndpoint(registry,row) {
    if(registry.rows.length>=40&&!registry.rows.some(saved=>saved.id===row.id))throw Error('最多保存 40 个 NovelAI 接入点。');
    if(registry.rows.some(saved=>saved.id!==row.id&&saved.name.toLocaleLowerCase()===row.name.toLocaleLowerCase()))
        throw Error('请为不同的接入点使用不同名称。');
    const rows=registry.rows.some(saved=>saved.id===row.id)?registry.rows.map(saved=>saved.id===row.id?row:saved):[...registry.rows,row];
    return {version:1,activeRelay:row.service==='relay'?row.id:registry.activeRelay,rows};
}

export function naiEndpointFields(row) {
    if(row.service==='official')return {imageProvider:'official',naiBase:row.base,naiModel:row.model};
    const key=imageConnectionBindingKey(row.base,row.model);
    return {imageProvider:'other',otherBase:row.base,otherModel:row.model,naiModel:row.format,otherProtocol:row.protocol,
        otherReferenceBinding:key&&row.mode!=='auto'?{key,mode:row.mode}:null,naiReferenceRelayBase:row.preciseBase};
}

/** Non-secret route fields used for exact review/recovery comparison. */
export function naiEndpointRoute(row) {
    return JSON.stringify([row.id,row.base,row.protocol,row.model,row.format,row.transport,row.payload,row.mode,row.preciseBase]);
}
export const naiEndpointRevision=row=>workComicFingerprint(naiEndpointRoute(row));

export function imageReviewRoute(connection) {
    if(!connection)return '';
    return JSON.stringify([connection.naiEndpointId??'',connection.naiEndpointRevision??'',connection.imageProvider??'',
        connection.imageProtocol??'',connection.imageBase??'',connection.imageModel??'',connection.naiModel??'',
        connection.naiRelayTransport??'',connection.naiRelayPayload??'',connection.openaiReferenceMode??'',connection.geminiTransport??'']);
}

export function assertNaiParameterCapability(saved,current) {
    const format=naiModelFormat(saved.naiModel??saved.format);
    const provider=saved.imageProvider??(saved.route==='nai-official'?'official':'other');
    if(current.imageProtocol!=='nai'||current.imageProvider!==provider||!format||format!==current.naiModel||
        saved.naiRelayTransport!==undefined&&saved.naiRelayTransport!==current.naiRelayTransport||
        saved.naiRelayPayload!==undefined&&saved.naiRelayPayload!==current.naiRelayPayload)
        throw Error('这套参数与当前接入点的格式或协议不兼容。请先在连接设置中选择并核对适用接入点。');
}
