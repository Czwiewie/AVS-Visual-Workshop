import {exportPortraitDesign,importPortraitDesign} from './portrait-transfer.js';
import {PORTRAIT_COMPOSITIONS,PORTRAIT_FIELDS,PORTRAIT_REFERENCE_TYPES,PORTRAIT_PLAN_FIELDS,applyPortraitComposition,portraitDraftKey,portraitDesign,portraitPlanValues,editPortraitPlan,referenceSignature} from './portrait-project.js';
import {createReferenceSelector} from './reference-selection.js';
import {studioIcon} from './studio-icons.js';

export function portraitWorkbenchMarkup(){
    return `<div class="studio-stack" data-field="portraitWorkbench">
      <p class="studio-note">需求必填；已有服装、参考图和分项设计均可选，添加顺序自由。审阅并确认提示词后才生成。</p><label class="studio-check"><input type="checkbox" data-field="portraitManual" data-lock>手动编写提示词</label><p class="studio-note" data-field="portraitModeStatus">默认由提示词 API 读取完整角色档案并编写。</p>
      <div class="studio-grid"><label hidden>拍摄造型<select data-field="portraitOutfit" data-lock><option value="">当前穿搭</option><option value="design">按参考与要求设计</option></select></label>
      <label>画面方向<select data-field="portraitAspect" data-lock><option value="portrait">竖向</option><option value="landscape">横向</option><option value="square">正方形</option></select></label>
      <label>画面构图<select data-field="portraitComposition" data-lock><option value="">按需求安排</option>${Object.entries(PORTRAIT_COMPOSITIONS).map(([id,label])=>`<option value="${id}">${label}</option>`).join('')}</select></label></div>
      <div class="studio-row"><button type="button" data-field="portraitWardrobeOpen" data-lock>角色已有服装</button><button type="button" data-field="portraitClothingLibrary" data-lock>公共服装库（可选）</button><button type="button" data-field="portraitOutfitClear" data-lock hidden>清除已选套装</button></div><p data-field="portraitOutfitSelected" class="studio-note">未指定套装，按需求和角色资料设计。</p><p data-field="portraitWardrobeStatus" class="studio-note"></p>
      <details class="studio-card"><summary>分项编辑镜头、姿势、光影与造型</summary><div class="studio-stack">${Object.entries(PORTRAIT_FIELDS).map(([key,label])=>`<label>${label}<textarea rows="2" data-portrait-design="${key}" data-lock placeholder="填写的内容优先保留；留空由 AI 设计"></textarea></label>`).join('')}</div></details>
      <details class="studio-card studio-stack"><summary>复用创作模板（可选）</summary><label>已有模板<select data-field="portraitTemplate"><option value="">请选择模板</option></select></label><div class="studio-row"><button type="button" data-field="portraitTemplateLoad" data-lock>载入模板</button><button type="button" data-field="portraitTemplateDelete" data-lock>删除模板</button></div><label>模板名称（选填）<input data-field="portraitTemplateName" data-lock placeholder="留空使用本次需求摘要"></label><button type="button" data-field="portraitTemplateSave" data-lock>将当前设计和参考另存模板</button><div class="studio-row"><button type="button" data-field="portraitDesignExport" data-lock>导出当前海报设计</button><label class="studio-file-button">导入海报设计<input type="file" data-field="portraitDesignImport" accept="application/json,.json" data-lock></label></div><button type="button" data-field="portraitTemplateUndo" data-lock hidden>撤销本次模板载入</button></details><h4>参考图片 · 每项可多张</h4>
      <div class="studio-reference-entries">${Object.entries(PORTRAIT_REFERENCE_TYPES).map(([key,label])=>`<label class="studio-reference-entry">${studioIcon(key)}<strong>${label}</strong><span>添加图片 · 可多张</span><input type="file" accept="image/png,image/jpeg,image/webp,image/avif" multiple data-portrait-upload="${key}" aria-label="${label}参考图片，可多张" data-lock></label>`).join('')}</div>
      <details class="studio-reference-help"><summary>参考图用法与容量</summary><p class="studio-note">同图可复用到多个分类；综合入口可自由指定任意内容、整体场景或人物替换。涂选只用于提取，不修改原图或角色档案。最多 24 个参考任务、总原图 96 MiB，单图 16 MiB。</p></details>
      <div class="studio-stack" data-field="portraitReferences"></div>
      <button type="button" class="studio-primary" data-field="portraitAnalyze" data-lock>编写提示词并审阅</button>
      <p class="studio-note" data-field="portraitAnalysisStatus" role="status"></p>
      <button type="button" data-field="portraitWardrobeProposal" data-lock disabled>把这张海报造型存为衣橱候选</button><p class="studio-note" data-field="portraitWardrobeProposalNote">先生成当前角色的海报。提取后仍需逐件核对，不会自动换上这套衣服。</p>
      <div class="studio-stack" data-field="portraitPreview" hidden>
        <p class="studio-note" data-field="portraitSummary"></p><pre class="studio-prompt-view" data-field="portraitAdopted"></pre>
        <details class="studio-card"><summary>编辑提示词方案 · 修改后更新发送预览</summary><div class="studio-stack" data-field="portraitPlanEditor"></div></details>
        <button type="button" data-field="portraitRecompile" data-lock>更新并审阅提示词</button>
        <button type="button" data-field="portraitRestorePlan" data-lock>恢复本轮 AI 方案 · 清除手动修改</button>
        <label>发送预览（在审阅弹窗中编辑）<textarea rows="12" readonly data-field="portraitWirePreview"></textarea></label>
        <p class="studio-note">参考图片供视觉提示词 API 分析，本流程不把它们自动发送到生图 API。已选画风原图仍按画风设置发送；具体采用情况见此预览。ComfyUI 实际画幅由工作流决定。</p>
      </div></div>`;
}

export function createPortraitView({host,field,library,scope,person,busy,run,uniqueId,readWardrobe,openClothingLibrary,openArtworkWardrobeProposal,onAnalyze,onPrepare,onGenerate,environmentKey,status,selectionEditor,templates=()=>[],saveTemplates=()=>{},confirm=async()=>true,download=()=>{}}) {
    const {document,Option}=host,selector=selectionEditor??createReferenceSelector(host);let current,epoch=0,wardrobeDialog;
    const wrapper=()=>field('portraitWorkbench');
    const valid=t=>!!t&&t===current&&t.scope===scope()&&t.id===person();
    const ready=t=>{try{return valid(t)&&t.prepared?.revision===t.draft.revision&&t.prepared.environment===environmentKey()&&!!field('posterBrief').value.trim();}catch{return false;}};
    function availability(){if(field('posterMake'))field('posterMake').disabled=!!busy()||!ready(current);if(field('portraitAnalyze'))field('portraitAnalyze').disabled=!!busy()||!valid(current)||!field('posterBrief').value.trim();
        if(field('portraitWardrobeProposal'))field('portraitWardrobeProposal').disabled=!!busy()||!valid(current)||!current?.draft.lastArtwork||current.draft.lastArtwork.characterId!==current.id||current.draft.lastArtwork.scope!==current.scope;}
    function save(t){
        t.saveRequested=true;if(t.saving)return t.write;t.saving=true;
        t.write=t.write.catch(()=>{}).then(async()=>{
            while(t.saveRequested){t.saveRequested=false;
                const record={draft:structuredClone(t.draft),assets:[...t.assets].map(([id,blob])=>({id,blob})),...(t.characterName&&{characterName:t.characterName})};
                const stored=await library.commitPosterProject(t.key,record,t.storageRevision);t.storageRevision=stored.storageRevision;t.unsaved=false;
            }
        }).catch(error=>{t.saveRequested=false;t.unsaved=true;if(valid(t))field('portraitAnalysisStatus').textContent='草稿尚未保存：'+error.message+'。当前内容仍保留在本窗口。';}).finally(()=>{t.saving=false;});
        return t.write;
    }
    function changed(t,planOnly=false){if(!valid(t))return;t.draft.revision++;if(!planOnly){t.draft.analysisDirty=true;for(const ref of t.draft.references)if(!ref.include?.trim())delete ref.analysis;}t.prepared=undefined;field('portraitAnalysisStatus').textContent='方案已修改，请分析或更新发送预览。';availability();void save(t);}
    function invalidateAnalysis(note='参考或资料来源已改变。当前方案和手动修改已保留，请重新分析后再审阅。'){
        const t=current;if(!valid(t))return false;
        t.draft.revision++;t.draft.analysisDirty=true;t.prepared=undefined;
        field('portraitAnalysisStatus').textContent=note;availability();void save(t);return true;
    }
    function formDesign(t){
        const fields=Object.fromEntries([...wrapper().querySelectorAll('[data-portrait-design]')].map(el=>[el.dataset.portraitDesign,el.value]));
        const outfitId=field('portraitOutfit').value;
        return portraitDesign({manual:field('portraitManual').checked,brief:field('posterBrief').value,fields,aspect:field('portraitAspect').value,composition:field('portraitComposition').value,outfitId,
            outfit:outfitId&&outfitId!=='design'?t.outfits.find(o=>o.outfit_id===outfitId):undefined,promptOverrides:t.draft.planEdits});
    }
    function paintReferences(t){
        if(!valid(t))return;
        for(const url of t.urls??[])host.URL.revokeObjectURL(url);t.urls=new Set();
        field('portraitReferences').replaceChildren(...t.draft.references.map(ref=>{
            const card=document.createElement('div');card.className='studio-card studio-stack';
            const title=document.createElement('strong');title.textContent=ref.fileName+' · '+PORTRAIT_REFERENCE_TYPES[ref.type];card.append(title);
            const blob=t.assets.get(ref.assetId);
            if(blob){const image=document.createElement('img'),url=host.URL.createObjectURL(blob);t.urls.add(url);image.className='studio-reference-thumb';image.alt=ref.fileName;image.loading='lazy';image.decoding='async';image.src=url;image.onload=image.onerror=()=>{host.URL.revokeObjectURL(url);t.urls.delete(url);};card.append(image);}
            if(ref.sourceArtwork){card.dataset.sourceArtwork=ref.sourceArtwork.workId;card.dataset.referenceComposition=ref.sourceArtwork.composition||'';
                const source=document.createElement('p');source.className='studio-note';source.textContent=['图库作品 '+ref.sourceArtwork.workId,PORTRAIT_COMPOSITIONS[ref.sourceArtwork.composition]].filter(Boolean).join(' · ');card.append(source);}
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
            ]){const button=document.createElement('button');button.type='button';button.textContent=label;button.disabled=busy()||!blob&&label!=='移除此参考';button.dataset.lock='';button.onclick=()=>{if(!valid(t)||busy())return;Promise.resolve().then(action).catch(error=>status(error.message,'warning'));};row.append(button);}
            card.append(row);
            const note=document.createElement('p');note.className='studio-note';note.textContent=!blob?'参考原图已丢失。移除此引用后可重新添加。':(ref.regions?.length?'已保存 '+ref.regions.length+' 个区域。 ':'')+
                (ref.analysis?.signature===referenceSignature(ref)?'提取：'+Object.values(ref.analysis.features).join('；'):'尚未分析最新要求。');card.append(note);return card;
        }));
    }
    function paintPlan(t){
        const result=t.draft.result;field('portraitPreview').hidden=!result?.plan;if(!result?.plan)return;
        field('portraitSummary').textContent=result.summary??'';field('portraitAdopted').textContent=(result.adopted??[]).join('\n');
        const editorDetails=field('portraitPlanEditor').closest('details');if(editorDetails)editorDetails.hidden=t.draft.design.manual===true;
        if(t.draft.design.manual){field('portraitPlanEditor').replaceChildren();return;}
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
        const t={id,scope:selectedScope,key,characterName:stored?.characterName,assets:new Map((stored?.assets??[]).map(a=>[a.id,a.blob])),outfits:wardrobe?.outfits??[],storageRevision:stored?.storageRevision??0,write:Promise.resolve(),
            draft:stored?.draft??{revision:0,design:portraitDesign(),references:[]}};
        if(t.draft.design.outfit?.outfit_id&&!t.outfits.some(o=>o.outfit_id===t.draft.design.outfit.outfit_id))t.outfits.push({...t.draft.design.outfit,name:t.draft.design.outfit.name+'（已保存快照）'});
        current=t;field('posterBrief').maxLength=16000;field('posterBrief').value=t.draft.design.brief;field('portraitManual').checked=t.draft.design.manual===true;paintMode();field('portraitAspect').value=t.draft.design.aspect;field('portraitComposition').value=t.draft.design.composition??'';
        for(const input of wrapper().querySelectorAll('[data-portrait-design]'))input.value=t.draft.design.fields[input.dataset.portraitDesign]??'';
        field('portraitOutfit').replaceChildren(new Option('当前穿搭',''),new Option('按本次参考与要求设计','design'),...t.outfits.map(o=>new Option(o.name+' · '+(o.item_details?.length??0)+' 件',o.outfit_id)));
        field('portraitOutfit').value=t.draft.design.outfitId;
        if(field('portraitOutfit').value!==t.draft.design.outfitId){field('portraitOutfit').value='';t.draft.design.outfitId='';t.draft.result=undefined;t.draft.revision++;void save(t);}
        paintOutfit(t);field('portraitWardrobeStatus').textContent=wardrobe?.ok===false?'衣橱读取未完成：'+wardrobe.error+'。已保存快照保留；也可使用当前穿搭。':t.outfits.length?'已读取 '+t.outfits.length+' 套真实衣橱及物品明细；选装仅本次拍摄有效。':'没有历史套装或当前档案桥接未提供衣橱；可继续使用当前穿搭或参考造型。';
        field('portraitWirePreview').value='';field('portraitAnalysisStatus').textContent=stored?'草稿已恢复；生成前请更新发送预览。':'可直接分析提示词，也可先添加参考或填写要求。';paintReferences(t);paintPlan(t);paintTemplates();availability();
    }
    async function prepareReferences(t,type,files){
        if(!Object.hasOwn(PORTRAIT_REFERENCE_TYPES,type))throw Error('参考用途不受支持，请选择现有海报参考分类。');
        if(t.draft.references.length+files.length>24)throw Error('最多 24 个参考任务。');
        let bytes=[...t.assets.values()].reduce((s,b)=>s+b.size,0);
        const additions=[];
        for(const {blob:file,fileName,sourceArtwork}of files){
            if(!file?.size||file.size>16*1024*1024||!/^image\/(png|jpeg|webp|avif)$/i.test(file.type))throw Error('参考图须为 PNG、JPEG、WebP 或 AVIF，单张不超过 16 MiB。');
            const hash=host.crypto?.subtle?Array.from(new Uint8Array(await host.crypto.subtle.digest('SHA-256',await file.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join(''):uniqueId();
            if(!valid(t)||busy())throw Error('上传期间角色或任务已切换。');
            if(!t.assets.has(hash)&&!additions.some(a=>a.assetId===hash))bytes+=file.size;if(bytes>96*1024*1024)throw Error('本写真参考原图总计超过 96 MiB，请移除部分原图。');
            additions.push({assetId:hash,blob:file,id:uniqueId(),type,fileName,bytes:file.size,include:'',exclude:'',regions:[],
                ...(sourceArtwork&&{sourceArtwork,sourceAsset:'image:'+sourceArtwork.workId})});
        }
        return additions;
    }
    async function addFiles(type,files){
        const t=current;if(!valid(t)||busy())throw Error('请先选择角色并等待任务结束。');
        const additions=await prepareReferences(t,type,files.map(file=>({blob:file,fileName:file.name})));
        for(const {blob,...ref} of additions){t.assets.set(ref.assetId,blob);t.draft.references.push(ref);}changed(t);paintReferences(t);
    }
    async function addArtwork({scope:sourceScope,person,characterName,composition,type,artwork}){
        const t=current;
        if(!valid(t)||busy()||t.scope!==sourceScope||t.id!==person)throw Error('请重新打开已确认的海报角色和原聊天。');
        if(composition&&!Object.hasOwn(PORTRAIT_COMPOSITIONS,composition))throw Error('请重新选择海报构图。');
        await t.write;
        if(t.unsaved)throw Error('当前海报草稿尚未保存，请先保留草稿。');
        const before=t.draft.revision,draft=structuredClone(t.draft),assets=new Map(t.assets);
        const existing=draft.references.find(ref=>ref.type===type&&ref.sourceArtwork?.workId===artwork.id&&ref.sourceArtwork.composition===composition);
        if(!existing||!assets.has(existing.assetId)){
            if(existing)draft.references=draft.references.filter(ref=>ref!==existing);
            const [addition]=await prepareReferences(t,type,[{blob:artwork.blob,fileName:artwork.title,
                sourceArtwork:{workId:artwork.id,scope:sourceScope,characterId:person,composition,parameters:artwork.parameters}}]);
            const {blob,...ref}=addition;
            draft.references.push(ref);assets.set(ref.assetId,blob);
        }
        if(!valid(t)||busy()||t.draft.revision!==before)throw Error('草稿或角色已改变，请重新加入参考。');
        draft.design=portraitDesign({...formDesign(t),...(composition&&{composition})});
        draft.revision++;draft.analysisDirty=true;
        const stored=await library.commitPosterProject(t.key,{draft,characterName,assets:[...assets].map(([id,blob])=>({id,blob}))},t.storageRevision,
            {sourceArtwork:{id:artwork.id,scope:sourceScope,size:artwork.blob.size}});
        t.storageRevision=stored.storageRevision;
        t.draft=draft;t.assets=assets;t.characterName=characterName;t.prepared=undefined;
        if(valid(t)){restoreForm(t);field('portraitWirePreview').value='';field('portraitAnalysisStatus').textContent='已加入图库作品，浏览本次参考后再编写并审阅提示词。';}
    }
    async function analyze(signal){
        const t=current;if(!valid(t))throw Error('请先选择角色。');t.draft.design=formDesign(t);if(!t.draft.design.brief.trim())throw Error('请填写海报需求，或主动开启手动编写后填写完整提示词。');const revision=t.draft.revision;
        const isCurrent=()=>valid(t)&&revision===t.draft.revision;
        const result=t.draft.design.manual?{plan:{base:t.draft.design.brief,negative:'',characters:[],userDirected:true},summary:'手动编写模式：档案已读取，最终文本由你决定。',adopted:[],conflicts:[]}:await onAnalyze(t.draft.design,t.draft.references,t.assets,signal,async results=>{
            if(!isCurrent())throw Error('写真草稿已改变，旧提取结果未覆盖新草稿。');
            for(const result of results){const ref=t.draft.references.find(r=>r.id===result.id);if(ref&&referenceSignature(ref)===result.signature)ref.analysis=result;}await save(t);paintReferences(t);
        });
        signal.throwIfAborted();if(!isCurrent())throw Error('写真草稿已改变，请重新分析。');
        if(result.conflicts?.length){field('portraitAnalysisStatus').textContent='请在要求或参考卡片中明确以下冲突后重试：\n'+result.conflicts.join('\n');return;}
        t.draft.result=result;t.draft.originalPlan=structuredClone(result.plan);t.draft.resultRevision=revision;t.draft.analysisDirty=false;await save(t);paintPlan(t);await prepare(signal);
        if(valid(t))await generatePrepared(t,signal);
    }
    async function prepare(signal){
        const t=current;if(!valid(t)||!t.draft.result?.plan)throw Error('请先分析得到海报方案。');
        const resultRevision=t.draft.resultRevision;
        // Editing design/references invalidates analysis; plan-only edits may be recompiled locally.
        if(t.draft.analysisDirty)throw Error('参考、造型或要求已改变，请重新分析以更新提示词。');
        const values=Object.fromEntries([...field('portraitPlanEditor').querySelectorAll('[data-portrait-plan]')].map(el=>[el.dataset.portraitPlan,el.value]));
        const edited=t.draft.design.manual?{...t.draft.result.plan,base:t.draft.design.brief}:editPortraitPlan(t.draft.result.plan,values);
        const plan=applyPortraitComposition(edited,t.draft.design.composition),revision=t.draft.revision,environment=environmentKey();
        const prepared=await onPrepare(plan,{...t.draft.design,...(t.draft.result.borrowedStyle?{borrowedStyle:t.draft.result.borrowedStyle}:{})},signal);signal.throwIfAborted();
        if(!valid(t)||revision!==t.draft.revision||environment!==environmentKey())throw Error('预览期间角色、草稿或线路已改变，请重新更新预览。');
        t.draft.result.plan=plan;t.draft.resultRevision=revision;t.planEdited=false;t.prepared={...prepared,revision,environment};
        field('portraitWirePreview').value=prepared.preview;field('portraitAnalysisStatus').textContent='提示词与实际请求已就绪。浏览后点击“确认提示词并生成海报”。';await save(t);availability();
    }
    async function generatePrepared(t,signal){
        const result=await onGenerate(t.prepared,signal);if(valid(t)&&result?.promptReview){t.draft.lastApprovedPrompts=structuredClone(result.promptReview);t.draft.lastGeneratedImage=result.id;
            if(result.id)t.draft.lastArtwork={imageId:result.id,characterId:t.id,scope:t.scope,brief:t.draft.design.brief};else delete t.draft.lastArtwork;
            await save(t);}availability();return result;
    }
    function paintMode(){
        const manual=field('portraitManual').checked;field('portraitModeStatus').textContent=manual?'手动模式：在需求栏填写完整提示词。可查看档案与套装，最终发送文本由你编辑确认。':'默认由提示词 API 读取完整角色档案并编写。';
        field('portraitAnalyze').textContent=manual?'审阅手动提示词':'编写提示词并审阅';field('portraitRestorePlan').hidden=manual;
    }
    function paintOutfit(t){
        if(!t)return;const value=field('portraitOutfit').value,outfit=t.outfits.find(o=>o.outfit_id===value);
        field('portraitOutfitSelected').textContent=outfit?'本次套装：'+outfit.name+' · '+(outfit.item_details?.length??0)+' 件':value==='design'?'本次造型按需求与参考设计。':'未指定套装，按需求和角色资料设计。';field('portraitOutfitClear').hidden=!value;
    }
    function selectOutfit(outfit){
        const t=current;if(!valid(t)||busy())throw Error('角色或任务已切换，请返回当前海报重新选择。');
        if(!outfit?.outfit_id||!Array.isArray(outfit.item_details)||!outfit.item_details.length)throw Error('这套服装没有可用于海报的物品明细，请先补齐设计。');
        const copy=structuredClone(outfit);t.outfits=t.outfits.filter(row=>row.outfit_id!==copy.outfit_id);t.outfits.push(copy);
        const select=field('portraitOutfit');if(![...select.options].some(option=>option.value===copy.outfit_id))select.append(new Option(copy.name+'（公共服装）',copy.outfit_id));
        select.value=copy.outfit_id;t.draft.design=formDesign(t);t.planEdited=false;changed(t);paintOutfit(t);return copy;
    }
    async function openWardrobe(){
        const t=current;if(!valid(t)||busy())return;
        const result=await readWardrobe(t.id);if(!valid(t)||busy())return;if(result?.ok===false)throw Error(result.error||'衣橱读取失败');
        t.outfits=result?.outfits??[];
        const selected=field('portraitOutfit').value;field('portraitOutfit').replaceChildren(new Option('当前穿搭',''),new Option('按本次需求设计','design'),...t.outfits.map(o=>new Option(o.name,o.outfit_id)));field('portraitOutfit').value=selected;
        wardrobeDialog?.remove();const modal=document.createElement('dialog');wardrobeDialog=modal;modal.className='studio-prompt-review studio-wardrobe-dialog';modal.setAttribute('aria-label','角色已有服装');
        modal.innerHTML='<header><h2>角色已有服装</h2><button type="button" aria-label="关闭衣橱">×</button></header><div class="studio-review-scroll studio-wardrobe-list"></div><footer><button type="button" data-wardrobe-back>返回</button><button type="button" class="studio-primary" data-wardrobe-use>使用所选套装</button></footer>';
        let choice=selected;const list=modal.querySelector('.studio-wardrobe-list');
        const choices=[{outfit_id:'',name:'不指定已有套装',item_details:[]},{outfit_id:'design',name:'按本次需求与参考设计',item_details:[]},...t.outfits];
        for(const outfit of choices){const group=document.createElement('div'),button=document.createElement('button'),title=document.createElement('span'),hint=document.createElement('small');button.type='button';button.dataset.wardrobeId=outfit.outfit_id;button.setAttribute('aria-pressed',String(choice===outfit.outfit_id));title.textContent=outfit.name;
            const items=outfit.item_details??[];hint.textContent=items.length?items.length+' 件 · '+items.map(item=>item.name||item.slot).join('、'):'服装项目可选；不会改变正式档案。';button.append(title,hint);button.onclick=()=>{choice=outfit.outfit_id;for(const b of list.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b===button));};group.append(button);
            if(items.length){const details=document.createElement('details'),summary=document.createElement('summary'),text=document.createElement('p');summary.textContent='查看完整套装明细';text.textContent=items.map(item=>[item.name,item.design?.fact,item.design?.prose].filter(Boolean).join('\n')).join('\n\n');details.append(summary,text);group.append(details);}list.append(group);
        }
        const close=()=>modal.close();modal.querySelector('header button').onclick=modal.querySelector('[data-wardrobe-back]').onclick=close;
        modal.querySelector('[data-wardrobe-use]').onclick=()=>{if(!valid(t)||busy())return;field('portraitOutfit').value=choice;field('portraitOutfit').dispatchEvent(new host.Event('change',{bubbles:true}));paintOutfit(t);close();};document.body.append(modal);modal.showModal();
    }
    function paintTemplates(){
        const value=field('portraitTemplate').value;field('portraitTemplate').replaceChildren(new Option('请选择模板',''),...templates().map(t=>new Option(t.name,t.key)));field('portraitTemplate').value=value;
    }
    function restoreForm(t){
        field('posterBrief').value=t.draft.design.brief;field('portraitManual').checked=t.draft.design.manual===true;field('portraitAspect').value=t.draft.design.aspect;field('portraitComposition').value=t.draft.design.composition??'';
        for(const input of wrapper().querySelectorAll('[data-portrait-design]'))input.value=t.draft.design.fields[input.dataset.portraitDesign]??'';
        if(t.draft.design.outfit&&![...field('portraitOutfit').options].some(o=>o.value===t.draft.design.outfitId)){t.outfits.push(t.draft.design.outfit);field('portraitOutfit').append(new Option(t.draft.design.outfit.name+'（模板快照）',t.draft.design.outfitId));}
        field('portraitOutfit').value=t.draft.design.outfitId;paintMode();paintOutfit(t);paintReferences(t);paintPlan(t);availability();
    }
    async function saveTemplate(){
        const t=current;if(!valid(t)||busy())return;t.draft.design=formDesign(t);if(!t.draft.design.brief.trim())throw Error('先填写海报需求，再保存模板。');
        const key=JSON.stringify(['portrait-template',uniqueId()]),name=field('portraitTemplateName').value.trim()||t.draft.design.brief.slice(0,32);
        await library.commitPosterProject(key,{draft:structuredClone(t.draft),assets:[...t.assets].map(([id,blob])=>({id,blob})),sourceCharacterId:t.id,name},0);
        saveTemplates([...templates(),{key,name}]);paintTemplates();field('portraitTemplate').value=key;field('portraitAnalysisStatus').textContent='模板已保存，包含需求、套装快照、参考原图和选区。';
    }
    async function loadTemplate(){
        const t=current,key=field('portraitTemplate').value;if(!valid(t)||busy()||!key)return;const saved=await library.getPosterProject(key);if(!valid(t)||busy())return;if(!saved?.draft)throw Error('模板资料已不可用。');
        await applyProject(t,saved);
    }
    async function applyProject(t,saved){
        if(saved.draft.references?.some(ref=>ref.sourceArtwork&&(ref.sourceArtwork.scope!==t.scope||ref.sourceArtwork.characterId!==t.id)))
            throw Error('此设计引用了绑定原聊天和原角色的图库作品。请回该角色项目编辑现有参考。');
        t.undoTemplate={draft:structuredClone(t.draft),assets:new Map(t.assets)};
        const design=portraitDesign(saved.draft.design);design.manual=false;
        if(saved.sourceCharacterId!==t.id){design.outfitId='';delete design.outfit;design.brief='沿用以下画面设计，人物替换为当前所选角色。'+design.brief;}
        t.draft={...structuredClone(saved.draft),design,revision:t.draft.revision+1,analysisDirty:true,result:undefined,originalPlan:undefined,planEdits:{}};t.assets=new Map((saved.assets??[]).map(a=>[a.id,a.blob]));
        if(saved.sourceCharacterId!==t.id||t.draft.creationIdentity?.roles?.some(row=>row.source?.scope&&row.source.scope!==t.scope))delete t.draft.creationIdentity;
        delete t.draft.lastGeneratedImage;delete t.draft.lastArtwork;delete t.draft.lastApprovedPrompts;
        for(const ref of t.draft.references)delete ref.analysis;t.prepared=undefined;restoreForm(t);field('portraitTemplateUndo').hidden=false;await save(t);field('portraitAnalysisStatus').textContent='模板已载入，按当前角色重新编写并审阅后生成。手动模式需自行开启。';
    }
    function bind(){
        for(const input of wrapper().querySelectorAll('[data-portrait-upload]'))input.onchange=()=>{const files=[...input.files];input.value='';void addFiles(input.dataset.portraitUpload,files).catch(error=>status(error.message,'warning'));};
        const designChanged=()=>{const t=current;if(!valid(t)||busy())return;t.draft.design=formDesign(t);t.planEdited=false;changed(t);};
        for(const input of wrapper().querySelectorAll('[data-portrait-design]'))input.oninput=input.onchange=designChanged;
        field('posterBrief').oninput=field('posterBrief').onchange=designChanged;field('portraitOutfit').addEventListener('change',()=>paintOutfit(current));field('portraitAspect').onchange=designChanged;field('portraitComposition').onchange=designChanged;field('portraitOutfit').onchange=designChanged;
        field('portraitAnalyze').onclick=()=>run(analyze);
        field('portraitRecompile').onclick=()=>run(async signal=>{await prepare(signal);if(ready(current))await generatePrepared(current,signal);});
        field('portraitRestorePlan').onclick=()=>{const t=current;if(!valid(t)||busy()||!t.draft.originalPlan)return;t.draft.planEdits={};t.draft.result.plan=structuredClone(t.draft.originalPlan);changed(t,true);paintPlan(t);};
        field('portraitDesignExport').onclick=()=>void(async()=>{const t=current;if(!valid(t)||busy())return;t.draft.design=formDesign(t);const blob=await exportPortraitDesign({draft:t.draft,assets:[...t.assets].map(([id,blob])=>({id,blob})),sourceCharacterId:t.id});download(blob,'AVS-portrait-design.json');})().catch(error=>status(error.message,'warning'));
        field('portraitDesignImport').onchange=()=>{const input=field('portraitDesignImport'),file=input.files?.[0];input.value='';if(!file||busy())return;void(async()=>{if(file.size>192*1024*1024)throw Error('海报设计文件过大。');const t=current,saved=importPortraitDesign(await file.text());if(valid(t)&&!busy())await applyProject(t,saved);})().catch(error=>status(error.message,'warning'));};
        for(const [name,action]of [['portraitTemplateSave',saveTemplate],['portraitTemplateLoad',loadTemplate]])field(name).onclick=()=>void action().catch(error=>status(error.message,'warning'));
        field('portraitTemplateDelete').onclick=async()=>{const key=field('portraitTemplate').value;if(!key||busy())return;if(!await confirm('删除所选模板？当前草稿会保留。',{title:'删除模板',accept:'删除',danger:true}))return;await library.removePosterProject(key);saveTemplates(templates().filter(t=>t.key!==key));paintTemplates();};
        field('portraitTemplateUndo').onclick=()=>{const t=current;if(!valid(t)||busy()||!t.undoTemplate)return;t.draft=t.undoTemplate.draft;t.assets=t.undoTemplate.assets;t.undoTemplate=undefined;t.prepared=undefined;restoreForm(t);field('portraitTemplateUndo').hidden=true;void save(t);};
        field('portraitManual').onchange=()=>{paintMode();designChanged();};field('portraitWardrobeOpen').onclick=()=>void openWardrobe().catch(error=>status(error.message,'warning'));field('portraitOutfitClear').onclick=()=>{field('portraitOutfit').value='';paintOutfit(current);designChanged();};
        if(field('portraitClothingLibrary')){field('portraitClothingLibrary').hidden=typeof openClothingLibrary!=='function';field('portraitClothingLibrary').onclick=()=>{const t=current;if(!valid(t)||busy())return;void Promise.resolve(openClothingLibrary({characterId:t.id,onSelect:outfit=>{if(!valid(t))throw Error('海报角色已改变，请重新选择。');return selectOutfit(outfit);}})).catch(error=>status(error.message,'warning'));};}
        if(field('portraitWardrobeProposal')){field('portraitWardrobeProposal').hidden=typeof openArtworkWardrobeProposal!=='function';if(field('portraitWardrobeProposalNote'))field('portraitWardrobeProposalNote').hidden=typeof openArtworkWardrobeProposal!=='function';
            field('portraitWardrobeProposal').onclick=()=>{const t=current,artwork=t?.draft.lastArtwork;if(!valid(t)||busy()||!artwork||artwork.characterId!==t.id||artwork.scope!==t.scope)return;void Promise.resolve(openArtworkWardrobeProposal({...structuredClone(artwork),characterId:t.id})).catch(error=>status(error.message,'warning'));};}
        field('portraitPlanEditor').addEventListener('change',()=>{if(current)current.planEdited=true;});
        field('posterMake').textContent='确认提示词并生成海报';field('posterMake').onclick=()=>run(async signal=>{
            const t=current;if(!ready(t))throw Error('请先分析并浏览当前线路的最终提示词。');await generatePrepared(t,signal);availability();
        });
    }
    return {bind,activate,availability,selectOutfit,addArtwork,invalidateAnalysis,canGenerate:()=>ready(current),
        async restoreTaskDraft(snapshot){
            const t=current;
            if(!valid(t)||busy()||snapshot?.scope!==t.scope||snapshot?.character?.id!==t.id)throw Error('请先打开原海报角色和聊天。');
            const {reviewedPromptOverrides,...plan}=snapshot.plan??{};
            const design=portraitDesign(snapshot.posterDesign??{brief:snapshot.posterBrief});
            t.draft={...t.draft,design,revision:t.draft.revision+1,analysisDirty:plan.base===undefined,
                result:plan.base===undefined?undefined:{plan},originalPlan:plan.base===undefined?undefined:structuredClone(plan),planEdits:{}};
            if(snapshot.creationIdentity)t.draft.creationIdentity=structuredClone(snapshot.creationIdentity);
            else delete t.draft.creationIdentity;
            t.prepared=undefined;
            field('portraitWirePreview').value='';
            restoreForm(t);
            field('portraitAnalysisStatus').textContent='已恢复原草稿，请用当前线路更新并审阅提示词。';
            await save(t);
        },
        getCreationIdentity(){return valid(current)&&current.draft.creationIdentity?structuredClone(current.draft.creationIdentity):undefined;},
        async setCreationIdentity(receipt){
            const t=current;
            if(!valid(t)||busy())throw Error('请在本海报打开时确认人物来源。');
            const previous=t.draft.creationIdentity;
            t.draft.creationIdentity=structuredClone(receipt);
            invalidateAnalysis('项目人物来源已变，请更新发送预览。');
            await t.write;
            if(t.unsaved){t.draft.creationIdentity=previous;throw Error('人物来源尚未写入海报草稿，请保留此窗口重试。');}
        },
        primaryAction(){if(ready(current))return 'posterMake';return valid(current)&&current.draft.result?.plan&&!current.draft.analysisDirty?'portraitRecompile':'portraitAnalyze';},snapshot(){if(!ready(current))throw Error('请先分析并浏览本次海报提示词。');return structuredClone({design:current.prepared.design??current.draft.design,result:current.draft.result,
        style:current.prepared.style,draw:current.prepared.draw,referenceSettings:current.prepared.connection?.referenceSettings});},
        dispose(){++epoch;wardrobeDialog?.remove();selector.dispose();for(const url of current?.urls??[])host.URL.revokeObjectURL(url);current=undefined;}};
}
