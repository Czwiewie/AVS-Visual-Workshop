import {VISUAL_LIBRARY_CSS} from './visual-identity-view.js';
import {CHARACTER_REFERENCE_PURPOSES} from './character-reference-store.js';

export function createCharacterReferenceView(host,{store,getScope=()=>'',getArchiveSummary,onSelect,onChange=()=>{}}={}){
    const D=host.document;let dialog,style,characterId='',targetName='',selectionCallback=onSelect,busy=false,disposed=false,page=0,renderSerial=0,openSerial=0;
    let selected=new Set(),urls=new Set(),returnFocus;
    const el=(tag,text,cls)=>{const node=D.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
    const scope=()=>getScope()||'';
    const status=(text,failed=false)=>{if(dialog){const node=dialog.querySelector('[data-ref-status]');node.textContent=text??'';node.dataset.level=failed?'error':'info';node.style.color=failed?'var(--avs-theme-red,#b94d68)':'var(--avs-theme-muted,#647f93)';}};
    function release(){for(const url of urls)host.URL.revokeObjectURL(url);urls.clear();}
    const action=(text,run,always=false)=>{const b=el('button',text);b.type='button';b.onclick=async()=>{if(busy&&!always)return;if(!always){busy=true;b.disabled=true;}status('');try{await run();}catch(error){status(error.message,true);}finally{if(!always){busy=false;if(b.isConnected)b.disabled=false;}}};return b;};
    function close(){openSerial++;renderSerial++;dialog?.close();release();returnFocus?.focus?.();}
    function ensure(){
        if(dialog)return;style=el('style',VISUAL_LIBRARY_CSS+'\n.avs-character-references .av-thumb{width:100%;max-height:180px;object-fit:contain;background:var(--avs-theme-soft,#f1f8fc)}.avs-character-references .av-ref-card{padding:12px 0;border-top:1px solid var(--avs-theme-line,#dfebf3)}');D.head.append(style);
        dialog=el('dialog',undefined,'avs-visual-library avs-character-references studio-library-window');dialog.setAttribute('aria-label','人物参考图组');
        const header=el('header'),title=el('div');title.append(el('h2','人物参考图组'),el('p','先选用途和接收方。默认只供提示词API看图，原图直传需另行选择；本次未勾选和仅展示的图不发送。'));header.append(title,action('关闭',close,true));
        const nav=el('nav');nav.append(el('span','身份 / 服装 / 姿势 / 仅展示'));
        const body=el('div',undefined,'av-scroll');body.dataset.refBody='';const state=el('p',undefined,'av-error');state.dataset.refStatus='';state.setAttribute('role','status');
        const footer=el('footer');footer.append(action('返回原页面',close,true),action('使用本次勾选的参考图',async()=>{
            if(!selectionCallback)throw Error('从创作页打开选择窗后，才能选用本次参考。');const refs=await store.forSending({characterId,scope:scope(),selectedIds:[...selected]});
            await selectionCallback({characterId,selectedIds:refs.map(row=>row.id),references:refs});close();
        }));dialog.append(header,nav,body,state,footer);D.body.append(dialog);dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
    }
    async function open(options={}){
        if(disposed)throw Error('参考图窗口已关闭。');ensure();const epoch=++openSerial;returnFocus=D.activeElement;characterId=options.characterId??'';targetName=options.name??'';selectionCallback=options.onSelect??onSelect;selected=new Set(options.selectedIds??[]);page=0;
        if(characterId&&!targetName&&getArchiveSummary){try{const summary=await getArchiveSummary(characterId);if(epoch!==openSerial)return{ok:false,error:'人物选择已改变。'};targetName=summary?.selected?.name??summary?.characters?.find(row=>row.character_id===characterId)?.name??'';}catch{}}
        if(epoch!==openSerial)return{ok:false,error:'人物选择已改变。'};await render();if(epoch!==openSerial)return{ok:false,error:'人物选择已改变。'};if(!dialog.open)dialog.showModal();return {ok:true};
    }
    async function render(){
        const version=++renderSerial,target=characterId;const stillCurrent=()=>!disposed&&version===renderSerial&&target===characterId;
        release();const body=dialog.querySelector('[data-ref-body]');body.replaceChildren();status('');
        if(!characterId){
            body.append(el('h3','先选择人物'));if(!getArchiveSummary){body.append(el('p','请从角色详情或创作中的人物选择入口打开。'));return;}
            const summary=await getArchiveSummary();if(!stillCurrent())return;for(const row of (summary.characters??[]).filter(row=>!row.blocked)){body.append(action(row.name,async()=>{characterId=row.character_id;targetName=row.name;await render();}));}return;
        }
        body.append(el('h3',targetName||'当前人物：'+characterId));
        const toolbar=el('div',undefined,'av-two'),purposeLabel=el('label','上传图片的用途'),purpose=el('select');purpose.setAttribute('aria-label','上传图片的用途');
        for(const [key,label]of Object.entries(CHARACTER_REFERENCE_PURPOSES)){const option=el('option',label);option.value=key;purpose.append(option);}purpose.value='display';purposeLabel.append(purpose);
        const globalLabel=el('label',undefined,'av-check'),globalInput=el('input');globalInput.type='checkbox';globalInput.checked=true;globalLabel.append(globalInput,el('span','这个人物的各聊天共用'));toolbar.append(purposeLabel,globalLabel);body.append(toolbar);
        const transferLabel=el('label','明确选用后交给谁'),transfer=el('select');transfer.setAttribute('aria-label','明确选用后交给谁');for(const [key,label]of [['vision','提示词API看图（默认）'],['image','原图直接交给生图API'],['both','两者都使用']])transfer.append(new host.Option(label,key));transfer.value='vision';transfer.disabled=true;purpose.onchange=()=>transfer.disabled=purpose.value==='display';transferLabel.append(transfer);body.append(transferLabel);
        const uploadLabel=el('label','添加原图（可多张）'),upload=el('input');upload.type='file';upload.accept='image/png,image/jpeg,image/webp,image/avif';upload.multiple=true;uploadLabel.append(upload);body.append(uploadLabel);
        upload.onchange=async()=>{const files=[...upload.files];if(!files.length)return;busy=true;status('正在保存原图…');const target=characterId;
            try{if(!globalInput.checked&&!scope())throw Error('先打开已保存聊天，再把参考限定为本聊天。');await store.addImages(files,{characterId:target,scope:globalInput.checked?'':scope(),purpose:purpose.value,transfer:transfer.value});await onChange({kind:'character-references',characterId:target});if(characterId===target)await render();status('原图已保存。是否发送仍由本次勾选决定。');}
            catch(error){status(error.message+' 原文件仍在上传框中，可重新保存。',true);}finally{busy=false;}};
        const rows=await store.listForCharacter(characterId,{scope:scope()});if(!stillCurrent())return;body.append(el('p',rows.length+'张已保存 · 本次勾选'+selected.size+'张'));
        const start=page*24;for(const reference of rows.slice(start,start+24)){
            const card=el('section',undefined,'av-ref-card');card.append(el('h3',reference.name));
            const img=el('img',undefined,'av-thumb');img.alt=reference.name;img.loading='lazy';card.append(img);
            try{const {blob}=await store.getImage(reference.id);if(!stillCurrent())return;const url=host.URL.createObjectURL(blob);urls.add(url);img.src=url;}catch(error){if(!stillCurrent())return;card.append(el('p',error.message));}
            const purposeRow=el('label','用途'),kind=el('select');kind.setAttribute('aria-label','用途');for(const [key,label]of Object.entries(CHARACTER_REFERENCE_PURPOSES)){const o=el('option',label);o.value=key;kind.append(o);}kind.value=reference.purpose;purposeRow.append(kind);card.append(purposeRow);
            const transferRow=el('label','这张图明确选用后交给谁'),route=el('select');route.setAttribute('aria-label','这张图明确选用后交给谁');for(const [key,label]of [['vision','提示词API看图'],['image','原图直传生图API'],['both','两者都使用']])route.append(new host.Option(label,key));route.value=reference.transfer==='none'?'vision':reference.transfer;route.disabled=reference.purpose==='display';kind.onchange=()=>route.disabled=kind.value==='display';transferRow.append(route);card.append(transferRow);
            const descriptionRow=el('label','这张图参考什么（可选）'),description=el('textarea');description.rows=2;description.value=reference.description;descriptionRow.append(description);card.append(descriptionRow);
            const check=el('label',undefined,'av-check'),input=el('input');input.type='checkbox';input.checked=selected.has(reference.id)&&reference.purpose!=='display';input.disabled=reference.purpose==='display';if(input.disabled)selected.delete(reference.id);input.onchange=()=>input.checked?selected.add(reference.id):selected.delete(reference.id);check.append(input,el('span',reference.purpose==='display'?'仅作展示，不发送':'本次发送这张参考图'));card.append(check);
            const controls=el('div',undefined,'av-actions');controls.append(action('保存用途与说明',async()=>{await store.save({...reference,purpose:kind.value,transfer:route.value,description:description.value});if(kind.value==='display')selected.delete(reference.id);await onChange({kind:'character-references',characterId});await render();}),action('移除这条参考',async()=>{await store.remove(reference.id,{expectedRevision:reference.revision});selected.delete(reference.id);await onChange({kind:'character-references',characterId});await render();}));card.append(controls);body.append(card);
        }
        if(!rows.length)body.append(el('p','还没有参考图。上传后原图会保留，不会只保存内嵌提示词。'));
        const paging=el('div',undefined,'av-actions');if(page>0)paging.append(action('上一组',async()=>{page--;await render();}));if(start+24<rows.length)paging.append(action('下一组',async()=>{page++;await render();}));body.append(paging);
        dialog.querySelector('footer button:last-child').hidden=!selectionCallback;
    }
    return {open,close,dispose(){disposed=true;close();dialog?.remove();style?.remove();}};
}
