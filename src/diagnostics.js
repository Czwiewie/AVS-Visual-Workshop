import {classifyTaskError} from './task-errors.js';
import {readWorkFailure,workFailureText} from './work-failure.js';
const OMIT='[已省略]';
const sensitive=/(?:key|token|secret|password|authorization|cookie|credential|bearer|signature|session)/i;
const privateContent=/^(?:body|requestBody|responseBody|payload|messages?|prompt|prompts|positive|negative|content|text|source|sourceText|selectedText|selectedReply|narrative|chat|chatName|character|characters|archive|archives|visual59|facts|literature|prose|image|images|original|mask|data|base64|blob|snapshot|checkpointData|requestPlan|resultPlan|label|title|notes|description|stack|cause)$/i;
const allowedStates=new Set(['idle','queued','held','running','saving','completed','failed','cancelled','preparing','submitting','accepted','received','rejected','unknown']);
export const DIAGNOSTIC_PHASES={idle:'空闲',configuration:'连接与参数',compile:'编写提示词',submit:'提交生图',retrieve:'取回结果',save:'保存作品',cancelled:'已取消',unknown:'阶段未记录'};
function token(value,max=180){return typeof value==='string'&&value.length<=max&&/^[a-z0-9_.:~+()/@ -]+$/i.test(value)?value:'';}
function collectSecrets(value,out=new Set(),seen=new Set(),depth=0,budget={nodes:0}){if(++budget.nodes>8000||depth>14||!value||typeof value!=='object'||seen.has(value)||value instanceof Blob)return out;seen.add(value);for(const [key,item]of Object.entries(value)){if(sensitive.test(key)&&typeof item==='string'&&item.length>2)out.add(item);else if(key==='snapshot'&&item?.connection)collectSecrets(item.connection,out,seen,depth+1,budget);else if(!privateContent.test(key)&&item&&typeof item==='object')collectSecrets(item,out,seen,depth+1,budget);}return out;}
export function redactDiagnosticText(value,{knownSecrets=[],maxLength=1600}={}){
    let result=String(value??'');if(result.length<16000&&/^\s*[\[{]/.test(result))try{const parsed=JSON.parse(result);if(parsed&&typeof parsed==='object')return JSON.stringify(redactDiagnosticValue(parsed,{knownSecrets}));}catch{}for(const secret of [...knownSecrets].filter(v=>typeof v==='string'&&v.length>2).sort((a,b)=>b.length-a.length))result=result.split(secret).join(OMIT);
    if(/^\s*(?:data:|blob:)/i.test(result))return '[图片或内嵌数据已省略]';
    result=result.replace(/https?:\/\/[^\s<>"'\\]+/gi,url=>{try{const u=new URL(url);u.username='';u.password='';u.hash='';for(const key of [...u.searchParams.keys()])u.searchParams.set(key,OMIT);return u.href;}catch{return '[地址已省略]';}});
    result=result.replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi,OMIT)
        .replace(/\b(?:sk-[A-Za-z0-9_-]{4,}|AIza[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9]{8,}|github_pat_[A-Za-z0-9_]{8,}|hf_[A-Za-z0-9]{8,})\b/g,OMIT)
        .replace(/((?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password|authorization|cookie|credential|signature)\s*["']?\s*[:=]\s*)(?:"[^"\n]*"|'[^'\n]*'|[^\s,;}&\]]+)/gi,'$1'+OMIT);
    return result.length>maxLength?result.slice(0,maxLength)+' [过长内容已省略]':result;
}
export function redactDiagnosticValue(value,{knownSecrets=[]}={},seen=new Set(),depth=0){
    if(depth>16)return '[层级过深已省略]';if(value===null||typeof value==='boolean')return value;if(typeof value==='number')return Number.isFinite(value)?value:OMIT;if(typeof value==='string')return redactDiagnosticText(value,{knownSecrets});if(value instanceof Blob)return {omitted:'binary',bytes:value.size,mime:token(value.type)};
    if(!value||typeof value!=='object')return undefined;if(seen.has(value))return '[循环引用已省略]';seen.add(value);
    if(Array.isArray(value)){const rows=value.slice(0,1000).map(v=>redactDiagnosticValue(v,{knownSecrets},seen,depth+1));seen.delete(value);return rows;}
    const out={};for(const [key,item]of Object.entries(value)){if(['__proto__','constructor','prototype'].includes(key))continue;if(sensitive.test(key)||privateContent.test(key)||/^(?:error|lastError|response|request)$/i.test(key)){out[key]=OMIT;continue;}const next=redactDiagnosticValue(item,{knownSecrets},seen,depth+1);if(next!==undefined)out[key]=next;}seen.delete(value);return out;
}
export function diagnosticPhase(value,{state,saveFailed=false}={}){
    if(saveFailed||state==='saving'||/保存|save|persist/i.test(String(value)))return 'save';
    if(/取消|cancel/i.test(String(value))||state==='cancelled')return 'cancelled';
    if(/取回|取图|回图|返回|retrieve|received|accepted|download|history/i.test(String(value)))return 'retrieve';
    if(/编译|编写|提炼|分析|提示词|分镜|compile|planning|vision/i.test(String(value)))return 'compile';
    if(/提交|生图|生成|submit|generate/i.test(String(value)))return 'submit';
    if(/连接|配置|configuration|connection/i.test(String(value)))return 'configuration';
    if(value==='idle'||value==='空闲')return 'idle';return 'unknown';
}
function endpoint(value){
    const known=['/chat/completions','/responses','/images/generations','/images/edits','/prompt','/history','/view'];
    return typeof value==='string'?known.find(path=>value===path)??'':'';
}
function errorData(value,context={}){
    const failure=readWorkFailure(value);
    if(failure)return {...failure,code:failure.reason.toUpperCase(),hint:workFailureText(failure),rawMessageOmitted:true};
    if(!value)return undefined;const raw=typeof value==='string'?{message:value}:{...value};if(context.saveFailed)raw.code='AVS_RESULT_SAVE_FAILED';const status=Number(raw.status)||Number(String(raw.message??'').match(/(?:HTTP|status)\s*[:=]?\s*(\d{3})/i)?.[1])||0;
    const code=typeof raw.code==='string'&&/^[A-Z][A-Z0-9_.:-]{0,119}$/.test(raw.code)?raw.code:(status?'HTTP_'+status:'UNRECORDED_ERROR'),classified=classifyTaskError(raw,context);
    return {code,status:status>=100&&status<=599?status:0,kind:classified.kind,action:classified.action,automatic:!!classified.automatic,submissionUnknown:!!classified.submissionUnknown,hint:classified.message,rawMessageOmitted:true};
}
function connectionData(value={}){return {protocol:token(value.imageProtocol??value.protocol??''),model:token(value.imageModel??value.model??value.visionModel??'')};}
function resultData(value){if(!value||typeof value!=='object')return undefined;return {id:token(value.id),bytes:Number.isSafeInteger(value.bytes)&&value.bytes>=0?value.bytes:undefined,mime:token(value.type??value.mime??''),receivedAt:Number.isFinite(value.receivedAt)?value.receivedAt:undefined};}
function requestMetadata(requestLog){const records=[];for(const [stage,value]of Object.entries(requestLog??{}).slice(-30)){let path='',data={};if(typeof value==='string'){const at=value.indexOf('\n');path=value.slice(0,at<0?180:at);if(value.length<=2*1024*1024)try{data=JSON.parse(at<0?value:value.slice(at+1));}catch{}}else if(value&&typeof value==='object'){path=value.path??value.endpoint??'';data=value.body??value;}
        records.push({stage:diagnosticPhase(stage),channel:token(stage,60),path:endpoint(path),protocol:token(data.protocol??data.imageProtocol??''),model:token(data.model??''),bodyOmitted:true});}return records;}
/** Whitelisted technical metadata only. Raw payloads and service error echoes never enter the bundle. */
export function createDiagnosticsBundle(input={}, {now=()=>new Date().toISOString(),knownSecrets=[]}={}){
    const secrets=[...collectSecrets(input),...knownSecrets],runtime=input.runtime??{},phase=diagnosticPhase(runtime.phase??runtime.stage,{state:runtime.state,saveFailed:runtime.saveFailed});
    const tasks=(Array.isArray(input.tasks)?input.tasks:Array.isArray(input.workQueue?.rows)?input.workQueue.rows:[]).slice(-1000).map(row=>({id:token(row.id),state:allowedStates.has(row.state)?row.state:'unknown',phase:readWorkFailure(row.failure)?.stage??diagnosticPhase(row.phase,{state:row.state,saveFailed:row.saveFailed}),...connectionData(row.connection??row.snapshot?.connection),createdAt:Number.isFinite(row.createdAt)?row.createdAt:undefined,startedAt:Number.isFinite(row.startedAt)?row.startedAt:undefined,finishedAt:Number.isFinite(row.finishedAt)?row.finishedAt:undefined,submissionUnknown:!!row.submissionUnknown,saveFailed:!!row.saveFailed,remoteTaskId:token(row.remoteTask??row.comfyTask??''),existingResult:resultData(row.resultMetadata),errorInfo:errorData(row.failure??row.error,{submitted:row.submissionUnknown,remoteId:row.remoteTask??row.comfyTask,saveFailed:row.saveFailed})}));
    const events=(Array.isArray(input.events)?input.events:[]).slice(-1000).map(row=>({at:typeof row.at==='string'&&!Number.isNaN(new Date(row.at).valueOf())?new Date(row.at).toISOString():Number.isFinite(row.at)?row.at:undefined,taskId:token(row.taskId),phase:diagnosticPhase(row.phase??row.stage,{state:row.state,saveFailed:row.saveFailed}),state:allowedStates.has(row.state)?row.state:undefined,...connectionData(row),errorInfo:errorData(row.error)}));
    const versions=Object.fromEntries(Object.entries(input.componentVersions??input.versions??{}).filter(([k])=>['workshop','archive','worldbook'].includes(k)).map(([k,v])=>[k,typeof v==='string'&&/^[RV]?\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(v)?v:'未记录']));
    const report={format:'avs-diagnostics',version:1,createdAt:now(),componentVersions:versions,runtime:{phase,phaseLabel:DIAGNOSTIC_PHASES[phase],state:allowedStates.has(runtime.state)?runtime.state:'unknown',...connectionData(input.connection??runtime.connection),errorInfo:errorData(runtime.error)},tasks,requests:requestMetadata(input.requestLog),events,scope:'本机运行的技术元数据。',exclusions:['正文和聊天名称','角色档案','完整提示词和请求/响应body','原图和遮罩','连接密钥、认证头、Cookie和私有请求地址','原始服务错误回显']};
    return redactDiagnosticValue(report,{knownSecrets:secrets});
}
export function diagnosticBlob(input,options){return new Blob([JSON.stringify(createDiagnosticsBundle(input,options),null,2)],{type:'application/json'});}
