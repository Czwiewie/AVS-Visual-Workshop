import {gptCapabilityRoute} from './gpt-capabilities.js';
import {editMaskPixels} from './inpaint.js';

const MAX_IMAGE_BYTES=64*1024*1024;

/** Mask permission belongs to the exact destination, adapter mode and model. */
export function artRepairMaskCapability(connection,capability,original,issues){
    if(!issues.every(issue=>!!issue.region))return {reason:'所选问题存在未确定区域。请重新选择有区域的问题，或明确选择不应用遮罩。'};
    const route=gptCapabilityRoute(connection),observed=capability?.operations?.mask;
    const confirmed=observed?.state==='real-pass'||(route?.source==='local'&&observed?.state==='local-response'&&observed.source==='loopback-response');
    if(!route||observed?.compile!=='available'||!confirmed)
        return {reason:'原线路的遮罩能力未核实或不支持。本次不会提交，也不会自动改用无罩请求。'};
    const contextImages=artRepairMaskReferences(original);
    if(contextImages.length&&route.source==='relay')
        return {reason:'该中转线路尚未核实遮罩和多参考可一起使用，已保留所有原参考。本次不会删去附件后提交。'};
    if(contextImages.length>4)return {reason:'增加父图后超出工坊确认的参考数量。请保留源草稿并另行选择受支持的请求。'};
    return {text:'已明确选择应用遮罩。父图将作为第一张底图；原参考 '+contextImages.length+' 张。核对标出的区域后，再确认实际请求。'};
}

export function artRepairMaskReferences(request){
    if(typeof request?.body?.getAll!=='function')return [];
    const body=request.body,references=body.getAll('image[]');
    if(body.get('mask') instanceof Blob)return body.get('image') instanceof Blob?references:references.slice(1);
    return [...body.getAll('image'),...references].filter(blob=>blob instanceof Blob);
}

function encode(canvas){
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('无法保存本次遮罩或图像。')),'image/png'));
}

export async function compileArtRepairMask(host,row,draft,original,signal){
    const decoded=await host.createImageBitmap(row.blob);
    try{
        signal.throwIfAborted();
        const {width,height}=decoded;
        if(width<64||height<64||width>4096||height>4096||width*height>4194304)throw Error('父图超出当前局部修图画幅范围。');
        const mask=host.document.createElement('canvas');
        mask.width=width;mask.height=height;
        const ctx=mask.getContext('2d');
        for(const {region} of draft.issues){
            if(!region)throw Error('有一项所选问题没有可核对的遮罩。');
            const [left,top,right,bottom]=region;
            const x=Math.floor(left*width/1000),y=Math.floor(top*height/1000);
            ctx.fillRect(x,y,Math.ceil(right*width/1000)-x,Math.ceil(bottom*height/1000)-y);
        }
        const pixels=editMaskPixels(ctx.getImageData(0,0,width,height),'openai'),rgba=ctx.createImageData(width,height);
        rgba.data.set(pixels.data);ctx.putImageData(rgba,0,0);
        const parentPng=()=>{
            if(row.blob.type==='image/png')return row.blob;
            const canvas=host.document.createElement('canvas');
            canvas.width=width;canvas.height=height;canvas.getContext('2d').drawImage(decoded,0,0);
            return encode(canvas);
        };
        const [base,alpha]=await Promise.all([parentPng(),encode(mask)]);
        signal.throwIfAborted();
        const references=artRepairMaskReferences(original);
        if(base.size+alpha.size+references.reduce((sum,ref)=>sum+ref.size,0)>MAX_IMAGE_BYTES)throw Error('父图、遮罩和参考图片总大小超过本次请求限制。');
        const body=new FormData(),prior=typeof original.body.entries==='function'?[...original.body.entries()]:Object.entries(original.body);
        for(const [name,value] of prior){
            if(['image','image[]','mask'].includes(name))continue;
            body.set(name,String(value));
        }
        if(references.length){
            // The mask applies to the first image. See OpenAI Image Generation / Edit an image using a mask.
            body.append('image[]',base,'parent.png');
            for(const reference of references)body.append('image[]',reference,reference.name||'reference.png');
        }else body.set('image',base,'parent.png');
        body.set('mask',alpha,'mask.png');body.set('n','1');
        const positionNote=references.length&&!(original.body.get('mask') instanceof Blob)?
            '\nAttachment 1 is only the selected image to edit. In the original reference directions, reference image numbers 1 through '+references.length+
            ' now correspond to attachments 2 through '+(references.length+1)+' in that exact order.': '';
        body.set('prompt',original.prompt+'\nApply only the current requested repair within the indicated editing regions. Preserve unselected details.'+positionNote);
        return {...original,body,path:'/images/edits',prompt:body.get('prompt'),inpaint:{width,height,mask:'transparent'}};
    }finally{decoded.close();}
}
