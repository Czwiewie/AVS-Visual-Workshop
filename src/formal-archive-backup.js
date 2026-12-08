const blocked=new Set(['__proto__','prototype','constructor']);

/** Formal archives are copied without shortening prose or filtering valid field names. */
export function validateFormalArchiveSnapshot(value){
    if(!value||value.format!=='avs-formal-archive'||value.version!==1||typeof value.scope!=='string'||!value.scope||!Number.isSafeInteger(value.revision)||value.revision<0||!value.root||typeof value.root!=='object'||Array.isArray(value.root))throw Error('正式档案备份格式不完整，恢复已停止。');
    if(value.root.meta?.state_revision!==undefined&&Number(value.root.meta.state_revision)!==value.revision)throw Error('正式档案的内外版本不一致，恢复已停止。');
    let copy;try{copy=JSON.parse(JSON.stringify(value,(key,item)=>{if(blocked.has(key)||typeof item==='function'||typeof item==='symbol'||typeof item==='bigint'||typeof item==='number'&&!Number.isFinite(item))throw Error();return item;}));}catch{throw Error('正式档案备份含有无法保存的内容。');}
    return copy;
}
function successful(value,fallback){if(value?.ok===false)throw Object.assign(Error(value.error||value.message||fallback),{archiveConflict:/REVISION_CONFLICT/.test(value.code??'')||value.conflict===true,detail:value});return value;}

export function createFormalArchiveBackup({bridge,scope=()=>''}={}){
    const plans=new WeakMap();
    const api=()=>{const value=typeof bridge==='function'?bridge():bridge;if(!value||['exportArchiveState','prepareArchiveRestore','applyPreparedArchiveRestore'].some(method=>typeof value[method]!=='function'))throw Error('当前角色档案还不能做整套备份。请启用配套的V4.3.0 Core。作品备份仍可使用。');return value;};
    const currentScope=()=>String(scope()||'');
    function sameScope(expected){const now=currentScope();if(now&&now!==expected)throw Error('聊天已经切换，正式档案恢复已停止。请返回原聊天后重试。');}
    async function exportSnapshot(){const result=successful(await api().exportArchiveState(),'正式档案导出失败。');const snapshot=validateFormalArchiveSnapshot(result.archive??result);sameScope(snapshot.scope);return snapshot;}
    async function prepare(snapshot,{mode='merge',expectedRevision}={}){
        const archive=validateFormalArchiveSnapshot(snapshot);sameScope(archive.scope);
        if(!['merge','replace'].includes(mode))throw Error('请选择合并或替换正式档案。');
        const runtime=api(),raw=successful(await runtime.prepareArchiveRestore(archive,{mode,expectedRevision}),'正式档案检查未通过。');
        if(typeof raw?.planId!=='string'||!raw.planId||raw.scope!==archive.scope||!Number.isSafeInteger(raw.expectedRevision))throw Error('正式档案没有返回有效的恢复计划，尚未写入。');
        const plan=Object.freeze({scope:raw.scope,expectedRevision:raw.expectedRevision,counts:structuredClone(raw.counts??{}),mode});
        plans.set(plan,{planId:raw.planId,runtime,rollbackSnapshot:raw.rollbackSnapshot});return plan;
    }
    async function apply(plan){
        const internal=plans.get(plan);if(!internal)throw Error('请先检查这份正式档案备份。');sameScope(plan.scope);plans.delete(plan);
        const result=successful(await internal.runtime.applyPreparedArchiveRestore({planId:internal.planId,confirmed:true}),'正式档案未能恢复。');
        if(!Number.isSafeInteger(result?.revision))throw Error('正式档案已处理，但没有返回可核对的版本。请保留备份并重新打开档案核对。');
        return {...result,scope:plan.scope,rollbackSnapshot:result.rollbackSnapshot??internal.rollbackSnapshot};
    }
    async function rollback(snapshot,expectedRevision){return apply(await prepare(snapshot,{mode:'replace',expectedRevision}));}
    return {exportSnapshot,prepare,apply,rollback,scope:currentScope,available(){try{api();return true;}catch{return false;}}};
}
