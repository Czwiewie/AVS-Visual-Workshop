import {vibeBase64} from './nai-vibe.js';
import {resolveNaiConnection} from './nai-relay.js';

const supportedModels=new Set(['nai-diffusion-4-5-full','nai-diffusion-5-full']);
const pngSignature=[137,80,78,71,13,10,26,10];
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);

export function naiBaseImageSupport(connection={}) {
    const resolved=resolveNaiConnection(connection),model=resolved.naiModel||resolved.imageModel;
    if(resolved.imageProtocol!=='nai'||!supportedModels.has(model))return {supported:false,reason:'当前底图重绘只接入已支持的 NovelAI 型号。'};
    const official=resolved.imageProvider==='official';
    if(!official&&resolved.naiBaseImageSupported!==true)return {supported:false,reason:'这条中转还未确认支持底图重绘。请按服务商说明确认 img2img 参数；原图和输入会保留。'};
    return {supported:true,model,protocol:'nai',requiresRelayConfirmation:!official};
}

function bounded(value,min,max,label) {
    const number=Number(value);
    if(value===''||value===null||value===undefined||!Number.isFinite(number)||number<min||number>max)throw Error(label+'须为 '+min+'～'+max+'。');
    return number;
}
async function pngSize(image) {
    if(!image||image.type!=='image/png'||!image.size||image.size>32*1024*1024||typeof image.arrayBuffer!=='function')throw Error('底图须为不超过 32 MiB 的 PNG。');
    const header=new Uint8Array(await image.slice(0,33).arrayBuffer());
    const end=new Uint8Array(await image.slice(-12).arrayBuffer());
    if(header.length<33||!pngSignature.every((byte,index)=>header[index]===byte)||String.fromCharCode(...header.slice(12,16))!=='IHDR'||
        ![0,0,0,0,73,69,78,68,174,66,96,130].every((byte,index)=>end[index]===byte))throw Error('底图 PNG 不完整，或无法读取图片尺寸。');
    const view=new DataView(header.buffer,header.byteOffset,header.byteLength);
    return {width:view.getUint32(16),height:view.getUint32(20)};
}

/** Retains the existing compiled prompt, captions and parameters. The result
 * requires a new final review; this does not submit an image request. */
export async function makeNaiBaseImageRequest(connection,{baseRequest,image,width,height,strength=0.6,noise=0,seed}={}) {
    const support=naiBaseImageSupport(connection);
    if(!support.supported)throw Error(support.reason);
    if(!plain(baseRequest)||!plain(baseRequest.body)||!plain(baseRequest.body.parameters))throw Error('请先准备完整的 NovelAI 画面提示词与参数。');
    if(baseRequest.body.model!==support.model)throw Error('底图重绘型号与当前已准备的请求不同，请重新编写并审阅。');
    const size=await pngSize(image),parameters=baseRequest.body.parameters;
    const w=width??parameters.width,h=height??parameters.height;
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<64||h<64||w>2048||h>2048||w%64||h%64||w*h>3145728)throw Error('NAI 底图宽高须为 64 的倍数，单边不超过 2048，总像素不超过 3,145,728。');
    if(size.width!==w||size.height!==h)throw Error('底图与本次画幅尺寸不同。请先裁剪或缩放底图，再核对画面。');
    const amount=bounded(strength,0,1,'重绘强度'),grain=bounded(noise,0,1,'底图噪声');
    const noiseSeed=seed??parameters.seed;
    if(!Number.isSafeInteger(noiseSeed)||noiseSeed<0||noiseSeed>4294967295)throw Error('NAI 底图种子须为 0～4,294,967,295 的整数。');
    const {reviewValid,beforeReviewedSubmit,promptReview,...portable}=baseRequest;
    const request=structuredClone(portable),p=request.body.parameters;
    request.body.action='img2img';
    p.width=w;p.height=h;p.image=vibeBase64(new Uint8Array(await image.arrayBuffer()));
    p.strength=amount;p.noise=grain;p.extra_noise_seed=noiseSeed;
    for(const key of ['mask','inpaintImg2ImgStrength','img2img'])delete p[key];
    request.baseImage={width:w,height:h,strength:amount,noise:grain,mask:false};
    delete request.inpaint;
    return request;
}
