import {PORTRAIT_FIELDS,PORTRAIT_REFERENCE_TYPES,PORTRAIT_PLAN_FIELDS,portraitDraftKey,portraitDesign,portraitPlanValues,editPortraitPlan,referenceSignature} from './portrait-project.js';
import {createReferenceSelector} from './reference-selection.js';
import {studioIcon} from './studio-icons.js';

export function portraitWorkbenchMarkup(){
    return `<div class="studio-stack" data-field="portraitWorkbench">
      <p class="studio-note">参考图和套装均可跳过。选好角色后可直接分析提示词，浏览后确认生成。</p>
      <div class="studio-grid"><label>拍摄造型<select data-field="portraitOutfit" data-lock><option value="">当前穿搭</option><option value="design">按参考与要求设计</option></select></label>
      <label>画面方向<select data-field="portraitAspect" data-lock><option value="portrait">竖向</option><option value="landscape">横向</option><option value="square">正方形</option></select></label></div>
      <p data-field="portraitWardrobeStatus" class="studio-note"></p>
      <details class="studio-card"><summary>分项编辑镜头、姿势、光影与造型</summary><div class="studio-stack">${Object.entries(PORTRAIT_FIELDS).map(([key,label])=>`<label>${label}<textarea rows="2" data-portrait-design="${key}" data-lock placeholder="填写的内容优先保留；留空由 AI 设计"></textarea></label>`).join('')}</div></details>
      <h4>参考图片 · 每项可多张</h4>
      <div class="studio-reference-entries">${Object.entries(PORTRAIT_REFERENCE_TYPES).map(([key,label])=>`<label class="studio-reference-entry">${studioIcon(key)}<strong>${label}</strong><span>添加图片 · 可多张</span><input type="file" accept="image/png,image/jpeg,image/webp,image/avif" multiple data-portrait-upload="${key}" aria-label="${label}参考图片，可多张" data-lock></label>`).join('')}</div>
      <details class="studio-reference-help"><summary>参考图用法与容量</summary><p class="studio-note">同图可复用到多个分类；综合入口可自由指定任意内容、整体场景或人物替换。涂选只用于提取，不修改原图或角色档案。最多 24 个参考任务、总原图 96 MiB，单图 16 MiB。</p></details>
      <div class="studio-stack" data-field="portraitReferences"></div>
      <button type="button" class="studio-primary" data-field="portraitAnalyze" data-lock>分析并预览提示词 · 不生图</button>
      <p class="studio-note" data-field="portraitAnalysisStatus" role="status"></p>
      <div class="studio-stack" data-field="portraitPreview" hidden>
        <p class="studio-note" data-field="portraitSummary"></p><pre class="studio-prompt-view" data-field="portraitAdopted"></pre>
        <details class="studio-card"><summary>编辑提示词方案 · 修改后更新发送预览</summary><div class="studio-stack" data-field="portraitPlanEditor"></div></details>
        <button type="button" data-field="portraitRecompile" data-lock>更新最终发送预览 · 不生图</button>
        <button type="button" data-field="portraitRestorePlan" data-lock>恢复本轮 AI 方案 · 清除手动修改</button>
        <label>最终发送的提示词<textarea rows="12" readonly data-field="portraitWirePreview"></textarea></label>
        <p class="studio-note">参考图片供视觉提示词 API 分析，本流程不把它们自动发送到生图 API。已选画风原图仍按画风设置发送；具体采用情况见此预览。ComfyUI 实际画幅由工作流决定。</p>
      </div></div>`;
}

export function createPortraitView({host,field,library,scope,person,busy,run,uniqueId,readWardrobe,onAnalyze,onPrepare,onGenerate,environmentKey,status,selectionEditor}) {
    const {document,Option}=host,selector=selectionEditor??createReferenceSelector(host);let current,epoch=0;
    const wrapper=()=>field('portraitWorkbench');
    const valid=t=>!!t&&t===current&&t.scope===scope()&&t.id===person();
    const ready=t=>{try{return valid(t)&&t.prepared?.revision===t.draft.revision&&t.prepared.environment===environmentKey();}catch{return false;}};
    function availability(){if(field('posterMake'))field('posterMake').disabled=!!busy()||!ready(current);}
    function save(t){
        t.saveRequested=true;if(t.saving)return t.write;t.saving=true;
        t.write=t.write.catch(()=>{}).then(async()=>{
            while(t.saveRequested){t.saveRequested=false;
                const record={draft:structuredClone(t.draft),assets:[...t.assets].map(([id,blob])=>({id,blob}))};
                const stored=await library.commitPosterProject(t.key,record,t.storageRevision);t.storageRevision=stored.storageRevision;t.unsaved=false;
            }
        }).catch(error=>{t.saveRequested=false;t.unsaved=true;if(valid(t))field('portraitAnalysisStatus').textContent='草稿尚未保存：'+error.message+'。当前内容仍保留在本窗口。';}).finally(()=>{t.saving=false;});
        return t.write;
    }
    function changed(t,planOnly=false){if(!valid(t))return;t.draft.revision++;if(!planOnly)t.draft.analysisDirty=true;t.prepared=undefined;field('portraitAnalysisStatus').textContent='方案已修改，请分析或更新发送预览。';availability();void save(t);}
    function formDesign(t){
        const fields=Object.fromEntries([...wrapper().querySelectorAll('[data-portrait-design]')].map(el=>[el.dataset.portraitDesign,el.value]));
        const outfitId=field('portraitOutfit').value;
        return portraitDesign({brief:field('posterBrief').value,fields,aspect:field('portraitAspect').value,outfitId,
            outfit:outfitId&&outfitId!=='design'?t.outfits.find(o=>o.outfit_id===outfitId):undefined,promptOverrides:t.draft.planEdits});
    }
    function paintReferences(t){
        if(!valid(t))return;
        for(const url of t.urls??[])host.URL.revokeObjectURL(url);t.urls=new Set();
        field('portraitReferences').replaceChildren(...t.draft.references.map(ref=>{
            const card=document.createElement('div');card.className='studio-card studio-stack';
            const title=document.createElement('strong');title.textContent=ref.fileName+' · '+PORTRAIT_REFERENCE_TYPES[ref.type];card.append(title);
            const image=document.createElement('img'),url=host.URL.createObjectURL(t.assets.get(ref.assetId));t.urls.add(url);image.className='studio-reference-thumb';image.alt=ref.fileName;image.loading='lazy';image.decoding='async';image.src=url;image.onload=image.onerror=()=>{host.URL.revokeObjectURL(url);t.urls.delete(url);};card.append(image);
            for(const [key,labelText] of [['include','参考／采用什么'],['exclude','不要带入什么（选填）']]){
                const label=document.createElement('label'),input=document.createElement('textarea');label.textContent=labelText;input.rows=2;input.value=ref[key]??'';input.disabled=busy();input.dataset.lock='';
                input.onchange=()=>{if(!valid(t)||busy())return;ref[key]=input.value;changed(t);};label.append(input);card.append(label);
            }
            const row=document.createElement('div');row.className='studio-row';
            const select=document.createElement('select');select.setAttribute('aria-label','复用到分类');select.append(...Object.entries(PORTRAIT_REFERENCE_TYPES).map(([id,text])=>new Option(text,id)));select.value=ref.type;select.disabled=busy();select.dataset.lock='';row.append(select);
            for(const [label,action] of [
                ['复用到所选分类',()=>{if(t.draft.references.length>=24)throw Error('最多 24 个参考任务。');t.draft.references.push({...structuredClone(ref),id:uniqueId(),type:select.value,analysis:undefined,regions:[]});changed(t);paintReferences(t);}],
                ['涂抹指定区域',()=>selector.open(t.assets.get(ref.assetId),ref.regions,async regions=>{if(!valid(t)||busy())throw Error('角色或任务已切换。');ref.regions=regions;changed(t);paintReferences(t);await save(t);if(t.unsaved)throw Error('本机保存未完成，选区仍保留在当前窗口，请重试保存。');},ref.fileName)],
                ['移除此参考',()=>{t.draft.references=t.draft.references.filter(r=>r!==ref);if(!t.draft.references.some(r=>r.assetId===ref.assetId))t.assets.delete(ref.assetId);changed(t);paintReferences(t);}]
            ]){const button=document.createElement('button');button.type='button';button.textContent=label;button.disabled=busy();button.dataset.lock='';button.onclick=()=>{if(!valid(t)||busy())return;Promise.resolve().then(action).catch(error=>status(error.message,'warning'));};row.append(button);}
            card.append(row);
            const note=document.createElement('p');note.className='studio-note';note.textContent=(ref.regions?.length?'已保存 '+ref.regions.length+' 个区域。 ':'')+
                (ref.analysis?.signature===referenceSignature(ref)?'提取：'+Object.values(ref.analysis.features).join('；'):'尚未分析最新要求。');card.append(note);return card;
        }));
    }
    function paintPlan(t){
        const result=t.draft.result;field('portraitPreview').hidden=!result?.plan;if(!result?.plan)return;
        field('portraitSummary').textContent=result.summary??'';field('portraitAdopted').textContent=(result.adopted??[]).join('\n');
        const values={...portraitPlanValues(result.plan),...t.draft.planEdits};
        field('portraitPlanEditor').replaceChildren(...Object.entries(PORTRAIT_PLAN_FIELDS).map(([key,title])=>{
            const label=document.createElement('label'),input=document.createElement('textarea');label.textContent=title;input.value=values[key]??'';input.rows=2;input.dataset.portraitPlan=key;input.dataset.lock='';input.disabled=busy();
            input.oninput=input.onchange=()=>{(t.draft.planEdits??={})[key]=input.value;changed(t,true);};label.append(input);return label;
        }));
    }
    async function activate(){
        const id=person(),selectedScope=scope(),request=++epoch;selector.dispose();
        if(!id||!selectedScope){for(const url of current?.urls??[])host.URL.revokeObjectURL(url);current=undefined;field('posterBrief').value='';field('portraitPreview').hidden=true;field('portraitReferences').replaceChildren();availability();return;}
        if(current?.id===id&&current.scope===selectedScope){availability();return;}
        for(const url of current?.urls??[])host.URL.revokeObjectURL(url);
        current=undefined;field('portraitPreview').hidden=true;field('portraitReferences').replaceChildren();field('portraitAnalysisStatus').textContent='正在读取本角色写真草稿…';availability();
        const key=portraitDraftKey(selectedScope,id);let stored,wardrobe;
        const [saved,closet]=await Promise.allSettled([library.getPosterProject(key),readWardrobe(id)]);
        if(saved.status!=='fulfilled'){if(request===epoch)status('读取写真草稿失败，原草稿未覆盖：'+saved.reason.message,'warning');return;}
        stored=saved.value;wardrobe=closet.status==='fulfilled'?closet.value:{ok:false,error:closet.reason.message};
        if(request!==epoch||selectedScope!==scope()||id!==person())return;
        const t={id,scope:selectedScope,key,assets:new Map((stored?.assets??[]).map(a=>[a.id,a.blob])),outfits:wardrobe?.outfits??[],storageRevision:stored?.storageRevision??0,write:Promise.resolve(),
            draft:stored?.draft??{revision:0,design:portraitDesign(),references:[]}};
        if(t.draft.design.outfit?.outfit_id&&!t.outfits.some(o=>o.outfit_id===t.draft.design.outfit.outfit_id))t.outfits.push({...t.draft.design.outfit,name:t.draft.design.outfit.name+'（已保存快照）'});
        current=t;field('posterBrief').maxLength=16000;field('posterBrief').value=t.draft.design.brief;field('portraitAspect').value=t.draft.design.aspect;
        for(const input of wrapper().querySelectorAll('[data-portrait-design]'))input.value=t.draft.design.fields[input.dataset.portraitDesign]??'';
        field('portraitOutfit').replaceChildren(new Option('当前穿搭',''),new Option('按本次参考与要求设计','design'),...t.outfits.map(o=>new Option(o.name+' · '+(o.item_details?.length??0)+' 件',o.outfit_id)));
        field('portraitOutfit').value=t.draft.design.outfitId;
        if(field('portraitOutfit').value!==t.draft.design.outfitId){field('portraitOutfit').value='';t.draft.design.outfitId='';t.draft.result=undefined;t.draft.revision++;void save(t);}
        field('portraitWardrobeStatus').textContent=wardrobe?.ok===false?'衣橱读取未完成：'+wardrobe.error+'。已保存快照保留；也可使用当前穿搭。':t.outfits.length?'已读取 '+t.outfits.length+' 套真实衣橱及物品明细；选装仅本次拍摄有效。':'没有历史套装或当前档案桥接未提供衣橱；可继续使用当前穿搭或参考造型。';
        field('portraitWirePreview').value='';field('portraitAnalysisStatus').textContent=stored?'草稿已恢复；生成前请更新发送预览。':'可直接分析提示词，也可先添加参考或填写要求。';paintReferences(t);paintPlan(t);availability();
    }
    async function addFiles(type,files){
        const t=current;if(!valid(t)||busy())throw Error('请先选择角色并等待任务结束。');
        if(t.draft.references.length+files.length>24)throw Error('最多 24 个参考任务。');
        let bytes=[...t.assets.values()].reduce((s,b)=>s+b.size,0);
        const additions=[];
        for(const file of files){
            if(file.size>16*1024*1024||!/^image\/(png|jpeg|webp|avif)$/i.test(file.type))throw Error('参考图须为 PNG、JPEG、WebP 或 AVIF，单张不超过 16 MiB。');
            const hash=host.crypto?.subtle?Array.from(new Uint8Array(await host.crypto.subtle.digest('SHA-256',await file.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join(''):uniqueId();
            if(!valid(t)||busy())throw Error('上传期间角色或任务已切换。');
            if(!t.assets.has(hash)&&!additions.some(a=>a.assetId===hash))bytes+=file.size;if(bytes>96*1024*1024)throw Error('本写真参考原图总计超过 96 MiB，请移除部分原图。');
            additions.push({assetId:hash,blob:file,id:uniqueId(),type,fileName:file.name,bytes:file.size,include:'',exclude:'',regions:[]});
        }
        for(const {blob,...ref} of additions){t.assets.set(ref.assetId,blob);t.draft.references.push(ref);}changed(t);paintReferences(t);
    }
    async function analyze(signal){
        const t=current;if(!valid(t))throw Error('请先选择角色。');t.draft.design=formDesign(t);const revision=t.draft.revision;
        const isCurrent=()=>valid(t)&&revision===t.draft.revision;
        for(const ref of t.draft.references)if(ref.type==='composite'&&!ref.include.trim())throw Error('请在综合参考中说明采用什么、替换谁或忽略什么。');
        const result=await onAnalyze(t.draft.design,t.draft.references,t.assets,signal,async results=>{
            if(!isCurrent())throw Error('写真草稿已改变，旧提取结果未覆盖新草稿。');
            for(const result of results){const ref=t.draft.references.find(r=>r.id===result.id);if(ref&&referenceSignature(ref)===result.signature)ref.analysis=result;}await save(t);paintReferences(t);
        });
        signal.throwIfAborted();if(!isCurrent())throw Error('写真草稿已改变，请重新分析。');
        if(result.conflicts?.length){field('portraitAnalysisStatus').textContent='请在要求或参考卡片中明确以下冲突后重试：\n'+result.conflicts.join('\n');return;}
        t.draft.result=result;t.draft.originalPlan=structuredClone(result.plan);t.draft.resultRevision=revision;t.draft.analysisDirty=false;await save(t);paintPlan(t);await prepare(signal);
        if(valid(t))field('portraitPreview').scrollIntoView?.({block:'start',behavior:host.matchMedia?.('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    }
    async function prepare(signal){
        const t=current;if(!valid(t)||!t.draft.result?.plan)throw Error('请先分析得到海报方案。');
        const resultRevision=t.draft.resultRevision;
        // Editing design/references invalidates analysis; plan-only edits may be recompiled locally.
        if(t.draft.analysisDirty)throw Error('参考、造型或要求已改变，请重新分析以更新提示词。');
        const values=Object.fromEntries([...field('portraitPlanEditor').querySelectorAll('[data-portrait-plan]')].map(el=>[el.dataset.portraitPlan,el.value]));
        const plan=editPortraitPlan(t.draft.result.plan,values),revision=t.draft.revision,environment=environmentKey();
        const prepared=await onPrepare(plan,{...t.draft.design,...(t.draft.result.borrowedStyle?{borrowedStyle:t.draft.result.borrowedStyle}:{})},signal);signal.throwIfAborted();
        if(!valid(t)||revision!==t.draft.revision||environment!==environmentKey())throw Error('预览期间角色、草稿或线路已改变，请重新更新预览。');
        t.draft.result.plan=plan;t.draft.resultRevision=revision;t.planEdited=false;t.prepared={...prepared,revision,environment};
        field('portraitWirePreview').value=prepared.preview;field('portraitAnalysisStatus').textContent='提示词与实际请求已就绪。浏览后点击“确认提示词并生成海报”。';await save(t);availability();
    }
    function bind(){
        for(const input of wrapper().querySelectorAll('[data-portrait-upload]'))input.onchange=()=>{const files=[...input.files];input.value='';void addFiles(input.dataset.portraitUpload,files).catch(error=>status(error.message,'warning'));};
        const designChanged=()=>{const t=current;if(!valid(t)||busy())return;t.draft.design=formDesign(t);t.planEdited=false;changed(t);};
        for(const input of wrapper().querySelectorAll('[data-portrait-design]'))input.oninput=input.onchange=designChanged;
        field('posterBrief').oninput=field('posterBrief').onchange=designChanged;field('portraitAspect').onchange=designChanged;field('portraitOutfit').onchange=designChanged;
        field('portraitAnalyze').onclick=()=>run(analyze);
        field('portraitRecompile').onclick=()=>run(prepare);
        field('portraitRestorePlan').onclick=()=>{const t=current;if(!valid(t)||busy()||!t.draft.originalPlan)return;t.draft.planEdits={};t.draft.result.plan=structuredClone(t.draft.originalPlan);changed(t,true);paintPlan(t);};
        field('portraitPlanEditor').addEventListener('change',()=>{if(current)current.planEdited=true;});
        field('posterMake').textContent='确认提示词并生成海报';field('posterMake').onclick=()=>run(async signal=>{
            const t=current;if(!ready(t))throw Error('请先分析并浏览当前线路的最终提示词。');await onGenerate(t.prepared,signal);availability();
        });
    }
    return {bind,activate,availability,canGenerate:()=>ready(current),primaryAction(){if(ready(current))return 'posterMake';return valid(current)&&current.draft.result?.plan&&!current.draft.analysisDirty?'portraitRecompile':'portraitAnalyze';},snapshot(){if(!ready(current))throw Error('请先分析并浏览本次海报提示词。');return structuredClone({design:current.prepared.design??current.draft.design,result:current.draft.result,
        style:current.prepared.style,draw:current.prepared.draw,referenceSettings:current.prepared.connection?.referenceSettings});},
        dispose(){++epoch;selector.dispose();for(const url of current?.urls??[])host.URL.revokeObjectURL(url);current=undefined;}};
}
