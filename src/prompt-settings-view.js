import {PROMPT_CONTEXT_TASKS,PROMPT_MACROS,normalizePromptProfile,normalizePromptSources,normalizePromptSourceEntries,preparePromptContext,createPromptContextStore} from './prompt-context.js';

export function createPromptSettingsView(host,{store=createPromptContextStore(host),onChange=()=>{},status=()=>{}}={}){
    const {document}=host;let dialog,task='illustration',working,sourcePage=0;
    const el=(name,text)=>{const node=document.createElement(name);if(text!==undefined)node.textContent=text;return node;};
    const input=selector=>dialog.querySelector(selector);
    const option=(value,label)=>{const node=el('option',label);node.value=value;return node;};
    const note=text=>{const node=el('p',text);node.className='studio-note';return node;};
    const button=(text,run)=>{const node=el('button',text);node.type='button';node.onclick=()=>{try{run();}catch(error){show(error.message);}};return node;};
    const show=text=>{input('[data-context-status]').textContent=text;status(text);};
    function label(text,node){const row=el('label',text);row.append(node);return row;}
    function currentProfile(){
        const sampling={};
        for(const key of ['temperature','top_p','max_tokens','max_completion_tokens']){const raw=input('[data-context-sampling="'+key+'"]').value;if(raw.trim())sampling[key]=Number(raw);}
        return normalizePromptProfile({enabled:input('[data-context-enabled]').checked,messages:working.profiles[task]?.messages??[],sampling,
            stream:input('[data-context-stream]').checked,revision:working.profiles[task]?.revision??1});
    }
    function stash(){working.profiles[task]=currentProfile();}
    function renderMessages(){
        const list=input('[data-context-messages]');list.replaceChildren();
        const rows=working.profiles[task].messages;
        rows.forEach((row,index)=>{
            const card=el('section');card.className='studio-stack studio-card';
            const controls=el('div');controls.className='studio-row';
            const check=el('input');check.type='checkbox';check.checked=row.enabled;check.onchange=()=>{row.enabled=check.checked;};
            const role=el('select');for(const [value,name]of [['system','系统补充'],['user','用户消息'],['assistant','助手示例']])role.append(option(value,name));role.value=row.role;role.onchange=()=>{row.role=role.value;};
            controls.append(label('启用',check),role,button('上移',()=>{if(index>0){[rows[index-1],rows[index]]=[rows[index],rows[index-1]];renderMessages();}}),button('下移',()=>{if(index<rows.length-1){[rows[index+1],rows[index]]=[rows[index],rows[index+1]];renderMessages();}}),button('删除',()=>{rows.splice(index,1);renderMessages();}));
            const area=el('textarea');area.rows=4;area.value=row.content;area.maxLength=64000;area.setAttribute('aria-label','第'+(index+1)+'条预设消息');area.oninput=()=>{row.content=area.value;};
            card.append(controls,area);list.append(card);
        });
        if(!rows.length)list.append(note('还没有增补消息。不开启此项时，继续使用AVS现有任务模板。'));
    }
    function renderTask(){
        const profile=working.profiles[task]??normalizePromptProfile();working.profiles[task]=profile;
        input('[data-context-task]').value=task;input('[data-context-enabled]').checked=profile.enabled;input('[data-context-stream]').checked=profile.stream;
        for(const key of ['temperature','top_p','max_tokens','max_completion_tokens'])input('[data-context-sampling="'+key+'"]').value=profile.sampling[key]??'';
        renderMessages();
    }
    function renderSources(){
        const settings=working.sources,books=[...new Set(settings.entries.map(row=>row.book))];
        const bookList=input('[data-context-books]');bookList.replaceChildren();
        for(const book of books){const check=el('input');check.type='checkbox';check.checked=settings.selectedBooks.includes('*')||settings.selectedBooks.includes(book);check.onchange=()=>{settings.selectedBooks=settings.selectedBooks.filter(name=>name!=='*'&&name!==book);if(check.checked)settings.selectedBooks.push(book);};bookList.append(label(book,check));}
        input('[data-context-sources-enabled]').checked=settings.enabled;
        const filter=input('[data-context-source-filter]').value.toLocaleLowerCase();
        const rows=settings.entries.filter(row=>(row.title+' '+row.book+' '+row.keys.join(' ')).toLocaleLowerCase().includes(filter));
        sourcePage=Math.max(0,Math.min(sourcePage,Math.ceil(rows.length/30)-1));
        const list=input('[data-context-source-list]');list.replaceChildren();
        for(const row of rows.slice(sourcePage*30,sourcePage*30+30)){
            const key=row.book+'\n'+row.id,card=el('details');
            card.append(el('summary',row.title+' · '+row.book));
            const exclude=el('input');exclude.type='checkbox';exclude.checked=settings.excludedIds.includes(key)||settings.excludedIds.includes(row.id);
            exclude.onchange=()=>{settings.excludedIds=settings.excludedIds.filter(value=>value!==key&&value!==row.id);if(exclude.checked)settings.excludedIds.push(key);};
            const content=el('pre',row.content);content.style.whiteSpace='pre-wrap';content.style.overflowWrap='anywhere';
            card.append(label('排除这条',exclude),note(row.constant?'常驻条目':row.keys.length?'触发词：'+row.keys.join('、'):'没有触发词，不会自动采用'),content);list.append(card);
        }
        input('[data-context-page]').textContent=rows.length?'第'+(sourcePage+1)+'/'+Math.ceil(rows.length/30)+'页 · 共'+rows.length+'条':'尚未导入资料';
    }
    async function importSources(file){
        if(file.size>3*1024*1024)throw Error('资料文件超过3MB，请拆分导入。');
        const raw=JSON.parse(await file.text());const book=file.name.replace(/\.json$/i,'');
        const candidates=Array.isArray(raw)?raw:Array.isArray(raw.entries)?raw.entries:raw.entries&&typeof raw.entries==='object'?Object.values(raw.entries):null;
        if(!candidates)throw Error('未找到资料条目数组或世界书entries。');
        const incoming=normalizePromptSourceEntries(candidates.map(row=>({...row,book:row.book??book})));
        const current=new Map(working.sources.entries.map(row=>[row.book+'\n'+row.id,row]));
        for(const row of incoming)current.set(row.book+'\n'+row.id,row);
        const next=normalizePromptSources({...working.sources,entries:[...current.values()]});
        next.selectedBooks=[...new Set([...next.selectedBooks,...incoming.map(row=>row.book)])];working.sources=next;
        sourcePage=0;renderSources();show('已读入'+incoming.length+'条，尚未保存。先预览采用情况，再点击保存资料。');
    }
    function preview(){
        stash();const raw={selectedReply:input('[data-context-preview-text]').value,drawingBrief:{scene:input('[data-context-preview-brief]').value},optionalAppearance:[]};
        const result=preparePromptContext({taskPromptProfiles:working.profiles,promptSources:working.sources,
            promptMacroContext:{char:input('[data-context-char]').value,user:input('[data-context-user]').value}},task,JSON.stringify(raw));
        input('[data-context-preview]').value=JSON.stringify({task:PROMPT_CONTEXT_TASKS[task],extraMessages:result.messages,sampling:result.sampling,stream:result.stream,
            unsupportedMacros:result.receipt.unsupportedMacros,sourceDecisions:result.receipt.sources,taskInput:JSON.parse(result.content)},null,2);
        show(result.receipt.unsupportedMacros.length?'这些宏暂不支持，已原样显示：'+result.receipt.unsupportedMacros.join('、'):'预览已更新；这一步只在本机展开，不调用模型。');
    }
    function ensure(){
        if(dialog)return;working=store.read();dialog=el('dialog');dialog.className='studio-prompt-review studio-prompt-settings';dialog.setAttribute('aria-label','提示词任务设置');
        dialog.innerHTML='<header><div><h2>提示词任务设置</h2><p>按任务分开管理。这里不保存连接密钥。</p></div><button type="button" data-context-close aria-label="关闭">×</button></header><div class="studio-review-scroll studio-stack"><label>当前任务<select data-context-task></select></label><label class="studio-check"><input type="checkbox" data-context-enabled>使用这项任务的自定义消息</label><p class="studio-note">系统任务规范始终保留。增补消息按下方顺序发送，本轮要求与已选画师串保持优先。参考图任务只观察真实图片，不套用正文创作审美。</p><div data-context-messages class="studio-stack"></div><button type="button" data-context-add>添加一条消息</button><details><summary>可用宏与生成参数</summary><p data-context-macros class="studio-note"></p><div class="studio-grid"><label>温度（可选）<input type="number" min="0" max="2" step="0.1" data-context-sampling="temperature"></label><label>top_p（可选）<input type="number" min="0" max="1" step="0.05" data-context-sampling="top_p"></label><label>输出预算 max_tokens（可选）<input type="number" min="128" step="128" data-context-sampling="max_tokens"></label><label>输出预算 max_completion_tokens（可选）<input type="number" min="128" step="128" data-context-sampling="max_completion_tokens"></label></div><p class="studio-note">输出预算只选一种，留空沿用模型默认。具体上限以你的服务商说明为准。</p><label class="studio-check"><input type="checkbox" data-context-stream>使用流式文字响应</label></details><button type="button" class="studio-primary" data-context-save>保存当前任务</button><details><summary>参考资料与排除名单</summary><p class="studio-note">可导入世界书JSON。这里明确支持常驻和文字触发词，不冒充酒馆完整激活规则。资料只补充正文和档案，不覆盖本轮要求。</p><label class="studio-check"><input type="checkbox" data-context-sources-enabled>编写画面时采用已选资料</label><label>导入资料文件<input type="file" accept=".json,application/json" data-context-source-file></label><div data-context-books class="studio-stack"></div><label>搜索条目<input type="search" data-context-source-filter></label><div data-context-source-list class="studio-stack"></div><div class="studio-row"><button type="button" data-context-source-prev>上一页</button><span data-context-page></span><button type="button" data-context-source-next>下一页</button></div><button type="button" data-context-source-save>保存资料与排除名单</button></details><details><summary>本机预览与导入导出</summary><div class="studio-grid"><label>角色卡名<input data-context-char></label><label>玩家名<input data-context-user></label></div><label>用于预览的正文<textarea rows="3" data-context-preview-text></textarea></label><label>用于预览的本轮要求<textarea rows="2" data-context-preview-brief></textarea></label><button type="button" data-context-preview-run>预览增补消息和采用资料</button><textarea rows="12" readonly data-context-preview aria-label="任务设置预览"></textarea><p class="studio-note">这里预览你增补的消息与资料。完整实际请求仍可在工坊请求记录中查看；此处不会请求模型。</p><div class="studio-row"><button type="button" data-context-export>导出已保存设置</button><label>导入设置<input type="file" accept=".json,application/json" data-context-import></label></div></details></div><p class="studio-review-error" data-context-status role="status"></p><footer><button type="button" data-context-return>返回</button></footer>';
        document.body.append(dialog);
        const taskSelect=input('[data-context-task]');for(const [value,name]of Object.entries(PROMPT_CONTEXT_TASKS))taskSelect.append(option(value,name));
        const close=()=>{try{stash();}catch{}dialog.close();};input('[data-context-close]').onclick=input('[data-context-return]').onclick=close;dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
        taskSelect.onchange=()=>{try{stash();task=taskSelect.value;renderTask();}catch(error){taskSelect.value=task;show(error.message);}};
        input('[data-context-add]').onclick=()=>{try{stash();if(working.profiles[task].messages.length>=40)throw Error('每项任务最多40条消息。');working.profiles[task].messages.push({id:host.crypto?.randomUUID?.()??'message-'+Date.now()+'-'+Math.random().toString(16).slice(2),role:'system',enabled:true,content:''});renderMessages();}catch(error){show(error.message);}};
        input('[data-context-macros]').textContent=Object.entries(PROMPT_MACROS).map(([key,name])=>'{{'+key+'}}：'+name).join('；')+'。其它宏保留原样，并在预览中说明。';
        input('[data-context-save]').onclick=()=>{try{stash();const saved=store.saveProfile(task,working.profiles[task]);onChange(store.connectionSettings());show(saved?'当前任务设置已保存。':'当前设置还没存好，请保持窗口后重试。');}catch(error){show(error.message);}};
        input('[data-context-sources-enabled]').onchange=()=>{working.sources.enabled=input('[data-context-sources-enabled]').checked;};
        input('[data-context-source-file]').onchange=async event=>{try{const file=event.target.files?.[0];if(file)await importSources(file);}catch(error){show('资料未导入：'+error.message);}finally{event.target.value='';}};
        input('[data-context-source-filter]').oninput=()=>{sourcePage=0;renderSources();};
        input('[data-context-source-prev]').onclick=()=>{sourcePage--;renderSources();};input('[data-context-source-next]').onclick=()=>{sourcePage++;renderSources();};
        input('[data-context-source-save]').onclick=()=>{try{const saved=store.saveSources(working.sources);onChange(store.connectionSettings());show(saved?'资料与排除名单已保存。':'资料还没存好，请保持窗口后重试。');}catch(error){show(error.message);}};
        input('[data-context-preview-run]').onclick=()=>{try{preview();}catch(error){show(error.message);}};
        input('[data-context-export]').onclick=()=>{const blob=new Blob([JSON.stringify(store.export(),null,2)],{type:'application/json'}),url=host.URL.createObjectURL(blob),link=el('a');link.href=url;link.download='AVS_Prompt_Task_Settings.json';link.click();host.setTimeout(()=>host.URL.revokeObjectURL(url),1000);};
        input('[data-context-import]').onchange=async event=>{try{const file=event.target.files?.[0];if(!file)return;if(file.size>3*1024*1024)throw Error('设置文件超过3MB。');store.import(JSON.parse(await file.text()));working=store.read();renderTask();renderSources();onChange(store.connectionSettings());show('任务设置已导入，连接密钥未改动。');}catch(error){show('设置未导入：'+error.message);}finally{event.target.value='';}};
    }
    return {store,open(selected='illustration'){ensure();if(dialog.open){dialog.focus();return;}task=Object.hasOwn(PROMPT_CONTEXT_TASKS,selected)?selected:'illustration';renderTask();renderSources();dialog.showModal();},
        connectionSettings:()=>store.connectionSettings(),dispose(){dialog?.remove();dialog=undefined;}};
}
