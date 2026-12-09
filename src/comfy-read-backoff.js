import {queueEndpointGroup} from './queue-coordinator.js';
import {taskBackoff} from './task-errors.js';

const transientStatuses=new Set([408,429,500,502,503,504]);
const holdPrefix='avs-comfy-read-hold-v1:';
const readHolds=new Map();
const maxDate=8640000000000000;
const httpDate=/^(?:[A-Za-z]{3}, \d{2} [A-Za-z]{3} \d{4} \d{2}:\d{2}:\d{2} GMT|[A-Za-z]{6,9}, \d{2}-[A-Za-z]{3}-\d{2} \d{2}:\d{2}:\d{2} GMT|[A-Za-z]{3} [A-Za-z]{3} (?: \d|\d{2}) \d{2}:\d{2}:\d{2} \d{4})$/;
const canonicalHttpDate=/^[A-Za-z]{3},/;

export function comfyRetryAfter(value,now=Date.now()) {
    const text=typeof value==='string'?value.trim():'';
    if(!text)return undefined;
    if(/^\d+$/.test(text))return Math.min(maxDate,now+Number(text)*1000);
    if(!httpDate.test(text))return undefined;
    const timestamp=Date.parse(text.endsWith(' GMT')?text:text+' GMT');
    if(!(timestamp>now)||canonicalHttpDate.test(text)&&new Date(timestamp).toUTCString()!==text)return undefined;
    return timestamp;
}

async function holdKey(scope) {
    const subtle=globalThis.crypto?.subtle;
    if(subtle)try {
        const bytes=await subtle.digest('SHA-256',new TextEncoder().encode(scope));
        return holdPrefix+Array.from(new Uint8Array(bytes),value=>value.toString(16).padStart(2,'0')).join('');
    }catch { /* Continue with the workstation's opaque group when crypto is unavailable. */ }
    // Non-secure local hosts may not expose SubtleCrypto. Use the workshop's
    // opaque endpoint group there instead of persisting a URL or a task ID.
    return holdPrefix+queueEndpointGroup({connection:{imageProtocol:'comfy',imageBase:scope}});
}

export async function comfyReadHold(scope) {
    const key=await holdKey(scope);
    function current() {
        const now=Date.now();
        const cached=readHolds.get(scope);
        if(cached?.at<=now)readHolds.delete(scope);
        try {
            const storage=globalThis.localStorage,raw=storage?.getItem(key),at=Number(raw);
            if(raw&&at<=now)storage.removeItem(key);
            if(Number.isSafeInteger(at)&&at>now&&at>=(cached?.at??0))return {at,durable:true};
        }catch { /* Storage may be disabled; keep the current page's hold. */ }
        return cached?.at>now?cached:undefined;
    }
    function remember(at) {
        const previous=current();
        if(!(at>Date.now())||previous?.at>=at)return previous;
        const until={at,durable:false};
        try {
            const storage=globalThis.localStorage;
            if(storage) {
                storage.setItem(key,String(at));
                until.durable=true;
                for(let index=storage.length-1;index>=0;index--) {
                    const item=storage.key(index);
                    if(item?.startsWith(holdPrefix)&&Number(storage.getItem(item))<=Date.now())storage.removeItem(item);
                }
            }
        }catch { /* A failed write cannot shorten the hold in this page. */ }
        for(const [id,value] of readHolds)if(value.at<=Date.now())readHolds.delete(id);
        readHolds.set(scope,until);
        return until;
    }
    return {current,remember};
}

export function comfyReadPaused(reason,{status,hold,timeoutMs}={}) {
    const http=status?'HTTP '+status+' · ':'';
    const summary={
        'retry-after':'原任务读取仍在等待期。',
        'retry-after-unavailable':'跨域响应未提供浏览器可读取的 Retry-After，自动读取已暂停。',
        budget:'ComfyUI 要求的下一次读取超出本轮等候预算。',
        'retry-limit':'ComfyUI 暂时无法读取，已用完本轮重读次数。',
        deadline:timeoutMs===900000?'等待 ComfyUI 超过 15 分钟。':'等待 ComfyUI 超过本轮总预算。'
    }[reason];
    const wait=hold?(' '+new Date(hold.at).toLocaleString()+' 后可尝试按原任务 ID 取回。'+
        (!hold.durable&&typeof window!=='undefined'?' 本机暂未保存等待期限，请保留当前页。':'')):' 任务已暂停，之后可按原任务 ID 取回。';
    return Object.assign(Error(http+summary+wait),{code:'AVS_TASK_READ_PAUSED',reason,
        ...(status&&{readStatus:status}),...(hold&&{retryAt:hold.at})});
}

export function comfyReadHttpError(status,message) {
    return Object.assign(Error('ComfyUI HTTP '+status+' · '+message),{code:'AVS_TASK_READ_HTTP',readStatus:status});
}

/** Retries only the GET supplied by the already-accepted task reader. */
export async function readAcceptedComfyTask(fetchRead,{signal,assertCurrent,hold,remaining,maxRetryMs,timeoutMs,wait}) {
    for(let attempt=0;;attempt++) {
        signal.throwIfAborted();
        assertCurrent?.();
        const existing=hold.current();
        if(existing)throw comfyReadPaused('retry-after',{hold:existing});
        if(remaining()<=0)throw comfyReadPaused('deadline',{timeoutMs});
        const response=await fetchRead();
        const status=response.status;
        if(!transientStatuses.has(status))return response;
        const header=response.headers.get('retry-after');
        const at=comfyRetryAfter(header);
        const retryAt=at===undefined?undefined:hold.remember(at);
        void response.body?.cancel().catch(()=>{});
        // Retry-After is not exposed by default across origins. With these
        // statuses an absent and a browser-hidden server delay look identical.
        if(response.type==='cors'&&header===null&&(status===429||status===503)) {
            throw comfyReadPaused('retry-after-unavailable',{status,hold:hold.remember(Date.now()+maxRetryMs)});
        }
        const fallback=taskBackoff(attempt,{maxMs:maxRetryMs});
        if(attempt===2) {
            throw comfyReadPaused('retry-limit',{status,hold:retryAt??hold.remember(Date.now()+fallback)});
        }
        const ms=Math.max(fallback,(retryAt?.at??0)-Date.now());
        if(ms>maxRetryMs||ms>=remaining())throw comfyReadPaused('budget',{status,hold:retryAt});
        await wait(signal,ms);
        // A timer may wake just before the wall-clock Retry-After boundary.
        while(retryAt?.at>Date.now()) {
            const left=retryAt.at-Date.now();
            if(left>=remaining())throw comfyReadPaused('budget',{status,hold:retryAt});
            await wait(signal,left);
        }
    }
}
