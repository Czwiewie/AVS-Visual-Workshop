import {suggestComfyMappings} from './comfy-mapping.js';
import {naiBaseImageSupport} from './nai-base-image.js';
import {resolveNaiConnection,imageConnectionBindingKey} from './nai-relay.js';
import {createComfyImageUploadView} from './comfy-image-upload-view.js';
import {previewComfyMappingSelection,applyComfyMappingSelection,undoComfyMappingSelection} from './comfy-mapping-assistant.js';

const TOOL_STYLE=`.studio-provider-tools{box-sizing:border-box;position:fixed;inset:0;margin:var(--avs-visible-top,0px) auto auto;top:12px;width:min(620px,calc(100vw - 20px));max-height:calc(var(--avs-visible-height,100dvh) - 24px);padding:0;border:1px solid var(--avs-theme-line,#cde1ee);border-radius:12px;background:var(--avs-theme-surface,#fff);color:var(--avs-theme-text,#294c65);font:400 13px/1.65 "AVS UI Sans",system-ui,sans-serif;overflow:auto;overscroll-behavior:contain}.studio-provider-tools::backdrop{background:var(--avs-theme-backdrop,#122a4266)}.studio-provider-tools>*{box-sizing:border-box}.studio-provider-tools header{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid var(--avs-theme-line,#dae9f2)}.studio-provider-tools h2{margin:0;font-size:16px;font-weight:500}.studio-provider-tools .provider-body{padding:14px;display:grid;gap:12px}.studio-provider-tools p{margin:0;font-size:12px;line-height:1.7;color:var(--avs-theme-muted,#638095);white-space:pre-wrap;overflow-wrap:anywhere}.studio-provider-tools label{display:grid;gap:5px;font-size:12px}.studio-provider-tools button,.studio-provider-tools select,.studio-provider-tools input{box-sizing:border-box;min-width:0;max-width:100%;min-height:44px;padding:8px 10px;border:1px solid var(--avs-theme-line,#cde1ee);border-radius:6px;background:var(--avs-theme-input,#fff);color:inherit;font:inherit}.studio-provider-tools button{cursor:pointer;touch-action:manipulation}.studio-provider-tools button:active{transform:translateY(1px)}.studio-provider-tools :is(button,input,select):focus-visible{outline:2px solid var(--avs-theme-accent,#189bce);outline-offset:2px}.studio-provider-tools button:disabled{opacity:.5;cursor:default}.studio-provider-tools .studio-primary{background:var(--avs-theme-primary,#158dbd);color:var(--avs-theme-on-primary,#fff);border-color:var(--avs-theme-primary,#158dbd)}.studio-provider-tools .provider-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.studio-provider-tools .provider-preview{max-width:100%;max-height:280px;object-fit:contain;justify-self:center;background:var(--avs-theme-soft,#edf6fb)}.studio-provider-tools .provider-check{display:flex;align-items:flex-start;gap:8px}.studio-provider-tools .provider-check input{width:20px;min-height:20px;flex:none}.studio-provider-tools [hidden]{display:none!important}@media(prefers-reduced-motion:reduce){:root:not([data-avs-workshop-motion=full]) .studio-provider-tools button:active{transform:none}}`;

/** Detached shared tools window. It prepares data only; image generation remains
 * with the creator's normal prompt-review flow. Uploads require an explicit click. */
export function createProviderToolsView({host,workflow=()=>undefined,setWorkflow=async()=>{},connection=()=>({}),onBaseImage=async()=>{},onComfyImageApplied,requestMappingSuggestions,onError=()=>{}}={}) {
    const {document,URL,Image}=host;
    const dialog=document.createElement('dialog'),style=document.createElement('style');
    style.textContent=TOOL_STYLE+'\n.studio-provider-tools .provider-image-upload[open]>*:not(summary){margin-top:10px}.studio-provider-tools .provider-image-upload{border-top:1px solid var(--avs-theme-line,#dce9f2);padding-top:10px}';document.head.append(style);
    dialog.className='studio-library-window studio-provider-tools';dialog.setAttribute('aria-labelledby','avs-provider-tools-title');
    const node=(tag,text,cls)=>{const element=document.createElement(tag);if(text!==undefined)element.textContent=text;if(cls)element.className=cls;return element;};
    const header=node('header'),title=node('h2');title.id='avs-provider-tools-title';
    const back=node('button','返回');back.type='button';header.append(title,back);
    const body=node('div',undefined,'provider-body'),status=node('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    dialog.append(header,body);document.body.append(dialog);
    let disposed=false,busy=false,epoch=0,baseImage,baseSize,previewUrl,activeTab,comfyImages,mappingController,mappingUndoReceipt,mappingUiSync=()=>{};
    let strengthValue='0.6',noiseValue='0',relayConfirmed=false,baseBinding='';
    const message=(text,error=false)=>{status.textContent=text;status.dataset.error=error?'true':'false';};
    const report=error=>{message(error?.message||String(error),true);try{onError(error);}catch{}};
    const finish=()=>{if(busy)return;epoch++;comfyImages?.hide();dialog.close();};
    back.onclick=finish;
    dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();else epoch++;});
    dialog.addEventListener('close',()=>comfyImages?.hide());
    function addLabel(text,input){const label=node('label',text);label.append(input);body.append(label);return label;}
    function select(candidates,current,blank) {
        const field=node('select');
        if(blank!==undefined){const option=node('option',blank);option.value='';field.append(option);}
        for(const candidate of candidates){const option=node('option',candidate.label+(candidate.suggested?' · 辅助建议':''));option.value=candidate.id;field.append(option);}
        if([...field.options].some(option=>option.value===current))field.value=current;
        return field;
    }
    function lock(value){busy=value;back.disabled=value;for(const element of body.querySelectorAll('button,input,select'))element.disabled=value;if(!value){mappingUiSync();comfyImages?.sync?.();}}
    function renderComfy() {
        title.textContent='检查工作流绑定位置';
        const current=workflow();let reviewedSource=JSON.stringify(current);
        let proposal;
        try{proposal=suggestComfyMappings(current);}catch(error){body.append(node('p','先在连接设置中导入工作流，再检查提示词和图片放在哪里。'),status);report(error);return;}
        body.append(node('p',proposal.note),node('p','共 '+Object.keys(current.graph).length+' 个节点。自定义节点和连接完整保留。这里只调整输入、输出位置。'));
        const fields={},helps={},definitions=[['positive','正面提示词放在哪里','请明确选择正面提示词位置'],['negative','负面提示词放在哪里','沿用工作流，不改负面词'],['seed','随机种子放在哪里','沿用工作流种子'],['output','从哪个节点取图片','自动查找图片输出'],['image','参考图片放在哪里','这次不绑定参考图片']];
        const diff=node('pre');diff.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px';diff.dataset.field='comfy-mapping-diff';
        const selection=()=>Object.fromEntries(Object.entries(fields).map(([kind,field])=>[kind,field.value]));
        const updateDiff=()=>{try{const preview=previewComfyMappingSelection(workflow(),proposal,selection());diff.textContent=preview.changes.length?'即将改变的绑定：\n'+preview.changes.map(row=>({positive:'正面',negative:'负面',seed:'种子',output:'回图',image:'图片'})[row.kind]+'：'+JSON.stringify(row.before)+' → '+JSON.stringify(row.after)).join('\n'):'当前没有绑定变化。';}catch(error){diff.textContent=error.message;}};
        for(const [kind,label,blank]of definitions) {
            const selected=kind==='image'&&current.imageBinding?JSON.stringify([current.imageBinding.node,current.imageBinding.key]):current[kind]||'';
            const field=select(proposal.candidates[kind],selected,blank);field.dataset.mappingKind=kind;fields[kind]=field;addLabel(label,field);
            const help=node('p');helps[kind]=help;const update=()=>{const candidate=proposal.candidates[kind].find(candidate=>candidate.id===field.value);help.textContent=candidate?[candidate.reason,candidate.suggestionReason].filter(Boolean).join(' · '):'';updateDiff();};field.onchange=update;update();body.append(help);
        }
        const refill=(preserve=false)=>{const live=workflow();for(const [kind,,blank]of definitions){const value=preserve?fields[kind].value:kind==='image'&&live.imageBinding?JSON.stringify([live.imageBinding.node,live.imageBinding.key]):live[kind]||'',replacement=select(proposal.candidates[kind],value,blank);fields[kind].replaceChildren(...Array.from(replacement.options));fields[kind].value=value&&proposal.candidates[kind].some(row=>row.id===value)?value:'';fields[kind].onchange();}updateDiff();};
        const suggest=node('button','AI辅助识别绑定位置（可选）'),stopSuggestion=node('button','停止分析'),assistantNote=node('p');suggest.type=stopSuggestion.type='button';suggest.dataset.action='suggest-mapping';stopSuggestion.dataset.action='stop-mapping-suggestion';stopSuggestion.hidden=true;
        assistantNote.textContent='只有点击才调用提示词API。只发送节点类型、输入类型与连接结构，不发送提示词原文、文件名或模型选项值。AI只排序和标注候选，核对后才采用。';body.append(suggest,stopSuggestion,assistantNote,diff);
        body.append(node('p','上方图片映射只记录位置。需要传原图时，展开下方“上传图片到已有图像节点”；不会直接提交生图。'));
        const apply=node('button','确认这些位置','studio-primary');apply.type='button';apply.dataset.action='confirm-mapping';
        const undo=node('button','撤销上次绑定修改');undo.type='button';undo.dataset.action='undo-mapping';
        mappingUiSync=()=>{suggest.disabled=busy||typeof requestMappingSuggestions!=='function';stopSuggestion.hidden=!mappingController;stopSuggestion.disabled=!mappingController;undo.disabled=busy||!mappingUndoReceipt;};mappingUiSync();
        suggest.onclick=async()=>{if(busy||disposed)return;const token=epoch;if(typeof requestMappingSuggestions!=='function'){message('当前没有接入AI绑定建议，仍可手动核对并应用。',true);return;}if(reviewedSource!==JSON.stringify(workflow())){report(Error('工作流已经改变，请重新打开工具。'));return;}mappingController=new AbortController();lock(true);stopSuggestion.hidden=false;stopSuggestion.disabled=false;message('正在分析节点连接；原工作流和图片原文没有发送。');
            try{const result=await requestMappingSuggestions(structuredClone(workflow()),mappingController.signal);if(disposed||token!==epoch)return;if(reviewedSource!==JSON.stringify(workflow()))throw Error('工作流已经改变，旧AI建议未采用。请重新打开工具。');const next=result?.proposal??result;if(next?.sourceSignature!==suggestComfyMappings(workflow()).sourceSignature||!next?.candidates)throw Error('AI建议不属于当前工作流，原绑定没有改变。');proposal=next;refill(true);const uncertain=proposal.assistant?.uncertain??result?.uncertain??[];assistantNote.textContent='AI仅标注候选，未自动更改下拉选择或保存。'+(uncertain.length?' 待核对：'+uncertain.map(row=>row.kind+'：'+row.reason).join('；'):'')+((proposal.ignored??[]).length?' 无效建议已忽略：'+proposal.ignored.join('；'):'');message('建议已读取。请明确选择位置，查看差异，再确认。');}
            catch(error){if(!disposed&&token===epoch){if(mappingController?.signal.aborted)message('AI辅助识别已停止，原绑定和手动选择保留。');else report(error);}}finally{mappingController=undefined;if(!disposed)lock(false);}
        };stopSuggestion.onclick=()=>mappingController?.abort('user');
        apply.onclick=async()=>{
            if(busy||disposed)return;
            const nextSelection=Object.fromEntries(Object.entries(fields).map(([kind,field])=>[kind,field.value]));
            lock(true);
            try{if(reviewedSource!==JSON.stringify(workflow()))throw Error('工作流已经改变，请重新查看映射建议。');const result=applyComfyMappingSelection(workflow(),proposal,nextSelection,{confirmed:true});mappingUndoReceipt=result.receipt;await setWorkflow(result.workflow);if(!disposed){reviewedSource=JSON.stringify(workflow());proposal=suggestComfyMappings(workflow());refill(false);message('已保存绑定位置。原有节点和连接保持完整。');}}
            catch(error){if(!disposed)report(error);}
            finally{if(!disposed)lock(false);}
        };
        undo.onclick=async()=>{if(busy||disposed||!mappingUndoReceipt)return;lock(true);try{const next=undoComfyMappingSelection(workflow(),mappingUndoReceipt);await setWorkflow(next);mappingUndoReceipt=undefined;reviewedSource=JSON.stringify(workflow());proposal=suggestComfyMappings(workflow());refill(false);message('上次绑定已撤销；其它节点内容没有改动。');}catch(error){if(!disposed)report(error);}finally{if(!disposed)lock(false);}};
        body.append(status,apply,undo);updateDiff();message('核对下拉选项，确认后才保存。');
        comfyImages??=createComfyImageUploadView({host,workflow,connection,setWorkflow,onApplied:onComfyImageApplied,onError,setBusy:lock});comfyImages.mount(body);
    }
    async function decodeBase(file,token,preview) {
        if(!file||file.type!=='image/png'||!file.size||file.size>32*1024*1024)throw Error('请选择不超过 32 MiB 的 PNG 底图。');
        const url=URL.createObjectURL(file),image=new Image();
        try {
            image.src=url;await image.decode();
            if(disposed||token!==epoch){URL.revokeObjectURL(url);return;}
            const width=image.naturalWidth,height=image.naturalHeight;
            if(width<64||height<64||width>2048||height>2048||width%64||height%64||width*height>3145728)throw Error('底图宽高须为 64 的倍数，单边不超过 2048，总像素不超过 3,145,728。请先裁剪或缩放。');
            if(previewUrl)URL.revokeObjectURL(previewUrl);
            previewUrl=url;baseImage=file;baseSize={width,height};preview.src=url;preview.hidden=false;
            message('已读取底图：'+width+' × '+height+'。本次画幅将使用这个尺寸。');
        } catch(error){URL.revokeObjectURL(url);throw error;}
    }
    function renderNai() {
        title.textContent='使用底图整体重绘';
        const resolved=resolveNaiConnection(connection()),binding=imageConnectionBindingKey(resolved.imageBase||resolved.naiBase,resolved.naiModel||resolved.imageModel);
        if(binding!==baseBinding){relayConfirmed=false;baseBinding=binding;}
        const support=naiBaseImageSupport(resolved),isNai=resolved.imageProtocol==='nai',relay=isNai&&resolved.imageProvider!=='official';
        const available=naiBaseImageSupport({...resolved,naiBaseImageSupported:true}).supported;
        body.append(node('p','上传一张底图，再用本次提示词重新绘制整张画面。原图保留；改动越大，越可能偏离原图。应用后仍要查看提示词并确认。'));
        const file=node('input');file.type='file';file.accept='image/png';file.dataset.field='base-image';addLabel('底图（PNG）',file);
        const preview=node('img',undefined,'provider-preview');preview.alt='选中的底图预览';preview.hidden=!previewUrl;if(previewUrl)preview.src=previewUrl;body.append(preview);
        const grid=node('div',undefined,'provider-grid');
        const strength=node('input');strength.type='number';strength.min='0';strength.max='1';strength.step='0.05';strength.value=strengthValue;strength.dataset.field='base-strength';
        const noise=node('input');noise.type='number';noise.min='0';noise.max='1';noise.step='0.05';noise.value=noiseValue;noise.dataset.field='base-noise';
        for(const [labelText,input]of [['重绘强度（0～1）',strength],['底图噪声（0～1）',noise]]){const label=node('label',labelText);label.append(input);grid.append(label);}body.append(grid);
        strength.oninput=()=>{strengthValue=strength.value;};noise.oninput=()=>{noiseValue=noise.value;};
        body.append(node('p','强度低：更接近原图。强度高：更接近新要求。噪声越高，越容易重做原有细节。'));
        const confirmRow=node('label',undefined,'provider-check'),relayCheck=node('input');relayCheck.type='checkbox';relayCheck.checked=relayConfirmed||resolved.naiBaseImageSupported===true;relayCheck.dataset.field='relay-confirmed';
        confirmRow.append(relayCheck,node('span','我已按服务商说明确认：当前中转支持 NovelAI img2img 底图参数。'));confirmRow.hidden=!relay;body.append(confirmRow);
        const apply=node('button','应用底图，继续创作','studio-primary');apply.type='button';apply.dataset.action='apply-base-image';
        const enabled=()=>{apply.disabled=!available||relay&&!relayCheck.checked;};relayCheck.onchange=()=>{relayConfirmed=relayCheck.checked;enabled();};enabled();
        file.onchange=async()=>{const token=++epoch;try{await decodeBase(file.files?.[0],token,preview);}catch(error){if(!disposed&&token===epoch)report(error);}};
        apply.onclick=async()=>{
            if(busy||disposed)return;
            if(!baseImage||!baseSize){message('请先选择底图。',true);return;}
            const amount=Number(strength.value),grain=Number(noise.value);
            if(!strength.value||!noise.value||!Number.isFinite(amount)||!Number.isFinite(grain)||amount<0||amount>1||grain<0||grain>1){message('重绘强度和噪声都须为 0～1。',true);return;}
            const live=resolveNaiConnection(connection()),liveBinding=imageConnectionBindingKey(live.imageBase||live.naiBase,live.naiModel||live.imageModel);
            if(liveBinding!==binding||live.imageProtocol!=='nai'){message('生图连接已经改变，请重新打开底图窗口。原图仍然保留。',true);return;}
            if(relay&&!relayCheck.checked){message('请先确认当前中转支持底图参数。',true);return;}
            lock(true);
            try{await onBaseImage({image:baseImage,...baseSize,strength:amount,noise:grain,relayConfirmed:relay&&relayCheck.checked,connectionBinding:binding});if(!disposed){message('底图已应用。请回到创作页，继续编写并查看提示词。');dialog.close();}}
            catch(error){if(!disposed)report(error);}
            finally{if(!disposed){lock(false);enabled();}}
        };
        body.append(status,apply);
        message(support.supported?(baseSize?'底图已保留：'+baseSize.width+' × '+baseSize.height+'。':'选择底图后应用，不会立即生成。'):support.reason,!isNai);
    }
    function open({tab='comfy'}={}) {
        if(disposed)throw Error('工具窗口已关闭。');
        if(busy)throw Error('正在保存当前设置，请稍后再打开。');
        epoch++;activeTab=tab;comfyImages?.hide();mappingUiSync=()=>{};body.replaceChildren();
        if(tab==='nai')renderNai();else renderComfy();
        if(!dialog.open)dialog.showModal();
        back.focus?.();
    }
    return {open,close:finish,get tab(){return activeTab;},dispose(){disposed=true;epoch++;mappingController?.abort('disposed');comfyImages?.dispose();if(previewUrl)URL.revokeObjectURL(previewUrl);dialog.close();dialog.remove();style.remove();}};
}
