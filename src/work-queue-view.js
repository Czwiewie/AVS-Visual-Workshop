import {portableWorkSnapshot} from './work-queue.js';
import {queueEndpointGroup} from './queue-coordinator.js';
import {readWorkFailure,workFailureText} from './work-failure.js';

const STATES={held:'待确认',queued:'排队中',running:'绘制中',saving:'正在保存',save_failed:'原图待保存',completed:'已完成',failed:'失败',cancelled:'已取消'};

export function workQueueMarkup() {
    return `<details class="studio-group studio-stack" data-field="workQueueBox" open>
      <summary>待画清单</summary>
      <p class="studio-note">每张保留加入时的内容。同一连接依次画，不同连接可各自排队；共享额度的连接请使用同一个排队组。刷新后不会自动重画。</p>
      <div class="studio-row"><button type="button" data-field="workAdd">将当前画面加入清单</button>
        <button type="button" data-field="workSubmit">提交待画清单</button>
        <button type="button" data-field="workPause">暂停后续任务</button></div>
      <p class="studio-note" role="status" data-field="workStatus"></p>
      <div class="studio-stack" data-field="workRows"></div>
      <details class="studio-card studio-stack"><summary>连接排队偏好</summary>
        <label>共享额度组（可选）<input data-field="workQueueGroup" maxlength="160" placeholder="例如：同一个中转账户"></label>
        <p class="studio-note">当前连接与其它连接共用额度时，给它们填写相同名称。留空时各连接独立排队。只影响之后加入的任务。</p>
      </details>
      <details class="studio-card studio-stack"><summary>自动准备与出图</summary>
        <label class="studio-check"><input type="checkbox" data-field="workAutoPrepare">回复完成后自动准备画面</label>
        <label class="studio-check"><input type="checkbox" data-field="workAutoGenerate">准备后加入待审阅清单</label>
        <p class="studio-note">默认关闭。自动准备会调用提示词 API，消耗文字模型额度。只处理开启后的新回复；最后仍由你确认生图。</p>
      </details>
    </details>`;
}

export function createWorkQueueView({host,field,queue,capture,settings,saveSettings=()=>{},onAutomaticChange=()=>{},
    currentConnection=()=>settings(),activeScope,openRecoverySettings,openRecoveryDraft,openGallery,onError=()=>{},confirm=async()=>false}={}) {
    const {document}=host;
    let capturing=false,unsubscribed,disposed=false;
    const automatic=()=>settings().automaticDrawing ?? {prepare:false,generate:false};
    const visible=row=>typeof activeScope!=='function'||!row.snapshot.scope||row.snapshot.scope===activeScope();
    const ready=row=>visible(row)&&row.state==='held'&&!row.comfyTask&&!row.remoteTask&&!row.saveFailed&&!row.submissionUnknown&&!row.failure;
    function render(view=queue.state()) {
        if (disposed) return;
        const localRows=view.rows.filter(visible),count=state=>localRows.filter(row=>row.state===state).length;
        field('workStatus').textContent=`绘制中 ${count('running')} · 排队 ${count('queued')} · 待确认 ${count('held')}`+
            (view.blocked?' · 有任务正在等另一个页面结束':'')+
            (view.paused?' · 后续任务已暂停':'')+(view.persistenceError?' · '+view.persistenceError:'');
        field('workPause').textContent=view.paused?'继续后续任务':'暂停后续任务';
        field('workSubmit').disabled=capturing || !localRows.some(ready);
        field('workAdd').disabled=capturing;
        field('workRows').replaceChildren(...localRows.reverse().map(row=>{
            const card=document.createElement('div'), title=document.createElement('strong'),description=document.createElement('p'),actions=document.createElement('div');
            const failure=readWorkFailure(row.failure);
            card.className='studio-card studio-stack';actions.className='studio-row';
            card.dataset.workTaskId=row.id;card.dataset.workTaskState=row.state;
            if(failure){card.dataset.workFailureStage=failure.stage;card.dataset.workFailureReason=failure.reason;}
            title.textContent=row.label+' · '+(STATES[row.state] ?? row.state);
            description.className='studio-note';
            description.textContent=(row.restored?'刷新恢复的记录，请核对连接后再开始。 ':'')+
                (row.submissionUnknown&&!row.comfyTask?'上次是否完成还不明确，先检查服务端和作品库。 ':'')+
                (workFailureText(failure)||row.error||'')+
                (failure?.retryAt?' 下次可取回时间 '+new Date(failure.retryAt).toLocaleString()+'。':'')+
                (row.saveFailed&&!row.resultDurable?' 原图仅当前页可取，请先下载。':'');
            const button=(label,fn)=>{const node=document.createElement('button');node.type='button';node.textContent=label;
                node.onclick=async()=>{try{if(!visible(row))throw Error('请先回到这项任务所属的聊天。');await fn();}catch(error){onError(error);}};actions.append(node);};
            if(row.saveFailed) {
                if(row.canRetrySave)button('重试保存原图',()=>queue.retrySave(row.id));
                if(row.resultAvailable||row.canRetrySave)button('下载原图',()=>download(row));
            }else if (['held','failed','cancelled'].includes(row.state)) {
                if(row.comfyTask){
                    button('取回原任务',()=>queue.retrieve(row.id));
                    if(failure?.route&&openRecoverySettings)button('检查原连接',()=>openRecoverySettings(row.id,failure.route));
                }else if(row.submissionUnknown){
                    if(row.snapshot.drawingGroup){if(openGallery)button('核对作品库',()=>openGallery(row.id));}
                    else button('另建一张',()=>start(row));
                }
                else if(failure?.action==='settings'&&openRecoverySettings)button('检查设置并返回原草稿',()=>openRecoverySettings(row.id,failure.route));
                else if(failure?.action==='gallery'&&openGallery)button('打开作品库',()=>openGallery(row.id));
                else if(failure&&openRecoveryDraft){
                    button('返回原草稿',()=>openRecoveryDraft(row.id));
                    if(row.snapshot.drawingGroup&&!row.remoteTask)button('重新审阅原任务',()=>start(row));
                }
                else if(!row.remoteTask)button(row.state==='held'?'开始':'重试',()=>start(row));
            }else if(row.state==='completed'&&openGallery)button('打开作品库',()=>openGallery(row.id));
            if(['held','queued'].includes(row.state)&&!row.submissionUnknown&&!row.comfyTask&&!row.saveFailed)button('撤回本项',()=>queue.withdraw(row.id));
            if(!row.liveAccepted) {
                if (['held','queued','running'].includes(row.state)) button(row.state==='running'?'取消等待':'取消',()=>queue.cancel(row.id));
                else if(!row.saveFailed||!row.resultAvailable&&!row.resultDurable)button('移出清单',()=>queue.remove(row.id));
            }
            card.append(title,description,actions);return card;
        }));
    }
    async function start(row) {
        if (row.submissionUnknown&&!row.comfyTask) {
            const accepted=await confirm('先检查服务端队列和作品库。若仍想另画一张，将保留原任务并新建一份待确认稿，可能增加费用。',
                {title:'保留原任务，另建一张',accept:'新建待确认稿'});
            if (!accepted) return;
            queue.fork(row.id);return;
        }
        queue.start(row.id,{allowUnknown:!!row.comfyTask});
    }
    async function download(row) {
        const blob=await queue.returnedImage?.(row.id);
        if(!blob)throw Error('请回到返回原图的页面下载。');
        const url=host.URL.createObjectURL(blob),link=document.createElement('a');
        link.href=url;link.download='AVS-'+row.id+'.'+(blob.type==='image/jpeg'?'jpg':blob.type==='image/webp'?'webp':'png');
        link.click();host.setTimeout(()=>host.URL.revokeObjectURL(url),30000);
    }
    function refreshAutomatic() {
        const value=automatic();
        field('workAutoPrepare').checked=value.prepare===true;
        field('workAutoGenerate').checked=value.prepare===true && value.generate===true;
        field('workAutoGenerate').disabled=value.prepare!==true;
        const connection=currentConnection(),group=queueEndpointGroup({connection:{...connection,concurrencyGroup:'',queueGroup:''}});
        if(document.activeElement!==field('workQueueGroup'))field('workQueueGroup').value=settings().endpointQueueGroups?.[group]||'';
    }
    async function addCurrent() {
        if (capturing || disposed) return;
        capturing=true;render();
        try {
            const value=await capture();
            if (!value || disposed) return;
            const fingerprint=JSON.stringify(portableWorkSnapshot(value.snapshot));
            const duplicate=queue.list().some(row=>['held','queued','running'].includes(row.state) &&
                JSON.stringify(portableWorkSnapshot(row.snapshot))===fingerprint);
            if (duplicate) throw Error('这个画面已经在待画清单里。');
            queue.enqueue(value.snapshot,{label:value.label,held:true});
            field('workQueueBox').open=true;
        } catch(error) {onError(error);}
        finally {capturing=false;render();}
    }
    function bind() {
        field('workAdd').onclick=addCurrent;
        field('workSubmit').onclick=async()=>{
            try {for (const row of queue.list().filter(ready)) await start(row);}
            catch(error) {onError(error);}
        };
        field('workPause').onclick=()=>queue.state().paused?queue.resume():queue.pause();
        field('workQueueGroup').onchange=()=>{
            const connection=currentConnection(),group=queueEndpointGroup({connection:{...connection,concurrencyGroup:'',queueGroup:''}});
            const value=String(field('workQueueGroup').value||'').trim().slice(0,160);
            settings().endpointQueueGroups={...(settings().endpointQueueGroups||{})};
            if(value)settings().endpointQueueGroups[group]=value;else delete settings().endpointQueueGroups[group];
            saveSettings();
        };
        field('workAutoPrepare').onchange=()=>{
            const prepare=field('workAutoPrepare').checked;
            settings().automaticDrawing={prepare,generate:prepare && field('workAutoGenerate').checked};
            saveSettings();refreshAutomatic();onAutomaticChange();
        };
        field('workAutoGenerate').onchange=()=>{
            settings().automaticDrawing={prepare:field('workAutoPrepare').checked,generate:field('workAutoPrepare').checked && field('workAutoGenerate').checked};
            saveSettings();refreshAutomatic();onAutomaticChange();
        };
        refreshAutomatic();unsubscribed=queue.subscribe(render);
    }
    return {bind,render,refresh:()=>{refreshAutomatic();render();},addCurrent,
        add(snapshot,label) {const id=queue.enqueue(snapshot,{label,held:true});field('workQueueBox').open=true;return id;},
        dispose(){disposed=true;unsubscribed?.();}};
}
