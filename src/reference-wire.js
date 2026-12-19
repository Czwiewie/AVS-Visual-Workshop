// R1.9.10. Read image parts from the provider's actual body, never from display names.
const MiB=1048576;
const formats=['image/png','image/jpeg','image/webp'];
const list=v=>v==null?[]:Array.isArray(v)?v:[v];
const abort=msg=>Object.assign(Error(msg),{code:'AVS_IMAGE_PREFLIGHT',beforeSubmit:true});
export function checkWireSize(payload){
    const limit=88*MiB;
    let size=0;
    if(typeof payload==='string'){
        if(payload.length>limit||payload.length>limit/3&&new Blob([payload]).size>limit)throw abort('编码后的请求超过 88 MiB，请减少附图或选用较小的副本。');
    }else if(payload?.entries){
        for(const [key,value] of payload.entries()){
            size+=key.length+256+(typeof value==='string'?new Blob([value]).size:value.size);
            if(size>limit)throw abort('表单上传总量超过 88 MiB，请减少附图。');
        }
    }
}
export function requireCapacity(rows,limit,style=false){
    if(rows.length<=limit)return;
    const missing=rows.slice(limit).map((r,i)=>r.name||r.label||r.role?.label||('人物 '+(r.subject??(r.index+1||limit+i+1))));
    throw abort('已选 '+rows.length+' 张人物参考图'+(style?'和 1 张画风原图':'')+'，当前设置可放 '+limit+' 张人物图。请核对「'+missing.join('、')+'」，取消多余图片'+(style?'、关闭画风原图':'')+'或改用支持更多附图的线路。本次未提交。');
}
export function checkRoute(c){
    let host;try{host=new URL(c.imageBase).hostname.toLowerCase().replace(/\.$/,'');}catch{return;}
    const mode=c.openaiReferenceMode||'auto',open=c.imageProtocol==='openai';
    const match=(native,modes)=>c.imageProtocol===native||open&&modes.includes(mode);
    let hint;
    if(/^(?:(?:us|eu)\.)?api\.(?:x\.ai|grok\.com)$/.test(host)&&!match('grok',['grok-json']))hint='Grok 官方图片编辑要求 JSON，请选 Grok 原生协议或 Grok 图片 JSON';
    if(/(^|\.)(?:dashscope(?:-intl|-us)?\.aliyuncs\.com|maas\.aliyuncs\.com)$/.test(host)&&!match('qwen',['qwen-json']))hint='百炼图片请选 Qwen 原生或 Qwen JSON，不能按 GPT 上传文件';
    if(/^ark\..+\.(?:volces|bytepluses)\.com$/.test(host)&&!match('seedream',['seedream-json']))hint='方舟请选 Seedream 原生或 Seedream JSON';
    if(/^api\.minimax\.(?:io|chat|cn)$/.test(host)&&!match('minimax',['minimax-json']))hint='MiniMax 请选择原生或 H3 JSON';
    if(host==='api.openai.com'&&!(open&&['edits','auto','gpt-json'].includes(mode)))hint='OpenAI 请选择 GPT 文件或 GPT 图片 JSON';
    if(host==='generativelanguage.googleapis.com'&&c.imageProtocol!=='gemini')hint='Google 官方参考图请改用 Gemini 原生图片接口';
    if(hint)throw abort(hint+'，本轮未提交。');
}
export function checkDimensions(w,h,connection={}){
    const kind=connection.imageProtocol==='openai'?connection.openaiReferenceMode?.replace(/-json$/,''):connection.imageProtocol;
    if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<=0||h<=0||w*h>64000000)throw abort('图片尺寸无效或超过 6400 万像素。请先缩小副本。');
    const ratio=Math.max(w,h)/Math.min(w,h),actual=w+' × '+h+' 像素';
    if(kind==='qwen'&&(Math.max(w,h)>8000||ratio>10))throw abort(actual+' 超出千问限制。单边最多 8000 像素，长短边比不超过 10∶1。');
    if(kind==='minimax'&&!/^image-01/.test(connection.imageModel||'')&&(Math.min(w,h)<128||Math.max(w,h)>8192||ratio>4))throw abort(actual+' 超出 MiniMax H3 限制。单边 128～8192 像素，长短边比不超过 4∶1。');
}
function kindOf(b) {
    if(b.length>=8&&[137,80,78,71,13,10,26,10].every((n,i)=>b[i]===n))return 'image/png';
    if(b[0]===255&&b[1]===216&&b[2]===255)return 'image/jpeg';
    if(String.fromCharCode(...b.subarray(0,4))==='RIFF'&&String.fromCharCode(...b.subarray(8,12))==='WEBP')return 'image/webp';
    return '';
}
export const browserDecoder=()=>typeof globalThis.createImageBitmap==='function'||typeof globalThis.Image==='function'&&!!globalThis.document;
const decoded=new WeakMap();
export async function inspectRaster(blob,c={},label='参考图'){
    if(!blob?.size||blob.size>64*MiB||typeof blob.arrayBuffer!=='function')throw abort(label+'为空或过大。');
    let info=decoded.get(blob);
    if(!info){
        const header=new Uint8Array(await blob.slice(0,32).arrayBuffer()),type=kindOf(header);
        const invalid=()=>abort(label+'损坏、格式错误或数据不完整。请使用可打开的 PNG、JPEG 或 WebP。');
        if(!type||blob.type&&blob.type!==type)throw invalid();
        if(type==='image/png'){
            if(blob.size<57)throw invalid();
            const d=new DataView(header.buffer);
            checkDimensions(d.getUint32(16),d.getUint32(20),c);
            const tail=new Uint8Array(await blob.slice(-65536).arrayBuffer());
            if(!tail.some((x,i)=>x===73&&tail[i+1]===69&&tail[i+2]===78&&tail[i+3]===68&&i+8<=tail.length))throw invalid();
        }else if(type==='image/webp'){
            if(header.length<20||new DataView(header.buffer).getUint32(4,true)+8>blob.size)throw invalid();
        }else{
            const tail=new Uint8Array(await blob.slice(-65536).arrayBuffer());
            if(!tail.some((x,i)=>x===255&&tail[i+1]===217))throw invalid();
        }
        let bmp,url;
        try{
            if(typeof createImageBitmap==='function')bmp=await createImageBitmap(blob);
            else{bmp=new Image();url=URL.createObjectURL(blob);bmp.src=url;await bmp.decode();}
            info={type,width:bmp.naturalWidth||bmp.width,height:bmp.naturalHeight||bmp.height,size:blob.size};
        }catch{throw invalid();}
        finally{bmp?.close?.();if(url)URL.revokeObjectURL(url);}
        decoded.set(blob,info);
    }
    checkDimensions(info.width,info.height,c);
    return info;
}
export async function confirmedOutput(blob){
    if(browserDecoder())try{await inspectRaster(blob,{},'服务商回图');}
    catch{throw Object.assign(Error('服务商已返回数据，但图片损坏、截断或无法解码。未自动重发，请先检查原任务。'),{code:'AVS_INVALID_OUTPUT'});}
    return blob;
}
function bytesOf(s){
    if(typeof s!=='string'||!s.length||s.length>90*MiB)throw abort('参考图编码为空或过大。');
    try{return typeof Uint8Array.fromBase64==='function'?Uint8Array.fromBase64(s):Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
    catch{throw abort('参考图 Base64 无效，请重新选择图片。');}
}
export function partBlob(value,mime){
    if(typeof value?.arrayBuffer==='function')return value;
    if(typeof value!=='string')throw abort('缺少参考图数据。');
    if(value.startsWith('data:')){
        const i=value.indexOf(','),m=value.slice(0,i).match(/^data:(image\/(?:png|webp|jpeg));base64$/i);
        if(!m)throw abort('图片媒体类型不正确。');
        mime=m[1].toLowerCase();value=value.slice(i+1);
    }
    const bytes=bytesOf(value);return new Blob([bytes],{type:mime||kindOf(bytes)});
}
export function imageParts(body,req={}){
    const items=[];
    const add=(value,type,label,node)=>items.push({value,type,label,node});
    const p=body?.parameters??body?.nai?.parameters;
    if(body?.entries&&body.getAll){
        for(const [k,v]of body.entries())if(['image','image[]','mask'].includes(k))add(v,v.type,k==='mask'?'修图遮罩':req.inpaint?'待修原图':'');
    }else if(req.comfyImages){
        for(const row of req.comfyImages)add(row.blob,row.blob.type,row.label,row.node);
    }else if(p?.director_reference_images?.length){
        const names={style:'画风',character:'人物',costume:'服装','character&style':'人物与画风',character_mainoutfit:'人物与主服装','character&style_anyoutfit':'人物与画风'};
        p.director_reference_images.forEach((v,i)=>add(v,'image/png',names[p.director_reference_descriptions?.[i]?.caption?.base_caption]||'精确参考'));
    }else if(p?.image){add(p.image,'image/png','待修原图');if(p.mask)add(p.mask,'image/png','修图遮罩');}
    else if(body){
        for(const row of [...list(body.contents),...list(body.input?.messages),...list(body.messages)]){
            for(const a of list(row.parts||row.content)){
                const part=a?.inlineData||a?.inline_data;
                if(part)add(part.data,part.mimeType||part.mime_type);
                else if(a?.image||a?.image_url?.url)add(a.image||a.image_url.url);
            }
        }
        if(Array.isArray(body.input))for(const a of body.input)if(a?.type==='image')add(a.data,a.mime_type);
        for(const a of [...list(body.images),...list(body.image),...list(body.subject_reference)])add(a?.image_url||a?.url||a?.image_file||a);
    }
    return items.map((item,i)=>({...item,label:req.refNames?.[i]||item.label||(req.styleImage&&i===items.length-1?'画风':'人物 '+(i+1))}));
}
export async function inspectInputs(body,connection,request={},signal){
    const rows=imageParts(body,request);let sum=0;
    for(const row of rows){
        signal?.throwIfAborted();
        const blob=partBlob(row.value,row.type);
        sum+=blob.size;
        if(sum>64*MiB)throw abort('附图合计超过 64 MiB，请分批处理。');
        row.info=await inspectRaster(blob,connection,row.label);
        row.blob=blob;
    }
    return rows;
}
export function useMultipart(c,body){
    if(!body?.parameters?.director_reference_images?.length||c.imageProtocol!=='nai')return false;
    if(c.naiReferenceUpload==='json')return false;
    if(c.naiRelayTransport==='generations'||c.naiRelayPayload==='nai-extension'){
        if(c.naiReferenceUpload==='multipart')throw abort('当前接口使用 /images/generations，请选择「JSON 上传（Base64）」或「自动选择」。');
        return false;
    }
    return c.naiReferenceUpload==='multipart'||c.imageProvider==='official'||c.naiRelayPayload==='native-full';
}
export function naiMultipart(body){
    const {director_reference_images:images,...params}=body.parameters;
    if(!Array.isArray(images)||!images.length||params.director_reference_images_cached)throw abort('NAI 精确参考图与缓存参数冲突。');
    for(const key of ['director_reference_descriptions','director_reference_information_extracted','director_reference_strength_values','director_reference_secondary_strength_values']){
        if(params[key]&&params[key].length!==images.length)throw abort('NAI 精确参考的数量与参数不一致。');
    }
    const form=new FormData(),seen=new Map();
    params.director_reference_images_cached=images.map((value,i)=>{
        if(!seen.has(value)){
            const key='director_ref_'+i,blob=partBlob(value,'image/png');
            if(!value.startsWith('iVBORw0KGgo'))throw abort('NAI 精确参考需要 PNG。');
            form.append(key,blob);seen.set(value,key);
        }
        const uuid=globalThis.crypto.randomUUID?.()||'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,x=>{const n=crypto.getRandomValues(new Uint8Array(1))[0]&15;return (x==='x'?n:(n&3)|8).toString(16)});
        return {cache_secret_key:uuid,data:seen.get(value)};
    });
    form.append('request',new Blob([JSON.stringify({...body,parameters:params})],{type:'application/json'}));
    return form;
}

