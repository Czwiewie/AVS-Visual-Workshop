import {cropObservationRegions} from './observation-images.js';

/** Two user-triggered observation steps. Region boxes are not borrowing or edit masks. */
export function createPoseObservationView(host,{analyze,refine,onAdopt,status=()=>{},uniqueId=()=>host.crypto?.randomUUID?.()??Date.now()+'-'+Math.random().toString(16).slice(2)}={}){
    const {document}=host;let dialog,images=[],target={},result,regions=[],userEdits={},activeImage='',controller,epoch=0,attempted=false,adopt=onAdopt,drag;
    const decoded=new Map(),urls=new Set();
    const q=selector=>dialog.querySelector(selector);
    const node=(tag,text)=>{const element=document.createElement(tag);if(text!==undefined)element.textContent=text;return element;};
    const say=(text,kind='info')=>{if(dialog)q('[data-pose-status]').textContent=text;status(text,kind);};
    const selected=()=>images.find(image=>image.id===activeImage);
    function clearSources(){for(const url of urls)host.URL.revokeObjectURL(url);urls.clear();decoded.clear();}
    function cancel(){epoch++;controller?.abort('user');controller=undefined;drag=undefined;availability();}
    function availability(){if(!dialog)return;const busy=!!controller;q('[data-pose-whole]').disabled=busy||!images.length;q('[data-pose-detail]').disabled=busy||!result||attempted||result.refinementCount>0||!regions.length;q('[data-pose-files]').disabled=busy;q('[data-pose-adopt]').disabled=busy||!result;q('[data-pose-download]').disabled=!result;}
    async function imageElement(image){
        if(decoded.has(image.id))return decoded.get(image.id);
        const element=new host.Image();let url=image.url;if(image.blob instanceof Blob){url=host.URL.createObjectURL(image.blob);urls.add(url);}element.src=url;await element.decode();decoded.set(image.id,element);return element;
    }
    async function paint(){
        if(!dialog||!selected())return;const token=epoch,image=await imageElement(selected());if(token!==epoch)return;
        const canvas=q('[data-pose-canvas]'),scale=Math.min(1,1100/Math.max(image.naturalWidth,image.naturalHeight));canvas.width=Math.max(1,Math.round(image.naturalWidth*scale));canvas.height=Math.max(1,Math.round(image.naturalHeight*scale));
        const context=canvas.getContext('2d');context.clearRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);context.lineWidth=Math.max(2,canvas.width/350);context.font=Math.max(14,canvas.width/45)+'px sans-serif';
        const shown=[...regions.filter(region=>region.imageId===activeImage),...(drag?[{region:drag.rect,label:'新区域'}]:[])];
        for(const [index,row]of shown.entries()){const [l,t,r,b]=row.region;context.strokeStyle='#087bb1';context.fillStyle='rgba(0,155,224,.08)';context.fillRect(l/1000*canvas.width,t/1000*canvas.height,(r-l)/1000*canvas.width,(b-t)/1000*canvas.height);context.strokeRect(l/1000*canvas.width,t/1000*canvas.height,(r-l)/1000*canvas.width,(b-t)/1000*canvas.height);context.fillStyle='#073c59';context.fillText(String(index+1),l/1000*canvas.width+5,t/1000*canvas.height+22);}
    }
    function renderRegions(){
        const root=q('[data-pose-regions]');root.replaceChildren();
        for(const [index,region]of regions.entries()){
            const row=node('div');row.className='studio-row';const label=node('span',(index+1)+' · '+(region.label||'自选区域')+' · '+region.imageId),remove=node('button','移除');remove.type='button';remove.onclick=()=>{if(controller)return;regions=regions.filter(item=>item.id!==region.id);renderRegions();void paint();availability();};row.append(label,remove);root.append(row);
        }
        if(!regions.length)root.append(node('p','先框选一个区域，或点击下方建议区域。最多选4个。'));
    }
    function chooseRegion(candidate){if(controller||attempted)return;if(regions.some(region=>region.id===candidate.id))return;if(regions.length>=4){say('一次最多复核4个区域。');return;}regions.push({id:candidate.id,imageId:candidate.imageId,region:[...candidate.region],label:candidate.label});activeImage=candidate.imageId;q('[data-pose-image]').value=activeImage;renderRegions();void paint();availability();}
    function renderResult(){
        const root=q('[data-pose-result]');root.replaceChildren();const suggestions=q('[data-pose-suggestions]');suggestions.replaceChildren();if(!result)return;
        const label=node('label','姿势要点（可修改，仅用于本次采用）'),summary=node('textarea');summary.rows=3;summary.value=userEdits.summary??result.summary;summary.oninput=()=>{userEdits.summary=summary.value;};label.append(summary);root.append(label);
        for(const person of result.subjects){
            const row=node('label',person.label),area=node('textarea');area.rows=3;area.value=userEdits.subjects?.[person.id]??person.pose;area.oninput=()=>{(userEdits.subjects??={})[person.id]=area.value;};row.append(area);root.append(row);
            const evidence=node('p',person.evidence.map(item=>item.imageId+'：'+item.detail).join('；')+(person.uncertainty?'\n看不清：'+person.uncertainty:''));evidence.className='studio-note';root.append(evidence);
        }
        for(const [index,contact]of result.contacts.entries()){
            const row=node('label','接触与空间 '+(index+1)),area=node('textarea');area.rows=2;area.value=userEdits.contacts?.[index]??contact.description;area.oninput=()=>{(userEdits.contacts??={})[index]=area.value;};row.append(area);root.append(row);
        }
        if(result.uncertainties.length){const unknown=node('p','未确定：'+result.uncertainties.join('；'));unknown.className='studio-note';root.append(unknown);}
        for(const candidate of result.detailCandidates){const button=node('button','选择建议区域：'+candidate.label);button.type='button';button.disabled=attempted||result.refinementCount>0;button.onclick=()=>chooseRegion(candidate);suggestions.append(button,node('p',candidate.reason));}
        if(result.findings?.length){
            const review=node('details'),title=node('summary','查看局部复核前后');review.append(title);
            for(const finding of result.findings){const line=node('p',(finding.status==='unclear'?'看不清':finding.status==='corrected'?'已修正':'已核对')+' · '+finding.regionId+'\n原观察：'+(finding.before||'未确认')+'\n复核后：'+finding.after+'\n证据：'+finding.evidence.map(item=>item.detail).join('；'));review.append(line);}root.append(review);
        }
        const details=node('details'),heading=node('summary','查看位置与原图证据'),raw=node('pre',JSON.stringify(result,null,2));raw.style.whiteSpace='pre-wrap';raw.style.overflowWrap='anywhere';details.append(heading,raw);root.append(details);
        const userNote=node('p','手动修改与像素观察分开保存。局部复核会保留你的手改，不会把手改当成图片事实。');userNote.className='studio-note';root.append(userNote);
    }
    async function renderImages(){
        const selector=q('[data-pose-image]');selector.replaceChildren();for(const [index,image]of images.entries()){const option=node('option',image.name||'原图 '+(index+1));option.value=image.id;selector.append(option);}if(!images.some(image=>image.id===activeImage))activeImage=images[0]?.id??'';selector.value=activeImage;
        q('[data-pose-target]').textContent=target.name?'观察目标：'+target.name:'观察结果只用于本次采用，不自动改写人物档案。';
        if(images.length)await paint();else{const canvas=q('[data-pose-canvas]');canvas.width=1;canvas.height=1;}renderRegions();renderResult();availability();
    }
    async function execute(kind){
        if(controller)return;const token=++epoch;controller=new AbortController();availability();
        try{
            const sourceImages=images.map(image=>({id:image.id,...(image.blob?{blob:image.blob}:{url:image.url})}));let next;
            if(kind==='whole'){
                if(typeof analyze!=='function')throw Error('全图观察连接尚未接入。');say('正在看完整原图；这一步不会生图。');
                next=await analyze({images:sourceImages,target},controller.signal);
                if(token!==epoch)return;result=next;attempted=false;
            }else{
                if(typeof refine!=='function')throw Error('局部复核连接尚未接入。');
                const observation=result,selectedRegions=structuredClone(regions);say('正在从原图裁切局部，再连同全图复核。');
                const details=await cropObservationRegions(host,sourceImages,selectedRegions,{signal:controller.signal});
                controller.signal.throwIfAborted();attempted=true;
                next=await refine({observation,images:sourceImages,regions:selectedRegions,details},controller.signal);
                if(token!==epoch)return;result=next;
            }
            if(token!==epoch)return;renderResult();renderRegions();void paint();say(kind==='whole'?'全图观察已完成。可按需选区，再追加一次局部复核。':'局部复核已完成。请核对观察与手改后再采用。');
        }catch(error){if(token!==epoch)return;if(kind==='detail'&&!error.poseRefinementAttempted)attempted=false;say(error.message,'warning');}
        finally{if(token===epoch){controller=undefined;availability();}}
    }
    function adoption(){return {observation:structuredClone(result),userEdits:structuredClone(userEdits),selectedRegions:structuredClone(regions),target:structuredClone(target)};}
    function ensure(){
        if(dialog)return;dialog=node('dialog');dialog.className='studio-prompt-review studio-pose-observation';dialog.setAttribute('aria-label','姿势观察与局部复核');
        dialog.innerHTML='<header><div><h2>姿势观察与局部复核</h2><p>先看全图，再按需框选细节。每份观察最多追加一次局部复核。</p></div><button type="button" data-pose-close aria-label="关闭">×</button></header><div class="studio-review-scroll studio-stack"><p data-pose-target class="studio-note"></p><label>添加原图（可选多张）<input type="file" accept="image/png,image/jpeg,image/webp,image/avif" multiple data-pose-files></label><label>查看原图<select data-pose-image></select></label><label>操作方式<select data-pose-mode><option value="browse">浏览与滚动</option><option value="select">框选复核区域</option></select></label><p class="studio-note">框只用于放大复核，不是借鉴涂抹，也不是修图遮罩。放大不会补出原图没有的细节。</p><div style="overflow:auto;max-height:52vh;border:1px solid var(--studio-line,#b8d2df);border-radius:8px"><canvas data-pose-canvas aria-label="原图及局部复核框" style="display:block;width:100%;height:auto;touch-action:auto"></canvas></div><div data-pose-regions class="studio-stack"></div><div class="studio-row"><button type="button" class="studio-primary" data-pose-whole>读取全图姿势 · 不生图</button><button type="button" data-pose-detail>复核所选局部 · 最多一次</button></div><div data-pose-suggestions class="studio-stack"></div><div data-pose-result class="studio-stack"></div></div><p data-pose-status class="studio-review-error" role="status"></p><footer><button type="button" data-pose-download>导出观察结果</button><button type="button" class="studio-primary" data-pose-adopt>采用到本次创作</button></footer>';
        document.body.append(dialog);q('[data-pose-close]').onclick=()=>{cancel();dialog.close();};dialog.addEventListener('cancel',event=>{event.preventDefault();cancel();dialog.close();});
        q('[data-pose-whole]').onclick=()=>execute('whole');q('[data-pose-detail]').onclick=()=>execute('detail');
        q('[data-pose-image]').onchange=()=>{activeImage=q('[data-pose-image]').value;void paint().catch(error=>say(error.message,'warning'));};
        q('[data-pose-mode]').onchange=()=>{q('[data-pose-canvas]').style.touchAction=q('[data-pose-mode]').value==='select'?'none':'auto';};
        q('[data-pose-files]').onchange=async event=>{
            try{const files=[...(event.target.files??[])];if(!files.length)return;if(files.length>6||files.some(file=>file.size>16*1024*1024||!/^image\/(?:png|jpeg|webp|avif)$/i.test(file.type)))throw Error('请选择1—6张原图，每张不超过16MiB。');cancel();clearSources();images=files.map(file=>({id:'pose-image-'+uniqueId(),blob:file,name:file.name}));target={};result=undefined;regions=[];userEdits={};attempted=false;await renderImages();say('原图已保留在当前窗口，点击读取全图开始。');}catch(error){say(error.message,'warning');}finally{event.target.value='';}
        };
        const canvas=q('[data-pose-canvas]'),point=event=>{const box=canvas.getBoundingClientRect();return [Math.max(0,Math.min(1000,(event.clientX-box.left)/box.width*1000)),Math.max(0,Math.min(1000,(event.clientY-box.top)/box.height*1000))];};
        canvas.onpointerdown=event=>{if(controller||attempted||!selected()||q('[data-pose-mode]').value!=='select')return;if(regions.length>=4){say('一次最多复核4个区域。');return;}event.preventDefault();const p=point(event);drag={pointerId:event.pointerId,start:p,rect:[...p,...p]};canvas.setPointerCapture?.(event.pointerId);};
        canvas.onpointermove=event=>{if(drag?.pointerId!==event.pointerId)return;event.preventDefault();const p=point(event);drag.rect=[Math.min(drag.start[0],p[0]),Math.min(drag.start[1],p[1]),Math.max(drag.start[0],p[0]),Math.max(drag.start[1],p[1])];void paint();};
        canvas.onpointerup=event=>{if(drag?.pointerId!==event.pointerId)return;const rect=drag.rect;drag=undefined;if(rect[2]-rect[0]>=3&&rect[3]-rect[1]>=3)regions.push({id:'user-region-'+uniqueId(),imageId:activeImage,region:rect.map(Math.round),label:'手动框选'});renderRegions();void paint();availability();};
        canvas.onpointercancel=()=>{drag=undefined;void paint();};
        q('[data-pose-adopt]').onclick=async()=>{if(!result||controller)return;try{if(typeof adopt!=='function')throw Error('当前没有指定采用位置。可以先导出观察结果。');await adopt(adoption());dialog.close();say('已交给当前创作采用，正式档案没有自动改写。');}catch(error){say(error.message,'warning');}};
        q('[data-pose-download]').onclick=()=>{if(!result)return;const blob=new Blob([JSON.stringify({format:'avs-pose-observation',version:1,...adoption()},null,2)],{type:'application/json'}),url=host.URL.createObjectURL(blob),link=node('a');link.href=url;link.download='AVS_Pose_Observation.json';link.click();host.setTimeout(()=>host.URL.revokeObjectURL(url),1000);};
    }
    return {async open(options={}){ensure();if(options.images){cancel();clearSources();images=options.images.map(image=>({...image}));target=structuredClone(options.target??{});result=undefined;regions=[];userEdits={};attempted=false;}if(options.onAdopt)adopt=options.onAdopt;await renderImages();if(!dialog.open)dialog.showModal();},
        current:()=>result?adoption():undefined,dispose(){cancel();clearSources();dialog?.remove();dialog=undefined;}};
}
