import {compareNames} from './illustration/director.js';
import {subjects,labels,reviewHeadline} from './illustration/art-inspection.js';
import {compareReport} from './illustration/rework.js';
import {reviewKey} from './illustration/review-session.js';
export {normalizeArtReview} from './illustration/art-inspection.js';

export function autoReviewMarkup(prefix){
    return `<label class="studio-check"><input type="checkbox" autocomplete="off" data-field="${prefix}ReviewAuto">自动检查本聊天新图</label>
    <p class="studio-note" data-field="${prefix}ReviewAutoState"></p>`;
}
export function artReviewMarkup(prefix){
    return `<details class="studio-card avs-inspect" data-field="${prefix}ReviewPanel">
        <summary data-field="${prefix}ReviewTitle">检查成图与局部返工</summary>
        <p class="studio-note">将本张成图和出图提示词发给视觉模型核对。若允许对照，还会发送短引文和可见档案摘录。全图调用 1 次，启用放大复核可能再调用 1 次。不会自动重画。</p>
        <button type="button" data-field="${prefix}Review">检查当前成图 · 不生图</button>
        ${prefix==='sample'?'':`<label class="studio-check"><input type="checkbox" autocomplete="off" data-field="${prefix}ReviewPrepare">本次检查后自动准备重点返工</label>`}
        <button type="button" hidden data-field="${prefix}ReviewStop">停止本张检查</button>
        <div class="studio-stack" data-field="${prefix}ReviewResult" role="status"></div>
        <p class="studio-note" data-field="${prefix}ReviewError" role="alert" hidden></p>
        ${prefix==='sample'?'':autoReviewMarkup(prefix)}
    </details>`;
}

export function bindAutoReview(field,prefix,session){
    const control=field(prefix+'ReviewAuto'),label=field(prefix+'ReviewAutoState');
    function sync(){
        const {enabled,count,notice}=session.info();
        control.checked=enabled;
        label.textContent=[notice,enabled?'已开启，切换聊天、修改视觉线路或关闭工坊后停止。':'默认关闭。开启后每张新图额外调用 1 次视觉 API，可能收费。',count?'检查中及等待共 '+count+' 张。':''].join('');
    }
    control.onchange=()=>session.toggle(control.checked);
    session.subscribe(sync);sync();
}

const basisNames={approved:'最终确认词',sent:'实际发送词',fallback:'早期方案，仅供参考',pixels:'仅看画面，缺少原提示词'};

export function createArtReview({document,field,prefix,getCurrent,session,edit,rework,busy}){
    let key='',epoch=0,last,receipt;
    const el=s=>field(prefix+'Review'+s);
    function item(parent,tag,text,cls=''){
        const node=document.createElement(tag);
        node.textContent=text;node.className=cls;parent.append(node);return node;
    }
    function button(parent,label,fn){
        const b=item(parent,'button',label);b.type='button';b.onclick=fn;return b;
    }
    function warn(message=''){
        el('Error').textContent=message;el('Error').hidden=!message;
    }
    async function withCurrent(action){
        const token=epoch;
        try{
            warn();
            const row=await getCurrent();
            if(epoch!==token)return;
            if(!key||reviewKey(row)!==key||!row?.blob?.size)throw Error('请先选中有原图的作品。');
            await action(row,()=>token===epoch);
        }catch(e){if(epoch===token)warn(e.message||'无法读取原图。');}
    }
    function prepare(row,report,valid){
        if(busy())throw Error('请等当前操作结束再返工。');
        return rework(row,report,()=>valid()&&session.state(key).report===report&&!session.state(key).pending);
    }
    function issueCard(root,issue){
        const card=item(root,'div','','studio-card avs-inspect-issue');
        item(card,'strong',(issue.severity==='major'?'重点检查':'细节建议')+' · '+(subjects[issue.category]||'其他'));
        item(card,'p',issue.description);
        item(card,'p',issue.suggestion,'studio-note');
        if(issue.region){
            const canvas=item(card,'canvas','问题位置');canvas.hidden=true;
            const view=button(card,'在原图上定位',()=>withCurrent(async(row,valid)=>{
                if(!canvas.hidden){canvas.hidden=true;view.textContent='在原图上定位';return;}
                const url=URL.createObjectURL(row.blob);
                try{
                    const img=document.createElement('img');img.src=url;await img.decode();
                    if(!valid()||!card.isConnected)return;
                    const scale=Math.min(1,960/Math.max(img.naturalWidth,img.naturalHeight));
                    const w=canvas.width=Math.max(1,Math.round(img.naturalWidth*scale)),h=canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
                    const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0,w,h);
                    const [l,t,r,b]=issue.region,box=[l*w/1000,t*h/1000,(r-l)*w/1000,(b-t)*h/1000];
                    for(const [color,ratio] of [['#ffffff',.011],['#d92544',.006]]){
                        ctx.lineWidth=Math.max(1,w*ratio);ctx.strokeStyle=color;ctx.strokeRect(...box);
                    }
                    canvas.hidden=false;view.textContent='收起定位图';
                }finally{URL.revokeObjectURL(url);}
            }));
        }
        if(prefix==='sample')return;
        button(card,issue.region?'带选区打开局部修图':'填写建议并手动涂选',()=>withCurrent(async row=>{
            if(busy())throw Error('请等当前操作结束再打开修图。');
            if(!row.model)throw Error('旧图缺少出图参数，可以查看建议和定位区域。');
            await edit(row,{instruction:issue.suggestion,region:issue.region});
        }));
    }
    function sync(){
        if(!el('Result'))return;
        const current=session.state(key);
        if(last===current)return;
        last=current;
        const {report,pending,active,loading,error,volatile}=current;
        const root=el('Result');root.replaceChildren();warn();
        const heading=pending?(active?'正在检查':'等待检查'):error?'检查未完成':report?reviewHeadline(report):'';
        el('Title').textContent=(prefix==='sample'?'视觉检查':'检查成图与局部返工')+(heading?' · '+heading:'');
        el('').disabled=!key||!!pending||!!loading;
        el('').textContent=report?'重新检查本张':'检查当前成图 · 不生图';
        el('Stop').hidden=!pending;
        if(loading)item(root,'p','正在读取本机报告…','studio-note');
        if(error)item(root,'p',error+' 原图不变。','studio-note');
        if(!report)return;
        const past=pending||error?'上次报告 · ':'';
        item(root,'strong',past+reviewHeadline(report));
        item(root,'p',[new Date(report.date).toLocaleString('zh-CN'),report.automatic?'自动':'手动',basisNames[report.basis],
            report.limited?'提示词有省略或隐藏':'',volatile?'仅本次可见':'本机报告'].filter(Boolean).join(' · '),'studio-note');
        if(receipt&&report.date>=receipt.checkedAt)item(root,'p',compareReport(receipt,report),'studio-note');
        if(report.summary)item(root,'p',report.summary);
        if(report.noStory)item(root,'p','这张图没有可核验的选幕或档案快照，本次只检查画面与可用提示词。','studio-note');
        for(const check of report.alignment??[]){
            item(root,'p',[compareNames[check.pair],labels[check.status],check.evidence].join(' · '),'studio-note');
        }
        if(report.alignment)item(root,'p','优先核对有原句或档案支持的偏差。模型推断的细节可取消勾选。','studio-note');
        if(rework&&prefix!=='sample'&&!pending&&report.issues.length){
            const repair=button(root,'按报告自动返工',()=>withCurrent((row,valid)=>prepare(row,report,valid)));
            repair.dataset.rework=prefix;repair.className='studio-primary';
            item(root,'p','可选多个问题。先审阅，再生成 1 张新版。','studio-note');
        }
        for(const issue of [...report.issues].sort((a,b)=>Number(b.severity==='major')-Number(a.severity==='major')))issueCard(root,issue);
        const more=item(root,'details','');
        item(more,'summary','逐项核对 · 已返回 '+report.checks.length+' / 8');
        for(const [id,name] of Object.entries(subjects)){
            const c=report.checks.find(c=>c.category===id);
            const line=item(more,'div','','avs-inspect-line');
            item(line,'strong',name+' · '+(c?labels[c.status]:'未返回'));
            if(c)item(line,'p',c.evidence,'studio-note');
        }
        if(!pending)button(root,'清除本张报告',()=>session.remove(key));
    }
    function select(row){
        const next=reviewKey(row);
        if(key===next)return;
        key=next;epoch++;last=null;
        receipt=row?.rework?.id===row?.id?row?.rework:undefined;
        if(el('Prepare'))el('Prepare').checked=false;
        if(!el('Result'))return;
        el('Panel').open=false;
        sync();
        if(key)void session.load(key);
    }
    function bind(){
        el('').onclick=()=>withCurrent(async(row,valid)=>{
            if(!el('Prepare')?.checked)return session.enqueue(row);
            el('Prepare').checked=false;
            const report=await session.inspect(row);
            if(valid()&&report.issues.some(i=>i.severity==='major'))await prepare(row,report,valid);
        });
        el('Stop').onclick=()=>session.cancel(key);
        if(prefix!=='sample')bindAutoReview(field,prefix,session);
        session.subscribe(sync);sync();
    }
    return {bind,select,invalidate(){select(null);}};
}
