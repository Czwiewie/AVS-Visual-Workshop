import {makeImageRequest} from '../api.js';
import {minimaxBody,minimaxImagePath} from '../minimax-provider.js';
import {assertNaiArtist} from '../nai-artist-policy.js';
import {NAI_MODEL_IDS,naiRelayWireBody,resolveNaiConnection} from '../nai-relay.js';
import {requestPromptFields} from '../prompt-review.js';
import {endfieldCases} from './endfield-cases.js';

export const families={gpt:'GPT Image',gemini:'Gemini',grok:'Grok',qwen:'Qwen',seedream:'Seedream',minimax:'MiniMax',
    nai45:'NovelAI 4.5',nai5:'NovelAI 5',comfy:'ComfyUI'};
export const others=Object.keys(families).slice(0,6);
export function classify(source){
    const c=resolveNaiConnection(source),p=c.imageProtocol;
    if(p==='nai')return ['nai45','nai5'][NAI_MODEL_IDS.indexOf(c.naiModel)]||'';
    if(p==='comfy')return p;
    if(p!=='openai')return others.includes(p)&&p!=='gpt'?p:'';
    const m=c.imageModel?.trim().toLowerCase()||'';
    const hits=others.filter(f=>new RegExp('(?:^|[/._ -])'+f+'(?=[0-9/._ -]|$)').test(m));
    if(['image-01','image-01-live'].includes(m))hits.push('minimax');
    const mode=String(c.openaiReferenceMode||'').replace(/-json$/,'');
    if(others.includes(mode))hits.push(mode);
    return new Set(hits).size===1?hits[0]:'';
}
export function trialConnection(source){
    const c=resolveNaiConnection(source);
    const p=c.imageProtocol;
    const kind=['nai','comfy'].includes(p)?p:'other';
    if(!['openai','nai','comfy',...others.slice(1)].includes(p)||c.generationCategory&&c.generationCategory!==kind)
        throw Error('请核对当前生图分类与线路。');
    const config={...c,artistString:null,referenceStyle:false,referenceSettings:undefined};
    if(p==='nai'){
        if(!classify(config))throw Error('请先选择 NovelAI 4.5 或 5 的参数格式。');
        const artist=structuredClone(c.artistString);
        if(artist)delete artist.importedRecipe;
        assertNaiArtist(c,artist);
        // A controlled text-only run uses the artist, not saved image inputs or custom parameters.
        Object.assign(config,{artistString:artist,naiAdvanced:undefined,naiAdjustment:undefined,naiParameterDecision:undefined,
            naiParameterBinding:undefined,naiImportedQuality:undefined,naiImportedQualityText:undefined,naiVibe:undefined,naiVibes:undefined});
    }else if(p==='comfy'){
        const graph=c.comfyWorkflow?.graph||{};
        const nodes=Object.values(graph),count=t=>nodes.filter(v=>v.class_type===t).length;
        const allowed=['CheckpointLoaderSimple','CLIPTextEncode','KSampler','EmptyLatentImage','VAEDecode','SaveImage','VAELoader','LoraLoader','CLIPSetLastLayer'];
        if(nodes.some(x=>!allowed.includes(x.class_type))||count('SaveImage')!==1||count('KSampler')!==1||count('EmptyLatentImage')!==1||
            count('CLIPTextEncode')!==2||!c.comfyWorkflow.positive||!c.comfyWorkflow.negative)
            throw Error('实测需要文生图工作流，含正负双栏、一个空潜空间、一次采样和一个保存节点。自定义节点请在普通创作里使用。');
        config.comfyWorkflow=structuredClone(c.comfyWorkflow);
        const latent=Object.values(config.comfyWorkflow.graph).find(x=>x.class_type==='EmptyLatentImage');
        Object.assign(latent.inputs,{batch_size:1,width:1024,height:1024});
    }else if(p!=='openai'){
        config[p+'Aspect']='1:1';
        if(p==='minimax'&&/^image-01(-live)?$/.test(config.imageModel))config.minimaxResolution='原生';
    }else{
        const [w,h]=String(config.otherSize||'auto').split('x');
        const mode=config.openaiReferenceMode;
        if(mode==='grok-json')config.otherSize='auto';
        else if(!(h&&w===h))config.otherSize=mode==='seedream-json'?'2048x2048':
            mode==='minimax-json'?'1024x1024':w==='auto'?'auto':'1024x1024';
    }
    return config;
}
export function trialStamp({connection:c,request:r}){
    return JSON.stringify([r.path,r.model,c.imageProtocol==='nai'?naiRelayWireBody(c,r.body):r.body]);
}
export function trialGeometry(c){
    const p=c.imageProtocol;
    if(['comfy','nai'].includes(p))return '1024x1024';
    return p==='openai'?c.otherSize==='auto'?'兼容线路自动尺寸，文字要求正方形':c.otherSize:
        ['1:1',c[p+'Resolution']].filter(Boolean).join(' · ');
}
export function trialTransport(c){
    switch(c.imageProtocol){
    case 'nai':return [c.imageProvider==='official'?'official':c.naiRelayTransport,c.naiRelayPayload||'native'].join('/');
    case 'comfy':return c.comfyPromptMode==='tags'?'tags':'prose';
    case 'openai':return c.openaiReferenceMode||'auto';
    case 'gemini':return c.geminiTransport||'default';
    default:return 'native';
    }
}
function miniRequest(config,c){
    // Short edition, composed by field instead of truncating the end of the action.
    const a=c.plan.characters[0],model=config.imageModel;
    const prompt=['Arknights: Endfield. '+c.romanName+' alone. Square full-body operator splash on white, hair and shoes in frame.',
        'Azur Lane 2024+ 2D art, tapered lines, cel shadows, layered hair, soft luminous skin, light fabric folds, hard metal glints.',
        a.drawIdentity.features,a.outfit,a.pose,a.expression,a.gaze,c.plan.shot.layout].join(' ');
    return {model,path:minimaxImagePath(model,false),prompt,body:minimaxBody(config,prompt)};
}
export function trialEntry(connection,c,geometry){
    const {imageProtocol:p,imageModel:m}=connection;
    const legacy=p==='minimax'&&/^image-01(-live)?$/.test(m);
    const special=p==='nai'||p==='comfy';
    const style=p==='nai'?{artist:connection.artistString}:null;
    const draw={width:1024,height:1024,count:1,...(special?{steps:28,scale:7,rescale:0,sampler:'k_euler_ancestral',seed:172904+endfieldCases.indexOf(c)}:{})};
    const request=legacy?miniRequest(connection,c):makeImageRequest(connection,structuredClone(c.plan),style,draw);
    const body=JSON.stringify(request.body);
    const fields=requestPromptFields(request);
    const prompt=special?fields.map(f=>f.label+'\n'+f.value).join('\n\n'):request.prompt;
    if(!request.prompt||request.styleImage||request.referenceUsage?.characters||!prompt.toLowerCase().includes(c.romanName.toLowerCase())||
        request.body.n>1||!body.includes(JSON.stringify(request.prompt).slice(1,-1))||
        fields.some(f=>f.value&&!body.includes(JSON.stringify(f.value).slice(1,-1)))||
        p==='nai'&&(request.body.parameters?.n_samples!==1||request.body.action!=='generate'||request.body.parameters.seed!==draw.seed||
            request.body.parameters.width!==1024||request.body.parameters.height!==1024)||
        /data:image\/|https?:\/\/|(?:Bearer|Basic)\s+\S{6,}|sk-[a-z0-9_-]{16,}/i.test(body)||
        Object.entries(connection).some(([k,v])=>/(key|token)$/i.test(k)&&typeof v==='string'&&v.length>=8&&body.includes(v)))
        throw Error('请核对实测文字、画师串和工作流。须匹配本角色，每次一张，不能含链接、原图或凭据。');
    if(p==='comfy'){
        const graph=request.body.prompt;
        const sample=Object.values(graph).find(v=>v.class_type==='KSampler').inputs;
        const inputs=[sample.positive,sample.negative].map(v=>Array.isArray(v)?graph[v[0]]?.inputs.text:null);
        if(inputs[0]!==request.prompt||inputs[1]!==request.comfy.negative||!inputs[1])
            throw Error('工作流正负栏与采样器未正确连接，未提交。');
    }
    const label=p==='nai'?'当前画师串与固定人物栏':p==='comfy'?'当前工作流副本与固定文字':legacy?'Image 01 精简版':'固定文字';
    return {connection,request,style,prompt,trial:'endfield',label:c.name+' · '+m,
        note:p+' · '+geometry+' · '+label+'，原画仅供本机核对。'+(special?'采样种子 '+(request.comfy?.seed??request.body.parameters?.seed??'由工作流决定')+'。':'不锁定随机种子。')};
}
