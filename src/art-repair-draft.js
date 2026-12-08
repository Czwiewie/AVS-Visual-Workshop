import {normalizeArtReview} from './art-review.js';

const KEY='avs-workshop-art-repair-v1:';
const modes=['','plain','mask'];
const phases=['ready','requesting','unknown','rejected','save-pending','completed'];
const idText=value=>typeof value==='string'&&value.length>0&&value.length<=160;
const scoped=value=>typeof value==='string'&&value.length>0&&value.length<=2000;
const editable=draft=>['ready','rejected'].includes(draft?.phase);

export function artRepairDraftMarkup(){
    return `<dialog class="studio-prompt-review" data-field="artRepairDialog" aria-label="作品定点返工草稿">
        <header><h2>作品定点返工草稿</h2><button type="button" data-field="artRepairBack">返回作品</button></header>
        <div class="studio-review-scroll studio-stack">
          <p data-field="artRepairParent" class="studio-note"></p>
          <label>本作品的返工草稿<select data-field="artRepairDrafts"></select></label>
          <ol data-field="artRepairIssues"></ol>
          <label>修复要求<textarea data-field="artRepairInstruction" maxlength="16000" rows="5"></textarea></label>
          <label>是否应用遮罩<select data-field="artRepairMask">
            <option value="">请选择</option><option value="plain">不应用遮罩</option><option value="mask">应用已选区域遮罩</option>
          </select></label>
          <p class="studio-note" data-field="artRepairCapability"></p>
          <figure data-field="artRepairMaskPreview" hidden></figure>
          <p class="studio-note">遮罩只指导编辑范围。修图结果和模型审图意见均需人工核对画面与人体细节。</p>
          <p data-field="artRepairStatus" role="status"></p>
        </div>
        <footer><button type="button" class="studio-primary" data-field="artRepairReview">审阅子版本请求</button></footer>
    </dialog>`;
}

function readIssue(issue){
    const normalized=normalizeArtReview({issues:[issue]}).issues[0];
    if(normalized.description.length>750||normalized.suggestion.length>750)throw Error('审图问题过长，请先缩小检查范围。');
    return normalized;
}

function draftValue(row,scope,parentId){
    if(row?.version!==1||!idText(row.id)||row.scope!==scope||row.parentId!==parentId||
        !phases.includes(row.phase)||!modes.includes(row.mode)||!Array.isArray(row.issues)||!row.issues.length||row.issues.length>20)return;
    try{
        if(typeof row.instruction!=='string'||row.instruction.length>16000)return;
        return {version:1,id:row.id,scope,parentId,issues:row.issues.map(readIssue),instruction:row.instruction,
            phase:row.phase,mode:row.mode,childId:idText(row.childId)?row.childId:undefined};
    }catch{return undefined;}
}

export function createArtRepairDraftStore(storage){
    function key(scope,parentId){
        if(!scoped(scope)||!idText(parentId))throw Error('作品缺少可核对的原聊天和稳定编号。');
        return KEY+JSON.stringify([scope,parentId]);
    }
    function list(scope,parentId){
        const stored=storage.getItem(key(scope,parentId));
        if(!stored)return [];
        const value=JSON.parse(stored);
        if(!Array.isArray(value))throw Error('返工草稿记录不可读。');
        return value.map(row=>draftValue(row,scope,parentId)).filter(Boolean);
    }
    function add(scope,parentId,id,issues){
        const current=list(scope,parentId);
        if(current.some(row=>row.id===id))throw Error('返工草稿编号已使用。');
        const draft=draftValue({version:1,id,scope,parentId,issues,
            instruction:issues.map(row=>row.suggestion).join('\n'),phase:'ready',mode:''},scope,parentId);
        if(!draft)throw Error('请先选择有效的审图问题。');
        storage.setItem(key(scope,parentId),JSON.stringify([...current,draft]));
        return draft;
    }
    function change(draft,values){
        const current=list(draft.scope,draft.parentId),index=current.findIndex(row=>row.id===draft.id);
        if(index<0||JSON.stringify(current[index])!==JSON.stringify(draft))throw Error('返工草稿已在其它页面更新，请重新打开。');
        const next=draftValue({...draft,...values},draft.scope,draft.parentId);
        if(!next||next.id!==draft.id)throw Error('返工草稿状态无效。');
        current[index]=next;
        storage.setItem(key(draft.scope,draft.parentId),JSON.stringify(current));
        return next;
    }
    return {list,add,change};
}

export function createArtRepairDraftView({host,field,scope,getCurrent,loadImage,run,busy,uniqueId,check,submit}){
    const {document,URL}=host,store=createArtRepairDraftStore(host.localStorage);
    let source,draft,working=false,previewUrl,opening=false,boundModal,disposed=false;
    const modal=()=>field('artRepairDialog'),say=value=>{field('artRepairStatus').textContent=value;};
    const same=(a,b)=>!!a?.id&&a.id===b?.id&&a.scope===b.scope;
    const valid=()=>!disposed&&same(getCurrent(),source)&&source.scope===scope();
    function requireParent(row){
        if(!row?.blob?.size||!row.id||row.scope!==scope()||!same(row,getCurrent()))throw Error('请回到该作品所属聊天，并选择已保存的对应版本。');
    }
    function clearPreview(){
        const figure=field('artRepairMaskPreview');figure.replaceChildren();figure.hidden=true;
        if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=undefined;
    }
    function preview(){
        clearPreview();
        if(draft.mode!=='mask'||!draft.issues.some(issue=>issue.region))return;
        const figure=field('artRepairMaskPreview'),image=document.createElement('img'),caption=document.createElement('figcaption'),layer=document.createElement('div');
        previewUrl=URL.createObjectURL(source.blob);image.src=previewUrl;image.alt='所选父图与待应用的遮罩范围';
        layer.style.cssText='position:relative;display:table;margin-inline:auto';
        image.style.cssText='display:block;max-width:100%;max-height:36vh;height:auto;width:auto';layer.append(image);
        for(const {region} of draft.issues){if(!region)continue;
            const [left,top,right,bottom]=region;
            const box=document.createElement('span');box.setAttribute('aria-hidden','true');
            box.style.cssText=`position:absolute;pointer-events:none;left:${left/10}%;top:${top/10}%;width:${(right-left)/10}%;height:${(bottom-top)/10}%;background:#ff45635c;outline:2px solid #ff4563`;
            layer.append(box);
        }
        caption.textContent='框内是本次准备应用遮罩的范围。';figure.append(layer,caption);figure.hidden=false;
    }
    function paintControls(){
        let capability;
        try{capability=valid()?check(source,draft):{reason:'原聊天或所选版本已改变。'};}
        catch(error){capability={reason:error.message};}
        const allowing=editable(draft)&&!working;
        field('artRepairInstruction').disabled=field('artRepairMask').disabled=!allowing;
        field('artRepairBack').disabled=field('artRepairDrafts').disabled=working;
        field('artRepairReview').disabled=!allowing||!draft.mode||!draft.instruction.trim()||!!capability.reason;
        field('artRepairCapability').textContent=capability.reason||capability.text||'';
    }
    function paint(){
        field('artRepairParent').textContent=(source.title||'所选作品')+' · 父版本 '+source.id+' · '+draft.issues.length+' 项问题';
        const issues=draft.issues.map(issue=>{const item=document.createElement('li');item.textContent=issue.description+' · '+issue.suggestion;return item;});
        field('artRepairIssues').replaceChildren(...issues);
        const options=store.list(source.scope,source.id).map((row,index)=>{
            const option=document.createElement('option');option.value=row.id;
            option.textContent='草稿 '+(index+1)+' · '+row.issues.length+' 项'+(row.phase==='completed'?' · 已生成':'');return option;
        });
        const picker=field('artRepairDrafts');picker.replaceChildren(...options);picker.value=draft.id;
        field('artRepairInstruction').value=draft.instruction;field('artRepairMask').value=draft.mode;
        const status={requesting:'上次提交状态未确认。请核对服务端或待画清单。',unknown:'本次请求可能已被受理。请核对服务端。',rejected:'上次请求已被服务端拒绝。原图仍保留。','save-pending':'已回图，请在待画清单按原编号补保存。',completed:'子版本已保存 · '+(draft.childId||'')};
        say(status[draft.phase]||'正在编辑草稿 · 尚未提交生图。');preview();paintControls();
    }
    function refresh(row){
        const button=field('historyRepairDraft');if(!button)return;
        try{button.hidden=!row?.id||row.scope!==scope()||!store.list(row.scope,row.id).length;}catch{button.hidden=true;}
    }
    async function open(row=getCurrent(),issues){
        if(disposed||working||busy()||opening)return;
        opening=true;
        try{
            requireParent(row);
            const saved=await loadImage(row.id);
            if(disposed)return;
            requireParent(saved);
            const recent=store.list(saved.scope,saved.id).at(-1);
            draft=issues?store.add(saved.scope,saved.id,uniqueId(),issues):recent;
            if(!draft)throw Error('这张作品还没有返工草稿。');
            source=saved;
            await reconcile();
            if(disposed)return;
            if(!valid())throw Error('作品已切换，请重新打开返工草稿。');
            paint();refresh(saved);
            if(!modal().open)modal().showModal();
        }finally{opening=false;}
    }
    async function reconcile(){
        if(!draft?.childId||draft.phase==='completed')return;
        const target=draft,related=await loadImage(target.childId);
        if(!disposed&&draft===target&&related?.repairFrom?.draftId===target.id&&related.repairFrom.parentId===target.parentId&&related.scope===target.scope)
            draft=store.change(target,{phase:'completed'});
    }
    function edit(values){
        if(!draft||!valid()||working||!editable(draft))return;
        try{draft=store.change(draft,values);say('草稿已保留 · 尚未提交生图。');}
        catch(error){
            say('修改未保存：'+error.message);
            field('artRepairInstruction').value=draft.instruction;field('artRepairMask').value=draft.mode;
        }
        paintControls();
    }
    async function review(){
        if(!draft||working||busy()||!valid()||!editable(draft))return;
        if(!draft.mode||!draft.instruction.trim())return;
        working=true;paintControls();
        try{
            await run(async signal=>{
                const parent=await loadImage(source.id);requireParent(parent);
                const current=store.list(draft.scope,draft.parentId).find(row=>row.id===draft.id);
                if(JSON.stringify(current)!==JSON.stringify(draft))throw Error('返工草稿已改变，请重新打开。');
                const update=values=>{draft=store.change(draft,values);};
                const execute=()=>submit(parent,draft,signal,{valid,update});
                const lock=host.navigator?.locks;
                if(lock)await lock.request(KEY+draft.id,{mode:'exclusive',ifAvailable:true},token=>{
                    if(!token)throw Error('这个返工草稿已在另一个页面打开。');
                    const latest=store.list(draft.scope,draft.parentId).find(row=>row.id===draft.id);
                    if(JSON.stringify(latest)!==JSON.stringify(current))throw Error('返工草稿已改变，请重新打开。');
                    return execute();
                });
                else await execute();
            },true);
            if(!disposed&&modal().open)paint();
        }catch(error){
            if(disposed)return;
            if(modal().open&&['rejected','unknown','save-pending'].includes(draft.phase))paint();
            const note=field('artRepairStatus'),prior=note.textContent;
            say((['rejected','unknown','save-pending'].includes(draft.phase)&&prior?prior+' ':'')+
                (error.message||'返工没有完成，保留已选父图。'));
        }
        finally{working=false;if(!disposed&&modal().open)paintControls();}
    }
    function protectActiveReview(event){if(working)event.preventDefault();}
    function bind(){
        field('historyRepairDraft').onclick=()=>open().catch(error=>{if(!disposed)field('historyReviewResult').textContent=error.message;});
        field('artRepairInstruction').oninput=event=>edit({instruction:event.target.value});
        field('artRepairMask').onchange=event=>{edit({mode:event.target.value});if(draft)preview();};
        field('artRepairDrafts').onchange=async event=>{
            const previous=draft;
            try{draft=store.list(source.scope,source.id).find(row=>row.id===event.target.value)??draft;await reconcile();if(valid())paint();}
            catch(error){if(!disposed){draft=previous;say(error.message);}}
        };
        field('artRepairReview').onclick=review;
        field('artRepairBack').onclick=()=>{if(!working)modal().close();};
        boundModal=modal();
        boundModal.addEventListener('cancel',protectActiveReview);
        boundModal.addEventListener('close',clearPreview);
    }
    function close(){if(modal()?.open)modal().close();}
    function dispose(){
        if(disposed)return;
        disposed=true;
        if(!boundModal)return;
        boundModal.removeEventListener('cancel',protectActiveReview);
        boundModal.removeEventListener('close',clearPreview);
        field('historyRepairDraft').onclick=null;
        field('artRepairInstruction').oninput=null;
        field('artRepairMask').onchange=null;
        field('artRepairDrafts').onchange=null;
        field('artRepairReview').onclick=null;
        field('artRepairBack').onclick=null;
        clearPreview();
        if(boundModal.open)boundModal.close();
        boundModal=source=draft=undefined;
    }
    return {bind,open,refresh,close,dispose};
}
