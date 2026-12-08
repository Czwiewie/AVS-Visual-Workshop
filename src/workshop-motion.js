const storageKey='avs-workshop-motion-v1';
const scope=':is(#avs-illustration-studio,.avs-studio-feedback,dialog.studio-prompt-review,dialog.studio-library-window,dialog.studio-asset-merge,dialog.avs-system-info)';
const reduced=':root[data-avs-workshop-motion="reduce"] '+scope;
const rules=`
${reduced},${reduced} *,${reduced} *::before,${reduced} *::after,${reduced}::backdrop {
    animation:none!important;transition:none!important;scroll-behavior:auto!important;
}
${reduced} :is(button,[role="button"]):active:not(:disabled) {
    transform:none!important;box-shadow:inset 0 0 0 2px var(--avs-theme-accent,#128abd)!important;
}
`;

function preference(value) {
    return value==='reduce'||value==='full'?value:'system';
}

export function createWorkshopMotion(host) {
    const {document}=host,root=document.documentElement;
    const media=host.matchMedia?.('(prefers-reduced-motion: reduce)');
    let control,status,lastButton,stored=true,mode='system';
    try{mode=preference(host.localStorage?.getItem(storageKey));}catch{/* Use the system setting. */}
    const isReduced=()=>mode==='reduce'||mode==='system'&&media?.matches===true;
    const style=document.createElement('style');
    style.textContent=rules;document.head.append(style);

    function refresh() {
        root.dataset.avsWorkshopMotion=isReduced()?'reduce':'full';
        if(control)control.value=mode;
        if(status)status.textContent=!stored?'已应用，浏览器未能保存本次选择。':mode==='system'?
            (isReduced()?'系统当前减少动效。':'系统当前保留动效。'):'';
    }
    function choose() {
        mode=preference(control.value);
        try{host.localStorage.setItem(storageKey,mode);stored=true;}catch{stored=false;}
        refresh();
    }
    function storageChanged(event) {
        if(event.key!==storageKey&&event.key!==null)return;
        mode=preference(event.newValue);stored=true;refresh();
    }
    function guardDoubleClick(event) {
        const button=event.target?.closest?.('button,[role="button"]');
        const repeated=event.detail>1&&button&&button===lastButton;
        lastButton=button;
        if(!repeated||!button.closest(scope))return;
        event.preventDefault();event.stopImmediatePropagation();
    }
    media?.addEventListener?.('change',refresh);
    host.addEventListener('storage',storageChanged);
    document.addEventListener('click',guardDoubleClick,{capture:true});
    refresh();

    return {
        mount(select,note) {
            control?.removeEventListener('change',choose);
            control=select;status=note;control.addEventListener('change',choose);refresh();
        },
        scrollBehavior:()=>isReduced()?'instant':'smooth',
        dispose() {
            control?.removeEventListener('change',choose);
            media?.removeEventListener?.('change',refresh);
            host.removeEventListener('storage',storageChanged);
            document.removeEventListener('click',guardDoubleClick,{capture:true});
            delete root.dataset.avsWorkshopMotion;
            style.remove();
        }
    };
}
