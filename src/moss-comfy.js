import {buildComfyRequest,comfySlots,validateComfyWorkflow} from './comfyui.js';
import {comicLettering} from './comics.js';
import {MOSS_LAYOUT_REFERENCE} from './moss-layout.js';

const MOSS_GUIDE_COMMIT=MOSS_LAYOUT_REFERENCE.commit;
const idPattern=/^[\w:-]{1,150}$/;
const workflowInputs=(metadata,node)=>metadata?.[node.class_type]?.input;
const schemaField=(inputs,name)=>inputs?.required?.[name]??inputs?.optional?.[name];
const link=(graph,raw)=>Array.isArray(raw)&&raw.length===2&&typeof raw[0]==='string'&&Object.hasOwn(graph,raw[0])&&
    Number.isInteger(raw[1])&&raw[1]>=0?raw:undefined;

function upstream(graph,start){
    const seen=new Set(),visit=[start];
    while(visit.length){
        const id=visit.pop();if(seen.has(id)||!Object.hasOwn(graph,id))continue;
        seen.add(id);
        for(const value of Object.values(graph[id].inputs??{})){
            const edge=link(graph,value);if(edge)visit.push(edge[0]);
        }
    }
    return seen;
}

export function mossCanvasChoices(workflow,metadata) {
    const branch=upstream(workflow?.graph??{},workflow?.output);
    return Object.entries(workflow?.graph??{}).flatMap(([node,entry])=>{
        if(!branch.has(node))return [];
        const {width,height}=entry.inputs??{};
        if(![width,height].every(n=>Number.isSafeInteger(n)&&n>0&&n%16===0))return [];
        if(metadata){
            const schema=workflowInputs(metadata,entry);
            if(!['width','height'].every(name=>schemaField(schema,name)?.[0]==='INT'))return [];
        }
        return [{node,width,height,label:'#'+node+' · '+entry.class_type+' · '+width+' × '+height}];
    });
}

export function mossWorkflowBinding(workflow,canvasNode,metadata) {
    validateComfyWorkflow(workflow);
    const slot=comfySlots(workflow.graph).find(row=>row.id===workflow.positive);
    if(!slot||/\{\{(?:positive|negative|seed)\}\}|%(?:prompt|negative_prompt|seed)%/.test(slot.value))
        throw Error('MOSS 须在 ComfyUI 设置明确绑定一个可完整写入 JSON 的正向文本字段。不能使用组绑定或占位符。');
    if(!workflow.output)throw Error('请为 MOSS 工作流明确选择一个图片输出节点。');
    const {graph}=workflow,branch=upstream(graph,workflow.output);
    if(!branch.has(slot.node))throw Error('所选正向文本没有连接到实际回图分支，请重新绑定。');
    const canvas=mossCanvasChoices(workflow,metadata).find(row=>row.node===canvasNode);
    if(!canvas)throw Error('请明确选择实际送模型的画布。同一节点须连接到回图分支，提供各为 16 倍数的正整数 width 与 height，并由服务端声明 INT。');
    if(canvas.node!==slot.node) {
        // Separate text and dimensions must converge at the same sampler. This
        // avoids mistaking an unrelated image-resize field for the model canvas.
        const candidates=[...branch].filter(id=>{
            const {inputs}=graph[id],dimensions=link(graph,inputs.latent_image),positive=link(graph,inputs.positive);
            if(dimensions?.[0]!==canvas.node||!positive||!upstream(graph,positive[0]).has(slot.node))return false;
            return !metadata||metadata[graph[canvas.node].class_type]?.output?.[dimensions[1]]==='LATENT'&&
                schemaField(workflowInputs(metadata,graph[id]),'latent_image')?.[0]==='LATENT';
        });
        if(candidates.length!==1)throw Error('所选尺寸与正向文本未唯一汇合在回图分支的采样节点（尺寸须直接连接 latent_image）。请在 ComfyUI 核对已明确支持布局的工作流。');
    }
    if(canvas.width<400||canvas.height<400||canvas.width>4096||canvas.height>4096||canvas.width*canvas.height>12000000)
        throw Error('MOSS 派生漫画的可编辑画布为 400—4096 像素，总面积不超过 1200 万像素；请在原工作流调整。');
    if(metadata){
        const input=schemaField(workflowInputs(metadata,workflow.graph[slot.node]),slot.key);
        if(input?.[0]!=='STRING'||input[1]?.forceInput)throw Error('服务端未确认所选 MOSS 正向输入可直接写入文本。');
        const output=metadata[workflow.graph[workflow.output].class_type];
        if(output?.output_node!==true)throw Error('服务端未声明所选节点为回图输出。');
        if(canvas.node===slot.node&&![...branch].some(id=>Object.values(graph[id].inputs).some(value=>{
            const edge=link(graph,value);return edge?.[0]===canvas.node&&metadata[graph[canvas.node].class_type]?.output?.[edge[1]]==='IMAGE';
        })))throw Error('合并提示与尺寸的节点须在回图分支明确提供 IMAGE 输出。');
    }
    return {canvas,positive:{node:slot.node,key:slot.key},output:workflow.output};
}

export function mossWorkflowText(workflow) {
    return JSON.stringify({name:workflow.name,graph:workflow.graph,positive:workflow.positive,
        negative:workflow.negative,seed:workflow.seed,output:workflow.output});
}

export function makeMossComfyRequest(workflow,binding,layout,draw) {
    const request=buildComfyRequest(workflow,'prose',{positive:layout.prompt,
        negative:layout.modelLetters.length?'duplicate panels, wrong lettering':'duplicate panels, text, lettering, speech balloons'},draw);
    const {node,key}=binding.positive;
    if(request.body.prompt[node].inputs[key]!==layout.prompt||request.comfy.positive!==layout.prompt)
        throw Error('MOSS 正向 JSON 未按已确认的单一字段绑定。');
    const {width,height}=request.body.prompt[binding.canvas.node].inputs;
    if(width!==binding.canvas.width||height!==binding.canvas.height)throw Error('实际请求画幅与 MOSS 已确认画布不符，未提交。');
    request.mossLayout=true;
    return request;
}

export const mossComicProjectId=taskId=>'comic-project:moss-'+taskId;

export function mossComicDerivative(record,page,panel,pageSource,layout,{historyId,panelId,scope,cardKey,workflowSha256,canvas,positive,lettering}) {
    return {documentVersion:3,projectVersion:4,sourceMode:'whole-page',layout:'page',pages:1,
        pageWidth:canvas.width,pageHeight:canvas.height,
        title:(record.title||'漫画')+' · 第'+(page+1)+'页 MOSS 整页版',readingDirection:record.readingDirection==='rtl'?'rtl':'ltr',
        letterFlow:record.letterFlow??'vertical',letteringStyle:record.letteringStyle??'manga',
        historyId,scope,cardKey,draftId:record.draftId,retentionManaged:true,
        derivedFrom:{historyId:record.historyId,page},originSource:structuredClone(pageSource),
        neutralStoryboard:{layout:record.layout,sourcePanels:panel.sourcePanels,cells:panel.sourceLayout},
        mossLayout:{guide:MOSS_GUIDE_COMMIT,guideSha256:MOSS_LAYOUT_REFERENCE.guideSha256,workflowSha256,
            canvas:{width:canvas.width,height:canvas.height},positive,lettering},
        ...(lettering==='local'&&record.fontAssets?.length&&{fontAssets:structuredClone(record.fontAssets)}),
        panels:[{...panel,id:panelId,origin:{kind:'generated-moss-page'},letters:comicLettering(layout.localLetters,48),textBaked:lettering==='baked'}]};
}

export async function saveMossComicResult(library,taskId,scope,blob,dimensions,generation) {
    if(typeof taskId!=='string'||!idPattern.test(taskId)||!blob?.size)throw Error('MOSS 原任务记录无效。');
    const key=mossComicProjectId(taskId),record=await library.getComic(key),panel=record?.panels?.[0];
    if(record?.scope!==scope||record?.mossLayout?.guide!==MOSS_GUIDE_COMMIT||!panel)
        throw Error('原 MOSS 分镜恢复记录不可用，回图仍可下载。');
    if(record.mossLayout.canvas.width!==dimensions.width||record.mossLayout.canvas.height!==dimensions.height)
        throw Error('MOSS 回图尺寸与已审阅画布不同。原图可下载，未生成错位的本地叠字。');
    if(panel.imageId&&panel.imageId!==taskId)throw Error('原 MOSS 项目的图片已被替换，未覆盖已有图片。');
    if(!panel.imageId||!await library.getComicArt(taskId)){
        const next={...record,panels:[{...panel,imageId:taskId,generation:panel.generation??generation}]};
        try{await library.commitComic(key,next,record.revision,[[taskId,blob]]);}
        catch(error){
            // Another tab may have saved this same result while the transaction was pending.
            if(!error.comicConflict)throw error;
            const current=await library.getComic(key);
            if(current?.scope!==scope||current.panels[0]?.imageId!==taskId||!await library.getComicArt(taskId))throw error;
        }
    }
    return {comicId:record.historyId,projectId:key};
}
