// A front-end card may replace the ordinary ST message with a same-origin
// reading area long after the Markdown hook ran. Only inspect known readers.
// Never use the rest of an iframe (settings, buttons, logs) as a transcript.
const readerSelector='#readingContent,.reading-content,#game-text-display,.game-text-container';
const excluded='[hidden],[aria-hidden="true"],[inert],script,style,template,button,pre,code,textarea,option,select,.avs-inline-image-tools,[data-avs-pending-art]';
export function hiddenReadingNode(node,stop){
    if(!node || node.closest?.(excluded))return true;
    const win=node.ownerDocument?.defaultView;
    for(let el=node;el&&el!==stop;el=el.parentElement){
        if(!win?.getComputedStyle)break;
        const css=win.getComputedStyle(el);
        if(css.display==='none'||css.visibility==='hidden'||css.visibility==='collapse'||css.contentVisibility==='hidden')return true;
    }
    return false;
}

function findReaders(holder){
    return [...holder.querySelectorAll(readerSelector)].filter(el=>
        !hiddenReadingNode(el,holder.parentElement)&&!el.parentElement?.closest(readerSelector));
}

export function inspectReaders(holder){
    const readers=findReaders(holder),documents=[];
    let waiting=false;
    for(const frame of holder.querySelectorAll('iframe')){
        try{
            // contentDocument is null on sandboxed or cross-origin pages.
            const doc=frame.contentDocument;
            if(!doc)continue;
            void doc.location.href;
            documents.push(doc);
            if(hiddenReadingNode(frame,holder.parentElement))continue;
            if(!doc.body || doc.readyState==='loading'){waiting=true;continue;}
            const roots=findReaders(doc.body);
            if(!roots.length&&(!doc.body.textContent.trim()||doc.URL==='about:blank'))waiting=true;
            readers.push(...roots);
        }catch{ /* Skip inaccessible or detached documents. */ }
    }
    return {readers,documents,waiting};
}

// Rendering, manual insertion and automatic placement must agree on the active
// reader. Two matching independent readers are ambiguous even for identical text.
export function chooseReader(holder,inventory,read){
    const {readers,waiting}=inventory;
    const matches=[];
    for(const root of readers){
        const result=read(root);
        if(result.blocks.length)matches.push({...result,root});
        if(matches.length>1)return {state:'ambiguous',blocks:[]};
    }
    if(matches.length)return {...matches[0],state:'ready'};
    if(readers.length)return {state:'loading',blocks:[]};
    const result=read(holder);
    // The iframe may first show a loading notice or toolbar. Give a delayed
    // reader the same bounded retry window as an initially empty document.
    return {...result,root:holder,state:result.blocks.length?'ready':waiting||inventory.documents?.length?'loading':'empty'};
}

// The outer observer only handles changed chat rows. Inner observers are bound to
// the current iframe document for rows carrying images. All are released on swap.
export function watchChatReaders(host,chat,mount){
    const docs=new Map(),dirty=new Set();
    let stopped=false,timer;
    const watch={childList:true,subtree:true,characterData:true,attributes:true,
        attributeFilter:['mesid','hidden','aria-hidden','id','inert','class','style']};
    function inspect(row){
        if(stopped||row?.parentElement!==chat)return;
        const key=row.getAttribute('mesid'),holder=row.querySelector('.mes_text');
        const mounted=holder&&/^\d+$/.test(key??'')&&!holder.querySelector('#curEditTextarea');
        const current=mounted?mount(holder,Number(key))??[]:[];
        for(const [doc,r] of docs)if(r.row===row&&!current.includes(doc)){
            r.observer.disconnect();docs.delete(doc);
        }
        for(const doc of current){
            if(docs.has(doc))continue;
            const observer=new host.MutationObserver(()=>schedule(row));
            observer.observe(doc,watch);docs.set(doc,{row,observer});
        }
    }
    function flush(){
        timer=undefined;
        for(const [doc,r] of docs)if(r.row.parentElement!==chat){
            r.observer.disconnect();docs.delete(doc);
        }
        for(const row of dirty)inspect(row);
        dirty.clear();
    }
    function schedule(row){
        if(stopped)return;
        if(row?.parentElement===chat)dirty.add(row);
        if(timer===undefined)timer=host.setTimeout(flush,40);
    }
    const owner=node=>(node?.nodeType===1?node:node?.parentElement)?.closest('.mes[mesid]');
    const outer=new host.MutationObserver(records=>{
        for(const {target,addedNodes} of records){
            if(target===chat){
                for(const node of addedNodes)if(node.matches?.('.mes[mesid]'))schedule(node);
                if(docs.size)schedule();
            }else{
                const row=owner(target);
                if(row)schedule(row);
            }
        }
    });
    // iframe navigation can replace the entire document without a mutation on
    // the parent. Resubscribe even if the iframe element itself did not change.
    const loaded=e=>{if(e.target?.tagName==='IFRAME')schedule(owner(e.target));};
    chat.addEventListener('load',loaded,true);
    outer.observe(chat,watch);
    for(const row of chat.querySelectorAll(':scope > .mes[mesid]'))inspect(row);
    return {refresh(index){schedule(chat.querySelector(':scope > .mes[mesid="'+index+'"]'));},
        disconnect(){
            stopped=true;outer.disconnect();chat.removeEventListener('load',loaded,true);
            if(timer!==undefined)host.clearTimeout(timer);
            for(const r of docs.values())r.observer.disconnect();
            docs.clear();dirty.clear();
        }};
}
