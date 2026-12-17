import {classify,families,others} from './endfield-routes.js';
import {sha256,tagRound,indexFor,roundList,scoreboard,missing,decision,cellText,exportRound} from './acceptance.js';
import {trialStore} from './nai-trial-save.js';
import {prepareEndfield,sendEndfield,exportEndfield,labels,assessment,markTotal,scoreNote} from './endfield.js';
import {endfieldCases,rubric} from './endfield-cases.js';

export function endfieldMarkup(){
    return '<details class="studio-card avs-ef" data-field="efBox"><summary>终末地 · 立绘还原测试</summary>'+
        '<div class="studio-stack"><p class="studio-note">当前线路每人 1 张，不发原画、聊天或角色档案。默认沿用《碧蓝航线》立绘画法。NovelAI 用当前画师串，ComfyUI 提交工作流副本。确认后可能计费。</p>'+
        '<details class="ef-board" data-field="efBoard"><summary>多模型验收 · 三人首图</summary>'+
        '<div class="studio-stack"><p class="studio-note">同一轮按线路保留每位角色的首张回图。先在「设置」切换线路，这里只补当前线路。可随时导出，不要求先打分。</p>'+
        '<label>验收轮次<select data-field="efRound" data-lock></select></label>'+
        '<label data-field="efAliasRow" hidden>兼容线路的实际模型<select data-field="efAlias" data-lock><option value="">请选择</option>'+
        others.map(f=>'<option value="'+f+'">'+families[f]+'</option>').join('')+'</select></label>'+
        '<p class="studio-note" data-field="efLine"></p><label>本次补测范围<select data-field="efTarget" data-lock><option value="all">三人未完成项 · 最多 3 张</option>'+
        endfieldCases.map(c=>'<option value="'+c.file+'">只测'+c.name+'</option>').join('')+'</select></label>'+
        '<button type="button" data-field="efFill" data-lock>审阅当前线路缺项</button>'+
        '<p class="studio-note" data-field="efProgress" aria-live="polite"></p>'+
        '<button type="button" data-field="efExportRound" data-lock>导出本轮验收 ZIP</button>'+
        '<p class="studio-note">含原始回图、所选型号、人工评分和固定测试词。NovelAI 与工作流只列提示词校验值。分享前请检查图片附带的信息。</p>'+
        '<label>同一角色横向对照<select data-field="efCompare" data-lock><option value="">仅看进度</option>'+
        endfieldCases.map(c=>'<option value="'+c.file+'">'+c.name+'</option>').join('')+'</select></label>'+
        '<div class="studio-stack" data-field="efGrid"></div>'+
        '<p class="studio-note">点已回图的角色可看图评分。受理未知、服务异常或回图不可读时，请先核对服务商记录，避免重复扣费。需要整轮重测可选新一轮，旧记录保留。</p></div></details>'+
        '<label>单独试画 · 不计入验收 · 测试角色<select data-field="efWho" data-lock>'+endfieldCases.map(c=>'<option value="'+c.file+'">'+c.name+' · 1 张</option>').join('')+
        '<option value="all">全部三人 · 3 张</option></select></label>'+
        '<p class="studio-note" data-field="efRoute"></p><button data-field="efStart" data-lock type="button">审阅请求</button>'+
        '<button data-field="efStop" hidden type="button">停止等待及后续请求</button>'+
        '<p data-field="efInfo" role="status" aria-live="polite" class="studio-note"></p>'+
        '<label>本机测试记录<select data-field="efHistory" data-lock></select></label>'+
        '<div data-field="efActions" class="studio-stack" hidden><button type="button" data-field="efExport" data-lock>导出本组 ZIP · 可不打分</button>'+
        '<p class="studio-note">包含原始回图、测试提示词、所选型号和评分。未附密钥、服务地址或聊天。分享前请核对图片。</p>'+
        '<p data-field="efSummary" class="studio-note"></p><div class="studio-stack" data-field="efCards"></div>'+
        '<button type="button" data-lock data-field="efRemove">删除本组本机记录</button></div>'+
        '<p class="studio-note">参考图来自 Endfield Talos Wiki 收录的三张干员默认立绘。图片版权归原权利方所有。缩略图仅在本机用于对照。</p></div></details>';
}

export function bindEndfield({host,inspectSample,version,field,read,run,stage,review,generate,download,valid,scope,cancel,confirm}){
    const box=field('efBox');
    if(!box)return;
    const doc=host.document;
    const store=trialStore(host,'avs-endfield-benchmark-v1',indexFor);
    const cache=new Map(),urls=[];
    const info=t=>{field('efInfo').textContent=t;};
    const el=(tag,text)=>{const a=doc.createElement(tag);if(text)a.textContent=text;return a;};
    const clearImages=()=>{while(urls.length)host.URL.revokeObjectURL(urls.pop());};
    let current,history=[],running=false,disposed=false,revision=0;
    let round=0,viewToken=0,aliasFor='';
    const previews=[];
    const clearPreviews=()=>{viewToken++;while(previews.length)host.URL.revokeObjectURL(previews.pop());};
    const loadReport=id=>cache.get(id)||store.read(id);
    const count=()=>field('efWho').value==='all'?3:1;
    function describe(){
        if(disposed||!box.open)return;
        let model='先在「设置」选择生图线路',family='',alias=false;
        try{
            const c=read();
            model=c.imageModel+' · '+c.imageProtocol;family=classify(c);
            alias=!family&&c.imageProtocol==='openai';
            const key=JSON.stringify([c.imageBase,c.imageModel,c.imageProtocol,c.openaiReferenceMode]);
            if(aliasFor!==key){aliasFor=key;field('efAlias').value='';}
        }catch{}
        field('efAliasRow').hidden=!alias;
        field('efLine').textContent=(families[family]||'当前线路')+' · '+model+'。'+(family==='comfy'?'使用单图 1024 方图工作流副本。':family?.startsWith('nai')?'画师串保留，固定 1024 方图、28 步和测试种子。':'只发送固定文字。');
        field('efRoute').textContent=model+'。可能计费，确认前不提交。失败不重试。';
        field('efStart').textContent='审阅 '+count()+' 个生图请求';
    }
    function drawBoard(){
        clearPreviews();
        const menu=field('efRound'),rounds=roundList(history,version),next=(rounds[0]||0)+1;
        if(!round||(!rounds.includes(round)&&round!==next))round=rounds[0]||1;
        menu.replaceChildren();
        for(const n of [...rounds,next]){
            const opt=el('option',(n===next?'新一轮 · ':'')+'第 '+n+' 轮');
            opt.value=String(n);menu.append(opt);
        }
        menu.value=String(round);
        const board=scoreboard(history,version,round);
        const summary=s=>'回图 '+s.received+'/'+s.total+'，有效评分 '+s.graded+'，异常 '+s.flagged+'，'+decision(s);
        field('efProgress').textContent='其它模型 · '+summary(board.other)+'。全组 · '+summary(board.all)+'。每人均须达到 90 分。';
        const grid=field('efGrid'),target=field('efCompare').value,token=viewToken;
        grid.replaceChildren();
        if(!field('efBoard').open||!box.open)return;
        const jobs=[];
        for(const g of board.routes){
            const section=el('section'),head=el('strong',families[g.family]+(g.model?' · '+g.model:'')+(g.manualFamily?' · 手动归类':''));
            section.className='ef-track';section.append(head);
            if(g.model)section.append(el('small',g.protocol+' / '+g.transport+' · '+g.geometry+' · '+decision(g.summary)));
            const list=el('div');list.className='ef-tiles';section.append(list);
            if(g.summary.groups.length){
                const d=el('details');
                const mean=g.summary.mean;
                d.append(el('summary','已评 '+g.summary.graded+' 张 · 查看七项得分'+(mean===null?'':' · 均分 '+mean)));
                for(const v of g.summary.groups)d.append(el('p',v.name+'　'+v.earned+' / '+v.possible));
                section.append(d);
            }
            for(const row of g.rows){
                if(target&&target!==row.id)continue;
                const link=!!row.record,cell=el(link?'button':'span');
                cell.append(el('span',row.name),el('span',cellText(row)));
                if(link){
                    cell.type='button';cell.dataset.lock='';cell.dataset.roleId=row.id;
                    cell.onclick=async()=>{
                        if(running)return;
                        field('efCompare').value='';
                        await openRecord(row.record);
                        if(current?.id!==row.record)return;
                        const card=field('efCards').children[[...current.rows].findIndex(v=>v.id===row.id)];
                        if(card){card.querySelector('details')?.setAttribute('open','');card.scrollIntoView({block:'start'});}
                    };
                    if(target&&row.status==='received')jobs.push(async()=>{
                        const r=await loadReport(row.record);
                        if(disposed||token!==viewToken)return;
                        const blob=r?.rows.find(t=>t.id===target)?.blob;
                        if(blob){const img=el('img');img.loading='lazy';img.alt=row.name+' · '+families[g.family];
                            img.src=host.URL.createObjectURL(blob);previews.push(img.src);cell.prepend(img);}
                    });
                }
                list.append(cell);
            }
            if(g.excluded)section.append(el('small','其它线路记录未合并，请另开一轮。'));
            grid.append(section);
        }
        void (async()=>{for(const job of jobs){if(disposed||token!==viewToken)return;await job();}})().catch(()=>info('对照图读取失败，请重新展开验收。'));
    }
    function select(){
        const menu=field('efHistory');
        menu.replaceChildren();
        if(!history.length)menu.append(el('option','暂无记录'));
        for(const r of history){
            const option=el('option',(r.round?'第 '+r.round+' 轮 · ':'')+new Date(r.date).toLocaleString()+' · '+r.model+' · '+(r.total===3?'三人':r.label)+' '+r.count+'/'+r.total);
            option.value=r.id;menu.append(option);
        }
        if(current)menu.value=current.id;
    }
    let pending=Promise.resolve();
    function persist(report){
        const snapshot=structuredClone(report);
        cache.set(snapshot.id,snapshot);
        history=[indexFor(snapshot),...history.filter(h=>h.id!==snapshot.id)].sort((a,b)=>b.date-a.date);
        pending=pending.then(async()=>{
            try{await store.put(snapshot);if(cache.get(snapshot.id)===snapshot)cache.delete(snapshot.id);return true;}
            catch{info('本机存储不可用。请在刷新前导出 ZIP。');return false;}
        });
        if(!running)drawBoard();
        return pending;
    }
    function showSummary(){
        const a=assessment(current.rows);
        const single=current.rows.length<3;
        field('efSummary').textContent='R'+current.version+' · '+current.model+' · '+current.protocol+' · '+current.geometry+' · '+
            (a.passed===null?'可展开人工评分，满 90 分通过。':('本组均分 '+a.mean+'，'+(single?'仅为本次所选角色评分。':a.passed?'本组三人均达 90 分。':'有角色低于 90 分。')))+scoreNote(current.rows);
    }
    function draw(){
        clearImages();select();drawBoard();
        const cards=field('efCards');cards.replaceChildren();
        field('efActions').hidden=!current;
        if(!current)return;
        showSummary();
        for(const r of current.rows){
            const c=endfieldCases.find(x=>x.file===r.id);
            const card=el('section');card.className='ef-result';
            const state=r.status==='received'?r.width+' × '+r.height+(Math.abs(r.width/r.height-1)>.02?' · 非方图':''):labels[r.status]+(r.http?' HTTP '+r.http:'');
            card.append(el('h4',c.name+' · '+state));
            const origin=el('a','查看原始立绘 ↗');origin.href=c.reference;origin.target='_blank';origin.rel='noopener noreferrer';
            if(r.blob){
                const local=host.URL.createObjectURL(r.blob);urls.push(local);
                const ref=new URL('../../assets/endfield/'+c.file+'.png',import.meta.url).href;
                const pair=el('div');pair.className='ef-split';
                const a=el('img'),b=el('img');
                a.alt='原画';b.alt='模型回图';a.src=ref;b.src=local;pair.append(a,b);
                const mode=el('div');mode.className='ef-mode';
                for(const [i,label] of ['并排','原画','回图'].entries()){
                    const button=el('button',label);button.type='button';button.setAttribute('aria-pressed',String(i===0));
                    button.onclick=()=>{a.hidden=i===2;b.hidden=i===1;pair.className=i?'ef-single':'ef-split';
                        for(const item of mode.children)item.setAttribute('aria-pressed',String(item===button));};
                    mode.append(button);
                }
                card.append(mode,pair);
                inspectSample?.(card,'endfield',current,r.id,c.name+' · '+current.model,r.blob,{base:r.prompt});
                const rate=el('details'),summary=el('summary');
                const update=()=>{const s=markTotal(r.marks);summary.textContent=s===null?'人工评分 · '+r.marks.filter(x=>x!==null).length+'/20':s+' 分 · '+(s>=90?'通过':'未通过');};
                update();rate.append(summary,el('p','每项选符合、部分或不符。未评不计零分。'));
                for(const [i,check] of c.checks.entries()){
                    const label=el('label',(i+1)+'. '+check),sel=el('select');
                    for(const [key,t] of [['','待评'],['5','符合 5'],['2.5','部分 2.5'],['0','不符 0']]){
                        const option=el('option',t);option.value=key;sel.append(option);
                    }
                    sel.dataset.lock='';sel.value=String(r.marks[i]??'');
                    sel.onchange=()=>{
                        if(running||!current?.rows.includes(r))return;
                        r.marks[i]=sel.value===''?null:Number(sel.value);
                        update();showSummary();void persist(current);
                    };
                    label.append(sel);rate.append(label);
                }
                card.append(rate);
            }
            card.append(origin);cards.append(card);
        }
    }
    async function openRecord(id){
        const token=++revision;
        try{
            const x=id?(cache.get(id)||await store.read(id)):null;
            if(!disposed&&!running&&token===revision){current=x;draw();}
        }catch{info('本机记录读取失败。');}
    }
    async function refresh(){
        if(running||disposed)return;
        describe();const token=++revision;
        try{
            await pending;
            const list=await store.list();
            if(token!==revision||running||disposed)return;
            history=[...list.filter(x=>!cache.has(x.id)),...[...cache.values()].map(indexFor)].sort((a,b)=>b.date-a.date);
        }catch{info('无法读取本机记录。出图后请立即导出 ZIP。');}
        if(token===revision&&!running&&!disposed)await openRecord(history.some(h=>h.id===current?.id)?current.id:history[0]?.id);
    }
    const close=()=>{revision++;clearImages();clearPreviews();if(running)cancel();};
    box.ontoggle=()=>{if(box.open)void refresh();else if(!running)close();};
    field('efWho').onchange=describe;
    field('efHistory').onchange=()=>void openRecord(field('efHistory').value);
    field('efRound').onchange=()=>{round=Number(field('efRound').value);drawBoard();};
    field('efCompare').onchange=drawBoard;
    field('efBoard').ontoggle=()=>{if(field('efBoard').open)describe();drawBoard();};
    const syncHistory=async()=>{
        await pending;
        const list=await store.list();
        history=[...list.filter(x=>!cache.has(x.id)),...[...cache.values()].map(indexFor)].sort((a,b)=>b.date-a.date);
    };
    field('efExportRound').onclick=()=>run(async()=>{
        try{await syncHistory();}catch{if(!cache.size)throw Error('无法核对历史记录，本轮未导出。');}
        const n=round;
        if(!roundList(history,version).includes(n))throw Error('本轮还没有验收记录。');
        stage('核对本轮图片与评分');
        const zip=await exportRound(history,version,n,loadReport);
        if(!disposed)download(zip,'AVS_Endfield_R'+version+'_Round'+n+'.zip');
    });
    const start=async(signal,fill)=>{
        if(running||disposed)return;
        running=true;revision++;const origin=scope();
        let report;
        try{
            const c=read(),lineSnapshot=v=>JSON.stringify([v.imageProtocol,v.imageModel,v.imageBase,v.imageKey,v.openaiReferenceMode,v.geminiTransport,
                v.imageProtocol==='nai'?v.artistString:null,v.imageProtocol==='comfy'?v.comfyWorkflow:null,v.comfyPromptMode,v.naiModel,
                v.otherSize,v.otherQuality,v[v.imageProtocol+'Resolution'],v[v.imageProtocol+'Quality']]),original=lineSnapshot(c);
            const same=()=>{
                if(disposed||!valid()||scope()!==origin)return false;
                try{const next=read();return original===lineSnapshot(next);}catch{return false;}
            };
            const id=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);
            let batch;
            if(fill){
                try{await syncHistory();}catch{throw Error('无法核对本机历史，暂停补测，避免重复提交。');}
                const n=round||1,alias=field('efAlias').value,target=field('efTarget').value;
                const full=prepareEndfield(c,'all',version,id);
                await tagRound(full,n,alias);
                const ids=missing(scoreboard(history,version,n),full.report).filter(x=>target==='all'||target===x);
                if(!ids.length){info('没有可直接补测的缺项。已返回的图片可继续评分，异常项请先核对服务商记录。');return;}
                batch=prepareEndfield(c,ids,version,id);
                await tagRound(batch,n,alias);
                if(batch.report.line!==full.report.line)throw Error('配置已变化，未提交。');
            }else batch=prepareEndfield(c,field('efWho').value,version,id);
            info('等待审阅。取消不会发送请求。');
            await review(batch.entries,signal,'终末地 · 确认 '+batch.entries.length+' 张',same);
            signal.throwIfAborted();
            if(!same())throw Error('线路已改变，请重新打开测试。');
            if(fill){
                await syncHistory();
                const ids=missing(scoreboard(history,version,batch.report.round),batch.report);
                if(batch.report.rows.some(x=>!ids.includes(x.id)))throw Error('已有新记录，未重复提交。');
            }
            field('efStop').hidden=false;report=batch.report;
            const inspect=async blob=>{
                const img=el('img'),url=host.URL.createObjectURL(blob);
                try{img.src=url;await img.decode();return {width:img.naturalWidth,height:img.naturalHeight,sha256:fill?await sha256(blob):undefined};}
                finally{host.URL.revokeObjectURL(url);}
            };
            await sendEndfield({batch,generate,valid:same,signal,inspect,stage,save:persist});
            info('已收到 '+report.rows.length+' 张。'+(cache.has(id)?'未能写入本机，请立即导出 ZIP。':'已保存到本机，可直接导出 ZIP。'));
        }catch(error){
            info(report?'本组已停止，保留已返回图片。已发出的请求仍可能计费。':'没有提交生图请求。'+error.message);
            throw error;
        }finally{
            running=false;field('efStop').hidden=true;
            if(report)current=report;
            if(!disposed&&valid())draw();
        }
    };
    field('efStart').onclick=()=>run(signal=>start(signal,false));
    field('efFill').onclick=()=>run(signal=>{
        if(!host.navigator?.locks?.request)return start(signal,true);
        return host.navigator.locks.request('avs-endfield-acceptance',{ifAvailable:true},lock=>{
            if(!lock)throw Error('已有窗口在补测，请等待本轮结束。');
            return start(signal,true);
        });
    });
    field('efStop').onclick=()=>{if(running)cancel();};
    field('efExport').onclick=()=>run(async()=>{
        const record=current;if(!record||running)return;
        const zip=await exportEndfield(record);
        if(!disposed)download(zip,'AVS_Endfield_'+record.id+'.zip');
    });
    field('efRemove').onclick=async()=>{
        const r=current;if(!r||running||!await confirm((r.round?'删除后本轮也会失去这些首图，补测可能再次计费。':'')+'删除本机这组测试和评分？已下载的 ZIP 保留。')||disposed||running||current!==r)return;
        await pending;
        try{await store.remove(r.id);}catch{if(!cache.has(r.id)){info('删除失败，已保留当前记录。');return;}}
        cache.delete(r.id);history=history.filter(h=>h.id!==r.id);info('已删除本组。');await openRecord(history[0]?.id);
    };
    return {close,describe,refresh,dispose(){disposed=true;close();pending.finally(()=>store.close());}};
}
