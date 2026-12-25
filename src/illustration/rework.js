import {inpaintSupport} from '../inpaint.js';
import {requestPromptFields,applyReviewedPrompts} from '../prompt-review.js';
import {subjects} from './art-inspection.js';

export function boxFor(region,w,h,padding=10){
    if(!Array.isArray(region)||region.length!==4||!region.every(n=>Number.isInteger(n)&&n>=0&&n<=1000)||
       region[0]>=region[2]||region[1]>=region[3])throw Error('区域无效，请重新检查本图。');
    if(!Number.isInteger(padding)||padding<0||padding>40)throw Error('选区扩边超出范围。');
    const d=Math.round(Math.min(w,h)*padding/1000);
    return [Math.max(0,Math.floor(region[0]*w/1000)-d),Math.max(0,Math.floor(region[1]*h/1000)-d),
        Math.min(w,Math.ceil(region[2]*w/1000)+d),Math.min(h,Math.ceil(region[3]*h/1000)+d)];
}

// Exact union. Two hands on opposite sides must not select the whole torso between them.
export function unionArea(boxes){
    const xs=[...new Set(boxes.flatMap(([x,,end])=>[x,end]))].sort((a,b)=>a-b);
    let total=0;
    for(let i=1;i<xs.length;i++){
        const x=xs[i-1];
        let last=0;
        for(const [,top,,bottom] of boxes.filter(b=>b[0]<=x&&b[2]>x).sort((a,b)=>a[1]-b[1])){
            total+=Math.max(0,bottom-Math.max(last,top))*(xs[i]-x);
            last=Math.max(last,bottom);
        }
    }
    return total;
}

export function planRepair(config,issues,width,height,padding=10,forceFull=false){
    if(!issues?.length||issues.length>20)throw Error('请先选择要返工的问题。');
    if(![width,height].every(n=>Number.isSafeInteger(n)&&n>0))throw Error('原图尺寸异常。');
    const support=inpaintSupport(config);
    const boxes=issues.filter(i=>i.region).map(i=>boxFor(i.region,width,height,padding));
    const coverage=unionArea(boxes)/(width*height);
    let reason='';
    if(issues.some(i=>i.origin==='prompt'))reason='提示词本身存在偏差，请在发送前修正冲突字段';
    else if(!support.supported)reason='当前模型没有接入遮罩编辑';
    else if(issues.some(i=>i.category==='framing'))reason='人数、机位或构图需要整体调整';
    else if(boxes.length!==issues.length)reason='部分问题缺少定位坐标';
    else if(Math.min(width,height)<64||Math.max(width,height)>4096||width*height>4194304||
        support.protocol==='nai'&&(width%64||height%64||Math.max(width,height)>2048||width*height>3145728))
        reason='原图尺寸超过这条编辑线路的范围';
    else if(coverage>0.35)reason='选区合计超过画面的 35%';
    else if(forceFull)reason='已选择整图返工';
    const targets=[...new Set(issues.map(i=>i.category))];
    const todo=[...new Set(issues.map(i=>{
        const fix=i.suggestion.trim();
        if(!fix||issues.length===1||!i.region)return fix;
        const [l,t,r,b]=i.region,x=(l+r)/2,y=(t+b)/2;
        const area=(y<350?'upper ':y>650?'lower ':'')+(x<350?'left':x>650?'right':'center');
        return area+' of image: '+fix;
    }))].join('\n');
    return {mode:reason?'full':'local',reason,boxes,coverage,targets,todo};
}

// Reuse only the final, confirmed fields. Do not concatenate negatives, replace a
// character caption, mutate a workflow graph, or silently drop a reference slot.
export function applyFullRepair(request,row,config,style,instruction){
    const fields=requestPromptFields(request);
    const receipt=row.promptReview;
    if(!receipt?.fields||!Object.keys(receipt.fields).length)throw Error('旧图没有最终发送记录，请先在原图中核对提示词后重画。');
    const values={...receipt.fields};
    if(fields.length!==Object.keys(values).length||fields.some(f=>!Object.hasOwn(values,f.key)||typeof values[f.key]!=='string'))
        throw Error('原图提示词栏和当前线路不一致，已停止返工。');
    const targets=fields.filter(f=>request.comfy?f.required:f.key==='positive'||f.key==='text:0');
    if(!targets.length)throw Error('当前线路缺少可编辑的正向栏。');
    if(typeof instruction!=='string'||!instruction.trim()||instruction.length>1200)throw Error('请用 1～1200 字填写返工要求。');
    const tags=config.imageProtocol==='nai'||(request.comfy&&config.comfyPromptMode==='tags');
    const fix=instruction.trim();
    for(const {key} of targets){
        values[key]+=tags?', '+fix.replace(/\s*\n+\s*/g,', '):
            '\nPriority fix: '+fix;
    }
    applyReviewedPrompts(request,values,config,style,receipt);
    return request;
}
export function guardReferences(row,request){
    const a=row.referenceUsage??{},b=request.referenceUsage??{};
    if((a.characters??row.identityImages?.length??0)!==(b.characters??0)||!!a.style!==!!b.style||
        (a.method&&b.method&&a.method!==b.method))throw Error('本张的参考图数量或发送方式已变更，未提交返工。');
}

export function repairReceipt(id,from,plan,report,recheck){
    return {id,from,mode:plan.mode,targets:plan.targets,before:[...new Set(report.issues.map(i=>i.category))],
        recheck,checkedAt:report.date,...(plan.mode==='local'?{coverage:plan.coverage}:{})};
}
const name=k=>subjects[k]||'其他';
export function compareReport(receipt,report){
    const results={matched:[],remaining:[],unknown:[],extra:[]};
    const now=new Set(report.issues.map(i=>i.category));
    for(const id of receipt.targets){
        const status=report.checks.find(c=>c.category===id)?.status;
        if(now.has(id)||status==='issue')results.remaining.push(name(id));
        else if(status==='match'&&!report.limited&&['approved','sent'].includes(report.basis))results.matched.push(name(id));
        else results.unknown.push(name(id));
    }
    for(const id of now)if(!receipt.before.includes(id))results.extra.push(name(id));
    const mismatched=report.alignment?.some(s=>s.status==='issue');
    if(mismatched)results.remaining.push('原文、档案或提示词对照');
    if(results.extra.length)return '新版另有偏差，建议保留原图并对照 · '+results.extra.join('、')+
        (results.remaining.length?'　仍有问题 · '+results.remaining.join('、'):'')+
        (results.unknown.length?'　仍需核对 · '+results.unknown.join('、'):'');
    return [['本次相符',results.matched],['仍有问题',results.remaining],['仍需核对',results.unknown],['本次另报',results.extra]]
        .filter(([,v])=>v.length).map(([label,v])=>label+' · '+v.join('、')).join('　');
}

// A single user-initiated run has one submission. Never feed a new report back
// into generation. A saved image remains accessible if its visual check fails.
export async function runRepair({signal,valid,prepare,submit,process,save,recheck,progress}){
    const guard=()=>{signal.throwIfAborted();if(!valid())throw Error('原图、报告或连接已变化，返工已停止。');};
    guard();progress('正在准备返工要求');
    const pending=await prepare(guard);
    guard();progress('等待 1 张返工图');
    const response=await submit(pending);
    guard();progress('正在核对返回的图片');
    const image=await process(response);
    guard();progress('另存新版本');
    const row=await save(image,pending);
    if(!recheck||signal.aborted||!valid())return {row};
    try{
        progress('新版已保存，正在复查');
        return {row,report:await recheck(row)};
    }catch(error){return {row,warning:'新版已保存。复查未完成。'+(signal.aborted?'已停止等待。':error.message)};}
}
