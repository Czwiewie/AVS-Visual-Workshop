import {inspectBai,baiBanks,baiDescription,mergeBai,useBaiPlan,useBaiTask,useBaiChannel,baiRoutes,useBaiRoute} from './bai-pack.js';
import {baiFiles,stageBaiAssets} from './bai-assets.js';
import {arr,baseUrl} from './bai-source.js';

export function baiMarkup(){return `
  <section class="studio-bai studio-stack" aria-label="柏宝绘迁移">
    <strong>从柏宝绘迁移</strong>
    <div class="studio-bai-pair">
      <button type="button" data-field="baiLive" data-lock>读取本酒馆</button>
      <label class="studio-file">导入柏宝绘 JSON<input data-field="baiFile" aria-label="导入柏宝绘 JSON" multiple type="file" accept=".json,.png,.jpg,.jpeg,.webp" data-lock></label>
    </div>
    <p class="studio-note">支持酒馆 settings.json、柏宝绘设置或画师列表。有 bbi 附件时可一起选中。文件在本机读取。</p>
    <div data-field="baiPreview" class="studio-stack" hidden>
      <strong data-field="baiCounts"></strong>
      <label>导入后使用<select data-field="baiSelect" data-lock></select></label>
      <p class="studio-note" data-field="baiPlanNote"></p>
      <label>提示词连接<select data-field="baiChannel" data-lock></select></label>
      <label class="studio-check"><input type="checkbox" data-field="baiTasks" data-lock>随方案应用任务预设</label>
      <label class="studio-check"><input type="checkbox" data-field="baiPrefs" data-lock>沿用前文范围、正文清洗标签与自动配图排除名单</label>
      <label class="studio-check" data-field="baiJpegLabel"><input type="checkbox" data-field="baiJpeg" data-lock>新插画与海报按原设置转为 JPG，原图内嵌信息会丢失</label>
      <label class="studio-check" data-field="baiKeysLabel"><input type="checkbox" data-field="baiKeys" data-lock>同址复用本酒馆密钥，仅限本次会话</label>
      <label class="studio-check" data-field="baiRefsLabel"><input type="checkbox" data-field="baiRefs" data-lock>出图时将绑定的参考图发给选定接入点</label>
      <details><summary>查看将导入的内容</summary><pre data-field="baiDetails"></pre></details>
      <p data-field="baiWarnings" class="studio-note"></p>
      <div class="studio-bai-pair"><button type="button" data-field="baiCancel" data-lock>取消</button>
      <button type="button" class="studio-primary" data-field="baiApply" data-lock>确认导入</button></div>
    </div>
    <div class="studio-stack" data-field="baiSaved" hidden>
      <p class="studio-note">换机时，导出工坊备份可同时带走已导入的方案和附件。</p>\n      <label>已导入的柏宝绘设置<select data-field="baiSource" data-lock></select></label>
      <div class="studio-bai-pair"><button type="button" data-field="baiToPlan" data-lock>打开出图方案</button><button type="button" data-field="baiToTask" data-lock>打开任务预设</button></div>
      <details data-field="baiRoutes"><summary>切换生图接入点</summary>
      <label>选择连接<select data-field="baiRoute" data-lock></select></label>
      <p class="studio-note">使用该类当前或首套方案的参数。切换地址后参考图发送关闭，再次应用方案会恢复原地址。</p>
      <button type="button" data-field="baiUseRoute" data-lock>应用生图连接</button></details>
      <label>切换提示词渠道<select data-field="baiSavedChannel" data-lock></select></label>
      <div class="studio-bai-pair"><button type="button" data-field="baiUseChannel" data-lock>应用渠道</button>
      <button type="button" data-field="baiExport" data-lock>导出来源设置</button></div>
      <details><summary>查看全部来源设置</summary><p class="studio-note">仅归档的选项保留在这里。导出不含密钥和附件，换机请使用上方完整工坊备份。</p><pre data-field="baiRaw"></pre></details>
    </div>
    <p class="studio-note" role="status" data-field="baiStatus"></p>
  </section>`;}
export function baiPlanMarkup(){return `<section data-field="baiPlanGroup" class="studio-bai studio-stack" hidden>
    <label>柏宝绘出图方案<select data-field="baiPlan" data-lock></select></label>
    <p class="studio-note" data-field="baiNote"></p>
    <details data-field="baiArtBox" hidden><summary>画师示例图</summary><img alt="柏宝绘画师预览" data-field="baiArt" style="display:block;object-fit:contain;max-height:42dvh;width:100%;border-radius:10px"></details>
    <label class="studio-check"><input type="checkbox" data-field="baiFollow" data-lock>同步切换任务预设</label>
    <label class="studio-check" data-field="baiSendLabel"><input type="checkbox" data-field="baiSend" data-lock>使用方案参考图并发送到上方接入点</label>
    <div class="studio-bai-pair"><select aria-label="出图方向" data-field="baiDirection" data-lock><option value="">默认画幅</option><option value="wide">横向画幅</option></select>
    <button type="button" data-field="baiUse" data-lock>使用这套方案</button></div>
    <p class="studio-note" data-field="baiPlanStatus" role="status"></p>
  </section>`;}
export function baiTaskMarkup(){return `<section data-field="baiTaskGroup" class="studio-bai studio-stack" hidden>
    <label>柏宝绘任务预设<select data-field="baiTask" data-lock></select></label>
    <button type="button" data-field="baiUseTask" data-lock>应用到当前任务</button><p class="studio-note" role="status" data-field="baiTaskStatus"></p>
  </section>`;}

export function createBaiView({host,field,settings,context,library,run,save,replaceSettings,changed,download,resetNative,disposed,sessionKey,openStyles}){
    const f=field,opt=(name,id)=>new host.Option(name,id);
    let preview,sourceLive=false,attachments=new Map(),rev=0;
    const status=(msg,where='baiStatus')=>{if(!disposed())f(where).textContent=msg;};
    const close=()=>{if(!f('baiPreview'))return;preview=null;rev++;attachments.clear();f('baiPreview').hidden=true;f('baiKeys').checked=false;};
    const live=()=>{const ext=context().extensionSettings;if(!ext?.baibai_image)throw Error('本酒馆没有柏宝绘设置，请导入原酒馆的 settings.json。');return ext;};
    function options(field,items,picked=''){
        field.replaceChildren(...items.map(([id,label])=>opt(label,id)));
        if(items.some(row=>row[0]===picked))field.value=picked;
    }
    const channelRows=bank=>bank.channels.map(c=>[c.id,(c.name||c.model||c.id)+(c.url?' · '+c.url:'')]);
    const plans=bank=>[...bank.plans,...bank.workflows];
    const label=(b,p)=>(p.draw?(b.artists.find(a=>a.id===p.artistId)?.name||'画师'):'ComfyUI')+' · '+p.name;
    function previewNote(){
        const p=plans(preview).find(p=>p.id===f('baiSelect').value);
        status(p?baiDescription(p):'只加入库中，保留当前生图方案。','baiPlanNote');
        f('baiTasks').disabled=!p;f('baiRefs').checked=false;
        f('baiRefsLabel').hidden=!(p?.draw&&baiFiles(preview.pack.source).some(([type])=>type!=='preview'));
    }
    function inspect(raw,isLive=false,files=[]){
        close();resetNative();
        const bank=inspectBai(raw),s=bank.pack.source,old=settings();
        sourceLive=isLive;preview=bank;attachments=new Map(files.map(file=>[file.name,file]));
        const count=(list,existing)=>list.filter(e=>!arr(existing).some(v=>v.id===e.id)).length;
        status('画师串 '+bank.entries.length+' 条（新增 '+count(bank.entries,old.artistStrings)+'） · 配方 '+bank.recipes.length+' 套（新增 '+count(bank.recipes,old.expertRecipes)+'） · 任务预设 '+bank.tasks.length+' 套 · 工作流 '+bank.workflows.length+' 套','baiCounts');
        options(f('baiSelect'),[['','仅导入，保留当前方案'],...plans(bank).map(p=>[p.id,label(bank,p)])],bank.defaultId);
        options(f('baiChannel'),[['','保留本机提示词连接'],...channelRows(bank)],s.assignments?.tagGen|| (s.assignments?.tagGen===''?'main':''));
        f('baiPrefs').checked=!!(s.autoTag||s.excludes);
        f('baiJpegLabel').hidden=s.storage?.saveAsJpeg!==true;f('baiJpeg').checked=false;
        f('baiKeysLabel').hidden=!isLive;f('baiTasks').checked=bank.tasks.length>0;
        status([...bank.entries.map(e=>'画师　'+e.name),...bank.plans.map(p=>baiDescription(p)),...bank.workflows.map(w=>baiDescription(w)),
            ...bank.tasks.map(t=>'任务　'+t.name+' · '+t.text.length+' 字'),...channelRows(bank).map(([,v])=>'渠道　'+v)].join('\n'),'baiDetails');
        const countFiles=baiFiles(s).length;
        status([...bank.warnings,...(countFiles?['关联附件 '+countFiles+' 项，确认时读取。仅有设置文件无法恢复另存的原图。']:[]),
            '保留现有条目。同编号同内容不重复添加。专属界面、世界书过滤和并发重试等设置仅归档，自动出图关闭。'].join('\n'),'baiWarnings');
        previewNote();f('baiPreview').hidden=false;status('尚未写入。请核对接入点后确认导入。');
    }
    const savedBank=()=>baiBanks(settings()).find(b=>b.id===f('baiSource').value);
    const resolve=name=>{
        const [id,key]=f(name).value.split('/');
        const b=baiBanks(settings()).find(b=>b.id===id);
        return [b,key];
    };
    function savedInfo(){
        const bank=savedBank();if(!bank)return;
        const endpoints=baiRoutes(bank);
        f('baiRoutes').hidden=!endpoints.length;
        f('baiToPlan').disabled=!plans(bank).length;f('baiToTask').disabled=!bank.tasks.length;
        options(f('baiRoute'),endpoints.map(p=>[p.id,p.name+' · '+p.url]),settings().baiActive?.route);
        options(f('baiSavedChannel'),[['','解除渠道关联，保留当前地址'],...channelRows(bank)],settings().baiChannel?.bank===bank.id?settings().baiChannel.id:'');
        status(f('baiRaw').parentElement.open?JSON.stringify(bank.pack.source,null,2):'','baiRaw');
    }
    let artUrl,artToken=0;
    function releaseArt(){
        artToken++;
        if(artUrl){host.URL.revokeObjectURL(artUrl);artUrl=undefined;}
    }
    async function previewArt(bank,plan){
        releaseArt();const token=artToken;
        const source=bank.artists.find(a=>a.id===plan?.artistId);
        const asset=bank.pack.assets.find(a=>a.type==='preview'&&a.id===source?.sourceId);
        f('baiArtBox').hidden=!asset;f('baiArt').removeAttribute('src');
        if(!asset)return;
        const image=await library.getStyleImage(asset.imageId);
        if(token!==artToken||disposed())return;
        if(!image||!['image/png','image/jpeg','image/webp'].includes(image.type)){f('baiArtBox').hidden=true;return;}
        artUrl=host.URL.createObjectURL(image);f('baiArt').src=artUrl;
    }
    function note(){
        const [b,key]=resolve('baiPlan');if(!b)return;
        const p=plans(b).find(p=>p.id===key);
        const live=settings().baiActive;
        const route=live?.bank===b.id&&live.id===key&&live.route?baiRoutes(b).find(r=>r.id===live.route):null;
        status(baiDescription(p)+(route?'\n当前改用 '+route.url+'。应用方案可恢复原地址。':''),'baiNote');void previewArt(b,p).catch(()=>{f('baiArtBox').hidden=true;});
        const active=settings().baiActive;
        const use=active?.id===key&&active?.bank===b.id;
        f('baiDirection').options[0].textContent=p?.sizes?.orientationLock==='portrait'?'竖向锁定':'默认画幅';
        f('baiDirection').value=use&&active.wide?'wide':'';
        f('baiDirection').disabled=['portrait','landscape'].includes(p?.sizes?.orientationLock);
        if(f('baiDirection').disabled)f('baiDirection').value=p.sizes.orientationLock==='landscape'?'wide':'';
        f('baiFollow').checked=!!active?.tasks;
        f('baiSend').checked=use&&active.refs===true;
        f('baiSendLabel').hidden=!(p?.draw&&baiFiles(b.pack.source).some(([type])=>type!=='preview'));
    }
    function sync(){
        if(!f('baiSaved'))return;
        const current=settings(),banks=baiBanks(current),act=current.baiActive;
        f('baiSaved').hidden=!banks.length;
        const rows=banks.flatMap((b,index)=>plans(b).map(p=>[b.id+'/'+p.id,(banks.length>1?(index+1)+' · ':'')+label(b,p)]));
        const tasks=banks.flatMap((b,index)=>b.tasks.map(t=>[b.id+'/'+t.id,(banks.length>1?(index+1)+' · ':'')+t.name]));
        f('baiPlanGroup').hidden=!rows.length;f('baiTaskGroup').hidden=!tasks.length;
        if(!banks.length)return;
        options(f('baiSource'),banks.map((b,i)=>[b.id,'第 '+(i+1)+' 份 · '+b.entries.length+' 画师 · '+b.recipes.length+' 配方']),act?.bank||banks.at(-1).id);savedInfo();
        options(f('baiPlan'),rows,act?.bank+'/'+act?.id);note();
        options(f('baiTask'),tasks,f('baiTask').value);
    }
    function reuse(bank,ext){
        const s=ext.baibai_image;
        for(const ep of arr(s.nai?.endpoints).concat(s.nai?.key?[s.nai]:[])){
            const url=baseUrl(ep.url).replace(/\/(?:ai\/)?generate-image$/,'');
            if(!ep.key||!url||!bank.plans.some(p=>p.base===url&&(!ep.id||p.epId===ep.id))&&!baiRoutes(bank).some(r=>r.kind==='nai'&&r.url===url&&r.sourceId===ep.id))continue;
            sessionKey?.(url==='https://image.novelai.net'?'nai':'other',url,ep.key);
        }
        for(const c of arr(ext.baibai_api_channels?.channels??s.channels)){
            const url=baseUrl(c.url).replace(/\/chat\/completions$/i,'');
            if(url&&c.key&&bank.channels.some(t=>t.id===c.id&&t.url===url))sessionKey?.('vision',url,c.key);
        }
    }
    function safe(fn,where){return run(async()=>{try{await fn();}catch(e){status(e.message,where);}});}
    async function apply(){
        const bank=preview,token=rev;
        if(!bank)throw Error('请重新读取。');
        const value=name=>f(name).value,flag=name=>f(name).checked;
        const id=value('baiSelect'),channel=value('baiChannel'),tasks=flag('baiTasks'),refs=flag('baiRefs');
        const credentials=sourceLive&&flag('baiKeys'),prefs=flag('baiPrefs'),jpeg=flag('baiJpeg');
        if(sourceLive&&inspectBai(live()).id!==bank.id)throw Error('柏宝绘设置刚刚发生变化，请重新读取。');
        const old=arr(settings().baiPacks).find(p=>p.id===bank.id);
        status('正在核对方案和附件…');
        const staged=await stageBaiAssets({host,bank,live:sourceLive,files:attachments,old,uniqueId:()=>host.crypto.randomUUID?.()??Date.now()+'-'+Math.random()});
        if(disposed()||rev!==token)return;
        const current=settings();
        let next=mergeBai(current,bank);
        next.baiPacks=next.baiPacks.map(p=>p.id===bank.id?staged.pack:p);
        if(id)next=useBaiPlan(next,bank,id,{tasks,refs});
        if(prefs||jpeg){
            next.baiPreferences={bank:bank.id,jpeg,prefs};
            const count=bank.pack.source.autoTag?.contextMessages;
            if(prefs&&Number.isInteger(count)&&count>=0&&count<=1000)next.preferences={...next.preferences,contextCount:count};
        }else if(next.baiPreferences?.bank===bank.id)delete next.baiPreferences;
        if(channel)next=useBaiChannel(next,bank,channel);
        await library.putStyleImages(staged.writes);
        try{
            if(disposed()||rev!==token||settings()!==current)throw Error('当前工坊已变化，请重新读取。');
            replaceSettings(next);await save();
        }catch(e){
            if(settings()===next)replaceSettings(current);
            await Promise.allSettled(staged.writes.map(([id])=>library.removeStyleImage(id)));throw e;
        }
        close();
        if(credentials)try{reuse(bank,live());}catch(e){staged.missing.push('会话密钥未写入，请在设置中填写。');}
        changed({settings:true});sync();
        status('导入完成。'+(id?'已启用「'+plans(bank).find(p=>p.id===id).name+'」。':'已保留当前方案。')+'可从上方直达出图方案和任务预设。已写入 '+staged.writes.length+' 个附件。'+(staged.missing.length?'\n未补齐 '+staged.missing.length+' 项\n'+staged.missing.join('\n'):''));
    }
    function bind(){
        if(!f('baiLive')||!f('baiRaw')?.parentElement)return;
        f('baiLive').onclick=()=>safe(()=>{close();inspect(live(),true);});
        f('baiFile').onchange=e=>{
            const files=Array.from(e.target.files);e.target.value='';
            if(!files.length)return;
            return safe(async()=>{
                close();
                const file=files.find(v=>/\.json$/i.test(v.name)&&!/^bbi-(?:pref|vibe)-/.test(v.name));
                if(!file||files.reduce((sum,f)=>sum+f.size,0)>134217728)throw Error('请选择一份设置 JSON 和可选附件，总计不超过 128 MiB。');
                inspect(await file.text(),false,files);
            });
        };
        f('baiRaw').parentElement.ontoggle=()=>{const b=savedBank();if(b)status(f('baiRaw').parentElement.open?JSON.stringify(b.pack.source,null,2):'','baiRaw');};
        f('baiSelect').onchange=previewNote;f('baiSource').onchange=savedInfo;
        f('baiApply').onclick=()=>safe(apply);
        f('baiCancel').onclick=()=>{close();status('已取消，本机设置未修改。');};
        f('baiPlan').onchange=note;
        f('baiUse').onclick=()=>safe(async()=>{
            const [bank,id]=resolve('baiPlan');
            const next=useBaiPlan(settings(),bank,id,{wide:f('baiDirection').value==='wide',tasks:f('baiFollow').checked,refs:f('baiSend').checked});
            replaceSettings(next);await save();changed({settings:true});sync();status('已应用到本次创作。','baiPlanStatus');
        },'baiPlanStatus');
        f('baiUseTask').onclick=()=>safe(async()=>{
            const [bank,id]=resolve('baiTask'),target=f('taskPreset').value;
            const next=useBaiTask(settings(),bank,id,target);replaceSettings(next);await save();f('taskPresetText').value=next.taskPresets[target];status('已保存到当前任务。','baiTaskStatus');
        },'baiTaskStatus');
        function jump(name){
            const node=f(name);
            for(let e=node.parentElement;e;e=e.parentElement)if(e.tagName==='DETAILS')e.open=true;
            host.requestAnimationFrame(()=>{node.focus({preventScroll:true});node.scrollIntoView({block:'center',behavior:'instant'});});
        }
        f('baiToTask').onclick=()=>{
            const b=savedBank();if(!b?.tasks.length){status('此文件没有保存自定义任务预设。');return;}
            const selected=b.tasks.find(t=>t.id===settings().baiTaskMap?.[f('taskPreset').value])??b.tasks[0];
            f('baiTask').value=b.id+'/'+selected.id;jump('baiTask');
        };
        f('baiToPlan').onclick=()=>{
            const b=savedBank();if(!b||!plans(b).length){status('此文件没有可用的出图方案。');return;}
            const active=settings().baiActive;
            openStyles?.();f('baiPlan').value=b.id+'/'+(active?.bank===b.id?active.id:b.defaultId||plans(b)[0].id);
            note();jump('baiPlan');
        };
        f('baiUseRoute').onclick=()=>safe(async()=>{
            const next=useBaiRoute(settings(),savedBank(),f('baiRoute').value);
            replaceSettings(next);await save();changed({settings:true});sync();status('已切换生图接入点，参考图发送关闭。');
        });
        f('baiUseChannel').onclick=()=>safe(async()=>{
            const cid=f('baiSavedChannel').value;
            replaceSettings(cid?useBaiChannel(settings(),savedBank(),cid):{...settings(),baiChannel:null});
            await save();changed({settings:true});sync();status('已更新提示词渠道。');
        });
        f('baiExport').onclick=()=>safe(()=>download(new Blob([JSON.stringify({baibai_image:savedBank().pack.source},null,2)],{type:'application/json'}),'BaiBai-settings.json'));
        sync();
    }
    return {bind,sync,inspect,close,releaseArt};
}
