import {SOURCE_CARD_FIELDS,createSourceSelectionStore,sourceSelectionScope,sourceSelectionTarget,normalizeSourceSelection} from './source-selection-store.js';
import {SOURCE_EVIDENCE_TYPES,normalizeSourceEvidence,parseSourceEvidenceImport,sourceEvidenceFingerprint,discoverHostSourceEvidence} from './source-evidence.js';
import {collectDrawingSources,hostActivationPreview,selectDrawingSources,worldInfoOwnershipRoles} from './fandom.js';
import {sourceAt} from './scene.js';
import {describeSourceRead} from './shared-source-read.js';

const CSS=`
.avs-source-selection{box-sizing:border-box;position:fixed;top:calc(var(--avs-visible-top,0px) + 12px);left:calc(var(--avs-visible-left,0px) + var(--avs-visible-width,100vw)/2);transform:translateX(-50%);width:min(740px,calc(var(--avs-visible-width,100vw) - 24px));max-height:calc(var(--avs-visible-height,100dvh) - 24px);margin:0;padding:0;overflow:hidden;border:1px solid var(--avs-theme-line,#c9e1ef);border-top:3px solid var(--avs-theme-accent,#30b3e7);border-radius:7px;background:var(--avs-theme-surface,#fff);color:var(--avs-theme-text,#244861);font:400 12px/1.7 'AVS UI Sans',system-ui,sans-serif;box-shadow:0 14px 45px #173a5c38}
.avs-source-selection[open]{display:flex;flex-direction:column}.avs-source-selection *{box-sizing:border-box;min-width:0}.avs-source-selection::backdrop{background:var(--avs-theme-backdrop,#17364c75)}
.avs-source-selection header,.avs-source-selection footer{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;flex:none;border-bottom:1px solid var(--avs-theme-line,#deebf4)}.avs-source-selection footer{border-top:1px solid var(--avs-theme-line,#deebf4);border-bottom:0;flex-wrap:wrap}.avs-source-selection h2{margin:0;font-size:15px;font-weight:500}.avs-source-selection h3{margin:12px 0 6px;font-size:13px;font-weight:500}
.avs-source-selection .ss-body{overflow:auto;overscroll-behavior:contain;padding:0 14px 14px;flex:1;min-height:0}.avs-source-selection p{margin:7px 0;color:var(--avs-theme-muted,#607e95)}.avs-source-selection label{display:grid;gap:4px;margin:8px 0}.avs-source-selection .ss-check{display:flex;align-items:center;gap:7px}.avs-source-selection .ss-check input{width:18px;height:18px;min-height:18px;flex:none}
.avs-source-selection :is(button,input,select,textarea){font:inherit;line-height:1.7;color:inherit;background:var(--avs-theme-input,#fff);border:1px solid var(--avs-theme-line,#cfe2ef);border-radius:4px;max-width:100%}.avs-source-selection :is(button,select,input:not([type=checkbox])){min-height:44px;padding:7px 10px}.avs-source-selection textarea{width:100%;min-height:110px;resize:vertical;padding:8px;overflow-wrap:anywhere}.avs-source-selection button{cursor:pointer;touch-action:manipulation}.avs-source-selection button:active{background:var(--avs-theme-selected,#e7f5ff);transform:translateY(1px)}.avs-source-selection button:disabled{opacity:.55;cursor:default}.avs-source-selection :focus-visible{outline:2px solid var(--avs-theme-accent,#29b0df);outline-offset:2px}
.avs-source-selection .ss-primary{background:var(--avs-theme-selected,#e2f3ff);color:var(--avs-theme-accent,#1388bb);border-color:var(--avs-theme-accent,#35b5e5)}.avs-source-selection .ss-row{display:flex;gap:7px;flex-wrap:wrap}.avs-source-selection .ss-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.avs-source-selection details{border-bottom:1px solid var(--avs-theme-line,#e1edf5);padding:6px 0}.avs-source-selection summary{cursor:pointer;min-height:38px;display:flex;align-items:center;overflow-wrap:anywhere}.avs-source-selection fieldset{margin:10px 0;padding:8px 0;border:0;border-block:1px solid var(--avs-theme-line,#e2edf5)}.avs-source-selection legend{font-weight:500;padding:0}
.avs-source-selection .ss-item{padding:5px 0;border-bottom:1px solid var(--avs-theme-line,#e5eef5)}.avs-source-selection pre{max-height:220px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;margin:7px 0;padding:8px;background:var(--avs-theme-soft,#f2f9fd);font:400 12px/1.7 'AVS UI Sans',system-ui,sans-serif}.avs-source-selection .ss-status{padding:6px 14px;margin:0;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--avs-theme-accent,#2484ad)}.avs-source-selection .ss-dim{font-size:11px;color:var(--avs-theme-muted,#6c8495)}
@media(max-width:380px){.avs-source-selection .ss-grid{grid-template-columns:1fr}.avs-source-selection header,.avs-source-selection footer{padding-inline:10px}.avs-source-selection .ss-body{padding-inline:10px}}
@media(prefers-reduced-motion:reduce){:root:not([data-avs-workshop-motion=full]) .avs-source-selection button:active{transform:none}}
`;

export function createSourceSelectionView(host,{store=createSourceSelectionStore(host),getContext=()=>host.SillyTavern?.getContext?.(),owner=host,getSource,hostWorldInfo,onChange=()=>{}}={}){
    const D=host.document;let dialog,style,body,status,scopeChoice,modeChoice,budget,query,cardRows,loreRows,batchRows,externalRows,preview,previewStatus,sourceState,cancelOnce,editor,useHostActivation,activationStatus,displayedSource;
    let policy,scopeMode='chat',scopeKey='',catalog={cards:[],entries:[],warnings:[]},source={},busy=false,disposed=false,epoch=0,previousFocus,dirty=false,editingEvidence='';
    const drafts=new Map(),controls={};
    const el=(tag,text,parent)=>{const n=D.createElement(tag);if(text!==undefined)n.textContent=text;if(parent)parent.append(n);return n;};
    function button(label,action,parent,className){const b=el('button',label,parent);b.type='button';if(className)b.className=className;b.onclick=async()=>{try{await action();}catch(error){say(error.message);}};return b;}
    function label(name,parent){return el('label',name,parent);}
    function input(name,parent,{type='text',value='',max=200}={}){const row=label(name,parent),n=el('input',undefined,row);n.type=type;n.value=value;n.maxLength=max;n.setAttribute('aria-label',name);return n;}
    function select(name,parent,options){const row=label(name,parent),n=el('select',undefined,row);n.setAttribute('aria-label',name);for(const [value,text]of Object.entries(options)){const o=el('option',text,n);o.value=value;}return n;}
    function say(text){if(status)status.textContent=text;}
    function mark(){dirty=true;policy.mode='custom';modeChoice.value='custom';paintPreview();}
    function sourceNow(){
        if(getSource){try{return getSource()||{};}catch{return {};}}
        try{return sourceAt(getContext());}catch{return {index:null,text:'',visualText:''};}
    }
    function checkScope(){if(sourceSelectionScope(getContext(),scopeMode)!==scopeKey)throw Error('聊天或角色卡已经切换。原选择仍保留，请重新打开资料窗口。');}
    function sourceSignature(value,ctx){
        return sourceSelectionTarget(ctx,value)||JSON.stringify([ctx.chatId||ctx.getCurrentChatId?.(),value.key]);
    }
    function checkDisplayedSource(){
        checkScope();
        if(busy||displayedSource!==sourceSignature(sourceNow(),getContext())){
            throw Error('聊天、楼层或回复版本已改变，请刷新采用预览。');
        }
    }
    function readTop(){policy.mode=modeChoice.value;policy.maxCharacters=Number(budget.value);policy.useHostActivation=useHostActivation.checked;return normalizeSourceSelection(policy);}
    function stash(){if(policy&&scopeKey){policy.mode=modeChoice.value;policy.maxCharacters=Number(budget.value);drafts.set(scopeKey,{policy:structuredClone(policy),dirty,scroll:body.scrollTop,query:query.value});}}
    function paintPreview(){
        if(!policy)return;
        const effective=store.resolved(source),selection=describeSourceRead(effective);
        sourceState.dataset.sourceReadState=selection.state;
        sourceState.textContent=({unconfirmed:'来源未确认，按现有自动规则读取。',disabled:'已明确关闭，实际读取不使用卡片、世界书及附加资料。',configured:'来源已确认。'})[selection.state]+
            (selection.origin==='once'?' 下次相同聊天、回复和选段的主动读取采用一次性选择。':'')+' 正式档案 V4.3.0 未接入此读源。';
        cancelOnce.hidden=selection.origin!=='once';
        useHostActivation.disabled=policy.mode==='disabled';
        activationStatus.textContent=hostActivationPreview(catalog.hostActivation,useHostActivation.checked);
        try{
            const decision=dirty?{policy:readTop(),origin:'draft'}:effective;
            const result=selectDrawingSources(catalog,source,decision.policy);
            preview.textContent=JSON.stringify({...result,contract:{version:1,selection:describeSourceRead(decision)}},null,2);
            previewStatus.textContent=(dirty?'当前草稿预览':'实际采用')+' '+result.cards.length+' 份角色卡资料、'+result.lore.length+' 条世界书、'+(result.referenceEvidence?.length??0)+' 份辅助资料。';
        }
        catch(error){previewStatus.textContent=error.message;preview.textContent='请调整当前选择。当前输入仍保留，没有调用模型。';}
    }
    function paintCards(){
        cardRows.replaceChildren();
        for(const card of catalog.cards){const box=el('fieldset',undefined,cardRows);el('legend',card.name||'当前角色卡',box);
            const chosen=policy.mode==='disabled'?[]:policy.mode==='auto'?Object.keys(SOURCE_CARD_FIELDS):policy.cardFields[card.id]??Object.keys(SOURCE_CARD_FIELDS);
            for(const [key,title]of Object.entries(SOURCE_CARD_FIELDS)){
                const row=label('',box);row.className='ss-check';const check=el('input',undefined,row);check.type='checkbox';check.checked=chosen.includes(key);check.disabled=policy.mode==='disabled';el('span',title,row);
                check.onchange=()=>{const values=new Set(policy.cardFields[card.id]??chosen);if(check.checked)values.add(key);else values.delete(key);policy.cardFields[card.id]=[...values];mark();};
                const detail=el('details',undefined,box);el('summary','查看'+title,detail);el('pre',Array.isArray(card[key])?card[key].join('、'):card[key]||'无',detail);
            }
        }
        if(!catalog.cards.length)el('p','当前没有可读取的角色卡资料。',cardRows);
    }
    function paintBatchRows(){
        batchRows.replaceChildren();
        for(const {key,title,items,attr}of [
            {key:'excludedBooks',title:'整本世界书',items:catalog.batchBooks??[],attr:'data-lore-book-exclude'},
            {key:'excludedRoles',title:'已核验角色归属',items:worldInfoOwnershipRoles(catalog,policy),attr:'data-lore-role-exclude'},
        ]){
            const box=el('fieldset',undefined,batchRows);
            el('legend',title,box);
            const known=new Map(items.map(item=>[item.id,item]));
            const selected=new Set(policy[key]??[]);
            const names=new Map();
            for(const {name}of items)names.set(name,(names.get(name)??0)+1);
            if(!known.size&&!selected.size)el('p','当前没有可批量排除的'+title+'。',box);
            for(const id of new Set([...known.keys(),...selected])){
                const item=known.get(id),row=label('',box);row.className='ss-check';
                const check=el('input',undefined,row);check.type='checkbox';check.value=id;check.checked=selected.has(id);check.disabled=policy.mode==='disabled';
                check.setAttribute(attr,'');
                el('span',item?item.name+(names.get(item.name)>1?' · '+id:''):(id.startsWith('card:')?'旧卡片规则已停用 · ':'当前未核验 · ')+id,row);
                check.onchange=()=>{
                    try{
                        checkDisplayedSource();
                        const next=new Set(policy[key]??[]);
                        if(check.checked)next.add(id);else next.delete(id);
                        const updated=normalizeSourceSelection({...policy,[key]:[...next]});
                        policy[key]=updated[key]??[];
                        mark();paintLore();
                        if(!item)paintBatchRows();
                    }catch(error){check.checked=(policy[key]??[]).includes(id);say(error.message);}
                };
            }
        }
    }
    function showEntryBinding(item,entry){
        checkDisplayedSource();
        if(scopeMode!=='chat')throw Error('请切换到“仅当前聊天”再确认 AVS 角色归属。');
        loreRows.querySelector('[data-lore-owner-editor]')?.remove();
        const bindingEditor=el('div',undefined,item);bindingEditor.dataset.loreOwnerEditor='';
        const choices=Object.fromEntries((catalog.bindingRoles??[]).map(role=>[role.id,role.name+' · '+role.id.slice(9)]));
        const picker=select('绑定至 AVS 档案角色',bindingEditor,{'':'请选择角色',...choices});picker.dataset.loreOwnerSelect='';
        const old=policy.entryRoleBindings?.[entry.id];
        if(Object.hasOwn(choices,old?.roleId))picker.value=old.roleId;
        const apply=roleId=>{
            checkDisplayedSource();
            const bindings={...policy.entryRoleBindings};
            if(roleId)bindings[entry.id]={roleId,chatScope:catalog.bindingScope,fingerprint:entry.bindingFingerprint};
            else delete bindings[entry.id];
            policy.entryRoleBindings=normalizeSourceSelection({...policy,entryRoleBindings:bindings}).entryRoleBindings??{};
            mark();paintBatchRows();paintLore();
        };
        const bind=button('确认条目归属',()=>{
            if(!Object.hasOwn(choices,picker.value))throw Error('请先选择可核对的 AVS 角色。');
            apply(picker.value);
        },bindingEditor);bind.dataset.loreOwnerBind='';
        if(old)button('清除 AVS 归属绑定',()=>apply(''),bindingEditor);
        picker.focus();
    }
    function applicabilityLabel(value){
        if(value.mode==='unknown')return '宿主卡片适用范围 · 限定字段无法核验';
        const cards=[...value.cards.map(card=>card.name+'（'+card.id.slice(5)+'）'),
            ...value.unresolvedCards.map(name=>name+'（卡片未唯一对应）')];
        return ['宿主卡片适用范围',value.mode==='exclude'?'排除限定':'正向限定',
            cards.length?'卡片 '+cards.join('、'):'',value.tagIds.length?'标签 ID '+value.tagIds.join('、'):''].filter(Boolean).join(' · ');
    }
    function paintLore(){
        loreRows.replaceChildren();let result;try{result=selectDrawingSources(catalog,source,policy);}catch{}
        const adopted=new Map(result?.sourceReceipt?.entries?.map(row=>[row.id,row])??[]),search=query.value.trim().toLocaleLowerCase();
        const filtered=catalog.entries.filter(row=>!search||[row.title,row.book,row.text,...row.keys].join('\n').toLocaleLowerCase().includes(search));
        const visible=filtered.slice(0,300);
        for(const entry of visible){const item=el('div',undefined,loreRows);item.className='ss-item';item.dataset.loreEntryId=entry.id;const row=label('',item);row.className='ss-check';const check=el('input',undefined,row);check.type='checkbox';
            const receipt=adopted.get(entry.id);
            check.checked=receipt?.adopted??(policy.mode==='custom'&&policy.entryChoices[entry.id]==='include');
            check.disabled=policy.mode==='disabled'||Boolean(receipt?.excludedBook||receipt?.excludedRoles?.length);
            el('span',entry.title+(entry.enabled?'':' · 来源已停用'),row);check.onchange=()=>{
                try{checkDisplayedSource();policy.entryChoices[entry.id]=check.checked?'include':'exclude';mark();paintLore();}
                catch(error){check.checked=!check.checked;say(error.message);}
            };
            const native=receipt?.hostActivation;
            const origin=entry.provenance?.kind==='embedded-card'?
                '角色卡内置来源 · '+(entry.provenance.cardName||entry.provenance.cardId):
                entry.book.startsWith('book:')?'世界书“'+entry.book.slice(5)+'”':'角色卡内置资料';
            el('p',origin+(native?' · 酒馆激活记录 #'+native.uid+'／第 '+native.floor+' 楼':'')+(receipt?' · '+receipt.reason:''),item).className='ss-dim';
            const applicability=receipt?.applicability??entry.applicability;
            if(applicability){
                const note=el('p',applicabilityLabel(applicability),item);note.className='ss-dim';note.dataset.loreApplicability='';
            }
            const ownership=receipt?.ownership??entry.ownership;
            const ownershipText=ownership?.state==='verified'?'角色归属 · '+ownership.roles.map(role=>role.name).join('、')+'（AVS 明确绑定）':
                ownership?.reason??'角色归属未知';
            const ownershipNote=el('p',ownershipText,item);ownershipNote.className='ss-dim';ownershipNote.dataset.loreOwnership='';
            if(policy.mode!=='disabled'&&scopeMode==='chat'&&(catalog.bindingRoles?.length||policy.entryRoleBindings?.[entry.id])){
                const bind=button('绑定 AVS 角色',()=>showEntryBinding(item,entry),item);bind.dataset.loreOwnerOpen='';
            }
            const detail=el('details',undefined,item);el('summary','查看原文',detail);el('pre',entry.text||'条目没有正文',detail);
        }
        if(!filtered.length)el('p',catalog.entries.length?'没有匹配的条目。':'当前没有读取到已关联世界书。',loreRows);
        else if(filtered.length>visible.length)el('p','匹配'+filtered.length+'条，先显示前300条。输入更具体的词查找。',loreRows);
        const known=new Set(catalog.entries.map(e=>e.id));for(const [id,choice]of Object.entries(policy.entryChoices))if(!known.has(id)){
            const row=el('div',undefined,loreRows);row.className='ss-item';const book=id.startsWith('book:')?id.slice(5).split('#')[0]:'角色卡内置资料';el('p','来自“'+book+'”的'+(choice==='include'?'原选用':'原排除')+'条目目前未读到。',row);const detail=el('details',undefined,row);el('summary','查看条目编号',detail);el('pre',id,detail);button('取消这条选择',()=>{delete policy.entryChoices[id];mark();paintLore();},row);
        }
    }
    function paintExternal(){
        externalRows.replaceChildren();const receipt=selectDrawingSources(catalog,source,{...policy,mode:'auto'}).sourceReceipt?.external??[];
        for(const row of policy.externalRecords){const item=el('div',undefined,externalRows);item.className='ss-item';const title=label('',item);title.className='ss-check';const check=el('input',undefined,title);check.type='checkbox';check.checked=row.enabled;el('span',row.label+' · '+SOURCE_EVIDENCE_TYPES[row.type],title);
            check.onchange=()=>{row.enabled=check.checked;if(row.enabled&&row.messageId===source.index)row.messageFingerprint=sourceEvidenceFingerprint(source);mark();paintExternal();};
            el('p',(receipt.find(r=>r.id===row.id)?.reason??'尚未核对')+' · 来源楼层 '+(row.messageId??'未填写'),item).className='ss-dim';
            const actions=el('div',undefined,item);actions.className='ss-row';button('编辑',()=>editEvidence(row),actions);button('移除',()=>{policy.externalRecords=policy.externalRecords.filter(e=>e.id!==row.id);mark();paintExternal();},actions);
        }
    }
    function editEvidence(row){
        editingEvidence=row?.id??'';controls.evidenceType.value=row?.type??'state';controls.evidenceLabel.value=row?.label??'';controls.evidenceText.value=row?.text??'';
        controls.evidenceFloor.value=row?.messageId??source.index??'';controls.evidenceTemporal.value=row?.temporal??'current';controls.evidenceScope.value=row?.scope??'reply-end';controls.evidenceSubject.value=row?.subject??'';controls.evidenceEnabled.checked=row?.enabled??false;editor.open=true;editor.scrollIntoView?.({block:'nearest'});
    }
    function saveEvidence(){
        if(!editingEvidence&&policy.externalRecords.length>=80)throw Error('辅助资料最多80条。');
        const messageId=controls.evidenceFloor.value===''?null:Number(controls.evidenceFloor.value);
        const row=normalizeSourceEvidence({id:editingEvidence||host.crypto?.randomUUID?.()||'source-'+Date.now(),type:controls.evidenceType.value,label:controls.evidenceLabel.value,text:controls.evidenceText.value,
            messageId,temporal:controls.evidenceTemporal.value,scope:controls.evidenceScope.value,subject:controls.evidenceSubject.value,enabled:controls.evidenceEnabled.checked,
            messageFingerprint:messageId===source.index?sourceEvidenceFingerprint(source):''});
        const index=policy.externalRecords.findIndex(x=>x.id===row.id);if(index>=0)policy.externalRecords[index]=row;else policy.externalRecords.push(row);editingEvidence='';editor.open=false;mark();paintExternal();say('辅助资料已加入当前草稿。点击“保存读取设置”后生效。');
    }
    async function loadScope(){
        const token=++epoch,ctx=getContext();busy=true;say('正在读取当前酒馆已关联的资料…');scopeKey=sourceSelectionScope(ctx,scopeMode);source=sourceNow();
        const draft=drafts.get(scopeKey);policy=draft?.policy??store.read({scope:scopeMode});dirty=draft?.dirty??false;modeChoice.value=policy.mode;budget.value=policy.maxCharacters;query.value=draft?.query??'';useHostActivation.checked=policy.useHostActivation===true;
        const loadedSource=source,signature=sourceSignature(source,ctx);
        try{
            const next=await collectDrawingSources(ctx,owner,loadedSource,new AbortController().signal,{hostActivation:()=>hostWorldInfo?.read(ctx,loadedSource)});
            if(disposed||token!==epoch)return;
            checkScope();
            if(sourceSignature(sourceNow(),getContext())!==signature)throw Error('聊天、楼层或回复版本已改变，请刷新采用预览。');
            displayedSource=signature;catalog=next;paintCards();paintBatchRows();paintLore();paintExternal();paintPreview();body.scrollTop=draft?.scroll??0;say(next.warnings.join('\n')||'读取完成。当前未调用提示词或生图API。');
        }
        finally{if(token===epoch)busy=false;}
    }
    function ensure(){
        if(dialog)return;style=el('style',CSS,D.head);dialog=el('dialog',undefined,D.body);dialog.className='studio-library-window avs-source-selection';dialog.setAttribute('aria-label','选择卡片和世界书资料');
        const head=el('header',undefined,dialog);el('h2','选择卡片和世界书资料',head);button('返回',close,head);
        body=el('div',undefined,dialog);body.className='ss-body';el('p','决定本轮给模型看哪些人物与背景资料。只读取当前酒馆已关联的内容，不修改原卡片、世界书或聊天正文。',body);el('p','这里只选择卡片和世界书资料，不删减角色视觉档案里的完整事实与文学描写。',body);
        const top=el('div',undefined,body);top.className='ss-grid';scopeChoice=select('保存范围',top,{chat:'仅当前聊天',card:'本角色卡通用'});modeChoice=select('读取方式',top,{auto:'沿用自动读取',custom:'我来选择',disabled:'卡片和世界书都不用'});
        sourceState=el('p','',body);sourceState.dataset.sourceReadState='unconfirmed';sourceState.setAttribute('role','status');
        cancelOnce=button('取消一次性覆盖',()=>{store.cancelOneUse();paintPreview();onChange();},body);cancelOnce.hidden=true;
        const advanced=el('details',undefined,body);el('summary','资料字数上限（可选）',advanced);budget=input('自选资料最多多少字',advanced,{type:'number',value:'32000'});budget.min='4000';budget.max='100000';el('p','超过上限会提示调整，不会悄悄删掉你选的文字。',advanced);
        const cardBox=el('details',undefined,body);el('summary','角色卡字段',cardBox);cardRows=el('div',undefined,cardBox);
        const loreBox=el('details',undefined,body);el('summary','世界书条目',loreBox);
        const useHostRow=label('',loreBox);useHostRow.className='ss-check';
        useHostActivation=el('input',undefined,useHostRow);useHostActivation.type='checkbox';el('span','有记录时使用酒馆激活项',useHostRow);
        activationStatus=el('p','',loreBox);activationStatus.setAttribute('role','status');activationStatus.dataset.worldInfoActivation='';
        useHostActivation.onchange=()=>{dirty=true;policy.useHostActivation=useHostActivation.checked;paintLore();paintPreview();};
        const bulk=el('details',undefined,loreBox);el('summary','批量排除',bulk);
        el('p','自选规则依次处理逐条排除、整本书排除、已核验角色归属排除和明确采用。取消批量排除可恢复原来的逐条选择。',bulk);
        batchRows=el('div',undefined,bulk);
        el('p','勾选条目表示明确采用，取消勾选表示排除。宿主卡片限定只说明激活适用范围。AVS 角色绑定仅用于当前聊天，归属未知时可按条目或整本书排除。',loreBox);query=input('查找条目',loreBox,{max:200});loreRows=el('div',undefined,loreBox);
        const evidenceBox=el('details',undefined,body);el('summary','状态或摘要参考（可选）',evidenceBox);el('p','状态须核对同一楼层和回复版本。摘要只作历史背景；行动选项、未来计划和正文冲突内容不能当成当前事实。',evidenceBox);externalRows=el('div',undefined,evidenceBox);
        const actionRow=el('div',undefined,evidenceBox);actionRow.className='ss-row';button('添加辅助资料',()=>editEvidence(),actionRow);button('读取酒馆已有摘要与视觉状态',()=>{
            checkScope();const rows=discoverHostSourceEvidence(getContext(),source),known=new Set(policy.externalRecords.map(e=>e.sourceId+'\u001f'+e.messageId));
            const fresh=rows.filter(row=>!known.has(row.sourceId+'\u001f'+row.messageId));if(fresh.length+policy.externalRecords.length>80)throw Error('加入后辅助资料超过80条，请先整理。');policy.externalRecords.push(...fresh);mark();paintExternal();say(fresh.length?'已读入'+fresh.length+'份候选，默认未启用。核对时间后勾选。':'没有新的可读取摘要或视觉状态；原资料没有改动。');
        },actionRow);const importLabel=label('导入辅助资料JSON',actionRow),importFile=el('input',undefined,importLabel);importFile.type='file';importFile.accept='.json,application/json';
        importFile.onchange=async event=>{const file=event.target.files?.[0];event.target.value='';if(!file)return;try{if(file.size>3*1024*1024)throw Error('辅助资料文件超过3MB。');const rows=parseSourceEvidenceImport(JSON.parse(await file.text()),{uniqueId:()=>host.crypto.randomUUID()});if(rows.length+policy.externalRecords.length>80)throw Error('导入后辅助资料超过80条。');const ids=new Set(policy.externalRecords.map(row=>row.id));for(const row of rows){if(ids.has(row.id))row.id=host.crypto.randomUUID();ids.add(row.id);}policy.externalRecords.push(...rows);mark();paintExternal();say('已读入'+rows.length+'条，默认未启用。核对来源后勾选，再保存设置。');}catch(error){say(error.message);}};
        editor=el('details',undefined,evidenceBox);el('summary','编辑辅助资料',editor);controls.evidenceType=select('资料类型',editor,SOURCE_EVIDENCE_TYPES);controls.evidenceLabel=input('资料名称',editor);controls.evidenceSubject=input('对应人物（可选）',editor);
        const grid=el('div',undefined,editor);grid.className='ss-grid';controls.evidenceFloor=input('来源楼层',grid,{type:'number',value:''});controls.evidenceFloor.min='0';controls.evidenceTemporal=select('资料时间',grid,{current:'当前',history:'历史',unspecified:'未明确',future:'未来计划'});controls.evidenceScope=select('适用范围',editor,{'reply-end':'只对应回复末尾','whole-reply':'我已确认适用于整条回复'});
        controls.evidenceText=el('textarea',undefined,label('资料内容',editor));controls.evidenceText.setAttribute('aria-label','资料内容');controls.evidenceText.maxLength=40000;const enabled=label('',editor);enabled.className='ss-check';controls.evidenceEnabled=el('input',undefined,enabled);controls.evidenceEnabled.type='checkbox';el('span','核对后启用这份资料',enabled);button('放入当前草稿',saveEvidence,editor,'ss-primary');
        const previewBox=el('details',undefined,body);el('summary','查看实际采用内容',previewBox);previewStatus=el('p','',previewBox);preview=el('pre','',previewBox);preview.dataset.sourceContractPreview='';button('刷新采用预览',async()=>{checkScope();stash();await loadScope();},previewBox);
        status=el('p','',dialog);status.className='ss-status';status.setAttribute('role','status');
        const foot=el('footer',undefined,dialog);button('重新载入',async()=>{drafts.delete(scopeKey);await loadScope();},foot);button('清除本范围设置',()=>{checkScope();store.clear({scope:scopeMode,expectedRevision:policy.revision});drafts.delete(scopeKey);dirty=false;void loadScope().catch(e=>say(e.message));onChange();},foot);
        const onceButton=button('仅下一次使用',()=>{
            checkDisplayedSource();
            const next=readTop(),packet=selectDrawingSources(catalog,source,next);
            if(packet.sourceReceipt?.entries.some(row=>row.reason==='已选条目目前未读到，请检查关联世界书'))throw Error('选用的世界书目前没有读到，请核对条目后重试。');
            store.armOneUse(next,source);drafts.delete(scopeKey);dirty=false;policy=store.read({scope:scopeMode});
            modeChoice.value=policy.mode;budget.value=policy.maxCharacters;useHostActivation.checked=policy.useHostActivation===true;
            paintCards();paintBatchRows();paintLore();paintExternal();paintPreview();
            say('已准备一次性选择。只供下一次主动读取当前聊天的这版回复和选段，刷新页面后失效。');onChange();
        },foot);onceButton.dataset.sourceOnce='';
        button('保存读取设置',()=>{checkDisplayedSource();policy=store.save(readTop(),{scope:scopeMode,expectedRevision:policy.revision});dirty=false;drafts.delete(scopeKey);paintPreview();say('已保存。下次编写提示词时使用；当前已确认任务保持原内容。');onChange();},foot,'ss-primary');
        scopeChoice.onchange=()=>{stash();scopeMode=scopeChoice.value;void loadScope().catch(error=>say(error.message));};modeChoice.onchange=()=>{dirty=true;policy.mode=modeChoice.value;paintCards();paintBatchRows();paintLore();paintPreview();};budget.onchange=()=>{dirty=true;paintPreview();};query.oninput=paintLore;
        dialog.addEventListener('cancel',()=>stash());dialog.addEventListener('close',()=>{stash();previousFocus?.focus?.({preventScroll:true});});
    }
    function close(){stash();dialog?.close();}
    return {store,async open(){if(disposed)throw Error('资料窗口已关闭。');ensure();if(dialog.open){dialog.focus();return {ok:true};}previousFocus=D.activeElement;try{const effective=store.read();scopeMode=effective?.selectedScope??'chat';try{sourceSelectionScope(getContext(),scopeMode);}catch{scopeMode='card';}scopeChoice.value=scopeMode;dialog.showModal();await loadScope();return {ok:true};}catch(error){busy=false;say('资料没有读完：'+error.message);if(!dialog.open)dialog.showModal();return {ok:false,error:error.message};}},close,
        dispose(){disposed=true;++epoch;dialog?.remove();style?.remove();drafts.clear();}};
}
