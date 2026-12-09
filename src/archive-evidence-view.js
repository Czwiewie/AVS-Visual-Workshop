import {VISUAL_LIBRARY_CSS} from './visual-identity-view.js';
import {archiveFieldCatalog,candidateProposal} from './archive-visual-candidates.js';
import {visualClone} from './visual-resource-store.js';

const MODE_NAMES={appearance:'从图片读外貌',outfit:'多图提取整套服装',artwork:'把海报造型存为衣橱候选'};
export function createArchiveEvidenceView(host,{references,candidates,wardrobe,getScope=()=>'',getArchiveSummary,getCoreBridge,
    observeCharacterImages,observeOutfitImages,proposeWardrobeFromArtwork,onChange=()=>{}}={}){
    const D=host.document;let dialog,style,current,serial=0,busy=false,disposed=false,controller,returnFocus;
    const timers=new Set(),urls=new Set(),failedDrafts=new Map();
    const el=(tag,text,cls)=>{const node=D.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
    const scope=()=>getScope()||'';
    const valid=t=>!disposed&&current===t&&!t.closed;
    const adopted=t=>t?.draft.status==='adopted'||!!t?.draft.adoption;
    const status=(text,failed=false)=>{if(dialog){const node=dialog.querySelector('[data-evidence-status]');node.textContent=text??'';node.dataset.level=failed?'error':'info';node.style.color=failed?'var(--avs-theme-red,#b94d68)':'var(--avs-theme-muted,#647f93)';}};
    function release(){for(const url of urls)host.URL.revokeObjectURL(url);urls.clear();}
    function setBusy(value){busy=value;if(!dialog)return;for(const node of dialog.querySelectorAll('button,input,select,textarea'))if(!node.hasAttribute('data-evidence-close'))node.disabled=value||node.dataset.permanentDisabled==='true';}
    function action(text,run,{always=false,primary=false}={}){
        const b=el('button',text,primary?'av-primary':'');b.type='button';b.disabled=busy&&!always;if(always)b.dataset.evidenceClose='';
        b.onclick=async()=>{if(busy&&!always)return;if(!always)setBusy(true);status('');try{await run();}catch(error){status(error.message||String(error),true);}finally{if(!always)setBusy(false);}};return b;
    }
    function cancelScheduled(t){if(t?.pendingTimer!==undefined){host.clearTimeout(t.pendingTimer);timers.delete(t.pendingTimer);delete t.pendingTimer;}}
    function close(){controller?.abort();if(current){cancelScheduled(current);void persist(current);current.closed=true;}dialog?.close();release();returnFocus?.focus?.();}
    function ensure(){
        if(dialog)return;style=el('style',VISUAL_LIBRARY_CSS+'\n.avs-evidence-view .av-candidate{padding:12px 0;border-top:1px solid var(--avs-theme-line,#dfeaf4)}.avs-evidence-view .av-source-thumb{width:100%;max-height:160px;object-fit:contain;background:var(--avs-theme-soft,#f3f9ff)}.avs-evidence-view .av-source-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.avs-evidence-view .av-uncertain{color:var(--avs-theme-gold,#92703b)}.avs-evidence-view pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;max-height:220px;overflow:auto}');D.head.append(style);
        dialog=el('dialog',undefined,'avs-visual-library avs-evidence-view studio-library-window');dialog.setAttribute('aria-label','图片资料候选审阅');
        const header=el('header'),title=el('div');title.append(el('h2','图片资料候选审阅'),el('p','先看图，再逐项核对。没有勾选的事实和描写保持原样；看图结果不会自行写进档案。'));header.append(title,action('关闭',close,{always:true}));
        const nav=el('nav');nav.append(el('span','图片 → 候选 → 核对改动 → 确认采用'));
        const body=el('div',undefined,'av-scroll');body.dataset.evidenceBody='';const state=el('p',undefined,'av-error');state.dataset.evidenceStatus='';state.setAttribute('role','status');
        const footer=el('footer');footer.append(action('返回原页面',close,{always:true}),el('span','候选和原图单独保存。'));dialog.append(header,nav,body,state,footer);D.body.append(dialog);
        dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
    }
    function makeDraft(mode,characterId=''){return {mode,target:{characterId,name:'',sourceRevision:null,scope:scope()},name:'',description:'',tags:[],referenceIds:[],referenceAssets:[],sourceArtwork:{},receipt:{},observationDirty:true,fields:[],items:[],changeScope:'current',status:'draft',uncertainties:[],conflicts:[]};}
    async function captureReferences(t){
        const existing=new Map((t.draft.referenceAssets??[]).map(row=>[row.referenceId,row]));
        const missing=t.draft.referenceIds.filter(id=>!existing.has(id));for(const row of await references.captureSnapshot(missing))existing.set(row.referenceId,row);
        t.draft.referenceAssets=t.draft.referenceIds.map(id=>existing.get(id));
    }
    async function persist(t){
        t.saveRequested=true;if(t.writing)return t.writing;
        t.writing=(async()=>{try{while(t.saveRequested){t.saveRequested=false;
            const saved=await candidates.save({...visualClone(t.draft),id:t.draft.id,revision:t.storageRevision??0});t.draft.id=saved.id;t.draft.revision=saved.revision;t.storageRevision=saved.revision;t.unsaved=false;
            for(const [key,value]of failedDrafts)if(value===t)failedDrafts.delete(key);
        }}catch(error){t.unsaved=true;t.saveError=error;for(const [key,value]of failedDrafts)if(value===t)failedDrafts.delete(key);failedDrafts.set(t.draft.id??'unsaved:'+t.epoch,t);if(valid(t))status('候选尚未保存：'+error.message+'。当前输入仍保留。',true);}finally{t.writing=undefined;}})();return t.writing;
    }
    async function saved(t){cancelScheduled(t);await persist(t);if(t.unsaved)throw Error('候选尚未保存，暂不采用正式资料。当前输入仍保留，请重试保存。');}
    function changed(t){t.preview=undefined;t.diffs=undefined;if(!adopted(t))t.draft.status=t.draft.fields.length||t.draft.items.length?'observed':'draft';
        cancelScheduled(t);const timer=host.setTimeout(()=>{timers.delete(timer);delete t.pendingTimer;void persist(t);},250);timers.add(timer);t.pendingTimer=timer;
        if(dialog){const review=dialog.querySelector('[data-evidence-diff]');if(review)review.hidden=true;}
    }
    async function readTarget(t,{updateRevision=false}={}){
        if(updateRevision&&adopted(t))throw Error('这份候选已经采用，请先另存新候选再核对新版本。');
        if(!t.draft.target.characterId){t.summary=undefined;return;}
        const summary=await getArchiveSummary(t.draft.target.characterId);if(!summary?.selected)throw Error('这位角色的完整档案没有读出来，请重新选择。');
        t.summary=summary;t.draft.target.name=summary.selected.name??t.draft.target.name;
        if(updateRevision||t.draft.target.sourceRevision===null)t.draft.target.sourceRevision=summary.runtime?.revision;
        if(updateRevision){t.draft.target.scope=scope();t.preview=undefined;await saved(t);}
    }
    async function open(options={}){
        if(disposed)throw Error('图片候选窗口已关闭。');ensure();controller?.abort();if(current){current.closed=true;cancelScheduled(current);await persist(current);}returnFocus=D.activeElement;const epoch=++serial;
        const failed=options.candidateId?failedDrafts.get(options.candidateId):!options.artwork?[...failedDrafts.values()].find(row=>row.draft.mode===(options.mode??'appearance')&&row.draft.target.characterId===(options.characterId??'')&&row.draft.target.scope===scope()):undefined;
        const loaded=failed?visualClone(failed.draft):options.candidateId?await candidates.get(options.candidateId):undefined;
        if(options.candidateId&&!loaded)throw Error('这份候选已经移除。');
        if(epoch!==serial)return {ok:false,error:'候选选择已改变，原输入仍保留。'};
        const draft=failed?.draft??(loaded?visualClone(loaded):makeDraft(Object.hasOwn(MODE_NAMES,options.mode)?options.mode:'appearance',options.characterId??''));
        const t=failed??{draft,storageRevision:loaded?.revision??0,epoch};t.closed=false;t.epoch=epoch;current=t;
        try{await readTarget(t);}catch(error){t.targetError=error.message;}
        if(options.artwork?.blob){
            const file=options.artwork.blob;const source={kind:'generated-artwork',artworkId:options.artwork.id,characterId:options.characterId,brief:options.artwork.brief??''};
            const records=await references.addImages([file],{characterId:draft.target.characterId,scope:draft.target.scope,purpose:draft.mode==='appearance'?'identity':'outfit',source});
            draft.referenceIds=records.map(row=>row.id);draft.sourceArtwork={id:options.artwork.id,name:options.artwork.name??'当前海报',brief:options.artwork.brief??''};
        }
        await captureReferences(t);
        await persist(t);if(!valid(t)||epoch!==serial)return {ok:false,error:'候选窗口已切换，原候选已保留。'};
        await render();if(!dialog.open)dialog.showModal();if(t.targetError)status(t.targetError,true);else if(t.unsaved)status('候选尚未保存，当前编辑仍保留。恢复存储后请重试保存。',true);return {ok:true,candidateId:t.draft.id};
    }
    function input(parent,title,value,onInput,{rows=3,readOnly=false}={}){
        const label=el('label',title),area=el('textarea');area.rows=rows;area.value=value??'';area.readOnly=readOnly||adopted(current);area.disabled=busy;area.oninput=()=>onInput?.(area.value);label.append(area);parent.append(label);return area;
    }
    function check(parent,title,checked,onChange){const label=el('label',undefined,'av-check'),box=el('input');box.type='checkbox';box.checked=checked;box.disabled=busy||adopted(current);if(adopted(current))box.dataset.permanentDisabled='true';box.onchange=()=>onChange(box.checked);label.append(box,el('span',title));parent.append(label);return box;}
    async function render(){
        const t=current;if(!valid(t))return;release();const body=dialog.querySelector('[data-evidence-body]');body.replaceChildren();body.append(el('h3',MODE_NAMES[t.draft.mode]));
        let summary;try{summary=await getArchiveSummary?.();}catch{summary={characters:[]};}if(!valid(t))return;
        const targetLabel=el('label',t.draft.mode==='appearance'?'要补充哪位角色':'采用到角色衣橱时再选择（可选）'),select=el('select');select.dataset.evidenceTarget='';select.setAttribute('aria-label',t.draft.mode==='appearance'?'要补充哪位角色':'采用到角色衣橱时再选择（可选）');select.append(new host.Option(t.draft.mode==='appearance'?'请选择正式角色':'只保存公共服装设计',''));
        for(const row of (summary?.characters??[]).filter(row=>!row.blocked))select.append(new host.Option(row.name,row.character_id));select.value=t.draft.target.characterId;targetLabel.append(select);body.append(targetLabel);
        select.onchange=()=>void (async()=>{if(busy)return;await saved(t);const next={draft:makeDraft(t.draft.mode,select.value),storageRevision:0,epoch:++serial};current=next;await readTarget(next);await saved(next);await render();status('已为所选角色建立新候选，上一份候选仍在记录中。');})().catch(error=>status(error.message,true));
        body.append(el('p','来源角色：'+(t.draft.target.name||'未指定')+' · 档案版本 '+(t.draft.target.sourceRevision??'未读取')+' · '+(t.draft.target.scope?'当前聊天':'未绑定聊天')));
        const controls=el('div',undefined,'av-actions');controls.append(action('保存当前候选',async()=>{await saved(t);status('候选已保存。');}),action('重新读取档案并核对版本',async()=>{await readTarget(t,{updateRevision:true});await render();status('已读取当前档案。请重新核对候选内容，再预览正式改动。');}),action('查看候选记录',()=>history(t)));body.append(controls);
        const uploadLabel=el('label','添加用于看图的原图（可多张）'),upload=el('input');upload.type='file';upload.multiple=true;upload.accept='image/png,image/jpeg,image/webp,image/avif';uploadLabel.append(upload);body.append(uploadLabel);
        if(adopted(t)){upload.disabled=true;upload.dataset.permanentDisabled='true';}
        upload.onchange=()=>void (async()=>{if(busy||!upload.files?.length)return;setBusy(true);try{
            const rows=await references.addImages([...upload.files],{characterId:t.draft.target.characterId,scope:t.draft.target.scope,purpose:t.draft.mode==='appearance'?'identity':'outfit',source:{kind:'candidate-upload',candidateId:t.draft.id}});
            t.draft.referenceIds.push(...rows.map(row=>row.id));await captureReferences(t);t.draft.observationDirty=true;changed(t);await saved(t);if(valid(t))await render();
        }catch(error){status(error.message+' 文件仍在上传框中。',true);}finally{setBusy(false);}})();
        body.append(el('p','点击“看图生成候选”会把这里选中的原图发给看图API。仅展示用途的图片不会发送。此处不会提交生图。'));
        const imageGrid=el('div',undefined,'av-source-grid');body.append(imageGrid);
        for(const referenceId of t.draft.referenceIds){
            const card=el('section',undefined,'av-item');try{const snapshot=t.draft.referenceAssets?.find(row=>row.referenceId===referenceId);const {reference,blob}=snapshot?await references.getSnapshotImage(snapshot):await references.getImage(referenceId);if(!valid(t))return;const img=el('img',undefined,'av-source-thumb'),url=host.URL.createObjectURL(blob);urls.add(url);img.src=url;img.alt=reference.name;card.append(img,el('p',reference.name));}catch(error){card.append(el('p',error.message));}
            card.append(action('本次不使用这张',async()=>{if(adopted(t))throw Error('已采用候选的来源保留，请先另存新候选再修改。');t.draft.referenceIds=t.draft.referenceIds.filter(id=>id!==referenceId);await captureReferences(t);t.draft.observationDirty=true;changed(t);await saved(t);await render();}));imageGrid.append(card);
        }
        controls.append(action('选择已保存的人物参考',()=>chooseReferences(t)));
        body.append(action('看图生成候选',()=>observe(t),{primary:true}));
        if(t.draft.uncertainties.length||t.draft.conflicts.length){const note=el('div',undefined,'av-uncertain');note.append(el('h3','这些地方还不能确定'),el('p',[...t.draft.uncertainties,...t.draft.conflicts.map(row=>typeof row==='string'?row:JSON.stringify(row))].join('\n')));body.append(note);}
        if(t.draft.mode==='appearance')paintFields(body,t);else paintItems(body,t);
        const destination=el('div',undefined,'av-actions');
        if(t.draft.mode!=='appearance')destination.append(action(t.draft.publicDesignId?'再次保存为公共服装新副本':'保存勾选项到公共服装库',()=>savePublic(t)));
        destination.append(action('预览将写入正式档案的改动',()=>preview(t),{primary:true}));body.append(destination);
        const diff=el('section',undefined,'av-candidate');diff.dataset.evidenceDiff='';diff.hidden=!t.preview;diff.append(el('h3','确认正式改动'),el('p',t.draft.mode==='appearance'?'只改勾选的事实；勾选的文学描写追加保留，未选项目原样保留。':'只新增衣橱备用套装，不改变当前穿戴，也不把图里的衣服变成角色当前已拥有的实物。'),el('pre',t.diffs?JSON.stringify(t.diffs,null,2):''),action('确认采用这些改动',()=>adopt(t),{primary:true}));body.append(diff);
        if(t.draft.status==='adopted')body.append(el('p','这份候选已经正式采用。再次修改时请先另存新候选，避免重复采用。'));
        body.append(action('另存为新候选继续修改',async()=>{await saved(t);const copy=visualClone(t.draft);delete copy.id;delete copy.revision;delete copy.adoption;copy.status='observed';const next={draft:copy,storageRevision:0,epoch:++serial};current=next;await saved(next);await render();}));
    }
    function paintFields(body,t){
        const scopeLabel=el('label','这次变化用于'),scopeChoice=el('select');for(const [value,name]of [['current','当前形象与当前状态'],['permanent','明确确认的固定外貌变化']])scopeChoice.append(new host.Option(name,value));scopeChoice.value=t.draft.changeScope;if(adopted(t)){scopeChoice.disabled=true;scopeChoice.dataset.permanentDisabled='true';}scopeChoice.onchange=()=>{t.draft.changeScope=scopeChoice.value;changed(t);};scopeLabel.append(scopeChoice);body.append(scopeLabel);
        body.append(el('p','事实和文学描写分别勾选，默认都不采用。可以先编辑内容；不确定的部位不要勾选。'));
        const oldGroups=t.summary?.selected?.visual59?.groups??t.summary?.selected?.v59?.groups??{};
        for(const row of t.draft.fields){const card=el('section',undefined,'av-candidate');card.append(el('h3',row.path[1]),el('p',row.evidence.map(e=>e.detail).filter(Boolean).join('；')||'暂无清楚的图片证据'),el('p',row.uncertainty||'请按原图核对后再勾选。','av-uncertain'));
            const prior=oldGroups[row.path[0]]?.[row.path[1]];if(prior){const details=el('details'),summary=el('summary','查看档案现有完整内容');details.append(summary,el('pre',[prior.fact,prior.prose].filter(Boolean).join('\n\n')));card.append(details);}
            check(card,'采用这项事实',row.selectFact,value=>{row.selectFact=value;changed(t);});input(card,'候选事实',row.fact,value=>{row.fact=value;changed(t);});
            check(card,'追加这项文学描写',row.selectProse,value=>{row.selectProse=value;changed(t);});input(card,'候选文学描写',row.prose,value=>{row.prose=value;changed(t);},{rows:5});body.append(card);
        }
    }
    function paintItems(body,t){
        input(body,'套装名称',t.draft.name,value=>{t.draft.name=value;changed(t);},{rows:1});input(body,'整套搭配说明',t.draft.description,value=>{t.draft.description=value;changed(t);});
        input(body,'服装分类标签（逗号分隔）',(t.draft.tags??[]).join('、'),value=>{t.draft.tags=value.split(/[、,，\n]+/).map(v=>v.trim()).filter(Boolean);changed(t);},{rows:1});
        body.append(el('p','每件物品先勾选再保存。只保存设计，遮挡或画面外部位不编造成确定事实。'));
        for(const row of t.draft.items){const card=el('section',undefined,'av-candidate');check(card,'采用这一件服装或配饰',row.selected,value=>{row.selected=value;changed(t);});
            input(card,'物品类别',row.slot,value=>{row.slot=value;changed(t);},{rows:1});input(card,'物品名称',row.name,value=>{row.name=value;changed(t);},{rows:1});input(card,'款式、材质与装饰事实',row.design.fact,value=>{row.design.fact=value;changed(t);});input(card,'完整服装文学描写',row.design.prose,value=>{row.design.prose=value;changed(t);},{rows:5});card.append(el('p',row.evidence.map(e=>e.detail).join('；')),el('p',row.uncertainty||'请核对图片实际可见部分。','av-uncertain'));body.append(card);
        }
    }
    async function observe(t){
        if(adopted(t))throw Error('这份候选已经采用，请先另存新候选。');if(!t.draft.referenceIds.length)throw Error('先添加或选择至少一张原图。');
        if(t.draft.mode==='appearance'&&!t.draft.target.characterId)throw Error('先选择要补充外貌的正式角色。');
        if(t.draft.fields.length||t.draft.items.length){await saved(t);const copy=visualClone(t.draft);delete copy.id;delete copy.revision;delete copy.adoption;t={draft:copy,storageRevision:0,epoch:++serial};current=t;await saved(t);await render();}
        await captureReferences(t);const images=await references.images(t.draft.referenceIds,{snapshots:t.draft.referenceAssets});if(images.some(row=>row.reference.purpose==='display'))throw Error('仅展示的图不能发给看图API。请先修改用途，再明确选择。');
        if(images.length>6)throw Error('一次看图最多6张。全部原图仍保留，请分组建立候选。');
        controller=new host.AbortController();const signal=controller.signal;const target=visualClone(t.draft.target);if(target.sourceRevision===null)delete target.sourceRevision;
        const payload={images:images.map(({id,blob})=>({id,blob})),target,requestedFields:archiveFieldCatalog(),
            artworkId:t.draft.sourceArtwork?.id,brief:t.draft.sourceArtwork?.brief};status('正在看图，原图和当前输入已保留…');
        const callback=t.draft.mode==='appearance'?observeCharacterImages:t.draft.mode==='artwork'?proposeWardrobeFromArtwork:observeOutfitImages;if(typeof callback!=='function')throw Error('请先连接支持看图的提示词API。');
        const result=await callback(payload,signal);signal.throwIfAborted();
        t.draft.fields=(result.fields??[]).map(row=>({...visualClone(row),selectFact:false,selectProse:false}));t.draft.items=(result.items??[]).map(row=>({...visualClone(row),selected:false}));
        t.draft.name=result.name??t.draft.name;t.draft.description=result.description??t.draft.description;t.draft.tags=result.tags??[];t.draft.uncertainties=result.uncertainties??[];t.draft.conflicts=result.conflicts??[];t.draft.receipt={...result.receipt,observedAt:Date.now()};t.draft.observationDirty=false;t.draft.status='observed';t.preview=undefined;await saved(t);
        if(valid(t)){await render();status('候选已生成并单独保存。逐项编辑、勾选后，再预览正式改动。');}
    }
    function checkTarget(t){if(!valid(t)||t.draft.target.scope!==scope())throw Error('聊天或角色已切换，候选仍保留，请回原聊天核对。');if(!t.draft.target.characterId||!Number.isSafeInteger(t.draft.target.sourceRevision))throw Error('先选择正式角色并读取完整档案版本。');if(adopted(t))throw Error('这份候选已经采用，请另存新候选再修改。');}
    async function preview(t){
        checkTarget(t);await saved(t);const proposal=candidateProposal(t.draft);if(!proposal.fields.length&&!proposal.items.length)throw Error('先勾选要采用的事实、文学描写或服装。');
        const bridge=getCoreBridge?.();if(!bridge?.previewVisualProposal)throw Error('请先更新并启用V4.3.0角色档案Core。');const result=await bridge.previewVisualProposal(proposal);if(result?.ok===false)throw Error(result.error||'正式改动预览失败，候选仍保留。');checkTarget(t);
        t.preview=result.proposal??proposal;t.diffs=result.diffs??[];await render();status('已展示正式改动。确认后才会写入角色档案。');
    }
    async function adopt(t){
        checkTarget(t);if(!t.preview)throw Error('先预览当前候选的正式改动。');const bridge=getCoreBridge?.();if(!bridge?.applyVisualProposal)throw Error('正式采用接口尚未就绪。');
        const result=await bridge.applyVisualProposal({proposal:t.preview,selectedPaths:t.preview.fields?.map(row=>row.path)??[],selectedItemIndexes:(t.preview.items??[]).map((_,index)=>index),confirmed:true});
        if(result?.ok===false)throw Error(result.error||'采用失败，当前候选和输入仍保留。');
        t.draft.status='adopted';t.draft.adoption={at:Date.now(),revision:result.revision,result:visualClone(result)};t.preview=undefined;await persist(t);try{await onChange({kind:'formal-proposal-adopted',characterId:t.draft.target.characterId,result});}catch{}
        if(valid(t)){await render();status(t.unsaved?'正式采用已成功，但候选的本机标记尚未保存，请重试保存候选，不要重复采用。':t.draft.mode==='appearance'?'所选事实和文学描写已正式采用，其它档案内容保留。':'备用套装已加入角色衣橱，当前穿戴没有改变。');}
    }
    async function savePublic(t){
        await saved(t);const items=t.draft.items.filter(row=>row.selected);if(!t.draft.name.trim())throw Error('先填写套装名称。');if(!items.length)throw Error('至少勾选一件要保存的服装。');
        const record=await wardrobe.save({name:t.draft.name,description:t.draft.description,tags:t.draft.tags,items:items.map(({selected,...row})=>row),referenceIds:[...t.draft.referenceIds],source:{kind:t.draft.mode==='artwork'?'artwork-observation':'image-observation',candidateId:t.draft.id,target:t.draft.target,receipt:t.draft.receipt,referenceAssets:visualClone(t.draft.referenceAssets??[]),uncertainties:t.draft.uncertainties}});
        t.draft.publicDesignId=record.id;if(!adopted(t))t.draft.status='saved-public';await persist(t);try{await onChange({kind:'clothing-candidate-saved',record});}catch{}await render();status('所选服装设计已保存到公共库，没有改角色当前穿戴。');
    }
    async function chooseReferences(t){
        if(adopted(t))throw Error('已采用候选的来源保留，请先另存新候选再修改。');
        const rows=await references.listForCharacter(t.draft.target.characterId,{scope:scope(),includeUnassigned:true}),body=dialog.querySelector('[data-evidence-body]');body.replaceChildren(el('h3','选择用于看图的原图'));const chosen=new Set(t.draft.referenceIds);
        for(const row of rows.filter(row=>row.purpose!=='display'))check(body,row.name,chosen.has(row.id),value=>value?chosen.add(row.id):chosen.delete(row.id));
        body.append(el('p','仅展示的图没有列在这里。可先到人物参考图组修改用途。'),action('使用所选原图',async()=>{t.draft.referenceIds=[...chosen];await captureReferences(t);t.draft.observationDirty=true;changed(t);await saved(t);await render();}),action('返回候选',render));
    }
    async function history(t){
        await saved(t);const rows=await candidates.listFor({scope:scope()}),body=dialog.querySelector('[data-evidence-body]');body.replaceChildren(el('h3','已保存候选'));
        for(const row of rows)body.append(action((row.target.name||'公共设计')+' · '+MODE_NAMES[row.mode]+' · '+(row.name||row.status),()=>open({candidateId:row.id})));
        for(const [key,row]of failedDrafts)if(row.draft.target.scope===scope())body.append(action('未保存 · '+(row.draft.target.name||'公共设计')+' · '+MODE_NAMES[row.draft.mode],()=>open({candidateId:key})));
        body.append(action('返回当前候选',render));
    }
    return {open,close,dispose(){disposed=true;controller?.abort();for(const timer of timers)host.clearTimeout(timer);timers.clear();close();dialog?.remove();style?.remove();failedDrafts.clear();}};
}
