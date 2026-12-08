import {comfyWorkflowChoices,validateComfyWorkflow} from './comfyui.js';

const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value)&&[Object.prototype,null].includes(Object.getPrototypeOf(value));
const own=(value,key)=>Object.hasOwn(value,key);
const fields=new Set(['positive','negative','seed','output','image']);

function check(workflow) {
    if(!plain(workflow)||!plain(workflow.graph)||!Object.keys(workflow.graph).length)throw Error('请先导入完整的 ComfyUI 工作流。');
    for(const node of Object.values(workflow.graph))if(!plain(node)||typeof node.class_type!=='string'||!plain(node.inputs))throw Error('工作流节点数据不完整，不能生成映射建议。');
}
function stable(value) {
    if(Array.isArray(value))return '['+value.map(stable).join(',')+']';
    if(plain(value))return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+stable(value[key])).join(',')+'}';
    return JSON.stringify(value);
}
function sourceSignature(workflow) {
    return stable({graph:workflow.graph,positive:workflow.positive,negative:workflow.negative,seed:workflow.seed,output:workflow.output});
}
function bindCandidate(entry,kind,selected,graph) {
    let reason='当前工作流中的现有字段，请核对后选择。',score=0.4;
    if(entry.id===selected){reason='沿用当前已经选择的映射。';score=0.9;}
    if(kind==='output'&&/^(?:SaveImage|PreviewImage)$/.test(graph[entry.id]?.class_type)){reason='已知的图片输出节点。';score=0.8;}
    if(entry.id==='markers'){reason='工作流已明确写有对应占位符。';score=0.95;}
    return {...entry,kind,reason,score};
}

/** Suggests existing fields only. Optional AI hints may rank candidates but cannot
 * add a node, field or link. No network, setting writes or task submission. */
export function suggestComfyMappings(workflow,{suggestions=[]}={}) {
    check(workflow);
    const choices=comfyWorkflowChoices(workflow);
    const candidates={
        positive:choices.positive.map(row=>bindCandidate(row,'positive',workflow.positive,workflow.graph)),
        negative:choices.negative.map(row=>bindCandidate(row,'negative',workflow.negative,workflow.graph)),
        seed:choices.seeds.map(row=>bindCandidate(row,'seed',workflow.seed,workflow.graph)),
        output:choices.outputs.map(row=>bindCandidate(row,'output',workflow.output,workflow.graph)),
        image:Object.entries(workflow.graph).flatMap(([node,entry])=>entry.class_type==='LoadImage'&&typeof entry.inputs.image==='string'?
            [{kind:'image',id:JSON.stringify([node,'image']),node,key:'image',label:'#'+node+' · '+String(entry._meta?.title||entry.class_type).slice(0,80)+' · image',value:entry.inputs.image,reason:'已有的 LoadImage 图片文件输入。',score:0.8}]:[])
    };
    const ignored=[];
    for(const suggestion of Array.isArray(suggestions)?suggestions:[]) {
        if(!plain(suggestion)||!fields.has(suggestion.kind)||typeof suggestion.id!=='string') {ignored.push('建议的类型或字段无效，已忽略。');continue;}
        const candidate=candidates[suggestion.kind].find(row=>row.id===suggestion.id);
        if(!candidate){ignored.push('建议指向不存在或不能安全修改的字段，已忽略。');continue;}
        candidate.suggested=true;
        candidate.suggestionReason=typeof suggestion.reason==='string'?suggestion.reason.slice(0,300):'辅助建议，仍需本人核对。';
    }
    for(const rows of Object.values(candidates))rows.sort((a,b)=>Number(!!b.suggested)-Number(!!a.suggested)||b.score-a.score);
    return {version:1,sourceSignature:sourceSignature(workflow),candidates,ignored,
        note:'这里只列出原工作流里的字段。核对并确认后才保存；不删节点，也不改节点连接。'};
}

/** Applies explicit bindings to the exact reviewed source. Image selection is a
 * binding for a later upload, not a claim that a local image was uploaded. */
export function confirmComfyMappings(workflow,proposal,selection,{confirmed=false}={}) {
    check(workflow);
    if(!confirmed)throw Error('请先核对并确认节点映射。');
    if(!plain(proposal)||proposal.version!==1||proposal.sourceSignature!==sourceSignature(workflow))throw Error('工作流已经改变，请重新查看映射建议。');
    if(!plain(selection))throw Error('请选择要使用的节点映射。');
    const current=suggestComfyMappings(workflow),next=structuredClone(workflow),applied={};
    for(const [kind,id]of Object.entries(selection)) {
        if(!fields.has(kind))throw Error('出现未知的映射用途。');
        if(typeof id!=='string')throw Error('映射字段须为当前列表中的选项。');
        if(!id&&kind!=='positive'){if(kind==='image')delete next.imageBinding;else next[kind]='';applied[kind]='';continue;}
        const candidate=current.candidates[kind].find(row=>row.id===id);
        if(!candidate)throw Error('所选映射不在当前工作流的可用字段中。');
        if(kind==='image')next.imageBinding={node:candidate.node,key:candidate.key};
        else next[kind]=id;
        applied[kind]=id;
    }
    validateComfyWorkflow(next);
    next.mappingReview={version:1,confirmed:true,applied};
    return next;
}

/** Binds a filename returned by ComfyUI upload; unrelated nodes remain intact. */
export function applyComfyImageBinding(workflow,uploadedFilename) {
    check(workflow);
    if(typeof uploadedFilename!=='string'||!uploadedFilename.trim()||uploadedFilename.length>1000||/[\u0000-\u001f]/.test(uploadedFilename))throw Error('请先上传参考图，并使用服务器返回的图片文件名。');
    const binding=workflow.imageBinding;
    if(!plain(binding)||!own(workflow.graph,binding.node)||binding.key!=='image'||workflow.graph[binding.node].class_type!=='LoadImage'||typeof workflow.graph[binding.node].inputs.image!=='string')throw Error('请先确认接收参考图的 LoadImage 节点。');
    const next=structuredClone(workflow);
    next.graph[binding.node].inputs.image=uploadedFilename;
    return next;
}
