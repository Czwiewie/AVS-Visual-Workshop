import {applyComfyProfile,captureCurrentComfyProfile,clearCurrentComfyProfile,migrateComfyProfiles,removeComfyProfile,saveComfyProfile} from './comfy-profiles.js';
import {buildComfySimpleWorkflow,comfySimpleCatalog,loadComfySimpleServer} from './comfy-templates.js';
import {assertCheckedComfyFamily,buildComfyFamilyWorkflow,COMFY_FAMILY_TEMPLATES,comfyFamilyCatalog,comfyFamilyEndpoint} from './comfy-family-templates.js';

export function comfyProfilesMarkup() {
    return `<details class="studio-card studio-stack">
      <summary>工作流库与简易出图</summary>
      <label>已保存的工作流<select data-field="comfyProfileChoice" data-lock></select></label>
      <label>工作流名称<input data-field="comfyProfileName" maxlength="100" placeholder="例如 · SDXL 角色海报" data-lock></label>
      <div class="studio-row">
        <button type="button" data-field="comfyProfileSave" data-lock>保存当前工作流</button>
        <button type="button" data-field="comfyProfileCopy" data-lock>另存为新工作流</button>
        <button type="button" data-field="comfyProfileDelete" data-lock>删除这套</button>
      </div>
      <p class="studio-note">每套独立保存提示词入口、种子入口、标签或自然语言模式，以及工作流内的模型和画幅。切换不会改写历史图片。</p>
      <details class="studio-stack">
        <summary>简易模式 · 模型家族</summary>
        <p class="studio-note">连接已经运行的 ComfyUI。SD1.5 / SDXL 使用 Checkpoint；Flux.1 Dev 和 Anima Base v1 分开选择角色专用资产。枚举只证明服务器列出了该文件。请在兼容性已核对后再确认。</p>
        <label>简易模型家族<select data-field="comfySimpleFamily" data-lock><option value="checkpoint">SD1.5 / SDXL · Checkpoint</option>${Object.entries(COMFY_FAMILY_TEMPLATES).map(([id,row])=>`<option value="${id}">${row.name}</option>`).join('')}</select></label>
        <button type="button" data-field="comfySimpleLoad" data-lock>读取服务器模型</button>
        <p class="studio-note" data-field="comfySimpleStatus" role="status"></p>
        <label><span data-field="comfySimpleModelLabel">基础模型</span><select data-field="comfySimpleModel" data-lock></select></label>
        <label data-field="comfySimpleEncoderRow" hidden><span data-field="comfySimpleEncoderLabel">文本编码器</span><select data-field="comfySimpleEncoder" data-lock></select></label>
        <label data-field="comfySimpleEncoder2Row" hidden>T5-XXL<select data-field="comfySimpleEncoder2" data-lock></select></label>
        <label data-field="comfySimpleVaeRow" hidden>VAE<select data-field="comfySimpleVae" data-lock></select></label>
        <label data-field="comfySimpleAssetsConfirmRow" class="studio-check" hidden><input type="checkbox" data-field="comfySimpleAssetsConfirm" data-lock>已核对这组资产属于所选家族及各自角色</label>
        <label><span data-field="comfySimpleLoraLabel">LoRA（可选）</span><select data-field="comfySimpleLora" data-lock></select></label>
        <label data-field="comfySimpleLoraConfirmRow" class="studio-check" hidden><input type="checkbox" data-field="comfySimpleLoraConfirm" data-lock>已核对这个 LoRA 适用于所选家族的扩散模型单独加载</label>
        <p data-field="comfySimpleLoraInfo" class="studio-note" hidden></p>
        <div class="studio-grid">
          <label>LoRA 强度<input type="number" data-field="comfySimpleLoraStrength" value="0.8" min="-2" max="2" step="0.05" data-lock></label>
          <label>步数<input type="number" data-field="comfySimpleSteps" value="28" min="1" max="100" data-lock></label>
          <label>CFG<input type="number" data-field="comfySimpleCfg" value="5" min="0" max="30" step="0.1" data-lock></label>
          <label>采样器<select data-field="comfySimpleSampler" data-lock></select></label>
          <label>调度器<select data-field="comfySimpleScheduler" data-lock></select></label>
          <label>宽度<input type="number" data-field="comfySimpleWidth" value="832" min="64" max="2048" step="64" data-lock></label>
          <label>高度<input type="number" data-field="comfySimpleHeight" value="1216" min="64" max="2048" step="64" data-lock></label>
        </div>
        <button type="button" data-field="comfySimplePreview" data-lock hidden>预览简易工作流</button>
        <details data-field="comfySimpleGraph" hidden><summary>预览工作流节点图和上游版本</summary><pre class="studio-prompt-view" data-field="comfySimpleGraphContent"></pre></details>
        <button type="button" data-field="comfySimpleCreate" data-lock>创建并使用简易工作流</button>
        <p class="studio-note">这一步只创建客户端工作流，不提交生图任务。首次出图仍由“检查连接与工作流”和实际服务端执行验证。</p>
      </details>
    </details>`;
}

export function createComfyProfilesView({host,field,settings,save,onApply,connection,run,status,uniqueId,confirm}) {
    const Option=host.Option;
    let disposed=false,server,catalog,loadedConnection='',catalogCheck,catalogError,shownSettings,shownProfile,lastRenderedName='',nameDirty=false,preview;
    const selectNames={model:'Model',encoder:'Encoder',encoder2:'Encoder2',vae:'Vae',lora:'Lora',sampler:'Sampler',scheduler:'Scheduler'};
    const roleLabels={model:'扩散模型',encoder:'第一文本编码器',encoder2:'第二文本编码器',vae:'VAE',sampler:'采样器',scheduler:'调度器'};
    const numberNames={width:'Width',height:'Height',steps:'Steps',cfg:'Cfg',loraStrength:'LoraStrength'};
    const text=name=>String(field(name).value ?? '').trim();
    const currentConnection=()=>{
        const value=connection();
        return {base:value.base ?? value.comfyBase ?? '',key:value.key ?? value.comfyKey ?? '',scope:value.scope??''};
    };
    const connectionKey=value=>JSON.stringify([value.scope,value.base,value.key]);
    const selectedFamily=()=>text('comfySimpleFamily')||'checkpoint';
    function options(name,rows,value,empty) {
        const select=field(name),items=empty?[new Option(empty,'')]:[];
        select.replaceChildren(...items,...rows.map(row=>new Option(row.slice(0,100),row)));
        select.value=rows.includes(value)?value:empty?'':rows[0] ?? '';
    }
    function hidePreview(){preview=undefined;field('comfySimpleGraph').hidden=true;field('comfySimpleGraph').open=false;field('comfySimpleGraphContent').textContent='';}
    function renderSimple({reset=false,restore}={}){
        const id=selectedFamily(),family=COMFY_FAMILY_TEMPLATES[id],connected=!!server&&loadedConnection===connectionKey(currentConnection());
        for(const [target,visible] of [['Encoder',family],['Encoder2',family?.clip==='DualCLIPLoader'],['Vae',family],['AssetsConfirm',family]])
            field('comfySimple'+target+'Row').hidden=!visible;
        field('comfySimpleModelLabel').textContent=family?'扩散模型（UNETLoader）':'基础模型';
        field('comfySimpleEncoderLabel').textContent=id==='flux1-dev'?'CLIP-L':'Qwen 3 0.6B 文本编码器';
        field('comfySimpleLoraLabel').textContent=family?'LoRA · 仅加载扩散模型权重（可选）':'LoRA（可选）';
        field('comfySimpleLoraInfo').hidden=!family;
        field('comfySimpleLoraInfo').textContent=id==='anima-base-v1'?'官方 Anima Turbo 参考为 8 步、CFG 1、强度 1。选择 LoRA 不会自动采用这套参数，请在预览中核对。':
            family?'Flux.1 官方参考图未加载 LoRA。额外启用本地 LoRA 前，请核对支持仅加载扩散模型权重。':'';
        field('comfySimplePreview').hidden=!family;
        if(reset||!connected||!catalog&&family&&server){
            hidePreview();
            field('comfySimpleAssetsConfirm').checked=field('comfySimpleLoraConfirm').checked=false;
            catalog=undefined;
            const statusField=field('comfySimpleStatus');
            if(!connected){
                for(const [key,suffix] of Object.entries(selectNames))options('comfySimple'+suffix,[],'',key==='lora'?'不使用 LoRA':'等待读取');
                statusField.textContent=catalogError?.key===connectionKey(currentConnection())?catalogError.text:
                    server?'接入点或聊天已变化，请明确重新读取节点及资产。':'未确认 · 请先明确读取当前接入点。';
            }else try{
                catalog=family?comfyFamilyCatalog(server.metadata,id,server.version):comfySimpleCatalog(server.metadata,server.version);
                const rows=family?catalog.options:{model:catalog.checkpoints,lora:catalog.loras,sampler:catalog.samplers,scheduler:catalog.schedulers};
                const defaults=family?catalog.defaults:{width:832,height:1216,steps:28,cfg:5,loraStrength:.8,
                    sampler:catalog.samplers.includes('euler')?'euler':catalog.samplers[0],scheduler:catalog.schedulers.includes('normal')?'normal':catalog.schedulers[0]};
                for(const [key,suffix] of Object.entries(selectNames)){
                    const values=key==='lora'&&catalog.loraIssues?.length?[]:rows[key]??[];
                    const empty=key==='lora'?'不使用 LoRA':family&&ownFamilyAsset(family,key)?'明确选择当前角色的资产':
                        family&&['sampler','scheduler'].includes(key)&&!defaults[key]?'明确选择服务端选项':undefined;
                    options('comfySimple'+suffix,values,restore?.[key]??defaults[key],empty);
                }
                for(const [key,suffix] of Object.entries(numberNames)){
                    const input=field('comfySimple'+suffix),limit=catalog.limits?.[key];
                    const fallback=key==='width'||key==='height'?{min:64,max:2048,step:64}:key==='steps'?{min:1,max:100,step:1}:
                        key==='cfg'?{min:0,max:30,step:.1}:{min:-2,max:2,step:.05};
                    for(const prop of ['min','max','step'])input[prop]=String(limit?.[prop]??fallback[prop]);
                    input.value=String(restore?.[key]??defaults[key]);
                }
                const modelNote=family?' · 上游角色参考 '+Object.entries(family.assets).map(([key,filename])=>key+' '+filename).join(' ／ '):'';
                statusField.textContent=(catalog.issues?.length?'未就绪 · '+catalog.issues.join(' '):
                    '已从当前接入点读取节点与资产。'+(family?'请选择各角色的资产并核对后再预览。':'请自行选择同一架构的 Checkpoint 和 LoRA。'))+modelNote;
            }catch(error){statusField.textContent='未就绪 · '+error.message;}
        }
        field('comfySimpleLoraConfirmRow').hidden=!family||!text('comfySimpleLora');
        field('comfySimpleCfg').readOnly=id==='flux1-dev';
        const ready=connected&&catalog&&!catalog.issues?.length;
        let missing=[];
        if(ready&&family){
            missing=Object.keys(roleLabels).filter(key=>catalog.options[key]&&!text('comfySimple'+selectNames[key])).map(key=>roleLabels[key]);
            if(!field('comfySimpleAssetsConfirm').checked)missing.push('资产角色与家族确认');
            if(text('comfySimpleLora')&&!field('comfySimpleLoraConfirm').checked)missing.push('LoRA 的扩散模型家族确认');
            const note=missing.length?'未就绪 · 请完成 '+missing.join('、')+'。':
                preview?'可编译 · 当前接入点枚举、角色和本地约束已核对。':'待预览 · 请核对实际模板节点、资产角色和参数。';
            field('comfySimpleStatus').textContent=note+' 上游角色参考 '+Object.entries(family.assets).map(([key,filename])=>key+' '+filename).join(' ／ ');
        }
        field('comfySimplePreview').disabled=!family||!ready||missing.length>0;
        field('comfySimpleCreate').disabled=!ready||!!family&&!preview;
    }
    const ownFamilyAsset=(family,key)=>Object.hasOwn(family.assets,key)&&key!=='lora';
    function refresh() {
        if (disposed) return;
        const stored=settings();
        if (migrateComfyProfiles(stored,uniqueId)) save();
        const active=stored.comfyProfiles.find(row=>row.id===stored.activeComfyProfile);
        const select=field('comfyProfileChoice');
        select.replaceChildren(new Option('请选择工作流',''),...stored.comfyProfiles.map(row=>new Option(row.name,row.id)));
        select.value=active?.id ?? '';
        const name=field('comfyProfileName'),profileId=active?.id ?? '';
        const switched=shownSettings!==stored || shownProfile!==profileId;
        if (!switched && name.value!==lastRenderedName) nameDirty=true;
        if (switched || !nameDirty) {
            name.value=active?.name ?? stored.comfyWorkflow?.name ?? '';
            nameDirty=false;
        }
        lastRenderedName=name.value;
        shownSettings=stored;shownProfile=profileId;
        field('comfyProfileDelete').disabled=!active;
        if(switched&&active?.simple){field('comfySimpleFamily').value=active.simple.family??'checkpoint';renderSimple({reset:true,restore:active.simple});}
        else renderSimple();
    }
    function applied(value) {
        save();
        onApply?.(value);
        refresh();
    }
    function captureCurrent() {
        if (disposed) return;
        const entry=captureCurrentComfyProfile(settings(),uniqueId);
        if (entry) {save();refresh();}
        return entry;
    }
    function clearCurrent() {
        if (disposed) return;
        applied(clearCurrentComfyProfile(settings()));
    }
    const local=action=>async()=>{
        if (disposed) return;
        try {return await action();} catch(error) {status(error.message,'warning');}
    };
    const draft=()=>({family:selectedFamily(),assetsConfirmed:field('comfySimpleAssetsConfirm').checked,loraConfirmed:field('comfySimpleLoraConfirm').checked,
        ...Object.fromEntries(Object.entries({...selectNames,...numberNames}).map(([key,name])=>[key,text('comfySimple'+name)]))});
    function simpleResult(){
        if (!catalog || loadedConnection!==connectionKey(currentConnection())) throw Error('请先明确读取当前服务器接入点的模型与节点。');
        const value=draft();
        const name=text('comfyProfileName');
        return value.family==='checkpoint'?buildComfySimpleWorkflow(value,catalog,name||'简易 Checkpoint 工作流'):
            buildComfyFamilyWorkflow(value,catalog,{base:currentConnection().base,name:name||catalog.family.name});
    }
    function bind() {
        field('comfyProfileName').oninput=()=>{nameDirty=true;};
        field('comfyProfileChoice').onchange=local(()=>{
            const id=text('comfyProfileChoice');
            if (!id) {refresh();return;}
            applied(applyComfyProfile(settings(),id));
            status('已切换工作流。尺寸、模型及模式随工作流使用。');
        });
        for (const [name,copy] of [['comfyProfileSave',false],['comfyProfileCopy',true]]) field(name).onclick=local(()=>{
            const stored=settings(),active=stored.comfyProfiles?.find(row=>row.id===stored.activeComfyProfile);
            saveComfyProfile(stored,{...active,id:copy?undefined:active?.id,name:text('comfyProfileName'),
                workflow:stored.comfyWorkflow,promptMode:stored.comfyPromptMode},uniqueId);
            applied({workflow:stored.comfyWorkflow,promptMode:stored.comfyPromptMode});
            status(copy?'已另存并使用新工作流。':'已保存当前工作流。');
        });
        field('comfyProfileDelete').onclick=local(async()=>{
            const stored=settings(),id=stored.activeComfyProfile,entry=stored.comfyProfiles.find(row=>row.id===id);
            if (!entry || !await confirm('删除工作流「'+entry.name+'」？历史图片和服务器文件保留。',{title:'删除工作流',accept:'删除',danger:true})) return;
            if (disposed || settings()!==stored || stored.activeComfyProfile!==id) return;
            applied(removeComfyProfile(stored,id));
            status('已删除这套工作流。');
        });
        field('comfySimpleFamily').onchange=()=>renderSimple({reset:true});
        for(const [key,suffix] of Object.entries({...selectNames,...numberNames,assetsConfirmed:'AssetsConfirm',loraConfirmed:'LoraConfirm'})){
            const control=field('comfySimple'+suffix);
            control.oninput=control.onchange=()=>{
                if(['model','encoder','encoder2','vae'].includes(key)){field('comfySimpleAssetsConfirm').checked=false;field('comfySimpleLoraConfirm').checked=false;}
                if(key==='lora')field('comfySimpleLoraConfirm').checked=false;
                hidePreview();renderSimple();
            };
        }
        field('comfySimpleLoad').onclick=()=>run(async signal=>{
            const value=currentConnection(),key=connectionKey(value);
            hidePreview();catalog=undefined;server=undefined;catalogError=undefined;loadedConnection='';renderSimple();
            field('comfySimpleStatus').textContent='正在读取服务器模型…';
            try {
                const result=await loadComfySimpleServer(value.base,value.key,signal,host.fetch?.bind(host) ?? globalThis.fetch);
                signal.throwIfAborted();
                if (disposed || key!==connectionKey(currentConnection())) return;
                server=result;loadedConnection=key;catalogCheck={key,state:'available',readAt:performance.now()};
                const active=settings().comfyProfiles.find(row=>row.id===settings().activeComfyProfile)?.simple;
                renderSimple({reset:true,restore:(active?.family??'checkpoint')===selectedFamily()?active:undefined});
            } catch(error) {
                if (!disposed && key===connectionKey(currentConnection())) {
                    catalog=undefined;loadedConnection='';
                    if(!signal.aborted)catalogCheck={key,state:'unavailable',readAt:performance.now()};
                    field('comfySimpleCreate').disabled=true;
                    catalogError={key,text:signal.aborted?'已取消读取。':'读取失败 · '+error.message};
                    field('comfySimpleStatus').textContent=catalogError.text;
                }
                throw error;
            }
        });
        field('comfySimplePreview').onclick=local(()=>{
            const result=simpleResult();
            preview={key:connectionKey(currentConnection()),draft:JSON.stringify(draft()),result};
            field('comfySimpleGraphContent').textContent=JSON.stringify({source:result.workflow.simpleFamily.source,
                bindings:Object.fromEntries(['positive','negative','seed','output'].map(key=>[key,result.workflow[key]])),graph:result.workflow.graph},null,2);
            field('comfySimpleGraph').hidden=false;field('comfySimpleGraph').open=true;renderSimple();
        });
        field('comfySimpleCreate').onclick=local(()=>{
            if(selectedFamily()!=='checkpoint'&&(!preview||preview.key!==connectionKey(currentConnection())||preview.draft!==JSON.stringify(draft())))
                throw Error('工作流或接入点已变化，请重新预览实际节点图。');
            const result=simpleResult();
            const stored=settings();
            saveComfyProfile(stored,{name:result.workflow.name,...result,kind:'simple',promptMode:stored.comfyPromptMode},uniqueId);
            applied({workflow:stored.comfyWorkflow,promptMode:stored.comfyPromptMode});
            status('简易工作流已创建并保存。尚未提交生图任务。');
        });
        refresh();
    }
    return {bind,refresh,captureCurrent,clearCurrent,catalogEvidence(){
        if(disposed||catalogCheck?.key!==connectionKey(currentConnection()))return undefined;
        const {state,readAt}=catalogCheck;
        return {state:catalog&&!catalog.issues?.length?'available':'unavailable',connectionState:state,readAt};
    },assertFamilyReady(workflow,base,key){
        if(!workflow?.simpleFamily)return;
        const current=currentConnection();
        const valid=server&&loadedConnection===connectionKey(current)&&current.base===base&&current.key===key;
        assertCheckedComfyFamily(workflow,valid?comfyFamilyCatalog(server.metadata,workflow.simpleFamily.id,server.version):undefined,
            {base,checkedBase:valid?comfyFamilyEndpoint(current.base):undefined});
    },dispose(){disposed=true;catalog=undefined;server=undefined;}};
}
