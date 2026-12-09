import {comfyConnectionInfo} from './comfy-connection.js';

const TYPES=new Map([['image/png','png'],['image/jpeg','jpg'],['image/webp','webp']]),MAX=32*1024*1024,plans=new WeakMap();
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const fingerprint=value=>JSON.stringify(value);
const clone=value=>structuredClone(value);
export function comfyImageInputs(workflow){
    if(!plain(workflow?.graph))throw Error('请先导入ComfyUI API工作流。');
    return Object.entries(workflow.graph).filter(([,node])=>['LoadImage','LoadImageMask'].includes(node?.class_type)&&typeof node.inputs?.image==='string').map(([id,node])=>({id,node:id,key:'image',classType:node.class_type,label:'#'+id+' · '+(node._meta?.title||node.class_type)+' · image',value:node.inputs.image}));
}
function endpoint(base,path){const url=new URL(comfyConnectionInfo(base).base);if(/\/(?:upload\/(?:image|mask)|view|object_info|system_stats)\/?$/.test(url.pathname))throw Error('请填写ComfyUI服务基址，不要填写单项上传或查询端点。');url.pathname=url.pathname.replace(/\/+$/,'').replace(/\/prompt$/,'')+path;return url;}
function safePart(value,label,{folder=false}={}){if(typeof value!=='string'||value.length>1000||/[\u0000-\u001f\\\[\]]/.test(value)||!folder&&!value||value.startsWith('/')||value.endsWith('/')||value.split('/').some(part=>part==='.'||part==='..'||!part&&value)||!folder&&value.includes('/'))throw Error('服务器返回的'+label+'无效；未写入工作流。');return value;}
export function readComfyUploadReceipt(raw){
    if(!plain(raw)||raw.type!=='input')throw Error('上传回执不是ComfyUI input图片，不能用于当前读图节点。');
    const name=safePart(raw.name,'图片文件名'),subfolder=safePart(raw.subfolder??'','图片目录',{folder:true});
    return {name,subfolder,type:'input',filename:(subfolder?subfolder+'/':'')+name};
}
async function sha(blob,crypto=globalThis.crypto){if(!crypto?.subtle)throw Error('当前浏览器无法核对原图哈希，请使用HTTPS或本地酒馆页面。');return [...new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))].map(n=>n.toString(16).padStart(2,'0')).join('');}
async function fileInfo(file,crypto){
    if(!file||typeof file.arrayBuffer!=='function'||!TYPES.has(file.type)||file.size<=0||file.size>MAX)throw Error('请选择PNG、JPEG或WebP原图，每张不超过32MiB。');
    const data=new Uint8Array(await file.slice(0,32).arrayBuffer()),ascii=(at,count)=>String.fromCharCode(...data.subarray(at,at+count));
    const valid=file.type==='image/png'?data.length>=24&&[137,80,78,71,13,10,26,10].every((n,i)=>data[i]===n)&&ascii(12,4)==='IHDR':file.type==='image/jpeg'?data[0]===255&&data[1]===216&&data[2]===255:ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP';
    if(!valid)throw Error('图片格式声明与文件内容不一致，本次未上传。');return {sha256:await sha(file,crypto),bytes:file.size,extension:TYPES.get(file.type)};
}
function requestSignal(signal,timeout){const controller=new AbortController(),abort=()=>controller.abort(signal.reason);signal?.throwIfAborted();signal?.addEventListener('abort',abort,{once:true});const timer=setTimeout(()=>controller.abort('timeout'),timeout);return {signal:controller.signal,release(){clearTimeout(timer);signal?.removeEventListener('abort',abort);}};}

/** One explicit POST only; an uncertain reply retains a candidate for GET verification. */
export async function uploadComfyImage({base,key=''},file,{fetcher=globalThis.fetch,signal,crypto=globalThis.crypto,filename,subfolder='AVS',beforeSend=()=>{},timeout=30000}={}){
    const address=endpoint(base,'/upload/image'),info=await fileInfo(file,crypto);signal?.throwIfAborted();
    const name=filename??'AVS_'+(crypto.randomUUID?.()??Date.now()+'_'+Math.random().toString(36).slice(2))+'.'+info.extension;
    const candidate={...readComfyUploadReceipt({name,subfolder,type:'input'}),...info,verified:false};
    const form=new FormData();form.append('image',file,name);form.append('type','input');form.append('subfolder',subfolder);form.append('overwrite','false');
    await beforeSend(candidate);signal?.throwIfAborted();const timed=requestSignal(signal,timeout);let response;
    try{
        try{response=await fetcher(address.href,{method:'POST',body:form,headers:key?{Authorization:'Bearer '+key}:{},credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:timed.signal});}
        catch(cause){throw Object.assign(Error('上传回执未收到。原图与工作流已保留；先核对上次上传，不会自动重传。'),{cause,comfyUploadUncertain:true,uploadCandidate:candidate});}
        if(!response.ok)throw Object.assign(Error('ComfyUI图片上传失败：HTTP '+response.status+'。原图与工作流保持不变。'),{comfyUploadUncertain:response.status>=500,uploadCandidate:candidate});
        if(Number(response.headers?.get?.('content-length'))>65536)throw Error('上传回执过大，不能核对服务器文件名。');
        const text=await response.text();if(text.length>65536)throw Error('上传回执过大，不能核对服务器文件名。');
        let raw;try{raw=JSON.parse(text);}catch{throw Error('ComfyUI没有返回标准JSON上传回执。');}
        return {...readComfyUploadReceipt(raw),...info,verified:false};
    }catch(error){if(response?.ok&&!error.comfyUploadUncertain)throw Object.assign(Error(error.message+' 图片可能已在服务器保存，请先核对，不自动重传。'),{cause:error,comfyUploadUncertain:true,uploadCandidate:candidate});throw error;}
    finally{timed.release();}
}

/** Read back only the known candidate; never falls back to another POST. */
export async function verifyComfyImageUpload({base,key=''},file,candidate,{fetcher=globalThis.fetch,signal,crypto=globalThis.crypto,timeout=30000}={}){
    const receipt=readComfyUploadReceipt(candidate),info=await fileInfo(file,crypto),address=endpoint(base,'/view');signal?.throwIfAborted();
    if(candidate.sha256&&candidate.sha256!==info.sha256)throw Error('当前原图与上次上传不同，不能用它核对旧文件。');
    address.search=new URLSearchParams({filename:receipt.name,subfolder:receipt.subfolder,type:'input'});const timed=requestSignal(signal,timeout);
    try{const response=await fetcher(address.href,{method:'GET',headers:key?{Authorization:'Bearer '+key}:{},credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:timed.signal});if(!response.ok)throw Error('还没读到上次上传的原图：HTTP '+response.status+'。本次没有重传。');if(Number(response.headers?.get?.('content-length'))>MAX)throw Error('服务器原图超过32MiB，本次没有采用。');const blob=await response.blob();if(blob.size>MAX||blob.size!==file.size||await sha(blob,crypto)!==info.sha256)throw Error('服务器文件与当前原图像素字节不一致，本次未绑定。');return {...receipt,...info,verified:true};}finally{timed.release();}
}

export function prepareComfyImageReview(workflow,nodeId,receipt){
    const target=comfyImageInputs(workflow).find(item=>item.id===nodeId);if(!target)throw Error('请明确选择现有LoadImage或LoadImageMask的图片输入。');
    const clean=readComfyUploadReceipt(receipt),review=Object.freeze({nodeId:target.id,classType:target.classType,key:'image',before:target.value,after:clean.filename,receipt:Object.freeze({...clean,sha256:receipt.sha256,verified:receipt.verified===true})});
    plans.set(review,{signature:fingerprint(workflow),target:clone(target),receipt:clone(clean)});return review;
}
export function applyComfyImageReview(workflow,review,{confirmed=false}={}){
    if(!confirmed)throw Error('请先核对图片输入的修改并确认应用。');const plan=plans.get(review);if(!plan||plan.signature!==fingerprint(workflow))throw Error('工作流已改变，请重新查看图片输入差异；原图与上传回执仍保留。');
    const current=comfyImageInputs(workflow).find(item=>item.id===plan.target.id);if(!current||current.value!==plan.target.value||current.classType!==plan.target.classType)throw Error('图片节点已改变，请重新核对。');const next=clone(workflow);next.graph[plan.target.id].inputs.image=plan.receipt.filename;return next;
}
