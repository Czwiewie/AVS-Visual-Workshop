/** Same-origin task coordination. Locks and leases contain no credentials. */
const DB_NAME='avs-task-leases-v1',STORE='leases';
const text=value=>typeof value==='string'?value.trim():'';
const secretNames=/^(?:api_?key|authorization|token|secret|password|cookie|(?:image|vision|nai|comfy|other|gpt|gemini|grok|qwen|seedream|minimax)Key)$/i;
const hash=value=>{let a=2166136261;for(const char of value){a^=char.charCodeAt(0);a=Math.imul(a,16777619);}return (a>>>0).toString(36);};

export function queueEndpointGroup(snapshot={}) {
    const connection=snapshot.connection ?? {};
    const explicit=text(connection.concurrencyGroup || connection.queueGroup || snapshot.endpointGroup);
    if(explicit)return 'account:'+explicit.slice(0,160);
    const protocol=text(connection.imageProtocol || (connection.imageProvider==='official'?'nai':connection.imageProvider==='comfy'?'comfy':connection.otherProtocol||'image'));
    const raw=text(connection.imageBase || (connection.imageProvider==='official'?connection.naiBase:connection.imageProvider==='comfy'?connection.comfyBase:connection.otherBase) || connection.comfyBase || connection.naiBase);
    let address=raw;
    try {
        const url=new URL(raw);
        url.username='';url.password='';url.search='';url.hash='';
        url.pathname=url.pathname.replace(/\/(?:images\/(?:generations|edits)|ai\/generate-image(?:-stream)?|prompt)\/?$/,'').replace(/\/+$/,'');
        address=url.origin+url.pathname;
    }catch{address=raw.replace(/\?.*$/,'').replace(/\/+$/,'');}
    // An endpoint may share an account across models; model names do not add slots.
    return 'endpoint:'+hash(protocol+'\n'+address);
}

export function configuredQueueGroup(snapshot={},groups={}) {
    const connection=snapshot.connection ?? {};
    if(text(connection.concurrencyGroup||connection.queueGroup))return text(connection.concurrencyGroup||connection.queueGroup);
    const id=queueEndpointGroup({connection:{...connection,concurrencyGroup:'',queueGroup:''}});
    return text(groups?.[id]).slice(0,160);
}

export function queueTaskSnapshot(input) {
    const next=structuredClone(input);
    const scrub=value=>{
        if(!value || typeof value!=='object' || Array.isArray(value))return;
        for(const key of Object.keys(value))if(secretNames.test(key))delete value[key];
    };
    scrub(next.connection);
    // Credentials are looked up for their recorded purpose immediately before use.
    // Pixel buffers and model parameters remain in this in-memory snapshot.
    return next;
}

export function createQueueCoordinator(host=globalThis,{namespace='avs-workshop',leaseMs=30000,now=()=>Date.now()}={}) {
    const owner=host.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
    let database,disposed=false;
    const active=new Set();
    function open() {
        if(!host.indexedDB)throw Error('当前环境无法协调多个页面的任务，请只保留一个酒馆页面后重试。');
        database ??= new Promise((resolve,reject)=>{
            const request=host.indexedDB.open(DB_NAME,1);
            request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(STORE))request.result.createObjectStore(STORE);};
            request.onsuccess=()=>resolve(request.result);
            request.onerror=()=>reject(Error('无法检查其它页面的绘图任务，请检查本机存储。'));
        });
        return database;
    }
    async function lease(name) {
        const db=await open();
        const claim=async(release=false)=>new Promise((resolve,reject)=>{
            const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),request=store.get(name);
            let ok=false;
            request.onsuccess=()=>{
                const current=request.result;
                if(release) {if(current?.owner===owner)store.delete(name);ok=true;}
                else if(!current || current.owner===owner || current.expires<=now()) {store.put({owner,expires:now()+leaseMs},name);ok=true;}
            };
            tx.oncomplete=()=>resolve(ok);
            tx.onabort=()=>reject(Error('绘图任务的页面锁未能保存，请检查本机存储。'));
            tx.onerror=()=>{};
        });
        if(!await claim())return null;
        let released=false;
        const timer=host.setInterval?.(()=>{if(!released)void claim().catch(()=>{});},Math.max(1000,Math.floor(leaseMs/3)));
        const release=()=>{if(released)return;released=true;host.clearInterval?.(timer);active.delete(release);void claim(true).catch(()=>{});};
        active.add(release);return release;
    }
    async function receipt(taskId,operation,{recovering=false}={}) {
        if(!taskId)return;
        const db=await open(),key=namespace+':task:'+taskId;
        return new Promise((resolve,reject)=>{
            const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),request=store.get(key);
            let problem;
            request.onsuccess=()=>{
                const current=request.result;
                if(operation==='claim') {
                    if(current?.state==='completed')problem=Object.assign(Error('这项任务已在另一个页面完成，请到作品库查看。'),{code:'AVS_TASK_ALREADY_COMPLETED'});
                    else if(['active','unknown'].includes(current?.state)&&!recovering)problem=Object.assign(Error('这项任务在另一个页面运行过，是否完成尚未确认。请先查看任务和作品库，不能再次提交同一项。'),{code:'AVS_TASK_STATUS_UNKNOWN'});
                    else store.put({owner,state:'active',updatedAt:now()},key);
                }else if(current?.owner===owner)store.put({owner,state:operation,updatedAt:now()},key);
            };
            tx.oncomplete=()=>problem?reject(problem):resolve();
            tx.onabort=()=>reject(Error('无法保存跨页面任务记录，本次未提交。'));
            tx.onerror=()=>{};
        });
    }
    async function acquire(group,options={}) {
        const signal=options?.aborted!==undefined?options:options.signal,taskId=options.taskId;
        if(disposed || signal?.aborted)return null;
        const name=namespace+':'+hash(group);
        let acquired;
        if(host.navigator?.locks?.request) {
            let report;
            const ready=new Promise(resolve=>{report=resolve;});
            const pending=host.navigator.locks.request(name,{mode:'exclusive',ifAvailable:true},async lock=>{
                if(!lock || disposed || signal?.aborted){report(null);return;}
                let finish,released=false;
                const held=new Promise(resolve=>{finish=resolve;});
                const release=()=>{if(released)return;released=true;active.delete(release);finish();};
                active.add(release);report(release);await held;
            });
            pending.catch(error=>report(Promise.reject(error)));
            acquired=await ready;
            if(acquired)acquired.released=pending;
        }else acquired=await lease(name);
        if(!acquired)return null;
        try {await receipt(taskId,'claim',{recovering:options.recovering===true});}
        catch(error){acquired();throw error;}
        let released=false;
        const release=()=>{if(released)return;released=true;acquired();return acquired.released;};
        release.finish=async state=>{
            if(released)return;
            try {await receipt(taskId,['completed','unknown'].includes(state)?state:'idle');}
            finally {await release();}
        };
        return release;
    }
    return {acquire,resolveResult(taskId,{remaining=false}={}){return receipt(taskId,remaining?'idle':'completed');},
        dispose(){disposed=true;for(const release of [...active])release();void database?.then(db=>db.close()).catch(()=>{});}};
}
