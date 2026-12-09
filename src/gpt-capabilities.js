import {isKnownGptImageModel,openaiReferenceMode} from './openai-reference.js';
import {workConnectionFingerprint} from './private-work-records.js';

export const GPT_CAPABILITY_OPERATIONS=Object.freeze({text:'文生图',reference:'附图',mask:'遮罩'});
const registryPrefix='avs-workshop-gpt-capability-v1:';
const evidenceSources={
    'local-response':['loopback-response','fixture-response'],'observed-response':['decoded-provider-response'],
    'real-pass':['user-confirmed-response'],'unsupported':['user-checked-provider-contract'],
};
const transports=['loopback','synthetic','observed-network'];
const imageRecords=new WeakMap();

const modelId=value=>typeof value==='string'&&value.length<=160&&/^[a-z0-9][a-z0-9_.:/-]*$/i.test(value)&&!value.includes('://')?value:'';
const positiveInt=(value,max=1000000000)=>Number.isSafeInteger(value)&&value>=0&&value<=max?value:undefined;
const sizeValue=value=>typeof value==='string'&&/^(?:auto|\d{2,5}x\d{2,5})$/.test(value)?value:undefined;
const enumValue=(value,values)=>values.includes(value)?value:undefined;
const own=(object,name)=>Object.hasOwn(object,name);

function routeClass(address) {
    const name=address.hostname.toLowerCase().replace(/\.$/,'');
    if(name==='api.openai.com'&&address.protocol==='https:'&&!address.port)return 'official';
    // An address which is plainly local or reserved cannot receive a live
    // verification receipt. Public-looking proxies still need user attestation.
    if(name.startsWith('[')||!name.includes('.')||/\.(?:localhost|invalid|example|test|local|internal)$/.test(name)||
        /^(?:0|10|127|169\.254|192\.168|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\./.test(name))return 'local';
    return 'relay';
}

export function gptCapabilityRoute(connection) {
    if(connection?.imageProtocol!=='openai')return;
    const mode=connection.openaiReferenceMode??'auto',model=modelId(connection.imageModel?.trim());
    if(!model||typeof connection.imageBase!=='string'||!['auto','edits'].includes(mode))return;
    try {
        const url=new URL(connection.imageBase);
        if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)return;
        url.pathname=url.pathname.replace(/\/+$/,'').replace(/\/images\/(?:generations|edits)$/,'');
        if(/\/(?:chat\/completions|responses|models)$/.test(url.pathname))return;
        const endpoint=workConnectionFingerprint('gpt/openai/image',url.href);
        return Object.freeze({endpoint,protocol:'openai',mode,model,source:routeClass(url)});
    }catch{}
}

export function gptMaskCompile(connection) {
    return connection?.imageProtocol==='openai'&&isKnownGptImageModel(connection.imageModel??connection.naiModel)&&
        ['auto','edits'].includes(connection.openaiReferenceMode??'auto');
}

function compileState(connection,operation) {
    if(operation==='text')return 'available';
    if(operation==='mask')return gptMaskCompile(connection)?'available':'unconfirmed';
    return openaiReferenceMode(connection)==='edits'?'available':'unconfirmed';
}

function storedEvidence(value) {
    if(!value||!own(evidenceSources,value.state)||!evidenceSources[value.state].includes(value.source)||!Number.isFinite(value.at))return;
    return {state:value.state,source:value.source,at:value.at,response:responseParameters(value.response)};
}

function evidenceKey(route,operation) {
    return registryPrefix+JSON.stringify([route.endpoint,route.protocol,route.mode,route.model,operation]);
}

export function createGptCapabilityStore(host,{now=()=>Date.now()}={}) {
    function get(route,operation) {
        try {
            const value=storedEvidence(JSON.parse(host.localStorage.getItem(evidenceKey(route,operation))??'null'));
            if(['real-pass','observed-response'].includes(value?.state)&&route.source==='local')return;
            return value;
        }catch{}
    }
    function set(route,operation,state,source,response) {
        const next={state,source,at:now(),...(response&&{response:responseParameters(response)})};
        host.localStorage.setItem(evidenceKey(route,operation),JSON.stringify(next));
        return next;
    }
    function requireRoute(connection,operation) {
        const route=gptCapabilityRoute(connection);
        if(!route||!own(GPT_CAPABILITY_OPERATIONS,operation))throw Error('请选择可核对的 GPT 接入点、协议和确切型号。');
        return route;
    }
    return {
        inspect(connection) {
            const route=gptCapabilityRoute(connection);
            if(!route)return;
            const operations=Object.fromEntries(Object.keys(GPT_CAPABILITY_OPERATIONS).map(operation=>{
                const evidence=get(route,operation);
                return [operation,{compile:compileState(connection,operation),...(evidence??{state:'unconfirmed'})}];
            }));
            return {route,operations};
        },
        observe(route,operation) {
            if(!route||!own(GPT_CAPABILITY_OPERATIONS,operation))return;
            const previous=get(route,operation);
            if(previous?.state==='real-pass'||previous?.state==='unsupported'||previous?.state==='observed-response'&&route.transport!=='observed-network')return previous;
            if(route.source==='local')return set(route,operation,'local-response','loopback-response',route.response);
            return route.transport==='observed-network'?set(route,operation,'observed-response','decoded-provider-response',route.response):
                set(route,operation,'local-response','fixture-response',route.response);
        },
        confirmReal(connection,operation) {
            const route=requireRoute(connection,operation),current=get(route,operation);
            if(route.source==='local'||current?.state!=='observed-response'||current.source!=='decoded-provider-response')
                throw Error('当前线路没有可以核实为真实服务的对应回图。');
            return set(route,operation,'real-pass','user-confirmed-response',current.response);
        },
        markUnsupported(connection,operation) {
            const route=requireRoute(connection,operation);
            return set(route,operation,'unsupported','user-checked-provider-contract');
        },
        clear(connection,operation) {
            const route=requireRoute(connection,operation);
            host.localStorage.removeItem(evidenceKey(route,operation));
        },
        assertSupported(connection,operation) {
            const route=gptCapabilityRoute(connection);
            if(route&&operation&&get(route,operation)?.state==='unsupported')
                throw Error('此接入点的'+GPT_CAPABILITY_OPERATIONS[operation]+'已标为不支持。请核对线路能力后重新审阅。');
        },
    };
}

function bodyValue(body,name) {
    return typeof body?.get==='function'?body.get(name):body?.[name];
}

function attachmentCount(body) {
    if(typeof body?.getAll!=='function')return 0;
    return ['image','image[]'].reduce((count,key)=>count+body.getAll(key).filter(item=>item instanceof Blob).length,0);
}

export function gptRequestOperation(request) {
    if(request?.path==='/images/generations')return 'text';
    if(request?.path==='/images/edits'&&attachmentCount(request.body))
        return request.body.get('mask') instanceof Blob?'mask':'reference';
}

export function gptResponseTransport(route,response,expectedUrl) {
    if(route.source==='local')return 'loopback';
    return ['basic','cors'].includes(response.type)&&response.url===expectedUrl&&!response.headers.has('x-avs-fixture')?
        'observed-network':'synthetic';
}

function technicalSettings(input) {
    if(!input||typeof input!=='object')return {};
    const result={size:sizeValue(input.size),quality:enumValue(input.quality,['auto','low','medium','high','standard','hd']),
        background:enumValue(input.background,['auto','transparent','opaque']),outputFormat:enumValue(input.outputFormat,['png','jpeg','webp']),
        outputCompression:positiveInt(input.outputCompression,100),inputFidelity:enumValue(input.inputFidelity,['low','high']),
        count:positiveInt(input.count,20),referenceImages:positiveInt(input.referenceImages,20)};
    return Object.fromEntries(Object.entries(result).filter(([,value])=>value!==undefined));
}

export function gptResponseParameters(payload) {
    if(!payload||typeof payload!=='object')return {};
    return responseParameters({size:payload.size,quality:payload.quality,background:payload.background,outputFormat:payload.output_format,
        width:payload.width,height:payload.height,usage:{inputTokens:payload.usage?.input_tokens,outputTokens:payload.usage?.output_tokens,
            totalTokens:payload.usage?.total_tokens,inputImageTokens:payload.usage?.input_tokens_details?.image_tokens,
            inputTextTokens:payload.usage?.input_tokens_details?.text_tokens}});
}

function responseParameters(input={}) {
    if(!input||typeof input!=='object')return {};
    const {size,quality,background,outputFormat}=technicalSettings(input);
    const usage=Object.fromEntries(['inputTokens','outputTokens','totalTokens','inputImageTokens','inputTextTokens']
        .map(key=>[key,positiveInt(input.usage?.[key])]).filter(([,value])=>value!==undefined));
    return Object.fromEntries(Object.entries({size,quality,background,outputFormat,width:positiveInt(input.width,16384),height:positiveInt(input.height,16384),
        mime:enumValue(input.mime,['image/png','image/jpeg','image/webp']),bytes:positiveInt(input.bytes),
        ...(Object.keys(usage).length&&{usage})}).filter(([,value])=>value!==undefined));
}

/** Store an exact reviewed text and strictly allowlisted request/output scalars. */
export function normalizeGptImageRecord(value) {
    const row=value?.gptReceipt;
    if(!row||row.version!==1||!own(GPT_CAPABILITY_OPERATIONS,row.operation)||!modelId(row.model)||
        row.protocol!=='openai'||!['auto','edits'].includes(row.mode)||!['local','relay','official'].includes(row.source)||
        typeof row.endpoint!=='string'||!/^[a-f0-9]{16}$/.test(row.endpoint))return;
    const fields=Object.fromEntries(['positive','negative'].filter(key=>typeof value.promptReview?.fields?.[key]==='string'&&
        value.promptReview.fields[key].length<=250000).map(key=>[key,value.promptReview.fields[key]]));
    const request=technicalSettings(row.request),response=responseParameters(row.response);
    const gptReceipt={version:1,endpoint:row.endpoint,protocol:row.protocol,mode:row.mode,model:row.model,source:row.source,
        transport:row.source==='local'?'loopback':enumValue(row.transport,transports)??'synthetic',
        operation:row.operation,request,response};
    return {imageProtocol:'openai',imageProvider:'other',model:row.model,gptReceipt,
        ...(typeof fields.positive==='string'&&{promptReview:{version:2,confirmedAt:positiveInt(value.promptReview.confirmedAt,Number.MAX_SAFE_INTEGER),
            fields,fieldKinds:{positive:'positive',...(own(fields,'negative')&&{negative:'negative'})},parameters:JSON.stringify(request,null,2)},
            plan:{base:fields.positive,negative:fields.negative??'',characters:[]}}),
        ...(request.size&&{otherSize:request.size}),...(row.mode==='edits'&&{openaiCompatibilityMode:'edits'})};
}

export function rememberGptImage(blob,route,request,response,transport) {
    const operation=gptRequestOperation(request);
    if(!route||!operation||request.model!==route.model)return;
    const body=request.body;
    const number=name=>bodyValue(body,name)===null||bodyValue(body,name)===undefined?undefined:Number(bodyValue(body,name));
    const record=normalizeGptImageRecord({gptReceipt:{version:1,...route,operation,transport,
        request:{size:bodyValue(body,'size'),quality:bodyValue(body,'quality'),background:bodyValue(body,'background'),
            outputFormat:bodyValue(body,'output_format'),outputCompression:number('output_compression'),inputFidelity:bodyValue(body,'input_fidelity'),
            count:number('n'),referenceImages:attachmentCount(body)},response:{...response,mime:blob.type,bytes:blob.size}},promptReview:request.promptReview});
    if(record)imageRecords.set(blob,record);
    return record;
}

export const gptImageRecord=blob=>imageRecords.get(blob);

export function gptCapabilityMarkup() {
    return `<details class="studio-card studio-stack" data-field="gptCapabilityPanel" hidden><summary>GPT 图像能力回执</summary>
      <p class="studio-note" data-field="gptCapabilityRoute"></p>
      <div class="studio-stack" data-field="gptCapabilityRows"></div><p class="studio-note" data-field="gptCapabilityStatus" role="status"></p>
    </details>`;
}

export function paintGptCapabilities(host,field,connection,store,{confirm,refresh}) {
    const {document}=host,panel=field('gptCapabilityPanel');
    if(!panel)return;
    const result=store.inspect(connection);
    panel.hidden=!result;
    if(!result)return;
    field('gptCapabilityRoute').textContent=result.route.model+' · '+({official:'OpenAI 原生',relay:'OpenAI 兼容中转',local:'本地／环回线路'})[result.route.source]+
        ' · '+(result.route.mode==='auto'?'自动选择附图方式':'显式 GPT 文件模式');
    const stateLabel={unconfirmed:'未确认真实能力', 'local-response':'仅本地／合成回图 · 真实能力未确认',
        'observed-response':'已收到有效回图 · 待核对真实来源','real-pass':'真实通过 · 用户核对实际响应','unsupported':'不支持 · 用户核对服务说明'};
    const compileLabel={available:'可编译',unconfirmed:'编译方式未确认'};
    field('gptCapabilityRows').replaceChildren(...Object.entries(result.operations).map(([operation,evidence])=>{
        const row=document.createElement('div');row.className='studio-card studio-stack';row.dataset.gptCapability=operation;
        row.dataset.compile=evidence.compile;row.dataset.evidence=evidence.state;
        const label=document.createElement('p');label.textContent=GPT_CAPABILITY_OPERATIONS[operation]+' · '+compileLabel[evidence.compile]+' · '+stateLabel[evidence.state];row.append(label);
        if(evidence.at){
            const time=document.createElement('small'),reply=evidence.response;
            time.textContent=[new Date(evidence.at).toLocaleString(),reply?.width&&reply?.height&&reply.width+'×'+reply.height,reply?.mime].filter(Boolean).join(' · ');
            row.append(time);
        }
        const controls=document.createElement('div');controls.className='studio-row studio-actions';row.append(controls);
        const add=(text,key,action,message)=>{
            const button=document.createElement('button');button.type='button';button.textContent=text;button.setAttribute(key,operation);controls.append(button);
            button.onclick=async()=>{
                try {
                    if(message&&!await confirm(message,{title:text,accept:text}))return;
                    const current=refresh.connection();
                    const previous=gptCapabilityRoute(connection),next=gptCapabilityRoute(current);
                    if(JSON.stringify(previous)!==JSON.stringify(next))throw Error('接入点、协议或型号已改变，请重新核对。');
                    action(current,operation);refresh.paint();field('gptCapabilityStatus').textContent='已更新本机能力回执。';
                }catch(error){field('gptCapabilityStatus').textContent=error.message;}
            };
        };
        if(evidence.state==='observed-response'&&result.route.source!=='local')add('确认真实通过','data-gpt-attest',store.confirmReal,
            '确认这次回图来自当前确切模型和接口的真实服务。仅在你已核对真实来源时保存。');
        if(evidence.state!=='unsupported')add('按服务说明标为不支持','data-gpt-unsupported',store.markUnsupported,
            '请先核对当前接入点对这个确切型号和接口的说明。保存后，此路径将停止提交，清除回执可重新核对。');
        if(evidence.state!=='unconfirmed')add('清除回执','data-gpt-clear',store.clear);
        return row;
    }));
}
