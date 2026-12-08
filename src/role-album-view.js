import {PORTRAIT_COMPOSITIONS} from './portrait-project.js';
import {readRoleAlbumArtwork} from './role-album-store.js';

export function createRoleAlbumView(host,{store,library,getScope,listRoles,onOpenWork}={}){
    const D=host.document;
    let dialog,session,pending,avatarUrl,returnFocus,busy=false,paintSequence=0;
    const field=name=>dialog.querySelector('[data-album-'+name+']');
    const status=message=>{field('status').textContent=message;};
    const current=sessionToCheck=>dialog.open&&session===sessionToCheck&&getScope()===sessionToCheck.scope;

    function releaseAvatar(){
        if(avatarUrl)host.URL.revokeObjectURL(avatarUrl);
        avatarUrl=undefined;
        const image=field('avatar-image');
        image.removeAttribute('src');delete image.dataset.workId;image.hidden=true;
    }
    function resetImpact(){pending=undefined;field('impact').hidden=true;}
    function settleControls(){
        const ready=!!session?.roles?.some(row=>row.id===field('role').value);
        field('role').disabled=busy||!session?.roles?.length;
        field('composition').disabled=busy||!ready;
        field('add').disabled=busy||!ready||!field('composition').value;
        field('avatar').disabled=busy||!ready;
        field('avatar-clear').disabled=busy||!ready;
        field('remove-confirm').disabled=busy||!pending;
        for(const button of field('works').querySelectorAll('button'))button.disabled=busy;
    }
    function close(){
        if(!dialog?.open)return;
        session=undefined;resetImpact();paintSequence++;releaseAvatar();dialog.close();returnFocus?.focus();
    }
    async function action(callback){
        if(busy||!session||!current(session))return;
        const request=session;
        busy=true;settleControls();
        try{await callback(request);}
        catch(error){if(current(request))status(error.message||'角色相册操作失败，原作品仍保留。');}
        finally{busy=false;if(dialog.open)settleControls();}
    }
    async function requireRole(request,requestedRole=field('role').value){
        if(!requestedRole)throw Error('请明确选择有稳定编号的档案角色。');
        const roster=await listRoles();
        if(!current(request)||field('role').value!==requestedRole||!roster.some(row=>row.id===requestedRole))
            throw Error('聊天或档案角色已切换，请重新打开相册选择。');
        return requestedRole;
    }
    function node(tag,label,marker){
        const result=D.createElement(tag);
        if(tag==='button')result.type='button';
        result.textContent=label;
        if(marker)result.setAttribute('data-album-'+marker,'');
        return result;
    }
    async function render(request=session){
        const role=field('role').value,sequence=++paintSequence;
        resetImpact();releaseAvatar();field('works').replaceChildren();field('avatar-clear').hidden=true;
        field('avatar-state').textContent=role?'尚未设定展示头像。':'请先选择角色。';
        if(!role||!request)return;
        const album=await store.get(request.scope,role);
        const live=()=>current(request)&&sequence===paintSequence&&role===field('role').value;
        if(!live())return;
        const avatar=field('avatar-image');
        if(album.avatar){
            field('avatar-clear').hidden=false;
            try{
                const work=await readRoleAlbumArtwork(library,request.scope,album.avatar,role);
                if(!live())return;
                avatarUrl=host.URL.createObjectURL(work.blob);avatar.src=avatarUrl;avatar.dataset.workId=work.id;
                avatar.hidden=false;field('avatar-state').textContent='正在展示 · '+(work.title||'所选作品');
            }catch(error){if(!live())return;field('avatar-state').textContent='展示头像不可用 · '+error.message;}
        }
        if(!album.works.length){field('works').append(node('p','此角色相册还没有已关联的作品。'));return;}
        for(const row of album.works){
            if(!live())return;
            const item=D.createElement('li');item.className='studio-row studio-actions';item.setAttribute('data-album-work',row.workId);
            let work;
            try{work=await readRoleAlbumArtwork(library,request.scope,row.workId,role);}catch{}
            if(!live())return;
            if(work){
                const open=node('button',(work.title||'所选作品')+' · '+PORTRAIT_COMPOSITIONS[row.composition],'open-work');
                open.onclick=()=>action(async target=>{
                    await requireRole(target,role);
                    const fresh=await readRoleAlbumArtwork(library,target.scope,row.workId,role);
                    if(!live())return;
                    close();await onOpenWork(fresh);
                });
                item.append(open);
            }else item.append(node('span','作品原图不可用 · '+PORTRAIT_COMPOSITIONS[row.composition]));
            const remove=node('button','预览移除关联','remove');
            remove.onclick=()=>action(async target=>{
                await requireRole(target,role);
                const preview=await store.previewRemoval(target.scope,role,row.workId);
                if(!live())return;
                pending=preview;
                field('impact-text').textContent=(preview.keepsAvatar?'展示头像继续使用此作品。':'当前展示头像维持原样。')+
                    '海报参考 '+preview.posterReferences+' 份及其他已有引用均保留。已检出 '+preview.references+' 处作品引用。作品原图、编号和出图参数继续保存在图库。';
                field('impact').hidden=false;field('impact').scrollIntoView({block:'nearest'});field('remove-cancel').focus();
            });
            item.append(remove);field('works').append(item);
        }
    }
    function ensure(){
        if(dialog)return;
        dialog=D.createElement('dialog');dialog.className='studio-prompt-review';dialog.setAttribute('data-role-album','');dialog.setAttribute('aria-label','角色相册与展示头像');
        dialog.innerHTML=`<header><h2>角色相册与展示头像</h2></header>
            <div class="studio-review-scroll studio-stack">
                <label>档案角色<select data-album-role><option value="">请选择角色</option></select></label>
                <div class="studio-stack" data-album-adopt hidden>
                    <p data-album-work-label></p><label>相册构图<select data-album-composition><option value="">请选择构图</option></select></label>
                    <div class="studio-row studio-actions"><button type="button" data-album-add>加入角色相册</button><button type="button" data-album-avatar>设为工坊展示头像</button></div>
                </div>
                <div class="studio-stack"><p data-album-avatar-state></p><img data-album-avatar-image alt="工坊展示头像" width="88" height="88" style="object-fit:cover;border-radius:12px" hidden>
                    <button type="button" data-album-avatar-clear hidden>清除工坊展示头像</button></div>
                <ul class="studio-stack" data-album-works></ul>
                <div class="studio-card studio-stack" data-album-impact hidden><p data-album-impact-text></p>
                    <div class="studio-row studio-actions"><button type="button" data-album-remove-cancel>取消移除</button><button type="button" data-album-remove-confirm>确认移除关联</button></div>
                </div><p data-album-status role="status"></p>
            </div><footer><button type="button" data-album-close>返回</button></footer>`;
        D.body.append(dialog);
        const composition=field('composition');
        for(const [value,name] of Object.entries(PORTRAIT_COMPOSITIONS))composition.add(new host.Option(name,value));
        field('role').onchange=()=>action(async request=>{status('');await render(request);});
        composition.onchange=settleControls;
        field('close').onclick=close;
        dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
        const adopt=avatar=>action(async request=>{
            const role=await requireRole(request),workId=request.workId;
            const valid=()=>current(request)&&field('role').value===role;
            if(avatar)await store.setAvatar(request.scope,role,workId,{valid});
            else await store.link(request.scope,role,workId,composition.value,{valid});
            if(!valid())return;
            status(avatar?'已设置工坊展示头像。':'已加入角色相册。');await render(request);
        });
        field('add').onclick=()=>adopt(false);field('avatar').onclick=()=>adopt(true);
        field('avatar-clear').onclick=()=>action(async request=>{
            const role=await requireRole(request),valid=()=>current(request)&&field('role').value===role;
            await store.clearAvatar(request.scope,role,{valid});
            if(valid()){status('已清除工坊展示头像。');await render(request);}
        });
        field('remove-cancel').onclick=()=>{resetImpact();settleControls();};
        field('remove-confirm').onclick=()=>action(async request=>{
            const preview=pending,role=await requireRole(request,preview?.characterId);
            const valid=()=>current(request)&&field('role').value===role&&preview===pending;
            await store.removeAfterPreview(preview,{valid});
            if(valid()){status('已移除这一条相册关联，作品仍可在图库打开。');await render(request);}
        });
    }
    return {async open(work){
        const scope=getScope();
        if(!scope)throw Error('请先打开已保存的角色聊天。');
        ensure();if(dialog.open)return;
        const request={scope,workId:work?.id,roles:[]};session=request;returnFocus=D.activeElement;
        field('role').replaceChildren(new host.Option('请选择角色',''));
        field('composition').value='';field('adopt').hidden=!work;
        field('work-label').textContent=work?'当前作品 · '+(work.title||'当前选图'):'';
        status('正在读取本聊天的档案角色…');dialog.showModal();settleControls();
        await render(request);
        try{
            const roles=await listRoles();if(!current(request))return;
            request.roles=roles;
            for(const role of roles)field('role').add(new host.Option(role.name+' · '+role.id,role.id));
            status(roles.length?'请选择本聊天的档案角色。':'当前聊天没有可用的档案角色。');
        }catch(error){if(current(request))status(error.message);}
        finally{if(current(request))settleControls();}
    },close,dispose(){close();dialog?.remove();}};
}
