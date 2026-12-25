import {reviewBrief} from './art-inspection.js';

export function reviewKey(row){
    return row?.id?JSON.stringify([row.scope||row.poster?.scope||'',row.id,row.date??null]):'';
}

// Separate from the gallery transaction: storage failure must never affect saving the picture.
export function reportStorage(host,name,limit=80){
    let db;
    function open(){
        return db??=new Promise((resolve,reject)=>{
            const r=host.indexedDB.open(name+'-art-review',1);
            r.onupgradeneeded=()=>r.result.createObjectStore('reports',{keyPath:'key'}).createIndex('time','date');
            r.onerror=r.onblocked=()=>reject(Error('本机报告库不可用。'));
            r.onsuccess=()=>{r.result.onversionchange=()=>{r.result.close();db=null;};resolve(r.result);};
        });
    }
    async function access(mode,operate,signal){
        const database=await open();
        signal?.throwIfAborted();
        return new Promise((resolve,reject)=>{
            const tx=database.transaction('reports',mode);
            const abort=()=>{try{tx.abort();}catch{}};
            signal?.addEventListener('abort',abort,{once:true});
            tx.oncomplete=()=>{signal?.removeEventListener('abort',abort);resolve(request?.result);};
            tx.onabort=()=>{signal?.removeEventListener('abort',abort);reject(Error('无法更新审图报告。'));};
            const request=operate(tx.objectStore('reports'));
        });
    }
    return {
        read:key=>access('readonly',s=>s.get(key)),
        clear:()=>access('readwrite',s=>s.clear()),
        remove:key=>access('readwrite',s=>s.delete(key)),
        write:(report,signal)=>access('readwrite',s=>{
            s.put(report);
            const count=s.count();
            count.onsuccess=()=>{
                let extra=count.result-limit;
                if(extra<=0)return;
                const read=s.index('time').openCursor();
                read.onsuccess=()=>{const c=read.result;if(!c)return;c.delete();if(--extra>0)c.continue();};
            };
        },signal),
        close(){db?.then(d=>d.close(),()=>{});db=null;}
    };
}

export function createReviewSession({storage,scope,connection,analyze}){
    const states=new Map(),listeners=new Set(),submitted=new Set(),queue=[];
    let running,enabled,disposed=false,clearing=false,notice='';
    const emit=()=>{for(const f of listeners)try{f();}catch{/* Isolate closed views. */}};
    const state=key=>states.get(key)??{};
    function update(key,next){
        if(disposed)return;
        states.delete(key);states.set(key,{...stateDefaults,...next});
        if(states.size>100){
            for(const [id,s] of states)if(!s.pending&&!s.loading){states.delete(id);break;}
        }
        emit();
    }
    const stateDefaults={pending:false,loading:false,error:''};
    async function load(key){
        if(disposed||clearing||!key||states.has(key))return;
        const token={loading:true};
        states.set(key,token);
        let report;
        try{report=await storage.read(key);}catch{/* Private browsing: keep session results. */}
        if(states.get(key)===token)update(key,{report});
    }
    function route(){
        const {visionBase,visionKey,visionModel,visionBudget,visionFormat,storyReview}=connection();
        if(!visionBase||!visionKey||!visionModel)throw Error('请在设置中填写支持读图的提示词 API 地址、密钥和模型。');
        return {visionBase,visionKey,visionModel,visionBudget,visionFormat,storyReview};
    }
    const same=(a,b)=>a.visionBase===b.visionBase&&a.visionModel===b.visionModel&&a.visionKey===b.visionKey&&a.storyReview===b.storyReview;
    function valid(task){
        task.signal.throwIfAborted();
        if(disposed||task.owner!==scope()||!same(task.config,route())||(task.auto&&enabled!==task.auto)){
            throw Error('聊天或视觉线路已变更，本次检查已停止。');
        }
    }
    async function pump(){
        if(disposed||running||!queue.length)return;
        const task=running=queue.shift(),{key,row,signal,config,auto}=task;
        const {report:prior,volatile:temporary}=state(key);
        update(key,{pending:true,active:true,report:prior,volatile:temporary});
        try{
            valid(task);
            const brief=reviewBrief(row,config.storyReview==='on');
            const result=await analyze(config,row.blob,brief,signal,()=>valid(task),row.imageProtocol);
            valid(task);
            const report={key,date:Date.now(),basis:brief.basis,limited:brief.limited,automatic:!!auto||task.followUp,
                ...(result.alignment?{alignment:result.alignment}:config.storyReview==='on'?{noStory:true}:{}),
                summary:result.summary,checks:result.checks,issues:result.issues};
            let volatile=false;
            try{await storage.write(report,signal);}catch{volatile=true;}
            signal.throwIfAborted();
            update(key,{report,volatile});
        }catch(error){
            const reason=signal.aborted?'已停止等待，服务商可能已收到请求。':(error?.message||'检查未完成。');
            update(key,{report:prior,volatile:temporary,error:reason.replaceAll(config.visionKey,'***').slice(0,240)});
        }finally{
            running=null;emit();void pump();
        }
    }
    function enqueue(row,automatic=false,followUp=false){
        const key=reviewKey(row);
        if(disposed||clearing||!key||!row.blob?.size||state(key).pending)return;
        const owner=scope();
        if(automatic&&row.rework?.id===row.id)return;
        if(automatic&&(!enabled||enabled.owner!==owner||(row.scope||row.poster?.scope)!==owner||
           !(row.date>=enabled.since)||!row.model||submitted.has(key)||state(key).report))return;
        try{
            const config=route();
            if(automatic&&!same(config,enabled.config)){stopAuto('视觉线路已改变，自动检查已关闭。');return;}
            if(queue.length>=12)throw Error('待检查图片已满，本张未发送，可稍后手动检查。');
            if(automatic)submitted.add(key);
            const controller=new AbortController();
            queue.push({key,row,owner,config,followUp,controller,signal:controller.signal,auto:automatic?enabled:null});
            update(key,{pending:true,report:state(key).report,volatile:state(key).volatile});
            void pump();
        }catch(error){
            if(automatic)notice=error.message;
            update(key,{error:error.message,report:state(key).report});
        }
    }
    // Await one specific fresh result. A failure cannot be mistaken for the last report.
    async function inspect(row,signal,followUp=false){
        signal?.throwIfAborted();
        const key=reviewKey(row);
        if(disposed||!key||clearing||state(key).pending)throw Error('本张正在检查或记录不可用。');
        const previous=state(key).report;
        enqueue(row,false,followUp);
        if(state(key).pending)await new Promise(resolve=>{
            const stop=()=>cancel(t=>t.key===key);
            const done=()=>{
                if(state(key).pending)return;
                listeners.delete(done);signal?.removeEventListener('abort',stop);resolve();
            };
            listeners.add(done);signal?.addEventListener('abort',stop,{once:true});
            if(signal?.aborted)stop();
            done();
        });
        signal?.throwIfAborted();
        const s=state(key);
        if(!s.report||s.report===previous||s.error)throw Error(s.error||'未取得新的检查报告。');
        return s.report;
    }
    function cancel(test){
        for(let i=queue.length-1;i>=0;i--){
            const t=queue[i];
            if(test(t)){queue.splice(i,1);update(t.key,{report:state(t.key).report,error:'已从队列移除，未发出检查请求。'});}
        }
        if(running&&test(running))running.controller.abort();
    }
    function stopAuto(message=''){
        enabled=null;notice=message;cancel(t=>t.auto);emit();
    }
    function toggle(on){
        if(!on){stopAuto();return;}
        try{
            const owner=scope();
            if(!owner)throw Error('请进入聊天再开启自动检查。');
            enabled={owner,config:route(),since:Date.now()};
            notice='';
        }catch(error){enabled=null;notice=error.message;}
        emit();
    }
    async function remove(key){
        const s=state(key);
        if(!key||s.pending||s.loading)return;
        update(key,{...s,loading:true});
        try{await storage.remove(key);update(key,{});}
        catch{update(key,{error:'已清除临时结果。本机报告库不可用，无法确认旧记录已清除。'});}
    }
    async function clear(){
        if(clearing||running||queue.length)throw Error('请等检查结束后再清除报告。');
        clearing=true;
        try{await storage.clear();states.clear();}
        finally{clearing=false;emit();}
    }
    function reset(){
        enabled=null;notice='';submitted.clear();cancel(()=>true);emit();
    }
    return {state,load,toggle,remove,clear,reset,enqueue,inspect,cancel:key=>cancel(t=>t.key===key),
        info:()=>({enabled:!!enabled,notice,count:queue.length+(running?1:0)}),
        subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn);},
        connectionChanged(){stopAuto(enabled?'视觉线路已更改，自动检查已关闭。':'');cancel(()=>true);},
        dispose(){disposed=true;reset();states.clear();emit();listeners.clear();storage.close();}
    };
}
