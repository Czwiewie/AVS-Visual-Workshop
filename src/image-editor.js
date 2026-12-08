import {inpaintSupport,editMaskPixels,originalEditPrompt} from './inpaint.js';

export function imageEditorMarkup() {
    return `<dialog class="studio-library-window studio-insert-window" data-field="editImageDialog" aria-labelledby="avs-edit-image-title">
      <header><h2 id="avs-edit-image-title" data-field="editImageTitle">涂哪里，改哪里</h2><button type="button" data-field="editImageBack">返回</button></header>
      <div class="studio-stack" style="padding:14px;overflow:auto">
        <p class="studio-note" data-field="editImageIntro"></p>
        <p data-field="editImageLabel" class="studio-note"></p>
        <div style="position:relative;max-width:100%;align-self:center" data-field="editImageStage">
          <canvas data-field="editImageOriginal" style="display:block;width:100%;height:auto"></canvas>
          <canvas data-field="editImageMask" style="position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:crosshair" aria-label="用手指或鼠标涂选要修改的位置"></canvas>
        </div>
        <div class="studio-grid"><label>画笔<select data-field="editImageTool"><option value="draw">涂选</option><option value="erase">擦除</option></select></label>
          <label>笔刷大小<input type="range" min="8" max="160" value="40" data-field="editImageBrush"></label>
          <label data-field="editImageStrengthRow">改动强度<input type="range" min="0.1" max="1" step="0.05" value="0.6" data-field="editImageStrength"></label>
          <button type="button" data-field="editImageClear">清空涂选</button></div>
        <label data-field="editImageInstructionRow">涂选区域需要改成什么<textarea rows="3" maxlength="1200" data-field="editImageInstruction" placeholder="例如把耳饰改成通透的月白玉坠，保持原来的脸和画风"></textarea></label>
        <div data-field="imageComposeTools" class="studio-stack" hidden>
          <label class="studio-file">本地背景图（可选）<input data-field="imageComposeBackground" type="file" accept="image/png,image/jpeg,image/webp,image/avif"></label>
          <p class="studio-note" data-field="imageComposeBackgroundStatus"></p>
          <label>前景不透明度 <output data-field="imageComposeOpacityText">100%</output><input type="range" min="0" max="100" step="1" value="100" data-field="imageComposeOpacity"></label>
          <button type="button" data-field="imageComposeClearBackground">移除背景</button>
          <button type="button" data-field="imageComposePreview">预览合成</button>
          <canvas data-field="imageComposeCanvas" aria-label="合成预览，棋盘格表示透明" style="max-width:100%;height:auto;align-self:center;background:repeating-conic-gradient(#d9e0e8 0 25%,#fff 0 50%) center / 16px 16px" hidden></canvas>
          <button type="button" class="studio-primary" data-field="imageComposeSave" disabled>另存为作品版本</button>
          <a data-field="imageComposeDownload" download="AVS-本地背景合成.png" hidden>下载合成 PNG</a>
        </div>
        <p class="studio-note" data-field="editImageStatus" role="status"></p>
        <button type="button" class="studio-primary" data-field="editImageMake">确认并生成新版本</button>
        <button type="button" data-field="editImageCancel" hidden>停止等待</button>
      </div></dialog>`;
}

function toBlob(canvas) {return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('无法导出修图画布。')),'image/png'));}
const composeMime=new Set(['image/png','image/jpeg','image/webp','image/avif']);
const canvasPixels=4194304;
const rasterSize=(width,height)=>width>0&&height>0&&width<=4096&&height<=4096&&width*height<=canvasPixels;

/** Mask alpha is the exact amount to remove. Preserve real foreground alpha and place the chosen background behind it. */
export function renderLocalComposite(foreground,mask,output,{opacity=1,background}={}) {
    const {width,height}=foreground;
    if(!rasterSize(width,height)||mask.width!==width||mask.height!==height||output===mask||output===foreground)throw Error('前景、遮罩和合成画布尺寸不匹配。');
    if(!Number.isFinite(opacity)||opacity<0||opacity>1)throw Error('前景不透明度必须为 0%～100%。');
    output.width=width;output.height=height;
    const ctx=output.getContext('2d');
    if(!ctx)throw Error('无法创建合成画布。');
    ctx.globalAlpha=opacity;
    ctx.drawImage(foreground,0,0);
    ctx.globalAlpha=1;
    ctx.globalCompositeOperation='destination-out';
    ctx.drawImage(mask,0,0);
    if(background) {
        const {naturalWidth,naturalHeight}=background;
        if(!rasterSize(naturalWidth,naturalHeight))throw Error('背景图片超过本地合成画布限制。');
        const scale=Math.max(width/naturalWidth,height/naturalHeight),w=naturalWidth*scale,h=naturalHeight*scale;
        ctx.globalCompositeOperation='destination-over';
        ctx.drawImage(background,(width-w)/2,(height-h)/2,w,h);
    }
    ctx.globalCompositeOperation='source-over';
}

export function createImageEditor({host,field,busy=()=>false,run,connection,generateEdit,onResult,onComposite,sourceContext=()=>undefined,status=()=>{}}) {
    const {document,Image,URL}=host;
    let current,operating=false,version=0,disposed=false,pointer,last,activeController,previewURL;
    const modal=()=>field('editImageDialog'),message=text=>{field('editImageStatus').textContent=text;};
    const controls=['editImageBack','editImageTool','editImageBrush','editImageStrength','editImageClear','editImageInstruction','editImageMake',
        'imageComposeBackground','imageComposeOpacity','imageComposePreview'];
    function lock(value) {
        for(const name of controls)field(name).disabled=value;
        field('editImageMask').style.pointerEvents=value?'none':'';
        field('editImageCancel').hidden=!value||!!current?.composition;
        field('imageComposeSave').disabled=value||!current?.prepared;
        field('imageComposeClearBackground').disabled=value||!current?.background;
    }
    function clearPreview() {
        if(current)current.prepared=undefined;
        const canvas=field('imageComposeCanvas');canvas.hidden=true;
        field('imageComposeSave').disabled=true;
        field('imageComposeDownload').hidden=true;
        field('imageComposeDownload').href='';
        if(previewURL)URL.revokeObjectURL(previewURL);
        previewURL=undefined;
    }
    function discard() {clearPreview();current=undefined;pointer=last=undefined;++version;}
    function close() {if(operating)return;discard();modal().close();}
    async function decode(blob) {
        const url=URL.createObjectURL(blob),image=new Image();
        try {image.src=url;await image.decode();return image;}
        finally {URL.revokeObjectURL(url);}
    }
    async function decodeLayer(blob,label) {
        if(!composeMime.has(blob?.type)||!blob.size||blob.size>32*1024*1024)throw Error(label+'须为不超过 32 MiB 的 PNG、JPEG、WebP 或 AVIF 图片。');
        let image;
        try {image=await decode(blob);}
        catch {throw Error(label+'无法解码。');}
        if(!rasterSize(image.naturalWidth,image.naturalHeight))throw Error(label+'单边不可超过 4096 像素，且总像素不可超过 4,194,304。');
        return image;
    }
    function setBackground({blob,image,name}={}) {
        current.background=blob?{blob,image,name}:undefined;
        field('imageComposeBackgroundStatus').textContent=blob?(name||'本地图片')+' · 等比居中铺满画布':'未选背景 · 输出保留透明区域';
        field('imageComposeBackground').value='';
        field('imageComposeClearBackground').disabled=!blob;
    }
    async function open(row,initial={},composition=false) {
        if(operating||busy())throw Error('请先等待当前操作结束。');
        const config=composition?undefined:connection(row),support=composition?undefined:inpaintSupport(config);
        if(!composition){if(!support.supported)throw Error(support.reason);originalEditPrompt(row);}
        const layers=composition?row?.localComposition:undefined;
        if(layers&&(layers.version!==1||!layers.foreground||!layers.mask||!Number.isFinite(layers.opacity)||layers.opacity<0||layers.opacity>1))throw Error('这张作品的本地合成图层无法读取。');
        const base=layers?.foreground??row?.blob;
        if(!base?.size||base.size>32*1024*1024)throw Error('原图不存在或超过 32 MiB。');
        const token=++version,scope=sourceContext();
        const [image,mask,background]=await Promise.all([
            composition?decodeLayer(base,'前景原图'):decode(base),
            layers?.mask?decodeLayer(layers.mask,'遮罩'):undefined,
            layers?.background?decodeLayer(layers.background,'背景图'):undefined
        ]);
        if(disposed||token!==version)return;
        if(busy())throw Error('另一项操作已经开始，请稍后再打开修图。');
        if(composition&&scope!==sourceContext())throw Error('已切换聊天，请重新打开本地合成。');
        const width=image.naturalWidth,height=image.naturalHeight;
        if(!composition&&(width<64||height<64||!rasterSize(width,height)))throw Error('这张图超过当前局部修图的画幅上限。');
        if(support?.protocol==='nai'&&(width%64||height%64||width>2048||height>2048||width*height>3145728))throw Error('这张图的尺寸不适合 NAI 局部修图，未发送请求。');
        if(mask&&(mask.naturalWidth!==width||mask.naturalHeight!==height||layers.width!==width||layers.height!==height))throw Error('保存的遮罩与原图尺寸不一致。');
        clearPreview();
        for(const name of ['editImageOriginal','editImageMask']){const canvas=field(name);canvas.width=width;canvas.height=height;}
        const original=field('editImageOriginal').getContext('2d');if(!original)throw Error('无法创建修图画布。');original.drawImage(image,0,0);
        current={row,connection:config,width,height,token,composition,scope,foreground:base};pointer=last=undefined;
        field('editImageInstruction').value=initial.instruction??'';field('editImageTool').value='draw';field('editImageStrength').value='0.6';
        const selection=field('editImageMask').getContext('2d');selection.clearRect(0,0,width,height);
        if(mask)selection.drawImage(mask,0,0);
        else if(initial.region){const [l,t,r,b]=initial.region;selection.fillStyle='rgba(255,55,75,0.5)';selection.fillRect(l/1000*width,t/1000*height,(r-l)/1000*width,(b-t)/1000*height);}
        field('editImageMask').style.opacity=composition?'0.5':'';
        field('editImageTitle').textContent=composition?'本地背景合成':'涂哪里，改哪里';
        for(const name of ['editImageStrengthRow','editImageInstructionRow','editImageMake'])field(name).hidden=composition;
        field('imageComposeTools').hidden=!composition;
        field('editImageIntro').textContent=composition?
            '红色涂选会让相应前景区域透明；擦除红色可恢复原像素。原图已有透明度会保留，完全不透明的原图需要手动涂选或降低不透明度。纯合成在本机完成。':
            '先涂选要修改的部位，再写修改要求。原图保留，修图结果另存一版；遮罩是引导，模型仍可能改变其它细节。';
        field('editImageLabel').textContent=(row.title || row.poster?.name || '所选图片')+' · '+width+'×'+height+(support?' · '+support.model:'');
        if(composition){
            const opacity=layers?.opacity??1;
            field('imageComposeOpacity').value=String(Math.round(opacity*100));
            field('imageComposeOpacityText').value=field('imageComposeOpacity').value+'%';
            setBackground(background?{image:background,blob:layers.background,name:layers.backgroundName}:undefined);
        }
        message(composition?'调整后点击预览，再另存版本。棋盘格表示透明。':'涂选后，原图与遮罩会一起交给编辑接口。');lock(false);
        if(!modal().open)modal().showModal();
    }
    function point(event) {const canvas=field('editImageMask'),rect=canvas.getBoundingClientRect();return {x:(event.clientX-rect.left)*canvas.width/rect.width,y:(event.clientY-rect.top)*canvas.height/rect.height};}
    function stroke(a,b) {
        const canvas=field('editImageMask'),ctx=canvas.getContext('2d');
        ctx.save();ctx.globalCompositeOperation=field('editImageTool').value==='erase'?'destination-out':'source-over';
        ctx.strokeStyle=current?.composition?'rgb(255,55,75)':'rgba(255,55,75,0.5)';ctx.fillStyle=ctx.strokeStyle;ctx.lineWidth=Number(field('editImageBrush').value);ctx.lineCap='round';ctx.lineJoin='round';
        ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
        if(a.x===b.x&&a.y===b.y){ctx.beginPath();ctx.arc(a.x,a.y,ctx.lineWidth/2,0,Math.PI*2);ctx.fill();}ctx.restore();
        if(current?.prepared)clearPreview();
    }
    async function submit() {
        if(!current||current.composition||operating||busy())return;
        const request=current,instruction=field('editImageInstruction').value.trim();
        if(!instruction){message('请先说明涂选区域需要改成什么。');return;}
        operating=true;lock(true);
        const controller=new AbortController();activeController=controller;
        try {
            await run(async parentSignal=>{
                const stop=()=>controller.abort(parentSignal.reason);
                parentSignal.addEventListener('abort',stop,{once:true});if(parentSignal.aborted)stop();
                const signal=controller.signal;
                try {
                const overlay=field('editImageMask'),selection=overlay.getContext('2d').getImageData(0,0,request.width,request.height);
                const pixels=editMaskPixels(selection,request.connection.imageProtocol),maskCanvas=document.createElement('canvas');
                maskCanvas.width=request.width;maskCanvas.height=request.height;
                const ctx=maskCanvas.getContext('2d'),data=ctx.createImageData(request.width,request.height);data.data.set(pixels.data);ctx.putImageData(data,0,0);
                const [image,mask]=await Promise.all([toBlob(field('editImageOriginal')),toBlob(maskCanvas)]);
                signal.throwIfAborted();if(disposed||request!==current)throw Error('修图窗口已变化，请重新打开。');
                const args={...request,instruction,strength:Number(field('editImageStrength').value),image,mask};
                message('等待编辑接口返回新版本…');
                try {
                    const result=await generateEdit(args,signal);signal.throwIfAborted();await onResult(result,args);signal.throwIfAborted();
                    if(!disposed && current===request) {current=undefined;pointer=last=undefined;++version;modal().close();}
                    message('新版本已保存，原图保留。');status('局部修图已生成新版本。','success');
                }
                catch(error){message(error.message);throw error;}
                }finally{parentSignal.removeEventListener('abort',stop);}
            });
        }catch(error){message(error.message);status(error.message,'warning');}
        finally{activeController=undefined;operating=false;if(!disposed)lock(false);}
    }
    function checkComposite(request) {
        if(disposed||request!==current||request.scope!==sourceContext())throw Error('当前聊天或修图窗口已变化，请重新打开本地合成。');
    }
    async function local(action) {
        if(!current?.composition||operating||busy())return;
        const request=current;
        operating=true;lock(true);
        try {checkComposite(request);await action(request);}
        catch(error){if(!disposed){message(error.message);status(error.message,'warning');}}
        finally {operating=false;if(!disposed)lock(false);}
    }
    async function previewComposition(request) {
        clearPreview();
        const mask=field('editImageMask'),output=field('imageComposeCanvas');
        const opacity=Number(field('imageComposeOpacity').value)/100;
        renderLocalComposite(field('editImageOriginal'),mask,output,{opacity,background:request.background?.image});
        const [blob,maskBlob]=await Promise.all([toBlob(output),toBlob(mask)]);
        checkComposite(request);
        request.prepared={blob,layers:{version:1,foreground:request.foreground,mask:maskBlob,opacity,width:request.width,height:request.height,
            ...(request.background?{background:request.background.blob,backgroundName:request.background.name}:{})}};
        output.hidden=false;
        previewURL=URL.createObjectURL(blob);
        field('imageComposeDownload').href=previewURL;field('imageComposeDownload').hidden=false;
        message('预览已生成。核对边缘后可另存 PNG，原图保留。');
    }
    function bind() {
        field('editImageBack').onclick=close;
        field('editImageCancel').onclick=()=>{activeController?.abort(new DOMException('已取消局部修图等待。服务端可能仍在执行，原图保留。','AbortError'));message('已停止等待。服务端可能仍在执行，原图保留。');};
        modal().addEventListener('cancel',event=>{if(operating)event.preventDefault();else discard();});
        field('editImageClear').onclick=()=>{
            if(operating)return;
            const canvas=field('editImageMask');canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
            if(current?.composition)clearPreview();
        };
        const canvas=field('editImageMask');
        canvas.addEventListener('pointerdown',event=>{if(operating||!current||pointer!==undefined)return;event.preventDefault();pointer=event.pointerId;canvas.setPointerCapture?.(pointer);last=point(event);stroke(last,last);});
        canvas.addEventListener('pointermove',event=>{if(operating||event.pointerId!==pointer||!last)return;event.preventDefault();const next=point(event);stroke(last,next);last=next;});
        for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,event=>{if(event.pointerId===pointer){pointer=undefined;last=undefined;}});
        field('editImageMake').onclick=()=>void submit();
        field('imageComposeBackground').onchange=event=>{
            const blob=event.target.files?.[0];event.target.value='';
            if(!blob)return;
            return local(async request=>{
                const image=await decodeLayer(blob,'背景图');checkComposite(request);
                clearPreview();setBackground({blob,image,name:blob.name});
                message('背景已就绪，请预览合成。');
            });
        };
        field('imageComposeClearBackground').onclick=()=>local(()=>{clearPreview();setBackground();message('已移除背景，请重新预览。');});
        field('imageComposeOpacity').oninput=()=>{field('imageComposeOpacityText').value=field('imageComposeOpacity').value+'%';clearPreview();};
        field('imageComposePreview').onclick=()=>local(previewComposition);
        field('imageComposeSave').onclick=()=>local(async request=>{
            if(!request.prepared||typeof onComposite!=='function')return;
            await onComposite(request.row,request.prepared);
            if(!disposed&&request===current){discard();modal().close();}
            status('本地合成已另存新版本，原图和图层保留。','success');
        });
    }
    return {bind,open,openComposite:row=>open(row,{},true),close,submit,dispose(){disposed=true;discard();activeController?.abort('dispose');modal()?.close?.();}};
}
