import {suggestComfyMappings,confirmComfyMappings} from './comfy-mapping.js';

const KINDS=['positive','negative','seed','output','image'];
const BINDINGS=['positive','negative','seed','output','imageBinding','mappingReview'];
const own=(value,key)=>Object.hasOwn(value??{},key);
const record=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const safeName=(value,label,max=160)=>{if(typeof value!=='string'||!value||value.length>max||/[\u0000-\u001f]/.test(value))throw Error(label+'格式不正确；未发送工作流。');return value;};
const stable=value=>Array.isArray(value)?'['+value.map(stable).join(',')+']':record(value)?'{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+stable(value[key])).join(',')+'}':JSON.stringify(value);
const sourceKey=workflow=>stable({graph:workflow.graph,...Object.fromEntries(BINDINGS.filter(key=>key!=='mappingReview'&&own(workflow,key)).map(key=>[key,workflow[key]]))});
const receipts=new WeakMap();
function schemaType(spec){const first=Array.isArray(spec)?spec[0]:undefined;if(Array.isArray(first))return 'ENUM';return typeof first==='string'&&first.length<=100&&!/[\u0000-\u001f]/.test(first)?first:'UNKNOWN';}
function actualType(info,key){for(const group of ['required','optional','hidden'])if(own(info?.input?.[group],key))return schemaType(info.input[group][key]);return 'UNKNOWN';}
function literalType(value){if(Array.isArray(value))return 'ARRAY';if(value===null)return 'NULL';if(typeof value==='string')return 'STRING';if(typeof value==='boolean')return 'BOOLEAN';if(typeof value==='number')return Number.isInteger(value)?'INT':'FLOAT';return 'OBJECT';}
function targetOf(candidate){if(candidate.id==='markers')return {marker:true};if(candidate.node&&candidate.key)return {node:candidate.node,key:candidate.key};try{const value=JSON.parse(candidate.id);if(Array.isArray(value))return {node:value[0],...(value[1]?{key:value[1]}:{group:true})};}catch{}return {node:candidate.id};}

/** The public input is structural. Complete source signatures stay local. */
export function prepareComfyMappingAssistant(workflow,objectInfo={}){
    const proposal=suggestComfyMappings(workflow),entries=Object.entries(workflow.graph);if(entries.length>2000)throw Error('工作流超过2000个节点，请先选用较小的工作流检查绑定。');
    const nodes=entries.map(([id,node])=>{
        safeName(id,'节点编号',200);safeName(node.class_type,'节点类型');const info=objectInfo?.[node.class_type],inputs=Object.entries(node.inputs);if(inputs.length>200)throw Error('单节点输入超过200个，未发送工作流。');
        return {id,classType:node.class_type,inputs:inputs.map(([key,value])=>{safeName(key,'输入名称',200);
            const link=Array.isArray(value)&&value.length===2&&typeof value[0]==='string'&&own(workflow.graph,value[0])&&Number.isSafeInteger(value[1])&&value[1]>=0;
            return {name:key,declaredType:actualType(info,key),valueType:literalType(value),...(link?{link:{node:value[0],port:value[1]}}:{}),
                ...(typeof value==='string'?{markers:['{{positive}}','%prompt%','{{negative}}','%negative_prompt%','{{seed}}','%seed%'].filter(marker=>value.includes(marker))}:{})};}),
            ...(record(info)?{objectInfo:{outputTypes:Array.isArray(info.output)?info.output.map(value=>typeof value==='string'&&value.length<100&&!/[\u0000-\u001f]/.test(value)?value:'UNKNOWN').slice(0,40):[],outputNode:info.output_node===true}}:{objectInfo:null})};
    });
    const candidates=Object.fromEntries(KINDS.map(kind=>[kind,proposal.candidates[kind].map(candidate=>({id:candidate.id,...targetOf(candidate),current:kind==='image'?workflow.imageBinding?.node===candidate.node&&workflow.imageBinding?.key===candidate.key:workflow[kind]===candidate.id}))]));
    const input={task:'identify-existing-comfy-bindings',version:1,nodes,candidates,
        currentBindings:Object.fromEntries(KINDS.map(kind=>{const id=kind==='image'?(workflow.imageBinding?JSON.stringify([workflow.imageBinding.node,workflow.imageBinding.key]):''):workflow[kind]??'';return [kind,candidates[kind].some(row=>row.id===id)?id:''];})),
        maskedValues:true};
    if(JSON.stringify(input).length>256000)throw Error('用于检查绑定的节点结构超过256000字符，请缩小工作流；原图和节点原文没有发送。');
    return {version:1,sourceKey:sourceKey(workflow),proposal,input};
}

/** Invalid IDs are reported, never created or silently mapped elsewhere. */
export function normalizeComfyMappingSuggestions(raw,workflow,context){
    if(context?.version!==1||context.sourceKey!==sourceKey(workflow))throw Error('工作流或图片绑定已变化，请重新请求建议。');
    if(!record(raw)||!Array.isArray(raw.suggestions)||raw.suggestions.length>50||raw.uncertain!==undefined&&!Array.isArray(raw.uncertain))throw Error('AI没有返回有效的绑定建议列表。原映射保持不变。');
    const accepted=[],ignored=[],seen=new Set(),nodeInfo=new Map(context.input.nodes.map(row=>[row.id,row]));
    for(const row of raw.suggestions){
        if(!record(row)||!KINDS.includes(row.kind)||typeof row.id!=='string'){ignored.push('一条建议的用途或编号无效，已忽略。');continue;}
        const candidate=context.proposal.candidates[row.kind].find(value=>value.id===row.id);if(!candidate){ignored.push('一条建议没有对应可用字段，已忽略。');continue;}
        if(typeof row.reason!=='string'||!row.reason.trim()||row.reason.length>600){ignored.push('一条建议没有简短可核对的依据，已忽略。');continue;}
        if(row.kind==='output'){
            const node=nodeInfo.get(row.id),known=/^(?:SaveImage|PreviewImage)$/.test(node?.classType??'');
            if(!known&&!node?.objectInfo?.outputNode&&!node?.objectInfo?.outputTypes?.includes('IMAGE')){ignored.push('输出建议缺少图片输出类型依据，已忽略。');continue;}
        }
        const key=row.kind+'\n'+row.id;if(seen.has(key))continue;seen.add(key);accepted.push({kind:row.kind,id:row.id,reason:row.reason.trim()});
    }
    const uncertain=[];for(const row of raw.uncertain??[]){if(uncertain.length>=20)throw Error('AI返回的待核对项目过多，原映射未改。');if(record(row)&&KINDS.includes(row.kind)&&typeof row.reason==='string'&&row.reason.trim()&&row.reason.length<=600)uncertain.push({kind:row.kind,reason:row.reason.trim()});}
    const proposal=suggestComfyMappings(workflow,{suggestions:accepted});proposal.ignored.push(...ignored);proposal.assistantSourceKey=context.sourceKey;
    proposal.assistant={version:1,maskedValues:true,nodeCount:context.input.nodes.length,accepted:accepted.length,uncertain,ignored};
    return {proposal,uncertain,receipt:{kind:'comfy-mapping-assistant',version:1,maskedValues:true,nodeCount:context.input.nodes.length,candidateCounts:Object.fromEntries(KINDS.map(kind=>[kind,context.input.candidates[kind].length])),accepted:accepted.length,ignored:ignored.length}};
}

export function previewComfyMappingSelection(workflow,proposal,selection){
    if(proposal?.assistantSourceKey&&proposal.assistantSourceKey!==sourceKey(workflow))throw Error('工作流或图片绑定已变化，请重新检查建议。');
    const next=confirmComfyMappings(workflow,proposal,selection,{confirmed:true});
    if(stable(next.graph)!==stable(workflow.graph))throw Error('绑定建议试图改动节点内容，已停止。');
    const changes=KINDS.map(kind=>{const key=kind==='image'?'imageBinding':kind;return {kind,before:own(workflow,key)?structuredClone(workflow[key]):null,after:own(next,key)?structuredClone(next[key]):null};}).filter(row=>stable(row.before)!==stable(row.after));
    return {workflow:next,changes,note:'只保存绑定位置；没有上传图片，也没有提交生图。'};
}

export function applyComfyMappingSelection(workflow,proposal,selection,{confirmed=false}={}){
    if(!confirmed)throw Error('请先查看差异，再确认采用绑定。');const preview=previewComfyMappingSelection(workflow,proposal,selection),receipt=Object.freeze({kind:'comfy-mapping-undo',version:1,changes:preview.changes});
    receipts.set(receipt,{before:Object.fromEntries(BINDINGS.map(key=>[key,{present:own(workflow,key),value:own(workflow,key)?structuredClone(workflow[key]):undefined}])),after:sourceKey(preview.workflow)});
    return {...preview,receipt};
}

export function undoComfyMappingSelection(current,receipt){
    const saved=receipts.get(receipt);if(!saved)throw Error('没有这次绑定修改的撤销记录。');if(saved.after!==sourceKey(current))throw Error('工作流或绑定随后又有修改，已停止撤销以保留新内容。');
    const next=structuredClone(current);for(const [key,row]of Object.entries(saved.before)){if(row.present)next[key]=structuredClone(row.value);else delete next[key];}receipts.delete(receipt);return next;
}
