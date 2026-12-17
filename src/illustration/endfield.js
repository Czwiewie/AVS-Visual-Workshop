import {trialConnection,trialEntry,trialGeometry,trialStamp,trialTransport} from './endfield-routes.js';
import {packTrialFiles} from './nai-trial-save.js';
import {endfieldCases,rubric} from './endfield-cases.js';


const fileExt={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/avif':'avif','image/gif':'gif'};
const entryById=id=>endfieldCases.find(r=>r.file===id);
export const labels={queued:'未提交',received:'已返回',sending:'提交中',unknown:'等待中断，提交状态待核实',failed:'请求失败',invalid:'返回内容不可读'};
export function markTotal(scores){
    if(!Array.isArray(scores)||scores.length!==20||!Array.from(scores).every(x=>rubric.levels.includes(x)))return null;
    return scores.reduce((a,v)=>a+v,0);
}
export function assessment(rows){
    const scores=rows.map(r=>r.status==='received'?markTotal(r.marks):null);
    if(!rows.length||scores.includes(null))return {scores,mean:null,passed:null};
    return {scores,mean:Number((scores.reduce((a,b)=>a+b,0)/scores.length).toFixed(2)),passed:scores.every(s=>s>=rubric.pass)};
}
export function prepareEndfield(source,selection,version,id,date=Date.now()){
    const connection=trialConnection(source);
    const {imageProtocol:p,imageModel:m}=connection;
    if(!m?.trim()||m.length>180||/[\r\n@?&#]|https?:|(?:^|\s)(?:sk-|bearer )/i.test(m)||
        Object.entries(source).some(([k,v])=>/Key$/.test(k)&&typeof v==='string'&&v&&(v===m||(v.length>=8&&m.includes(v)))))throw Error('请核对生图型号，型号栏只填模型名。');
    const selected=endfieldCases.filter(c=>selection==='all'||selection===c.file||Array.isArray(selection)&&selection.includes(c.file));
    if(!selected.length)throw Error('请选择测试角色。');
    const geometry=trialGeometry(connection);
    const entries=selected.map(c=>trialEntry(connection,c,geometry));
    // This object, and only this object, is sent to the dedicated result store.
    const rows=selected.map((c,i)=>({id:c.file,status:'queued',prompt:entries[i].prompt,marks:Array(20).fill(null)}));
    const report={id,date,version,method:'endfield',model:m,protocol:p,geometry,transport:trialTransport(connection),
        sources:selected.map(c=>({id:c.file,label:c.name})),rows};
    const stamps=entries.map(trialStamp);
    return {entries,report,stamps};
}
export async function sendEndfield({batch,signal,valid,generate,save,inspect,stage}){
    const {entries,stamps,report}=batch;
    const guard=()=>{signal.throwIfAborted();if(!valid())throw Error('窗口、聊天或当前线路已改变。已停止后续请求。');};
    const same=(i,e)=>stamps[i]===trialStamp(e);
    guard();
    if(entries.length!==report.rows.length||report.rows.some(r=>r.status!=='queued')||entries.some((e,i)=>!same(i,e)))throw Error('测试已提交或输入发生变化，请重新审阅。');
    for(const [i,e] of entries.entries()){
        guard();
        if(!same(i,e))throw Error('请求与审阅时不一致，已停止。');
        const row=report.rows[i];
        stage('终末地 '+(i+1)+'/'+entries.length+' · '+entryById(row.id).name,i,entries.length);
        row.status='sending';
        if(await save(report)===false&&report.round){
            row.status='queued';
            await save(report);
            throw Error('本机无法保存提交记录，已暂停补测。请先导出已收到的图片。');
        }
        let submitted=false;
        try {
            guard();
            const connection={...e.connection,onRequest(kind,path,body){
                guard();
                if(submitted||kind!=='image'||JSON.stringify([path,e.request.model,body])!==stamps[i])throw Error('实测参数已改变或重复提交。');
                submitted=true;
            }};
            e.request.reviewValid=valid;
            const blob=await generate(connection,connection.imageKey,e.request,signal,()=>stage('接收 '+entryById(row.id).name,i,entries.length));
            if(!submitted)throw Error('没有对应提交记录。');
            row.status='invalid';
            if(!blob?.size||!Object.hasOwn(fileExt,blob.type))throw Error('未识别的图片格式。');
            const {width,height,sha256}=await inspect(blob);
            if(!width||!height)throw Error('图片无法解码。');
            Object.assign(row,{blob,width,height,sha256,status:'received'});
        }catch(error){
            if(row.status==='sending')row.status=!submitted?'queued':
                (Number.isInteger(error?.status)&&!error?.comfySubmissionUnknown&&!signal.aborted?'failed':'unknown');
            row.http=Number.isInteger(error?.status)?error.status:undefined;
            await save(report);
            if(signal.aborted)signal.throwIfAborted();
            throw Error(entryById(row.id).name+' · '+labels[row.status]+(row.http?' HTTP '+row.http:'')+'。已停止后续请求。请先核对服务商任务记录。');
        }
        if(await save(report)===false&&i+1<entries.length)throw Error('本机无法保存，请先导出已返回的图片。后续请求已停止。');
    }
}
export async function exportEndfield(report){
    const {version,model,date,protocol,geometry,rows}=report;
    const results=assessment(rows),files=[];
    const payload={schema:'avs.endfield.1',version,model,protocol,geometry,date:new Date(date).toISOString(),
        mode:protocol==='comfy'?'workflow':protocol==='nai'?'artist':'text-only',transport:report.transport,seedLocked:protocol==='nai'?true:protocol==='comfy'?null:false,scoring:'manual',rubric,results,rows:[]};
    const text=['AVS · 明日方舟：终末地　立绘验证',model+' · '+protocol+' · '+geometry,
        '客户端选择的型号，按本组固定场景提交。未上传对照原画。评分由用户逐项选择，未填写的项目不计为零。',rubric.rule];
    for(const row of rows){
        const c=entryById(row.id);
        const data={name:c.name,id:c.file,reference:c.reference,refSHA256:c.refSHA256,checks:c.checks,status:row.status,http:row.http,
            width:row.width,height:row.height,marks:row.marks,score:row.status==='received'?markTotal(row.marks):null,prompt:row.prompt};
        if(row.blob&&row.status==='received'){
            data.image=c.file+'.'+fileExt[row.blob.type];files.push([data.image,row.blob]);
        }
        payload.rows.push(data);
        text.push('',c.name+'　'+labels[row.status]+'　'+(data.score===null?'未完成评分':data.score+' / 100')+'　'+(data.image||''),c.reference,
            ...c.checks.map((s,i)=>(i+1)+'. '+s+'　'+(row.marks[i]??'待评')));
    }
    const detail=scoreBreakdown(rows);
    if(detail.count)text.push('',scoreNote(rows),...detail.groups.map(g=>g.group+'　'+g.points+'/'+g.possible));
    files.unshift(['report.json',new Blob([JSON.stringify(payload,null,2)],{type:'application/json'})],
        ['checklist.txt',new Blob(['\ufeff'+text.join('\r\n')],{type:'text/plain'})]);
    return packTrialFiles(files);
}

// Only a completed set of human scores can contribute to the breakdown.
// Normalize unequal group sizes so a four-check group isn't penalized.
export function scoreBreakdown(rows){
    const finished=rows.filter(r=>r.status==='received'&&markTotal(r.marks)!==null);
    const low=finished.filter(r=>markTotal(r.marks)<rubric.pass).map(r=>entryById(r.id)?.name).filter(Boolean);
    const pending=rows.length-finished.length;
    let start=0;
    const groups=finished.length?rubric.counts.map((width,i)=>{
        const end=start+width;
        const points=finished.reduce((sum,r)=>sum+r.marks.slice(start,end).reduce((a,b)=>a+b,0),0);
        const possible=finished.length*width*5;
        start=end;
        return {group:rubric.groups[i],points,possible,ratio:points/possible};
    }):[];
    const weakest=groups.filter(r=>r.ratio<1).sort((a,b)=>a.ratio-b.ratio)[0];
    return {count:finished.length,pending,low,groups,weakest};
}
export function scoreNote(rows){
    const {count,pending,low,weakest}=scoreBreakdown(rows);
    if(!count)return '';
    const notes=['人工评分已完成 '+count+'/'+rows.length];
    if(pending)notes.push('其余样本待返回或评完');
    if(low.length)notes.push('低于 '+rubric.pass+' 分的角色有'+low.join('、'));
    if(weakest)notes.push('优先复核'+weakest.group+'（'+weakest.points+'/'+weakest.possible+' 分）');
    return notes.join('，')+'。';
}
