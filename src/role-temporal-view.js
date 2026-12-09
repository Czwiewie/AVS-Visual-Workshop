import {passageRanges} from './scene.js';
import {temporalRoleRoster} from './role-temporal-state.js';

const labels={fixed:'固定变化',temporary:'临时持续',release:'明确解除'};

export function createRoleTemporalView(host,{store,root,getContext,readRoster,onChange=()=>{}}) {
    const {document}=host;
    let modal,controls,source,roleRows=[],opening=0;

    function node(tag,parent,text) {
        const result=document.createElement(tag);
        if(text!==undefined)result.textContent=text;
        if(parent)parent.append(result);
        return result;
    }
    function button(parent,label,key,action) {
        const result=node('button',parent,label);
        result.type='button';result.setAttribute('data-temporal-'+key,'');
        result.onclick=()=>{try{action();}catch(error){say(error.message);}};
        return result;
    }
    function field(parent,tag,label,key) {
        const row=node('label',parent,label),result=node(tag,row);
        result.setAttribute('data-temporal-'+key,'');
        return result;
    }
    function options(select,entries,selected) {
        select.replaceChildren(...entries.map(([value,text])=>{
            const option=node('option',null,text);option.value=value;return option;
        }));
        if(entries.some(([value])=>value===selected))select.value=selected;
    }
    const say=text=>{controls.status.textContent=text;};
    const roleName=id=>roleRows.find(row=>row.id===id)?.name??id;
    function current() {
        if(!source)throw Error('请重新选择目标楼层。');
        return store.inspect(getContext(),source,roleRows);
    }
    function recordLabel(row) {
        const ranges=row.originalRanges.map(({start,end})=>start+'–'+end).join('，');
        return roleName(row.roleId)+'〔'+row.roleId+'〕 · '+row.property+(row.value?'＝'+row.value:'')+
            ' · '+labels[row.kind]+' · 第 '+row.floor+' 楼（回复原文 '+ranges+'）';
    }
    function paint(result,keepRole=controls.role.value) {
        options(controls.scene,[['','场景未确认'],...result.scenes.map(({id,name})=>[id,name])],result.scene?.id??'');
        const repeated=new Map();
        for(const role of roleRows)repeated.set(role.name,(repeated.get(role.name)??0)+1);
        options(controls.role,[['','请选择档案角色'],...roleRows.map(({id,name})=>[id,repeated.get(name)>1?name+'〔'+id+'〕':name])],keepRole);
        controls.confirm.disabled=!result.moments.some(moment=>moment.scene)||!roleRows.length;
        controls.preview.replaceChildren();
        controls.preview.dataset.scene=result.scene?.id??'';
        const mixed=result.moments.some(moment=>moment.scene);
        node('p',controls.preview,'第 '+result.floor+' 楼 · '+(result.scene?.name??(mixed?'各选段的场景独立核对。':'场景未确认。请确认场景后再采用跨楼证据。')));
        for(const moment of result.moments) {
            if(moment.scene) {
                const section=node('section',controls.preview);
                section.dataset.temporalMoment=moment.mode;
                node('h4',section,(moment.mode==='reply-end'?'整楼末尾':'选段开头 · 正文位置 '+moment.atOffset)+' · '+moment.scene.name);
                if(!moment.state.length)node('p',section,'当前时点缺少已核实的角色状态。');
                for(const slot of moment.state) {
                    const event=slot.effective??slot.release;
                    const line=node('p',section,recordLabel(event)+' · '+slot.timing);
                    line.dataset.temporalState=event.id;
                    line.dataset.roleId=event.roleId;
                    line.dataset.kind=event.kind;
                    if(slot.release&&slot.release!==event)
                        node('p',section,'临时值已解除 · '+recordLabel(slot.release));
                }
                if(moment.changes.length)node('h4',section,'选段中已确认的变化');
                for(const event of moment.changes)node('p',section,recordLabel(event)).dataset.temporalChange=event.id;
            }else if(mixed)node('p',controls.preview,'正文位置 '+moment.atOffset+' 的场景未确认，本段无采用的历史证据。');
        }
        controls.records.replaceChildren();
        for(const event of result.available) {
            const box=node('div',controls.records);box.dataset.temporalRecord=event.id;box.dataset.roleId=event.roleId;
            node('p',box,recordLabel(event));
            node('p',box,'原文「'+event.quote+'」');
            button(box,'移除这条本地证据','remove',()=>{
                store.remove(getContext(),source,event.id);paint(current());onChange();say('已移除这条工坊证据。');
            });
        }
        for(const event of result.stale) {
            const box=node('div',controls.records);box.dataset.temporalStale=event.id;
            node('p',box,'第 '+event.floor+' 楼 · '+event.property+' · '+event.reason+'，本轮未采用。');
            button(box,'移除这条本地证据','remove',()=>{
                store.remove(getContext(),source,event.id);paint(current());onChange();say('已移除这条工坊证据。');
            });
        }
    }
    function ensure() {
        if(modal)return;
        modal=node('dialog',root());modal.className='studio-library-window studio-workspace-sheet';
        modal.dataset.temporalEvidence='';modal.setAttribute('aria-label','角色时点证据');
        const head=node('header',modal);node('h2',head,'角色时点证据');button(head,'返回','back',close);
        const body=node('div',modal);body.className='studio-scroll studio-stack';
        const preview=node('section',body);preview.className='studio-card studio-stack';preview.dataset.temporalPreview='';
        preview.setAttribute('aria-label','当前时点采用的角色状态');
        const sceneBox=node('fieldset',body);sceneBox.className='studio-card studio-stack';node('legend',sceneBox,'当前回复或选段所属场景');
        node('p',sceneBox,'一条回复有并行场景时，先在创作页选择各自片段，再分别确认场景。');
        const scene=field(sceneBox,'select','场景','scene');
        button(sceneBox,'确认当前范围的场景','bind',()=>{
            store.bind(getContext(),source,scene.value);paint(current());onChange();say('已更新当前回复版本的场景。');
        });
        const sceneName=field(sceneBox,'input','新建独立场景（可选）','scene-name');sceneName.maxLength=80;
        button(sceneBox,'新建并确认场景','create',()=>{
            store.bind(getContext(),source,'',sceneName.value);sceneName.value='';paint(current());onChange();say('已新建独立场景并关联当前范围。');
        });
        const edit=node('fieldset',body);edit.className='studio-card studio-stack';node('legend',edit,'从已发生正文记录变化');
        const role=field(edit,'select','稳定角色','role'),kind=field(edit,'select','变化类型','kind');
        options(kind,Object.entries(labels),'fixed');
        const property=field(edit,'input','状态项','property');property.maxLength=72;property.placeholder='例如发色或左手护具';
        const value=field(edit,'input','已发生的值','value');value.maxLength=240;
        kind.onchange=()=>{value.disabled=kind.value==='release';};
        const narrative=field(edit,'textarea','选中可核对的原文','narrative');narrative.readOnly=true;narrative.rows=4;
        const sentence=field(edit,'select','按段选取（可选）','sentence');
        sentence.onchange=()=>{
            const range=passageRanges(narrative.value)[Number(sentence.value)-1];
            if(range)narrative.setSelectionRange(range.start,range.end);
        };
        const confirm=button(edit,'确认这条证据','confirm',()=>{
            store.add(getContext(),source,roleRows,{roleId:role.value,kind:kind.value,property:property.value,value:value.value,
                start:narrative.selectionStart,end:narrative.selectionEnd});
            paint(current());onChange();say('已保存为工坊时点证据。');
        });
        const recordsBox=node('details',body);node('summary',recordsBox,'证据位置与失效项');
        const records=node('div',recordsBox);records.className='studio-stack';
        const status=node('p',body);status.className='studio-note';status.dataset.temporalStatus='';status.setAttribute('role','status');
        modal.addEventListener('close',()=>{if(!modal.open){source=undefined;opening++;}});
        controls={scene,sceneName,preview,role,kind,property,value,narrative,sentence,confirm,records,status};
    }
    async function open(next) {
        if(!Number.isSafeInteger(next?.index))throw Error('请先选择有正文的 AI 回复。');
        ensure();
        const attempt=++opening;
        source=next;roleRows=[];
        controls.narrative.value=next.visualText;controls.narrative.setSelectionRange(0,0);
        options(controls.sentence,[['','在正文中手动选取'],...passageRanges(next.visualText).map(({text},i)=>[String(i+1),text.slice(0,100)])],'');
        controls.property.value='';controls.value.value='';controls.sceneName.value='';
        controls.kind.value='fixed';controls.value.disabled=false;
        paint(current(),'');say('正在核对角色档案 ID…');
        if(!modal.open)modal.showModal();
        try {
            const summary=await readRoster();
            if(attempt!==opening||!modal.open)return;
            roleRows=temporalRoleRoster(summary);paint(current(),'');
            say(roleRows.length?'只读核对完成。新增证据仅在工坊保存。':'当前没有可用的角色档案 ID。');
        }catch(error){if(attempt===opening&&modal.open)say(error.message);}
    }
    function close(){if(modal?.open)modal.close();}
    function dispose(){opening++;modal?.remove();}
    return {open,close,dispose};
}
