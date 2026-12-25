import {subjects} from './art-inspection.js';
import {planRepair,compareReport} from './rework.js';
import {withPixels} from './repair-pixels.js';

export function reworkMarkup(){
    return `<dialog data-field="repairDialog" class="studio-library-window avs-repair" aria-labelledby="avs-repair-title">
        <header><h2 id="avs-repair-title">按报告自动返工</h2><button type="button" data-field="repairClose" autofocus>返回</button></header>
        <div class="studio-scroll studio-stack" data-field="repairScroll">
            <strong data-field="repairRoute"></strong>
            <div data-field="repairInputs" class="studio-stack">
                <p data-field="repairMode" role="status"></p>
                <canvas data-field="repairCanvas" aria-label="返工预览，红色表示局部选区"></canvas>
                <p class="studio-note">已优先勾选依据明确的重点问题。同一只手有多个选框时，先选能覆盖问题的最小范围。可以调整范围和要求，未勾选的意见不会加入提示词。</p>
                <div data-field="repairIssues" class="studio-stack"></div>
                <label class="studio-check"><input type="checkbox" data-field="repairFull">主动改为整图返工</label>
                <label data-field="repairBorderRow">选区扩边
                    <select data-field="repairBorder"><option value="0">不扩边</option><option value="10">短边的 1%</option><option value="20">短边的 2%</option><option value="40">短边的 4%</option></select>
                </label>
                <label data-field="repairStrengthRow">局部改动强度
                    <select data-field="repairStrength"><option value="0.35">轻微</option><option value="0.6">适中</option><option value="0.73">细节重画</option><option value="0.85">较强</option></select>
                </label>
                <label data-field="repairConsentRow" class="studio-check"><input type="checkbox" data-field="repairConsent">同意整图重画，其他细节也可能改变</label>
                <label class="studio-check"><input type="checkbox" data-field="repairRecheck">保存后自动复查一次，发送新版和提示词</label>
                <p class="studio-note" data-field="repairCost"></p>
                <button type="button" class="studio-primary" data-field="repairStart">审阅返工提示词</button>
            </div>
            <p role="status" data-field="repairStatus"></p>
            <button type="button" data-field="repairStop" hidden>停止本轮</button>
            <div class="studio-stack" data-field="repairResult" hidden>
                <div class="avs-repair-pair">
                    <div>原图<img data-field="repairOld" alt="返工前"></div>
                    <div>本次回图<img data-field="repairNew" alt="返工后"></div>
                </div>
                <p data-field="repairComparison"></p>
                <button type="button" data-field="repairDownload">下载本次结果</button>
                <button type="button" data-field="repairView">查看已保存版本</button>
            </div>
        </div>
    </dialog>`;
}

export function createReworkView({host,field,connection,busy,execute,show,download,scope}){
    const {document,URL}=host,f=name=>field('repair'+name);
    let current,operation,epoch=0,disposed=false;
    const message=text=>{f('Status').textContent=text;};
    function release(){
        epoch++;
        operation?.abort();
        for(const url of current?.urls??[])URL.revokeObjectURL(url);
        current=null;
        if(f('Download'))f('Download').onclick=null;
        f('Issues')?.replaceChildren();
        if(f('Canvas'))f('Canvas').width=1;
        if(f('Old'))for(const key of ['Old','New'])f(key).removeAttribute('src');
    }
    function close(){
        release();f('Dialog')?.close();
    }
    function lock(b){
        for(const el of f('Inputs').querySelectorAll('button,input,select,textarea'))el.disabled=b;
        f('Close').disabled=b;f('Stop').hidden=!b;
    }
    function chosen(){
        return current.entries.filter(e=>e.input.checked).map(e=>({...e.issue,suggestion:e.text.value.trim()}));
    }
    function calculate(){
        const {config,w,h}=current;
        return planRepair(config,chosen(),w,h,Number(f('Border').value),f('Full').checked);
    }
    function refresh(){
        if(!current||operation)return;
        const {w,h,thumb,config}=current;
        const canvas=f('Canvas'),ctx=canvas.getContext('2d');
        ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(thumb,0,0);
        const picked=chosen(),plan=picked.length?calculate():null,local=plan?.mode==='local';
        for(const e of current.entries)e.text.hidden=!e.input.checked;
        const consentScope=JSON.stringify([plan?.mode,plan?.boxes,plan?.todo]);
        if(current.consentScope!==consentScope)f('Consent').checked=false;
        current.consentScope=consentScope;
        f('ConsentRow').hidden=!plan||local;
        f('StrengthRow').hidden=!local||config.imageProtocol!=='nai';
        f('BorderRow').hidden=!plan||!plan.boxes.length;
        f('Start').disabled=!picked.length||picked.some(i=>!i.suggestion);
        f('Mode').textContent=!plan?'没有选中问题。':local?
            '局部修复 · '+picked.length+' 项 · 选区占 '+(plan.coverage*100).toFixed(1)+'%。红色以外保留原图。'+(config.imageProtocol==='nai'?'模型在边缘留出过渡区，合成只写入红色范围。':''):
            '整图返工 · '+plan.reason+'。按本张提示词重新生成，无法锁定其他区域。';
        if(local){
            ctx.fillStyle='rgba(238,40,75,.33)';ctx.strokeStyle='#d92544';ctx.lineWidth=2;
            const sx=canvas.width/w,sy=canvas.height/h;
            ctx.beginPath();
            for(const [l,t,r,b] of plan.boxes)ctx.rect(l*sx,t*sy,(r-l)*sx,(b-t)*sy);
            ctx.fill();ctx.stroke();
        }
        const translate=(config.imageProtocol==='nai'||config.imageProtocol==='comfy'&&config.comfyPromptMode==='tags')&&picked.some(i=>/[\u3400-\u9fff]/.test(i.suggestion));
        f('Cost').textContent=(translate?'进入审阅前先调用 1 次提示词 API 翻译要求。':'')+
            '最终确认后最多生成 1 张'+(f('Recheck').checked?'，保存后调用 1 次视觉 API 复查。':'，不复查。')+
            (local?'局部修复会提交原图和遮罩。':'')+'可能收费，不自动重试。';
        message('');
    }
    async function open(row,report,selected){
        if(operation||busy())throw Error('请等待当前操作结束。');
        if(!row.model||!row.id||!row.blob?.size)throw Error('缺少原图或模型记录。');
        const token=++epoch,owner=scope();
        if(row.scope&&row.scope!==owner)throw Error('请切换到这张图的原聊天后再返工。');
        const config=connection(row);
        const {w,h,thumb}=await withPixels(host,row.blob,(image,w,h)=>{
            const thumb=document.createElement('canvas'),scale=Math.min(1,850/Math.max(w,h));
            thumb.width=Math.max(1,Math.round(w*scale));thumb.height=Math.max(1,Math.round(h*scale));
            thumb.getContext('2d').drawImage(image,0,0,thumb.width,thumb.height);
            return {w,h,thumb};
        });
        if(disposed||epoch!==token||scope()!==owner||busy()||!selected())return;
        if(!report.issues.length)throw Error('报告没有列出可返工的问题。');
        const entries=[],root=f('Issues');root.replaceChildren();
        current={row,report,config,selected,owner,w,h,thumb,entries,urls:[]};
        f('Canvas').width=thumb.width;f('Canvas').height=thumb.height;
        f('Route').textContent=row.model+' · '+w+' × '+h;
        for(const issue of report.issues){
            const box=document.createElement('div'),label=document.createElement('label');
            const input=document.createElement('input'),text=document.createElement('textarea');
            box.className='studio-card';label.className='studio-check';input.type='checkbox';
            input.checked=issue.severity==='major'&&issue.origin!=='uncertain';
            const subject=subjects[issue.category]||'其他';
            const owner=Number.isInteger(issue.slot)?'人物 '+(issue.slot+1)+' · ':'';
            const origin={prompt:'提示词偏差',pixels:'成图偏差',uncertain:'依据待核对'}[issue.origin]||'';
            label.append(input,owner+(origin?origin+' · ':'')+(issue.severity==='major'?'重点':'细节')+' · '+subject+'　'+issue.description);
            text.rows=2;text.maxLength=1200;text.value=issue.suggestion;text.setAttribute('aria-label',subject+'修改要求');
            input.onchange=refresh;text.oninput=refresh;entries.push({issue,input,text});box.append(label,text);root.append(box);
        }
        f('Result').hidden=true;f('Inputs').hidden=false;
        f('Border').value='10';f('Strength').value='0.6';f('Full').checked=false;
        f('Recheck').checked=!!(config.visionModel&&config.visionBase&&config.visionKey);
        lock(false);
        f('Recheck').disabled=!f('Recheck').checked;refresh();
        f('Dialog').showModal();f('Scroll').scrollTop=0;
    }
    async function start(){
        if(!current||operation||busy()||current.saved)return;
        const state=current;
        if(!state.selected()){message('选择或报告已变化，请重新打开。');return;}
        if(!chosen().length||chosen().some(i=>!i.suggestion)){message('请勾选问题并填写每项修改要求。');return;}
        const plan=calculate();
        if(plan.todo.length>1200){message('本轮修改要求超过 1200 字，请精简或减少所选问题。');return;}
        if(plan.mode==='full'&&!f('Consent').checked){message('整图重画需先勾选同意，当前未提交。');return;}
        const controller=operation=new AbortController();
        const valid=()=>current===state&&!disposed&&state.owner===scope()&&f('Dialog').open;
        const progress=text=>{if(valid())message(text);};
        lock(true);state.fallback=null;
        f('Status').scrollIntoView({block:'center'});
        try{
            const result=await execute({...state,plan,strength:Number(f('Strength').value),recheck:f('Recheck').checked,
                valid,progress,signal:controller.signal,retain:blob=>{state.fallback=blob;}});
            if(!valid())return;
            state.saved=result.row;
            const summary=result.report?compareReport(result.row.rework,result.report):'';
            state.fallback=null;
            present(state,result.row.blob,summary);
            message(result.warning||'新版已保存，原图保留。'+(result.report?'本轮复查结束。':'本轮没有复查。'));
        }catch(e){
            if(!valid())return;
            if(state.fallback)present(state,state.fallback,'未保存，请先下载本轮回图。');
            const msg=e.code==='PROMPT_REVIEW_CANCELLED'?'已退出审阅，未提交生图。':controller.signal.aborted?'已停止等待。已提交的请求仍可能计费。':e.message;
            message(msg||'返工未完成，原图保留。');
        }finally{
            operation=null;
            if(valid()){
                lock(false);
                f('Recheck').disabled=!(state.config.visionModel&&state.config.visionBase&&state.config.visionKey);
                f('Status').scrollIntoView({block:'center'});
            }
        }
    }
    function present(state,blob,summary){
        f('Inputs').hidden=true;f('Result').hidden=false;
        f('Comparison').textContent=summary;f('View').hidden=!state.saved;
        for(const [name,picture] of [['Old',state.row.blob],['New',blob]]){
            const url=URL.createObjectURL(picture);state.urls.push(url);f(name).src=url;
        }
        f('Download').onclick=()=>download(blob,'AVS-rework.'+({'image/webp':'webp','image/jpeg':'jpg'}[blob.type]||'png'));
    }
    function bind(){
        f('Start').onclick=start;f('Close').onclick=close;
        f('Stop').onclick=()=>operation?.abort();
        for(const name of ['Border','Full','Recheck'])f(name).onchange=refresh;
        f('Dialog').addEventListener('cancel',e=>{e.preventDefault();if(operation)operation.abort();else close();});
        f('View').onclick=async()=>{
            const row=current?.saved;if(!row)return;
            try{await show(row);close();}catch(error){message('新版已保存，打开作品失败。'+error.message);}
        };
    }
    return {open,bind,close,dispose(){disposed=true;close();}};
}
