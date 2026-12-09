import {snapshotCreationRole,updateCreationIdentity} from './creation-identity.js';

export function createCreationIdentityView(host,{load,loadOutfits,commit}) {
    const {document}=host;
    let modal,active;
    const attr=key=>modal.querySelector('[data-creation-'+key+']');
    function fill(name,rows,selected) {
        const node=attr(name);
        node.replaceChildren(new host.Option(name==='character'?'选择角色':'未指定套装',''),...rows.map(row=>new host.Option(
            row.name+' · '+row.id+(row.revision==null?'':' · 版本 '+row.revision),row.id)));
        if(rows.some(row=>row.id===selected))node.value=selected;
    }
    function status(line) { attr('status').textContent=line; }
    function resetPreview() {
        if(active)active.preview=undefined;
        attr('snapshot').hidden=true;
        attr('raw').hidden=true;
        attr('confirm').disabled=true;
    }
    function showSnapshot(role) {
        const official=role.identity?.kind==='archive';
        const base=role.base==='fan-evidence'?'本机已核对的原作资料':official?'当前聊天的正式档案':'工坊入画人物资料';
        const source=role.source;
        const where=Number.isInteger(source?.index)?'第 '+source.index+' 楼'+
            (Number.isInteger(source.swipe)?'，回复版本 '+(source.swipe+1):''):'当前项目';
        const rows=[
            role.name+' · '+role.characterId,
            '人物来源　'+base+(role.identity?.revision!=null?'（版本 '+role.identity.revision+'）':''),
            '用于　'+where,
            '人物类型　'+(role.origin==='fan'?'同人，'+role.work+'／'+role.workPerson:'非同人'),
            '本次套装　'+(role.outfit?role.outfit.name+' · '+role.outfit.id+'（版本 '+role.outfit.revision+'）':'未指定套装'),
        ];
        if(role.variant)rows.push('本次改动　'+role.variant);
        if(role.evidence)rows.push('手动资料　'+(role.evidence.label||role.evidence.url));
        attr('snapshot').textContent=rows.join('\n');
        attr('snapshot').hidden=false;
        attr('raw-body').textContent=JSON.stringify(role,null,2);
        attr('raw').open=false;
        attr('raw').hidden=false;
    }
    function updateOrigin() {
        const fan=attr('origin').value==='fan';
        attr('fan-fields').hidden=!fan;
        attr('base').disabled=!fan;
        if(!fan)attr('base').value='archive';
        resetPreview();
    }
    async function select() {
        const state=active;
        const id=attr('character').value,previous=state.receipt?.roles?.find(row=>row.characterId===id);
        for(const [key,value] of Object.entries({origin:previous?.origin??'',base:previous?.base??'archive',work:previous?.work,
            person:previous?.workPerson,'evidence-url':previous?.evidence?.url,'evidence-label':previous?.evidence?.label,'evidence-text':previous?.evidence?.text,variant:previous?.variant})) {
            attr(key).value=value??'';
        }
        attr('remove').disabled=!previous;
        state.outfits=[];
        fill('outfit',[]);
        updateOrigin();
        if(previous)showSnapshot(previous);
        if(!id)return status('请按稳定编号选择角色。');
        if(!state.people.some(row=>row.id===id))return status('当前角色来源已缺失。可查看旧项目快照或移除此人物。');
        status('正在读取这位角色的套装…');
        const outfits=await loadOutfits(id);
        if(active!==state||attr('character').value!==id)return;
        state.outfits=outfits;
        fill('outfit',outfits,previous?.outfit?.id);
        status(previous?.outfit&&!outfits.some(row=>row.id===previous.outfit.id)?
            '已保存的套装来源目前读不到。旧项目快照仍可查看；更新选择时需重新确认。': '选择本次使用的来源，再预览并保存。');
    }
    function getInput() {
        const value=key=>attr(key).value;
        return {characterId:value('character'),origin:value('origin'),base:value('base'),work:value('work'),
            workPerson:value('person'),evidenceUrl:value('evidence-url'),evidenceLabel:value('evidence-label'),evidenceText:value('evidence-text'),
            variant:value('variant'),outfitId:value('outfit')};
    }
    async function confirm(remove=false) {
        const state=active;
        if(!state||state.pending)return;
        state.pending=true;
        try {
            const input=getInput(),old=state.receipt?.roles?.find(row=>row.characterId===input.characterId);
            if(remove&&!old)return;
            if(!remove&&!state.preview)throw Error('请先预览本轮采用。');
            let entry=old;
            if(!remove) {
                const current=await load(input.characterId),unchanged=()=>active===state&&state.current()&&JSON.stringify(getInput())===JSON.stringify(input);
                if(!unchanged())throw Error('项目或选择已经改变，请重新预览。');
                if(JSON.stringify(current.receipt)!==JSON.stringify(state.receipt))throw Error('项目选择已变化，请重新打开。');
                const rows=input.outfitId?await loadOutfits(input.characterId):[];
                if(!unchanged())throw Error('项目或选择已经改变，请重新预览。');
                entry=snapshotCreationRole(input,{person:current.people.find(row=>row.id===input.characterId),
                    outfit:rows.find(row=>row.id===input.outfitId),source:current.source});
                if(JSON.stringify(entry)!==JSON.stringify(state.preview))throw Error('角色、套装或来源已变化，请重新预览。');
            }
            const receipt=updateCreationIdentity(state.receipt,entry,{remove});
            if(!state.current())throw Error('已经切换项目，本次采用没有保存。');
            await commit(receipt,state);
            if(active!==state)return;
            state.receipt=receipt;
            await select();
            status(remove?'已从本项目移除此角色。':'已保存本项目快照，可以返回创作。');
        }finally{state.pending=false;}
    }
    function ensure() {
        if(modal)return;
        modal=document.createElement('dialog');
        modal.dataset.creationIdentity='';
        modal.className='studio-library-window studio-stack';
        modal.setAttribute('aria-label','本项目的人物与原作来源');
        modal.innerHTML='<header><h2>本项目的人物与原作来源</h2><button type="button" data-creation-close>返回</button></header>'+
            '<p class="studio-note" data-creation-status role="status"></p>'+
            '<label>角色与稳定编号<select data-creation-character></select></label>'+
            '<label>已确认类型<select data-creation-origin><option value="">请选择</option><option value="original">非同人</option><option value="fan">同人</option></select></label>'+
            '<label>基础外貌<select data-creation-base><option value="archive">档案／入画人物资料</option><option value="fan-evidence">用户确认的原作证据</option></select></label>'+
            '<div class="studio-stack" data-creation-fan-fields hidden>'+
            '<label>原作<input data-creation-work maxlength="200"></label><label>原作人物<input data-creation-person maxlength="200"></label>'+
            '<label>资料名称或文件名<input data-creation-evidence-label maxlength="200" placeholder="例如自己整理的人物设定，第 3 页"></label>'+
            '<label>来源网址（可代替资料名，仅作为记录）<input data-creation-evidence-url maxlength="1600" inputmode="url"></label>'+
            '<label>已核对的原作证据摘要<textarea data-creation-evidence-text rows="3" maxlength="1800"></textarea></label></div>'+
            '<label>本轮变体<textarea data-creation-variant rows="3" maxlength="1200" placeholder="例如本轮改发色、换装或动作。手写提示词请继续按需要编辑。"></textarea></label>'+
            '<label>本轮套装<select data-creation-outfit></select></label>'+
            '<div class="studio-row"><button type="button" data-creation-preview>预览本次采用</button>'+
            '<button type="button" data-creation-confirm disabled>确认并保存本项目</button>'+
            '<button type="button" data-creation-remove disabled>移除这位人物</button></div>'+
            '<pre class="studio-prompt-view" data-creation-snapshot hidden></pre>'+
            '<details data-creation-raw hidden><summary>查看完整记录</summary><pre class="studio-prompt-view" data-creation-raw-body></pre></details>';
        document.body.append(modal);
        const act=task=>async()=>{try{await task();}catch(error){status(error.message);}};
        attr('close').onclick=()=>modal.close();
        attr('character').onchange=act(select);
        attr('origin').onchange=updateOrigin;
        for(const node of modal.querySelectorAll('input,textarea,select:not([data-creation-character]):not([data-creation-origin])'))node.addEventListener('input',resetPreview);
        attr('preview').onclick=act(async()=>{
            const state=active;
            if(!state?.current())throw Error('已经切换项目，请重新打开。');
            const input=getInput(),current=await load(input.characterId);
            if(active!==state||!state.current()||JSON.stringify(input)!==JSON.stringify(getInput()))throw Error('聊天、人物或项目已切换，请重新预览。');
            state.preview=snapshotCreationRole(input,{person:current.people.find(row=>row.id===input.characterId),
                outfit:state.outfits.find(row=>row.id===input.outfitId),source:state.source});
            showSnapshot(state.preview);
            attr('confirm').disabled=false;
            status('请核对角色编号、版本、本轮采用与来源。');
        });
        attr('confirm').onclick=act(()=>confirm());
        attr('remove').onclick=act(()=>confirm(true));
        modal.addEventListener('close',()=>{if(!modal.open)active=undefined;});
    }
    async function open({characterId,scope}={}) {
        ensure();
        const next=await load();
        if(!next.current())throw Error('项目已经切换，请重新打开。');
        if(characterId&&(scope!==next.position.scope||!next.people.some(row=>row.id===characterId&&row.kind==='archive')))throw Error('项目所属聊天或角色来源已改变。');
        active=next;
        const missing=(next.receipt?.roles??[]).filter(role=>!next.people.some(row=>row.id===role.characterId))
            .map(role=>({id:role.characterId,name:role.name+'（当前来源缺失）'}));
        fill('character',[...next.people,...missing],characterId??next.preferred??next.receipt?.roles?.[0]?.characterId);
        if(!modal.open)modal.showModal();
        try {
            await select();
            if(!next.current())throw Error('聊天或项目已切换，请重新打开。');
        }catch(error){if(active===next&&modal.open)modal.close();throw error;}
    }
    return {open,dispose(){active=undefined;modal?.remove();modal=undefined;}};
}
