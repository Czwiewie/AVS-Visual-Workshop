// In some host layouts a fixed overlay scrolls with the page. Compensate
// only an observed full-width horizontal shift, never scroll the chat.
export function portalShift(box, viewport, scrollX, applied=0) {
    if(!Number.isFinite(scrollX)||Math.abs(scrollX)<0.75||Math.abs(box.width-viewport.width)>1)return 0;
    const delta=(viewport.offsetLeft||0)-box.left+applied;
    return Math.abs(delta-scrollX)<0.75 ? delta : 0;
}
export function observePortal(host) {
    const {document,visualViewport:vv}=host;
    if(!document?.body||!host.requestAnimationFrame||!host.CSS?.supports?.('translate','1px'))return ()=>{};
    let node,owned='',frame,timer,offset=0,disposed=false;
    const release=()=>{
        if(owned&&node?.style.translate===owned)node.style.removeProperty('translate');
        node=undefined;owned='';offset=0;
    };
    function measure(){
        frame=undefined;
        if(disposed)return;
        const next=document.getElementById('avs-v4-api-modal');
        if(node!==next)release();
        node=next;
        if(!node||(!offset&&!host.scrollX))return;
        if(node.style.translate!==owned){release();return;}
        if(!owned&&host.getComputedStyle(node).translate!=='none')return;
        const shift=portalShift(node.getBoundingClientRect(),vv||{width:host.innerWidth},host.scrollX,offset);
        if(!shift){release();return;}
        if(shift!==offset){
            node.style.setProperty('translate',shift+'px','important');
            owned=node.style.translate;offset=shift;
        }
    }
    function queue(){
        if(!disposed&&frame==null&&(offset||host.scrollX))frame=host.requestAnimationFrame(measure);
    }
    function resize(){
        queue();
        host.clearTimeout(timer);
        timer=host.setTimeout(queue,260);
    }
    const observer=host.MutationObserver&&new host.MutationObserver(queue);
    observer?.observe(document.body,{childList:true});
    host.addEventListener('scroll',queue,{passive:true});
    host.addEventListener('resize',resize);
    vv?.addEventListener('scroll',queue);
    vv?.addEventListener('resize',resize);
    queue();
    return ()=>{
        disposed=true;observer?.disconnect();
        host.removeEventListener('scroll',queue);host.removeEventListener('resize',resize);
        vv?.removeEventListener('scroll',queue);vv?.removeEventListener('resize',resize);
        host.clearTimeout(timer);if(frame!=null)host.cancelAnimationFrame(frame);
        release();
    };
}
