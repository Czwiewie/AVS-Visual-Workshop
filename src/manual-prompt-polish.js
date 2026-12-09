export const MANUAL_POLISH_LIMIT = 2200;
const protectedNotation=/\{\{[^}]*\}\}|\{\{|\}\}|[-+]?\d+(?:\.\d+)?::[^\n]*?::|::|\bartist(?:_name)?\s*[:=][^,;\n]*|<(?:lora|lyco|embedding):[^>]*>?|\([^\n()]+:\s*\d+(?:\.\d+)?\)/gi;
const protectedError=()=>Error('请只选场景文字，保留草稿中的画师标记、权重或占位符。');
const sizeError=()=>Error('请选择 1—'+MANUAL_POLISH_LIMIT+' 字的正面场景文字。');

function textOnly(value){
    if(typeof value!=='string'||!value.trim()||value.length>MANUAL_POLISH_LIMIT)throw sizeError();
    if(value.match(protectedNotation))throw protectedError();
    return value.trim();
}

export function manualPolishSelection(value,start,end){
    if(typeof value!=='string')throw sizeError();
    const hasSelection=Number.isInteger(start)&&Number.isInteger(end)&&start>=0&&end<=value.length&&start<end;
    if(!hasSelection){start=0;end=value.length;}
    for(const match of value.matchAll(protectedNotation)){
        if(start<match.index+match[0].length&&end>match.index)throw protectedError();
    }
    const raw=value.slice(start,end);
    const text=textOnly(raw);
    const first=start+raw.length-raw.trimStart().length;
    return {text,start:first,end:first+text.length,original:value,hasSelection};
}

export function normalizeManualPolish(value){
    return textOnly(value?.suggestion);
}

export function applyManualPolish(source,selection,suggestion){
    if(source!==selection.original)throw Error('手写草稿已修改，请重新选择润色范围。');
    const text=normalizeManualPolish({suggestion});
    return source.slice(0,selection.start)+text+source.slice(selection.end);
}

export function manualPolishMarkup(){
    return `<dialog class="studio-library-window" data-field="manualPolishDialog" aria-labelledby="avs-manual-polish-title">
      <header><h2 id="avs-manual-polish-title">润色手写草稿</h2><button type="button" data-field="manualPolishClose">返回</button></header>
      <div class="studio-scroll studio-stack">
        <p class="studio-note" data-field="manualPolishDestination"></p>
        <label>将发送的正面场景原文<textarea data-field="manualPolishBefore" rows="4" readonly></textarea></label>
        <button type="button" data-field="manualPolishSend">发送这段文字并生成建议</button>
        <div class="studio-stack" data-field="manualPolishResult" hidden>
          <label>润色建议（可编辑）<textarea data-field="manualPolishAfter" rows="4" maxlength="${MANUAL_POLISH_LIMIT}"></textarea></label>
          <button type="button" class="studio-primary" data-field="manualPolishAdopt">确认替换所选场景文字</button>
        </div>
        <p class="studio-note" data-field="manualPolishStatus" role="status"></p>
      </div>
    </dialog>`;
}

export function createManualPolishView({host,field,getConnection,getScope,isCurrent,onApply}){
    let draft,controller;
    const dialog=()=>field('manualPolishDialog');
    const status=message=>{field('manualPolishStatus').textContent=message;};
    function clear(){controller?.abort();controller=undefined;draft=undefined;}
    function close(){clear();if(dialog().open)dialog().close();}
    function requireDraft(){
        if(!draft||!dialog().open||!isCurrent()||getScope()!==draft.scope||field('positive').value!==draft.selection.original||!draft.connection.current())throw Error('聊天、手写草稿或连接已变化，请重新打开润色。');
        return draft;
    }
    function open(){
        if(dialog().open)return;
        if(!isCurrent())throw Error('请先切换到手写提示词。');
        const positive=field('positive'),selection=manualPolishSelection(positive.value,positive.selectionStart,positive.selectionEnd),connection=getConnection();
        draft={selection,connection,scope:getScope()};
        field('manualPolishDestination').textContent='仅发送'+(selection.hasSelection?'已选':'整段')+'正面场景文字至 '+connection.destination+' · '+connection.model+'。';
        field('manualPolishBefore').value=selection.text;field('manualPolishAfter').value='';
        field('manualPolishSend').disabled=false;field('manualPolishResult').hidden=true;status('');dialog().showModal();
    }
    async function send(){
        if(controller||!field('manualPolishResult').hidden)return;
        let pending,signal;
        try{
            pending=requireDraft();controller=new AbortController();signal=controller.signal;
            field('manualPolishSend').disabled=true;status('正在读取文字建议，可返回停止等待。');
            const suggestion=await pending.connection.generate(pending.selection.text,signal);
            if(signal.aborted||draft!==pending)return;
            requireDraft();field('manualPolishAfter').value=normalizeManualPolish({suggestion});
            field('manualPolishResult').hidden=false;status('原稿已保留。可修改建议，再确认替换。');
        }catch(error){if(!signal?.aborted&&dialog().open)status(error.message);}
        finally{if(controller?.signal===signal)controller=undefined;if(dialog().open&&field('manualPolishResult').hidden&&!controller)field('manualPolishSend').disabled=false;}
    }
    function adopt(){
        try{
            const {selection}=requireDraft(),positive=field('positive');
            if(field('manualPolishResult').hidden)return;
            positive.value=applyManualPolish(positive.value,selection,field('manualPolishAfter').value);
            positive.dispatchEvent(new host.Event('input',{bubbles:true}));close();onApply();
        }catch(error){status(error.message);}
    }
    return {open,close,bind(){
        field('manualPolishClose').onclick=close;dialog().addEventListener('close',()=>{if(!dialog().open)clear();});
        field('manualPolishSend').onclick=send;field('manualPolishAdopt').onclick=adopt;
    },dispose:clear};
}
