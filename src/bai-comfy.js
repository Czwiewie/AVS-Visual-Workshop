import {importComfyWorkflow,validateComfyWorkflow} from './comfyui.js';
import {arr,str,baseUrl,contentId} from './bai-source.js';
export function frame(plan,landscape=false){
    const wide=plan.orientationLock==='landscape'||plan.orientationLock!=='portrait'&&landscape;
    const size=(wide?plan.landscapeSize:plan.portraitSize)||plan.resolution||(wide?'1216×832':'832×1216');
    const match=/^(\d+)\s*[x×*]\s*(\d+)$/i.exec(String(size).trim());
    if(!match)throw Error('画幅格式不正确');
    return {width:+match[1],height:+match[2]};
}
function makeSimple(s,size){
    const graph={};
    function add(type,inputs,index=0){
        const node=String(Object.keys(graph).length+1);
        graph[node]={class_type:type,inputs};
        return [node,index];
    }
    const kind=s.template||'checkpoint',checkpoint=kind==='checkpoint',flux=kind==='flux',moss=kind==='moss';
    if(!['checkpoint','flux','anima','moss'].includes(kind)||!s.model)throw Error('缺少模型或模板');
    let net=checkpoint?add('CheckpointLoaderSimple',{ckpt_name:s.model}):s.gguf?add('UnetLoaderGGUF',{unet_name:s.model}):add('UNETLoader',{unet_name:s.model,weight_dtype:'default'});
    let clip=checkpoint?['1',1]:flux?add('DualCLIPLoader',{type:'flux',clip_name1:s.clip1,clip_name2:s.clip2}):add('CLIPLoader',{type:moss?'moss_image':'qwen_image',clip_name:s.clip1});
    const vae=checkpoint?['1',2]:add('VAELoader',{vae_name:s.vae});
    for(const l of arr(s.loras).filter(l=>l.name&&l.enabled!==false)){
        const factor=Number(l.strength??1);
        net=checkpoint?add('LoraLoader',{model:net,clip,lora_name:l.name,strength_model:factor,strength_clip:factor}):
            add('LoraLoaderModelOnly',{model:net,lora_name:l.name,strength_model:factor});
        if(checkpoint)clip=[net[0],1];
    }
    const prompt=(prefix,token)=>[str(prefix).trim(),token].filter(Boolean).join(', ');
    let positive=add('CLIPTextEncode',{clip,text:prompt(s.positive,'%prompt%')});
    const negative=add('CLIPTextEncode',{clip,text:flux?'':prompt(s.negative,'%negative_prompt%')});
    if(flux&&Number(s.guidance)>0)positive=add('FluxGuidance',{conditioning:positive,guidance:+s.guidance});
    if(kind==='anima')net=add('ModelSamplingAuraFlow',{model:net,shift:Number(s.shift??3)});
    const latent=add(checkpoint?'EmptyLatentImage':moss?'EmptyFlux2LatentImage':'EmptySD3LatentImage',{...size,batch_size:1});
    const samples=add('KSampler',{model:net,positive,negative,latent_image:latent,steps:Number(s.steps??24),cfg:Number(s.cfg??7),sampler_name:s.sampler||'euler',scheduler:s.scheduler||'normal',denoise:1,seed:'%seed%'});
    add('SaveImage',{images:add('VAEDecode',{samples,vae}),filename_prefix:'AVS'});
    return graph;
}
export function buildBaiWorkflow(w,wide=false){
    const size=frame(w,wide);
    const graph=w.mode==='simple'?makeSimple(w.simple??{},size):typeof w.workflow==='string'?JSON.parse(w.workflow):structuredClone(w.workflow);
    const nodes=graph?.prompt?.[Object.keys(graph?.prompt??{})[0]]?.class_type?graph.prompt:graph;
    for(const node of Object.values(nodes??{})){
        for(const [k,v] of Object.entries(node.inputs??{})){
            if(v==='%width%'||v==='%height%')node.inputs[k]=size[v.slice(1,-1)];
            if(typeof v==='string'&&v.includes('%positive_prompt%'))node.inputs[k]=v.replaceAll('%positive_prompt%','%prompt%');
        }
    }
    const workflow=importComfyWorkflow(JSON.stringify(nodes),w.name||'柏宝绘工作流');
    validateComfyWorkflow(workflow);
    return workflow;
}
export function baiComfy(c={},warnings=[]){
    const entries=arr(c.workflows).length?c.workflows:c.workflow?[c]:[];
    return entries.flatMap((w,index)=>{
        const name=str(w.name,'工作流 '+(index+1));
        try{
            const server=arr(c.servers).find(s=>s.id===w.serverId)??(!w.serverId?arr(c.servers)[0]:null);
            const url=baseUrl(server?.url??w.url??(!w.serverId?c.url:''));
            const id='bbcf-'+contentId([w,url]);
            const profile={id,name:name.slice(0,60),workflow:buildBaiWorkflow(w),kind:'custom',promptMode:w.naturalLanguage?'prose':'tags'};
            if(!url)warnings.push(name+' 缺少对应服务器，使用前请指定 ComfyUI 地址');
            return [{id,name,profile,url,sourceId:w.id,tag:w.promptSetId?'set-'+w.promptSetId:'comfy',kind:w.kind}];
        }catch(e){warnings.push(name+' 仅归档 · '+e.message);return [];}
    });
}
