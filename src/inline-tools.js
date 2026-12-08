import {archiveScope} from './identity.js';
import {sourceAt} from './scene.js';
import {resolveInlineSelection} from './inline-source.js';
import {chatArtPath,readChatArt} from './chat-art.js';

export {resolveInlineSelection};

const hidden='pre,code,script,style,template,noscript,details,think,thinking,reasoning,[hidden],[aria-hidden="true"],button,input,textarea,select,.avs-inline-popup,.avs-inline-image-tools';
const actions=[['move','移动正文配图'],['redraw','重画这张'],['edit','修改画面要求'],['params','查看出图参数'],
    ['versions','查看历史版本'],['remove','移除正文配图']];
const imageSizes=[['fit','适屏'],['compact','较窄 · 320'],['wide','较宽 · 640'],['original','原尺寸']];
const sizeValues=new Set(imageSizes.map(([size])=>size));
const pictureDisplayPrefix='avs-workshop-chat-picture-display:';

/** Presentation stays local to a chat and a placed picture, even when it moves floors. */
export function createChatPictureDisplayStore(storage) {
    const key=(scope,id)=>pictureDisplayPrefix+JSON.stringify([scope,id]);
    const clean=value=>({size:sizeValues.has(value?.size)?value.size:'fit',collapsed:value?.collapsed===true});
    return {
        read(scope,id) {
            try {return clean(JSON.parse(storage?.getItem(key(scope,id))??'null'));}
            catch {return clean(null);}
        },
        write(scope,id,value) {
            const record=clean(value);
            if (!storage) throw Error('本机显示设置无法保存。');
            try {
                if (record.size==='fit'&&!record.collapsed) storage.removeItem(key(scope,id));
                else storage.setItem(key(scope,id),JSON.stringify(record));
            } catch {throw Error('本机显示设置无法保存。');}
            return record;
        }
    };
}

function selectedStoryText(selection) {
    const visible=selection?.toString?.().trim();
    if(!visible||selection.rangeCount!==1) return visible;
    const fragment=selection.getRangeAt(0).cloneContents();
    const inserted=[...fragment.querySelectorAll('.avs-inline-image-tools,.avs-inline-menu-button')];
    if(!inserted.length)return visible;
    for(const node of inserted)node.remove();
    for(const node of fragment.querySelectorAll('br,hr'))node.replaceWith('\n');
    for(const node of fragment.querySelectorAll('p,li,blockquote,div,section,article,h1,h2,h3,h4,h5,h6,td,th,dt,dd')){
        node.prepend('\n');node.append('\n');
    }
    return fragment.textContent.trim();
}

export function createInlineTools({host,context,onSelect,onImageAction,onError=()=>{}}) {
    const {document}=host;
    const documents=new Map(),frames=new Map(),decorations=new Map();
    let storage;
    try {storage=host.localStorage;} catch { /* The original picture remains available. */ }
    const displayStore=createChatPictureDisplayStore(storage);
    let popup,launcher,lightbox,suppressedPress,style,observer,scanPending=false,disposed=false,bound=false;
    const fail=error=>{try {onError(error instanceof Error?error:Error(String(error)));}catch{}};
    const close=(restore=false)=>{
        const button=launcher;popup?.remove();popup=undefined;launcher=undefined;
        if (restore) button?.focus?.({preventScroll:true});
    };
    const insideTools=element=>!!element?.closest?.('.avs-inline-popup,.avs-inline-menu-button');

    function indexFor(element,doc) {
        let root=element?.closest?.('.mes[mesid]') ?? (doc!==document?doc.defaultView?.frameElement?.closest?.('.mes[mesid]'):null);
        const chat=document.querySelector('#chat');
        while(root && root.parentElement!==chat)root=root.parentElement?.closest?.('.mes[mesid]');
        const index=root?.getAttribute?.('mesid');
        if (!/^\d+$/.test(index ?? '')) throw Error('无法确定这段内容所属的 AI 楼层。');
        return Number(index);
    }
    function snapshot(index) {
        const ctx=context(),message=ctx.chat?.[index];
        const source=sourceAt(ctx,index);
        return {source,scope:archiveScope(ctx),index,message,raw:message.mes,display:message.extra?.display_text,swipe:message.swipe_id ?? 0};
    }
    function validate(saved) {
        const ctx=context(),message=ctx.chat?.[saved.index];
        if (archiveScope(ctx)!==saved.scope || message!==saved.message || message?.mes!==saved.raw ||
            message?.extra?.display_text!==saved.display || (message?.swipe_id ?? 0)!==saved.swipe ||
            sourceAt(ctx,saved.index).readingPolicy!==saved.source.readingPolicy) {
            throw Error('聊天或回复版本已变化，请重新选择。');
        }
        return ctx;
    }
    function place(menu,x=20,y=80,trigger) {
        close();popup=menu;launcher=trigger;
        menu.className='avs-inline-popup';menu.setAttribute('role','menu');
        document.body.append(menu);
        const width=menu.getBoundingClientRect?.().width || 230;
        const height=menu.getBoundingClientRect?.().height || 160;
        menu.style.left=Math.max(8,Math.min(Number(x)||20,(host.innerWidth||360)-width-8))+'px';
        menu.style.top=Math.max(8,Math.min(Number(y)||80,(host.innerHeight||640)-height-8))+'px';
        menu.querySelector?.('button')?.focus({preventScroll:true});
    }
    function button(menu,label,callback,{action,restore=false,checked}={}) {
        const button=document.createElement('button');button.type='button';button.textContent=label;
        if(action) (button.dataset??={}).avsInlineAction=action;
        button.setAttribute('role',checked===undefined?'menuitem':'menuitemradio');
        if(checked!==undefined)button.setAttribute('aria-checked',String(checked));
        button.onclick=async event=>{
            event?.preventDefault();event?.stopPropagation();
            if (button.disabled) return;
            button.disabled=true;
            try {await callback();close(restore);}catch(error){fail(error);close(restore);}
        };
        menu.append(button);return button;
    }
    function selectionMenu(index,text,point={}) {
        const saved=snapshot(index),passage=resolveInlineSelection(saved.source,text);
        const menu=document.createElement('div'),label=document.createElement('p');
        label.textContent='第 '+index+' 楼 · '+text.trim().replace(/\s+/g,' ').slice(0,45);menu.append(label);
        for (const [queue,caption] of [[false,'画这段'],[true,'加入待画清单']]) button(menu,caption,()=>{
            validate(saved);return onSelect?.({index,passage,queue,source:saved.source});
        });
        button(menu,'收起',()=>close(true));place(menu,point.x,point.y);return {index,passage};
    }
    function pictureRecord(image,doc) {
        const index=indexFor(image,doc),ctx=context(),message=ctx.chat?.[index],scope=archiveScope(ctx);
        const id=image.dataset?.avsArtId;
        const entry=readChatArt(message).find(row=>row.id===id);
        if (!scope||!entry||!chatArtPath.test(entry.path??'')) throw Error('这张正文配图的记录已失效，请重新打开图库。');
        const base=host.location?.href ?? 'http://avs.invalid/';
        const src=image.getAttribute?.('src') || image.src;
        let actual;
        try {actual=new URL(src,base);}catch{}
        if(!actual || actual.origin!==new URL(base).origin || actual.pathname!=='/'+entry.path.replace(/^\//,'')||
            actual.search||actual.hash||actual.username||actual.password) {
            throw Error('正文图片与已保存的配图记录不一致，请重新打开图库。');
        }
        return {entry,index,scope,message,swipe:message.swipe_id??0,raw:message.mes,display:message.extra?.display_text,url:actual.href};
    }
    function checkPicture(image,doc,saved) {
        const ctx=context(),message=ctx.chat?.[saved.index];
        if (archiveScope(ctx)!==saved.scope||message!==saved.message||message.mes!==saved.raw||
            (message.swipe_id??0)!==saved.swipe||message.extra?.display_text!==saved.display) {
            throw Error('聊天或回复版本已变化，请重新选择。');
        }
        let current;
        try {current=pictureRecord(image,doc);}catch{throw Error('配图已变化，请重新打开菜单。');}
        if(current.index!==saved.index||current.entry.id!==saved.entry.id||
            current.entry.asset!==saved.entry.asset||current.entry.path!==saved.entry.path) {
            throw Error('配图已变化，请重新打开菜单。');
        }
        return current.entry;
    }
    function paintPicture(decoration,preference) {
        const {frame,more,image}=decoration;
        frame.dataset.avsSize=preference.size;
        frame.dataset.avsCollapsed=String(preference.collapsed);
        image.hidden=preference.collapsed;
        const label=preference.collapsed?'正文配图操作 · 已收起':'正文配图操作';
        if (more.getAttribute('aria-label')!==label) more.setAttribute('aria-label',label);
        const caption=preference.collapsed?'配图已收起 · ⋯':'⋯';
        if (more.textContent!==caption) more.textContent=caption;
        more.setAttribute('aria-expanded',String(!preference.collapsed));
    }
    function imageLightbox(image,doc,saved) {
        checkPicture(image,doc,saved);
        const focus=decorations.get(image)?.more;
        close();lightbox?.dialog.close();
        const dialog=document.createElement('dialog'),bar=document.createElement('header'),title=document.createElement('h2');
        const viewport=document.createElement('div'),display=document.createElement('img');
        const size=document.createElement('button'),dismiss=document.createElement('button');
        const label=String(saved.entry.label||'正文配图').slice(0,100);
        dialog.className='avs-inline-lightbox';title.textContent=label;dialog.setAttribute('aria-label',label);
        display.alt=label;display.src=saved.url;
        viewport.className='avs-inline-lightbox-image';viewport.dataset.avsSize='fit';
        viewport.append(display);
        size.type=dismiss.type='button';size.textContent='原尺寸';dismiss.textContent='关闭';
        (size.dataset??={}).avsInlineLightboxSize='';(dismiss.dataset??={}).avsInlineClose='';
        size.setAttribute('aria-pressed','false');
        size.onclick=()=>{
            try {checkPicture(image,doc,saved);}
            catch(error){dialog.close();fail(error);return;}
            const original=viewport.dataset.avsSize!=='original';
            viewport.dataset.avsSize=original?'original':'fit';size.textContent=original?'适屏':'原尺寸';
            size.setAttribute('aria-pressed',String(original));
        };
        dismiss.onclick=()=>dialog.close();
        bar.append(title,size,dismiss);dialog.append(bar,viewport);
        const current={dialog,image,doc,saved};lightbox=current;
        dialog.addEventListener('close',()=>{
            dialog.remove();
            if (lightbox===current) {lightbox=undefined;focus?.focus?.({preventScroll:true});}
        },{once:true});
        document.body.append(dialog);dialog.showModal();dismiss.focus({preventScroll:true});
    }
    function imageMenu(image,doc) {
        const saved=pictureRecord(image,doc),{entry,index,scope}=saved;
        const decoration=decorations.get(image),preference=displayStore.read(scope,entry.id);
        const apply=changes=>{
            checkPicture(image,doc,saved);
            const next=displayStore.write(scope,entry.id,{...displayStore.read(scope,entry.id),...changes});
            if (decoration) paintPicture(decoration,next);
        };
        const menu=document.createElement('div'),label=document.createElement('p');
        label.textContent=String(entry.label || '正文配图').slice(0,80);menu.append(label);
        button(menu,'查看原图',()=>imageLightbox(image,doc,saved),{action:'lightbox'});
        for (const [size,caption] of imageSizes) button(menu,caption,()=>apply({size,collapsed:false}),
            {action:size,checked:preference.size===size,restore:true});
        button(menu,preference.collapsed?'展开配图':'收起配图',()=>apply({collapsed:!preference.collapsed}),
            {action:'toggle',restore:true});
        for (const [action,caption] of actions) button(menu,caption,()=>{
            const latest=checkPicture(image,doc,saved);
            return onImageAction?.({action,entry:latest,messageIndex:index,scope:saved.scope});
        },{action});
        button(menu,'关闭菜单',()=>close(true),{action:'close'});
        const rect=image.getBoundingClientRect?.() ?? {left:20,top:80};
        const frame=doc!==document?doc.defaultView?.frameElement?.getBoundingClientRect?.():null;
        place(menu,rect.left+(frame?.left||0)+20,rect.top+(frame?.top||0)+20,decoration?.more);
    }
    function paragraphText(element) {
        const paragraph=element.closest?.('p,li,blockquote,h1,h2,h3,h4,h5,h6,td,th,dt,dd') ?? element.closest?.('.mes_text');
        if (!paragraph || paragraph.closest?.(hidden)) throw Error('请在 AI 回复的正文段落内选择。');
        const copy=paragraph.cloneNode(true);
        for (const node of copy.querySelectorAll?.(hidden+',img,iframe,.avs-inline-menu-button') ?? []) node.remove();
        return copy.textContent ?? '';
    }
    function attachDocument(doc) {
        if (!doc || documents.has(doc)) return;
        let localStyle,localObserver;
        if(doc!==document && doc.head && style){localStyle=doc.createElement('style');localStyle.textContent=style.textContent;doc.head.append(localStyle);}
        const selected=event=>{
            const element=event.target?.nodeType===1?event.target:event.target?.parentElement;
            if (insideTools(element) || element?.closest?.(hidden)) return;
            if (doc===document && !element?.closest?.('.mes_text')) return;
            const selection=doc.defaultView?.getSelection?.() ?? (doc===document?host.getSelection?.():null);
            const text=selectedStoryText(selection);
            if (!text || selection.isCollapsed) return;
            try {
                const start=selection.anchorNode?.nodeType===1?selection.anchorNode:selection.anchorNode?.parentElement;
                const end=selection.focusNode?.nodeType===1?selection.focusNode:selection.focusNode?.parentElement;
                const index=indexFor(start,doc);
                if (indexFor(end,doc)!==index) throw Error('一次请选择同一条 AI 回复内的正文。');
                selectionMenu(index,text,{x:event.clientX,y:event.clientY});
            }catch(error){if(element?.closest?.('.mes_text') || doc!==document)fail(error);}
        };
        const double=event=>{
            const element=event.target?.nodeType===1?event.target:event.target?.parentElement;
            if (!element || insideTools(element) || element.closest?.(hidden+',img')) return;
            try {selectionMenu(indexFor(element,doc),paragraphText(element),{x:event.clientX,y:event.clientY});}
            catch(error){if(element.closest?.('.mes_text') || doc!==document)fail(error);}
        };
        let press;
        const clearPress=()=>{if(press)host.clearTimeout(press.timer);press=undefined;};
        const pressStart=event=>{
            clearPress();
            const image=event.target;
            if (event.isPrimary===false) return;
            suppressedPress=undefined;
            if (event.button>0||!decorations.has(image)) return;
            const {pointerId,clientX,clientY}=event;
            press={pointerId,clientX,clientY,timer:host.setTimeout(()=>{
                press=undefined;suppressedPress=image;
                try {imageMenu(image,doc);}catch(error){fail(error);}
            },550)};
        };
        const pressMove=event=>{
            if(press&&press.pointerId===event.pointerId&&Math.hypot(event.clientX-press.clientX,event.clientY-press.clientY)>10)clearPress();
        };
        const pressEnd=event=>{if(press&&press.pointerId===event.pointerId)clearPress();};
        const contextMenu=event=>{
            const image=event.target;if(!decorations.has(image))return;
            event.preventDefault();event.stopPropagation();clearPress();
            if(suppressedPress===image&&popup)return;
            suppressedPress=image;
            try {imageMenu(image,doc);}catch(error){fail(error);}
        };
        const clickImage=event=>{
            // A held touch can synthesize a click after the popup has appeared under
            // the same finger. Consume that click even when it targets a menu item.
            if(suppressedPress&&(event.detail>0||event.pointerType==='touch')&&
                (event.target===suppressedPress||popup?.contains(event.target))){
                suppressedPress=undefined;
                event.preventDefault();event.stopImmediatePropagation();
                return;
            }
            const image=event.target;if(!decorations.has(image))return;
            event.preventDefault();event.stopPropagation();
            try {imageLightbox(image,doc,pictureRecord(image,doc));}catch(error){fail(error);}
        };
        const escape=event=>{if(event.key==='Escape'&&popup){event.preventDefault?.();close(true);}};
        const outside=event=>{if(popup&&!popup.contains(event.target)&&!insideTools(event.target))close();};
        const down=event=>{outside(event);pressStart(event);};
        const up=event=>{pressEnd(event);selected(event);};
        doc.addEventListener('pointerup',up);doc.addEventListener('dblclick',double);
        doc.addEventListener('keydown',escape);doc.addEventListener('pointerdown',down,true);
        doc.addEventListener('pointermove',pressMove);doc.addEventListener('pointercancel',pressEnd);
        doc.addEventListener('click',clickImage,true);doc.addEventListener('contextmenu',contextMenu,true);
        doc.addEventListener('load',schedule,true);
        if(doc!==document && host.MutationObserver){localObserver=new host.MutationObserver(schedule);localObserver.observe(doc.body,{childList:true,subtree:true});}
        documents.set(doc,()=>{
            doc.removeEventListener('pointerup',up);doc.removeEventListener('dblclick',double);
            doc.removeEventListener('keydown',escape);doc.removeEventListener('pointerdown',down,true);
            doc.removeEventListener('pointermove',pressMove);doc.removeEventListener('pointercancel',pressEnd);
            doc.removeEventListener('click',clickImage,true);doc.removeEventListener('contextmenu',contextMenu,true);
            clearPress();
            doc.removeEventListener('load',schedule,true);localObserver?.disconnect();localStyle?.remove();
        });
    }
    function decorate(doc) {
        // ST's message sanitizer prefixes CSS classes with "custom-". The
        // saved image ID survives; imageMenu still verifies chat, ID and path.
        for (const image of doc.querySelectorAll?.('img[data-avs-art-id]') ?? []) {
            const known=decorations.get(image);
            if(known?.frame===image.parentNode)continue;
            let saved;
            try {saved=pictureRecord(image,doc);}catch{continue;}
            if(known){known.more.onclick=null;known.frame.remove();decorations.delete(image);}
            const old=image.closest?.('.avs-inline-image-tools');
            if(old?.parentNode){old.parentNode.insertBefore(image,old);old.remove();}
            const frame=doc.createElement('span'),more=doc.createElement('button');
            frame.className='avs-inline-image-tools';
            more.className='avs-inline-menu-button';more.type='button';more.textContent='⋯';
            more.title='查看、设置显示或管理此配图';
            more.setAttribute('aria-haspopup','menu');
            image.parentNode?.insertBefore(frame,image);frame.append(more,image);
            more.onclick=event=>{event.preventDefault();event.stopPropagation();try{imageMenu(image,doc);}catch(error){fail(error);}};
            const record={frame,more,image};
            decorations.set(image,record);
            paintPicture(record,displayStore.read(saved.scope,saved.entry.id));
        }
    }
    function scan() {
        scanPending=false;if(disposed)return;
        if (lightbox) {
            const {dialog,image,doc,saved}=lightbox;
            try {
                if(image.isConnected===false)throw Error();
                checkPicture(image,doc,saved);
            }catch{dialog.close();}
        }
        for(const [image,{more}]of decorations)if(image.isConnected===false){more.onclick=null;decorations.delete(image);}
        decorate(document);
        for (const [frame,record] of frames) {
            let current;try{current=frame.contentDocument;}catch{}
            if(frame.isConnected===false || current!==record.document){documents.get(record.document)?.();documents.delete(record.document);frame.removeEventListener('load',record.load);frames.delete(frame);}
        }
        for (const frame of document.querySelectorAll?.('#chat iframe') ?? []) {
            if (frame.closest?.('[hidden],[aria-hidden="true"]')) continue;
            let child;try{child=frame.contentDocument;if(!child?.body)continue;void child.location?.href;}catch{continue;}
            attachDocument(child);decorate(child);
            if(!frames.has(frame)){
                const load=()=>schedule();frame.addEventListener('load',load);frames.set(frame,{document:child,load});
            }
        }
    }
    function schedule() {
        if(scanPending||disposed)return;scanPending=true;
        (host.queueMicrotask ?? globalThis.queueMicrotask)(scan);
    }
    function bind() {
        if(bound||disposed)return;bound=true;
        style=document.createElement('style');style.textContent=`
.avs-inline-image-tools{display:inline-block;position:relative;max-width:100%;min-width:44px;min-height:44px;vertical-align:middle;overflow:auto;user-select:none}
.avs-inline-image-tools>img[data-avs-art-id]{display:block;max-width:100%;height:auto;border-radius:6px;cursor:zoom-in}
.avs-inline-image-tools[data-avs-size="compact"]{max-width:min(320px,100%)}
.avs-inline-image-tools[data-avs-size="wide"]{max-width:min(640px,100%)}
.avs-inline-image-tools[data-avs-size="original"]{max-height:min(70dvh,900px)}
.avs-inline-image-tools[data-avs-size="original"]>img[data-avs-art-id]{max-width:none;max-height:none;width:auto}
.avs-inline-image-tools>img[data-avs-art-id][hidden]{display:none!important}
.avs-inline-menu-button{position:sticky;z-index:1;top:0;left:0;display:block;min-width:44px;min-height:44px;border:1px solid #b9deee;border-radius:9px;background:#ffffffed;color:#3b7195;font:16px system-ui,sans-serif;cursor:pointer}
.avs-inline-menu-button:focus-visible,.avs-inline-lightbox button:focus-visible{outline:2px solid #70c3e5;outline-offset:-3px}
.avs-inline-popup{position:fixed;z-index:2147483645;max-width:min(300px,calc(100vw - 16px));max-height:calc(100dvh - 16px);overflow:auto;border:1px solid #b8dce9;border-radius:10px;background:#fff;color:#24415d;box-shadow:0 8px 36px #153f553d;padding:8px;font:14px/1.5 "AVS UI Sans",system-ui,sans-serif}
.avs-inline-popup p{margin:6px 8px 8px;font-size:13px;white-space:normal}
.avs-inline-popup button{display:block;width:100%;min-height:44px;text-align:left;border:0;border-radius:6px;background:transparent;color:inherit;padding:8px 12px;font:inherit;cursor:pointer}
.avs-inline-popup button:hover,.avs-inline-popup button:focus-visible,.avs-inline-popup [aria-checked="true"]{background:#d9f0fc;outline:2px solid #70c3e5;outline-offset:-2px}
.avs-inline-lightbox{box-sizing:border-box;position:fixed;inset:4dvh 0 auto;margin:0 auto;width:min(96vw,1000px);max-width:none;max-height:92dvh;overflow:hidden;border:1px solid #b8dce9;border-radius:12px;background:#fff;color:#24415d;padding:10px;font:14px/1.5 "AVS UI Sans",system-ui,sans-serif}
.avs-inline-lightbox[open]{display:flex;flex-direction:column}
.avs-inline-lightbox::backdrop{background:#102437a8}
.avs-inline-lightbox header{display:flex;align-items:center;gap:6px;min-width:0;margin-bottom:8px}
.avs-inline-lightbox h2{font-size:15px;font-weight:600;line-height:1.25;min-width:0;flex:1;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.avs-inline-lightbox button{min-width:44px;min-height:44px;padding:4px 8px;font:inherit;color:inherit;background:#fff;border:1px solid #b8dce9;border-radius:6px}
.avs-inline-lightbox-image{min-height:0;overflow:auto;overscroll-behavior:contain}
.avs-inline-lightbox-image>img{display:block;margin:auto;max-width:100%;max-height:calc(92dvh - 88px);width:auto;height:auto;object-fit:contain}
.avs-inline-lightbox-image[data-avs-size="original"]>img{max-width:none;max-height:none;margin:0}
`;
        document.head.append(style);attachDocument(document);scan();
        if(host.MutationObserver){observer=new host.MutationObserver(schedule);observer.observe(document.querySelector('#chat')??document.body,{childList:true,subtree:true});}
    }
    return {bind,showSelection(index,text,options={}){try{return selectionMenu(index,text,options);}catch(error){fail(error);return null;}},
        refresh:schedule,close,dispose(){
            disposed=true;observer?.disconnect();close();lightbox?.dialog.close();style?.remove();
            for(const remove of documents.values())remove();documents.clear();
            for(const [frame,{load}]of frames)frame.removeEventListener('load',load);frames.clear();
            for(const [image,{frame,more}]of decorations){
                more.onclick=null;image.hidden=false;
                if(image.parentNode===frame&&frame.parentNode)frame.parentNode.insertBefore(image,frame);
                frame.remove();
            }
            decorations.clear();
        }};
}
