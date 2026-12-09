import {comicSpec, comicSourceKey, comicFingerprint, drawComicPage, comicPageBlob, comicPageAsset, comicLettering, COMIC_MAX_TEXTS, COMIC_TEXT_TYPES, COMIC_TEXT_ANCHORS} from './comics.js';
import {MANGA_STYLES,MANGA_FLOWS,MANGA_FONTS} from './manga-lettering.js';
import {prepareComicImages,encodeComicProject,decodeComicProject,COMIC_SOURCE_MODES,comicPagesZip} from './comic-project.js';
import {withComicPanelLayout,comicContinuityReport,normalizeComicCells,movedComicCell,readComicLayoutTemplate,withComicPageTemplate,withComicPageDecoration,pageGeometry} from './comic-layout.js';
import {comicPageDecoration,comicForegroundAssetIds,validComicForegroundPixels} from './comic-page-layers.js';
import {mountComicLayerControls} from './comic-layer-controls.js';
import {readCatalogResource,exportResourcePackage,parseResourcePackage,RESOURCE_PACKAGE_LIMIT} from './resource-exchange.js';
import {wholeComicPagePlan,assertWholePageConnection} from './comic-page-plan.js';
import {compileMossComicLayout,MOSS_LAYOUT_REFERENCE} from './moss-layout.js';
import {comicContinuationContext,comicSourceSnapshot,appendComicBatch,comicBatchIndices,applyComicBatchEdits,longComicRecord} from './comic-book.js';
import {comicPageEffects,setComicEffects,clearComicPageEffects,COMIC_COLOUR_MODES} from './comic-colour.js';
import {diagnoseComicFont} from './comic-font-check.js';
import {importComicFont,validateComicFontAssets,loadComicFontAssets,usedComicFontIds} from './comic-font-assets.js';
import {withComicContinuityRole,previousComicContinuity,comicContinuityChanges} from './comic-continuity.js';
import {openComicContinuityEditor} from './comic-continuity-view.js';
import {artistScheduleNote,artistSettlement} from './artist-schedule.js';

const needsComicScan = panel => panel.imageId && !panel.textBaked && panel.letters.some(letter=>letter.anchor!=='margin' && letter.text.trim());
const workGeneration = record => record.generationBaseline ?? record.panels.find(panel=>panel.imageId && panel.generation?.model)?.generation;

function generationBaseline(generation) {
    if (!generation?.model) return;
    const {model,imageProvider,imageProtocol,requestStyle,referenceSettings,referenceImageHash,referenceUsage,referenceTransport,styleReferenceMode,draw,
        nativeOptions,naiModel,naiReference,naiAdvanced,naiAdjustment,naiParameterDecision,naiParameterBaseDraw,naiParameterBinding,naiRelayTransport,naiRelayPayload,otherSize,otherReply,comfyWorkflow,comfyPromptMode,
        preparedVibes,vibeSnapshot,vibeReferences,scope,cardKey}=generation;
    return {model,imageProvider,imageProtocol,requestStyle,referenceSettings,referenceImageHash,referenceUsage,referenceTransport,styleReferenceMode,draw,
        nativeOptions,naiModel,naiReference,naiAdvanced,naiAdjustment,naiParameterDecision,naiParameterBaseDraw,naiParameterBinding,naiRelayTransport,naiRelayPayload,otherSize,otherReply,comfyWorkflow,comfyPromptMode,
        preparedVibes,vibeSnapshot,vibeReferences,scope,cardKey};
}

function sourceScope(source,fallback) {
    if(typeof fallback==='string' && fallback)return fallback;
    try {
        const key=JSON.parse(source.key);
        if(Array.isArray(key) && key.length>=5)return JSON.stringify(key.slice(0,3));
    }catch{}
    return '';
}

export function createComicView({host,field,library,isActive,busy,sceneSelection,matches,requestPlan,renderImage,draftTrace=()=>undefined,
    generationOptions,prepareImage,reviewImages,scanArt,autoScan,run,stage,status,confirm,uniqueId,download,insert,openRevision,
    stageReturnedPanel,finishReturnedPanel,reservePanelArtistSchedule,moss,
    recoverPhase=(_signal,{attempt})=>attempt(),scope=()=>'',analyzeLayout,draftDialogue,requestContinuation,getCreationIdentity,onProject}) {
    const {document,Option} = host;
    let session, readVersion = 0, paintVersion = 0, readerClose,projectTools,layerControls;
    const auxiliaryDialogs=new Set();
    function trackDialog(modal){auxiliaryDialogs.add(modal);modal.addEventListener('close',()=>auxiliaryDialogs.delete(modal),{once:true});return modal;}
    const tool={};
    let mossCheck;
    function updateMossChoice(){
        if(!tool.mossCanvas)return;
        const choices=moss.choices(),selected=tool.mossCanvas.value;
        const signature=JSON.stringify(choices);
        if(signature!==tool.mossCanvasSignature){
            tool.mossCanvasSignature=signature;
            tool.mossCanvas.replaceChildren(new Option('选择实际送模型的宽高节点',''),...choices.map(row=>new Option(row.label,row.node)));
            if(choices.some(row=>row.node===selected))tool.mossCanvas.value=selected;
        }
        if(mossCheck&&!mossCheck.valid()){
            mossCheck=undefined;
            tool.mossConfirm.checked=false;
            tool.mossPreview.hidden=true;tool.mossPreview.textContent='';
            tool.mossStatus.textContent='接入点或工作流已改变，尚未确认本次 MOSS 布局。请重新检查和审阅。';
        }
        const supported=!!session?.record&&!session.local;
        for(const control of [tool.mossCanvas,tool.mossLettering,tool.mossConfirm,tool.mossCheck])control.disabled=!supported||busy();
        tool.mossGenerate.disabled=!supported||busy()||!mossCheck?.valid()||!tool.mossConfirm.checked||
            !tool.mossLettering.value||tool.mossCanvas.value!==mossCheck.binding.canvas.node;
    }
    function invalidateMossPreview(message){
        mossCheck=undefined;
        tool.mossPreview.textContent='';tool.mossPreview.hidden=true;
        tool.mossStatus.textContent=message??'尚未检查当前工作流的 MOSS 正向输入、实际画幅和输出。';
        updateMossChoice();
    }
    function mountMoss(parent){
        if(!moss)return;
        const group=document.createElement('details'),summary=document.createElement('summary'),intro=document.createElement('p'),guide=document.createElement('a');
        group.className='studio-stack';summary.textContent='MOSS 整页漫画';intro.className='studio-note';
        intro.textContent='请先在连接设置明确选择 ComfyUI 接入点、工作流、单一正向文本输入及输出节点。仅在你已核实所选工作流支持 MOSS Layout Prompts 后检查。逐格和通用整页仍各自可选。';
        guide.href='https://github.com/OpenMOSS/MOSS-Image/blob/'+MOSS_LAYOUT_REFERENCE.commit+'/USERGUIDE.md#layout-prompts-experimental';
        guide.textContent='OpenMOSS 固定版布局契约';guide.target='_blank';guide.rel='noopener noreferrer';
        group.append(summary,intro,guide);parent.append(group);
        const add=(tag,name,label)=>{
            const elem=document.createElement(tag);elem.dataset.field=name;
            if(tag==='select'||tag==='input'){
                const wrapper=document.createElement('label');wrapper.append(label,elem);group.append(wrapper);
            }else{if(label)elem.textContent=label;group.append(elem);}
            return elem;
        };
        tool.mossCanvas=add('select','mossComicCanvas','实际送模型的宽高节点');
        tool.mossLettering=add('select','mossComicLettering','对白与拟声采用方式');
        tool.mossLettering.replaceChildren(new Option('选择文字路径',''),new Option('独立后叠字','local'),new Option('内嵌文字到 MOSS','baked'));
        tool.mossConfirm=add('input','mossComicConfirm','我已核实所选工作流的正向输入支持 MOSS 结构化布局');tool.mossConfirm.type='checkbox';
        tool.mossCheck=add('button','mossComicCheck','检查当前 MOSS 接入点与工作流');tool.mossCheck.type='button';
        tool.mossGenerate=add('button','mossComicGenerate','预览并审阅 MOSS 整页 · 1 张');tool.mossGenerate.type='button';
        tool.mossStatus=add('p','mossComicStatus');tool.mossStatus.className='studio-note';tool.mossStatus.setAttribute('role','status');
        tool.mossPreview=add('pre','mossComicPreview');tool.mossPreview.className='studio-prompt-view';tool.mossPreview.style.whiteSpace='pre-wrap';
        tool.mossCanvas.onchange=()=>invalidateMossPreview();tool.mossConfirm.onchange=()=>invalidateMossPreview();
        tool.mossLettering.onchange=()=>{tool.mossPreview.hidden=true;tool.mossPreview.textContent='';updateMossChoice();};
        group.addEventListener('toggle',updateMossChoice);
        tool.mossCheck.onclick=()=>run(async signal=>{
            invalidateMossPreview('正在检查当前工作流与服务端节点目录…');
            try{
                if(!tool.mossConfirm.checked)throw Error('请明确核实当前工作流支持 MOSS Layout Prompts。');
                const choice=tool.mossCanvas.value;
                mossCheck=await moss.check(choice,signal);
                if(!tool.mossConfirm.checked||tool.mossCanvas.value!==choice||!mossCheck.valid())throw Error('检查期间画布、接入点或工作流已变更，请重新检查。');
                const {canvas,positive}=mossCheck.binding;
                tool.mossStatus.textContent='结构可编译 · '+mossCheck.address+' · '+mossCheck.version+' · '+mossCheck.workflow.name+' · '+
                    canvas.width+' × '+canvas.height+' · 正向 #'+positive.node+'.'+positive.key+' · 工作流 SHA-256 '+mossCheck.workflowSha256+
                    '。布局支持依据你的确认，节点目录仅核对实际字段。实际模型执行待验。';
            }catch(error){invalidateMossPreview(error.message);throw error;}
            finally{updateMossChoice();}
        });
        tool.mossGenerate.onclick=()=>run(async signal=>{
            const checked=mossCheck,target=session;
            if(!checked?.valid()||!tool.mossConfirm.checked||checked.binding.canvas.node!==tool.mossCanvas.value){
                invalidateMossPreview('接入点、工作流或画布已改变，须重新检查与审阅。');throw Error(tool.mossStatus.textContent);
            }
            if(!target?.record||target.local)throw Error('请先打开正文逐格的已保存分镜。');
            await target.write;
            const record=target.record,page=target.page,lettering=tool.mossLettering.value;
            const pageSource=record.panels[page*specOf(record).cells.length]?.sourceSnapshot??target.source;
            const valid=()=>target===session&&record===target.record&&page===target.page&&sourceSelected(target)&&matches(pageSource)&&
                checked.valid()&&checked===mossCheck&&tool.mossConfirm.checked&&tool.mossLettering.value===lettering&&tool.mossCanvas.value===checked.binding.canvas.node;
            if(!valid())throw Error('原分镜、接入点或工作流已改变，请重新检查与审阅。');
            const layout=compileMossComicLayout(record,page,{...checked.binding.canvas,lettering});
            const textList=(title,list)=>title+'\n'+(list.map(row=>row.text).join('\n')||'（无）');
            const paths=textList('送入 MOSS 内嵌文字',layout.modelLetters)+'\n\n'+textList('本地独立叠字',layout.localLetters);
            tool.mossPreview.textContent=paths+'\n\n'+layout.prompt;tool.mossPreview.hidden=false;
            const panel=wholeComicPagePlan(record,page,{bakedText:lettering==='baked'});
            const result=await moss.draw(checked,layout,{record,page,panel,pageSource,lettering,paths,valid},signal);
            if(target===session&&scope()===record.scope)await openProject(result.projectId);
        });
        invalidateMossPreview();
    }
    function sourceToolVisibility(){
        const mode=tool.mode?.value??'panels';
        if(tool.uploadRow)tool.uploadRow.hidden=mode==='panels';
        if(tool.sourceBakedRow)tool.sourceBakedRow.hidden=mode==='panels';
        if(tool.wholeGenerate)tool.wholeGenerate.hidden=!session?.record||!!session.local;
        if(tool.wholeBakedRow)tool.wholeBakedRow.hidden=!session?.record||!!session.local;
    }
    function syncEffectControls(){
        if(!session?.record||!tool.colour)return;
        const record=session.record,pageOnly=tool.effectScope?.value==='page',effects=pageOnly?comicPageEffects(record,session.page):comicPageEffects({...record,pageEffects:{}},0);
        tool.colour.value=effects.colour;
        if(tool.toneEnabled)tool.toneEnabled.checked=effects.screentone.enabled;
        if(tool.toneDensity)tool.toneDensity.value=String(effects.screentone.density);
        if(tool.toneThreshold)tool.toneThreshold.value=String(effects.screentone.threshold);
        if(tool.toneAngle)tool.toneAngle.value=String(effects.screentone.angle);
        if(tool.palette)tool.palette.value=effects.palette.join(', ');
        if(tool.effectNote)tool.effectNote.textContent=pageOnly?'本次只改第 '+(session.page+1)+' 页。原图和生图提示词不变。':
            '修改全书默认后期；已有单独设置的页面继续保留自己的效果。原图和生图提示词不变。';
    }
    const selected = target => target?.record?.panels.find(panel => panel.id === target.panel);
    const specOf = record => comicSpec(record.layout,record.pages,record);
    const paneActive = target => isActive() && target === session && (!target?.record?.longForm||!scope()||!target.record.scope||scope()===target.record.scope);
    const readImage = (target,id) => target.pending.get(id) ?? library.getComicArt(id);
    const sourceSelected = target => {
        if(target?.local)return !target.scope||!scope()||target.scope===scope();
        if(target?.record?.longForm)return !target.record.scope||!scope()||target.record.scope===scope();
        try { return matches(target.source) && comicSourceKey(sceneSelection())===target.key; }
        catch { return false; }
    };
    const rangeFor = target => {
        const columns = specOf(target.record).cells.length;
        const start = target.page*columns;
        return {start,end:start+columns};
    };
    const drawRangeFor=target=>target.batchRange??{fromPage:target.page+1,toPage:target.page+1};
    const pendingIndices=target=>target.record.longForm||target.batchRange?comicBatchIndices(target.record,drawRangeFor(target)):
        target.record.panels.flatMap((panel,index)=>panel.imageId&&!panel.artNeedsUpdate?[]:[index]);

    function availability() {
        updateMossChoice();
        const current = selected(session), locked = busy();
        const record = session?.record;
        layerControls?.availability();
        field('comicApplyLetterStyle').hidden=!record;
        field('comicPlan').disabled = locked || !session || session.loading || !!session.local;
        if(tool.upload)tool.upload.disabled=locked;
        if(tool.importProject)tool.importProject.disabled=locked;
        if(tool.wholeGenerate)tool.wholeGenerate.disabled=locked||!record||!!session.local;
        for(const name of ['appendBatch','applyBatchRange','applyEffects','resetPageEffects'])if(tool[name])tool[name].disabled=locked||!record;
        for(const name of ['effectScope','colour','palette','toneEnabled','toneDensity','toneThreshold','toneAngle','appendPages','appendBrief','batchFrom','batchTo'])if(tool[name])tool[name].disabled=locked||!record;
        for(const name of ['exportProject','exportBook','layoutApply','replace','colour','empty','baked','continuity','continuityState'])if(tool[name])tool[name].disabled=locked||!record;
        if (!record || !current) return;
        const {start,end} = rangeFor(session), index = record.panels.indexOf(current);
        const pageIncomplete=record.panels.slice(start,end).some(panel=>!panel.imageId&&!panel.empty);
        for (const [name,inactive] of Object.entries({
            comicGenerate:!!session.local||!pendingIndices(session).length,
            comicSingle:!!session.local, comicUndo:!current.previousImageId,
            comicEarlier:index <= start,comicLater:index >= end-1,
            comicPreviousPage:session.page<=0,comicNextPage:session.page>=record.pages-1,
            comicAddLetter:current.letters.length >= (record.sourceMode==='whole-page'?48:COMIC_MAX_TEXTS),
            comicScan:!record.panels.slice(start,end).some(needsComicScan),
            comicExport:pageIncomplete,
            ...(insert && {comicInsert:pageIncomplete})
        })) field(name).disabled = locked || inactive;
    }

    async function paint(target) {
        if (!paneActive(target) || !target.record) return;
        const version = ++paintVersion;
        const {page,record}=target;
        const canvas = document.createElement('canvas');
        try {
            const hitMap=await drawComicPage(host,canvas,specOf(record),page,record.panels,id=>readImage(target,id));
            if (version !== paintVersion || !paneActive(target)) return;
            const displayed = field('comicCanvas');
            displayed.width = canvas.width;
            displayed.height = canvas.height;
            displayed.getContext('2d')?.drawImage(canvas,0,0);
            target.hitMap=hitMap;
            layerControls?.painted({page,record},hitMap);
            const warnings=[...new Set(hitMap.flatMap(hit=>hit.rows.map(row=>row.warning).filter(Boolean)))];
            if(warnings.length)field('comicWorkStatus').textContent+=' · '+warnings.join('；');
            if(hitMap.missingForeground?.length)field('comicWorkStatus').textContent+=' · '+hitMap.missingForeground.length+' 份前景素材缺失或无法读取。';
        } catch(error) {
            if (version === paintVersion && paneActive(target)) field('comicWorkStatus').textContent = '预览失败 · ' + error.message;
        }
    }

    function rowsForLetters(target,panel) {
        const rows = field('comicLetters');
        rows.replaceChildren(...panel.letters.map((entry,index) => {
            const row = document.createElement('fieldset'), label = document.createElement('legend');
            row.className = 'studio-card studio-grid';
            label.textContent = '文字 ' + (index+1);
            row.append(label);
            for (const [key,choices,name] of [['type',COMIC_TEXT_TYPES,'类型'],['anchor',COMIC_TEXT_ANCHORS,'落字偏好']]) {
                const wrapper = document.createElement('label'), control = document.createElement('select');
                wrapper.textContent = name;
                control.replaceChildren(...Object.entries(choices).map(([id,title])=>new Option(title,id)));
                control.value = entry[key];
                control.dataset.lock = ''; control.disabled = busy();
                control.onchange = () => editLetter(target,panel.id,index,{[key]:control.value});
                wrapper.append(control); row.append(wrapper);
            }
            const input = document.createElement('textarea'), remove = document.createElement('button');
            input.rows = 3; input.maxLength = 1000; input.value = entry.text;
            input.setAttribute('aria-label','漫画文字内容');
            input.dataset.lock = ''; input.disabled = busy();
            input.onchange = () => editLetter(target,panel.id,index,{text:input.value});
            remove.type = 'button'; remove.textContent = '移除此条';
            remove.dataset.lock = ''; remove.disabled = busy();
            remove.onclick = () => void editPanel(target,panel.id,row => ({...row,letters:row.letters.filter((_,i)=>i!==index)}),true);
            row.append(input,remove);
            const advanced=document.createElement('details'),summary=document.createElement('summary');summary.textContent='气泡、说话者与精确位置';advanced.append(summary);
            const fontChoices={...MANGA_FONTS,...Object.fromEntries((target.record.fontAssets??[]).map(asset=>[asset.id,'本书 · '+asset.name]))};
            for(const [key,title,choices] of [['style','样式',MANGA_STYLES],['flow','文字方向',MANGA_FLOWS],['font','字体',fontChoices]]){
                const label=document.createElement('label'),select=document.createElement('select');label.textContent=title;
                select.replaceChildren(...Object.entries(choices).map(([id,text])=>new Option(text,id)));select.value=entry[key]??(key==='font'?'sans':'auto');
                select.disabled=busy();select.onchange=()=>editLetter(target,panel.id,index,{[key]:select.value});label.append(select);advanced.append(label);
            }
            const manageFonts=document.createElement('button');manageFonts.type='button';manageFonts.textContent='管理本书字体（可选）';manageFonts.disabled=busy();manageFonts.onclick=()=>openFontManager();advanced.append(manageFonts);
            const speakerLabel=document.createElement('label'),speaker=document.createElement('select');speakerLabel.textContent='说话者／声源';
            const people=panel.scene.characters??[];
            speaker.replaceChildren(new Option('旁白／未确认',''),...people.map(p=>new Option(p.label||p.id,p.id)));
            if(entry.speaker&&!people.some(p=>p.id===entry.speaker))speaker.append(new Option(entry.speaker,entry.speaker));
            speaker.value=entry.speaker??'';speaker.disabled=busy();speaker.onchange=()=>editLetter(target,panel.id,index,{speaker:speaker.value});speakerLabel.append(speaker);advanced.append(speakerLabel);
            for(const [key,title,min,max,step,defaultValue] of [['scale','字号倍率',.6,2.5,.1,1],['rotation','旋转角度',-75,75,1,0],['curve','拟声弧度（-1—1）',-1,1,.1,0],['outline','白字黑描边粗细',.04,.3,.01,.13]]){
                const label=document.createElement('label'),control=document.createElement('input');label.textContent=title;control.type='number';
                Object.assign(control,{min,max,step,value:entry[key]??defaultValue,disabled:busy()});control.onchange=()=>editLetter(target,panel.id,index,{[key]:Number(control.value)});label.append(control);advanced.append(label);
            }
            for(const [key,title] of [['position','文字左上坐标 x,y（0—1000，留空自动）'],['target','尾线／声源坐标 x,y（0—1000，留空识别）']]){
                const label=document.createElement('label'),control=document.createElement('input');label.textContent=title;control.value=entry[key]?.join(',')??'';control.disabled=busy();
                control.onchange=()=>{const parts=control.value.trim()?control.value.split(/[,，\s]+/).map(Number):undefined;void editLetter(target,panel.id,index,{[key]:parts});};label.append(control);advanced.append(label);
            }
            const locate=document.createElement('button'),reset=document.createElement('button');locate.type=reset.type='button';locate.textContent='点图定位这条文字';reset.textContent='恢复自动定位';
            locate.disabled=reset.disabled=busy();locate.onclick=()=>{target.placing={panelId:panel.id,index};status('请在这格画面中点选文字左上角；不调用生图。');};
            reset.onclick=()=>editLetter(target,panel.id,index,{position:undefined,target:undefined,locked:false});advanced.append(locate,reset);
            const lockLabel=document.createElement('label'),lock=document.createElement('input');lock.type='checkbox';lock.checked=!!entry.locked;lockLabel.className='studio-check';
            lockLabel.append(lock);const lockText=document.createElement('span');lockText.textContent='锁定当前位置';lockLabel.append(lockText);advanced.append(lockLabel);
            lock.onchange=()=>{const hit=target.hitMap?.find(h=>h.panelId===panel.id),placed=hit?.rows.find(r=>r.entryIndex===index&&!r.margin);
                if(lock.checked&&!entry.position&&!placed){lock.checked=false;status('先在图上为这条文字选位置，再锁定。','warning');return;}
                const position=entry.position??(placed?[Math.round((placed.x-hit.art.x)/hit.art.width*1000),Math.round((placed.y-hit.art.y)/hit.art.height*1000)]:undefined);
                void editLetter(target,panel.id,index,{locked:lock.checked,...(lock.checked?{position}:{} )});};
            const checkFont=document.createElement('button');checkFont.type='button';checkFont.textContent='检查这条文字是否可能缺字（可选）';checkFont.onclick=async()=>{
                checkFont.disabled=true;
                try{await target.write;const current=target.record.panels.find(p=>p.id===panel.id)?.letters[index];if(!current)throw Error('这条文字已移除，请重新选择。');const originalText=current.text;
                    await loadComicFontAssets(host,target.record.fontAssets??[],usedComicFontIds([{letters:[current]}]));
                    const result=await diagnoseComicFont(host,originalText,{font:current.font??'sans'});
                    if(target!==session||target.record.panels.find(p=>p.id===panel.id)?.letters[index]?.text!==originalText){status('文字已改变，请重新检查。','warning');return;}
                    status(result.note+(result.probableMissing.length?' 需核对：'+result.probableMissing.join(' '):'')+(result.remaining?' 本次检查前300种字形，其余可继续分条检查。':''),result.probableMissing.length?'warning':'success');
                }catch(error){status(error.message,'warning');}finally{checkFont.disabled=false;}
            };advanced.append(checkFont);
            row.append(advanced);
            return row;
        }));
    }

    function render(target,updateEditor=true) {
        if (!paneActive(target)) return;
        const record = target.record, current = selected(target);
        layerControls?.sync(record&&current?{record,page:target.page}:undefined);
        field('comicEditor').hidden = !record || !current;
        if (!record || !current) { availability();onProject?.(''); return; }
        const done = record.panels.filter(panel=>panel.imageId).length;
        const left = record.panels.filter(p=>!p.imageId||p.artNeedsUpdate).length,batchLeft=pendingIndices(target).length;
        if(tool.mode)tool.mode.value=record.sourceMode??'panels';
        sourceToolVisibility();
        if(tool.note)tool.note.textContent=target.local?'已导入的图可直接排版和导出。':'先做分镜，再审阅提示词。改对白只会更新排版。';
        syncEffectControls();
        if(tool.bookTools)tool.bookTools.hidden=(record.sourceMode??'panels')!=='panels';
        if(tool.startBook)tool.startBook.hidden=!!record.longForm;
        if(tool.batchFrom)tool.batchFrom.value=String(drawRangeFor(target).fromPage);
        if(tool.batchTo)tool.batchTo.value=String(drawRangeFor(target).toPage);
        if(tool.bookSummary)tool.bookSummary.textContent=record.longForm?'已有 '+record.pages+' 页、'+record.panels.length+' 格。':'保存当前分镜后，可以选新正文继续画。每批最多 12 格。';
        if(tool.baked)tool.baked.checked=!!current.textBaked;
        if(tool.empty)tool.empty.checked=!!current.empty;
        if(tool.confirmContinuity)tool.confirmContinuity.checked=!!current.continuityConfirmed;
        if(tool.frame)tool.frame.value=(current.frame??specOf(record).cells[record.panels.indexOf(current)%specOf(record).cells.length]).map(n=>Math.round(n*1000)).join(', ');
        if(tool.crop)tool.crop.value=current.crop?.map(n=>Math.round(n*1000)).join(', ')??'';
        if(tool.fit)tool.fit.value=current.fit??'contain';
        if(tool.shape)tool.shape.value='keep';
        if(tool.avoid)tool.avoid.value=current.letteringAvoid?.map(box=>box.join(',')).join('\n')??'';
        if(target.local)field('comicSource').textContent=COMIC_SOURCE_MODES[record.sourceMode]||'导入漫画项目';
        else if(record.longForm){try{const source=sceneSelection();field('comicSource').textContent='长篇项目 · '+record.pages+'页；下一批使用当前选择的第 '+source.index+' 楼正文。';}catch{field('comicSource').textContent='长篇项目 · '+record.pages+'页；请先确认本次正文片段，再追加分镜。';}}
        field('comicTitle').textContent = '漫画分镜';
        if(field('comicAdaptation')){
            field('comicAdaptation').textContent=record.adaptation??'';
            field('comicAdaptationBox').hidden=!record.adaptation;
        }
        const visiblePanels=record.longForm?record.panels.slice(target.page*specOf(record).cells.length,(target.page+1)*specOf(record).cells.length):record.panels;
        if(field('comicStoryboard'))field('comicStoryboard').replaceChildren(...visiblePanels.map(panel=>{
            const index=record.panels.indexOf(panel);
            const button=document.createElement('button');
            const title=document.createElement('strong'),quote=document.createElement('span');
            button.type='button';button.setAttribute('aria-pressed',String(current.id===panel.id));
            title.textContent='第 '+(index+1)+' 格 · '+(panel.imageId?'已放图':'待画');
            quote.textContent=panel.scene.sourceQuote || panel.scene.base;
            button.append(title,quote);
            button.onclick=()=>{target.page=Math.floor(index/specOf(record).cells.length);target.panel=panel.id;render(target);
                field('comicStoryboard').querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});};
            return button;
        }));
        field('comicWorkStatus').textContent = (target.local?'已放图 ':'已画 ') + done + ' / ' + record.panels.length + ' 格'
            + (record.longForm?' · 本批第 '+drawRangeFor(target).fromPage+'—'+drawRangeFor(target).toPage+' 页':'')
            + (record.panels.some(p=>p.artNeedsUpdate)?' · 有画面要求已修改，待确认重画':'')+(target.unsaved ? ' · 本次修改暂存在当前工坊' : '');
        field('comicGenerate').textContent = record.longForm||target.batchRange?'审阅第 '+drawRangeFor(target).fromPage+'—'+drawRangeFor(target).toPage+' 页 · '+batchLeft+' 张':done ? '继续生成未画分格 · ' + left + ' 张' : '确认分镜并生成 · ' + left + ' 张';
        field('comicGenerate').hidden = !batchLeft||!!target.local;
        field('comicSingle').hidden=!!target.local;
        if(field('comicQueue'))field('comicQueue').disabled=!!target.local||busy();
        field('comicSingle').textContent = current.imageId ? '重画这格' : '生成这格';
        if (openRevision) {
            field('comicRepeat').hidden = !current.generation?.requestPlan?.base;
            field('comicAiRevision').hidden = !(current.generation?.requestPlan?.shot ?? current.scene?.shot);
            if(target.local){field('comicRepeat').hidden=true;field('comicAiRevision').hidden=true;field('comicManualRevision').hidden=true;}
            else field('comicManualRevision').hidden=false;
        }
        field('comicUndo').hidden = !current.previousImageId;
        field('comicPage').replaceChildren(...Array.from({length:record.pages},(_,i)=>new Option('第 '+(i+1)+' 页',String(i))));
        field('comicPage').value = String(target.page);
        const {start,end} = rangeFor(target);
        field('comicPanel').replaceChildren(...record.panels.slice(start,end).map((panel,i) =>
            new Option('第 '+(start+i+1)+' 格'+(panel.imageId ? ' · 已画' : ''),panel.id)));
        field('comicPanel').value = target.panel;
        field('comicQuote').textContent = current.scene.sourceQuote;
        if (updateEditor) {
            if(field('comicReading'))field('comicReading').value=record.readingDirection??'ltr';
            if(field('comicFlow'))field('comicFlow').value=record.letterFlow??'horizontal';
            if(field('comicLetterStyle'))field('comicLetterStyle').value=record.letteringStyle??'subtitle';
            field('comicScene').value = current.scene.base;
            field('comicFraming').value = current.scene.shot.framing;
            if(field('comicBeat'))field('comicBeat').value=current.beat??'';
            if(field('comicContinuity'))field('comicContinuity').value=current.continuity??'';
            rowsForLetters(target,current);
        }
        availability();
        onProject?.(record.historyId??'');
        void paint(target);
    }

    async function refresh(reopen = false) {
        if (!isActive()) return;
        if(session?.record?.scope&&scope()&&session.record.scope!==scope()){session=null;readVersion++;paintVersion++;}
        if((session?.local||session?.record?.longForm)&&sourceSelected(session)){
            if(reopen&&session.conflict){await openProject(session.key);return;}
            render(session,false);return;
        }
        if(!session){
            let key;try{key=host.localStorage?.getItem(localPointer());}catch{}
            if(key){try{if(await openProject(key))return;}catch{/* The local pointer is optional; never hides the normal editor. */}}
        }
        const request = ++readVersion;
        let source;
        try {
            source = sceneSelection();
            if (source.index === null&&!source.manualComic) throw Error('请到「绘图」选择 AI 楼层或正文片段，或主动开启手动编写各格提示词。');
        } catch(error) {
            session = null;
            field('comicSource').textContent = error.message;
            field('comicEditor').hidden = true;
            availability();
            onProject?.('');
            return;
        }
        const key = comicSourceKey(source);
        field('comicSource').textContent = source.manualComic?'手动漫画 · 本聊天独立草稿':'第 ' + source.index + ' 楼 · ' + (source.passage ? '已指定片段' : '整条回复');
        if (session?.key === key && !(reopen && session.conflict) && !session.loading) {
            render(session,false);
            return;
        }
        const target = {key,source,record:null,revision:0,pending:new Map(),write:Promise.resolve(),page:0,panel:'',loading:true};
        session = target;
        field('comicEditor').hidden = true;
        availability();
        try {
            const stored = await library.getComic(key);
            if (request !== readVersion || !paneActive(target)) return;
            if (stored) {
                target.record = stored;
                target.revision = stored.revision;
                target.panel = stored.panels[0].id;
                field('comicLayout').value = stored.layout;
                field('comicPages').value = String(stored.pages);
            }
        } catch {
            if (request === readVersion && paneActive(target)) status('漫画本机存储暂不可用。本次生成的页面仍可下载。','warning');
        } finally {
            target.loading = false;
            if (request === readVersion) render(target);
        }
    }

    function save(target,update,images=[],updateEditor=true,allowFrozen=false,strict=false) {
        const advance = async () => {
            if (!allowFrozen&&!(target.local||target.record?.longForm?sourceSelected(target):matches(target.source))) throw Error('回复已变更，请重新打开漫画。');
            const next = update(target.record);
            for (const [id,blob] of images) target.pending.set(id,blob);
            if (!target.conflict) {
                try {
                    target.record = await library.commitComic(target.key,next,target.revision,target.pending);
                    target.revision = target.record.revision;
                    target.pending.clear();
                    target.unsaved = false;
                    render(target,updateEditor);
                    return;
                } catch(error) {
                    target.conflict = !!error.comicConflict;
                    if(strict)throw error;
                    if (target.conflict) status(error.message,'warning');
                }
            }
            if(strict)throw Error('这份漫画已有版本冲突，请重新打开后再应用版式。');
            target.record = next;
            target.unsaved = true;
            const retain = new Set([...next.panels.flatMap(panel=>[panel.imageId,panel.previousImageId]),...comicForegroundAssetIds(next)]);
            for (const id of target.pending.keys()) if (!retain.has(id)) target.pending.delete(id);
            render(target,updateEditor);
        };
        const write = target.write.then(advance);
        target.write = write.catch(error=>status(error.message,'warning'));
        return write;
    }

    function editPanel(target,id,edit,updateEditor=false) {
        return save(target,record=>({...record,panels:record.panels.map(panel=>{
            if(panel.id!==id)return panel;
            const updated=edit(panel);
            if(!updated?.scene)return updated;
            const scene=retainSceneStructure(panel.scene,updated.scene),dirty=panel.imageId&&updated.imageId===panel.imageId&&(JSON.stringify(scene)!==JSON.stringify(panel.scene)||updated.continuity!==panel.continuity);
            return {...updated,scene,...(dirty?{artNeedsUpdate:true}:{})};
        })}),[],updateEditor)
            .catch(()=>{});
    }
    function editLetter(target,id,index,changes) {
        return editPanel(target,id,panel=>({...panel,
            letters:comicLettering(panel.letters.map((letter,i)=>i===index ? {...letter,...changes} : letter),target.record.sourceMode==='whole-page'?48:COMIC_MAX_TEXTS)}));
    }

    function currentSource(){
        try{return sceneSelection();}
        catch{return undefined;}
    }
    function creationIdentityContext(){
        const target=session;
        if(!target?.record||!paneActive(target)||!sourceSelected(target))return undefined;
        return {historyId:target.record.historyId,source:currentSource()??target.source};
    }
    async function setCreationIdentity(receipt,expected){
        const target=session,context=creationIdentityContext();
        if(!context||busy())throw Error('请先打开可编辑的当前漫画项目。');
        if(expected?.historyId&&expected.historyId!==context.historyId)throw Error('漫画项目已经切换，人物选择没有保存。');
        await save(target,record=>{
            if(target!==session||!paneActive(target)||!sourceSelected(target)||record.historyId!==context.historyId||
                expected?.source&&!matches(expected.source))throw Error('漫画或正文来源已经变化，人物选择没有保存。');
            return {...record,creationIdentity:structuredClone(receipt)};
        },[],false,false,true);
        return structuredClone(target.record.creationIdentity);
    }
    async function openContinuity(){
        const target=session;
        if(!target?.record||busy())throw Error('请先打开漫画画格。');
        await target.write;
        const record=target.record,panel=selected(target),scopeAtOpen=scope();
        const valid=()=>!!panel&&target===session&&paneActive(target)&&sourceSelected(target)&&
            record===target.record&&panel.id===target.panel&&scope()===scopeAtOpen&&!busy();
        if(!valid())throw Error('漫画画格已改变，请重开。');
        const sourceFor=kind=>kind==='current'?currentSource():panel.sourceSnapshot??record.anchorSource??target.source;
        const sourceMatches=source=>Number.isInteger(source?.index)&&matches(source);
        return openComicContinuityEditor({document,record,panel,sourceFor,sourceMatches,valid,uniqueId,track:trackDialog,
            adopt:async(row,evidenceStillCurrent)=>{
                await save(target,current=>{
                    if(!valid()||!evidenceStillCurrent())throw Error('画格或证据来源已变化，本次未保存。');
                    return {...current,panels:current.panels.map(item=>item.id===panel.id?withComicContinuityRole(item,row):item)};
                },[],false,false,true);
                status('已保存本格人物、服装和状态快照。','success');
            }});
    }

    async function createPlan(signal) {
        const target = session;
        if (!target || target.loading) throw Error('请先选择漫画的正文来源。');
        await target.write;
        const spec = comicSpec(field('comicLayout').value,field('comicPages').value,{
            readingDirection:field('comicReading')?.value??'rtl',letterFlow:field('comicFlow')?.value??'vertical',letteringStyle:field('comicLetterStyle')?.value??'manga'});
        if ((target.record?.longForm||target.record?.panels.some(panel=>panel.imageId)) &&
            !await confirm('将另建一份新分镜。当前长篇项目、旧页和已生成图片都会保留。',{title:'重新规划漫画',accept:'另建新分镜'})) return;
        const source = sceneSelection(),draftId=draftTrace(),creationIdentity=getCreationIdentity?.(source);
        if (!target.record?.longForm&&comicSourceKey(source) !== target.key) throw Error('正文已变更，请重新选择。');
        const prior=target.record,sourceKey=comicSourceKey(source),scopeAtStart=scope(),valid=()=>target===session&&target.record===prior&&scopeAtStart===scope()&&matches(source)&&comicSourceKey(sceneSelection())===sourceKey;
        const finish=async next=>{
            if (!valid()) throw Error('漫画来源已切换，请重新选择。');
            const record = await recoverPhase(next,{attempt:()=>requestPlan(source,spec,next),retry:finish,valid,label:'重试提取漫画分镜'});
            next.throwIfAborted();
            if (!valid()) throw Error('漫画来源已切换，请重新选择。');
            const destination=prior?.longForm?{key:'comic-project:'+uniqueId(),source,record:null,revision:0,pending:new Map(),write:Promise.resolve(),page:0,panel:record.panels[0].id,loading:false}:target;
            destination.page=0;destination.panel=record.panels[0].id;if(prior?.longForm)destination.batchRange={fromPage:1,toPage:record.pages};
            session=destination;
            await save(destination,()=>{const base={...record,draftId,historyId:uniqueId(),sourceIndex:source.index,scope:sourceScope(source,record.scope||scope()),
                ...(Number.isInteger(source.index)&&{anchorSource:comicSourceSnapshot(source)}),
                ...(creationIdentity&&{creationIdentity:structuredClone(creationIdentity)}),retentionManaged:true};return prior?.longForm?longComicRecord(base,source):base;});
            if (!destination.unsaved){if(destination.record.longForm)rememberProject(destination.key);status('分镜已就绪，确认后开始出图；需要续作时可在“项目与导出”中保留为长篇。','success');}
        };
        return finish(signal);
    }

    function reviewComicAppend(batch,prior,signal,valid) {
        const modal=trackDialog(document.createElement('dialog'));modal.className='studio-library-window studio-stack';modal.dataset.comicAppendReview='';
        const title=document.createElement('h3');title.textContent='确认追加的新分镜';const note=document.createElement('p');note.className='studio-note';
        note.textContent='新增 '+batch.pages+' 页／'+batch.panels.length+' 格，将接在第 '+prior.pages+' 页后。旧页、原图和对白不改；此处确认只保存分镜，不提交生图。';modal.append(title,note);
        const edits=batch.panels.map((panel,index)=>{
            const box=document.createElement('fieldset'),legend=document.createElement('legend');legend.textContent='新第 '+(prior.panels.length+index+1)+' 格';box.append(legend);modal.append(box);
            const add=(labelText,value,rows)=>{const label=document.createElement('label'),input=document.createElement('textarea');label.textContent=labelText;input.rows=rows;input.value=value??'';label.append(input);box.append(label);return input;};
            const base=add('画面描述（可修改）',panel.scene.base,3),beat=add('这一格要表达什么',panel.beat,1),continuity=add('衣装、道具与动作接续',panel.continuity,2);
            const letters=(panel.letters??[]).map(letter=>({letter,input:add('文字草稿（可修改）',letter.text,2)}));
            return {base,beat,continuity,letters};
        });
        const actions=document.createElement('div');actions.className='studio-row studio-actions';const apply=document.createElement('button'),back=document.createElement('button');apply.type=back.type='button';
        apply.textContent='确认追加这些分镜';back.textContent='返回，不追加';actions.append(apply,back);modal.append(actions);(document.getElementById?.('avs-illustration-studio')??document.body).append(modal);
        return new Promise(resolve=>{let accepted=false;const aborted=()=>modal.close();
            apply.onclick=()=>{try{if(!valid())throw Error('原书或本次正文已改变，请返回重新核对。');
                const updated=applyComicBatchEdits(batch,edits.map(row=>({base:row.base.value,beat:row.beat.value,continuity:row.continuity.value,
                    letters:row.letters.map(({letter,input})=>({...letter,text:input.value})).filter(v=>v.text.trim())})));accepted=true;resolve(updated);modal.close();
            }catch(error){note.textContent=error.message;}};
            back.onclick=()=>modal.close();modal.addEventListener('close',()=>{signal?.removeEventListener('abort',aborted);modal.remove();if(!accepted)resolve(null);});modal.showModal();signal?.addEventListener('abort',aborted,{once:true});if(signal?.aborted)aborted();
        });
    }

    async function appendNextBatch(signal,{pages,brief}={}) {
        const target=session;if(!target?.record)throw Error('请先建立第一批分镜，再追加续作。');
        if((target.record.sourceMode??'panels')!=='panels')throw Error('已有图项目可以继续排版。AI续作请打开正文分镜项目。');
        if(!requestContinuation)throw Error('续作编写接口尚未接入，已有分镜和图片保持不变。');
        await target.write;if(target.unsaved||target.conflict)throw Error('请先保存当前漫画，再追加下一批。');
        const prior=target.record,source=sceneSelection();if(source.index===null&&!source.manualComic)throw Error('请选择要追加的正文楼层。');
        const seed=longComicRecord(prior,target.source),spec=comicSpec(prior.layout,pages??Number(tool.appendPages?.value??1),{
            readingDirection:prior.readingDirection??'rtl',letterFlow:prior.letterFlow??'vertical',letteringStyle:prior.letteringStyle??'manga'}),
            context=comicContinuationContext(seed,source,{brief:brief??tool.appendBrief?.value??''});
        if(context.sameSourceProgress.throughOffset>=(source.selectedText??source.visualText??source.text).length&&!context.userContinuationBrief)throw Error('这段正文已经用到末尾。请选择后续楼层，或填写想补充的镜头。');
        const scopeAtStart=scope(),sourceKey=comicSourceKey(source),valid=()=>target===session&&prior===target.record&&scopeAtStart===scope()&&matches(source)&&comicSourceKey(sceneSelection())===sourceKey;
        stage('编写下一批分镜 · '+spec.pages+' 页／'+spec.count+' 格 · 不生图');
        const batch=await requestContinuation(source,spec,context,signal);signal.throwIfAborted();if(!valid())throw Error('原书或本次正文已改变，未追加错位内容。');
        const accepted=await reviewComicAppend(batch,prior,signal,valid);signal.throwIfAborted();if(!accepted)return;
        if(!valid())throw Error('原书或本次正文已改变，未追加错位内容。');
        const next=appendComicBatch(seed,accepted,{source,uniqueId,brief:context.userContinuationBrief});
        target.local=false;target.page=prior.pages;target.panel=next.panels[prior.panels.length].id;target.batchRange={fromPage:prior.pages+1,toPage:next.pages};
        await save(target,()=>next,[],true,true);if(!target.unsaved)rememberProject(target.key);
        status(target.unsaved?'新分镜暂存在本页，请先重试保存，再开始生成。':'已追加 '+accepted.pages+' 页。旧页和原图保留；审阅本批提示词后才会生图。',target.unsaved?'warning':'success');return target.record;
    }
    async function startLongBook(){const target=session;if(!target?.record)throw Error('请先打开第一批分镜。');if((target.record.sourceMode??'panels')!=='panels')throw Error('请打开正文或手写分镜项目。');
        await save(target,record=>longComicRecord(record,target.source),[],true);if(!target.unsaved)rememberProject(target.key);status('已保留为长篇项目。可以选择后续正文，再编写下一批分镜。','success');return target.record;}

    function selectBatchRange({fromPage,toPage}) {
        const target=session;if(!target?.record)throw Error('请先打开漫画项目。');
        const range={fromPage:Number(fromPage),toPage:Number(toPage)};comicBatchIndices(target.record,range);target.batchRange=range;render(target,false);return range;
    }

    async function applyPageEffects(effects,{page}={}) {
        const target=session;if(!target?.record)throw Error('请先打开漫画项目。');
        return save(target,record=>setComicEffects(record,effects,{page}),[],false);
    }
    async function retrySaveProject(){const target=session;if(!target?.record)throw Error('请先打开漫画项目。');await save(target,record=>record,[],false,true);if(!target.unsaved)rememberProject(target.key);return target.record;}

    async function drawPanels(signal,single,{revised,original,panelId}={}) {
        const target = session;
        if (!target?.record) throw Error('请先生成分镜草稿。');
        if(target.local)throw Error('这份漫画使用已有图片。可以直接排字和导出；需要新画面时请回到正文逐格创作。');
        await target.write;
        if(target.unsaved||target.conflict)throw Error('请先重试保存当前图片，再开始下一批生成。');
        const record = target.record, spec = specOf(record);
        const indices = single ? [record.panels.findIndex(panel=>panel.id===(panelId ?? target.panel))] :
            pendingIndices(target);
        if (!indices.length || indices[0]<0) return;
        if (!sourceSelected(target)) throw Error('原楼层已变更，请重新选择。');
        const baseline=workGeneration(record);
        const panelHistory=single ? record.panels[indices[0]].generation : undefined;
        const frozenOptions=original ?? (panelHistory?.model ? panelHistory : baseline);
        const schedule=prepareImage&&reviewImages&&!revised&&!original&&!panelHistory?.model?
            await reservePanelArtistSchedule?.(record.historyId,frozenOptions,indices.length,signal):undefined;
        try {
            const optionsBySource=new Map();
            for(const index of indices){const source=record.panels[index].sourceSnapshot??target.source,key=comicSourceKey(source);
                if(!matches(source))throw Error('第 '+(index+1)+' 格的原楼层已变更，请先核对正文，再开始新任务。');
                if(!optionsBySource.has(key))optionsBySource.set(key,await generationOptions(frozenOptions,signal,source,
                    {parameterReplay:!!original || !!panelHistory?.model,scheduleArtist:!!schedule}));}
            const optionsFor=index=>optionsBySource.get(comicSourceKey(record.panels[index].sourceSnapshot??target.source));
            signal.throwIfAborted();
            if (!sourceSelected(target)) throw Error('原楼层已变更，请重新选择。');
            if (target!==session || record!==target.record) throw Error('原分镜已变更，请重新选择。');
            const preparedPanels=new Map(),reviewEntries=[];
            if(prepareImage&&reviewImages){
                for(const index of indices){
                    const panel=record.panels[index],scene=revised??original?.requestPlan??panel.scene,pending={original,nativePromptReview:!revised&&!panel.artNeedsUpdate?(original?.promptReview??panel.generation?.promptReview):undefined};
                    stage('准备第 '+(index+1)+' 格提示词 · 尚未生图',reviewEntries.length,indices.length);
                    const initial=optionsFor(index),picked=await schedule?.pick(reviewEntries.length,initial.connection,initial.draw,initial.style,signal);
                    const decision=picked?.decision,options=picked?{...initial,...picked,artistDecision:decision,prepareUnscheduledArtist:!decision}:initial;
                    if(decision){pending.artistDecision=decision;pending.pictureId=uniqueId();}
                    const prepared=await prepareImage({...panel,scene},spec.cells[index%spec.cells.length],index,options,signal,pending);
                    preparedPanels.set(index,pending);reviewEntries.push({...prepared,label:'第 '+(index+1)+' 格',
                        ...(schedule&&{note:artistScheduleNote(decision)||'画师方案 · 保持本项目平时的画师串'})});
                }
                await reviewImages(reviewEntries,signal,()=>target===session&&record===target.record&&sourceSelected(target));
            }
            const lettersAutomatically = autoScan();
            let position=0, expected=target.record, pending;
            const confirmed=!!(prepareImage&&reviewImages),valid=()=>expected===target.record&&(confirmed||target===session&&sourceSelected(target));
            const finish=async (next,task)=>{
                while (position<indices.length) {
                    const index=indices[position];
                    next.throwIfAborted();
                    if (!confirmed&&!sourceSelected(target)) throw Error('原楼层已变更，其余画格已停止。');
                    if (!valid()) throw Error('原分镜已变更，其余画格已停止。');
                    const panel = record.panels[index];
                    const scene = revised ?? original?.requestPlan ?? panel.scene;
                    stage(task ? '取回第 '+(index+1)+' 格' : '生成第 '+(index+1)+' 格',position,indices.length);
                    pending ??= preparedPanels.get(index)??{original};
                    pending.task=task;
                    const id=pending.pictureId??uniqueId(),artistSchedule=artistSettlement(pending.artistDecision,id);
                    const options={...optionsFor(index)};let staged=false;
                    if(stageReturnedPanel&&target.record.historyId)options.stageReturned=async (blob,originReceipt)=>{
                        staged=await stageReturnedPanel(id,options.scope||scope(),blob,
                            {historyId:target.record.historyId,panelId:panel.id,revision:target.revision},artistSchedule,originReceipt);
                    };
                    const attempt=()=>renderImage({...panel,scene},spec.cells[index%spec.cells.length],index,options,next,pending);
                    const {blob,generation} = artistSchedule?await attempt():await recoverPhase(next,{valid,retry:finish,label:'按已有分镜重试第 '+(index+1)+' 格',attempt});
                    if (!confirmed&&!sourceSelected(target)) throw Error('原楼层已变更，回图未写入其他楼层。');
                    if (!valid()) throw Error('原分镜已变更，回图未写入其他画格。');
                    await save(target,current=>({...current,
                        scope:current.scope || generation.scope || sourceScope(target.source),
                        cardKey:current.cardKey || generation.cardKey,retentionManaged:true,
                        generationBaseline:current.generationBaseline ?? generationBaseline(baseline ?? generation),
                        panels:current.panels.map(cell=>cell.id===panel.id ?
                        {...cell,...((revised||original?.requestPlan) && {scene}),imageId:id,artNeedsUpdate:false,previousImageId:cell.imageId,previousScene:cell.scene,letterAreas:undefined,previousLetterAreas:cell.letterAreas,
                            generation:artistSchedule?{...generation,artistSchedule}:generation,previousGeneration:cell.generation} : cell)}),[[id,blob]],!!revised,confirmed);
                    if(target.unsaved)throw Error(staged?'原图待保存，请在待画清单补保存或下载。':'图片已返回，但还没有保存好。原图仍在当前页；请先重试保存，再继续剩余画格。');
                    if(staged)await finishReturnedPanel(id);
                    expected=target.record;
                    position++;
                    pending=undefined;
                    task=undefined;
                    next.throwIfAborted();
                }
                const pages = new Set(indices.map(index=>Math.floor(index/spec.cells.length)));
                const scanErrors = [];
                if (lettersAutomatically) {
                    for (const page of pages) {
                        try { await scanPage(target,page,next); }
                        catch(error) {
                            next.throwIfAborted();
                            scanErrors.push('第 '+(page+1)+' 页 · '+error.message);
                            break;
                        }
                    }
                }
                status('已完成 '+indices.length+' 格。'+(target.unsaved ? '本次修改暂存在当前工坊，可下载已完成页面。' : '')+
                    (scanErrors.length ? ' 自动落字暂不可用，未识别的画格暂用格外留白。'+scanErrors.join(' · ') : ''),
                    scanErrors.length?'warning':'success');
            };
            return await finish(signal);
        }finally{await schedule?.release();}
    }

    function revisePanel(manual) {
        const target=session, panel=selected(target);
        if (!panel) return;
        const original=panel.generation?.requestPlan?.base ? panel.generation : undefined;
        const frozen=original ?? (panel.generation?.model ? panel.generation : workGeneration(target.record));
        const valid=()=>session===target && sourceSelected(target) && target.record.panels.includes(panel);
        try {
            openRevision({plan:original?.requestPlan ?? panel.scene,manual,kind:'comic',valid,
                ...(frozen ? {useOriginalStyle:true,artistString:frozen.requestStyle?.artist,imageProtocol:frozen.imageProtocol} : {}),
                label:'第 '+(target.record.panels.indexOf(panel)+1)+' 格',submit:(revised,signal)=>{
                    if (!valid()) throw Error('原画格已切换，请重新选择。');
                    return drawPanels(signal,true,{revised,original,panelId:panel.id});
                }});
        } catch(error) { status(error.message,'warning'); }
    }

    async function scanPage(target,page,signal,force=false) {
        await target.write;
        const cellCount = specOf(target.record).cells.length;
        const panels = target.record.panels.slice(page*cellCount,(page+1)*cellCount)
            .filter(panel=>needsComicScan(panel) && (force || panel.letterAreas===undefined));
        if (!panels.length) return;
        stage('识别第 '+(page+1)+' 页的脸部、道具和落字区');
        const blobs = await Promise.all(panels.map(panel=>readImage(target,panel.imageId)));
        if (blobs.some(blob=>!blob)) throw Error('无法读取部分画格。');
        const regions = await scanArt(blobs,signal,panels.map(panel=>({characters:panel.scene.characters.map(role=>({id:role.id,name:role.label,appearance:role.positive,pose:role.pose})),
            letters:panel.letters.map(({speaker,type,effectSource,text})=>({speaker,type,effectSource,text}))})));
        signal.throwIfAborted();
        const byImage = new Map(panels.map((panel,i)=>[panel.imageId,regions[i] ?? null]));
        await save(target,record=>({...record,panels:record.panels.map(panel=>byImage.has(panel.imageId) ?
            {...panel,letterAreas:byImage.get(panel.imageId)} : panel)}),[],false);
    }

    async function exportPage(signal) {
        const target = session;
        if (!target?.record) return;
        await target.write;
        stage('排版并导出漫画页');
        const blob=await comicPageBlob(host,specOf(target.record),target.page,target.record.panels,id=>readImage(target,id),true);
        signal.throwIfAborted();
        download(blob,'AVS-comic-'+(target.source.index??'manual')+'-page-'+(target.page+1)+'.png');
        status('已发起漫画页下载。','success');
    }

    function insertPage() {
        const target=session, record=target?.record;
        if (!record || busy()) return;
        const page=target.page, {start,end}=rangeFor(target);
        if (record.panels.slice(start,end).some(panel=>!panel.imageId&&!panel.empty)) return;
        try {
            insert({label:(record.title || '漫画')+' · 第 '+(page+1)+' 页',
                asset:comicPageAsset(record,page),floor:!target.local&&matches(target.source) ? target.source.index : undefined,
                load:()=>comicPageBlob(host,specOf(record),page,record.panels,id=>readImage(target,id),true)});
        } catch (error) { status(error.message,'warning'); }
    }

    function reorder(offset) {
        const target = session, current = selected(target);
        if (!current) return;
        const {start,end} = rangeFor(target);
        void save(target,record=>{
            const panels = [...record.panels], i = panels.findIndex(panel=>panel.id===current.id), next = i+offset;
            if (next >= start && next < end) [panels[i],panels[next]] = [panels[next],panels[i]];
            return {...record,panels};
        }).catch(()=>{});
    }

    function queueSnapshot() {
        const target=session,record=target?.record;
        if(!record || target.loading)return null;
        if(target.local)throw Error('已有图片不需要加入生图队列。直接排版、保存或导出即可。');
        if(!sourceSelected(target))throw Error('分镜来源已变化，请重新选择漫画后再加入清单。');
        if(target.unsaved || target.conflict)throw Error('请先保存漫画分镜，再加入待画清单。');
        const batch=record.longForm||target.batchRange?pendingIndices(target):null;
        if(batch&&!batch.length)throw Error('本批没有待画格。可换页，或在单格编辑里明确选择重画。');
        return structuredClone({comicSource:target.key,comicHistory:record.historyId,draftId:record.draftId,
            comicFingerprint:comicFingerprint(record),
            generationBaseline:workGeneration(record),title:record.title || '漫画',source:batch?record.panels[batch[0]].sourceSnapshot??target.source:target.source,
            ...(batch?{comicPanelIds:batch.map(index=>record.panels[index].id)}:{})});
    }

    function localPointer(){return 'avs-comic-local-project-v3:'+scope();}
    function rememberProject(key){try{host.localStorage?.setItem(localPointer(),key);}catch{/* A project remains in IndexedDB even without this convenience pointer. */}}
    function forgetProject(){try{host.localStorage?.removeItem(localPointer());}catch{}}
    async function openProject(key,expected) {
        const stored=await library.getComic(key);
        if(!stored)return false;
        if(expected){
            if(!expected.valid()||!expected.scope||expected.scope!==scope()||stored.scope!==expected.scope||
                stored.historyId!==expected.historyId)throw Error('原漫画所属的聊天或项目版本已改变，当前作品保留。');
            expected.show();
        }
        if(stored.scope&&scope()&&stored.scope!==scope())throw Error('这份漫画属于另一个聊天，请先进入对应聊天。');
        let source;
        if(stored.longForm&&stored.anchorSource)source=stored.anchorSource;
        else if((stored.sourceMode??'panels')==='panels')try{const current=sceneSelection();if(comicSourceKey(current)===key)source=current;}catch{}
        const local=!source;
        const page=Math.min(Math.max(0,expected?.page??0),Math.max(0,stored.pages-1));
        const first=page*specOf(stored).cells.length;
        session={key,source:source??{key,text:'',visualText:'',index:null,localComic:true},scope:stored.scope||scope(),local,
            record:stored,revision:stored.revision??0,pending:new Map(),write:Promise.resolve(),page,panel:stored.panels[first]?.id,loading:false};
        if(local||stored.longForm)rememberProject(key);else forgetProject();readVersion++;render(session);return true;
    }
    async function checkImageFiles(images,foreground=new Set()) {
        // Decode before the write, so a corrupt image cannot create a half-imported project.
        for(const [id,blob]of images){
            const url=host.URL.createObjectURL(blob);
            try {const image=new host.Image();image.src=url;await image.decode();
                if(foreground.has(id)&&!validComicForegroundPixels(image.naturalWidth,image.naturalHeight))throw Error('项目中的前景素材像素超限，项目未导入。');
                if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>64000000)throw Error('原图尺寸无效或过大，请缩小到6400万像素以内。');
            }finally{host.URL.revokeObjectURL(url);}
        }
    }
    async function installLocalProject(prepared,originScope=scope()) {
        await checkImageFiles(prepared.images,new Set(comicForegroundAssetIds(prepared.record)));
        if(originScope&&scope()!==originScope)throw Error('聊天已切换，图片未导入其它聊天。请在原聊天重新打开。');
        const key='comic-project:'+uniqueId(),record={...prepared.record,scope:scope(),retentionManaged:true};
        // Preserve returned images on a quota failure; they remain downloadable through this view.
        const target={key,source:{key,text:'',visualText:'',index:null,localComic:true},scope:scope(),local:true,
            record:null,revision:0,pending:new Map(),write:Promise.resolve(),page:0,panel:record.panels[0].id,loading:false};
        session=target;readVersion++;
        await save(target,()=>record,prepared.images,true);
        if(!target.unsaved)rememberProject(key);
        status(target.unsaved?'图片已打开，但还没存好。可以先导出项目，或重试保存。':'漫画项目已保存。可以直接添加对白、调整版式并导出。',target.unsaved?'warning':'success');
        return target.record;
    }
    async function importImages(files,options={}) {
        if(busy())throw Error('请等待当前任务完成后再导入。');
        const originScope=scope();
        if(session?.record&&session.unsaved&&!await confirm('当前还有未存好的内容。请先导出项目，或确认打开新图片。',{title:'打开另一份漫画',accept:'打开新图片'}))return;
        const prepared=await prepareComicImages(files,uniqueId,{layout:field('comicLayout')?.value||'four',
            readingDirection:field('comicReading')?.value||'rtl',letterFlow:field('comicFlow')?.value||'vertical',
            letteringStyle:field('comicLetterStyle')?.value||'manga',scope:scope(),...options});
        return installLocalProject(prepared,originScope);
    }
    async function importFont(file,options={}){
        const target=session,originScope=scope();if(!target?.record)throw Error('请先打开一本漫画，再导入本书字体。');if(busy())throw Error('请等待当前任务完成后再改字体。');
        const asset=await importComicFont(host,file,options);if(target!==session||originScope!==scope())throw Error('聊天或漫画已经切换，字体没有加入新项目。原文件仍可重新选择。');
        if(busy())throw Error('当前任务已经开始，请完成后再采用字体。');
        await save(target,record=>{const assets=(record.fontAssets??[]).filter(row=>row.id!==asset.id);assets.push(asset);validateComicFontAssets(assets);return {...record,fontAssets:assets,documentVersion:Math.max(5,record.documentVersion??3)};},[],true);
        status(target.unsaved?'字体已加入当前草稿，但本机保存未完成。请保留窗口并重试保存。':'字体已保存到本书。可在每条文字的字体选项中使用，不会重画图片。',target.unsaved?'warning':'success');return asset;
    }
    async function removeFont(id){
        const target=session;if(!target?.record)throw Error('请先打开一本漫画。');if(busy())throw Error('请等待当前任务完成后再改字体。');
        if(usedComicFontIds(target.record.panels).includes(id))throw Error('还有文字正在使用这份字体，请先为这些文字改选其它字体，再移除文件。');
        await save(target,record=>({...record,fontAssets:(record.fontAssets??[]).filter(row=>row.id!==id)}),[],true);
        return !target.unsaved;
    }
    function openFontManager(){
        const target=session,originScope=scope();if(!target?.record)throw Error('请先打开一本漫画，再管理本书字体。');
        const modal=trackDialog(document.createElement('dialog'));modal.className='studio-prompt-review studio-comic-fonts';modal.setAttribute('aria-label','本书字体');
        const node=(tag,text)=>{const value=document.createElement(tag);if(text!==undefined)value.textContent=text;return value;};
        const header=node('header'),title=node('div');title.append(node('h2','本书字体'),node('p','导入真实字体文件，浏览器载入成功后才能使用。字体随可编辑项目和完整备份一起保存。'));const back=node('button','返回');back.type='button';back.style.flex='none';back.style.whiteSpace='nowrap';back.onclick=()=>{modal.close();modal.remove();};header.append(title,back);
        const body=node('div');body.className='studio-review-scroll studio-stack';const nameLabel=node('label','显示名称（可选）'),name=node('input');name.maxLength=240;name.setAttribute('aria-label','字体显示名称');nameLabel.append(name);
        const fileLabel=node('label','字体文件（WOFF2／TTF／OTF）'),file=node('input');file.type='file';file.accept='.woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf';file.setAttribute('aria-label','字体文件');fileLabel.append(file);
        const noteLabel=node('label','字体来源与使用备注（可选）'),note=node('textarea');note.rows=2;note.maxLength=4000;note.setAttribute('aria-label','字体来源与使用备注');noteLabel.append(note);
        for(const input of [file,name]){input.style.width='100%';input.style.maxWidth='100%';input.style.display='block';input.style.font='inherit';input.style.minHeight='40px';input.style.marginTop='5px';}body.style.overflowWrap='anywhere';
        const importButton=node('button','载入并保存到本书'),state=node('p'),list=node('div');state.setAttribute('role','status');state.className='studio-note';list.className='studio-stack';body.append(fileLabel,nameLabel,noteLabel,importButton,state,list);
        const valid=()=>target===session&&originScope===scope();let working=false;
        const refreshFonts=()=>{list.replaceChildren();for(const asset of target.record.fontAssets??[]){const row=node('section');row.className='studio-card studio-stack';const used=target.record.panels.reduce((count,panel)=>count+panel.letters.filter(letter=>letter.font===asset.id).length,0);row.append(node('strong',asset.name),node('p',Math.round(asset.bytes/1024)+' KiB · '+asset.format+(used?' · '+used+'条文字正在使用':' · 当前未使用')),node('p',asset.licenseNote));const remove=node('button','移除未使用字体');remove.type='button';remove.disabled=!!used||busy();remove.onclick=async()=>{if(working)return;try{if(!valid())throw Error('漫画或聊天已切换，请返回后重新打开字体窗口。');working=true;await removeFont(asset.id);refreshFonts();state.textContent='字体文件已从本书移除，文字和原图没有改动。';}catch(error){state.textContent=error.message;}finally{working=false;}};row.append(remove);list.append(row);}if(!target.record.fontAssets?.length)list.append(node('p','还没有导入字体。现有内置字体照常使用。'));};
        importButton.type='button';importButton.onclick=async()=>{if(working)return;try{if(!valid())throw Error('漫画或聊天已切换，请返回后重新打开字体窗口。');const selected=file.files?.[0];if(!selected)throw Error('请先选择一份真实字体文件。');working=true;importButton.disabled=true;state.textContent='正在核对字体并等待浏览器载入…';await importFont(selected,{name:name.value||selected.name,licenseNote:note.value});if(!valid())return;refreshFonts();state.textContent=target.unsaved?'字体在草稿中，但本机保存未完成。请保留窗口并重试保存。':'字体已载入并保存。展开具体文字的高级选项即可选用。';}catch(error){state.textContent=error.message;}finally{working=false;importButton.disabled=false;}};
        modal.append(header,body);document.body.append(modal);modal.addEventListener('cancel',event=>{event.preventDefault();modal.close();modal.remove();});refreshFonts();modal.showModal();return modal;
    }
    async function importProject(text) {
        if(busy())throw Error('请等待当前任务完成后再导入。');
        const originScope=scope();
        const prepared=decodeComicProject(text,{uniqueId});
        await loadComicFontAssets(host,prepared.record.fontAssets??[]);
        if(session?.unsaved&&!await confirm('当前还有未存好的内容。请先导出项目，或确认打开导入项目。',{title:'导入漫画项目',accept:'导入为新项目'}))return;
        return installLocalProject(prepared,originScope);
    }
    async function exportProject() {
        const target=session;if(!target?.record)throw Error('请先打开一份漫画。');
        await target.write;
        const missing=[];
        const text=await encodeComicProject(target.record,async id=>{
            const blob=await readImage(target,id);
            if(!blob)missing.push(id);
            return blob;
        });
        const name=(target.record.title||'AVS-comic').replace(/[\\/:*?"<>|]/g,'_');
        download(new Blob([text],{type:'application/json'}),name+'.avs-comic.json');
        status(missing.length?'已导出可编辑项目。'+missing.length+' 份缺失的前景保留图层和位置，未附缺失文件。':
            '已导出可编辑项目，包含原图、版式、对白、文字位置与本书字体文件。',missing.length?'warning':'success');return text;
    }
    async function exportBook(signal) {
        const target=session;if(!target?.record)throw Error('请先打开一份漫画。');
        await target.write;const record=target.record,entries=[];
        for(let page=0;page<record.pages;page++){
            signal?.throwIfAborted();stage('合成第 '+(page+1)+' / '+record.pages+' 页');
            entries.push({name:String(page+1).padStart(3,'0')+'.png',blob:await comicPageBlob(host,specOf(record),page,record.panels,id=>readImage(target,id),true)});
        }
        signal?.throwIfAborted();
        const archive=await comicPagesZip(entries),name=(record.title||'AVS-comic').replace(/[\\/:*?"<>|]/g,'_');
        download(archive,name+'-漫画页面.zip');status('已导出 '+record.pages+' 页漫画。','success');
    }
    async function drawWholePage(signal) {
        const target=session;if(!target?.record)throw Error('请先准备并核对漫画分镜。');
        if(target.local)throw Error('当前是已有图片项目。请先返回正文逐格，打开要生成的原分镜。');
        await target.write;const record=target.record,page=target.page;
        if(!sourceSelected(target))throw Error('漫画来源已变更，请重新打开分镜。');
        const pageSource=record.panels[page*specOf(record).cells.length].sourceSnapshot??target.source;
        if(!matches(pageSource))throw Error('这页原正文已改变，请先核对分镜，再生成新版本。');
        const options=await generationOptions(undefined,signal,pageSource,{route:'whole-page'});
        assertWholePageConnection(options.connection);
        const panel=wholeComicPagePlan(record,page,{bakedText:tool.wholeBaked?.checked===true});
        const pending={},valid=()=>target===session&&record===target.record&&sourceSelected(target);
        signal.throwIfAborted();if(!valid())throw Error('漫画分镜已变更，请重新核对。');
        if(!prepareImage||!reviewImages)throw Error('整页生成需要最终提示词审阅组件。');
        stage('准备整页漫画提示词 · 1页 / 1张');
        const prepared=await prepareImage(panel,[0,0,1,1],0,options,signal,pending);
        await reviewImages([{...prepared,label:'整页漫画 · 第 '+(page+1)+' 页 · 1张'}],signal,valid);
        if(!valid())throw Error('漫画分镜已变更，本次未提交。');
        const finish=async(nextSignal,task)=>{
        if(!valid())throw Error('漫画分镜已变更，请重新核对后继续。');
        pending.task=task;stage(task?'取回整页漫画结果':'等待整页漫画 · 1张');
        const imageId=uniqueId(),historyId=uniqueId(),panelId=uniqueId();
        let staged=false;
        const stageReturned=stageReturnedPanel?async (blob,originReceipt)=>{
            staged=await stageReturnedPanel(imageId,target.scope||options.scope||scope(),blob,{historyId,panelId,revision:0},undefined,originReceipt);
        }:undefined;
        const result=await recoverPhase(nextSignal,{valid,retry:finish,label:'继续已确认的整页漫画',
            attempt:()=>renderImage(panel,[0,0,1,1],0,{...options,stageReturned},nextSignal,pending)});
        // A successful result is a derivative; the source panels and their previous art are retained.
        const next={documentVersion:3,projectVersion:4,sourceMode:'whole-page',layout:'page',pages:1,draftId:record.draftId,renderEffects:comicPageEffects(record,page),
            title:(record.title||'漫画')+' · 第'+(page+1)+'页整页版',readingDirection:record.readingDirection??'rtl',letterFlow:record.letterFlow??'vertical',letteringStyle:record.letteringStyle??'manga',
            historyId,scope:target.scope||options.scope||scope(),cardKey:record.cardKey||options.cardKey,
            derivedFrom:{historyId:record.historyId,page,sourceKey:target.key},originSource:structuredClone(pageSource),
            neutralStoryboard:{layout:record.layout,sourcePanels:panel.sourcePanels,cells:panel.sourceLayout},
            panels:[{...panel,id:panelId,imageId,generation:result.generation,origin:{kind:'generated-whole-page'},letters:comicLettering(panel.letters,48)}]};
        if(target!==session||scope()&&next.scope&&scope()!==next.scope){
            download(result.blob,'AVS-whole-comic-page-'+(page+1)+'.png');throw Error('聊天或项目已切换，整页原图已提供下载，未写入其它漫画。');
        }
        await installLocalProject({record:next,images:[[imageId,result.blob]]},next.scope);
        if(staged)await finishReturnedPanel(imageId);
        if(!panel.textBaked&&autoScan()){
            try{await scanPage(session,0,nextSignal,true);}catch(error){status('整页已保存，自动排字暂未完成。可以指定文字位置后导出。'+error.message,'warning');}
        }
        return next;
        };
        return finish(signal);
    }
    async function applyLayout(changes) {
        const target=session,panel=selected(target);if(!panel)throw Error('请先选一个画格。');
        return save(target,record=>withComicPanelLayout(record,panel.id,changes),[],false);
    }
    async function replaceImage(file) {
        const target=session,panel=selected(target);if(!panel)throw Error('请先选一个画格。');
        const prepared=await prepareComicImages([file],uniqueId,{sourceMode:'whole-page'}),[id,blob]=prepared.images[0];
        await checkImageFiles([[id,blob]]);
        if(target!==session||selected(target)?.id!==panel.id)throw Error('画格已切换，请重新选择图片。');
        return save(target,record=>({...record,panels:record.panels.map(p=>p.id===panel.id?{...p,imageId:id,previousImageId:p.imageId,
            previousGeneration:p.generation,generation:undefined,origin:{kind:'upload',name:file.name??'原图'},empty:false,
            letterAreas:undefined,previousLetterAreas:p.letterAreas,artNeedsUpdate:false}:p)}),[[id,blob]],true);
    }
    async function chooseLocalProject() {
        if(!library.listStoreRecords){status('可从作品库查看已存漫画；导出的项目可随时重新导入。');return;}
        const rows=await library.listStoreRecords('comics');
        const matching=rows.filter(row=>(row.value?.panels&&(!scope()||!row.value.scope||row.value.scope===scope())));
        const modal=trackDialog(document.createElement('dialog'));modal.className='studio-library-window studio-stack';
        const title=document.createElement('h3');title.textContent='继续编辑漫画项目';modal.append(title);
        const close=document.createElement('button');close.type='button';close.textContent='返回';close.onclick=()=>modal.close();modal.append(close);
        for(const row of matching){const button=document.createElement('button');button.type='button';button.textContent=(row.value.title||'未命名漫画')+' · '+row.value.pages+'页';
            button.onclick=()=>void openProject(row.key).then(()=>modal.close()).catch(error=>status(error.message,'warning'));modal.append(button);}
        if(!matching.length){const note=document.createElement('p');note.textContent='当前聊天还没有保存的漫画项目。';modal.append(note);}
        (document.getElementById?.('avs-illustration-studio')??document.body).append(modal);modal.addEventListener('close',()=>modal.remove());modal.showModal();
    }

    async function reviewReferenceLayout(blob,result,signal) {
        const modal=trackDialog(document.createElement('dialog'));modal.className='studio-library-window studio-stack';
        const title=document.createElement('h3');title.textContent='核对参考页格形';const note=document.createElement('p');note.className='studio-note';
        note.textContent='红框只表示格形。可以修改下方数字后更新预览；不会采用参考人物或原对白。'+(result.note??'');
        const canvas=document.createElement('canvas');canvas.style.width='100%';canvas.style.height='auto';canvas.style.maxHeight='55vh';canvas.style.objectFit='contain';
        const input=document.createElement('textarea');input.rows=5;input.value=JSON.stringify(result.cells,null,2);input.setAttribute('aria-label','参考页格形坐标');
        const controls=document.createElement('div');controls.className='studio-row studio-actions';
        const update=document.createElement('button'),apply=document.createElement('button'),back=document.createElement('button');
        for(const b of [update,apply,back])b.type='button';update.textContent='更新红框预览';apply.textContent='载入可编辑模板';back.textContent='返回';
        controls.append(update,apply,back);modal.append(title,note,canvas,input,controls);(document.getElementById?.('avs-illustration-studio')??document.body).append(modal);
        const url=host.URL.createObjectURL(blob),image=new host.Image();image.src=url;
        try{await image.decode();}catch(error){host.URL.revokeObjectURL(url);modal.remove();throw Error('无法预览参考页原图。');}
        const scale=Math.min(1,1000/image.naturalWidth),paint=()=>{
            const cells=normalizeComicCells(JSON.parse(input.value));canvas.width=Math.round(image.naturalWidth*scale);canvas.height=Math.round(image.naturalHeight*scale);
            const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0,canvas.width,canvas.height);ctx.lineWidth=3;ctx.strokeStyle='#ef476f';ctx.fillStyle='#ef476f';ctx.font='bold 22px sans-serif';
            cells.forEach(([x,y,w,h],i)=>{ctx.strokeRect(x*canvas.width,y*canvas.height,w*canvas.width,h*canvas.height);ctx.fillText(String(i+1),x*canvas.width+8,y*canvas.height+28);});return cells;
        };
        paint();return new Promise(resolve=>{let accepted=false;const aborted=()=>modal.close();
            update.onclick=()=>{try{paint();}catch(error){note.textContent='格形数字有误：'+error.message;}};
            apply.onclick=()=>{try{const cells=paint();accepted=true;resolve(cells);modal.close();}catch(error){note.textContent='格形数字有误：'+error.message;}};
            back.onclick=()=>modal.close();modal.addEventListener('close',()=>{signal?.removeEventListener('abort',aborted);host.URL.revokeObjectURL(url);modal.remove();if(!accepted)resolve(null);});modal.showModal();signal?.addEventListener('abort',aborted,{once:true});if(signal?.aborted)aborted();
        });
    }

    function reviewDialogueDraft(record,candidates,valid,signal) {
        const modal=trackDialog(document.createElement('dialog'));modal.className='studio-library-window studio-stack';
        const title=document.createElement('h3');title.textContent='查看并修改对白草稿';const note=document.createElement('p');note.className='studio-note';
        note.textContent='确认后只更新对应画格的文字层，不会生成或改动图片。没有读出的内容不会补成档案事实。';modal.append(title,note);
        const controls=[];
        for(const candidate of candidates){const index=record.panels.findIndex(p=>p.id===candidate.id),fieldset=document.createElement('fieldset'),legend=document.createElement('legend');
            legend.textContent='第 '+(index+1)+' 格';fieldset.append(legend);modal.append(fieldset);
            const entries=candidate.letters.map(letter=>{
                const label=document.createElement('label'),input=document.createElement('textarea'),type=document.createElement('select'),speaker=document.createElement('input');
                input.rows=3;input.maxLength=1000;input.value=letter.text;label.textContent='对白／旁白／拟声内容';label.append(input);
                type.replaceChildren(...Object.entries(COMIC_TEXT_TYPES).map(([id,name])=>new Option(name,id)));type.value=letter.type;type.setAttribute('aria-label','文字类型');
                const who=document.createElement('label');who.textContent='说话人（可以留空）';speaker.value=letter.speaker??'';who.append(speaker);fieldset.append(type,label,who);
                return {letter,input,type,speaker};
            });
            controls.push({id:candidate.id,entries});
        }
        const actions=document.createElement('div');actions.className='studio-row studio-actions';const apply=document.createElement('button'),back=document.createElement('button');
        apply.type=back.type='button';apply.textContent='使用这些对白';back.textContent='返回，不改文字';actions.append(apply,back);modal.append(actions);
        (document.getElementById?.('avs-illustration-studio')??document.body).append(modal);
        return new Promise(resolve=>{let accepted=false;const aborted=()=>modal.close();
            apply.onclick=()=>{try{
                if(!valid())throw Error('漫画已改变，草稿未覆盖新内容。请返回后重新核对。');
                const rows=controls.map(row=>({id:row.id,letters:comicLettering(row.entries.map(({letter,input,type,speaker})=>({...letter,text:input.value,type:type.value,speaker:speaker.value,anchor:'auto'})).filter(v=>v.text.trim()))}));
                accepted=true;resolve(rows);modal.close();
            }catch(error){note.textContent=error.message;}};
            back.onclick=()=>modal.close();modal.addEventListener('close',()=>{signal?.removeEventListener('abort',aborted);modal.remove();if(!accepted)resolve(null);});modal.showModal();signal?.addEventListener('abort',aborted,{once:true});if(signal?.aborted)aborted();
        });
    }

    async function draftPageDialogue(signal) {
        if(!draftDialogue)throw Error('当前没有接入看图写对白接口。仍可直接手动填写对白。');
        const target=session;if(!target?.record)throw Error('请先放入漫画图片。');await target.write;
        const record=target.record,{start,end}=rangeFor(target),panels=record.panels.slice(start,end).filter(p=>p.imageId);
        if(!panels.length)throw Error('这页还没有图片。');
        if(panels.some(p=>p.textBaked))throw Error('这页含有已经画进原图的文字。请先处理原字；这项功能只编写可单独编辑的新文字层。');
        const valid=()=>target===session&&target.record===record&&sourceSelected(target),results=[];let offset=0,failure='';
        while(offset<panels.length){
            signal.throwIfAborted();if(!valid())throw Error('漫画已改变，本次未写入对白。');
            const batch=[];let bytes=0;
            while(offset+batch.length<panels.length&&batch.length<6){
                const panel=panels[offset+batch.length],blob=await readImage(target,panel.imageId);
                if(!blob)throw Error('无法读取第'+(record.panels.indexOf(panel)+1)+'格原图。');
                if(blob.size>16*1024*1024)throw Error('第'+(record.panels.indexOf(panel)+1)+'格原图超过16MB。请先缩小副本后分析，原图和现有对白保留。');
                if(batch.length&&bytes+blob.size>32*1024*1024)break;
                batch.push({id:panel.id,blob});bytes+=blob.size;
            }
            stage('看图写对白草稿 · '+(offset+1)+'—'+(offset+batch.length)+'格 · 不生成图片');
            try{
                const returned=await draftDialogue(batch,tool.dialogueBrief?.value??'',signal),ids=new Set(batch.map(v=>v.id));
                if(!Array.isArray(returned)||returned.length!==batch.length||new Set(returned.map(v=>v.id)).size!==batch.length||returned.some(v=>!ids.has(v.id)))throw Error('对白草稿没有对应到全部原图，未采用错位结果。');
                results.push(...returned.map(v=>({id:v.id,letters:comicLettering(v.letters)})));offset+=batch.length;
            }catch(error){signal.throwIfAborted();failure=error.message;break;}
        }
        if(!results.length)throw Error(failure||'没有取得可用的对白草稿。');
        if(!valid())throw Error('漫画已改变，本次未覆盖对白。');
        const accepted=await reviewDialogueDraft(record,results,valid,signal);signal.throwIfAborted();if(!accepted)return;
        if(!valid())throw Error('漫画已改变，本次未覆盖对白。');
        const byId=new Map(accepted.map(v=>[v.id,v.letters]));
        await save(target,current=>({...current,panels:current.panels.map(p=>byId.has(p.id)?{...p,letters:byId.get(p.id)}:p)}),[],true);
        status(failure?'已采用完成部分的对白，其余画格保留原文。'+failure:'对白已更新，图片保持原样。可继续改字、定位和导出。',failure?'warning':'success');
    }

    function mountProjectTools() {
        const anchor=field('comicPlan'),container=anchor?.closest?.('[data-page="comic"]')??anchor?.parentElement;
        if(!container?.prepend)return; // Contract fixtures can use the public methods without a browser DOM.
        projectTools=document.createElement('section');projectTools.className='studio-group studio-stack';projectTools.dataset.comicProjectTools='';
        const heading=document.createElement('h4');heading.className='studio-group-heading';heading.textContent='漫画来源与项目';projectTools.append(heading);
        const label=document.createElement('label');label.textContent='这次使用什么画面';tool.mode=document.createElement('select');tool.mode.dataset.lock='';
        tool.mode.replaceChildren(...Object.entries(COMIC_SOURCE_MODES).map(([id,name])=>new Option(name,id)));label.append(tool.mode);projectTools.append(label);
        tool.note=document.createElement('p');tool.note.className='studio-note';tool.note.textContent='已有图片可以直接排版，不需要生图连接。';projectTools.append(tool.note);
        const actions=document.createElement('div');actions.className='studio-row studio-actions';projectTools.append(actions);
        const utility=document.createElement('details'),utilitySummary=document.createElement('summary'),utilityActions=document.createElement('div');utility.className='studio-stack';utilitySummary.textContent='项目与导出';utilityActions.className='studio-row studio-actions';utility.append(utilitySummary,utilityActions);projectTools.append(utility);
        const fileInput=(title,key,accept,multiple,handler,parent=actions)=>{const wrapper=document.createElement('label');wrapper.className='studio-file';wrapper.textContent=title;tool[key+'Row']=wrapper;
            const input=document.createElement('input');input.type='file';input.accept=accept;input.multiple=multiple;input.dataset.lock='';tool[key]=input;
            input.onchange=async()=>{const files=Array.from(input.files??[]);input.value='';if(!files.length)return;try{await handler(files);}catch(error){status(error.message,'warning');}};wrapper.append(input);parent.append(wrapper);return input;};
        fileInput('上传漫画图片','upload','image/png,image/jpeg,image/webp,image/gif,image/avif',true,files=>importImages(files,{sourceMode:tool.mode.value==='whole-page'?'whole-page':'images',textBaked:tool.sourceBaked?.checked??false}));
        fileInput('导入漫画项目','importProject','.json,application/json',false,async files=>importProject(await files[0].text()),utilityActions);
        const button=(title,key,handler,parent=actions)=>{const control=document.createElement('button');control.type='button';control.dataset.lock='';control.textContent=title;tool[key]=control;
            control.onclick=()=>{try{const work=handler();work?.catch?.(error=>status(error.message,'warning'));}catch(error){status(error.message,'warning');}};parent.append(control);return control;};
        tool.bookTools=document.createElement('details');tool.bookTools.className='studio-stack studio-comic-append';tool.bookTools.hidden=true;
        const bookTitle=document.createElement('summary');bookTitle.textContent='续画漫画';tool.bookTools.append(bookTitle);utility.append(tool.bookTools);
        tool.bookSummary=document.createElement('p');tool.bookSummary.className='studio-note';tool.bookTools.append(tool.bookSummary);
        button('保存为长篇漫画','startBook',startLongBook,tool.bookTools);
        const appendLabel=document.createElement('label');appendLabel.textContent='追加页数';tool.appendPages=document.createElement('select');tool.appendPages.replaceChildren(new Option('1页','1'),new Option('2页','2'),new Option('3页','3'));appendLabel.append(tool.appendPages);tool.bookTools.append(appendLabel);
        const briefLabel=document.createElement('label');briefLabel.textContent='续画要求（可选）';tool.appendBrief=document.createElement('textarea');tool.appendBrief.rows=2;tool.appendBrief.placeholder='例如：补画接茶后的反应';briefLabel.append(tool.appendBrief);tool.bookTools.append(briefLabel);
        button('预览新分镜','appendBatch',()=>run(appendNextBatch),tool.bookTools);
        const range=document.createElement('div');range.className='studio-grid studio-grid-compact';tool.bookTools.append(range);
        for(const [key,title]of [['batchFrom','起始页'],['batchTo','结束页']]){const label=document.createElement('label');label.textContent=title;tool[key]=document.createElement('input');Object.assign(tool[key],{type:'number',min:1,step:1,value:1});label.append(tool[key]);range.append(label);}
        button('选定本批页码','applyBatchRange',()=>selectBatchRange({fromPage:tool.batchFrom.value,toPage:tool.batchTo.value}),tool.bookTools);
        button('打开已存项目','openProject',chooseLocalProject);
        button('导出可编辑项目','exportProject',exportProject,utilityActions);
        button('管理本书字体（可选）','manageFonts',openFontManager,utilityActions);
        button('导出全部页面 ZIP','exportBook',()=>run(exportBook),utilityActions);
        button('按当前分镜生成整页 · 1张','wholeGenerate',()=>run(drawWholePage));
        mountMoss(projectTools);
        button('重试保存','retrySave',retrySaveProject,utilityActions);
        const sourceBakedLabel=document.createElement('label');sourceBakedLabel.className='studio-check';tool.sourceBakedRow=sourceBakedLabel;tool.sourceBaked=document.createElement('input');tool.sourceBaked.type='checkbox';sourceBakedLabel.append(tool.sourceBaked,document.createTextNode('上传的图已经含有文字（保留原字，不重复加字）'));projectTools.append(sourceBakedLabel);
        const wholeBakedLabel=document.createElement('label');wholeBakedLabel.className='studio-check';tool.wholeBakedRow=wholeBakedLabel;tool.wholeBaked=document.createElement('input');tool.wholeBaked.type='checkbox';wholeBakedLabel.append(tool.wholeBaked,document.createTextNode('整页生成时把文字画进图里（之后不能单独改字；默认关闭）'));utility.append(wholeBakedLabel);
        tool.mode.onchange=async()=>{
            if(busy())return;
            if(tool.mode.value==='panels'){
                if(session?.unsaved&&!await confirm('当前漫画还没存好，切换会关闭本页。请先导出项目，或确认切换。',{title:'当前内容尚未保存',accept:'确认切换'})){tool.mode.value=session.record.sourceMode??'panels';return;}
                session=null;forgetProject();readVersion++;void refresh(true);
            }
            else {tool.note.textContent=tool.mode.value==='whole-page'?'每张图作为一整页。保留原画面，再单独编辑文字。':'按选择顺序把图片放入画格，原图和对白分开保存。';}
            sourceToolVisibility();
        };
        const details=document.createElement('details');details.className='studio-stack';const summary=document.createElement('summary');summary.textContent='版式、裁切与文字避让（可选）';details.append(summary);projectTools.append(details);
        if(draftDialogue){
            const dialogueBox=document.createElement('details'),dialogueTitle=document.createElement('summary');dialogueBox.className='studio-stack';dialogueTitle.textContent='用看图API写对白草稿（可选）';dialogueBox.append(dialogueTitle);
            const label=document.createElement('label');label.textContent='对白要求（可留空）';tool.dialogueBrief=document.createElement('textarea');tool.dialogueBrief.rows=2;tool.dialogueBrief.placeholder='例如：两人轻松聊天，保留一点悬念';label.append(tool.dialogueBrief);dialogueBox.append(label);
            const note=document.createElement('p');note.className='studio-note';note.textContent='只在点击后调用看图API，会使用其额度。先展示可修改草稿，确认后只更新文字层。';dialogueBox.append(note);
            button('为本页图片写对白草稿','draftDialogue',()=>run(draftPageDialogue),dialogueBox);projectTools.append(dialogueBox);
        }
        const input=(title,key,defaultValue='')=>{const label=document.createElement('label');label.textContent=title;const control=document.createElement('input');control.value=defaultValue;tool[key]=control;label.append(control);details.append(label);return control;};
        const frameDragLabel=document.createElement('label');frameDragLabel.className='studio-check';tool.frameDrag=document.createElement('input');tool.frameDrag.type='checkbox';frameDragLabel.append(tool.frameDrag,document.createTextNode('在预览图上拖动画格（不重画）'));details.append(frameDragLabel);
        tool.frameDrag.onchange=()=>{field('comicCanvas').style.touchAction=tool.frameDrag.checked?'none':'pan-y';};
        input('当前格：左、上、宽、高（0—1000）','frame');input('原图裁切：左、上、宽、高（可留空）','crop');
        const avoidLabel=document.createElement('label');avoidLabel.textContent='不让文字盖住的区域（每行：左、上、右、下，0—1000；可留空）';tool.avoid=document.createElement('textarea');tool.avoid.rows=2;avoidLabel.append(tool.avoid);details.append(avoidLabel);
        tool.avoid.onchange=()=>{try{const rows=tool.avoid.value.trim()?tool.avoid.value.trim().split(/\n/).map(line=>line.split(/[,，\s]+/).filter(Boolean).map(Number)):[];
            if(rows.length>24||rows.some(box=>box.length!==4||box.some(n=>!Number.isFinite(n)||n<0||n>1000)||box[2]<=box[0]||box[3]<=box[1]))throw Error('每个避让区需要四个有效数字：左、上、右、下。');
            const target=session,panel=selected(target);if(panel)void editPanel(target,panel.id,p=>({...p,letteringAvoid:rows}));
        }catch(error){status(error.message,'warning');}};
        const fitLabel=document.createElement('label');fitLabel.textContent='图片如何放入画格';tool.fit=document.createElement('select');tool.fit.replaceChildren(new Option('保留全图','contain'),new Option('填满画格','cover'));fitLabel.append(tool.fit);details.append(fitLabel);
        const shapeLabel=document.createElement('label');shapeLabel.textContent='格形';tool.shape=document.createElement('select');tool.shape.replaceChildren(new Option('保留当前格形','keep'),new Option('矩形','rect'),new Option('左斜格','left'),new Option('右斜格','right'));shapeLabel.append(tool.shape);details.append(shapeLabel);
        const coordinates=(value,optional=false)=>{if(optional&&!value.trim())return null;const numbers=value.split(/[,，\s]+/).filter(Boolean).map(Number);if(numbers.length!==4||!numbers.every(Number.isFinite))throw Error('请填写四个数字，用逗号隔开。');return numbers.map(n=>n/1000);};
        button('应用当前格版式','layoutApply',()=>applyLayout({frame:coordinates(tool.frame.value),crop:coordinates(tool.crop.value,true),fit:tool.fit.value,
            clipPolygon:tool.shape.value==='left'?[[.13,0],[1,0],[.87,1],[0,1]]:tool.shape.value==='right'?[[0,0],[.87,0],[1,1],[.13,1]]:tool.shape.value==='rect'?null:undefined}),details);
        fileInput('替换当前格原图','replace','image/png,image/jpeg,image/webp,image/gif,image/avif',false,files=>replaceImage(files[0]),details);
        for(const [key,title]of [['empty','这格作为留白（不要求放图）'],['baked','这张图已含文字，暂停叠加文字层']]){const label=document.createElement('label');label.className='studio-check';tool[key]=document.createElement('input');tool[key].type='checkbox';label.append(tool[key],document.createTextNode(title));details.append(label);}
        tool.empty.onchange=()=>{const target=session,panel=selected(target);if(panel)void editPanel(target,panel.id,p=>({...p,empty:tool.empty.checked}));};
        tool.baked.onchange=()=>void applyLayout({textBaked:tool.baked.checked}).catch(error=>status(error.message,'warning'));
        const effectBox=document.createElement('details');effectBox.className='studio-stack';const effectTitle=document.createElement('summary');effectTitle.textContent='逐页色彩与真实网点（不重画）';effectBox.append(effectTitle);details.append(effectBox);
        const scopeLabel=document.createElement('label');scopeLabel.textContent='后期效果改哪里';tool.effectScope=document.createElement('select');tool.effectScope.replaceChildren(new Option('全书默认','book'),new Option('只改当前页','page'));scopeLabel.append(tool.effectScope);effectBox.append(scopeLabel);tool.effectScope.onchange=syncEffectControls;
        const colourLabel=document.createElement('label');colourLabel.textContent='页面后期色彩';tool.colour=document.createElement('select');tool.colour.replaceChildren(...Object.entries(COMIC_COLOUR_MODES).map(([id,name])=>new Option(name,id)));colourLabel.append(tool.colour);effectBox.append(colourLabel);
        const paletteLabel=document.createElement('label');paletteLabel.textContent='限定色（2—8个颜色值，逗号隔开；可保留默认）';tool.palette=document.createElement('input');paletteLabel.append(tool.palette);effectBox.append(paletteLabel);
        const toneLabel=document.createElement('label');toneLabel.className='studio-check';tool.toneEnabled=document.createElement('input');tool.toneEnabled.type='checkbox';toneLabel.append(tool.toneEnabled,document.createTextNode('启用黑白网点后期'));effectBox.append(toneLabel);
        for(const [key,title,min,max,step,value]of [['toneDensity','网点密度（越大越密）',2,30,1,10],['toneThreshold','阴影阈值（越大保留的网点阴影越多）',.1,.95,.05,.7],['toneAngle','网点角度',-90,90,1,45]]){
            const label=document.createElement('label');label.textContent=title;tool[key]=document.createElement('input');Object.assign(tool[key],{type:'number',min,max,step,value});label.append(tool[key]);effectBox.append(label);}
        tool.effectNote=document.createElement('p');tool.effectNote.className='studio-note';effectBox.append(tool.effectNote);
        button('应用后期效果（不重画）','applyEffects',()=>applyPageEffects({colour:tool.colour.value,palette:tool.palette.value.split(/[,，\s]+/).filter(Boolean),
            screentone:{enabled:tool.toneEnabled.checked,density:Number(tool.toneDensity.value),threshold:Number(tool.toneThreshold.value),angle:Number(tool.toneAngle.value)}},
            tool.effectScope.value==='page'?{page:session.page}:{}),effectBox);
        button('当前页改用全书默认','resetPageEffects',()=>{const target=session;if(!target?.record)return;return save(target,record=>clearComicPageEffects(record,target.page),[],false);},effectBox);
        button('检查跨格人物变化','continuity',()=>{
            const target=session;if(!target?.record)return;
            const confirmed=target.record.panels.flatMap((panel,index)=>(panel.continuityState?.roles??[]).flatMap(role=>{
                const before=previousComicContinuity(target.record,panel.id,role.characterId);
                if(!before)return [];
                const changes=comicContinuityChanges(before.role,role);
                if(!changes.length)return [];
                return ['第 '+(before.index+1)+' 格 → 第 '+(index+1)+' 格 · '+role.name+' · '+role.characterId,
                    ...changes.map(item=>item.label+'：'+(item.before||'未登记')+' → '+(item.after||'未登记')),
                    '已确认依据 · '+role.evidence.quote];
            }));
            if(confirmed.length){tool.continuityNote.textContent=confirmed.join('\n');return;}
            const rows=comicContinuityReport(target.record);tool.continuityNote.textContent=rows.length?rows.map(row=>'第'+(row.fromIndex+1)+'格 → 第'+(row.toIndex+1)+'格 · '+row.label+'：'+row.changed.map(v=>({appearance:'外貌',outfit:'服装',side:'左右位置',depth:'前后位置'}[v])).join('、')+'发生变化'+(row.confirmed?'；已确认剧情变化':row.note?'；'+row.note:'；请核对是否为剧情变化')).join('\n'):'没有发现已填人物资料之间的变化。未填的资料不会猜测为一致。';
        },details);
        button('记录本格人物与状态','continuityState',openContinuity);
        const confirmLabel=document.createElement('label');confirmLabel.className='studio-check';tool.confirmContinuity=document.createElement('input');tool.confirmContinuity.type='checkbox';confirmLabel.append(tool.confirmContinuity,document.createTextNode('当前格的变化已核对，属于剧情需要'));details.append(confirmLabel);
        tool.confirmContinuity.onchange=()=>{const target=session,panel=selected(target);if(panel)void editPanel(target,panel.id,p=>({...p,continuityConfirmed:tool.confirmContinuity.checked}));};
        tool.continuityNote=document.createElement('p');tool.continuityNote.className='studio-note';tool.continuityNote.style.whiteSpace='pre-wrap';details.append(tool.continuityNote);
        const templateInput=document.createElement('textarea');templateInput.rows=3;templateInput.placeholder='本机版式模板 JSON（含出血与前景引用，原图仍在本机）';details.append(templateInput);
        button('复制当前页版式到下方','copyLayout',()=>{templateInput.value=JSON.stringify(currentTemplate(layoutPage(),true),null,2);},details);
        button('将模板应用到当前页','pasteLayout',()=>{
            const page=layoutPage();let value;
            try{value=JSON.parse(templateInput.value);}catch{throw Error('版式模板不是完整JSON。');}
            if(value?.version===undefined)value={...value,kind:'avs-comic-layout',version:1,readingDirection:value?.readingDirection==='ltr'?'ltr':'rtl'};
            const template=readComicLayoutTemplate(value);
            return save(page.target,record=>{
                assertLayoutPage(page);
                return {...withComicPageTemplate(record,template,page.start,page.end),readingDirection:template.readingDirection};
            },[],true);
        },details);
        const exchange=document.createElement('details'),exchangeTitle=document.createElement('summary');
        exchange.className='studio-stack';exchangeTitle.textContent='分享与采用漫画版式';exchange.append(exchangeTitle);details.append(exchange);
        const layoutName=document.createElement('input'),nameLabel=document.createElement('label');
        layoutName.maxLength=120;layoutName.dataset.comicLayoutName='';nameLabel.append('版式素材名称（可选）',layoutName);exchange.append(nameLabel);
        function layoutPage(){
            const target=session;if(!target?.record||!paneActive(target)||!sourceSelected(target))throw Error('请先打开当前聊天的漫画页面。');
            return {target,page:target.page,record:target.record,scope:scope(),...rangeFor(target)};
        }
        function assertLayoutPage(expected){
            const actual=layoutPage();
            if(expected.target!==actual.target||expected.page!==actual.page||expected.record!==actual.record||expected.scope!==actual.scope)throw Error('漫画页面已变化，请重新预览版式。');
        }
        layerControls=mountComicLayerControls(host,{read:layoutPage,busy,uniqueId,status,commit:(page,decoration,images=[])=>{
            assertLayoutPage(page);
            return save(page.target,record=>{
                assertLayoutPage(page);
                return withComicPageDecoration(record,page.page,decoration);
            },images,false);
        }});
        details.append(layerControls.root);
        function currentTemplate(page,local=false){
            const {record,start,end}=page,spec=specOf(record),panels=record.panels.slice(start,end);
            const geometry={kind:'avs-comic-layout',version:1,readingDirection:record.readingDirection??'rtl',
                cells:panels.map((panel,index)=>panel.frame??spec.cells[index]),polygons:panels.map(panel=>panel.clipPolygon??null)};
            return readComicLayoutTemplate(local?{...geometry,version:2,pageWidth:spec.pageWidth,pageHeight:spec.pageHeight,
                decoration:comicPageDecoration(record.pageDecorations?.[page.page],pageGeometry(record)),panelCrops:panels.map(panel=>panel.crop??null),
                panelFits:panels.map(panel=>panel.fit??'contain')}:geometry);
        }
        function shareLayout(local=false){
            const page=layoutPage(),payload=currentTemplate(page);
            if(local&&(page.target.unsaved||page.target.conflict))throw Error('请先保存漫画项目，再收藏带原图引用的本机版式。');
            const resource=readCatalogResource({id:uniqueId(),kind:'layout',name:layoutName.value.trim()||'漫画版式 · '+payload.cells.length+'格',payload});
            return local?{...resource,localComicLayout:currentTemplate(page,true)}:resource;
        }
        button('导出本页版式素材包','exportLayoutResource',async()=>{
            const resource=shareLayout();
            download(await exportResourcePackage([resource],{title:resource.name}),'AVS-Comic-Layout.json');
            status('已导出本页格形。出血和前景引用可保存在本机版式或随可编辑项目导出。');
        },exchange);
        button('收藏本页版式到素材库','saveLayoutResource',async()=>{
            const control=tool.saveLayoutResource;control.disabled=true;
            try{
                const {target,page}=layoutPage();await target.write;
                if(session!==target||target.page!==page)throw Error('漫画页面已改变，请重新收藏版式。');
                await library.putResource(shareLayout(true));status('版式已存入素材库。格形、裁切、出血和前景引用保存在本机。');
            }finally{control.disabled=false;}
        },exchange);
        tool.saveLayoutResource.hidden=typeof library.putResource!=='function';
        const picker=document.createElement('select'),pickerLabel=document.createElement('label');picker.dataset.comicLayoutChoice='';
        pickerLabel.append('选择版式',picker);
        const preview=document.createElement('div');preview.className='studio-stack';preview.hidden=true;
        preview.dataset.comicLayoutPreview='';exchange.append(preview);
        const description=document.createElement('p');description.className='studio-note';description.setAttribute('role','status');
        const diagram=document.createElement('div');diagram.setAttribute('aria-hidden','true');
        diagram.style.cssText='position:relative;width:min(100%,240px);aspect-ratio:2/3;background:var(--avs-theme-soft,#edf5fa);border:1px solid var(--avs-theme-line,#d5e6ee)';
        preview.append(pickerLabel,description,diagram);
        let candidate, previewToken=0;
        const apply=()=>{
            if(!candidate)throw Error('请先读取并预览版式。');
            const {page,row}=candidate;assertLayoutPage(page);
            return save(page.target,record=>{
                assertLayoutPage(page);
                return withComicPageTemplate(record,row.payload,page.start,page.end);
            },[],true,false,true).then(()=>{
                preview.hidden=true;candidate=undefined;
                status('版式已应用到第 '+(page.page+1)+' 页。');
            });
        };
        const applyButton=button('确认应用到当前页','applyLayoutResource',apply,preview);
        function showLayouts(resources,page){
            assertLayoutPage(page);
            const layouts=[];
            for(const row of resources){
                if(row.kind!=='layout')continue;
                try{layouts.push({...row,payload:readComicLayoutTemplate(row.localComicLayout??row.payload)});}catch{ /* Older general-purpose layout cards can remain in the resource library. */ }
            }
            if(!layouts.length)throw Error('没有找到可采用的 AVS 漫画版式。');
            picker.replaceChildren(...layouts.map((row,index)=>new Option(row.name,String(index))));
            pickerLabel.hidden=layouts.length===1;
            picker.onchange=()=>{
                const row=layouts[Number(picker.value)],{cells,polygons,readingDirection,decoration}=row.payload;
                const sameSize=cells.length===page.end-page.start;
                candidate=sameSize?{page,row}:undefined;applyButton.disabled=!sameSize;
                description.textContent=row.name+' · '+cells.length+'格 · 素材 v'+(row.contentVersion??1)+' · '+(readingDirection==='rtl'?'从右向左':'从左向右')+
                    (row.source?' · 来源 '+row.source:row.provenance?.importedFrom?' · 来源素材 '+row.provenance.importedFrom:' · 本机版式')+
                    (sameSize?(decoration?'。确认后更新第 '+(page.page+1)+' 页的格形、裁切、出血和 '+decoration.layers.length+' 个前景引用，保留本书阅读方向。':
                        '。确认后只更新第 '+(page.page+1)+' 页的格形。'):'。当前页格数不同，请先选择相同格数。');
                diagram.replaceChildren(...cells.map(([x,y,width,height],index)=>{
                    const frame=document.createElement('span');frame.textContent=String(index+1);
                    frame.style.cssText='position:absolute;display:grid;place-items:center;box-sizing:border-box;border:1px solid var(--avs-theme-accent,#1795c2);color:var(--avs-theme-text,#243746);background:var(--avs-theme-input,#d9eaf3)';
                    Object.assign(frame.style,{left:x*100+'%',top:y*100+'%',width:width*100+'%',height:height*100+'%'});
                    if(polygons?.[index])frame.style.clipPath='polygon('+polygons[index].map(([px,py])=>px*100+'% '+py*100+'%').join(', ')+')';
                    return frame;
                }));
            };
            picker.value='0';picker.onchange();preview.hidden=false;
        }
        async function loadLayouts(read){
            const page=layoutPage(),ticket=++previewToken;candidate=undefined;preview.hidden=true;
            const resources=await read();if(ticket===previewToken)showLayouts(resources,page);
        }
        fileInput('读取版式素材包','importLayoutResource','application/json,.json',false,([file])=>loadLayouts(async()=>{
            if(file.size>RESOURCE_PACKAGE_LIMIT)throw Error('素材包超过64 MiB。');
            return parseResourcePackage(await file.text(),{uniqueId}).resources;
        }),exchange).dataset.comicLayoutFile='';
        button('从本机版式素材选择','pickLayoutResource',()=>loadLayouts(()=>library.listResources({kind:'layout'})),exchange);
        tool.pickLayoutResource.hidden=typeof library.listResources!=='function';
        if(analyzeLayout){
            fileInput('参考漫画页学习版式','referenceLayout','image/png,image/jpeg,image/webp',false,files=>run(async signal=>{
                const target=session;if(!target?.record)throw Error('请先打开一份漫画。');const prior=target.record;
                stage('读取参考页格形，不读取人物与原对白');
                const result=await analyzeLayout(files[0],signal);signal.throwIfAborted();
                if(target!==session||prior!==target.record)throw Error('漫画已改变，请重新读取参考版式。');
                const cells=await reviewReferenceLayout(files[0],result,signal);signal.throwIfAborted();if(!cells)return;
                const {start,end}=rangeFor(target);
                if(target!==session||prior!==target.record)throw Error('漫画已改变，请重新读取参考版式。');
                templateInput.value=JSON.stringify({kind:'avs-comic-layout',version:1,cells,readingDirection:result.readingDirection},null,2);
                status(cells.length===end-start?'版式已放入模板框。点击“将模板应用到当前页”，也可以继续修改。':'识别到'+cells.length+'格，当前页是'+(end-start)+'格。版式已保留在模板框；请先准备相同格数。','success');
            }),details);
        }
        const intro=container.querySelector?.(':scope > .studio-page-head');
        if(intro?.after)intro.after(projectTools);else container.prepend(projectTools);
        for(const control of projectTools.querySelectorAll('input,select,textarea'))control.dataset.lock='';
        sourceToolVisibility();
    }

    async function imageForEdit() {
        const target=session;
        if(!target?.record)throw Error('请先打开已有画格的漫画。');
        await target.write;
        if(target!==session || !sourceSelected(target))throw Error('漫画来源已变化，请重新选择。');
        if(target.unsaved || target.conflict)throw Error('这份漫画尚未成功保存，请先处理保存问题。');
        const panel=selected(target),generation=panel?.generation;
        if(!panel?.imageId)throw Error('请先生成或选择需要修图的画格。');
        if(!generation?.model)throw Error('这张旧画格没有完整出图参数，请先重画后再局部修图。');
        const blob=await readImage(target,panel.imageId);
        if(target!==session || !sourceSelected(target) || selected(target)!==panel)throw Error('画格已切换，请重新选择。');
        if(!blob || typeof blob.arrayBuffer!=='function' || !blob.size)throw Error('无法读取这张画格的原图。');
        const scope=sourceScope(target.source,generation.scope || target.record.scope);
        return {...structuredClone(generation),id:panel.imageId,seriesId:generation.seriesId || panel.imageId,
            title:(target.record.title || '漫画')+' · 第 '+(target.record.panels.indexOf(panel)+1)+' 格',
            source:target.source.key,text:target.source.text,index:target.source.index,scope,
            cardKey:generation.cardKey || target.record.cardKey,blob,
            requestPlan:generation.requestPlan ?? structuredClone(panel.scene),
            comicTarget:{key:target.key,historyId:target.record.historyId,panelId:panel.id,imageId:panel.imageId,scope}};
    }

    async function saveImageEdit(target,row) {
        if(!target?.key || !target.historyId || !target.panelId || !target.imageId)throw Error('局部修图的原画格信息不完整。');
        if(!row?.id || row.id===target.imageId || !row.blob || typeof row.blob.arrayBuffer!=='function' || !row.blob.size) {
            throw Error('局部修图未返回有效的新图片。');
        }
        if(session?.key===target.key)await session.write;
        const stored=await library.getComic(target.key);
        const panel=stored?.panels?.find(panel=>panel.id===target.panelId);
        if(!stored || stored.historyId!==target.historyId || panel?.imageId!==target.imageId) {
            throw Error('原漫画或画格已改变，本次局部修图未覆盖已有内容。');
        }
        const scope=sourceScope({key:(()=>{try{return JSON.parse(target.key)[0];}catch{return '';}})()},stored.scope || panel.generation?.scope);
        if(target.scope && scope!==target.scope || row.scope && target.scope && row.scope!==target.scope) {
            throw Error('局部修图所属聊天不一致，未保存到其它漫画。');
        }
        const {blob,comicTarget,...generation}=row;
        const next={...stored,scope:stored.scope || target.scope,cardKey:stored.cardKey || row.cardKey,retentionManaged:true,
            panels:stored.panels.map(entry=>entry.id===target.panelId?{...entry,imageId:row.id,generation,
                previousImageId:entry.imageId,previousGeneration:entry.generation,
                previousLetterAreas:entry.letterAreas,letterAreas:undefined}:entry)};
        const committed=await library.commitComic(target.key,next,stored.revision,[[row.id,blob]]);
        session=null;readVersion++;paintVersion++;
        if(isActive()) {
            await refresh(true);
            if(session?.key===target.key && session.record?.historyId===target.historyId) {
                session.panel=target.panelId;render(session);
            }
        }
        return committed;
    }

    function bind() {
        mountProjectTools();
        for(const [name,key]of [['comicBeat','beat'],['comicContinuity','continuity']])if(field(name))field(name).onchange=()=>{
            const target=session,panel=selected(target);if(!panel||busy())return;void editPanel(target,panel.id,entry=>({...entry,[key]:field(name).value}));
        };
        for(const [name,delta]of [['comicPreviousPage',-1],['comicNextPage',1]])if(field(name))field(name).onclick=()=>{
            const target=session;if(!target?.record||busy())return;const record=target.record,count=specOf(record).cells.length,index=record.panels.findIndex(p=>p.id===target.panel),destination=index+delta*count;
            if(destination<0||destination>=record.panels.length)return;target.page+=delta;
            void save(target,current=>{const panels=[...current.panels],[panel]=panels.splice(index,1);panels.splice(destination,0,panel);return {...current,panels};},[],true).catch(error=>status(error.message,'warning'));
        };
        if(field('comicApplyLetterStyle'))field('comicApplyLetterStyle').onclick=()=>{
            const target=session;if(!target?.record||busy())return;
            void save(target,record=>({...record,readingDirection:field('comicReading').value,letterFlow:field('comicFlow').value,letteringStyle:field('comicLetterStyle').value}),[],true).catch(error=>status(error.message,'warning'));
        };
        const canvas=field('comicCanvas');let drag;
        const location=event=>{const r=canvas.getBoundingClientRect();return {x:(event.clientX-r.left)*canvas.width/r.width,y:(event.clientY-r.top)*canvas.height/r.height};};
        const contains=(r,p)=>p.x>=r.x&&p.x<=r.x+r.width&&p.y>=r.y&&p.y<=r.y+r.height;
        canvas.addEventListener?.('pointerdown',event=>{
            const target=session;if(!target?.record||busy())return;const p=location(event),hit=[...(target.hitMap??[])].reverse().find(h=>contains(h.frame,p));if(!hit)return;
            if(tool.frameDrag?.checked){event.preventDefault();canvas.setPointerCapture?.(event.pointerId);target.panel=hit.panelId;
                render(target,true);
                const preview=document.createElement('canvas');preview.width=canvas.width;preview.height=canvas.height;preview.getContext('2d').drawImage(canvas,0,0);
                const index=target.record.panels.findIndex(panel=>panel.id===hit.panelId),panel=target.record.panels[index];
                drag={target,hit,start:p,pointer:event.pointerId,preview,frameOrigin:panel.frame??specOf(target.record).cells[index%specOf(target.record).cells.length]};return;}
            if(target.placing){const chosen=target.placing;target.placing=undefined;if(chosen.panelId!==hit.panelId){status('请点选原文字所属画格。','warning');return;}
                const normalized=[Math.round(Math.max(0,Math.min(900,(p.x-hit.art.x)/hit.art.width*1000))),Math.round(Math.max(0,Math.min(900,(p.y-hit.art.y)/hit.art.height*1000)))];
                void editLetter(target,hit.panelId,chosen.index,{position:normalized});return;}
            const row=[...hit.rows].reverse().find(row=>row.manga&&!row.margin&&!row.entry.locked&&contains(row.bounds??row,p));
            if(row&&field('comicLetterDrag')?.checked){event.preventDefault();canvas.setPointerCapture?.(event.pointerId);
                const preview=document.createElement('canvas');preview.width=canvas.width;preview.height=canvas.height;preview.getContext('2d').drawImage(canvas,0,0);
                drag={target,hit,row,start:p,pointer:event.pointerId,preview};}
            else {target.panel=hit.panelId;render(target);}
        });
        canvas.addEventListener?.('pointermove',event=>{
            if(!drag||event.pointerId!==drag.pointer)return;event.preventDefault();const p=location(event),ctx=canvas.getContext('2d'),r=drag.frameOrigin?drag.hit.frame:drag.row.bounds??drag.row;
            ctx.drawImage(drag.preview,0,0);ctx.save();ctx.strokeStyle='#0796dc';ctx.lineWidth=4;ctx.setLineDash?.([10,6]);ctx.strokeRect(r.x+p.x-drag.start.x,r.y+p.y-drag.start.y,r.width,r.height);ctx.restore();
        });
        canvas.addEventListener?.('pointerup',event=>{
            if(!drag||event.pointerId!==drag.pointer)return;const d=drag;drag=undefined;if(d.target!==session||busy())return;
            if(d.frameOrigin){const p=location(event),spec=specOf(d.target.record),frame=movedComicCell(d.frameOrigin,(p.x-d.start.x)/(spec.pageWidth-44+15),(p.y-d.start.y)/(spec.pageHeight-44+15));
                void applyLayout({frame}).catch(error=>status(error.message,'warning'));return;}
            const p=location(event),art=d.hit.art,x=d.row.x+p.x-d.start.x,y=d.row.y+p.y-d.start.y;
            const position=[Math.round(Math.max(0,Math.min(1000-d.row.width/art.width*1000,(x-art.x)/art.width*1000))),Math.round(Math.max(0,Math.min(1000-d.row.height/art.height*1000,(y-art.y)/art.height*1000)))];
            void editLetter(d.target,d.hit.panelId,d.row.entryIndex,{position});
        });
        canvas.addEventListener?.('pointercancel',()=>{drag=undefined;if(session)void paint(session);});
        if(field('comicLetterDrag'))field('comicLetterDrag').onchange=()=>{canvas.style.touchAction=field('comicLetterDrag').checked?'none':'pan-y';};
        if(field('comicRead'))field('comicRead').onclick=async()=>{
            const target=session;if(!target?.record||busy())return;await target.write;
            readerClose?.();
            const record=target.record,modal=document.createElement('dialog');modal.className='studio-library-window studio-comic-reader';
            modal.innerHTML='<header><button data-back>上一页</button><span data-label></span><button data-next>下一页</button><button data-close>关闭</button></header><div class="studio-row"><button data-out>缩小</button><button data-in>放大</button></div><div class="studio-reader-scroll"><img alt="漫画阅读页"></div>';
            (document.getElementById?.('avs-illustration-studio')??document.body).append(modal);let page=target.page,url,zoom=1,version=0;
            const image=modal.querySelector('img'),q=s=>modal.querySelector(s),resize=()=>{image.style.width=Math.max(250,modal.clientWidth-25)*zoom+'px';};
            const close=()=>{version++;if(url)host.URL.revokeObjectURL(url);modal.close();modal.remove();if(readerClose===close)readerClose=undefined;};readerClose=close;
            const paint=async()=>{const token=++version;try{const blob=await comicPageBlob(host,specOf(record),page,record.panels,id=>readImage(target,id));if(token!==version)return;
                if(url)host.URL.revokeObjectURL(url);url=host.URL.createObjectURL(blob);image.src=url;q('[data-label]').textContent=(record.title||'漫画')+' · '+(page+1)+'/'+record.pages;resize();}catch(error){
                if(token!==version)return;
                image.removeAttribute('src');q('[data-label]').textContent=error.message;status(error.message,'warning');
            }};
            q('[data-back]').onclick=()=>{page=Math.max(0,page-1);void paint();};q('[data-next]').onclick=()=>{page=Math.min(record.pages-1,page+1);void paint();};
            q('[data-in]').onclick=()=>{zoom=Math.min(4,zoom*1.4);resize();};q('[data-out]').onclick=()=>{zoom=Math.max(1,zoom/1.4);resize();};q('[data-close]').onclick=close;modal.addEventListener('cancel',event=>{event.preventDefault();close();});modal.showModal();void paint();
        };
        field('comicPlan').onclick = () => run(createPlan);
        field('comicGenerate').onclick = () => run(signal=>drawPanels(signal,false));
        field('comicSingle').onclick = () => run(signal=>drawPanels(signal,true));
        if (openRevision) {
            field('comicRepeat').onclick=()=>run(signal=>drawPanels(signal,true,{original:selected(session)?.generation}));
            field('comicManualRevision').onclick=()=>revisePanel(true);
            field('comicAiRevision').onclick=()=>revisePanel(false);
        }
        field('comicExport').onclick = () => run(exportPage);
        if (insert) field('comicInsert').onclick=insertPage;
        field('comicScan').onclick = () => run(async signal=>{
            await scanPage(session,session.page,signal,true);
            status('本页落字已更新。拥挤画格的文字放在格外留白。','success');
        });
        field('comicPage').onchange = () => {
            const target = session;
            target.page = Number(field('comicPage').value);
            target.panel = target.record.panels[rangeFor(target).start].id;
            render(target);
        };
        field('comicPanel').onchange = () => { session.panel=field('comicPanel').value; render(session); };
        field('comicScene').onchange = () => {
            const target = session, panel = selected(target), base = field('comicScene').value.trim();
            if (!base) { field('comicScene').value = panel.scene.base; return; }
            void editPanel(target,panel.id,entry=>({...entry,scene:{...entry.scene,base}}));
        };
        field('comicFraming').onchange = () => {
            const target = session, panel = selected(target), framing = field('comicFraming').value.trim();
            if (!framing) { field('comicFraming').value = panel.scene.shot.framing; return; }
            void editPanel(target,panel.id,entry=>({...entry,scene:{...entry.scene,shot:{...entry.scene.shot,framing}}}));
        };
        field('comicAddLetter').onclick = () => {
            const target = session, panel = selected(target);
            void editPanel(target,panel.id,entry=>entry.letters.length >= (target.record.sourceMode==='whole-page'?48:COMIC_MAX_TEXTS) ? entry :
                {...entry,letters:[...entry.letters,{type:'dialogue',anchor:'auto',text:''}]},true);
        };
        field('comicUndo').onclick = () => {
            const target = session, panel = selected(target);
            if (panel.previousImageId) void editPanel(target,panel.id,entry=>({...entry,
                imageId:entry.previousImageId,previousImageId:entry.imageId,
                scene:entry.previousScene??entry.previousGeneration?.requestPlan??entry.scene,previousScene:entry.scene,artNeedsUpdate:false,
                letterAreas:entry.previousLetterAreas,previousLetterAreas:entry.letterAreas,
                generation:entry.previousGeneration,previousGeneration:entry.generation}),false);
        };
        field('comicEarlier').onclick = () => reorder(-1);
        field('comicLater').onclick = () => reorder(1);
    }
    return {bind,refresh,availability,queueSnapshot,imageForEdit,saveImageEdit,importImages,importProject,exportProject,exportBook,drawWholePage,draftPageDialogue,appendNextBatch,startLongBook,selectBatchRange,applyPageEffects,retrySaveProject,importFont,removeFont,openFontManager,
        generateSelectedBatch:(signal,range)=>{if(range)selectBatchRange(range);return drawPanels(signal,false);},applyLayout,replaceImage,openProject,
        setCreationIdentity,creationIdentityContext,getCreationIdentity:()=>structuredClone(session?.record?.creationIdentity),
        currentProject:()=>session?.record?structuredClone(session.record):null,
        dispose(){readerClose?.();for(const modal of auxiliaryDialogs){modal.close();modal.remove();}auxiliaryDialogs.clear();projectTools?.remove();session=null;readVersion++;paintVersion++;},invalidate() { session=null; readVersion++; paintVersion++; }};
}
import {retainSceneStructure} from './scene-plan-state.js';
