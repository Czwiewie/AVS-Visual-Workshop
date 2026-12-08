// Private visual libraries. These records never write to the formal AVS archive.
const DB_NAME='avs-visual-resources-v1';
const STORE='records';
const BLOCKED=new Set(['__proto__','prototype','constructor']);
export function visualClone(value){
    if(value===null||['string','number','boolean'].includes(typeof value))return value;
    if(Array.isArray(value))return value.map(visualClone);
    if(!value||typeof value!=='object')return undefined;
    const out={};for(const [key,item]of Object.entries(value)){if(BLOCKED.has(key))continue;const next=visualClone(item);if(next!==undefined)out[key]=next;}return out;
}
export function visualText(value,{label='内容',required=false,max=32000}={}){
    const text=typeof value==='string'?value.trim():'';
    if(required&&!text)throw Error('请填写'+label+'。');
    if(text.length>max)throw Error(label+'过长，请分项整理；原文没有截断。');
    return text;
}
export function visualId(value,label='资料编号'){
    const id=visualText(value,{label,required:true,max:240});
    if(BLOCKED.has(id)||/[\u0000-\u001f]/.test(id))throw Error(label+'不正确。');return id;
}
export function resourceConflict(){const e=Error('这份资料已在另一处修改，请重新打开后再保存。当前输入仍保留。');e.code='RESOURCE_CONFLICT';return e;}

function indexedDbAdapter(host){
    let opening;
    const open=()=>opening??=(new Promise((resolve,reject)=>{
        const request=host.indexedDB.open(DB_NAME,1);
        request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(STORE))request.result.createObjectStore(STORE,{keyPath:'key'});};
        request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();opening=undefined;};resolve(db);};
        request.onerror=()=>{opening=undefined;reject(Error('入画资料暂时无法打开，请检查浏览器存储后重试。'));};
        request.onblocked=()=>{opening=undefined;reject(Error('另一个酒馆页面正在更新资料，请关闭旧页面后重试。'));};
    }));
    async function read(namespace){
        const db=await open();return new Promise((resolve,reject)=>{
            const tx=db.transaction(STORE,'readonly'),request=tx.objectStore(STORE).getAll();let rows=[];
            request.onsuccess=()=>{rows=request.result.filter(r=>r.namespace===namespace).map(r=>visualClone(r.value));};
            tx.oncomplete=()=>resolve(rows);tx.onabort=tx.onerror=()=>reject(Error('读取入画资料失败，请重试。'));
        });
    }
    async function commit(namespace,changes){
        const db=await open();return new Promise((resolve,reject)=>{
            const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE);let failure;
            for(const change of changes){
                const key=namespace+'\u001f'+change.id,request=store.get(key);
                request.onsuccess=()=>{
                    if(failure)return;
                    const current=request.result?.value;
                    if((current?.revision??0)!==change.expectedRevision){failure=resourceConflict();tx.abort();return;}
                    if(change.delete)store.delete(key);else store.put({key,namespace,value:visualClone(change.value)});
                };
            }
            tx.oncomplete=()=>resolve();tx.onabort=()=>reject(failure??Error('资料没有保存成功，当前输入仍保留。请检查存储空间。'));
            tx.onerror=()=>{failure??=Error('资料没有保存成功，当前输入仍保留。请检查存储空间。');};
        });
    }
    return {read,commit,kind:'indexeddb'};
}

function localStorageAdapter(host){
    const prefix='avs-visual-resources-v1:';
    function readSync(namespace){
        const raw=host.localStorage?.getItem(prefix+namespace);
        if(raw===null||raw===undefined)return [];
        let rows;try{rows=JSON.parse(raw);}catch{throw Error('这份入画资料暂时无法读取，原记录已保留。请先导出备份后检查。');}
        if(!Array.isArray(rows))throw Error('入画资料格式不正确，原记录已保留。');return visualClone(rows);
    }
    async function commit(namespace,changes){
        const run=()=>{
            const rows=readSync(namespace),map=new Map(rows.map(r=>[r.id,r]));
            for(const change of changes){if((map.get(change.id)?.revision??0)!==change.expectedRevision)throw resourceConflict();}
            for(const change of changes){if(change.delete)map.delete(change.id);else map.set(change.id,visualClone(change.value));}
            try{host.localStorage.setItem(prefix+namespace,JSON.stringify([...map.values()]));}catch{throw Error('资料没有保存成功，当前输入仍保留。请检查浏览器存储空间。');}
        };
        if(host.navigator?.locks?.request)return host.navigator.locks.request(prefix+namespace,run);
        return run();
    }
    return {read:async n=>readSync(n),commit,kind:'localStorage'};
}

export function createVisualResourceRepository(host,{namespace,normalize,adapter,now=()=>Date.now(),uniqueId}={}){
    if(!namespace||typeof normalize!=='function')throw Error('资料库设置不完整。');
    const backend=adapter??(host.indexedDB?indexedDbAdapter(host):localStorageAdapter(host));
    const id=uniqueId??(()=>host.crypto?.randomUUID?.()??'visual-'+now()+'-'+Math.random().toString(36).slice(2));
    const listeners=new Set();
    const notify=()=>{for(const fn of listeners){try{fn();}catch{}}try{host.dispatchEvent?.(new host.CustomEvent('avs-visual-library-changed',{detail:{namespace}}));}catch{}};
    async function list(){return (await backend.read(namespace)).filter(r=>!r.deleted).map(visualClone);}
    async function all(){return (await backend.read(namespace)).map(visualClone);}
    async function get(key){return (await all()).find(r=>r.id===key&&!r.deleted);}
    async function saveMany(values,{expectedRevisions}={}){
        if(!Array.isArray(values)||!values.length)throw Error('没有可保存的资料。');
        const current=new Map((await all()).map(r=>[r.id,r])),seen=new Set(),changes=[],time=now();
        for(const input of values){
            const key=input?.id?visualId(input.id):id();if(seen.has(key))throw Error('导入内容含重复编号，请先整理。');seen.add(key);
            const prior=current.get(key),expected=expectedRevisions?.[key]??input?.revision??0;
            if((prior?.revision??0)!==expected)throw resourceConflict();
            const normalized=normalize({...visualClone(input),id:key});
            const value={...normalized,id:key,revision:expected+1,createdAt:prior?.createdAt??time,updatedAt:time};
            if(JSON.stringify(value).length>8*1024*1024)throw Error('单份资料超过8MB，请分开保存；内容没有截断。');
            changes.push({id:key,expectedRevision:expected,value});
        }
        await backend.commit(namespace,changes);notify();return changes.map(c=>visualClone(c.value));
    }
    async function save(value,options){return (await saveMany([value],options))[0];}
    async function remove(key,{expectedRevision}={}){
        const current=(await all()).find(r=>r.id===key);if(!current||current.deleted)return false;
        if(expectedRevision===undefined)throw Error('请重新打开这份资料后再删除。');
        if(current.revision!==expectedRevision)throw resourceConflict();
        // Tombstones make deletion explicit for backups and future merge tools.
        await backend.commit(namespace,[{id:key,expectedRevision,value:{id:key,revision:expectedRevision+1,deleted:true,createdAt:current.createdAt,updatedAt:now()}}]);notify();return true;
    }
    const snapshot=records=>({format:'avs-visual-resource-snapshot',version:1,namespace,records:visualClone(records)});
    async function exportSnapshot(){return snapshot(await all());}
    function validateSnapshot(input){
        if(input?.format!=='avs-visual-resource-snapshot'||input.version!==1||input.namespace!==namespace||!Array.isArray(input.records))throw Error('这份备份不属于当前入画资料库。');
        if(input.records.length>5000)throw Error('入画备份超过5000条，请分库整理。');
        const seen=new Set(),records=[];
        for(const raw of input.records){
            if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('入画备份含无效记录。');
            const key=visualId(raw.id);if(seen.has(key))throw Error('入画备份含重复编号，请先检查。');seen.add(key);
            const revision=Number(raw.revision);if(!Number.isSafeInteger(revision)||revision<1)throw Error('入画备份的资料版本不正确。');
            const metadata={id:key,revision,createdAt:Number(raw.createdAt)||0,updatedAt:Number(raw.updatedAt)||0};
            const row=raw.deleted===true?{...metadata,deleted:true}:{...normalize({...visualClone(raw),id:key}),...metadata};
            if(JSON.stringify(row).length>8*1024*1024)throw Error('单份入画资料超过8MB，恢复已停止。');records.push(row);
        }
        return snapshot(records);
    }
    function contentKey(row){
        const body=visualClone(row);delete body.revision;delete body.createdAt;delete body.updatedAt;
        const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])):value;
        return JSON.stringify(stable(body));
    }
    const preparedPlans=new WeakMap(),appliedRestores=new WeakMap();
    async function prepareSnapshotRestore(input,{mode='merge'}={}){
        if(!['merge','replace'].includes(mode))throw Error('请选择合并或替换资料。');
        const clean=validateSnapshot(input),current=await all(),existing=new Map(current.map(row=>[row.id,row])),incoming=new Map(clean.records.map(row=>[row.id,row]));
        const changes=[],conflicts=[];let kept=0;
        for(const row of clean.records){
            const prior=existing.get(row.id);
            if(prior&&contentKey(prior)===contentKey(row)){kept++;continue;}
            if(prior&&mode==='merge'){conflicts.push({id:row.id,name:row.name??prior.name??row.id});continue;}
            const next=visualClone(row);if(prior)next.revision=Math.max(prior.revision,row.revision)+1;
            changes.push({id:row.id,expectedRevision:prior?.revision??0,value:next});
        }
        if(conflicts.length){const error=Error('有'+conflicts.length+'份同编号资料内容不同，请先保留两份备份，再明确选择替换。');error.code='RESOURCE_MERGE_CONFLICT';error.conflicts=conflicts;throw error;}
        if(mode==='replace')for(const prior of current){if(!incoming.has(prior.id)&&!prior.deleted)changes.push({id:prior.id,expectedRevision:prior.revision,value:{id:prior.id,revision:prior.revision+1,deleted:true,createdAt:prior.createdAt,updatedAt:now()}});}
        const plan={namespace,mode,changes,kept,rollbackSnapshot:snapshot(current),incoming:clean};
        preparedPlans.set(plan,{changes:visualClone(changes),kept,mode,rollbackSnapshot:snapshot(current)});return plan;
    }
    async function applyPreparedSnapshot(plan){
        const prepared=preparedPlans.get(plan);if(!prepared)throw Error('请先检查这份恢复计划。');
        preparedPlans.delete(plan);
        if(prepared.changes.length)await backend.commit(namespace,prepared.changes);notify();
        const receipt=Object.freeze({restored:prepared.changes.length,kept:prepared.kept,mode:prepared.mode,rollbackSnapshot:visualClone(prepared.rollbackSnapshot)});
        appliedRestores.set(receipt,{...prepared,rolledBack:false});return receipt;
    }
    async function rollbackAppliedSnapshot(receipt){
        const applied=appliedRestores.get(receipt);if(!applied)throw Error('缺少本次资料恢复的回退凭据，当前内容没有覆盖。');
        if(applied.rolledBack)return {rolledBack:0,alreadyRolledBack:true};
        const before=new Map(applied.rollbackSnapshot.records.map(row=>[row.id,row]));
        const changes=applied.changes.map(change=>{
            const writtenRevision=change.value.revision,prior=before.get(change.id);
            const value=prior?{...visualClone(prior),revision:writtenRevision+1,updatedAt:now()}:
                {id:change.id,revision:writtenRevision+1,deleted:true,createdAt:change.value.createdAt,updatedAt:now()};
            return {id:change.id,expectedRevision:writtenRevision,value};
        });
        // These expected versions are those this transaction actually wrote,
        // never versions freshly read from a later user's edits.
        if(changes.length)await backend.commit(namespace,changes);
        applied.rolledBack=true;notify();return {rolledBack:changes.length};
    }
    async function restoreSnapshot(input,options){return applyPreparedSnapshot(await prepareSnapshotRestore(input,options));}
    return {list,all,get,save,saveMany,remove,exportSnapshot,validateSnapshot,prepareSnapshotRestore,applyPreparedSnapshot,rollbackAppliedSnapshot,restoreSnapshot,persistence:backend.kind,subscribe(fn){listeners.add(fn);return()=>listeners.delete(fn);}};
}
