import {LOCAL_SHARE_LIMITS as limits} from './local-share-attachments.js';
import {localShareSaveExamples,prepareLocalShareFiles,verifyLocalShareExamples} from './local-share-image-view.js';
import {bindLocalShareExport,localShareExportMarkup} from './local-share-export.js';

export function localShareMarkup(){
    return `<details class="studio-stack" data-field="localShare"><summary>本机共享服务（可选）</summary>
    <label>本机服务地址<input data-field="localShareUrl" placeholder="http://127.0.0.1:39387" inputmode="url"></label>
    <label>本机服务口令<input data-field="localShareToken" type="password" autocomplete="off" maxlength="200"></label>
    <div class="studio-row"><button type="button" data-field="localShareRead">连接／刷新</button><button type="button" data-field="localShareDisconnect">断开</button></div>
    <label class="studio-check"><input data-field="localShareSpoilers" type="checkbox">显示剧透</label>
    <label class="studio-check"><input data-field="localShareFavorites" type="checkbox">仅我的收藏</label>
    <label>筛选标题、作者或标签<input data-field="localShareFilter" maxlength="120"></label>
    <label>屏蔽作者<input data-field="localShareBlockedAuthors" maxlength="500" placeholder="逗号分隔"></label>
    <label>屏蔽标签<input data-field="localShareBlockedTags" maxlength="500" placeholder="逗号分隔"></label>
    <button type="button" data-field="localShareApplyFilters">应用筛选</button>
    <div data-field="localShareRows" class="studio-stack"></div>
    <div class="studio-row"><button type="button" data-field="localSharePrev">上一页</button><button type="button" data-field="localShareNext">下一页</button></div>
    <label>分享标题<input data-field="localShareTitle" maxlength="120"></label>
    <label>分享正文<textarea data-field="localShareText" rows="4" maxlength="8000"></textarea></label>
    <label>标签（逗号分隔）<input data-field="localShareTags" maxlength="395"></label>
    <label class="studio-check"><input data-field="localShareDraftSpoiler" type="checkbox">这条内容含剧透</label>
    <label>本次版本说明<textarea data-field="localShareVersionNote" rows="2" maxlength="${limits.note}"></textarea></label>
    <label>选择本机例图<input data-field="localShareFiles" type="file" accept="image/png,image/jpeg,image/webp" multiple></label>
    <p class="studio-note">最多 6 张，单张 2 MiB，总计 8 MiB，各边最多 2048 像素。只提交预览中的 PNG 画面及所列文件名。</p>
    <div class="studio-stack" data-field="localShareExamples"></div>
    <label class="studio-check" data-field="localShareRightsBox" hidden><input data-field="localShareRights" type="checkbox">我确认可分享本次选择的这些例图</label>
    <div class="studio-row"><button type="button" data-field="localSharePreview">预览提交</button><button type="button" data-field="localShareReset">新建草稿</button></div>
    <button type="button" data-field="localShareReloadRevision" hidden>核对最新修订并保留草稿</button>
    <section class="studio-stack" data-field="localShareReview" hidden><pre class="studio-prompt-view" data-field="localSharePreviewText"></pre>
    <div class="studio-stack" data-field="localSharePreviewExamples"></div>
    <div class="studio-row"><button type="button" data-field="localShareSend">确认发布／更新</button><button type="button" data-field="localShareCancel">返回草稿</button></div></section>
    ${localShareExportMarkup()}
    <p class="studio-note" role="status" data-field="localShareStatus"></p></details>`;
}

export function localShareClient(fetcher,address,token,signal){
    let url;
    try{url=new URL(address);}
    catch{throw Error('请输入本机共享服务地址。');}
    if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||!url.port||url.username||url.password||url.pathname!=='/'||url.search||url.hash)
        throw Error('只接受 http://127.0.0.1:端口 的本机地址。');
    if(!/^[\x21-\x7e]{32,200}$/.test(token))throw Error('请填写本机共享服务口令。');
    return async(path,{method='GET',body,revision}={})=>{
        const headers={Authorization:'Bearer '+token};
        if(body!==undefined)headers['Content-Type']='application/json';
        if(revision!==undefined)headers['If-Match']='"'+revision+'"';
        const response=await fetcher(url.origin+'/v1/posts'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),
            signal,credentials:'omit',cache:'no-store',redirect:'error'});
        const data=await response.json();
        if(!response.ok)throw Object.assign(Error(data.error??'本机共享不可用。'),{status:response.status});
        return data;
    };
}

export function bindLocalShare(host,field,confirm,download){
    if(!field('localShare')?.addEventListener)return {disconnect(){}};
    const get=name=>field('localShare'+name),status=value=>{get('Status').textContent=value;};
    const element=tag=>host.document.createElement(tag);
    const textFields=['Title','Text','Tags','VersionNote'];
    let connection,rows=[],editing,review,controller,offset=0,next=null,busy=false,writing=false;
    let examples=[],change=0,conflict=false,dirty=false;
    const exportView=bindLocalShareExport(host,field,{download,status,run});
    function syncControls(){
        get('Preview').disabled=busy||!connection;
        get('Files').disabled=busy||!connection;
        get('Send').disabled=busy||!review;
        get('Reset').disabled=writing;
        get('ReloadRevision').hidden=!conflict;
        get('ReloadRevision').disabled=busy||!connection;
        for(const key of [...textFields,'DraftSpoiler','Rights'])get(key).disabled=writing;
    }
    function invalidate(){
        review=undefined;get('Review').hidden=true;
        get('PreviewExamples').replaceChildren();
        get('PreviewText').textContent='';
        syncControls();
    }
    function changeDraft(){change++;dirty=true;invalidate();}
    function reset(){
        editing=undefined;examples=[];conflict=false;dirty=false;change++;
        for(const key of textFields)get(key).value='';
        for(const key of ['DraftSpoiler','Rights'])get(key).checked=false;
        get('Files').value='';
        paintExamples();invalidate();
    }
    function disconnect(){
        connection=undefined;controller?.abort();controller=undefined;get('Token').value='';rows=[];offset=0;next=null;
        exportView.close();
        reset();paint();status('本机共享已断开。');
    }
    async function run(action){
        if(busy)return;
        busy=true;syncControls();
        try{await action();}
        catch(error){if(error.name!=='AbortError')status(error.message);}
        finally{busy=false;syncControls();}
    }
    const query=()=>'?'+new URLSearchParams({offset,spoilers:get('Spoilers').checked?'1':'0',favorites:get('Favorites').checked?'1':'0',
        q:get('Filter').value,blockedAuthors:get('BlockedAuthors').value,blockedTags:get('BlockedTags').value});
    function readable(){
        if(!connection)throw Error('请先连接本机共享。');
        const client=connection,params=query();
        return {client,query:params,isCurrent:()=>client===connection&&params===query()};
    }
    async function detail(row,scope){
        const value=await scope.client('/'+row.id+scope.query);
        if(!scope.isCurrent())return;
        if(value.id!==row.id)throw Error('服务返回的帖子编号不一致。');
        return value;
    }
    function makeButton(label,action){
        const button=element('button');button.type='button';button.textContent=label;button.onclick=action;
        return button;
    }
    function picture(item,index,editable=false){
        const box=element('section');box.className='studio-stack';
        const image=element('img'),description=element('p'),digest=element('p');
        image.alt='例图 '+(index+1)+' · '+item.name;
        image.style.width='120px';image.style.maxWidth='100%';image.style.maxHeight='112px';image.style.objectFit='contain';
        image.src='data:image/png;base64,'+item.data;
        description.className=digest.className='studio-note';
        description.textContent=(index+1)+' · '+item.source+'：'+item.name+' · '+item.width+'×'+item.height+' · '+item.bytes+' B';
        digest.textContent='SHA-256 '+item.sha256;digest.style.overflowWrap='anywhere';
        box.append(image,description,digest);
        if(editable){
            box.dataset.shareDraftSha=item.sha256;
            const row=element('div');row.className='studio-row';
            const move=step=>{
                if(busy)return;
                const moved=[...examples];[moved[index],moved[index+step]]=[moved[index+step],moved[index]];
                examples=moved;changeDraft();paintExamples();
            };
            const up=makeButton('上移',()=>move(-1)),down=makeButton('下移',()=>move(1));
            up.disabled=index===0;down.disabled=index===examples.length-1;
            const remove=makeButton('移除',()=>{
                if(busy)return;
                examples=examples.filter(value=>value.sha256!==item.sha256);
                changeDraft();paintExamples();
            });
            row.append(up,down,remove);box.append(row);
        }
        return box;
    }
    function paintExamples(){
        get('Examples').replaceChildren(...examples.map((item,index)=>picture(item,index,true)));
        get('RightsBox').hidden=!examples.some(item=>item.source==='本机选择');
    }
    async function edit(row){
        const scope=readable();
        if(dirty&&!await confirm('载入服务器提交版会替换当前表单和例图。',{title:'切换共享草稿',accept:'载入提交版'}))return;
        const ticket=change,value=await detail(row,scope);
        if(!value||!scope.isCurrent()||ticket!==change)return;
        if(!value.canEdit)return status('当前账号没有编辑这条帖子的权限。');
        const loaded=await verifyLocalShareExamples(host,value.attachments??[]);
        if(!scope.isCurrent()||ticket!==change)return;
        reset();editing=value;examples=loaded;
        get('Title').value=value.title;get('Text').value=value.text;get('Tags').value=value.tags.join('、');
        get('DraftSpoiler').checked=value.spoiler;get('VersionNote').value=value.versionNote??'';
        paintExamples();get('Title').focus();status('已打开本机提交版 '+value.revision+'。');
    }
    function paint(){
        const nodes=rows.map(row=>{
            const card=element('section');
            card.className='studio-stack';card.dataset.sharePostId=row.id;
            const title=element('strong'),description=element('pre'),details=element('p'),controls=element('div'),images=element('div');
            controls.className='studio-row';images.className='studio-stack';details.className='studio-note';
            title.textContent=row.title+' · '+row.author+' · 版本 '+row.revision+(row.spoiler?' · 剧透':'');
            description.className='studio-prompt-view';description.textContent=row.text;
            const count=row.attachments?.length??0;
            details.textContent=(row.versionNote?'版本说明：'+row.versionNote+' · ':'')+count+' 张例图';
            const button=(label,action)=>{const item=makeButton(label,()=>run(action));controls.append(item);return item;};
            if(count){
                const toggle=button('查看例图',async()=>{
                    if(images.childElementCount){images.replaceChildren();toggle.textContent='查看例图';return;}
                    const scope=readable(),value=await detail(row,scope);
                    if(!value||!card.isConnected)return;
                    if(value.revision!==row.revision){await refresh();return status('帖子已变化。请查看刷新后的提交版。');}
                    const loaded=await verifyLocalShareExamples(host,value.attachments??[]);
                    if(!scope.isCurrent()||!card.isConnected)return;
                    images.replaceChildren(...loaded.map((item,index)=>picture(item,index)));
                    toggle.textContent='收起例图';
                });
            }
            button('预览并导出',()=>exportView.open(row,readable())).dataset.localShareExport='';
            button(row.favorite?'取消收藏':'收藏',async()=>{
                await connection('/'+row.id+'/favorite',{method:'PUT',body:{favorite:!row.favorite}});await refresh();
            });
            if(row.canEdit){
                button('编辑',()=>edit(row));
                button('删除',async()=>{
                    const client=connection;
                    if(!await confirm('删除「'+row.title+'」？',{title:'删除本机共享',accept:'删除',danger:true})||client!==connection)return;
                    await client('/'+row.id,{method:'DELETE',revision:row.revision});
                    if(editing?.id===row.id)reset();
                    await refresh();
                });
            }
            card.append(title,description,details,controls,images);return card;
        });
        get('Rows').replaceChildren(...nodes);
        get('Prev').disabled=!connection||!offset;get('Next').disabled=next===null;
    }
    async function refresh(){
        const client=connection;if(!client)return;
        exportView.close();
        const params=query(),page=await client(params);
        if(client!==connection||params!==query())return;
        rows=page.rows;next=page.next;paint();status('已连接本机账号 '+page.actor+'。');
    }
    get('Read').onclick=()=>run(async()=>{
        if(connection){offset=0;await refresh();return;}
        controller?.abort();controller=new AbortController();
        rows=[];offset=0;next=null;invalidate();paint();
        connection=localShareClient(host.fetch.bind(host),get('Url').value.trim(),get('Token').value.trim(),controller.signal);
        try{await refresh();}catch(error){connection=undefined;paint();throw error;}
    });
    get('Disconnect').onclick=disconnect;
    get('Prev').onclick=()=>run(async()=>{offset=Math.max(0,offset-20);await refresh();});
    get('Next').onclick=()=>run(async()=>{if(next!==null){offset=next;await refresh();}});
    for(const name of ['Spoilers','Favorites'])get(name).onchange=()=>run(async()=>{offset=0;await refresh();});
    get('ApplyFilters').onclick=()=>run(async()=>{offset=0;await refresh();});
    for(const name of [...textFields,'DraftSpoiler','Rights'])get(name).oninput=changeDraft;
    for(const name of ['Url','Token'])get(name).oninput=()=>{
        const hadConnection=Boolean(connection);
        connection=undefined;controller?.abort();exportView.close();rows=[];offset=0;next=null;
        if(hadConnection)reset();else invalidate();
        paint();
    };
    get('Files').onchange=event=>{
        const files=[...(event.target.files??[])];event.target.value='';
        if(!files.length)return;
        return run(async()=>{
            const client=connection,ticket=change;
            if(!client)return;
            const prepared=await prepareLocalShareFiles(host,files,examples);
            if(client!==connection||ticket!==change)return;
            examples=prepared;get('Rights').checked=false;changeDraft();paintExamples();
            status('例图已在本地核对。请检查顺序、文件来源和分享权限。');
        });
    };
    get('Reset').onclick=reset;
    get('Cancel').onclick=invalidate;
    get('ReloadRevision').onclick=()=>run(async()=>{
        if(!conflict||!editing)return;
        const scope=readable(),ticket=change,value=await detail(editing,scope);
        if(!value||ticket!==change)return;
        if(!value.canEdit)return status('当前账号已无编辑权限。草稿已保留。');
        if(!await confirm('服务器上的「'+value.title+'」已到修订 '+value.revision+'，含 '+(value.attachments?.length??0)
            +' 张例图。采用此修订为更新基准会保留当前表单与例图，仍需重新预览才能提交。',
            {title:'本机共享修订冲突',accept:'接受最新基准'})||!scope.isCurrent()||ticket!==change)return;
        editing=value;conflict=false;invalidate();status('已采用最新修订为基准。请重新预览并确认。');
    });
    get('Preview').onclick=()=>{
        if(!connection)return status('请先连接本机共享。');
        if(conflict)return status('请先核对服务器的最新修订。草稿仍保留。');
        if(examples.some(item=>item.source==='本机选择')&&!get('Rights').checked)
            return status('请确认具有本次例图的共享权限。');
        const body={title:get('Title').value.trim(),text:get('Text').value.trim(),
            tags:[...new Set(get('Tags').value.split(/[,，、]/).map(value=>value.trim()).filter(Boolean))],spoiler:get('DraftSpoiler').checked,
            versionNote:get('VersionNote').value.trim(),attachments:localShareSaveExamples(examples)};
        if(!body.title||!body.text||body.tags.length>12||body.tags.some(tag=>tag.length>32))return status('请填写标题、正文及有效标签。');
        review={body,editing,client:connection};
        get('PreviewText').textContent=(editing?'从修订 '+editing.revision+' 更新':'发布新条目')+'\n'+body.title+'\n'+body.text+'\n标签 '+body.tags.join('、')
            +'\n'+(body.spoiler?'含剧透':'无剧透标记')+'\n版本说明 '+(body.versionNote||'无')+'\n'+body.attachments.length+' 张例图';
        get('PreviewExamples').replaceChildren(...examples.map((item,index)=>picture(item,index)));
        get('Review').hidden=false;
        syncControls();
    };
    get('Send').onclick=()=>run(async()=>{
        const accepted=review;
        if(!accepted||accepted.client!==connection)return;
        const {editing,body,client}=accepted;
        writing=true;invalidate();
        try{
            await client(editing?'/'+editing.id:'',{method:editing?'PATCH':'POST',body,revision:editing?.revision});
        }catch(error){
            if(client!==connection)return;
            if(error.status===412){conflict=true;status('修订已变化。正文、版本说明和例图草稿均已保留。');return;}
            if(!error.status&&error.name!=='AbortError')throw Error('未收到明确的提交回执。草稿已保留，请先刷新核对。');
            throw error;
        }finally{writing=false;syncControls();}
        if(client!==connection)return;
        reset();offset=0;
        const submitted=editing?'已更新本机条目。':'已发布到本机目录。';
        try{await refresh();status(submitted);}
        catch{status(submitted+'目录刷新未完成，可手动重新读取。');}
    });
    syncControls();paint();
    return {disconnect};
}
