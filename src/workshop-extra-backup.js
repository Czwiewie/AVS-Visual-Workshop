import {normalizePromptProfile,normalizePromptSources} from './prompt-context.js';

export function createExtraResourceBackup({identities,wardrobe,vibeStore,memory,promptStore,references,candidates,sourceSelection,roleAlbums}){
    const receipts=new WeakMap();
    const unsupported=label=>async()=>{throw Error(label+'没有提供本次写入的回退凭据，已保留当前内容，不重新覆盖旧快照。');};
    async function rollback(receipt){
        const steps=receipts.get(receipt);if(!steps)throw Object.assign(Error('附加资料缺少本次恢复的回退凭据，当前内容没有覆盖。'),{extraResourcesPartial:true});
        for(let index=steps.length-1;index>=0;index--){const step=steps[index];if(step.done)continue;
            try{await step.undo();step.done=true;}catch(error){throw Object.assign(Error('“'+step.label+'”在恢复后又有变化，或暂时无法回退。已保留当前资料，不覆盖新内容。'+error.message),{cause:error,extraResourcesPartial:true,extraRestoreReceipt:receipt});}
        }
        return {rolledBack:true};
    }
    async function snapshot(){return {version:1,identities:await identities.exportSnapshot(),wardrobe:await wardrobe.exportSnapshot(),
        naiVibes:await vibeStore.load(),workspaceMemory:memory.export(),promptContext:promptStore.export(),
        ...(references?{references:await references.exportSnapshot()}:{}),...(candidates?{archiveCandidates:await candidates.exportSnapshot()}:{}),
        ...(sourceSelection?{sourceSelection:sourceSelection.export()}:{}),...(roleAlbums?{roleAlbums:await roleAlbums.exportSnapshot()}:{})};}
    async function prepare(raw,{mode='merge'}={}){
        if(!raw||!Object.keys(raw).length)return {};
        if(raw.version!==1)throw Error('附加人物与服装备份版本不支持。');
        const plans={};
        if(raw.identities)plans.identities=await identities.prepareSnapshotRestore(raw.identities,{mode});
        if(raw.wardrobe)plans.wardrobe=await wardrobe.prepareSnapshotRestore(raw.wardrobe,{mode});
        if(raw.references){if(!references)throw Error('人物参考图库尚未启用，不能完整恢复这份备份。');plans.references=await references.prepareSnapshotRestore(raw.references,{mode});}
        if(raw.archiveCandidates){if(!candidates)throw Error('图片候选库尚未启用，不能完整恢复这份备份。');plans.candidates=await candidates.prepareSnapshotRestore(raw.archiveCandidates,{mode});}
        if(raw.sourceSelection){if(!sourceSelection)throw Error('资料选择设置尚未启用。');plans.sourceSelection=sourceSelection.prepareImport(raw.sourceSelection,{mode});}
        if(raw.roleAlbums){if(!roleAlbums)throw Error('角色相册尚未启用，不能完整恢复这份备份。');plans.roleAlbums=await roleAlbums.prepareSnapshotRestore(raw.roleAlbums,{mode});}
        if(raw.workspaceMemory)memory.validate(raw.workspaceMemory);
        if(raw.naiVibes&&(!Array.isArray(raw.naiVibes.items)||raw.naiVibes.items.length>16||raw.naiVibes.items.some(row=>!row||typeof row.id!=='string'||!row.id)))throw Error('氛围参考备份格式不完整，或条目过多。');
        if(mode==='merge'&&raw.naiVibes){const current=await vibeStore.load(),map=new Map(current.items.map(row=>[row.id,row]));for(const row of raw.naiVibes.items){if(map.has(row.id)&&map.get(row.id).hash!==row.hash)throw Error('同编号氛围参考与本机不同，合并已停止。请先备份本机，再明确选择替换。');map.set(row.id,row);}if(map.size>16)throw Error('合并后氛围参考超过16条，请先整理本机参考。');}
        if(raw.promptContext){const c=raw.promptContext;if(c.format!=='avs-prompt-context'||c.version!==1)throw Error('提示词任务设置备份格式不完整。');normalizePromptSources(c.sources??{});for(const p of Object.values(c.profiles??{}))normalizePromptProfile(p);}
        return plans;
    }
    async function restore(raw,{mode='merge'}={}){
        const plans=await prepare(raw,{mode});if(!raw||!Object.keys(raw).length)return;
        const before=await snapshot(),receipt=Object.freeze({kind:'avs-extra-restore'}),steps=[];receipts.set(receipt,steps);
        const stable=async(repo,plan,label)=>{const applied=await repo.applyPreparedSnapshot(plan);steps.push({label,undo:typeof repo.rollbackAppliedSnapshot==='function'?()=>repo.rollbackAppliedSnapshot(applied):unsupported(label)});};
        try{
            if(plans.identities)await stable(identities,plans.identities,'入画人物');
            if(plans.wardrobe)await stable(wardrobe,plans.wardrobe,'公共服装');
            if(plans.references)await stable(references,plans.references,'人物参考图');
            if(plans.candidates)await stable(candidates,plans.candidates,'图片候选');
            if(plans.roleAlbums)await stable(roleAlbums,plans.roleAlbums,'角色相册与展示头像');
            if(plans.sourceSelection){sourceSelection.applyPreparedImport(plans.sourceSelection);steps.push({label:'资料读取设置',undo:typeof sourceSelection.rollbackPreparedImport==='function'?()=>sourceSelection.rollbackPreparedImport(plans.sourceSelection):unsupported('资料读取设置')});}
            if(raw.naiVibes){
                const map=new Map(mode==='merge'?before.naiVibes.items.map(row=>[row.id,row]):[]);
                for(const row of raw.naiVibes.items)if(!map.has(row.id))map.set(row.id,row);
                if(map.size>16)throw Error('合并后氛围参考超过16条，请先整理本机参考。');
                const next={items:[...map.values()],enabled:false,normalize:raw.naiVibes.normalize!==false};
                if(typeof vibeStore.replaceWithReceipt==='function'){const applied=await vibeStore.replaceWithReceipt(next);steps.push({label:'氛围参考',undo:()=>vibeStore.rollbackRestore(applied)});}
                else{await vibeStore.replace(next);steps.push({label:'氛围参考',undo:unsupported('氛围参考')});}
            }
            if(raw.workspaceMemory){
                if(typeof memory.restoreWithReceipt==='function'){const applied=memory.restoreWithReceipt(raw.workspaceMemory,{mode});steps.push({label:'页面草稿',undo:()=>memory.rollbackRestore(applied)});}
                else{memory.restore(raw.workspaceMemory,{mode});steps.push({label:'页面草稿',undo:unsupported('页面草稿')});}
            }
            if(raw.promptContext){
                const incoming=mode==='merge'?{...raw.promptContext,profiles:{...raw.promptContext.profiles,...before.promptContext.profiles}}:raw.promptContext;
                if(typeof promptStore.importWithReceipt==='function'){const applied=promptStore.importWithReceipt(incoming);steps.push({label:'提示词任务设置',undo:()=>promptStore.rollbackRestore(applied)});}
                else{if(!promptStore.import(incoming))throw Error('提示词任务设置未能保存。');steps.push({label:'提示词任务设置',undo:unsupported('提示词任务设置')});}
            }
        }catch(error){
            if(steps.length)try{await rollback(receipt);}catch(rollbackError){throw Object.assign(Error(error.message+'。'+rollbackError.message),{cause:error,extraResourcesPartial:true,extraRestoreReceipt:receipt,rollbackError});}
            throw error;
        }
        return receipt;
    }
    return {snapshot,validate:prepare,restore,rollback};
}
