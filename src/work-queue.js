import {queueEndpointGroup,queueTaskSnapshot,configuredQueueGroup} from './queue-coordinator.js';
import {classifyTaskError} from './task-errors.js';
import {readWorkFailure,workFailure,workFailureText} from './work-failure.js';
import {returnedImageReceipt} from './returned-image-recovery.js';
const ACTIVE_STATES = new Set(['queued','running','saving']);
const TERMINAL_STATES = new Set(['completed','failed','cancelled']);
const MAX_TASKS = 80;

function clone(value,seen=new Map()) {
    if (typeof value==='function' || typeof value==='symbol') return undefined;
    if (!value || typeof value!=='object') return value;
    if (seen.has(value)) return seen.get(value);
    if (Array.isArray(value)) {const out=[];seen.set(value,out);for(const item of value)out.push(clone(item,seen));return out;}
    if (Object.getPrototypeOf(value)!==Object.prototype && Object.getPrototypeOf(value)!==null) return structuredClone(value);
    const out={};seen.set(value,out);
    for (const [key,item] of Object.entries(value)) {
        if (['__proto__','prototype','constructor'].includes(key)) continue;
        const next=clone(item,seen);if(next!==undefined)out[key]=next;
    }
    return out;
}

/** Persist task descriptions only. Live credentials, pixels and callbacks stay in memory. */
export function portableWorkSnapshot(value,path=[],ancestors=new Set()) {
    if (value===null || ['string','boolean','number'].includes(typeof value)) return value;
    if (typeof value!=='object') return undefined;
    if (ancestors.has(value)) return undefined;
    if (Array.isArray(value)) {
        ancestors.add(value);
        const out=value.map((entry,index)=>portableWorkSnapshot(entry,[...path,String(index)],ancestors)).filter(entry=>entry!==undefined);
        ancestors.delete(value);return out;
    }
    if (Object.getPrototypeOf(value)!==Object.prototype && Object.getPrototypeOf(value)!==null) return undefined;
    const clean={};
    ancestors.add(value);
    for (const [key,item] of Object.entries(value)) {
        const sourceKey=key==='key' && ['source','sourceSnapshot','anchorSource'].includes(path.at(-1));
        if (!sourceKey && /(?:key$|token|secret|authorization|password|cookie|headers|imageData|naiData|preparedNai|preparedVibes|vibeSnapshot)/i.test(key)) continue;
        if (['__proto__','prototype','constructor'].includes(key)) continue;
        const saved=portableWorkSnapshot(item,[...path,key],ancestors);
        if (saved!==undefined) clean[key]=saved;
    }
    ancestors.delete(value);return clean;
}

export function persistedWorkQueue(rows) {
    return rows.filter(row=>row.state!=='completed' && (row.state!=='cancelled' || row.snapshot.drawingGroup || row.comfyTask || row.remoteTask || row.submissionUnknown || row.saveFailed)).slice(-MAX_TASKS).map(row=>({
        id:row.id,label:row.label,createdAt:row.createdAt,state:'held',snapshot:portableWorkSnapshot(row.snapshot),
        ...(readWorkFailure(row.failure)&&{failure:readWorkFailure(row.failure)}),restored:true,comfyTask:row.comfyTask,submissionUnknown:!!row.submissionUnknown,
        checkpointData:portableWorkSnapshot(row.checkpointData),endpointGroup:row.endpointGroup,phase:row.phase,remoteTask:row.remoteTask,
        resultMetadata:portableWorkSnapshot(row.resultMetadata),saveFailed:!!row.saveFailed
    }));
}

export function createWorkQueue({execute,onChange=()=>{},persist=()=>{},initial=[],concurrency=1,endpointConcurrency=1,endpointGroups=()=>({}),coordinator,uniqueId,now=()=>Date.now(),activeScope,resultRecovery}={}) {
    if (typeof execute!=='function') throw Error('任务队列缺少执行器。');
    const id=uniqueId ?? (()=>globalThis.crypto?.randomUUID?.() ?? 'work-'+now()+'-'+Math.random().toString(36).slice(2));
    const tasks=[],listeners=new Set([onChange]);
    let paused=false,disposed=false,pumping=false,limit=1,persisting=Promise.resolve(),persistenceError='',retryTimer;
    let endpointLimit=Math.min(4,Math.max(1,Math.floor(Number(endpointConcurrency)||1)));
    const maxFor=group=>typeof endpointConcurrency==='function'?Math.min(4,Math.max(1,Math.floor(Number(endpointConcurrency(group))||1))):endpointLimit;
    const copy=row=>({id:row.id,label:row.label,state:row.state,snapshot:clone(row.snapshot),createdAt:row.createdAt,
        startedAt:row.startedAt,finishedAt:row.finishedAt,error:row.error,failure:readWorkFailure(row.failure),restored:!!row.restored,liveAccepted:!!row.liveAccepted,
        comfyTask:row.comfyTask,submissionUnknown:!!row.submissionUnknown,checkpointData:clone(row.checkpointData),
        endpointGroup:row.endpointGroup,phase:row.phase,remoteTask:row.remoteTask,saveFailed:!!row.saveFailed,
        canRetrySave:typeof row.recoverySave==='function',resultAvailable:!!row.retainedResult?.blob,resultProtected:!!row.recoveryReceipt,
        resultDurable:row.resultDurable===true,resultMetadata:clone(row.resultMetadata)});
    const list=()=>tasks.map(copy);
    const state=()=>({paused,limit,persistenceError,running:tasks.filter(row=>row.state==='running').length,
        queued:tasks.filter(row=>row.state==='queued').length,held:tasks.filter(row=>row.state==='held').length,
        saving:tasks.filter(row=>row.state==='saving').length,blocked:tasks.filter(row=>row.blocked).length,
        groups:[...new Set(tasks.map(row=>row.endpointGroup))].map(group=>({id:group,limit:maxFor(group),running:tasks.filter(row=>row.endpointGroup===group&&['running','saving'].includes(row.state)).length})),rows:list()});
    function emit() {
        const view=state();
        for (const listener of listeners) { try {listener(view);} catch {/* A detached view cannot stop generation. */} }
        const stored=persistedWorkQueue(tasks);
        persisting=persisting.catch(()=>{}).then(async()=>{await persist(stored);persistenceError='';}).catch(()=>{
            persistenceError='待画清单尚未保存到本机，请保持当前页面并检查存储空间。';
            for (const listener of listeners) {try {listener(state());}catch{/* Keep live work usable. */}}
        });
    }
    function find(taskId) { const task=tasks.find(row=>row.id===taskId); if (!task) throw Error('找不到这项绘图任务。');return task; }
    function rememberFailure(task,error) {
        task.failure=workFailure(error,{step:task.step,phase:task.phase,remoteId:task.comfyTask||task.remoteTask,
            saveFailed:task.saveFailed,submissionUnknown:task.submissionUnknown});
        task.error=workFailureText(task.failure);
    }
    function requireScope(task) {
        if(typeof activeScope==='function'&&task.snapshot.scope&&activeScope()!==task.snapshot.scope)
            throw Error('请先回到这项任务所属的聊天。');
    }
    const currentPageOnly='原图暂存未能写入，仅当前页可取。请保持此页面并下载原图。';
    const durableRecovery='原图已暂存。此处只补保存，不重新生成。';
    function trackReceipt(task,receipt) {
        task.recoveryReceipt=receipt;task.retainedResult={id:receipt.imageId,blob:receipt.blob};
        task.saveFailed=true;task.phase='received';task.step='save';task.submissionUnknown=false;
        task.resultMetadata={id:receipt.imageId,bytes:receipt.blob.size,type:receipt.blob.type,receivedAt:now()};
        task.recoverySave=()=>saveReceipt(task,{recovered:true});
    }
    async function stageReceipt(task,blob,{imageId,completed=1,remaining=false,comic,artistSchedule,repair,repairRequest,groupedDrawing,originReceipt}={}) {
        if(!resultRecovery||!task.snapshot.scope)return false;
        const receipt=returnedImageReceipt({taskId:task.id,scope:task.snapshot.scope,imageId,completed,remaining,receivedAt:now(),comic,artistSchedule,repair,repairRequest,groupedDrawing,originReceipt},blob);
        if(task.recoveryReceipt)throw Error('原任务已有未完成的原图保存。');
        trackReceipt(task,receipt);
        try{await resultRecovery.stage(receipt);task.resultDurable=true;}
        catch(error){task.resultDurable=false;rememberFailure(task,error);task.error=currentPageOnly;}
        emit();
        return true;
    }
    async function saveReceipt(task,{record,checkpoint,recovered=false}={}) {
        const receipt=task.recoveryReceipt;
        const remaining=receipt.remaining&&task.snapshot.kind!=='returned-image-recovery'&&(!receipt.comic||!!checkpoint);
        if(!receipt.comic||!checkpoint)await resultRecovery.save(receipt,record);
        if(checkpoint)await checkpoint(record);
        else {
            task.checkpointData={...task.checkpointData,completed:receipt.completed,lastImageId:receipt.imageId};
            task.comfyTask=undefined;task.remoteTask=undefined;task.submissionUnknown=false;
            emit();await persisting;
            if(persistenceError&&remaining)throw Error('任务进度尚未写入，可继续下载并重试保存。');
        }
        if(recovered&&task.snapshot.kind!=='returned-image-recovery')await coordinator?.resolveResult?.(task.id,{remaining});
        await confirmReturned(task,remaining,recovered);
        clearReturned(task);
        return remaining;
    }
    async function confirmReturned(task,remaining,recovered) {
        const state=task.state;
        // A reload may happen immediately after deleting the staging record.
        // Persist only the completed checkpoint (or omit the finished task)
        // first, before making the independent staging record dispensable.
        task.saveFailed=false;task.phase=remaining?'preparing':'saved';
        if(!remaining)task.state='completed';
        try {
            emit();await persisting;
            if(persistenceError)throw Error('原图已入库，任务完成记录未能写入。');
            await resultRecovery.acknowledge(task.recoveryReceipt,{recovered,durable:task.resultDurable});
        }catch(error){task.saveFailed=true;task.state=state;task.phase='received';throw error;}
    }
    function clearReturned(task) {
        task.saveFailed=false;task.error='';task.failure=undefined;
        delete task.recoveryReceipt;delete task.resultDurable;delete task.retainedResult;delete task.recoverySave;delete task.resultMetadata;
    }
    function returnedTask(taskId,scope) {
        const snapshot={kind:'returned-image-recovery',scope};
        return {id:taskId,label:'原图补保存',snapshot,endpointGroup:queueEndpointGroup(snapshot),state:'saving',
            phase:'received',createdAt:now(),error:''};
    }
    async function trackReturnedImage(taskId,scope,blob,{comic,artistSchedule,repair,repairRequest,originReceipt}={}) {
        if(!resultRecovery||!scope)return false;
        if(tasks.some(row=>row.id===taskId))throw Error('原图任务编号重复。');
        const task=returnedTask(taskId,scope);tasks.push(task);
        await stageReceipt(task,blob,{imageId:taskId,comic,artistSchedule,repair,repairRequest,originReceipt});
        task.state='save_failed';emit();
        return true;
    }
    async function saveTrackedImage(taskId,record) {
        const task=find(taskId);
        if(task.snapshot.kind!=='returned-image-recovery'||!task.recoveryReceipt)throw Error('待保存原图已失效。');
        task.state='saving';emit();
        try {
            await saveReceipt(task,{record});task.state='completed';task.phase='saved';return true;
        }catch(error){
            rememberFailure(task,error);
            task.state='save_failed';task.error=task.resultDurable?durableRecovery:currentPageOnly;
            return false;
        }finally{emit();pump();}
    }
    async function finishTrackedComic(taskId) {
        const task=find(taskId);
        if(!task.recoveryReceipt?.comic)return;
        try{
            await confirmReturned(task,false,false);
            clearReturned(task);task.state='completed';task.phase='saved';
        }catch(error){rememberFailure(task,error);task.error=task.resultDurable?durableRecovery:currentPageOnly;}
        emit();pump();
    }
    let restoreVersion=0;
    async function restoreReturnedResults() {
        const scope=activeScope?.(),version=++restoreVersion;
        if(!resultRecovery||!scope)return;
        let receipts;
        try{receipts=await resultRecovery.list(scope);}catch{return;}
        if(disposed||activeScope?.()!==scope||version!==restoreVersion)return;
        let changed=false;
        for(const receipt of receipts) {
            let task=tasks.find(row=>row.id===receipt.taskId);
            if(task&&(task.snapshot.scope!==scope||ACTIVE_STATES.has(task.state)||task.retainedResult))continue;
            if(!task){task=returnedTask(receipt.taskId,scope);task.restored=true;tasks.push(task);}
            trackReceipt(task,receipt);task.state='save_failed';task.resultDurable=true;
            rememberFailure(task);
            task.error=receipt.comic&&!receipt.comic.recognizeOnly?'本地原图已暂存。可补入仍匹配的原画格，或原图另存到插图库。':durableRecovery;
            changed=true;
        }
        if(changed)emit();
    }
    async function run(task,{readOnly=false}={}) {
        task.state='running';task.phase=readOnly||task.phase==='accepted'?'accepted':'preparing';
        task.step=readOnly?'retrieve':'compile';task.failure=undefined;task.error='';
        task.startedAt=now();task.controller=new AbortController();emit();
        try {
            const execution={...copy(task),readOnlyRecovery:readOnly,setStep(step){
                if(['configuration','compile','submit','retrieve','save'].includes(step))task.step=step;
            },checkpoint(value) {
                if (!['running','saving'].includes(task.state)) throw Error('任务已停止，无法记录新的进度。');
                const previous=task.checkpointData?.completed ?? 0;
                task.checkpointData=portableWorkSnapshot(value);
                execution.checkpointData=clone(task.checkpointData);
                if (Number.isInteger(task.checkpointData?.completed) && task.checkpointData.completed>previous) {
                    task.comfyTask=undefined;task.remoteTask=undefined;task.submissionUnknown=false;task.phase='preparing';
                    execution.comfyTask=undefined;execution.remoteTask=undefined;execution.submissionUnknown=false;
                }
                emit();
                return persisting.then(()=>{
                    if (persistenceError) throw Object.assign(Error('任务进度未能保存，请保持当前页面并检查存储空间后再继续。'),{code:'AVS_CHECKPOINT_FAILED'});
                });
            },async markSubmission(value={}) {
                const phase=typeof value==='string'?value:value.phase;
                if(!['submitting','accepted','received','rejected'].includes(phase))throw Error('任务提交阶段无效。');
                task.phase=phase;
                task.step=['accepted','received'].includes(phase)?'retrieve':'submit';
                if(typeof value.remoteId==='string') {
                    task.remoteTask=value.remoteId.slice(0,160);execution.remoteTask=task.remoteTask;
                    if(task.snapshot.connection?.imageProtocol==='comfy'){task.comfyTask=task.remoteTask;execution.comfyTask=task.comfyTask;}
                }
                if(phase==='submitting')task.submissionUnknown=true;
                else if(phase==='rejected'||phase==='received')task.submissionUnknown=false;
                emit();await persisting;
                if(persistenceError&&phase==='submitting'){task.phase='rejected';task.submissionUnknown=false;throw Error('任务状态未能保存，本次未发送生图。');}
            },stageReturnedImage(blob,options){return stageReceipt(task,blob,options);},
            async persistResult(result,save,{remaining=false}={}) {
                if(typeof save!=='function')throw Error('缺少原图保存方法。');
                if(task.recoveryReceipt) {
                    task.retainedResult=result;
                    task.recoverySave=()=>saveReceipt(task,{record:result,checkpoint:save,recovered:task.state==='saving'});
                    try{await task.recoverySave();return result;}
                    catch(error){throw Object.assign(Error(task.resultDurable?durableRecovery:currentPageOnly),
                        {code:'AVS_RESULT_SAVE_FAILED',cause:error});}
                }
                task.retainedResult=result;task.saveFailed=false;task.phase='received';task.submissionUnknown=false;
                task.resultMetadata={id:result?.id||'',bytes:result?.blob?.size||0,type:result?.blob?.type||'',receivedAt:now()};
                task.recoverySave=async()=>{await save(result);task.saveFailed=false;delete task.retainedResult;delete task.recoverySave;delete task.resultMetadata;return remaining;};
                try {await task.recoverySave();return result;}
                catch(error){task.saveFailed=true;throw Object.assign(Error('图片已画好，还没存进作品库。请下载原图或重试保存。'),{code:'AVS_RESULT_SAVE_FAILED',cause:error});}
            }};
            const outcome=await execute(clone(task.snapshot),task.controller.signal,execution);
            if (task.controller.signal.aborted) task.state='cancelled';
            else if(readOnly&&outcome?.recoveryRemaining){task.state='held';task.phase='preparing';task.comfyTask=undefined;task.remoteTask=undefined;task.submissionUnknown=false;}
            else {task.state='completed';task.phase='saved';task.error='';task.comfyTask=undefined;task.remoteTask=undefined;task.submissionUnknown=false;}
        } catch(error) {
            task.state=task.saveFailed?'save_failed':task.controller.signal.aborted?'cancelled':'failed';
            task.comfyTask=typeof error?.comfyTask==='string'?error.comfyTask:task.comfyTask;
            task.submissionUnknown=!!(error?.comfySubmissionUnknown||error?.submissionUnknown||task.submissionUnknown||task.phase==='submitting'||task.phase==='accepted'&&!task.comfyTask);
            if(error?.submissionRejected===true||classifyTaskError(error,{submitted:task.phase==='submitting'}).submissionRejected){task.submissionUnknown=false;task.phase='rejected';}
            task.remoteTask=typeof error?.remoteTask==='string'?error.remoteTask:task.remoteTask;
            rememberFailure(task,error);
            if(task.recoveryReceipt)task.error=task.resultDurable?durableRecovery:currentPageOnly;
        } finally {
            task.finishedAt=now();delete task.controller;
            const receiptState=task.state==='completed'?'completed':task.submissionUnknown||task.comfyTask||task.remoteTask||task.saveFailed?'unknown':'idle';
            if(task.releaseLease?.finish) {try{await task.releaseLease.finish(receiptState);}catch{task.error=task.error||'任务已结束，但页面间状态未能保存，请先查看作品库。';}}
            else task.releaseLease?.();
            delete task.releaseLease;delete task.slot;emit();pump();
        }
    }
    async function pump() {
        if (disposed || paused || pumping) return;
        pumping=true;
        try {
            let slots=limit-tasks.filter(row=>['running','saving'].includes(row.state)).length;
            for (const task of tasks) {
                if (slots<=0 || disposed || paused) break;
                if (task.state!=='queued') continue;
                const group=task.endpointGroup;
                const occupied=tasks.filter(row=>row.endpointGroup===group&&['running','saving'].includes(row.state));
                if(occupied.length>=maxFor(group))continue;
                let release;
                if(coordinator) {
                    task.blocked=true;
                    try {
                        for(let slot=0;slot<maxFor(group);slot++) {
                            if(occupied.some(row=>row.slot===slot))continue;
                            release=await coordinator.acquire(group+':slot:'+slot,{taskId:task.id,recovering:!!task.comfyTask});
                            if(release){task.slot=slot;break;}
                        }
                    }catch(error){
                        if(task.snapshot.kind==='comfy-manual-recovery' && error.code==='AVS_TASK_ALREADY_COMPLETED'){
                            task.state='completed';task.phase='saved';task.comfyTask=undefined;task.remoteTask=undefined;
                        }else task.state='held';
                        rememberFailure(task,error);emit();continue;
                    }
                    if(!release)continue;
                    task.blocked=false;
                    if(disposed||paused||task.state!=='queued'){release();continue;}
                    task.releaseLease=release;
                }
                slots--;void run(task);
            }
        } finally {
            pumping=false;
            if(!disposed&&!paused&&coordinator&&tasks.some(row=>row.state==='queued'&&row.blocked)&&!retryTimer) {
                retryTimer=setTimeout(()=>{retryTimer=undefined;void pump();},1000);
                retryTimer.unref?.();
            }
        }
    }
    const discardable=row=>TERMINAL_STATES.has(row.state)&&!row.submissionUnknown&&!row.comfyTask&&!row.remoteTask&&!row.saveFailed&&!row.recoveryReceipt;
    const canTrackAccepted=()=>tasks.length<MAX_TASKS || tasks.some(discardable);
    function trim() {
        while (tasks.length>=MAX_TASKS) {
            const index=tasks.findIndex(discardable);
            if (index<0) throw Error('待画任务过多，请完成或移除一些任务后再加入。');
            tasks.splice(index,1);
        }
    }
    function enqueue(snapshot,{label='绘图任务',id:taskId,held=false}={}) {
        if (disposed) throw Error('绘图队列已关闭。');
        trim();
        const frozen=queueTaskSnapshot(clone(snapshot)),group=configuredQueueGroup(frozen,typeof endpointGroups==='function'?endpointGroups():endpointGroups);
        if(group)frozen.connection={...frozen.connection,concurrencyGroup:group};
        const task={id:taskId || id(),label:String(label).slice(0,160),snapshot:frozen,endpointGroup:queueEndpointGroup(frozen),state:held?'held':'queued',phase:'draft',createdAt:now(),error:''};
        if (tasks.some(row=>row.id===task.id)) throw Error('此绘图任务已经在清单里。');
        tasks.push(task);emit();pump();return task.id;
    }
    function enqueueHeldBatch(items,beforeAdd=()=>{}) {
        if(disposed)throw Error('绘图队列已关闭。');
        if(!items.length||tasks.filter(row=>!discardable(row)).length+items.length>MAX_TASKS)
            throw Error('待画清单空间不足，未冻结所选组。');
        const used=new Set(tasks.map(row=>row.id));
        const groups=typeof endpointGroups==='function'?endpointGroups():endpointGroups;
        const pending=items.map(({id,label,snapshot})=>{
            if(typeof id!=='string'||!id||used.has(id))throw Error('所选分组已有稳定任务，未重复加入。');
            used.add(id);
            const frozen=queueTaskSnapshot(clone(snapshot)),group=configuredQueueGroup(frozen,groups);
            if(group)frozen.connection={...frozen.connection,concurrencyGroup:group};
            return {id,label:String(label).slice(0,160),snapshot:frozen,endpointGroup:queueEndpointGroup(frozen),state:'held',phase:'draft',createdAt:now(),error:''};
        });
        beforeAdd();
        for(const task of pending){trim();tasks.push(task);}
        emit();return pending.map(row=>row.id);
    }
    // Adopt a request already accepted outside the scheduler. Never enqueue it for submission.
    function rememberAccepted(taskId,snapshot,remoteId) {
        if(disposed || typeof remoteId!=='string' || !/^[\w-]{1,120}$/.test(remoteId) || tasks.some(row=>row.id===taskId))throw Error('无法登记原 ComfyUI 任务。');
        trim();
        const frozen=queueTaskSnapshot(clone(snapshot));
        tasks.push({id:taskId,label:frozen.mossLayout===true?'MOSS 整页 · 取回原任务':'手写插画 · ComfyUI 原任务',snapshot:frozen,state:'running',liveAccepted:true,
            phase:'accepted',remoteTask:remoteId,comfyTask:remoteId,endpointGroup:queueEndpointGroup(frozen),createdAt:now(),error:''});
        emit();
        return persisting.then(()=>!persistenceError);
    }
    function finishAccepted(taskId,saved,error) {
        const task=tasks.find(row=>row.id===taskId && row.liveAccepted);
        if(!task)return;
        task.liveAccepted=false;
        task.state=saved?'completed':'held';
        if(saved){task.phase='saved';task.comfyTask=undefined;task.remoteTask=undefined;task.failure=undefined;}
        else if(error)rememberFailure(task,error);
        emit();
        pump();
    }
    function start(taskId,{allowUnknown=false}={}) {
        const task=find(taskId);
        requireScope(task);
        if (ACTIVE_STATES.has(task.state) || task.state==='completed') return false;
        if(task.snapshot.kind==='returned-image-recovery')throw Error('原图补保存不能启动生成。');
        if(task.saveFailed)throw Error('这张图片已经返回，请先重试保存或下载原图，不能用重试生成代替保存。');
        if (task.snapshot.kind==='comfy-manual-recovery' && !task.comfyTask)throw Error('没有已受理的任务 ID，无法取回。');
        if (task.submissionUnknown && !allowUnknown) throw Error('上次任务是否受理尚不确定，请先检查服务端队列；确认后才能重新提交。');
        if(task.comfyTask||task.remoteTask){
            void retrieve(taskId).catch(error=>{rememberFailure(task,error);emit();});
            return true;
        }
        task.state='queued';task.error='';task.failure=undefined;task.blocked=false;emit();pump();return true;
    }
    async function retrieve(taskId) {
        const task=find(taskId);
        requireScope(task);
        if(ACTIVE_STATES.has(task.state)||task.state==='completed')return false;
        if(task.saveFailed)throw Error('图片已返回，请补保存或下载原图。');
        if(!task.comfyTask)throw Error('没有支持只读取回的原任务编号。');
        if(task.failure?.retryAt>now())throw Error('服务端等待时间尚未到，请到时再取回原任务。');
        const active=tasks.filter(row=>['running','saving'].includes(row.state));
        if(active.length>=limit)throw Error('绘图槽已满，请先等待当前操作结束，再取回原任务。');
        const occupied=active.filter(row=>row.endpointGroup===task.endpointGroup);
        const slot=Array.from({length:maxFor(task.endpointGroup)},(_,i)=>i).find(i=>!occupied.some(row=>row.slot===i));
        if(occupied.length>=maxFor(task.endpointGroup)||slot===undefined)throw Error('同一连接仍在使用，请结束后取回原任务。');
        const previous=task.state;
        task.state='running';task.slot=slot;task.step='retrieve';emit();
        let release;
        try{
            if(coordinator){
                release=await coordinator.acquire(task.endpointGroup+':slot:'+slot,{taskId:task.id,recovering:true});
                if(!release)throw Error('另一页面仍在取图，请结束后再继续。');
            }
            requireScope(task);
            if(disposed||task.state!=='running'){release?.();return false;}
        }catch(error){
            release?.();
            if(task.state==='running')task.state=error?.code==='AVS_TASK_ALREADY_COMPLETED'?'completed':previous;
            delete task.slot;
            if(error?.code==='AVS_TASK_ALREADY_COMPLETED'){task.comfyTask=undefined;task.remoteTask=undefined;task.submissionUnknown=false;}
            if(!task.failure?.retryAt)rememberFailure(task,error);
            emit();pump();return false;
        }
        task.releaseLease=release;
        await run(task,{readOnly:true});return true;
    }
    function cancel(taskId) {
        const task=find(taskId);
        if (task.liveAccepted || !ACTIVE_STATES.has(task.state) && task.state!=='held') return false;
        if (task.controller) task.controller.abort();
        else {task.state='cancelled';task.finishedAt=now();emit();}
        return true;
    }
    function remove(taskId) {
        const index=tasks.findIndex(row=>row.id===taskId);
        if (index<0) return false;
        if (ACTIVE_STATES.has(tasks[index].state)) throw Error('请先取消该任务，等待停止后再移除。');
        if(tasks[index].recoveryReceipt)throw Error('原图仍待保存，请先完成补保存。');
        tasks.splice(index,1);emit();return true;
    }
    function withdraw(taskId) {
        const task=find(taskId);
        if(!['held','queued'].includes(task.state)||task.submissionUnknown||task.remoteTask||task.comfyTask||task.saveFailed)throw Error('任务已经开始或是否受理不明，请保留原任务，另建一份修改。');
        task.state='cancelled';task.finishedAt=now();emit();return clone(task.snapshot);
    }
    function fork(taskId,{label}={}) {
        const task=find(taskId);if(task.saveFailed||task.snapshot.kind==='returned-image-recovery')throw Error('原图补保存不需要重新生成。');
        if(task.snapshot.drawingGroup)throw Error('同一分组不会改号重排。确需另画时，在分组页主动新建草稿。');
        return enqueue(task.snapshot,{label:label||task.label+' · 新一版',held:true});
    }
    async function retrySave(taskId) {
        const task=find(taskId);
        requireScope(task);
        if(task.state!=='save_failed'||typeof task.recoverySave!=='function')throw Error('原图只保留在返回图片的页面，请先回到该页面下载。');
        task.state='saving';emit();
        try {
            const staged=!!task.recoveryReceipt,remaining=await task.recoverySave();
            if(!staged)await coordinator?.resolveResult?.(task.id,{remaining});
            task.state=remaining?'held':'completed';task.phase=remaining?'preparing':'saved';task.error='';task.failure=undefined;
        }
        catch(error){task.state='save_failed';rememberFailure(task,error);
            task.error=task.recoveryReceipt&&!task.resultDurable?currentPageOnly:'原图还没保存成功，请先下载原图，再检查存储空间。';}
        finally {emit();pump();}
        return task.state==='completed'||task.state==='held';
    }
    function setConcurrency(value) {
        const number=Number(value);
        limit=Number.isFinite(number)?Math.min(4,Math.max(1,Math.floor(number))):1;
        emit();pump();
    }
    for (const row of Array.isArray(initial)?initial:[]) {
        if (tasks.length>=MAX_TASKS || !row || typeof row.id!=='string' || !row.snapshot || tasks.some(task=>task.id===row.id)) continue;
        const failure=readWorkFailure(row.failure)??(row.error?workFailure(undefined,{phase:row.phase,remoteId:row.comfyTask||row.remoteTask,saveFailed:row.saveFailed,submissionUnknown:row.submissionUnknown}):undefined);
        tasks.push({id:row.id,label:String(row.label || '恢复的绘图任务').slice(0,160),snapshot:portableWorkSnapshot(row.snapshot),
            state:'held',endpointGroup:typeof row.endpointGroup==='string'?row.endpointGroup:queueEndpointGroup(row.snapshot),phase:row.phase||'draft',remoteTask:row.remoteTask,
            saveFailed:!!row.saveFailed,resultMetadata:portableWorkSnapshot(row.resultMetadata),createdAt:Number(row.createdAt)||now(),restored:true,error:workFailureText(failure),failure,
            comfyTask:typeof row.comfyTask==='string'?row.comfyTask:row.snapshot.connection?.imageProtocol==='comfy'&&typeof row.remoteTask==='string'?row.remoteTask:undefined,submissionUnknown:!!row.submissionUnknown,
            checkpointData:portableWorkSnapshot(row.checkpointData)});
    }
    setConcurrency(concurrency);
    return {enqueue,enqueueHeldBatch,canTrackAccepted,rememberAccepted,finishAccepted,start,retry:start,retrieve,cancel,remove,withdraw,fork,retrySave,list,state,setConcurrency,
        trackReturnedImage,saveTrackedImage,finishTrackedComic,restoreReturnedResults,
        hasPendingArtistSchedule:key=>tasks.some(task=>task.recoveryReceipt?.artistSchedule?.key===key&&task.saveFailed),
        async returnedImage(taskId){const task=find(taskId);requireScope(task);return task.retainedResult?.blob;},
        setEndpointConcurrency(value){endpointConcurrency=value;endpointLimit=Math.min(4,Math.max(1,Math.floor(Number(value)||1)));emit();pump();},
        startHeld(options) {for (const task of tasks.filter(row=>row.state==='held'&&!row.comfyTask&&!row.remoteTask&&!row.saveFailed&&!row.submissionUnknown&&!row.failure)) start(task.id,options);},
        pause(){paused=true;emit();},resume(){paused=false;emit();pump();},
        subscribe(listener){listeners.add(listener);listener(state());return()=>listeners.delete(listener);},
        whenPersisted:()=>persisting,
        dispose(){disposed=true;clearTimeout(retryTimer);for(const task of tasks){task.controller?.abort();if(!task.controller)task.releaseLease?.();}listeners.clear();}};
}
