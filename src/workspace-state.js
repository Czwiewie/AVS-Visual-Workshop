import {sourceLocator,workComicFingerprint} from './private-work-records.js';

const KEY='avs-workspace-drafts-v1';
const clone=value=>JSON.parse(JSON.stringify(value));
const safeKey=value=>String(value || 'local-workspace').slice(0,2000);
const MODES=new Set(['draw','comic','poster']);
// A local draft belongs to one chat and one source. Keep source text out of the index.
export function creationDraftId(scope,kind,source,person=''){
    if(!scope||!MODES.has(kind))return undefined;
    if(kind==='poster'?!person:!source?.key)return undefined;
    const target=kind==='poster'?person:sourceLocator(source);
    return 'avs-draft:'+workComicFingerprint(JSON.stringify([scope,kind,target]));
}

function portableDraft(row){
    if(!row||typeof row!=='object')return row;
    const {externalDrafts:retired,...local}=row;
    if(!local.illustration)return local;
    const {source,passage,...draft}=row.illustration;
    return {...local,illustration:{...draft,source:sourceLocator(source),passage:sourceLocator(passage)}};
}
const portableScopes=value=>Object.fromEntries(Object.entries(value).map(([scope,row])=>[scope,portableDraft(row)]));

// Local editor state is separate from official archives and submitted requests.
export function createWorkspaceMemory(storage,{onError=()=>{},now=()=>Date.now()}={}){
    let cache={version:1,scopes:{}},loaded=false;
    const restores=new WeakMap();
    function load(){
        if(loaded)return;loaded=true;
        try{const raw=JSON.parse(storage?.getItem(KEY)||'null');if(raw?.version===1&&raw.scopes&&typeof raw.scopes==='object'&&!Array.isArray(raw.scopes))cache={...raw,scopes:portableScopes(raw.scopes)};}
        catch{onError('上次的页面草稿没有读出来，当前填写的内容仍会保留。');}
    }
    function flush(){
        const sorted=Object.entries(cache.scopes).sort((a,b)=>(b[1].updatedAt||0)-(a[1].updatedAt||0)).slice(0,30);
        cache.scopes=Object.fromEntries(sorted);
        cache.writeToken=globalThis.crypto?.randomUUID?.()??String(now())+'-'+Math.random().toString(36);
        try{storage?.setItem(KEY,JSON.stringify(cache));return true;}
        catch{onError('页面草稿还没存好。请保留当前窗口，检查浏览器存储空间。');return false;}
    }
    const api={
        read(scope){load();const row=cache.scopes[safeKey(scope)];return row?clone(row):null;},
        write(scope,value,{restoreOnFailure=false}={}){
            load();const id=safeKey(scope),before=cache.scopes[id]||{};
            const rollback=restoreOnFailure?clone(cache):undefined;
            const next={...before,...clone(value),scope:id,updatedAt:now()};
            if(!MODES.has(next.page))next.page=MODES.has(before.page)?before.page:'draw';
            // Never save credentials, reference pixels, network requests or callbacks here.
            const allowed=['scope','page','updatedAt','scroll','illustration','comic','selectedPeople','creationIdentities','taskProjectDrafts'];
            cache.scopes[id]=portableDraft(Object.fromEntries(allowed.filter(k=>next[k]!==undefined).map(k=>[k,next[k]])));
            const saved=flush();
            if(!saved&&rollback)cache=rollback;
            return saved;
        },
        list(){load();return Object.values(cache.scopes).sort((a,b)=>b.updatedAt-a.updatedAt).map(clone);},
        drop(scope){load();delete cache.scopes[safeKey(scope)];return flush();},
        export(){load();return clone(cache);},
        validate(value){
            if(!value||value.version!==1||!value.scopes||typeof value.scopes!=='object'||Array.isArray(value.scopes)||Object.keys(value.scopes).length>30)throw Error('页面草稿备份格式不完整。');
            if(JSON.stringify(value).length>8*1024*1024)throw Error('页面草稿备份过大。');
            for(const [scope,row]of Object.entries(value.scopes))if(!scope||!row||typeof row!=='object'||!MODES.has(row.page))throw Error('页面草稿缺少聊天或创作类型。');
            return clone({...value,scopes:portableScopes(value.scopes)});
        },
        restore(value,{mode='merge'}={}){
            const checked=this.validate(value);load();
            if(!['merge','replace'].includes(mode))throw Error('请选择合并或替换。');
            cache=mode==='replace'?checked:{version:1,scopes:{...checked.scopes,...cache.scopes}};
            if(!flush())throw Error('页面草稿未能保存，请保留备份后重试。');
        },
        restoreWithReceipt(value,options={}){
            const raw=storage?.getItem(KEY)??null;
            const before=raw?this.validate(JSON.parse(raw)):{version:1,scopes:{}};
            cache=clone(before);loaded=true;
            try{this.restore(value,options);}catch(error){cache=clone(before);throw error;}
            const receipt=Object.freeze({kind:'workspace-restore'});restores.set(receipt,{before,expectedRaw:storage?.getItem(KEY)??null,rolledBack:false});return receipt;
        },
        rollbackRestore(receipt){
            const saved=restores.get(receipt);if(!saved)throw Error('页面草稿缺少本次回退凭据。');if(saved.rolledBack)return;
            const currentRaw=storage?.getItem(KEY)??null;
            if(currentRaw!==saved.expectedRaw)throw Error('页面草稿在恢复后又有新修改，已保留新内容，不覆盖回退。');
            const current=clone(cache);cache=clone(saved.before);loaded=true;
            if(!flush()){cache=current;throw Error('页面草稿未能回退，请保留备份。');}saved.rolledBack=true;
        },
    };
    return api;
}

export function createPagePositions(){
    const positions=new Map();
    return {save(page,top){positions.set(page,Math.max(0,Number(top)||0));},get:page=>positions.get(page)||0,
        values:()=>Object.fromEntries(positions),restore(values){positions.clear();for(const [page,top]of Object.entries(values||{}))positions.set(page,Math.max(0,Number(top)||0));}};
}
