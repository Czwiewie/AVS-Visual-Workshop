import {exportWorkshopArchive,parseWorkshopArchive,importWorkshopArchive,WORKSHOP_BACKUP_LIMIT} from './workshop-transfer.js';
import {exportFullWorkshopBackup,parseFullWorkshopBackup,restoreFullWorkshopBackup,FULL_BACKUP_LIMIT} from './full-backup.js';
import {exportAvsSystemBackup,parseAvsSystemBackup,restoreAvsSystemBackup} from './system-backup.js';
import {createBackupFileAccess} from './backup-file-access.js';

export function storageMarkup(){return `
  <details class="studio-card studio-stack">
    <summary>备份与空间管理</summary>
    <p class="studio-note">完整作品备份带走插画、漫画、海报项目、参考原图和工坊配置。正式角色档案、世界书仍由档案系统备份；密钥和待执行任务不导出。</p>
    <div class="studio-row"><button type="button" data-field="storageFullExport" data-lock>导出完整作品备份</button>
      <label class="studio-file">读取完整作品备份<input type="file" accept=".json,application/json" data-field="storageFullImport" data-lock></label><button type="button" data-field="storageUndoRestore" data-lock>撤销最近一次作品恢复</button></div>
    <details class="studio-stack"><summary>整套AVS备份（含当前聊天正式档案）</summary>
      <p class="studio-note">在完整作品备份上，再带走当前聊天的正式角色档案、完整描写、物品、衣橱、候选和证据。不包含其它聊天的正式档案、世界书文件、密钥或待执行任务。</p>
      <div class="studio-row"><button type="button" data-field="storageSystemExport" data-lock>导出整套AVS备份</button><label class="studio-file">读取整套AVS备份<input type="file" accept=".json,application/json" data-field="storageSystemImport" data-lock></label></div>
    </details>
    <p class="studio-note">只迁移设置时，用下面的配置文件；它不含生成图片和创作项目。</p>
    <div class="studio-row"><button type="button" data-field="storageExport" data-lock>仅导出工坊配置</button>
      <label class="studio-file">读取备份<input type="file" accept=".json,application/json" data-field="storageImport" data-lock></label></div>
    <div data-field="storageImportPreview" hidden class="studio-stack">
      <p data-field="storageImportSummary" class="studio-note"></p>
      <label>如何导入<select data-field="storageImportMode" data-lock><option value="merge">合并：有冲突先停止，不覆盖本机</option><option value="replace">替换：用备份替换对应内容，先备份本机</option></select></label>
      <button type="button" data-field="storageApply" data-lock>确认导入</button>
    </div>
    <p data-field="storageSummary" class="studio-note" role="status"></p>
    <details class="studio-stack"><summary>备份文件放在哪里（可选）</summary>
      <label>要保存什么<select data-field="storageFileKind" data-lock><option value="workshop">完整作品备份</option><option value="system">整套AVS备份，含当前聊天正式档案</option></select></label>
      <p class="studio-note" data-field="storageFileCapability"></p>
      <div class="studio-row"><button type="button" data-field="storageChooseDirectory" data-lock>选择本机目录</button><button type="button" data-field="storageSaveDirectory" data-lock>保存到所选目录</button><button type="button" data-field="storageRefreshDirectory" data-lock>查看目录中的备份</button></div>
      <label>目录中的备份<select data-field="storageDirectoryFiles" data-lock></select></label><button type="button" data-field="storageReadDirectory" data-lock>读取所选本机文件</button>
      <details class="studio-stack"><summary>当前酒馆服务器（手动保存）</summary>
        <p class="studio-note">只有点击并确认后才上传。每次保存为新文件，不覆盖服务器旧备份；不会在后台同步或上传。单份上限64 MiB，更大的备份用本机下载。</p>
        <button type="button" data-field="storageSaveServer" data-lock>上传备份到当前酒馆服务器</button>
        <label>本机记住的服务器备份<select data-field="storageServerFiles" data-lock></select></label>
        <label>备份文件地址（可选）<input data-field="storageServerPath" placeholder="/user/files/AVS-Backup-….json" data-lock></label>
        <button type="button" data-field="storageReadServer" data-lock>读取服务器备份并预览</button>
      </details>
    </details>
    <button type="button" data-field="storageRefresh" data-lock>查看图库占用</button>
    <label>自动保留历史<select data-field="storageRetention" data-lock><option value="0">关闭自动清理</option><option value="1">保留最近 1 天</option><option value="3">保留最近 3 天</option><option value="7">保留最近 7 天</option><option value="30">保留最近 30 天</option></select></label>
    <label>清理范围<select data-field="storageCleanupKind" data-lock><option value="all">插图库和漫画库</option><option value="image">仅插图库</option><option value="comic">仅漫画库</option></select></label>
    <label>清理早于<input type="date" data-field="storageCleanupBefore" data-lock></label>
    <p class="studio-note">仅清理本版已管理的历史，保留收藏、已标记插入正文和参考原图。不会删除酒馆正文里的服务器图片；旧版本未知引用的历史保留。</p>
    <button type="button" data-field="storageCleanup" data-lock>预览并确认清理</button>
    <button type="button" data-field="storageOrphans" data-lock>回收未使用的漫画底图</button>
    <p data-field="storageStatus" class="studio-note" role="status"></p>
  </details>`;}

export function createStorageView({host,field,library,settings,save,replaceSettings,download,confirm,changed=()=>{},context=()=>({}),busy=()=>false,exportExtraResources=async()=>({}),restoreExtraResources=async()=>{},rollbackExtraResources,validateExtraResources=async()=>{},formalArchiveBackup,backupFileAccess,beforeRestore=async()=>{}}){
    let parsed,operating=false,disposed=false,version=0,timer,channel,lastSweep=0;
    const state=message=>{if(!disposed)field('storageStatus').textContent=message;};
    const format=bytes=>(bytes/1024/1024).toFixed(1)+' MiB';
    const fileAccess=backupFileAccess??createBackupFileAccess(host,{getRequestHeaders:typeof context().getRequestHeaders==='function'?()=>context().getRequestHeaders():undefined});
    async function makeBackup(kind='workshop'){
        const build=async raw=>{
            const extras=await exportExtraResources();
            if(kind==='system'){
                if(!formalArchiveBackup?.available())throw Error('请先启用配套V4.3.0角色档案Core。完整作品备份仍可使用。');
                return exportAvsSystemBackup({settings:settings(),library:raw,extraResources:extras,formalArchive:await formalArchiveBackup.exportSnapshot()});
            }
            return exportFullWorkshopBackup({settings:settings(),library:raw,extraResources:extras});
        };
        return library.withExclusive?library.withExclusive(build):build(library);
    }
    async function previewFile(file){
        parsed=undefined;field('storageImportPreview').hidden=true;
        if(file.size>FULL_BACKUP_LIMIT)throw Error('备份超过512 MiB。');
        const text=await file.text();let format;try{format=JSON.parse(text).format;}catch{throw Error('备份不是有效JSON。');}
        const value=format==='avs-system-backup'?parseAvsSystemBackup(text):format==='avs-complete-workshop'?parseFullWorkshopBackup(text):parseWorkshopArchive(text);
        if(disposed)return;parsed=value;const s=value.summary;
        field('storageImportSummary').textContent=value.format==='avs-system-backup'?'整套AVS备份：当前聊天正式档案（版本 '+s.formalRevision+'）＋'+s.images+' 张插画、'+s.comics+' 部漫画和'+s.posterProjects+' 份海报项目。将检查聊天和资料版本后再恢复。':value.format==='avs-complete-workshop'?'完整作品备份：'+s.images+' 张插画、'+s.comics+' 部漫画、'+s.comicProjects+' 份漫画项目、'+s.posterProjects+' 份海报项目、'+s.references+' 份参考原图。正式角色档案不在其中。':'工坊配置：'+s.artists+' 条画师串、'+s.styles+' 份画风、'+s.images+' 张参考原图。';
        field('storageImportPreview').hidden=false;state('备份已读取，尚未修改本机资料。');
    }
    function refreshFileAccess(){
        const capability=fileAccess.capabilities();
        if(field('storageFileCapability'))field('storageFileCapability').textContent=(capability.directory?'所选目录：'+(capability.directoryName||'还未选择')+'。':'这个浏览器不能直接选择目录，使用上方本机文件下载即可。')+(capability.server?' 当前酒馆服务器：'+capability.serverOrigin+'。':' 当前宿主未确认文件接口，服务器保存不启用。');
        for(const name of ['storageChooseDirectory','storageSaveDirectory','storageRefreshDirectory','storageReadDirectory'])if(field(name))field(name).hidden=!capability.directory;
        for(const name of ['storageSaveServer','storageReadServer'])if(field(name))field(name).disabled=!capability.server;
        if(field('storageServerFiles')?.replaceChildren&&host.Option){const select=field('storageServerFiles'),preferred=select.value,rows=fileAccess.catalog();select.replaceChildren(...rows.map(row=>new host.Option((row.state==='saved'?'':'待核对 · ')+row.name,row.path)));select.value=rows.some(row=>row.path===preferred)?preferred:rows.at(-1)?.path??'';}
    }
    async function refresh(){
        const check=++version;
        try{
            const summary=await library.storageSummary();
            if(disposed||check!==version)return;
            const retained=Number(settings().storagePreferences?.retentionDays??0);
            field('storageRetention').value=String([1,3,7,30].includes(retained)?retained:0);
            field('storageSummary').textContent=summary.images+' 张插图 · '+summary.comics+' 部漫画 · 原图约 '+format(summary.bytes)+'（含参考图 '+format(summary.referenceBytes)+(summary.restoreBytes?'、回退副本 '+format(summary.restoreBytes):'')+'）';
        }catch(error){state('无法读取图库占用：'+error.message);}
    }
    async function run(action){
        if(operating||busy()||disposed)return;
        operating=true;
        const locks=['storageFullExport','storageFullImport','storageSystemExport','storageSystemImport','storageUndoRestore','storageExport','storageImport','storageApply','storageCleanup','storageOrphans','storageRefresh','storageImportMode','storageRetention','storageCleanupKind','storageCleanupBefore','storageFileKind','storageChooseDirectory','storageSaveDirectory','storageRefreshDirectory','storageReadDirectory','storageDirectoryFiles','storageSaveServer','storageReadServer','storageServerFiles','storageServerPath'];
        for(const name of locks)if(field(name))field(name).disabled=true;
        try{await action();}catch(error){state(error.message);}finally{
            operating=false;
            if(!disposed)for(const name of locks)if(field(name))field(name).disabled=busy();
            if(!disposed)refreshFileAccess();
        }
    }
    function protectedAssets(){
        return (context().chat??[]).flatMap(message=>(message.extra?.avsInlineArt??[]).map(entry=>entry.asset)).filter(value=>typeof value==='string');
    }
    async function autoSweep(){
        const days=Number(settings().storagePreferences?.retentionDays??0);
        if(![1,3,7,30].includes(days)||Date.now()-lastSweep<3600000||operating||busy()||disposed)return;
        lastSweep=Date.now();
        await run(async()=>{
            const result=await library.cleanupHistory({before:Date.now()-days*86400000,protectedAssets:protectedAssets()});
            if(result.images||result.comics){changed({history:true});channel?.postMessage({type:'history-cleaned'});state('按保留期限清理了 '+result.images+' 张插图、'+result.comics+' 部漫画。');await refresh();}
        });
    }
    const visible=()=>{if(host.document.visibilityState!=='hidden')void autoSweep();};
    function bind(){
        refreshFileAccess();
        const retained=Number(settings().storagePreferences?.retentionDays??0);
        field('storageRetention').value=String([1,3,7,30].includes(retained)?retained:0);
        field('storageRetention').onchange=()=>run(async()=>{
            const previous=settings().storagePreferences,days=Number(field('storageRetention').value);
            if(![0,1,3,7,30].includes(days))throw Error('保留期限无效。');
            if(days&&!await confirm('启用后会立即检查，并定期清理超过 '+days+' 天的已管理历史。收藏、已标记正文配图和参考原图保留。',{title:'启用自动清理',accept:'启用',danger:true})){
                field('storageRetention').value=String(previous?.retentionDays??0);return;
            }
            settings().storagePreferences={...previous,retentionDays:days};
            try{await save();}catch(error){settings().storagePreferences=previous;field('storageRetention').value=String(previous?.retentionDays??0);throw error;}
            state(days?'已启用历史保留期限。':'自动清理已关闭。');lastSweep=0;
            // run releases its UI lock before the scheduled sweep starts.
            if(days)setTimeout(()=>void autoSweep(),0);
        });
        if(host.BroadcastChannel){channel=new host.BroadcastChannel('avs-workshop-storage');channel.onmessage=event=>{if(event.data?.type==='history-cleaned'){changed({history:true});void refresh();}};}
        timer=host.setInterval?.(()=>void autoSweep(),3600000);
        host.document.addEventListener('visibilitychange',visible);
        queueMicrotask(()=>void autoSweep());
        if(field('storageFullExport'))field('storageFullExport').onclick=()=>run(async()=>{
            state('正在整理作品、项目和原图，请保持页面打开…');
            const blob=await makeBackup('workshop');
            if(disposed)return;
            download(blob,'AVS-Complete-Workshop-'+new Date().toISOString().slice(0,10)+'.json');
            state('完整作品备份已生成。没有包含密钥、待执行任务或正式角色档案。');
        });
        if(field('storageSystemExport'))field('storageSystemExport').onclick=()=>run(async()=>{
            state('正在整理当前聊天正式档案与全部工坊作品…');const blob=await makeBackup('system');if(disposed)return;
            download(blob,'AVS-System-Current-Chat-'+new Date().toISOString().slice(0,10)+'.json');state('整套AVS备份已生成，包含当前聊天正式档案与本机工坊作品，不包含其它聊天档案。');
        });
        if(field('storageSystemImport'))field('storageSystemImport').onchange=event=>{const file=event.target.files?.[0];event.target.value='';if(file)return run(()=>previewFile(file));};
        if(field('storageChooseDirectory'))field('storageChooseDirectory').onclick=()=>run(async()=>{const chosen=await fileAccess.chooseDirectory();if(chosen)state('已选择本机目录：'+chosen.name+'。还没有写入备份。');});
        if(field('storageSaveDirectory'))field('storageSaveDirectory').onclick=()=>run(async()=>{await fileAccess.ensureDirectoryPermission();state('正在整理备份…');const result=await fileAccess.saveDirectory(await makeBackup(field('storageFileKind').value));state('备份已保存到 '+result.directoryName+'：'+result.name);});
        if(field('storageRefreshDirectory'))field('storageRefreshDirectory').onclick=()=>run(async()=>{const rows=await fileAccess.listDirectory();field('storageDirectoryFiles').replaceChildren(...rows.map(row=>new host.Option(row.name+' · '+format(row.bytes),row.name)));state('找到 '+rows.length+' 份AVS备份。');});
        if(field('storageReadDirectory'))field('storageReadDirectory').onclick=()=>run(async()=>{const name=field('storageDirectoryFiles').value;if(!name)throw Error('请先查看目录并选择一份备份。');await previewFile(await fileAccess.readDirectory(name));});
        if(field('storageSaveServer'))field('storageSaveServer').onclick=()=>run(async()=>{
            const kind=field('storageFileKind').value,origin=fileAccess.capabilities().serverOrigin;
            if(!await confirm('把'+(kind==='system'?'当前聊天正式档案和全部工坊作品':'全部工坊作品、原图和配置')+'上传到当前酒馆服务器 '+origin+'？本次将保存为新文件，不会自动同步。',{title:'上传备份文件',accept:'上传'}))return;
            if(disposed)return;state('正在整理并上传这份备份…');try{const result=await fileAccess.saveServer(await makeBackup(kind),{confirmed:true,kind,scope:kind==='system'?formalArchiveBackup?.scope?.()??'':''});state('服务器已确认保存：'+result.path);}finally{refreshFileAccess();}
        });
        if(field('storageReadServer'))field('storageReadServer').onclick=()=>run(async()=>{const path=field('storageServerPath').value.trim()||field('storageServerFiles').value;if(!path)throw Error('请选择服务器备份，或粘贴当前酒馆中的备份文件地址。');await previewFile(await fileAccess.readServer(path));});
        if(field('storageFullImport'))field('storageFullImport').onchange=event=>{
            const file=event.target.files?.[0];event.target.value='';if(!file)return;
            return run(async()=>{
                parsed=undefined;field('storageImportPreview').hidden=true;
                if(file.size>FULL_BACKUP_LIMIT)throw Error('完整备份超过512 MiB。');
                const value=parseFullWorkshopBackup(await file.text());
                if(disposed)return;parsed=value;const s=value.summary;
                field('storageImportSummary').textContent='完整作品备份：'+s.images+' 张插画、'+s.comics+' 部漫画、'+s.comicProjects+' 份漫画项目、'+s.posterProjects+' 份海报项目、'+s.references+' 份参考原图。正式角色档案不在其中。';
                field('storageImportPreview').hidden=false;state('已读取，尚未修改本机作品。');
            });
        };
        if(field('storageUndoRestore'))field('storageUndoRestore').onclick=()=>run(async()=>{
            const point=await library.lastRestorePoint();if(!point)throw Error('还没有可撤销的作品恢复记录。');
            if(!await confirm('恢复到最近一次导入作品前的图库与项目？之后新增的作品会移出当前图库。请先导出当前完整备份。配置和独立人物库不在这次撤销范围内。',{title:'撤销作品恢复',accept:'撤销恢复',danger:true}))return;
            if(disposed)return;await beforeRestore({mode:'replace',system:false,undo:true});if(disposed)return;
            await library.undoLastRestore();changed({history:true});channel?.postMessage({type:'history-cleaned'});
            state('图库与项目已恢复到导入前。配置和独立人物库保持当前内容。');await refresh();
        });
        field('storageExport').onclick=()=>run(async()=>{
            state('正在整理工坊配置与参考原图…');
            const blob=await exportWorkshopArchive(settings(),library);
            if(disposed)return;
            download(blob,'AVS-Visual-Workshop-Backup-'+new Date().toISOString().slice(0,10)+'.json');
            state('已生成工坊备份。密钥与生成历史不在其中。');
        });
        field('storageImport').onchange=event=>{
            const file=event.target.files?.[0];event.target.value='';
            if(!file)return;
            return run(async()=>{
                parsed=undefined;field('storageImportPreview').hidden=true;
                if(file.size>WORKSHOP_BACKUP_LIMIT)throw Error('备份超过 128 MiB。');
                const value=parseWorkshopArchive(await file.text());
                if(disposed)return;parsed=value;
                const s=value.summary;
                field('storageImportSummary').textContent='画师串 '+s.artists+' 条 · 参考画风 '+s.styles+' 份 · 配方 '+s.recipes+' 套 · 工作流 '+s.workflows+' 套 · 参考原图 '+s.images+' 张。'+value.warnings.join(' ');
                field('storageImportPreview').hidden=false;state('备份已读取，尚未修改本机配置。');
            });
        };
        field('storageApply').onclick=()=>run(async()=>{
            if(!parsed)throw Error('请先读取备份。');
            const archive=parsed,mode=field('storageImportMode').value;
            if(archive.format==='avs-system-backup'){
                if(!formalArchiveBackup?.available())throw Error('请先启用配套V4.3.0角色档案Core，再恢复整套AVS备份。');
                if(!await confirm(mode==='replace'?'用备份替换当前聊天正式档案，以及本机工坊作品和配置？请先保留当前备份。其它聊天的正式档案不变。':'合并当前聊天正式档案和工坊作品？同编号内容冲突会先停止，现有资料保留。',{title:'恢复整套AVS',accept:'恢复',danger:mode==='replace'}))return;
                if(mode==='replace')await beforeRestore({mode,system:true});
                if(disposed||parsed!==archive)return;const previous=settings();
                const result=await restoreAvsSystemBackup({archive,library,current:previous,readCurrentSettings:settings,formal:formalArchiveBackup,mode,exportExtras:exportExtraResources,validateExtras:validateExtraResources,restoreExtras:restoreExtraResources,rollbackExtras:rollbackExtraResources,
                    valid:()=>!disposed&&(!formalArchiveBackup.scope||formalArchiveBackup.scope()===archive.formalArchive.scope),onPhase:state,
                    uniqueId:()=>host.crypto?.randomUUID?.()??String(Date.now())+'-'+Math.random().toString(36).slice(2),commit:async next=>{replaceSettings(next);await save();}});
                parsed=undefined;field('storageImportPreview').hidden=true;changed({history:true,settings:true,formalArchive:true});channel?.postMessage({type:'history-cleaned'});
                state('当前聊天正式档案与工坊作品已恢复。档案版本 '+result.formalRevision+'。自动出图保持关闭。');await refresh();return;
            }
            if(archive.format==='avs-complete-workshop'){
                if(!await confirm(mode==='replace'?'将用备份替换工坊的图片、漫画、海报项目和配置。请先导出当前完整备份。正式角色档案不变。':'合并这份完整作品备份？同编号内容冲突时会停止，并保留本机内容。',{title:'恢复完整作品',accept:'恢复',danger:mode==='replace'}))return;
                if(mode==='replace')await beforeRestore({mode,system:false});
                if(disposed||parsed!==archive)return;
                const previous=settings();
                const result=await restoreFullWorkshopBackup({archive,current:previous,library,mode,restoreExtras:restoreExtraResources,validateExtras:validateExtraResources,
                    uniqueId:()=>host.crypto?.randomUUID?.()??String(Date.now())+'-'+Math.random().toString(36).slice(2),
                    commit:async next=>{try{replaceSettings(next);await save();}catch(error){replaceSettings(previous);throw error;}}});
                parsed=undefined;field('storageImportPreview').hidden=true;changed({history:true,settings:true});
                channel?.postMessage({type:'history-cleaned'});state('作品已恢复，写入 '+result.written+' 条资料。自动出图保持关闭，请重新填写本机密钥。');await refresh();return;
            }
            if(!await confirm(mode==='replace'?'使用这份备份替换工坊设置？现有生成图片和正式角色档案不变。':'合并这份工坊备份？同编号条目保留本机内容。',{title:'确认导入',accept:'导入',danger:mode==='replace'}))return;
            if(mode==='replace')await beforeRestore({mode,system:false});
            if(disposed||parsed!==archive)return;
            const previous=settings();
            await importWorkshopArchive({archive,current:previous,library,mode,
                uniqueId:()=>host.crypto?.randomUUID?.()??String(Date.now())+'-'+Math.random().toString(36).slice(2),
                commit:async next=>{try{replaceSettings(next);await save();}catch(error){replaceSettings(previous);throw error;}}});
            parsed=undefined;field('storageImportPreview').hidden=true;changed({settings:true});state('工坊配置已导入，自动出图保持关闭。请核对连接并填写本机密钥。');await refresh();
        });
        field('storageRefresh').onclick=()=>run(refresh);
        if(field('storageOrphans'))field('storageOrphans').onclick=()=>run(async()=>{
            const result=await library.cleanupOrphanComicArt({dryRun:true});
            if(!result.images){state('没有未使用的漫画底图。现有项目和历史版本使用的底图会保留。');return;}
            if(!await confirm('可回收 '+result.images+' 张没有任何漫画项目或历史版本引用的底图，约 '+format(result.bytes)+'。现有画格底图保留。',{title:'回收漫画底图',accept:'回收',danger:true}))return;
            const removed=await library.cleanupOrphanComicArt({dryRun:false});state('已回收 '+removed.images+' 张未使用的漫画底图。');await refresh();
        });
        field('storageCleanup').onclick=()=>run(async()=>{
            const value=field('storageCleanupBefore').value,before=new Date(value+'T00:00:00').getTime(),kind=field('storageCleanupKind').value;
            if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(before))throw Error('请先选择清理日期。');
            const assets=protectedAssets(),types=kind==='all'?['image','comic']:[kind];
            const rows=(await Promise.all(types.map(type=>library.listMetadata(type)))).flat();
            const selected=rows.filter(row=>row.managed&&row.date>0&&row.date<before&&!row.favorite&&!row.inserted&&
                !assets.some(asset=>asset===row.kind+':'+row.id||asset.startsWith(row.kind+':'+row.id+':')));
            if(!selected.length){state('这个范围没有可清理的历史；收藏、正文配图和旧版未知引用的历史会保留。');return;}
            if(!await confirm('最多清理 '+selected.length+' 条早于 '+value+' 的历史。收藏、正文配图，以及人物、候选和项目仍在使用的原图会保留。',{title:'清理本机历史',accept:'清理',danger:true}))return;
            if(disposed)return;
            const result=await library.cleanupHistory({before,kind,protectedAssets:assets});
            changed({history:true});channel?.postMessage({type:'history-cleaned'});state('已清理 '+result.images+' 张插图、'+result.comics+' 部漫画，释放约 '+format(result.bytes)+'。');await refresh();
        });
    }
    return {bind,refresh,get busy(){return operating;},dispose(){disposed=true;++version;parsed=undefined;if(timer!=null)host.clearInterval?.(timer);host.document.removeEventListener('visibilitychange',visible);channel?.close();fileAccess.dispose();}};
}
