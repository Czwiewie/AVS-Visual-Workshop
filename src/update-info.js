import {redactDiagnosticText} from './diagnostics.js';
export const UPDATE_INFO_LIMIT=1024*1024;
function safePublicHttps(value,{zip=false}={}){
    let url;try{url=new URL(value);}catch{throw Error('请填写完整的HTTPS公开地址。');}
    if(url.protocol!=='https:'||url.username||url.password||url.hash)throw Error('更新来源需要不含账号、密码或片段的HTTPS公开地址。');
    for(const [key,item]of url.searchParams){if(!['download','raw'].includes(key)||!/^(?:0|1|true|false)$/.test(item))throw Error('更新地址不能携带密钥、签名或其它查询参数。');}
    if(zip&&!/\.zip$/i.test(url.pathname))throw Error('只接受直接指向.zip文件的HTTPS下载地址。');return url;
}
export function normalizeUpdateSource(value){
    if(typeof value!=='string'||value.length>4000)throw Error('更新来源无效。');if(!value.trim())return null;const url=safePublicHttps(value.trim());let match;
    if(url.hostname==='github.com'){
        match=/^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/releases(?:\/(latest)|\/tag\/([^/]+))?\/?$/.exec(url.pathname);
        if(!match)throw Error('GitHub来源请填写仓库的releases、releases/latest或releases/tag/版本地址。');
        const [,owner,repo,,tag]=match,api='https://api.github.com/repos/'+owner+'/'+repo+'/releases/'+(tag?'tags/'+encodeURIComponent(decodeURIComponent(tag)):'latest');return {kind:'github-release',url:url.href,apiUrl:api};
    }
    if(url.hostname==='api.github.com'){
        if(!/^\/repos\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/releases\/(?:latest|tags\/[^/]+)$/.test(url.pathname))throw Error('这里只读取GitHub单个公开release接口。');return {kind:'github-release',url:url.href,apiUrl:url.href};
    }
    return {kind:'release-json',url:url.href,apiUrl:url.href};
}
export function normalizeVersion(value){if(typeof value!=='string')throw Error('版本号无效。');const match=/^[RV]?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([A-Za-z0-9.-]+))?$/.exec(value.trim());if(!match||match.slice(1,4).some(n=>!Number.isSafeInteger(Number(n))))throw Error('版本号须为R1.10.0或1.10.0这类格式。');return match.slice(1,4).join('.')+(match[4]?'-'+match[4]:'');}
export function compareVersions(a,b){const [an,ap]=normalizeVersion(a).split(/-(.*)/s),[bn,bp]=normalizeVersion(b).split(/-(.*)/s),av=an.split('.').map(Number),bv=bn.split('.').map(Number);for(let i=0;i<3;i++)if(av[i]!==bv[i])return av[i]>bv[i]?1:-1;if(ap===bp)return 0;if(!ap)return 1;if(!bp)return -1;const aa=ap.split('.'),bb=bp.split('.');for(let i=0;i<Math.max(aa.length,bb.length);i++){if(aa[i]===bb[i])continue;if(aa[i]===undefined)return -1;if(bb[i]===undefined)return 1;const numericA=/^\d+$/.test(aa[i]),numericB=/^\d+$/.test(bb[i]);if(numericA&&numericB)return Number(aa[i])>Number(bb[i])?1:-1;if(numericA!==numericB)return numericA?-1:1;return aa[i]>bb[i]?1:-1;}return 0;}
function safeText(value,max,label){if(typeof value!=='string'||value.length>max)throw Error(label+'缺失或过长。');return redactDiagnosticText(value,{maxLength:max});}
function parseJson(raw){if(typeof raw!=='string'||new Blob([raw]).size>UPDATE_INFO_LIMIT)throw Error('更新说明超过1MiB或格式无效。');try{return JSON.parse(raw,(key,value)=>{if(['__proto__','prototype','constructor'].includes(key))throw Error();return value;});}catch{throw Error('来源没有返回有效的发布JSON。');}}
function downloadCandidate(value,name){if(!value)return undefined;try{return {name,url:safePublicHttps(value,{zip:true}).href,verified:false};}catch{return {name,rejected:true,reason:'不是无需密钥的HTTPS公开ZIP直链'};}}
export function parseUpdateInfo(raw,source,{localVersions={}}={}){
    const origin=typeof source==='string'?normalizeUpdateSource(source):source;if(!origin)throw Error('尚未配置更新来源。');const data=typeof raw==='string'?parseJson(raw):raw;if(!data||typeof data!=='object'||Array.isArray(data))throw Error('发布信息不是有效对象。');let versions={},notes='',publishedAt='',downloads=[];
    if(origin.kind==='github-release'){
        if(data.draft===true)throw Error('草稿发布不能作为可用更新。');const tag=typeof data.tag_name==='string'?data.tag_name:'';let match=/^R(\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?)$/i.exec(tag)||/^(\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?)$/.exec(tag)||/(?:^|[_ ])R(\d+\.\d+\.\d+)(?:$|[_ ])/.exec(tag);
        if(!match)throw Error('该GitHub发布没有明确的视觉工坊R版本号，不能猜测档案版本与工坊版本。');versions.workshop=normalizeVersion(match[1]);notes=safeText(data.body??'',40000,'更新说明');publishedAt=typeof data.published_at==='string'?data.published_at:'';
        if(!Array.isArray(data.assets)||data.assets.length>1000)throw Error('GitHub发布没有可读取的附件清单。');downloads=data.assets.filter(asset=>typeof asset.name==='string'&&/^AVS(?:[_ .-]|$)/i.test(asset.name)&&/\.zip$/i.test(asset.name)).map(asset=>downloadCandidate(asset.browser_download_url,safeText(asset.name,300,'附件名称'))).filter(Boolean);if(!downloads.length)throw Error('该发布没有AVS命名的ZIP附件，不能把其它软件版本认作AVS更新。');
    }else{
        if(data.format!=='avs-release-info'||data.version!==1||!data.components||typeof data.components!=='object')throw Error('不是支持的AVS发布信息格式。');
        for(const key of ['workshop','archive','worldbook'])if(data.components[key]!==undefined)versions[key]=normalizeVersion(data.components[key]);if(!versions.workshop)throw Error('发布信息缺少视觉工坊版本。');
        notes=safeText(data.notes??'',40000,'更新说明');publishedAt=typeof data.publishedAt==='string'?data.publishedAt:'';
        if(data.downloads&&typeof data.downloads!=='object')throw Error('ZIP下载清单无效。');downloads=Object.entries(data.downloads??{}).slice(0,20).map(([name,url])=>downloadCandidate(url,safeText(name,160,'附件名称'))).filter(Boolean);
    }
    const comparison={};for(const [key,remote]of Object.entries(versions)){try{comparison[key]=compareVersions(remote,localVersions[key]);}catch{comparison[key]=null;}}
    return {format:'avs-update-result',version:1,source:origin.url,sourceKind:origin.kind,componentVersions:versions,comparison,publishedAt,notes,downloads,checkedAt:new Date().toISOString(),verifiedZipCount:0,notInstalled:true};
}
export async function checkForUpdate(value,{fetcher=globalThis.fetch,signal,localVersions={}}={}){
    const source=normalizeUpdateSource(value);if(!source)throw Error('尚未配置更新来源。没有自动连接任何仓库。');let response;
    try{response=await fetcher(source.apiUrl,{method:'GET',mode:'cors',credentials:'omit',redirect:'error',signal,headers:{Accept:'application/json'}});}catch(error){throw Object.assign(Error(signal?.aborted?'版本检查已停止。':'更新来源暂时无法读取，现有创作和版本保持不变。'),{cause:error});}
    if(!response.ok)throw Error('更新来源返回HTTP '+response.status+'，没有安装或更换任何文件。');if(Number(response.headers?.get?.('content-length'))>UPDATE_INFO_LIMIT)throw Error('更新说明超过1MiB。');return parseUpdateInfo(await response.text(),source,{localVersions});
}
/** Explicit user action only: read ZIP magic bytes, cancel the body, never install or execute. */
export async function verifyDirectZip(value,{fetcher=globalThis.fetch,signal,maxRead=256*1024}={}){
    const url=safePublicHttps(value,{zip:true});let response;
    try{response=await fetcher(url.href,{method:'GET',mode:'cors',credentials:'omit',redirect:'follow',referrerPolicy:'no-referrer',signal,headers:{Range:'bytes=0-3'}});}catch(error){throw Object.assign(Error('浏览器没能核验这个ZIP文件头，链接保持未启用。可自行核对发布来源。'),{cause:error});}
    if(!response.ok)throw Error('ZIP核验返回HTTP '+response.status+'。');if(response.url&&new URL(response.url).protocol!=='https:'){await response.body?.cancel?.();throw Error('ZIP下载离开了HTTPS，链接未启用。');}
    const reader=response.body?.getReader?.();if(!reader)throw Error('当前浏览器不能按需核验文件头，链接保持未启用。');let bytes=[],bytesReceived=0;try{while(bytes.length<4){signal?.throwIfAborted();const {value:chunk,done}=await reader.read();if(done)break;bytesReceived+=chunk.length;if(bytesReceived>maxRead)throw Error('服务商未按需返回小段文件头，已停止读取。');bytes.push(...chunk.subarray(0,4-bytes.length));}}finally{await reader.cancel().catch(()=>{});}
    if(bytes.length<4||bytes[0]!==80||bytes[1]!==75||!([[3,4],[5,6],[7,8]].some(([a,b])=>bytes[2]===a&&bytes[3]===b)))throw Error('该地址没有返回ZIP文件头，不能把网页或登录页当作下载附件。');
    return {url:url.href,verified:true,method:'explicit-read-zip-header',verifiedAt:new Date().toISOString(),headerBytes:bytes.length,bytesRead:bytesReceived,contentLength:Number(response.headers?.get?.('content-length'))||null,notice:'只核验直接ZIP文件头，没有下载整包、安装或执行代码。'};
}
