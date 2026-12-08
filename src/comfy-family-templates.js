import {comfyStringOptions} from './comfy-templates.js';
import {importComfyWorkflow,validateComfyWorkflow} from './comfyui.js';
import {comfyConnectionInfo,inspectComfyWorkflowSchema} from './comfy-connection.js';
import {workConnectionFingerprint} from './private-work-records.js';

const commit='16779bd76e7247f0875feb9776d079aef3d3e598';
const source=(file,sha256)=>Object.freeze({commit,file,sha256});
export const COMFY_FAMILY_TEMPLATES=Object.freeze({
    'flux1-dev':Object.freeze({name:'Flux.1 Dev · 分离模型',clip:'DualCLIPLoader',clipType:'flux',latent:'EmptySD3LatentImage',
        steps:20,cfg:1,dimensionMultiple:16,negative:false,
        source:source('templates/flux_dev_checkpoint_example.json','41914bad2aa6352fbe486a63a85d188de98a6a2b1e900e55642e378395325f7f'),
        assets:Object.freeze({model:'flux1-dev.safetensors',encoder:'clip_l.safetensors',encoder2:'t5xxl_fp16.safetensors',vae:'ae.safetensors'}),
    }),
    'anima-base-v1':Object.freeze({name:'Anima Base v1 · 分离模型',clip:'CLIPLoader',clipType:'stable_diffusion',latent:'EmptyLatentImage',
        steps:30,cfg:4,dimensionMultiple:8,negative:true,
        source:source('templates/image_anima_base_v1.json','5c01d75975c46ba369119fb8aac2ce09144cef3c38576aef4422a07c73bdd9c1'),
        assets:Object.freeze({model:'anima-base-v1.0.safetensors',encoder:'qwen_3_06b_base.safetensors',vae:'qwen_image_vae.safetensors',lora:'anima-turbo-lora-v0.2.safetensors'}),
    }),
});
const own=(value,key)=>Object.hasOwn(value,key);
const record=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const label={model:'扩散模型',encoder:'文本编码器',encoder2:'第二文本编码器',vae:'VAE',lora:'LoRA',sampler:'采样器',scheduler:'调度器',width:'宽度',height:'高度',steps:'步数',cfg:'CFG',loraStrength:'LoRA 强度'};
const specFor=(metadata,node,key)=>metadata[node]?.input?.required?.[key]??metadata[node]?.input?.optional?.[key];
const definition=(id)=>own(COMFY_FAMILY_TEMPLATES,id)?COMFY_FAMILY_TEMPLATES[id]:undefined;
const hasSpec=(metadata,node,key)=>Array.isArray(specFor(metadata,node,key));
const port=(id,index=0)=>[String(id),index];
const node=(class_type,inputs)=>({class_type,inputs});

function apiGraph(family,value){
    const {model,encoder,encoder2,vae,lora,width,height,steps,cfg,sampler,scheduler,loraStrength,defaultDevice}=value;
    const graph={
        '1':node('UNETLoader',{unet_name:model,weight_dtype:'default'}),
        '2':node(family.clip,{...(family.clip==='DualCLIPLoader'?{clip_name1:encoder,clip_name2:encoder2}:{clip_name:encoder}),type:family.clipType,
            ...(defaultDevice&&{device:'default'})}),
        '3':node('VAELoader',{vae_name:vae}),
        '4':node(family.latent,{width,height,batch_size:1}),
        '5':node('CLIPTextEncode',{text:'{{positive}}',clip:port(2)}),
        '6':family.negative?node('CLIPTextEncode',{text:'{{negative}}',clip:port(2)}):node('ConditioningZeroOut',{conditioning:port(5)}),
        '7':node('KSampler',{model:port(lora?10:1),positive:port(5),negative:port(6),latent_image:port(4),seed:'{{seed}}',steps,cfg,
            sampler_name:sampler,scheduler,denoise:1}),
        '8':node('VAEDecode',{samples:port(7),vae:port(3)}),
        '9':node('SaveImage',{images:port(8),filename_prefix:'AVS'}),
    };
    if(lora)graph['10']=node('LoraLoaderModelOnly',{model:port(1),lora_name:lora,strength_model:loraStrength});
    return graph;
}

function familyWorkflow(family,graph,name){
    const workflow=importComfyWorkflow(JSON.stringify(graph),name);
    // ConditioningZeroOut traces back to the positive encoder, but the pinned
    // Flux branch intentionally has no separate writable negative text slot.
    if(!family.negative)workflow.negative='';
    return workflow;
}

const numericInputs={KSampler:{seed:'INT',steps:'INT',cfg:'FLOAT',denoise:'FLOAT'},EmptyLatentImage:{width:'INT',height:'INT',batch_size:'INT'},
    EmptySD3LatentImage:{width:'INT',height:'INT',batch_size:'INT'},LoraLoaderModelOnly:{strength_model:'FLOAT'}};
const inputTypes={
    CLIPTextEncode:{text:'STRING',clip:'CLIP'},ConditioningZeroOut:{conditioning:'CONDITIONING'},
    KSampler:{model:'MODEL',positive:'CONDITIONING',negative:'CONDITIONING',latent_image:'LATENT'},
    VAEDecode:{samples:'LATENT',vae:'VAE'},SaveImage:{images:'IMAGE',filename_prefix:'STRING'},LoraLoaderModelOnly:{model:'MODEL'},
};

function structuralIssues(metadata,graph){
    const issues=[];
    for(const [id,{class_type,inputs}] of Object.entries(graph)){
        const info=metadata[class_type];
        if(!record(info?.input?.required)){issues.push('缺少节点或必填输入说明：'+class_type+'。');continue;}
        for(const key of Object.keys(info.input.required))if(!own(inputs,key))issues.push(class_type+' 需要本模板未声明的必填输入 '+key+'。');
        for(const key of Object.keys(inputs)){
            const spec=specFor(metadata,class_type,key),expected=numericInputs[class_type]?.[key]??inputTypes[class_type]?.[key];
            if(!Array.isArray(spec)||spec[1]?.remote||spec[1]?.multiselect||expected&&spec[0]!==expected){
                issues.push(class_type+'.'+key+' 缺少可确认的 '+(expected??'静态枚举')+' 输入。');continue;
            }
            if(!expected&&!comfyStringOptions(metadata,class_type,key).length)
                issues.push(class_type+'.'+key+' 没有可用的服务端静态枚举。');
            const value=inputs[key];
            if(Array.isArray(value)&&expected&&metadata[graph[value[0]]?.class_type]?.output?.[value[1]]!==expected)
                issues.push('节点 #'+id+' '+class_type+'.'+key+' 的上游未声明 '+expected+' 输出。');
        }
        if(class_type==='SaveImage'&&info.output_node!==true)issues.push('SaveImage 未被服务端声明为回图输出。');
    }
    return [...new Set(issues)];
}

function constrainedNumber(metadata,kind,role,min,max,step){
    const spec=specFor(metadata,kind,role)?.[1];
    return {min:typeof spec?.min==='number'?Math.max(min,spec.min):min,max:typeof spec?.max==='number'?Math.min(max,spec.max):max,
        step:typeof spec?.step==='number'&&spec.step>0?spec.step:step};
}

export function comfyFamilyCatalog(metadata,familyId,version=''){
    const family=definition(familyId);
    if(!family||!record(metadata))throw Error('没有可用于核对简易家族的 ComfyUI 节点清单。');
    const list=(node,key)=>comfyStringOptions(metadata,node,key);
    const dual=family.clip==='DualCLIPLoader';
    const options={model:list('UNETLoader','unet_name'),encoder:list(family.clip,dual?'clip_name1':'clip_name'),
        ...(dual&&{encoder2:list(family.clip,'clip_name2')}),vae:list('VAELoader','vae_name').filter(value=>value!=='pixel_space'),
        sampler:list('KSampler','sampler_name'),scheduler:list('KSampler','scheduler'),lora:list('LoraLoaderModelOnly','lora_name')};
    const limits={width:constrainedNumber(metadata,family.latent,'width',64,2048,family.dimensionMultiple),
        height:constrainedNumber(metadata,family.latent,'height',64,2048,family.dimensionMultiple),steps:constrainedNumber(metadata,'KSampler','steps',1,100,1),
        cfg:constrainedNumber(metadata,'KSampler','cfg',0,30,.1),loraStrength:constrainedNumber(metadata,'LoraLoaderModelOnly','strength_model',-2,2,.05)};
    const defaultDevice=hasSpec(metadata,family.clip,'device');
    const defaults={model:'',encoder:'',...(dual&&{encoder2:''}),vae:'',lora:'',sampler:options.sampler.includes('euler')?'euler':'',
        scheduler:options.scheduler.includes('simple')?'simple':'',steps:family.steps,cfg:family.cfg,width:1024,height:1024,loraStrength:1};
    const issues=structuralIssues(metadata,apiGraph(family,{...defaults,defaultDevice}));
    if(!list(family.clip,'type').includes(family.clipType))issues.push(family.clip+' 缺少官方编码器类型 '+family.clipType+'。');
    if(!list('UNETLoader','weight_dtype').includes('default'))issues.push('UNETLoader 未声明固定权重模式 default。');
    if(defaultDevice&&!list(family.clip,'device').includes('default'))issues.push(family.clip+' 未声明固定设备模式 default。');
    for(const key of Object.keys(options))if(key!=='lora'&&!options[key].length)issues.push('缺少可选的'+label[key]+'，请核对服务端资产或节点。');
    const loraIssues=structuralIssues(metadata,apiGraph(family,{...defaults,defaultDevice,lora:options.lora[0]||'unavailable'}))
        .filter(message=>message.includes('LoraLoaderModelOnly')||message.includes('上游未声明 MODEL 输出'));
    return {metadata,version,familyId,family,options,limits,defaults,defaultDevice,issues:[...new Set(issues)],loraIssues};
}

function safeNumber(value,range,key){
    const number=typeof value==='string'&&value.trim()===''?NaN:Number(value);
    if(!Number.isFinite(number)||number<range.min||number>range.max||['width','height','steps'].includes(key)&&!Number.isInteger(number))
        throw Error(label[key]+'须在 '+range.min+'～'+range.max+' 的可用范围内。');
    return number;
}

function disallowKnownSwaps(familyId,key,value){
    for(const [id,family] of Object.entries(COMFY_FAMILY_TEMPLATES)){
        for(const [role,known] of Object.entries(family.assets)){
            if(value===known&&(familyId!==id||key!==role))
                throw Error('已知上游资产 '+known+' 属于 '+family.name+' 的'+label[role]+'，此处不能替用。');
        }
    }
}

export function comfyFamilyEndpoint(base){
    return workConnectionFingerprint('comfy',comfyConnectionInfo(base).base);
}

export function buildComfyFamilyWorkflow(form,catalog,{base,name}={}){
    if(!catalog||catalog.issues.length)throw Error(catalog?.issues.join(' ')||'请先读取当前接入点的节点说明与资产枚举。');
    const {familyId,family,options,limits,defaultDevice}=catalog;
    if(form.family!==familyId||form.assetsConfirmed!==true)throw Error('请确认所选资产与当前模型家族及各自角色相符。');
    const simple={family:familyId};
    for(const [key,values] of Object.entries(options)){
        const value=String(form[key]??'');
        if(key==='lora'&&!value){simple.lora='';continue;}
        if(!values.includes(value))throw Error('请明确选择当前接入点的'+label[key]+'。');
        if(own(family.assets,key)||key==='lora')disallowKnownSwaps(familyId,key,value);
        simple[key]=value;
    }
    if(simple.encoder2===simple.encoder)throw Error('Flux.1 的 CLIP-L 与 T5-XXL 须绑定不同的资产。');
    if(simple.lora&&(form.loraConfirmed!==true||catalog.loraIssues.length))
        throw Error(catalog.loraIssues.join(' ')||'请单独确认所选 LoRA 适于这个模型家族。');
    for(const [key,range] of Object.entries(limits))simple[key]=key==='loraStrength'&&!simple.lora?1:safeNumber(form[key],range,key);
    if(simple.width%family.dimensionMultiple||simple.height%family.dimensionMultiple)
        throw Error('本家族宽高须为 '+family.dimensionMultiple+' 的倍数。');
    if(!family.negative&&simple.cfg!==1)throw Error('当前 Flux.1 官方图使用置零负向条件，CFG 固定为 1。');
    simple.defaultDevice=defaultDevice;
    const graph=apiGraph(family,simple);
    const workflow=familyWorkflow(family,graph,name||family.name);
    validateComfyWorkflow(workflow);
    const schema=inspectComfyWorkflowSchema(catalog.metadata,workflow);
    if(schema.issues.length)throw Error(schema.issues.map(({node,field,message})=>(node?'节点 #'+node:'')+(field?' '+field+'：':' ')+message).join(' '));
    workflow.simpleFamily={version:1,id:familyId,endpoint:comfyFamilyEndpoint(base),source:{...family.source},config:{...simple,endPointAssetsConfirmed:true}};
    return {workflow,simple};
}

export function copyComfyFamilySeal(workflow){
    if(workflow?.simpleFamily===undefined)return undefined;
    const seal=workflow.simpleFamily,family=record(seal)&&definition(seal.id),config=seal?.config;
    const fail=()=>{throw Error('简易家族工作流的节点、参数、绑定或上游版本已改变。请回该家族的简易模板重新检查和审阅。');};
    if(!family||seal.version!==1||typeof seal.endpoint!=='string'||!/^[\da-f]{16}$/.test(seal.endpoint)||
        !record(seal.source)||Object.entries(family.source).some(([key,value])=>seal.source[key]!==value)||
        !record(config)||config.family!==seal.id||typeof config.defaultDevice!=='boolean'||config.endPointAssetsConfirmed!==true)fail();
    const expectedFields=['family','model','encoder',...(family.clip==='DualCLIPLoader'?['encoder2']:[]),'vae','lora','sampler','scheduler',
        'width','height','steps','cfg','loraStrength','defaultDevice','endPointAssetsConfirmed'];
    if(Object.keys(config).length!==expectedFields.length||expectedFields.some(key=>!own(config,key)))fail();
    for(const key of ['model','encoder',...(family.clip==='DualCLIPLoader'?['encoder2']:[]),'vae','lora','sampler','scheduler'])
        if(typeof config[key]!=='string'||config[key].length>500||key!=='lora'&&!config[key])fail();
    if(!['width','height','steps','cfg','loraStrength'].every(key=>typeof config[key]==='number'&&Number.isFinite(config[key])))fail();
    const expected=familyWorkflow(family,apiGraph(family,config),workflow.name);
    const canonicalGraph=graph=>JSON.stringify(Object.entries(graph).map(([key,row])=>[key,row.class_type,Object.entries(row.inputs).sort()]).sort());
    if(!record(workflow.graph)||canonicalGraph(workflow.graph)!==canonicalGraph(expected.graph)||
        ['positive','negative','seed','output'].some(key=>workflow[key]!==expected[key]))fail();
    return {version:1,id:seal.id,endpoint:seal.endpoint,source:{...family.source},config:{...config}};
}

export function assertCheckedComfyFamily(workflow,catalog,{base,checkedBase}={}){
    const seal=copyComfyFamilySeal(workflow);
    if(!seal)return;
    const endpoint=comfyFamilyEndpoint(base);
    if(seal.endpoint!==endpoint)throw Error('本简易工作流绑定另一接入点。请恢复原接入点，或在当前接入点重建并审阅。');
    if(!catalog||checkedBase!==endpoint||catalog.familyId!==seal.id)
        throw Error('请先在简易模板中明确读取本接入点的 ComfyUI 节点与资产，再审阅。');
    const {simple}=buildComfyFamilyWorkflow({...seal.config,assetsConfirmed:true,loraConfirmed:true},catalog,{base,name:workflow.name});
    if(simple.defaultDevice!==seal.config.defaultDevice)throw Error('接入点设备输入契约已变化，请重建并审阅简易工作流。');
}
