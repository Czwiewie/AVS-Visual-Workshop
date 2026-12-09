import {archiveBaseInScope} from './archive-cast.js';
import {VISUAL_IDENTITY_KINDS,VISUAL_IDENTITY_FIELDS} from './visual-identity-store.js';
import {visualClone} from './visual-resource-store.js';
import {clothingCoverBlob,packClothingCover} from './wardrobe-library.js';

export const VISUAL_LIBRARY_CSS=`
.avs-visual-library{width:min(700px,calc(100vw - 20px));height:min(820px,calc(var(--avs-visible-height,100dvh) - 24px));max-height:calc(var(--avs-visible-height,100dvh) - 24px);margin:calc(var(--avs-visible-top,0px) + 12px) auto auto;padding:0;overflow:hidden;border:1px solid var(--avs-theme-line,#cde4f4);border-top:3px solid var(--avs-theme-accent,#32afe3);border-radius:7px;color:var(--avs-theme-text,#284d68);background:var(--avs-theme-surface,#fff);font:400 12px/1.7 'AVS UI Sans',system-ui,sans-serif;box-shadow:0 16px 50px #193d6133}
.avs-visual-library[open]{display:grid;grid-template-rows:auto auto minmax(0,1fr) auto auto}
.avs-visual-library::backdrop{background:var(--avs-theme-backdrop,#16354c70)}
.avs-visual-library *{box-sizing:border-box}.avs-visual-library header,.avs-visual-library footer{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:12px 14px;border-bottom:1px solid var(--avs-theme-line,#e3edf5)}
.avs-visual-library h2,.avs-visual-library h3{margin:0;font-size:14px;font-weight:500}.avs-visual-library p{margin:5px 0;color:var(--avs-theme-muted,#647f93)}
.avs-visual-library header>div{min-width:0}.avs-visual-library header>button{flex:none;white-space:nowrap;min-width:44px}
.avs-visual-library nav{display:flex;gap:6px;padding:8px 14px;border-bottom:1px solid var(--avs-theme-line,#e3edf5)}
.avs-visual-library button,.avs-visual-library input,.avs-visual-library textarea,.avs-visual-library select{font:inherit;color:inherit;background:var(--avs-theme-input,#fff);border:1px solid var(--avs-theme-line,#cde2f0);border-radius:4px;min-width:0}
.avs-visual-library button{min-height:44px;padding:8px 12px;cursor:pointer}.avs-visual-library button:active{transform:translateY(1px);background:var(--avs-theme-selected,#e6f5ff)}
.avs-visual-library button[aria-pressed=true],.avs-visual-library .av-primary{border-color:var(--avs-theme-accent,#41b1df);background:var(--avs-theme-selected,#e6f5ff);color:var(--avs-theme-accent,#1482b3)}
.avs-visual-library button:disabled{opacity:.55;cursor:default}.avs-visual-library :is(button,input,textarea,select):focus-visible{outline:2px solid var(--avs-theme-accent,#38aede);outline-offset:2px}
.avs-visual-library .av-scroll{overflow:auto;overscroll-behavior:contain;min-height:0;padding:0 14px 16px;scrollbar-width:thin}
.avs-visual-library label{display:grid;gap:4px;margin:10px 0}.avs-visual-library input,.avs-visual-library select{min-height:42px;padding:8px}.avs-visual-library textarea{width:100%;min-height:74px;resize:vertical;padding:8px;overflow-wrap:anywhere;line-height:1.7}
.avs-visual-library .av-actions{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0}.avs-visual-library .av-list{display:grid;gap:0;border-block:1px solid var(--avs-theme-line,#e1edf5);margin:8px 0}.avs-visual-library .av-list>button{display:block;text-align:left;white-space:normal;overflow-wrap:anywhere;border:0;border-bottom:1px solid var(--avs-theme-line,#e1edf5);border-radius:0;background:transparent}
.avs-visual-library .av-list>button:last-child{border-bottom:0}.avs-visual-library .av-list small{display:block;color:var(--avs-theme-muted,#6a8597);font-size:11px}
.avs-visual-library .av-item{padding:8px 0;border-top:1px solid var(--avs-theme-line,#e1edf5)}.avs-visual-library .av-two{display:grid;grid-template-columns:1fr 1fr;gap:8px}.avs-visual-library .av-error{white-space:pre-wrap;overflow-wrap:anywhere;margin:0;padding:8px 14px;color:var(--avs-theme-red,#b94d68)}
.avs-visual-library footer{border-bottom:0;border-top:1px solid var(--avs-theme-line,#e3edf5);flex-wrap:wrap}.avs-visual-library .av-check{display:flex;align-items:center;gap:7px}.avs-visual-library .av-check input{min-height:20px;width:20px}
.avs-visual-library .av-cover{display:block;width:100%;height:180px;background:var(--avs-theme-soft,#edf5fa);object-position:center}
.avs-visual-library .av-cover[hidden]{display:none}.avs-visual-library .av-item p{overflow-wrap:anywhere}
@media(max-width:400px){.avs-visual-library .av-two{grid-template-columns:1fr}.avs-visual-library header{padding:10px}.avs-visual-library .av-scroll{padding-inline:10px}}
@media(prefers-reduced-motion:reduce){:root:not([data-avs-workshop-motion=full]) .avs-visual-library button:active{transform:none}}
`;
const ITEM_SLOTS=['上身外衣','上身内衣','下身外衣','下身内衣','连体服装','丝袜','袜子','鞋履','头饰','耳饰','项链','手饰','腰饰','腿饰','其它服饰'];
export function createVisualIdentityView(host,{identities,wardrobe,getScope=()=>'',getArchiveSummary,getWardrobeIndex,getWardrobeDetail,getDisplayPortrait,onChange=()=>{},onSelect,openEvidence,openReferences}={}){
    if(!identities||!wardrobe)throw Error('入画资料库尚未连接。');
    const D=host.document;let dialog,style,section='identities',editing='',targetCharacter='',scopeMode='global',busy=false,disposed=false,returnFocus;
    const drafts=new Map(),dirtyDrafts=new Set(),coverUrls=new Set();
    let viewEpoch=0;
    const el=(tag,text,className)=>{const n=D.createElement(tag);if(text!==undefined)n.textContent=text;if(className)n.className=className;return n;};
    const error=(message,failed=true)=>{if(dialog){const node=dialog.querySelector('[data-av-error]');node.textContent=message??'';node.dataset.level=failed?'error':'info';node.style.color=failed?'var(--avs-theme-red,#b94d68)':'var(--avs-theme-muted,#647f93)';}};
    const scope=()=>{try{return getScope()||'';}catch{return '';}};
    const repo=()=>section==='identities'?identities:wardrobe;
    const draftKey=()=>section+':'+editing+':'+scopeMode+(scopeMode==='chat'?':'+scope():'');
    const button=(label,fn,kind='')=>{const b=el('button',label,kind);b.type='button';b.onclick=async()=>{if(busy)return;busy=true;b.disabled=true;error('');try{await fn();}catch(e){error(e.message||String(e));}finally{busy=false;if(b.isConnected)b.disabled=false;}};return b;};
    function labelInput(parent,label,value,{textarea=false,type='text',onInput,rows=3,placeholder=''}={}){
        const wrap=el('label',label),input=el(textarea?'textarea':'input');if(!textarea)input.type=type;else input.rows=rows;input.value=value??'';if(placeholder)input.placeholder=placeholder;
        input.oninput=()=>{onInput?.(input.value);dirtyDrafts.add(draftKey());};wrap.append(input);parent.append(wrap);return input;
    }
    function ensure(){
        if(dialog)return;
        style=el('style',VISUAL_LIBRARY_CSS);D.head.append(style);dialog=el('dialog',undefined,'avs-visual-library studio-library-window');dialog.setAttribute('aria-label','入画人物与公共服装');
        const header=el('header'),title=el('div');title.append(el('h2','入画资料'),el('p','人物和服装集中保存；本轮使用不会改写正式角色档案。'));header.append(title,button('关闭',close));
        const nav=el('nav');for(const [id,name]of [['identities','入画人物'],['wardrobe','公共服装']]){const b=button(name,async()=>{section=id;editing='';scopeMode='global';await render();});b.dataset.avSection=id;nav.append(b);}
        const content=el('div',undefined,'av-scroll');content.dataset.avContent='';const status=el('p',undefined,'av-error');status.dataset.avError='';status.setAttribute('role','status');
        const footer=el('footer');footer.append(el('span','关闭保留本次未保存输入'),button('返回原页面',close));dialog.append(header,nav,content,status,footer);D.body.append(dialog);
        dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
    }
    function releaseCovers(){for(const url of coverUrls)host.URL.revokeObjectURL(url);coverUrls.clear();}
    function coverUrl(blob){const url=host.URL.createObjectURL(blob);coverUrls.add(url);return url;}
    async function validateCover(blob){
        const url=host.URL.createObjectURL(blob);
        try{const image=new host.Image();image.src=url;await image.decode();}
        catch{throw Error('封面原图无法解码，服装没有导入。');}
        finally{host.URL.revokeObjectURL(url);}
    }
    function close(){if(!dialog)return;viewEpoch++;releaseCovers();dialog.close();returnFocus?.focus?.();}
    async function open(options={}){
        if(disposed)throw Error('入画资料窗口已关闭。');ensure();returnFocus=D.activeElement;
        section=options.section==='wardrobe'?'wardrobe':'identities';targetCharacter=options.characterId??'';editing=options.id??'';scopeMode='global';
        if(!editing&&section==='identities'&&targetCharacter)editing=(await identities.list()).find(row=>archiveBaseInScope(row,scope())&&row.archiveId===targetCharacter)?.id??'';
        if(typeof options.onSelect==='function')selectionCallback=options.onSelect;
        else selectionCallback=onSelect;
        await render();if(!dialog.open)dialog.showModal();return {ok:true};
    }
    let selectionCallback=onSelect;
    async function readDraft(){
        const key=draftKey();if(drafts.has(key))return drafts.get(key);
        const row=editing?await repo().get(editing):undefined;
        if(editing&&!row)throw Error('这份资料已被删除，请返回列表。');
        let value=row?visualClone(row):(section==='identities'?{kind:'support',name:'',aliases:[],fields:{},frozen:true,chatOverrides:{}}:{name:'',description:'',tags:[],items:[]});
        if(section==='identities'&&scopeMode==='chat')value={...value,fields:visualClone(row?.chatOverrides?.[scope()]?.fields??{}),overrideEnabled:row?.chatOverrides?.[scope()]?.enabled!==false,__editingScope:scope()};
        drafts.set(key,value);return value;
    }
    async function render(){
        if(!dialog||disposed)return;const epoch=++viewEpoch;releaseCovers();const content=dialog.querySelector('[data-av-content]');content.replaceChildren();error('');
        for(const b of dialog.querySelectorAll('[data-av-section]'))b.setAttribute('aria-pressed',String(b.dataset.avSection===section));
        const rows=await repo().list();if(epoch!==viewEpoch)return;
        const actions=el('div',undefined,'av-actions');
        actions.append(button(section==='identities'?'新增入画人物':'新增服装设计',async()=>{editing='';scopeMode='global';drafts.delete(draftKey());await render();},'av-primary'),
            button('导入资料包',importFile),button('导出全部',()=>downloadPackage(rows)));
        if(editing)actions.append(button('重新载入（放弃未保存修改）',async()=>{for(const key of [...drafts.keys()])if(key.startsWith(section+':'+editing+':')){drafts.delete(key);dirtyDrafts.delete(key);}await render();}));
        if(section==='identities'&&getArchiveSummary){
            const legacy=rows.find(row=>row.id===editing&&archiveBaseInScope(row,''));
            const label=legacy?'将旧资料的自填外貌和别名复制到本聊天':targetCharacter?'保存当前角色的固定外貌':'从正式角色保存固定外貌';
            actions.append(button(label,()=>chooseArchive(legacy?.id)));
        }
        if(section==='wardrobe'&&getWardrobeIndex&&getWardrobeDetail)actions.append(button('从角色已有服装复制设计',chooseOutfit));
        const currentCharacter=targetCharacter||(section==='identities'?rows.find(row=>row.id===editing)?.archiveId:'');
        if(section==='identities'&&currentCharacter&&openEvidence)actions.append(button('从图片读外貌（先审阅）',()=>openEvidence({mode:'appearance',characterId:currentCharacter})));
        if(section==='wardrobe'&&openEvidence)actions.append(button('多图提取服装候选',()=>openEvidence({mode:'outfit',characterId:currentCharacter})));
        if(section==='identities'&&currentCharacter&&openReferences)actions.append(button('人物参考图组',()=>openReferences({characterId:currentCharacter})));
        content.append(actions);
        const list=el('div',undefined,'av-list');
        if(!rows.length)list.append(el('p',section==='identities'?'还没有入画人物。可添加玩家、配角，或从正式角色保存外貌。':'还没有公共服装。可手动设计，或复制角色衣橱中的一套。'));
        for(const row of rows){const title=row.kind==='archive'?row.name+' · '+(archiveBaseInScope(row,scope())?'本聊天':row.source?.scope&&row.source.scope!=='global'?'其他聊天':'旧资料，未绑定聊天'):row.name;const b=button(title,async()=>{editing=row.id;scopeMode='global';await render();});b.append(el('small',section==='identities'?(VISUAL_IDENTITY_KINDS[row.kind]+' · '+(row.aliases?.length?row.aliases.join('、'):'尚无别名')):((row.items?.length??0)+'件 · 设计副本，不转移角色物品')));b.setAttribute('aria-pressed',String(row.id===editing));list.append(b);}
        content.append(list);
        const draft=await readDraft();if(epoch!==viewEpoch)return;content.append(el('h3',editing?'编辑所选资料':section==='identities'?'新入画人物':'新服装设计'));
        if(section==='identities')renderIdentity(content,draft);else renderWardrobe(content,draft);
        const saveActions=el('div',undefined,'av-actions');saveActions.append(button('保存资料',()=>saveDraft(draft),'av-primary'));
        if(editing){saveActions.append(button('删除所选',async()=>{await repo().remove(editing,{expectedRevision:draft.revision});drafts.delete(draftKey());editing='';await changed();await render();}));
            if(selectionCallback)saveActions.append(button(section==='wardrobe'?'本次使用这套服装':'本次选用此人物',async()=>{
                if(dirtyDrafts.has(draftKey()))throw Error('先保存本次修改，再选择使用，避免用到旧资料。');
                const row=await repo().get(editing);if(section==='wardrobe'&&!row.items?.length)throw Error('请先添加服装明细，再用于本次创作。');
                const value=section==='wardrobe'&&targetCharacter?await wardrobe.forCharacter(row.id,targetCharacter):row;
                await selectionCallback({section,record:row,value});close();
            },'av-primary'));
        }
        content.append(saveActions,el('p','关闭窗口会保留本次未保存输入；正式保存后刷新页面也能保留。'));
    }
    function renderIdentity(content,draft){
        if(scopeMode==='chat')content.append(el('p','当前人物：'+draft.name+'。名字和别名在“所有聊天的固定外貌”中修改。'));
        else labelInput(content,'人物名称',draft.name,{onInput:v=>draft.name=v});
        if(scopeMode!=='chat'&&(!editing||draft.kind!=='archive')){
            const label=el('label','人物类别'),select=el('select');for(const [key,name]of Object.entries(VISUAL_IDENTITY_KINDS)){if(key==='archive')continue;const o=el('option',name);o.value=key;select.append(o);}select.value=draft.kind;select.onchange=()=>{draft.kind=select.value;dirtyDrafts.add(draftKey());};label.append(select);content.append(label);
        }else if(draft.kind==='archive')content.append(el('p','此记录只绑定正式角色编号 '+draft.archiveId+'，同名人物不会被合并。'));
        if(scopeMode!=='chat')labelInput(content,'别名（逗号或换行分隔）',(draft.aliases??[]).join('、'),{onInput:v=>draft.aliases=v.split(/[、,，\n]+/).map(s=>s.trim()).filter(Boolean)});
        if(editing){
            const actions=el('div',undefined,'av-actions');for(const [mode,name]of [['global','所有聊天的固定外貌'],['chat','仅当前聊天的变化']]){const b=button(name,async()=>{if(mode==='chat'&&!scope())throw Error('先打开一个已保存的聊天，再设置本聊天变化。');scopeMode=mode;await render();});b.setAttribute('aria-pressed',String(scopeMode===mode));actions.append(b);}content.append(actions);
            content.append(el('p',scopeMode==='chat'?'此处只填写当前聊天要改变的部分。留空的项目沿用固定外貌；当前动作和物品状态仍由正文决定。':'固定外貌用于认出这位人物；不会冻结正文中的动作、穿着和物品状态。'));
        }
        if(scopeMode==='global'){
            const check=el('label',undefined,'av-check'),input=el('input');input.type='checkbox';input.checked=draft.frozen!==false;input.onchange=()=>{draft.frozen=input.checked;dirtyDrafts.add(draftKey());};check.append(input,el('span','使用这份固定外貌作为视觉底稿'));content.append(check);
        }
        for(const [key,name]of Object.entries(VISUAL_IDENTITY_FIELDS))labelInput(content,name,draft.fields?.[key],{textarea:true,onInput:v=>(draft.fields??={})[key]=v});
        if(scopeMode==='chat')content.append(button('移除当前聊天变化',async()=>{await identities.clearChatOverride(editing,scope(),{expectedRevision:draft.revision});drafts.delete(draftKey());await changed();await render();}));
    }
    function renderWardrobe(content,draft){
        labelInput(content,'套装名称',draft.name,{onInput:v=>draft.name=v});labelInput(content,'整套搭配说明',draft.description,{textarea:true,onInput:v=>draft.description=v});
        labelInput(content,'分类标签（逗号分隔）',(draft.tags??[]).join('、'),{onInput:v=>draft.tags=v.split(/[、,，\n]+/).map(s=>s.trim()).filter(Boolean)});
        content.append(el('p','服装库保存设计，不代表角色已经穿上，也不会转移原角色的物品。用于海报前至少添加一件明细。'));
        const items=el('div');content.append(items);
        function renderItems(){items.replaceChildren();for(const [index,item]of draft.items.entries()){
            const card=el('section',undefined,'av-item'),head=el('div',undefined,'av-actions');head.append(el('h3','第'+(index+1)+'件'),button('移除这一件',()=>{draft.items.splice(index,1);dirtyDrafts.add(draftKey());renderItems();}));card.append(head);
            const row=el('div',undefined,'av-two');labelInput(row,'类别',item.slot,{onInput:v=>item.slot=v,placeholder:'例如上身外衣、丝袜、鞋履'});labelInput(row,'名称',item.name,{onInput:v=>item.name=v});card.append(row);
            labelInput(card,'款式、材质和装饰',item.design?.fact,{textarea:true,onInput:v=>(item.design??={})['fact']=v});labelInput(card,'穿着效果和细节描写',item.design?.prose,{textarea:true,onInput:v=>(item.design??={})['prose']=v});items.append(card);
        }}
        renderItems();content.append(button('添加一件服装或配饰',()=>{draft.items.push({slot:ITEM_SLOTS[0],name:'',design:{fact:'',prose:''}});dirtyDrafts.add(draftKey());renderItems();}));
        if(editing)renderWardrobeDisplay(content,draft);
    }
    function renderWardrobeDisplay(content,draft){
        let display=visualClone(draft.display??{mode:'none',fit:'contain'}),epoch=0,shown,personField;
        const key=draftKey(),outfitId=editing,box=el('details'),title=el('summary','封面与展示人物');
        box.append(title,el('p','这里仅调整服装展示。人物原图用于展示人物，保存不会改写穿戴、档案或本次创作。'));
        content.append(box);
        const image=el('img',undefined,'av-cover');image.alt='套装展示';image.hidden=true;
        const label=el('p');box.append(image,label);
        const select=(label,choices,picked)=>{
            const wrap=el('label',label),input=el('select');
            input.setAttribute('aria-label',label);
            for(const [id,name] of choices){const option=el('option',name);option.value=id;input.append(option);}
            input.value=picked;wrap.append(input);box.append(wrap);return input;
        };
        const mode=select('展示来源',[['none','不设封面'],['original','套装原图'],['person','指定展示人物']],display.mode);
        const fit=select('封面裁切',[['contain','完整显示'],['cover','裁切填满封面']],display.fit);
        async function paint(){
            const token=++epoch;
            if(shown){host.URL.revokeObjectURL(shown);coverUrls.delete(shown);shown=undefined;}
            image.removeAttribute('src');image.hidden=true;image.style.objectFit=display.fit;
            if(display.mode==='none'){label.textContent='未设封面。';return;}
            const viewingScope=scope(),person=display.person;
            let blob;
            if(display.mode==='original'){
                label.textContent=display.original?'套装封面原图':'请先选择一张封面原图。';
                if(display.original)blob=clothingCoverBlob(display.original);
            }else{
                label.textContent=person?'展示人物：'+person.name+'（不是套装主人）':'请先选择展示人物。';
                if(person){
                    try{blob=await getDisplayPortrait?.(person,viewingScope);}catch{}
                    if(!blob&&token===epoch)label.textContent+='。当前聊天没有可用的展示图。';
                }
            }
            if(!blob||token!==epoch||!box.isConnected||!dialog.open||scope()!==viewingScope)return;
            shown=coverUrl(blob);image.src=shown;image.hidden=false;
        }
        mode.onchange=()=>{display.mode=mode.value;void paint().catch(e=>error(e.message));};
        fit.onchange=()=>{display.fit=fit.value;void paint().catch(e=>error(e.message));};
        const wrap=el('label','上传封面原图'),file=el('input');file.type='file';file.accept='image/png,image/jpeg,image/webp';wrap.append(file);box.append(wrap);
        file.onchange=async()=>{
            const input=file.files?.[0];if(!input)return;file.value='';
            const sourceEpoch=viewEpoch;
            try{
                const packed=await packClothingCover(input);await validateCover(input);
                if(sourceEpoch!==viewEpoch||!box.isConnected)return;
                display.original=packed;display.mode=mode.value='original';await paint();
            }catch(e){error(e.message);}
        };
        box.append(button('清除封面原图',async()=>{
            delete display.original;if(display.mode==='original')display.mode=mode.value='none';await paint();
        }));
        box.append(button('选择展示人物',async()=>{
            const local=(await identities.list()).filter(row=>row.kind!=='archive').map(row=>({id:row.id,name:row.name,kind:'identity'}));
            let formal=[];try{formal=(await getArchiveSummary?.())?.characters??[];}catch{}
            const people=[...formal.filter(row=>!row.blocked&&row.character_id).map(row=>({id:row.character_id,name:row.name,kind:'archive'})),...local];
            if(!box.isConnected)return;
            personField?.parentElement.remove();
            personField=select('展示人物选项',[['','请选择展示人物'],...people.map((row,index)=>[String(index+1),row.name+' · '+(row.kind==='archive'?'正式角色':'入画人物')+' · '+row.id])],'');
            personField.onchange=()=>{
                const picked=people[Number(personField.value)-1];if(!picked)return;
                display.person=picked;display.mode=mode.value='person';personField.parentElement.remove();
                void paint().catch(e=>error(e.message));
            };
        }),button('保存展示',async()=>{
            const saved=await wardrobe.saveDisplay(outfitId,display,{expectedRevision:draft.revision});
            draft.revision=saved.revision;draft.designRevision=saved.designRevision;draft.display=saved.display;
            if(drafts.has(key))drafts.set(key,draft);
            error('展示已保存。',false);
        },'av-primary'));
        box.addEventListener('toggle',()=>{if(box.open)void paint().catch(e=>error(e.message));});
    }
    async function changed(){try{await onChange({section});}catch{} }
    async function saveDraft(draft){
        let saved;
        if(section==='identities'&&scopeMode==='chat'){
            if(draft.__editingScope!==scope())throw Error('聊天已切换。旧输入仍保留，请重新载入当前聊天资料后再保存。');
            saved=await identities.saveChatOverride(editing,scope(),{fields:draft.fields,enabled:true},{expectedRevision:draft.revision});
        }
        else saved=await repo().save(draft);
        const previous=draftKey();editing=saved.id;drafts.delete(previous);drafts.delete(draftKey());dirtyDrafts.delete(previous);dirtyDrafts.delete(draftKey());await changed();await render();error('资料已保存。',false);
    }
    async function chooseArchive(fromLegacyId){
        const originalScope=scope();
        if(!originalScope)throw Error('请先打开要保存固定外貌的聊天。');
        const save=async id=>{
            if(scope()!==originalScope)throw Error('聊天已切换，请重新选择角色。');
            const detail=await getArchiveSummary(id);
            if(scope()!==originalScope||detail?.selected?.character_id!==id)throw Error('所选角色已失效，请重新读取本聊天的角色档案。');
            const saved=await identities.freezeArchive(detail,{scope:originalScope,fromLegacyId});
            if(scope()!==originalScope)return;
            editing=saved.id;drafts.delete(draftKey());await changed();await render();
        };
        if(targetCharacter)return save(targetCharacter);
        const summary=await getArchiveSummary();
        if(scope()!==originalScope)throw Error('聊天已切换，请重新选择角色。');
        const legacy=fromLegacyId&&await identities.get(fromLegacyId);
        const people=(summary?.characters??[]).filter(row=>!row.blocked&&row.character_id&&(!legacy||legacy.archiveId===row.character_id));
        await choose('选择正式角色',people.map(row=>({id:row.character_id,name:row.name+' · '+row.character_id})),item=>save(item.id));
    }
    async function chooseOutfit(){
        if(targetCharacter){
            const detail=await getWardrobeDetail(targetCharacter);if(detail?.ok===false)throw Error(detail.error||'衣橱读取失败。');
            await choose('选择要复制的套装',(detail.outfits??[]).map(r=>({id:r.outfit_id,name:r.name,outfit:r})),async item=>{
                const saved=await wardrobe.fromArchiveOutfit(item.outfit,{characterId:targetCharacter});editing=saved.id;drafts.delete(draftKey());await changed();await render();
            });return;
        }
        const rows=await getWardrobeIndex();const people=Array.isArray(rows)?rows:rows?.characters??[];
        await choose('选择衣橱所属角色',people.map(r=>({id:r.character_id,name:r.name})),async person=>{
            const detail=await getWardrobeDetail(person.id);if(detail?.ok===false)throw Error(detail.error||'衣橱读取失败。');
            await choose('选择要复制的套装',(detail.outfits??[]).map(r=>({id:r.outfit_id,name:r.name,outfit:r})),async item=>{
                const saved=await wardrobe.fromArchiveOutfit(item.outfit,{characterId:person.id});editing=saved.id;drafts.delete(draftKey());await changed();await render();
            });
        });
    }
    async function choose(title,rows,callback){
        const content=dialog.querySelector('[data-av-content]');content.replaceChildren(el('h3',title));
        const list=el('div',undefined,'av-list');for(const row of rows)list.append(button(row.name??row.id,()=>callback(row)));if(!rows.length)list.append(el('p','当前没有可选资料。'));content.append(list,button('返回资料库',render));
    }
    function downloadPackage(rows){
        const blob=new host.Blob([JSON.stringify(repo().exportPackage(rows),null,2)],{type:'application/json'}),url=host.URL.createObjectURL(blob),a=el('a');a.href=url;a.download=section==='identities'?'AVS_入画人物.json':'AVS_公共服装.json';a.click();host.setTimeout(()=>host.URL.revokeObjectURL(url),5000);
    }
    function importFile(){
        const intent=section,opening=viewEpoch;
        const input=el('input');input.type='file';input.accept='.json,application/json';input.onchange=async()=>{
            const file=input.files?.[0];if(!file)return;try{
                if(file.size>24*1024*1024)throw Error('资料包超过24MB，请分批导入。');
                const raw=JSON.parse(await file.text());
                if(!dialog.open||viewEpoch!==opening||intent!==section)return;
                if(intent==='wardrobe'){
                    const plan=await wardrobe.prepareImport(raw);
                    for(const row of plan.rows)if(row.cover)await validateCover(clothingCoverBlob(row.cover));
                    if(dialog.open&&viewEpoch===opening&&intent===section)showWardrobeImport(plan);
                }else{
                    await identities.importPackage(raw);await changed();await render();error('资料已导入为新副本，原资料没有覆盖。',false);
                }
            }catch(e){if(viewEpoch===opening)error(e.message||'导入失败。');}
        };input.click();
    }
    function showWardrobeImport(plan){
        const epoch=++viewEpoch;
        releaseCovers();
        const content=dialog.querySelector('[data-av-content]');content.replaceChildren(el('h3','服装包导入预览'));
        content.append(el('p','共 '+plan.rows.length+' 套服装，确认前不会保存。外部套装编号作为来源记录，按本机编号保存。'));
        for(const row of plan.rows){
            const card=el('section',undefined,'av-item');card.append(el('h3',row.name),el('p',row.items.map(item=>item.slot+' · '+(item.name||'未命名')).join('、')||'没有服装明细。'));
            if(row.sourceId)card.append(el('p','来源编号：'+row.sourceId));
            if(row.sameName)card.append(el('p','本机同名：'+row.sameName+' 套。'));
            if(row.unknownFields.length)card.append(el('p','未识别或不导入的字段：'+row.unknownFields.join('、')));
            if(row.detachedPerson||row.detachedReference)card.append(el('p','外部展示人物和关联参考图不自动绑定本机编号。'));
            if(row.cover){const image=el('img',undefined,'av-cover');image.alt=row.name+'封面';image.loading='lazy';image.style.objectFit='contain';image.src=coverUrl(clothingCoverBlob(row.cover));card.append(image);}
            content.append(card);
        }
        const label=el('label','同名套装处理'),policy=el('select');
        for(const [value,name] of [['copy','另存新套装'],['skip','跳过同名'],['replace','覆盖唯一同名套装']]){
            const option=el('option',name);option.value=value;policy.append(option);
        }
        label.append(policy);content.append(label,button('确认导入服装',async()=>{
            if(!dialog.open||section!=='wardrobe'||viewEpoch!==epoch)throw Error('服装库已切换，请重新预览。');
            const saved=await wardrobe.applyPreparedImport(plan,{conflict:policy.value});
            if(saved.length){editing=saved[0].id;drafts.delete(draftKey());dirtyDrafts.delete(draftKey());await changed();}
            await render();error(saved.length?'已导入 '+saved.length+' 套服装。':'没有导入新套装。',false);
        },'av-primary'),button('取消导入',render));
    }
    function refresh(){
        if(disposed||busy)return;
        for(const key of [...drafts.keys()])if(!dirtyDrafts.has(key))drafts.delete(key);
        if(!dialog?.open)return;
        if(dirtyDrafts.has(draftKey()))error('资料已在别处更新。当前输入仍保留；可先复制输入，再点击“重新载入”查看新内容。');
        else void render().catch(e=>error(e.message));
    }
    const subscriptions=[identities.subscribe(refresh),wardrobe.subscribe(refresh)];
    return {open,close,refresh,dispose(){disposed=true;for(const unsubscribe of subscriptions)unsubscribe();close();dialog?.remove();style?.remove();drafts.clear();dirtyDrafts.clear();}};
}
