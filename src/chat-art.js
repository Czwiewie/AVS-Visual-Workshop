import {sourceAt} from './scene.js';
import {visualStatePassage} from './visual-state.js';
import {chatArtStory,chatArtQuote,locateStoryRange} from './chat-art-story.js';
import {chooseReader,hiddenReadingNode,inspectReaders,watchChatReaders} from './chat-art-frontend.js';
import {replyReader} from './reply-reading.js';
import {archiveScope} from './identity.js';

const chatArtKey = 'avsInlineArt';
const chatArtSlot = '__AVS_CHAT_ART_RENDERER__';
const chatArtPath = /^\/?user\/images\/AVS\/avs-[\w-]+\.(?:png|jpg|jpeg|webp)$/;
const artBlockTags = 'p,li,blockquote,div,section,article,h1,h2,h3,h4,h5,h6,td,th,dt,dd';
const artHiddenTags = 'wave_options,options,choices,choice,status,statusbar,status_bar,stats,memory,updatevariable,imgthink,image_prompt,img_prompt,comic_plan,pre,code,script,style,textarea,button,input,option,select,template,noscript,iframe,svg,canvas,details,.avs-inline-image-tools,think,thinking,reasoning,summary,[hidden],[aria-hidden=true]';

export function chatArtBlocks(document,html,ctx) {
    const template = document.createElement('template');
    template.innerHTML = html;
    return {template,blocks:collectChatArtBlocks(document,template.content,ctx)};
}
function collectChatArtBlocks(document,root,ctx){
    const rules=replyReader.config(ctx).rules,custom=Object.keys(rules).length>0;
    const required=new Set(['pre','code','script','style','textarea','button','input','option','select','template',
        'noscript','iframe','svg','canvas','summary']);
    const selector=custom?artHiddenTags.split(',').filter(t=>required.has(t)||rules[t]!=='narrative').join(','):artHiddenTags;
    const visibility=new WeakMap();
    const hidden=element=>{
        if(!element)return false;
        if(root.isConnected){
            if(!visibility.has(element))visibility.set(element,hiddenReadingNode(element,root.parentElement));
            if(visibility.get(element))return true;
        }
        if(element.closest('[data-avs-pending-art]'))return true;
        if(element.closest(selector))return true;
        if(custom)for(let el=element;el&&el!==root;el=el.parentElement){
            const name=el.localName?.toLowerCase();
            if(name&&Object.hasOwn(rules,name)&&rules[name]!=='narrative')return true;
        }
        return false;
    };
    const walker=document.createTreeWalker(root,5);
    const blocks=[];
    let lineBreak=false;
    for (let node=walker.nextNode();node;node=walker.nextNode()) {
        if (node.nodeType===1) {
            if (['BR','HR'].includes(node.tagName) && !hidden(node)) lineBreak=true;
            continue;
        }
        if (hidden(node.parentElement)) continue;
        const owner=node.parentElement?.closest(artBlockTags) ?? root;
        let block=blocks.at(-1);
        if (!block || block.owner!==owner || lineBreak) {
            if (!node.data.trim()) continue;
            block={owner,text:'',parts:[]};
            blocks.push(block);
        }
        lineBreak=false;
        block.parts.push({node,start:block.text.length});
        block.text+=node.data;
    }
    return blocks;
}

export function resolveChatArtAnchor(blocks,anchor) {
    if (typeof anchor?.text!=='string' || !anchor.text || !Number.isInteger(anchor.offset) ||
        anchor.offset<0 || anchor.offset>anchor.text.length) return -1;
    const matches=blocks.map((block,i)=>block.text===anchor.text ? i : -1).filter(i=>i>=0);
    if (anchor.context?.version===1) {
        if (anchor.context.document===chatArtDocumentKey(blocks) && blocks[anchor.block]?.text===anchor.text) return anchor.block;
        const contextual=matches.filter(i=>(blocks[i-1]?.text ?? null)===anchor.context.previous &&
            (blocks[i+1]?.text ?? null)===anchor.context.next);
        return contextual.length===1 ? contextual[0] : matches.length===1 ? matches[0] : -1;
    }
    // Old saved images did not record context. Preserve their original-index behavior.
    if (blocks[anchor.block]?.text===anchor.text) return anchor.block;
    return matches.length===1 ? matches[0] : -1;
}

function chatArtDocumentKey(blocks) {
    let left=2166136261, right=5381;
    for (const block of blocks) {
        const text=block.text.length+':'+block.text;
        for (let i=0;i<text.length;i++) {
            left=Math.imul(left^text.charCodeAt(i),16777619);
            right=Math.imul(right,33)^text.charCodeAt(i);
        }
    }
    return (left>>>0).toString(16)+':'+(right>>>0).toString(16);
}

export function makeChatArtAnchor(blocks,block,offset) {
    const text=blocks[block]?.text;
    if (typeof text!=='string' || !Number.isInteger(offset) || offset<0 || offset>text.length) {
        throw Error('请重新选择有效的正文位置。');
    }
    return {block,text,offset:chatArtCaret(text,offset),context:{version:1,document:chatArtDocumentKey(blocks),
        previous:blocks[block-1]?.text ?? null,next:blocks[block+1]?.text ?? null}};
}

function chatArtCaret(text,offset) {
    // A click must not split a UTF-16 surrogate pair.
    return /[\udc00-\udfff]/.test(text[offset] ?? '') ? offset-1 : offset;
}

export function renderChatArt(document,html,entries,ctx,message) {
    if (!entries.length) return html;
    const {template,blocks}=chatArtBlocks(document,html,ctx);
    return placeChatArt(document,blocks,entries,ctx,message)?template.innerHTML:html;
}
function locateChatArt(blocks,entries,ctx,message,story){
    const renderable=[];
    for(const [index,entry] of entries.entries()){
        if(typeof entry?.path!=='string'||!chatArtPath.test(entry.path))continue;
        const projected=entry.anchor?.context?.story===1&&message;
        const rows=projected?(story??=chatArtStory(blocks,message,ctx)):blocks;
        const id=resolveChatArtAnchor(rows,entry.anchor);
        if(id<0)continue;
        const block=projected?rows[id].block:id;
        const offset=(projected?rows[id].start:0)+chatArtCaret(rows[id].text,entry.anchor.offset);
        renderable.push({entry,index,block,offset});
    }
    // Both legacy and new anchors share the actual host text-node coordinates.
    renderable.sort((a,b)=>b.block-a.block || b.offset-a.offset || b.index-a.index);
    return renderable;
}
function artImage(document,entry,origin=''){
    const image=document.createElement('img');
    image.className='avs-chat-inline-art';
    image.alt=String(entry.label || 'AVS 配图').slice(0,100);
    image.loading='lazy';
    // A reader may define its own <base>. Frame assets always belong to ST.
    image.src=origin+'/'+entry.path.replace(/^\//,'');
    if (typeof entry.id==='string' && /^[\w:-]{1,180}$/.test(entry.id)) {
        (image.dataset ??= {}).avsArtId=entry.id;
    }
    return image;
}
function placeChatArt(document,blocks,entries,ctx,message,renderable=locateChatArt(blocks,entries,ctx,message),origin=''){
    for (const {entry,block,offset} of renderable) {
        const section=blocks[block];
        const part=section.parts.findLast(({start})=>start<offset) ?? section.parts[0];
        const image=artImage(document,entry,origin);
        const after=part.node.splitText(offset-part.start);
        after.parentNode.insertBefore(image,after);
    }
    return renderable.length;
}

function liveSurface(holder,inventory,ctx,message){
    return chooseReader(holder,inventory,root=>{
        const visible=collectChatArtBlocks(root.ownerDocument,root,ctx);
        return {visible,blocks:chatArtStory(visible,message,ctx)};
    });
}

function atOffset(image,block,offset){
    // Inline tools can wrap a mounted image. Compare against the surrounding
    // text nodes rather than relying on a particular wrapper or sibling count.
    if(!block.owner.contains(image))return false;
    const left=block.parts.findLast(p=>p.start<offset);
    const right=block.parts.find(p=>p.start>=offset&&p.node.data.length);
    return (!left||left.start+left.node.data.length===offset&&(left.node.compareDocumentPosition(image)&4))&&
        (!right||(right.node.compareDocumentPosition(image)&2));
}

function refreshChatArt(holder,entries,ctx,message){
    const inventory=inspectReaders(holder);
    const {root,visible,blocks,state}=entries.length?liveSurface(holder,inventory,ctx,message):{};
    const plan=state==='ready'?locateChatArt(visible,entries,ctx,message,blocks):[];
    const targets=new Map(plan.map(p=>[p.entry.id,p])),placed=new Set();
    const origin=holder.ownerDocument.location.origin;
    const pending=entries.filter(e=>!targets.has(e.id));
    let tray=holder.querySelector(':scope > [data-avs-pending-art="1"]');
    for(const container of [holder,...inventory.documents]){
        for(const image of container.querySelectorAll('img[data-avs-art-id]')){
            const id=image.dataset.avsArtId,location=targets.get(id);
            let src;
            try{src=new URL(image.src);}catch{continue;}
            if(src.origin!==origin||!chatArtPath.test(src.pathname))continue;
            const inTray=tray?.contains(image);
            const entry=location?.entry??pending.find(e=>e.id===id);
            const correct=location?!inTray&&root.contains(image)&&atOffset(image,visible[location.block],location.offset):inTray;
            if(!placed.has(id)&&entry&&src.pathname==='/'+entry.path.replace(/^\//,'')&&correct){
                placed.add(id);
            }else (image.closest('.avs-inline-image-tools')??image).remove();
        }
    }
    const missing=plan.filter(p=>!placed.has(p.entry.id));
    if(missing.length)placeChatArt(root.ownerDocument,visible,entries,ctx,message,missing,origin);
    if(pending.length){
        const doc=holder.ownerDocument;
        if(!tray){
            tray=doc.createElement('div');tray.dataset.avsPendingArt='1';
            const note=doc.createElement('small');
            note.textContent='配图已保存，正文位置待确认。可在配图菜单中移动或移除。';
            tray.append(note);holder.append(tray);
        }
        for(const entry of pending)if(!placed.has(entry.id))tray.append(artImage(doc,entry,origin));
    }else tray?.remove();
    // Stay subscribed while another swipe owns the attachments. A reader
    // may change swipe in place without replacing the outer ST message.
    const any=readChatArt(message).length || Array.isArray(message?.swipe_info)&&message.swipe_info.some(s=>readChatArt(s).length);
    return any?inventory.documents:[];
}

function storyAnchor(rows,index,offset,fallback){
    const anchor=makeChatArtAnchor(rows,index,offset);
    anchor.context.story=1;
    if(fallback)anchor.context.fallback=true;
    return anchor;
}

function readChatArt(message) {
    return Array.isArray(message?.extra?.[chatArtKey]) ? message.extra[chatArtKey].filter(entry=>entry && typeof entry.id==='string') : [];
}

export function createChatArtSaveVerifier(host,ctx,target) {
    if (archiveScope(ctx)!==target.scope) throw Error('聊天已切换，请重新打开插入窗口。');
    const chatId=ctx.chatId || ctx.getCurrentChatId?.();
    const group=!!ctx.groupId;
    const character=ctx.characters?.[ctx.characterId];
    if (!chatId || !group && !character?.avatar) throw Error('无法定位聊天存档，请重新打开聊天后再插入。');
    const path=group ? '/api/chats/group/get' : '/api/chats/get';
    const body=JSON.stringify(group ? {id:chatId} : {ch_name:character.name,file_name:chatId,avatar_url:character.avatar});
    const headers=ctx.getRequestHeaders();
    return async entries=>{
        const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),15000);
        let rows;
        try {
            const response=await host.fetch(path,{method:'POST',headers,body,credentials:'same-origin',cache:'no-store',
                redirect:'error',signal:controller.signal});
            if (!response.ok) throw Error('HTTP '+response.status);
            rows=await response.json();
            if (!Array.isArray(rows)) throw Error('聊天存档格式无效');
        } catch(error) {
            const uncertain=Error('无法确认正文配图是否已保存，请重新加载聊天核对后再重试。'+
                (controller.signal.aborted ? '（检查超时）' : '（'+error.message+'）'));
            uncertain.chatArtSaveUncertain=true;
            throw uncertain;
        } finally {clearTimeout(timeout);}
        const saved=rows[target.index+(Object.hasOwn(rows[0] ?? {},'chat_metadata') ? 1 : 0)];
        if (!saved || saved.mes!==target.raw || (saved.swipe_id ?? 0)!==target.swipe ||
            saved.extra?.display_text!==target.display) {
            const uncertain=Error('聊天存档中的楼层或回复版本已变化，无法确认配图是否保存，请重新加载聊天核对。');
            uncertain.chatArtSaveUncertain=true;
            throw uncertain;
        }
        const equal=value=>JSON.stringify(value)===JSON.stringify(entries);
        if (!equal(saved.extra?.[chatArtKey]) || target.message.swipe_info?.[target.swipe] &&
            !equal(saved.swipe_info?.[target.swipe]?.extra?.[chatArtKey])) {
            throw Error('正文配图未成功保存到聊天存档，本次修改已撤回，请检查酒馆存储后再试。');
        }
    };
}

/** Keep the same visible story paragraph while ST rebuilds a message and its iframes. */
export function guardChatScroll(host) {
    const noop=()=>{};
    const chat=host?.document?.querySelector?.('#chat');
    if (!chat?.getBoundingClientRect || !chat.querySelectorAll ||
        chat.scrollHeight-chat.scrollTop-chat.clientHeight<24) return noop;
    const top=chat.getBoundingClientRect().top;
    const anchor=[...chat.querySelectorAll(':scope > .mes')].find(node=>node.getBoundingClientRect().bottom>top+8);
    const id=anchor?.getAttribute?.('mesid');
    if (!/^\d+$/.test(id ?? '')) return noop;
    const offset=anchor.getBoundingClientRect().top-top;
    host.__AVS_CHAT_SCROLL_GUARD__?.();
    let stopped=false,resize,mutation,frame;
    const timers=[], later=host.setTimeout?.bind(host) ?? setTimeout,clear=host.clearTimeout?.bind(host) ?? clearTimeout;
    const stop=()=>{
        if (stopped) return;
        stopped=true;
        for (const timer of timers) clear(timer);
        if (frame!==undefined) host.cancelAnimationFrame?.(frame);
        resize?.disconnect();mutation?.disconnect();
        for (const name of ['wheel','touchmove','pointerdown','keydown']) chat.removeEventListener?.(name,stop);
        chat.removeEventListener?.('load',fix,true);
        if (host.__AVS_CHAT_SCROLL_GUARD__===stop) delete host.__AVS_CHAT_SCROLL_GUARD__;
    };
    const fix=()=>{
        if (stopped || chat.isConnected===false) return stop();
        const current=chat.querySelector?.(':scope > .mes[mesid="'+id+'"]');
        if (!current) return stop();
        const delta=current.getBoundingClientRect().top-chat.getBoundingClientRect().top-offset;
        if (Number.isFinite(delta) && Math.abs(delta)>1) chat.scrollTop+=delta;
    };
    host.__AVS_CHAT_SCROLL_GUARD__=stop;
    for (const name of ['wheel','touchmove','pointerdown','keydown']) chat.addEventListener?.(name,stop,{passive:true});
    chat.addEventListener?.('load',fix,true);
    if (host.requestAnimationFrame) frame=host.requestAnimationFrame(fix);
    else timers.push(later(fix,0));
    for (const delay of [60,300,800,1600,3000]) timers.push(later(fix,delay));
    try {
        if (host.ResizeObserver) {
            resize=new host.ResizeObserver(fix);
            for (const node of chat.querySelectorAll(':scope > .mes')) resize.observe(node);
        }
        if (host.MutationObserver) {
            mutation=new host.MutationObserver(()=>{
                fix();
                for (const node of chat.querySelectorAll(':scope > .mes')) resize?.observe(node);
            });
            mutation.observe(chat,{childList:true,subtree:true});
        }
    } catch { /* Observers are optional; bounded retries still protect ordinary rebuilds. */ }
    timers.push(later(stop,4500));
    return stop;
}

export async function persistChatArt(context,target,update,verifySaved,host) {
    const current=context();
    const {message,index,scope,swipe,raw,display}=target;
    if (archiveScope(current)!==scope || current.chat[index]!==message || message.mes!==raw ||
        (message.swipe_id ?? 0)!==swipe || message.extra?.display_text!==display) {
        throw Error('楼层或回复版本已变更，请重新定位。');
    }
    const old=message.extra, swipeInfo=message.swipe_info?.[swipe], oldSwipe=swipeInfo?.extra;
    const next=update(readChatArt(message));
    message.extra={...old,[chatArtKey]:next};
    if (swipeInfo) swipeInfo.extra={...oldSwipe,[chatArtKey]:next};
    try {
        await current.saveChat();
        if (verifySaved) await verifySaved(next);
    }
    catch(error) {
        if (!error.chatArtSaveUncertain) {
            if (message.extra?.[chatArtKey]===next) message.extra=old;
            if (swipeInfo?.extra?.[chatArtKey]===next) swipeInfo.extra=oldSwipe;
        }
        throw error;
    }
    const latest=context();
    if (archiveScope(latest)===scope && latest.chat[index]===message &&
        message.mes===raw && (message.swipe_id ?? 0)===swipe) {
        guardChatScroll(host);
        latest.updateMessageBlock(index,message);
    }
}

async function uploadChatArt(host,ctx,blob,id,beforeUpload) {
    const format=({'image/png':'png','image/jpeg':'jpg','image/webp':'webp'})[blob?.type];
    if (!format) throw Error('所选图片须为 PNG、JPEG 或 WebP。');
    const image=await new Promise((resolve,reject)=>{
        const reader=new host.FileReader();
        reader.onload=()=>resolve(String(reader.result).split(',')[1]);
        reader.onerror=()=>reject(Error('无法读取图库图片。'));
        reader.readAsDataURL(blob);
    });
    beforeUpload?.();
    const filename='avs-'+id;
    const response=await host.fetch('/api/images/upload',{
        method:'POST',headers:ctx.getRequestHeaders(),credentials:'same-origin',redirect:'error',
        body:JSON.stringify({image,format,ch_name:'AVS',filename})
    });
    if (!response.ok) throw Error('酒馆保存图片失败 · HTTP '+response.status);
    const {path}=await response.json();
    if (typeof path!=='string' || path.replace(/^\//,'')!=='user/images/AVS/'+filename+'.'+format) {
        throw Error('酒馆未返回有效的图片路径。');
    }
    return path;
}

export function createChatArtView({host,field,context,busy,uniqueId,confirm,onInserted}) {
    const {document,Option}=host;
    let capture, request, target, blocks=[], operating=false, registration, mustChoose=false, observer, disposed=false;
    const uncertainTargets=new WeakMap();
    const modal=()=>field('chatArtDialog');
    const status=text=>{field('chatArtStatus').textContent=text;};
    const isStory=message=>!!message?.mes?.trim() && !message.is_system && !message.extra?.isSmallSys;
    const unconfirmed=()=>{
        const pending=target?.message && uncertainTargets.get(target.message);
        return pending && pending.scope===target.scope && pending.swipe===target.swipe && pending.raw===target.raw &&
            pending.display===target.display;
    };
    const uncertainNotice='上一轮正文配图尚未确认保存，请先重新加载聊天核对，再进行插入或移除。';
    async function saveEntries(update) {
        if (unconfirmed()) throw Error(uncertainNotice);
        const attempted=target;
        try {
            await persistChatArt(context,attempted,update,createChatArtSaveVerifier(host,context(),attempted),host);
            uncertainTargets.delete(attempted.message);
            observer?.refresh(attempted.index);
        } catch(error) {
            if (error.chatArtSaveUncertain) uncertainTargets.set(attempted.message,attempted);
            throw error;
        }
    }

    // Read only the selected host floor. If the host cannot yield HTML, the
    // visible ST message or the one recognised reader is still authoritative.
    function readFloor(ctx,index){
        mountFallback();
        const message=ctx.chat[index];
        const holder=document.querySelector?.('#chat > .mes[mesid="'+index+'"] .mes_text');
        const display=message.extra?.display_text, raw=message.mes;
        if(holder?.querySelectorAll){
            if(holder.querySelector('#curEditTextarea'))return {blocks:[],state:'loading',fallback:true};
            const inventory=inspectReaders(holder);
            const view=liveSurface(holder,inventory,ctx,message);
            // A formatter's pre-render HTML may include text that CSS or a
            // sandbox removed. It cannot override an existing live surface.
            if(view.state!=='empty'||holder.textContent?.trim()||holder.querySelector('iframe')){
                return {blocks:view.blocks,state:view.state,fallback:true};
            }
        }
        let html,fallback;
        capture={index};
        try{
            const result=ctx.messageFormatting?.(display??raw,message.name,false,message.is_user,index,{},false);
            fallback=capture.html===undefined;
            html=capture.html??result;
        }finally{capture=undefined;}
        const visible=typeof html==='string'&&html.trim()?chatArtBlocks(document,html,ctx).blocks:[];
        const rows=chatArtStory(visible,message,ctx);
        return {blocks:rows,state:rows.length?'ready':'empty',fallback};
    }

    // Formatting hooks run before complex chat cards finish mounting. Watch
    // for later reflows without ever assigning HTML to a live reply.
    function mountFallback(){
        if(observer||disposed||!host.MutationObserver)return;
        const chat=document.querySelector?.('#chat');
        if(!chat?.addEventListener)return;
        observer=watchChatReaders(host,chat,(holder,index)=>{
            const ctx=context(),message=ctx.chat?.[index];
            const seen=new Set();
            const entries=readChatArt(message).filter(e=>{
                if(!/^[\w:-]{1,180}$/.test(e.id)||seen.has(e.id)||typeof e.path!=='string'||!chatArtPath.test(e.path)||
                    e.swipe!=null&&e.swipe!==(message.swipe_id??0))return false;
                seen.add(e.id);return true;
            });
            if(!entries.length&&!holder.querySelector('img[data-avs-art-id],[data-avs-pending-art],iframe'))return;
            return refreshChatArt(holder,entries,ctx,message);
        });
    }

    function attach() {
        const ctx=context(), formatter=ctx.messageFormatter;
        if (!ctx.updateMessageBlock || !ctx.saveChat || !ctx.getRequestHeaders) {
            throw Error('插入正文需要 SillyTavern 1.19.0 的消息排版接口。');
        }
        mountFallback();
        if(!formatter?.addHook)return;
        const binding=host[chatArtSlot] ??= {formatters:new WeakSet()};
        registration=binding;
        binding.apply=(html,meta)=>{
            if (meta.isSystem || meta.isReasoning || !/^\d+$/.test(String(meta.messageId))) return html;
            const index=Number(meta.messageId);
            if (capture?.index===index) {capture.html=html;return html;}
            const message=context().chat[index];
            const entries=readChatArt(message).filter(e=>e.swipe==null||e.swipe===(message?.swipe_id??0));
            return entries.length ? renderChatArt(document,html,entries,context(),message) : html;
        };
        if (!binding.formatters.has(formatter)) {
            formatter.addHook((html,meta)=>binding.apply?.(html,meta) ?? html,{stage:formatter.stage.AFTER_MARKDOWN,order:100});
            binding.formatters.add(formatter);
            for (const [index,message] of ctx.chat.entries()) {
                if (!readChatArt(message).length) continue;
                const element=document.querySelector('#chat .mes[mesid="'+index+'"]');
                if (element && !observer && !element.querySelector('#curEditTextarea')) {
                    guardChatScroll(host);
                    ctx.updateMessageBlock(index,message);
                }
            }
        }
    }
    let retry;
    function captureTarget(ctx,index,message,fallback) {
        return {scope:archiveScope(ctx),index,message,fallback,policy:replyReader.policyKey(replyReader.config(ctx)),
            raw:message.mes,display:message.extra?.display_text,swipe:message.swipe_id??0};
    }
    function mappedPosition(ctx,index,rows,image) {
        if(!image.visualState||image.floor!==index)return;
        const source=sourceAt(ctx,index);
        if(!visualStatePassage(image.visualState,source))return;
        const hit=locateStoryRange(rows,source,image.visualState.ranges);
        if(hit.status==='exact')return {i:hit.block,offset:hit.offset};
    }
    // Automatic attachment only consumes an already saved, source-bound image.
    // Keep the gallery receipt independent of an interrupted ST upload/save.
    async function autoPlace(image,signal) {
        if(disposed||operating||modal()?.open)throw Error('正文插图窗口正在使用或已关闭。');
        operating=true;
        clearTimeout(retry);
        try {
            signal?.throwIfAborted();
            attach();
            const ctx=context(), index=image.floor, message=ctx.chat?.[index], scope=archiveScope(ctx);
            if(!scope||!Number.isInteger(index)||!isStory(message)||message.is_user||!image.visualState)
                throw Error('缺少可验证的原楼层。');
            request={...image,scope};
            target=captureTarget(ctx,index,message);
            if(unconfirmed())throw Error(uncertainNotice);
            let anchor;
            function verify(entries) {
                signal?.throwIfAborted();
                if(disposed)throw Error('工坊已关闭。');
                const current=validateTarget(), view=readFloor(current,index);
                validateTarget();
                if(view.state==='loading'&&!anchor)return false;
                const location=view.state==='ready'&&mappedPosition(current,index,view.blocks,image);
                if(!location)throw Error('阅读区尚未就绪或原句不能唯一定位。');
                const {i,offset}=location;
                if(anchor&&(anchor.offset!==offset||resolveChatArtAnchor(view.blocks,anchor)!==i))
                    throw Error('正文排版已变更。');
                for(const row of entries){
                    if(row.swipe!=null&&row.swipe!==target.swipe)continue;
                    if(row.asset===image.asset)throw Error('这张图已在正文中。');
                    if(row.anchor?.offset===offset&&resolveChatArtAnchor(view.blocks,row.anchor)===i)
                        throw Error('原句位置已有配图。');
                }
                anchor=storyAnchor(view.blocks,i,offset,view.fallback);
                return true;
            }
            for(let n=0;!verify(readChatArt(message));n++){
                if(n>=12)throw Error('阅读区仍在载入。');
                await new Promise(r=>setTimeout(r,250));
            }
            const id=uniqueId(),blob=await image.load();
            verify(readChatArt(message));
            const path=await uploadChatArt(host,ctx,blob,id,()=>verify(readChatArt(message)));
            validateTarget();
            let entry;
            await saveEntries(entries=>{
                verify(entries);
                entry={id,asset:image.asset,path,label:image.label,anchor,swipe:target.swipe};
                return [...entries,entry];
            });
            try{await onInserted?.(image,entry,target);}
            catch{return '已插入第 '+index+' 楼，图库保护标记未保存。';}
            return '已插入第 '+index+' 楼的原句末尾。';
        } finally {operating=false;request=target=undefined;blocks=[];}
    }
    function selectFloor(attempt=0) {
        clearTimeout(retry);
        const ctx=context(), index=Number(field('chatArtFloor').value), message=ctx.chat[index];
        if (!isStory(message)) throw Error('请选择有正文的楼层。');
        const {blocks:visible,fallback,state}=readFloor(ctx,index);
        blocks=visible;
        // ST can expand macros when formatting a floor for the first time.
        target=captureTarget(ctx,index,message,fallback);
        const block=field('chatArtBlock');
        block.replaceChildren(...blocks.map(({text},i)=>new Option('第 '+(i+1)+' 段 · '+text.trim().replace(/\s+/g,' ').slice(0,40),String(i))));
        block.value='0';
        let location;
        if(request.floor===index&&blocks.length){
            if(request.visualState){
                try{location=mappedPosition(ctx,index,blocks,request);}catch{/* Manual placement remains available. */}
            }else location=chatArtQuote(blocks,request.passage);
        }
        mustChoose=!!(request.visualState||request.passage)&&!location;
        if(location)block.value=String(location.i);
        selectBlock();
        if(location){
            field('chatArtText').setSelectionRange(location.offset,location.offset);
            field('chatArtPosition').value='cursor';
            status('已定位到所选原句末尾，可改位置。');
        }else if(blocks.length&&mustChoose)status('原段无法唯一定位，请手动选择插入位置。');
        else if(state==='loading'){
            status(attempt<12?'正在等待读取正文…':'正文尚未就绪，请结束编辑或在载入后重新读取。');
            const pending=target;
            if(attempt<12)retry=setTimeout(()=>{
                if(!disposed&&modal()?.open&&pending===target&&!operating){
                    try{validateTarget();selectFloor(attempt+1);}catch(error){status(error.message);}
                }
            },250);
        }else if(state==='ambiguous')status('多个阅读区同时匹配。请只保留一个正文阅读区，再重新读取。');
        if(unconfirmed())status(uncertainNotice);
        refreshAttached();
    }
    function selectBlock() {
        const text=blocks[Number(field('chatArtBlock').value)]?.text ?? '';
        field('chatArtText').value=text;
        field('chatArtPosition').value='after';
        field('chatArtInsert').disabled=operating || !text || !!unconfirmed();
        field('chatArtPlace').hidden=!text;
        if(!text)field('chatArtText').placeholder='没有可定位的正文。请切换楼层或核对正文读取规则。';
        else field('chatArtText').placeholder='';
        status(unconfirmed() ? uncertainNotice : text ? '' : '此楼没有可定位的正文。请检查是否只有状态、选项、代码，或正文被酒馆正则隐藏。');
    }
    function refreshAttached() {
        const list=field('chatArtAttached');
        list.replaceChildren(...readChatArt(target?.message).filter(e=>e.swipe==null||e.swipe===target?.swipe).map(entry=>{
            const row=document.createElement('div'), label=document.createElement('span'), button=document.createElement('button');
            row.className='studio-row';
            label.textContent=String(entry.label || 'AVS 配图');
            button.type='button';
            button.disabled=operating || !!unconfirmed();
            button.textContent='移除';
            button.onclick=()=>void perform(async ()=>{
                if (!await confirm('从正文移除这张配图？',{title:'移除正文配图',accept:'移除',danger:true})) return;
                await saveEntries(entries=>entries.filter(item=>item.id!==entry.id));
                status('已从正文移除。');
            });
            const move=document.createElement('button');move.type='button';move.disabled=button.disabled;
            move.textContent='移动到所选位置';
            move.onclick=()=>void perform(async()=>{
                validateTarget();
                const index=Number(field('chatArtBlock').value),text=blocks[index]?.text;
                if(!text)throw Error('请选择有效正文。');
                const mode=field('chatArtPosition').value;
                const anchor=storyAnchor(blocks,index,mode==='before'?0:mode==='after'?text.length:chatArtCaret(text,field('chatArtText').selectionEnd),target.fallback);
                await saveEntries(rows=>{
                    const original=rows.find(r=>r.id===entry.id);
                    if(!original||original.path!==entry.path||original.asset!==entry.asset)throw Error('原配图已变化，请重新打开。');
                    return rows.map(r=>r===original?{...r,anchor,swipe:target.swipe}:r);
                });
                status('已移动配图，沿用原图。');
            });
            row.append(label,move,button);
            return row;
        }));
        field('chatArtManage').hidden=!list.children.length;
    }
    async function perform(action) {
        if (operating || busy()) return;
        operating=true;
        field('chatArtInsert').disabled=true;
        for (const name of ['chatArtFloor','chatArtBlock','chatArtPosition','chatArtBack']) field(name).disabled=true;
        refreshAttached();
        try {await action();}
        catch(error) {status(error.message);}
        finally {
            operating=false;
            for (const name of ['chatArtFloor','chatArtBlock','chatArtPosition','chatArtBack']) field(name).disabled=false;
            field('chatArtInsert').disabled=!blocks[Number(field('chatArtBlock').value)]?.text || !!unconfirmed();
            refreshAttached();
        }
    }
    function validateTarget() {
        const ctx=context(), current=target?.message;
        if (!current || request.scope!==archiveScope(ctx) || ctx.chat[target.index]!==current || current.mes!==target.raw ||
            (current.swipe_id ?? 0)!==target.swipe || current.extra?.display_text!==target.display || target.policy!==replyReader.policyKey(replyReader.config(ctx))) {
            throw Error('楼层或回复版本已变更，请重新打开插入窗口。');
        }
        return ctx;
    }
    function open(image) {
        if (busy() || operating || modal().open) return;
        attach();
        const ctx=context(), scope=archiveScope(ctx);
        if (!scope) throw Error('请先打开目标聊天。');
        const choices=ctx.chat.flatMap((msg,index)=>isStory(msg) ? [new Option('第 '+index+' 楼 · '+(msg.name || (msg.is_user?'用户':'AI')),String(index))] : []);
        if (!choices.length) throw Error('当前聊天里没有可插图的正文。');
        request={...image,scope};
        field('chatArtTitle').textContent=image.label;
        field('chatArtFloor').replaceChildren(...choices.slice().reverse());
        field('chatArtFloor').value=choices.some(option=>option.value===String(image.floor)) ? String(image.floor) : choices.at(-1).value;
        selectFloor();
        if(request.manage)field('chatArtManage').open=true;
        field('chatArtInsert').hidden=!!request.manage;
        modal().showModal();
    }
    function bind() {
        field('chatArtBack').onclick=()=>modal().close();
        modal().addEventListener('cancel',event=>{if (operating) event.preventDefault();});
        field('chatArtFloor').onchange=()=>{
            try {
                if (archiveScope(context())!==request.scope) throw Error('聊天已切换，请重新打开插入窗口。');
                selectFloor();
            } catch(error) {
                target=undefined; blocks=[]; selectBlock(); refreshAttached(); status(error.message);
            }
        };
        const refresh=field('chatArtRefresh');
        if(refresh)refresh.onclick=()=>{if(!operating)field('chatArtFloor').onchange();};
        field('chatArtBlock').onchange=()=>{selectBlock();mustChoose=false;};
        field('chatArtPosition').onchange=()=>{mustChoose=false;};
        field('chatArtText').onpointerup=()=>{if(!operating){mustChoose=false;field('chatArtPosition').value='cursor';}};
        field('chatArtInsert').onclick=()=>void perform(async ()=>{
            const ctx=validateTarget();
            if(mustChoose)throw Error('请点选正文中的位置，或更换段落或插入方式，再插图。');
            if (unconfirmed()) throw Error(uncertainNotice);
            const block=Number(field('chatArtBlock').value), text=blocks[block]?.text;
            if (!text) throw Error('请先选择想插入的正文位置。');
            const position=field('chatArtPosition').value;
            const offset=position==='before' ? 0 : position==='after' ? text.length :
                chatArtCaret(text,field('chatArtText').selectionEnd);
            const anchor=storyAnchor(blocks,block,offset,target.fallback);
            const existing=readChatArt(target.message);
            if (existing.some(entry=>(entry.swipe==null||entry.swipe===target.swipe)&&entry.asset===request.asset && entry.anchor?.text===text &&
                entry.anchor?.block===block && entry.anchor?.offset===offset)) throw Error('这张图已插入所选位置。');
            status('保存图片并写入聊天…');
            const id=uniqueId(), blob=await request.load();
            validateTarget();
            const path=await uploadChatArt(host,ctx,blob,id,validateTarget);
            validateTarget();
            const entry={id,asset:request.asset,path,label:request.label,anchor,swipe:target.swipe};
            await saveEntries(entries=>[...entries,entry]);
            try { await onInserted?.(request,entry,target); }
            catch(error) {
                status('已插入第 '+target.index+' 楼，但图库保护标记未能保存：'+error.message);
                return;
            }
            status('已插入第 '+target.index+' 楼。');
        });
    }
    return {attach,bind,open,autoPlace,close(){clearTimeout(retry);if (modal()?.open) modal().close();},
        dispose(){disposed=true;clearTimeout(retry);observer?.disconnect();if (registration) registration.apply=undefined;}};
}
