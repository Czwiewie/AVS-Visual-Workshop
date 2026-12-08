const labels={
    archive:'读档中',review:'待确认',drawing:'出图中',saving:'保存中',preparing:'准备中',
    queued:'排队中',held:'待确认',completed:'已完成',failed:'失败',cancelled:'已停止'
};
const terminal={completed:'completed',failed:'failed',save_failed:'failed',cancelled:'cancelled'};

export function createWorkshopActivity(host) {
    const {document,MutationObserver}=host;
    const active={archive:0,review:0,drawing:0};
    let notice='',timer,queue,states=new Map(),observer,disposed=false;
    const badge=document.createElement('span');
    badge.dataset.avsWorkshopActivity='';
    badge.setAttribute('aria-hidden','true');
    badge.style.cssText='position:absolute;bottom:0;inset-inline:0;text-align:center;border-radius:6px;color:white;background:#334b67;font:600 10px/16px system-ui;white-space:nowrap;pointer-events:none';
    const fallback=document.createElement('small');
    fallback.dataset.avsWorkshopActivityMenu='';
    fallback.setAttribute('role','status');
    fallback.hidden=true;
    function state(){
        if(active.review)return 'review';
        if(active.archive)return 'archive';
        if(active.drawing)return 'drawing';
        if(queue?.saving)return 'saving';
        if(queue?.running)return 'preparing';
        if(queue?.queued)return 'queued';
        return notice || (queue?.held?'held':'');
    }
    function paint(){
        if(disposed)return;
        const current=state(),text=current?labels[current]:'';
        if(fallback.textContent!==text)fallback.textContent=text;
        fallback.hidden=!text;
        if(!text){
            badge.remove();
            observer?.disconnect();
            observer=undefined;
            return;
        }
        if(!observer&&MutationObserver&&document.body){
            observer=new MutationObserver(paint);
            observer.observe(document.body,{subtree:true,childList:true});
        }
        const pet=document.querySelector('#avs-mascot-v4-root .pet');
        if(pet && badge.parentElement!==pet)pet.append(badge);
        const editing=document.activeElement;
        const hidden=!!(editing?.isContentEditable||editing?.matches?.('input,textarea,select'));
        badge.hidden=hidden;
        if(badge.textContent!==text)badge.textContent=text;
        badge.dataset.avsWorkshopState=current;
    }
    const focus=()=>host.queueMicrotask(paint);
    document.addEventListener('focusin',focus);
    document.addEventListener('focusout',focus);
    function announce(kind){
        if(disposed||!Object.hasOwn(terminal,kind))return;
        host.clearTimeout(timer);
        notice=terminal[kind];
        paint();
        timer=host.setTimeout(()=>{notice='';paint();},5000);
    }
    return {
        mount(button){button.append(fallback);paint();},
        async track(kind,action){
            active[kind]++;
            paint();
            try{return await action();}
            finally {active[kind]--;paint();}
        },
        queue(next){
            const completed=next.rows.find(row=>states.has(row.id)&&states.get(row.id)!==row.state&&Object.hasOwn(terminal,row.state));
            states=new Map(next.rows.map(row=>[row.id,row.state]));
            queue=next;
            if(completed)announce(completed.state);
            else paint();
        },
        announce,
        dispose(){
            disposed=true;
            host.clearTimeout(timer);
            observer?.disconnect();
            document.removeEventListener('focusin',focus);
            document.removeEventListener('focusout',focus);
            badge.remove();
            fallback.remove();
        }
    };
}
