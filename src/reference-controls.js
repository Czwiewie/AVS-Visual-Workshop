import {imageParts,inspectInputs,inspectRaster,partBlob,browserDecoder,useMultipart} from './reference-wire.js';

const order=['style','p1','p2','p3'];
const labels=['画风原图','第 1 张人物图','第 2 张人物图','第 3 张人物图'];
const nodes=wf=>Object.entries(wf?.graph||{}).filter(([,n])=>n.class_type==='LoadImage'&&typeof n.inputs?.image==='string');
export function workflowKey(base,wf){
    if(!base||!wf?.graph)return '';
    let h=2166136261;
    for(const c of JSON.stringify([wf.name,wf.graph]))h=Math.imul(h^c.charCodeAt(0),16777619);
    return base.trim().replace(/\/+$/,'')+'|'+(h>>>0).toString(16);
}
export function mappedInputs(c){
    const selections=c.comfyReferenceSlots||{},entries=nodes(c.comfyWorkflow);
    const ids=order.map(k=>selections[k]||'');
    if(ids.some((id,i)=>id&&(!entries.some(([s])=>s===id)||ids.indexOf(id)!==i||i>1&&!ids[i-1])))throw Error('请按顺序选择不同的 LoadImage 节点，或清除失效的绑定。');
    return {style:ids[0],people:ids.slice(1).filter(Boolean)};
}
export function bindWorkflowInputs(field,settings,save,workflow,base){
    const root=field('imageNodeMap');if(!root)return;
    const doc=root.ownerDocument,opts=nodes(workflow),key=workflowKey(base,workflow);
    const saved=settings.comfyImageMap?.key===key?settings.comfyImageMap.values:{};
    root.replaceChildren();
    const intro=doc.createElement('p');intro.className='studio-note';
    intro.textContent=opts.length?'为图片指定独立的 LoadImage 节点。确认生成后才上传。未选中的节点保留工作流原值。':'此工作流没有可绑定的 LoadImage 节点。可在 ComfyUI 中连接图像输入，再导入 API 工作流。';
    root.append(intro);
    if(!opts.length)return;
    const selects=order.map((k,i)=>{
        const label=doc.createElement('label'),sel=doc.createElement('select');
        label.textContent=labels[i];sel.dataset.lock='';sel.dataset.refSlot=k;
        for(const [v,name]of [['','不绑定'],...opts.map(([id,node])=>[id,'#'+id+' · '+(node._meta?.title||node.class_type)])]){
            const op=doc.createElement('option');op.value=v;op.textContent=name;sel.append(op);
        }
        sel.value=saved?.[k]||'';label.append(sel);root.append(label);return sel;
    });
    for(const select of selects)select.onchange=()=>{
        const values=Object.fromEntries(order.map((k,i)=>[k,selects[i].value]));
        try{mappedInputs({comfyWorkflow:workflow,comfyReferenceSlots:values});settings.comfyImageMap={key,values};save();intro.textContent='已保存。选择画风参考图时，请在画风页确认原图开关。';}
        catch(e){select.value=settings.comfyImageMap?.key===key?settings.comfyImageMap.values[select.dataset.refSlot]||'':'';intro.textContent=e.message;}
    };
}
export function withWorkflowInputs(req,c,refs,style){
    if(!refs.length&&!style)return req;
    const slots=mappedInputs(c);
    const rows=refs.map((r,i)=>({blob:r.image?.blob,node:slots.people[i],label:r.name||'人物 '+r.subject}));
    if(style)rows.push({blob:style.image?.blob,node:slots.style,label:'画风原图'});
    if(rows.some(r=>!r.node||!r.blob?.size))throw Error('请先选择参考图并绑定对应的 LoadImage 节点。');
    return {...req,comfyImages:rows,styleImage:!!style,referenceUsage:{method:'comfy-upload',characters:refs.length,style:!!style}};
}
export async function mountInputFiles(request,upload,signal){
    const body=structuredClone(request.body);
    const inputs=(request.comfyImages||[]).map(row=>({...row})),ids=new Set();
    for(const {node,blob} of inputs){
        const n=body?.prompt?.[node];
        if(!n||n.class_type!=='LoadImage'||typeof n.inputs?.image!=='string'||ids.has(node)||!blob?.size)throw Error('参考图节点失效，未提交工作流。');
        ids.add(node);
    }
    if(browserDecoder())await inspectInputs(body,{}, {comfyImages:inputs},signal);
    for(const row of inputs){
        signal.throwIfAborted();
        const node=body.prompt[row.node];
        const ext={'image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[row.blob.type];
        if(!ext)throw Error('无法上传此格式到 ComfyUI。');
        const id=Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('');
        const form=new FormData();form.set('image',row.blob,'avs-'+id+'.'+ext);
        form.set('type','input');form.set('subfolder','avs');form.set('overwrite','false');
        const response=await upload(form);
        if(!response.ok)throw Error('ComfyUI 图片上传失败 · HTTP '+response.status+'，未提交工作流。');
        const {name,subfolder='',type}=await response.json();
        if(type&&type!=='input'||typeof name!=='string'||!name||typeof subfolder!=='string'||!['','avs'].includes(subfolder)||/[\\/\0\r\n]/.test(name)||name==='..'||name==='.')throw Error('ComfyUI 返回了无效的图片路径，未提交工作流。');
        node.inputs.image=(subfolder?subfolder+'/':'')+name;
    }
    return body;
}
export function showInputStrip(card,entry){
    const req=entry.request,c=entry.connection||{},parts=imageParts(req.body,req),urls=[];
    const meta=req.body?.parameters?.reference_image_multiple_cached?.length||req.body?.parameters?.reference_image_multiple?.length;
    if(!parts.length&&!meta&&!c.baiJPEG)return;
    const doc=card.ownerDocument||globalThis.document;
    const make=(name,text,cls)=>{const el=doc.createElement(name);if(text)el.textContent=text;if(cls)el.className=cls;return el;};
    const box=make('section','','avs-inputs');
    let method,warning;
    try{
        method=req.comfy?'节点上传':typeof req.body?.getAll==='function'||useMultipart(c,req.body)?'multipart':'JSON';
        if(c.imageProtocol==='nai')method=method==='multipart'?'表单上传':'JSON 上传';
    }
    catch(error){method='格式冲突';warning=error;}
    box.append(make('strong',parts.length?'本次发送的参考图':'出图与保存'),make('span',parts.length+' 张 · '+method,'avs-count'));
    const strip=make('div','','avs-input-scroll');box.append(strip);card.append(box);
    if(c.baiJPEG)box.append(make('small','已启用 JPEG 存图，透明区域将变为白底。此设置仅影响保存的回图。'));
    if(meta)box.append(make('small','另附 '+meta+' 份氛围编码'));
    let disposed=false;
    const check=async()=>{
        if(warning)throw warning;
        let total=0;
        for(const [i,part] of parts.entries()){
            if(disposed)return;
            const blob=partBlob(part.value,part.type);
            total+=blob.size;
            if(total>64*1048576)throw Error('本次附图超过 64 MiB，请减少图片或选择较小的副本。');
            const item=make('figure'),img=make('img'),caption=make('figcaption',part.label),size=make('small','正在核对…');
            img.alt=part.label;item.append(img,caption,size);strip.append(item);
            if(!browserDecoder())continue;
            const info=await inspectRaster(blob,c,part.label);
            if(disposed)return;
            const url=URL.createObjectURL(blob);urls.push(url);img.src=url;
            size.textContent=info.width+'×'+info.height+' · '+info.type.slice(6).toUpperCase();
            item.append(make('small',(info.size>=1048576?(info.size/1048576).toFixed(2)+' MiB':Math.ceil(info.size/1024)+' KiB')+(part.node?' · #'+part.node:'')+(c.imageProtocol==='nai'&&!req.inpaint?' · 适配副本':'')));
        }
    };
    const ready=check().then(()=>null,e=>{if(!disposed)box.append(make('p',e.message,'studio-note'));return e;});
    return {ready,dispose(){disposed=true;for(const url of urls)URL.revokeObjectURL(url);box.remove();}};
}

