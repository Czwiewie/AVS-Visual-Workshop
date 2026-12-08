import {exportFullWorkshopBackup,parseFullWorkshopBackup,restoreFullWorkshopBackup,completeBackupConflicts,FULL_BACKUP_LIMIT} from './full-backup.js';
import {validateFormalArchiveSnapshot} from './formal-archive-backup.js';

export async function exportAvsSystemBackup({settings,library,extraResources={},formalArchive}){
    const formal=validateFormalArchiveSnapshot(formalArchive),workshop=JSON.parse(await (await exportFullWorkshopBackup({settings,library,extraResources})).text());
    const raw={format:'avs-system-backup',version:1,createdAt:new Date().toISOString(),formalArchive:formal,workshop,
        scopeNotice:'当前聊天的完整正式角色档案与证据，加上本机全部工坊作品、项目、原图、素材和配置。不是其它聊天的档案合集；不含密钥或待执行任务。'};
    const blob=new Blob([JSON.stringify(raw)],{type:'application/json'});
    if(blob.size>FULL_BACKUP_LIMIT)throw Error('整套AVS备份超过512 MiB，请先分开导出作品。');
    return blob;
}

export function parseAvsSystemBackup(text){
    if(typeof text!=='string'||new Blob([text]).size>FULL_BACKUP_LIMIT)throw Error('整套AVS备份超过512 MiB。');
    let raw;try{raw=JSON.parse(text,(key,value)=>{if(['__proto__','prototype','constructor'].includes(key))throw Error();return value;});}catch{throw Error('整套AVS备份不是有效JSON。');}
    if(raw?.format!=='avs-system-backup'||raw.version!==1)throw Error('不是支持的整套AVS备份。');
    const formalArchive=validateFormalArchiveSnapshot(raw.formalArchive),workshop=parseFullWorkshopBackup(JSON.stringify(raw.workshop));
    return {format:raw.format,version:1,formalArchive,workshop,summary:{...workshop.summary,formalScope:formalArchive.scope,formalRevision:formalArchive.revision}};
}

/** A restore is explicit, holds the image library lock, and never calls a model. */
export async function restoreAvsSystemBackup({archive,library,current,commit,readCurrentSettings,formal,mode='merge',uniqueId,exportExtras=async()=>({}),validateExtras=async()=>{},restoreExtras=async()=>{},rollbackExtras,valid=()=>true,onPhase=()=>{}}){
    if(archive?.format!=='avs-system-backup'||!formal)throw Error('请先读取整套AVS备份，并启用配套正式档案。');
    const perform=async raw=>{
        const assertCurrent=()=>{if(!valid())throw Error('当前聊天或创作状态已改变，恢复已停止。');};assertCurrent();
        onPhase('正在检查正式档案、原图和人物素材…');
        await validateExtras(archive.workshop.extraResources,{mode});assertCurrent();
        const beforeFormal=await formal.exportSnapshot(),beforeRecords=await raw.exportRecords(),beforeRevision=await raw.revision?.();
        const settingsGuard=typeof readCurrentSettings==='function',readSettings=readCurrentSettings??(()=>current),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
        const beforeSettings=structuredClone(readSettings()),beforeExtras=await exportExtras();assertCurrent();
        const plan=await formal.prepare(archive.formalArchive,{mode,expectedRevision:beforeFormal.revision});
        if(mode==='merge'){
            const conflicts=await completeBackupConflicts(raw,archive.workshop.records);
            if(conflicts.length)throw Object.assign(Error('作品中有 '+conflicts.length+' 条同编号不同内容，整套合并已停止。现有资料没有改动。'),{backupConflict:true,conflicts});
        }
        assertCurrent();let applied,workspaceStarted=false,extrasCommitted=false,extraReceipt,settingsAttempted=false,expectedSettings;
        const guardedCommit=async next=>{
            assertCurrent();if(settingsGuard&&!same(readSettings(),beforeSettings))throw Object.assign(Error('工坊设置在恢复期间又有新修改，已停止覆盖。'),{settingsRestoreConflict:true});
            settingsAttempted=true;expectedSettings=structuredClone(next);const pending=commit(next);
            if(settingsGuard){const afterSync=structuredClone(readSettings());if(!same(afterSync,beforeSettings))expectedSettings=afterSync;}
            await pending;
            if(settingsGuard&&!same(readSettings(),expectedSettings))throw Object.assign(Error('保存期间工坊设置又有新修改，已保留新内容。'),{settingsRestoreConflict:true});
        };
        try{
            onPhase('正在恢复当前聊天正式档案…');applied=await formal.apply(plan);assertCurrent();
            onPhase('正在恢复作品、人物素材与配置…');
            const report=await restoreFullWorkshopBackup({archive:archive.workshop,library:raw,current:beforeSettings,commit:guardedCommit,mode,uniqueId,expectedRevision:beforeRevision,validateExtras,restoreExtras,onRecordsCommitted:()=>{workspaceStarted=true;},onExtrasCommitted:receipt=>{extrasCommitted=true;extraReceipt=receipt;}});
            assertCurrent();return {...report,formalRevision:applied.revision,formalScope:archive.formalArchive.scope,complete:true};
        }catch(error){
            if(!applied)throw error;
            onPhase('恢复没有完成，正在保留原来的资料…');
            // A newer Core write must win. Never force an old root over another tab's work.
            try{await formal.rollback(beforeFormal,applied.revision);}catch(rollbackError){throw Object.assign(Error('恢复未完成，正式档案又有新变化，已停止覆盖。请保留备份文件，重新打开档案核对。'+rollbackError.message),{systemRestorePartial:true,cause:error,rollbackError});}
            const failures=[];
            if(workspaceStarted){
                const liveSettings=readSettings(),settingsConflict=settingsGuard&&!same(liveSettings,beforeSettings)&&(!settingsAttempted||!same(liveSettings,expectedSettings));
                let extrasSafe=!error.extraResourcesPartial&&!settingsConflict;
                if(settingsConflict)failures.push(Object.assign(Error('工坊设置已有新修改，已保留当前设置、附加资料和原图，不覆盖回退。'),{settingsRestoreConflict:true}));
                if(!extrasSafe)failures.push(error);
                if(extrasSafe&&extrasCommitted){
                    const populated=Object.keys(archive.workshop.extraResources??{}).some(key=>key!=='version')||Object.keys(beforeExtras??{}).some(key=>key!=='version');
                    if(typeof rollbackExtras==='function'&&extraReceipt){try{await rollbackExtras(extraReceipt);}catch(e){extrasSafe=false;failures.push(e);}}
                    else if(populated){extrasSafe=false;failures.push(Error('附加资料没有提供本次写入的回退凭据，当前内容与原图已保留。'));}
                }
                // A newer candidate may now use the imported original. If its CAS
                // rollback fails, keep its pixels rather than making a dangling ref.
                if(extrasSafe){
                    try{await raw.importRecords(beforeRecords,{mode:'replace',preserveRestorePoint:true});}catch(e){failures.push(e);}
                    try{await commit(beforeSettings);}catch(e){failures.push(e);}
                }
            }
            if(failures.length)throw Object.assign(Error('恢复未完成；正式档案已回退，部分作品或配置还没能回退。请保留原备份并检查存储空间。'),{systemRestorePartial:true,cause:error,rollbackErrors:failures});
            throw Object.assign(Error('整套恢复已停止，并已保留原来的档案、作品和配置。'+error.message),{systemRestoreRolledBack:true,cause:error});
        }
    };
    return library.withExclusive?library.withExclusive(perform):perform(library);
}
