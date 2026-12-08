import {projectGalleryAsset,normalizeGalleryFilter,galleryFilterKey,galleryAssetMatches,decodeGalleryCursor,encodeGalleryCursor,compareGalleryKey} from './gallery-index.js';
import {settleArtistArtwork} from './artist-schedule.js';
import {normalizeGptImageRecord} from './gpt-capabilities.js';
import {comicForegroundAssetIds} from './comic-page-layers.js';

export const LIBRARY_STORES = Object.freeze(['images','gallery','identityImages','comics','comicArt','posterProjects','comicHistory','resourceCatalog','changeLog']);

/** Resource keys are retained exactly: JSON stringification is for comparing keys, never rewriting them. */
export function libraryKey(value) {
    if (typeof value==='string' && value.length && value.length<20000) return JSON.stringify(value);
    if (typeof value==='number' && Number.isFinite(value)) return JSON.stringify(value);
    if (Array.isArray(value) && value.length && value.length<16) return '['+value.map(libraryKey).join(',')+']';
    throw Error('资料编号格式无效。');
}

export function validateLibraryRecords(input) {
    if (!input || typeof input!=='object' || Array.isArray(input)) throw Error('作品备份内容无效。');
    const output={};let count=0;
    for(const [name,rows] of Object.entries(input)) {
        if(!LIBRARY_STORES.includes(name) || !Array.isArray(rows)) throw Error('作品备份包含不支持的数据表。');
        const known=new Set();
        output[name]=rows.map(row=>{
            if(!row || !Object.hasOwn(row,'value'))throw Error('作品备份条目不完整。');
            const key=libraryKey(row.key);
            if(known.has(key))throw Error('同一份作品备份中有重复编号。');
            known.add(key);if(++count>100000)throw Error('作品备份条目过多，请分批迁移。');
            if(['gallery','comicHistory','resourceCatalog','changeLog'].includes(name) && row.value?.id!==row.key)throw Error('作品编号与条目不一致。');
            if(row.value===null||typeof row.value!=='object')throw Error('作品备份条目内容无效。');
            if(name==='comicArt'&&!(row.value instanceof Blob))throw Error('漫画底图缺少完整原图。');
            if(name==='gallery'&&!(row.value.blob instanceof Blob))throw Error('插画缺少完整原图。');
            if(name==='comics'&&(!Array.isArray(row.value.panels)||row.value.panels.some(panel=>!panel||typeof panel!=='object')))throw Error('漫画项目缺少有效画格。');
            if(name==='comicHistory'&&(!row.value.record||!Array.isArray(row.value.record.panels)))throw Error('漫画历史缺少有效画格。');
            if(name==='resourceCatalog'&&(typeof row.value.name!=='string'||!row.value.name||typeof row.value.kind!=='string'||!row.value.kind))throw Error('素材缺少名称或类型。');
            if(name==='posterProjects'&&row.value.assets!==undefined&&(!Array.isArray(row.value.assets)||row.value.assets.some(asset=>typeof asset?.id!=='string'||!(asset.blob instanceof Blob))))throw Error('海报项目中的参考原图无效。');
            return {key:row.key,value:row.value};
        });
    }
    return output;
}

/** Only explicit resource references count; incidental prompt text never pins an image. */
export function collectAssetReferences(value,target,found=[],path='',seen=new Set()) {
    if(!value || typeof value!=='object' || seen.has(value))return found;
    seen.add(value);
    for(const [key,item] of Object.entries(value)) {
        const next=path?path+'.'+key:key;
        if(typeof item==='string' && ['asset','assetId','sourceAsset','galleryImageId','imageId'].includes(key) &&
            (item===target || item==='image:'+target))found.push(next);
        else if(key==='referenceIds'&&Array.isArray(item)&&item.includes(target))found.push(next);
        else if(item && typeof item==='object')collectAssetReferences(item,target,found,next,seen);
    }
    return found;
}

function decodedSource(row,kind) {
    if (typeof row?.scope==='string') {
        try { const scope=JSON.parse(row.scope);if(Array.isArray(scope)&&scope.length===3)return scope; } catch {}
    }
    if (typeof row?.poster?.scope==='string') {
        try { return JSON.parse(row.poster.scope); } catch {}
    }
    try {
        const source=kind==='comic' ? JSON.parse(row.sourceKey)[0] : row.source;
        const parsed=JSON.parse(source);
        if(Array.isArray(parsed)&&parsed.length>=5)return parsed.slice(0,3);
    } catch {}
    return null;
}

export function historyMetadata(row,kind='image') {
    const record=kind==='comic'?row?.record:row;
    const scope=decodedSource(row,kind) ?? decodedSource(record,kind);
    return {id:row?.id,kind,scope:scope?JSON.stringify(scope):'',cardScope:scope?JSON.stringify(scope.slice(0,2)):'',
        cardKey:row?.cardKey || record?.cardKey || '',date:row?.date ?? record?.historyAt ?? 0,
        title:String(row?.title || record?.title || row?.poster?.name || ''),
        styleName:row?.styleName || record?.generationBaseline?.requestStyle?.name ||
            record?.panels?.find(panel=>panel.generation?.styleName)?.generation?.styleName || '',
        favorite:!!(row?.favorite || record?.favorite),inserted:!!(row?.inserted || record?.inserted),
        managed:row?.retentionManaged===true || record?.retentionManaged===true};
}

export function historyMatches(row,kind,filter={}) {
    const metadata=historyMetadata(row,kind);
    if (filter.scope && metadata.scope!==filter.scope) return false;
    if (filter.cardKey && metadata.cardKey) { if(metadata.cardKey!==filter.cardKey)return false; }
    else if(filter.cardScope) { if(metadata.cardScope!==filter.cardScope)return false; }
    else if(filter.cardKey) return false;
    if (filter.favorite && !metadata.favorite) return false;
    if (filter.styleName && metadata.styleName!==filter.styleName) return false;
    if (filter.from!=null && metadata.date<Number(filter.from)) return false;
    if (filter.to!=null && metadata.date>Number(filter.to)) return false;
    const query=String(filter.query || '').trim().toLocaleLowerCase();
    return !query || [metadata.title,metadata.styleName,row?.model,kind==='comic'?row?.record?.title:''].some(value=>String(value || '').toLocaleLowerCase().includes(query));
}

export function pictureLibrary(host, name) {
    const imageIds = comic => new Set([...(comic?.panels ?? []).flatMap(panel => [panel.imageId,panel.previousImageId]).filter(Boolean),...comicForegroundAssetIds(comic)]);
    const layoutImageIds = resource => resource?.kind==='layout'&&resource.localComicLayout?.version===2
        ? comicForegroundAssetIds({pageDecorations:{0:resource.localComicLayout.decoration}}) : [];
    const currentImages = comic => comic?.panels?.some(panel=>panel.imageId);
    const storedComic = (key,record) => ({id:record.historyId,sourceKey:key,date:record.historyAt,record});
    let database,writeChain=Promise.resolve();
    const referenceProviders=new Map(),transactionErrors=new WeakMap();
    function indexedStore(tx,name){
        const store=tx.objectStore(name);if(!['gallery','comicHistory'].includes(name))return store;
        const kind=name==='gallery'?'image':'comic',index=tx.objectStore('assetIndex');
        return new Proxy(store,{get(target,key){
            if(key==='put')return (value,...args)=>{index.put(projectGalleryAsset(historyMetadata(value,kind),value,kind));return target.put(value,...args);};
            if(key==='delete')return id=>{index.delete(kind+':'+id);return target.delete(id);};
            if(key==='clear')return ()=>target.clear();
            const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;
        }});
    }
    const writeLock='avs-assets:'+name;
    const exclusive=action=>{
        if(host.navigator?.locks?.request)return host.navigator.locks.request(writeLock,{mode:'exclusive'},action);
        const next=writeChain.catch(()=>{}).then(action);writeChain=next.catch(()=>{});return next;
    };
    function bumpRevision(tx){
        const store=tx.objectStore('assetState'),read=store.get('revision');
        read.onsuccess=()=>{try{store.put((Number(read.result)||0)+1,'revision');}catch(error){transactionErrors.set(tx,error);tx.abort();}};
    }
    async function externalReferences(kind,id){
        const found=[];
        for(const [owner,provider]of referenceProviders){
            let rows;try{rows=await provider({kind,id});}catch(error){throw Object.assign(Error('还没能检查“'+owner+'”的图片引用，删除已停止。请重试。'),{assetReferenceUnavailable:true,cause:error});}
            if(!Array.isArray(rows))throw Error('“'+owner+'”没有返回有效的图片引用清单，删除已停止。');
            for(const row of rows)found.push({owner,...(typeof row==='string'?{kind,id:row}:row)});
        }
        return found;
    }
    function openDatabase() {
        database ??= new Promise((resolve, reject) => {
            const request = host.indexedDB.open(name, 9);
            request.onupgradeneeded = () => {
                const db = request.result;
                if (!db.objectStoreNames.contains('images')) db.createObjectStore('images');
                if (!db.objectStoreNames.contains('gallery')) {
                    db.createObjectStore('gallery', {keyPath:'id'}).createIndex('bySource', ['source', 'date', 'id']);
                }
                for (const name of ['identityImages','comics','comicArt','posterProjects']) {
                    if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
                }
                for (const name of ['resourceCatalog','changeLog']) {
                    if (!db.objectStoreNames.contains(name)) db.createObjectStore(name,{keyPath:'id'});
                }
                if(!db.objectStoreNames.contains('restorePoints'))db.createObjectStore('restorePoints',{keyPath:'id'});
                if(!db.objectStoreNames.contains('assetState'))db.createObjectStore('assetState');
                const tx = request.transaction;
                const gallery = tx.objectStore('gallery');
                if (!gallery.indexNames.contains('byDate')) gallery.createIndex('byDate','date');
                if (!db.objectStoreNames.contains('comicHistory')) {
                    const history = db.createObjectStore('comicHistory',{keyPath:'id'});
                    history.createIndex('byDate','date');
                    const source = tx.objectStore('comics').openCursor();
                    source.onsuccess = () => {
                        const cursor = source.result;
                        if (!cursor) return;
                        if (currentImages(cursor.value)) {
                            const record = {...cursor.value,historyId:'legacy:'+cursor.primaryKey,historyAt:0};
                            indexedStore(tx,'comicHistory').put(storedComic(cursor.primaryKey,record));
                            cursor.update(record);
                        }
                        cursor.continue();
                    };
                    const legacy = tx.objectStore('images').openCursor();
                    legacy.onsuccess = () => {
                        const cursor = legacy.result;
                        if (!cursor) return;
                        if (cursor.value.blob && typeof cursor.primaryKey === 'string') {
                            const source = cursor.primaryKey;
                            let index = null;
                            try { index = JSON.parse(source)[3] ?? null; } catch {}
                            indexedStore(tx,'gallery').put({...cursor.value,id:'legacy-image:'+source,source,index,date:cursor.value.date || 0});
                            cursor.delete();
                        }
                        cursor.continue();
                    };
                }
                if(!db.objectStoreNames.contains('assetIndex')){
                    db.createObjectStore('assetIndex',{keyPath:'id'}).createIndex('byDateKindId','sortKey');const index=tx.objectStore('assetIndex');
                    for(const [store,kind]of [['gallery','image'],['comicHistory','comic']]){
                        const read=tx.objectStore(store).openCursor();read.onsuccess=()=>{const cursor=read.result;if(!cursor)return;index.put(projectGalleryAsset(historyMetadata(cursor.value,kind),cursor.value,kind));cursor.continue();};
                    }
                }
            };
            request.onsuccess = () => {
                const db = request.result;
                db.onversionchange = () => { db.close(); database = undefined; };
                resolve(db);
            };
            request.onerror = () => reject(request.error);
            request.onblocked = () => reject(Error('请刷新其它已打开的酒馆页面，再读取历史。'));
        }).catch(error => { database = undefined; throw error; });
        return database;
    }
    async function operation(store, mode, handle) {
        const db = await openDatabase();
        return new Promise((resolve, reject) => {
            const transaction = db.transaction(mode==='readwrite'?(store==='assetState'?['assetState','assetIndex']:[store,'assetState','assetIndex']):store, mode);
            if(mode==='readwrite')bumpRevision(transaction);
            let result;
            transaction.oncomplete = () => resolve(result);
            transaction.onabort = () => reject(transactionErrors.get(transaction)??transaction.error ?? Error('本机图库操作失败。'));
            const abort=error=>{transactionErrors.set(transaction,error);transaction.abort();};
            try {handle(mode==='readwrite'?indexedStore(transaction,store):transaction.objectStore(store), value => { result = value; },abort,transaction);}
            catch(error){try{transaction.abort();}catch{}reject(error);}
        });
    }
    const getRecord = (storeName,key) => operation(storeName,'readonly',(store,result) => {
        const request = store.get(key);
        request.onsuccess = () => result(request.result);
    });
    async function commitComic(key,record,revision,images,{artistSchedule}={}) {
        const db = await openDatabase();
        return new Promise((resolve,reject) => {
            const transaction = db.transaction(['comics','comicArt','comicHistory','assetState','assetIndex'],'readwrite');bumpRevision(transaction);
            const comics = transaction.objectStore('comics'), art = transaction.objectStore('comicArt');
            const history = indexedStore(transaction,'comicHistory');
            const read = comics.get(key);
            let next;
            let conflict = false;
            read.onsuccess = () => {
                const current = read.result;
                if ((current?.revision ?? 0) !== revision) {
                    conflict = true;
                    transaction.abort();
                    return;
                }
                next = {...record,retentionManaged:record.retentionManaged ?? (current?.historyId===record.historyId?current?.retentionManaged===true:true),revision:revision+1,historyId:record.historyId ?? current?.historyId ?? 'legacy:'+key,
                    historyAt:Date.now()};
                const keep = imageIds(next);
                const foreground = new Set(comicForegroundAssetIds(next));
                // A new storyboard starts a new work. Earlier work retains its original images.
                // Old pixels may also be referenced by another project/version. Explicit
                // cleanup scans every owner; changing one panel must not erase them here.
                const deliveries = [];
                for (const [id,blob] of images) {
                    if (!keep.has(id)) continue;
                    art.put(blob,id);
                    const panel=next.panels.find(panel=>panel.imageId===id);
                    if (blob?.size&&(panel||!foreground.has(id))) deliveries.push([id,panel?.generation?.artistSchedule??artistSchedule]);
                }
                comics.put(next,key);
                if (currentImages(next)) history.put(storedComic(key,next));
                else history.delete(next.historyId);
                function settleNext(index){
                    if(index===deliveries.length)return;
                    const [id,receipt]=deliveries[index];
                    settleArtistArtwork(transaction,receipt,id,next.scope,error=>{transactionErrors.set(transaction,error);transaction.abort();},()=>settleNext(index+1));
                }
                settleNext(0);
            };
            transaction.oncomplete = () => resolve(next);
            transaction.onabort = () => {
                const error = conflict ? Error('此分镜已在另一个窗口修改。重新打开漫画可读取最新版。') :
                    transactionErrors.get(transaction)??transaction.error ?? Error('本机漫画保存失败。');
                if (conflict) error.comicConflict = true;
                reject(error);
            };
        });
    }
    async function editComicHistory(id,update) {
        const db = await openDatabase();
        return new Promise((resolve,reject)=>{
            const transaction = db.transaction(['comics','comicArt','comicHistory','assetState','assetIndex'],'readwrite');bumpRevision(transaction);
            const comics = transaction.objectStore('comics'), art = transaction.objectStore('comicArt');
            const history = indexedStore(transaction,'comicHistory');
            const selected = history.get(id);
            selected.onsuccess = () => {
                const entry = selected.result;
                if (!entry) return;
                const active = comics.get(entry.sourceKey);
                active.onsuccess = () => {
                    const current = active.result;
                    const isCurrent = current?.historyId === id;
                    const original = isCurrent ? current : entry.record;
                    const edited = update(original);
                    const keep = imageIds(edited);
                    // Retain pixels until reference-aware cleanup, including imported reuse.
                    if (currentImages(edited)) history.put(storedComic(entry.sourceKey,edited));
                    else history.delete(id);
                    if (isCurrent) comics.put({...edited,revision:current.revision+1},entry.sourceKey);
                };
            };
            transaction.oncomplete = () => resolve();
            transaction.onabort = () => reject(transactionErrors.get(transaction)??transaction.error ?? Error('漫画库操作失败。'));
        });
    }
    const clearArt = ({imageId,previousImageId,letterAreas,previousLetterAreas,generation,previousGeneration,...panel}) => panel;
    const scanStore=(storeName)=>operation(storeName,'readonly',(store,result)=>{
        const rows=[],request=store.openCursor();
        request.onsuccess=()=>{const cursor=request.result;if(!cursor)return result(rows);rows.push({key:cursor.primaryKey,value:cursor.value});cursor.continue();};
    });
    async function exportRecords() {
        const db=await openDatabase();
        return new Promise((resolve,reject)=>{
            // One transaction gives a consistent view even when another tab saves a panel.
            const tx=db.transaction([...LIBRARY_STORES],'readonly'),out={};
            for(const storeName of LIBRARY_STORES){
                out[storeName]=[];const request=tx.objectStore(storeName).openCursor();
                request.onsuccess=()=>{const cursor=request.result;if(!cursor)return;out[storeName].push({key:cursor.primaryKey,value:cursor.value});cursor.continue();};
            }
            tx.oncomplete=()=>resolve(out);tx.onabort=()=>reject(tx.error??Error('作品备份读取失败。'));
        });
    }
    async function importRecords(raw,{mode='merge',expectedRevision,preserveRestorePoint=false}={}) {
        if(!['merge','replace'].includes(mode))throw Error('请选择合并或替换作品。');
        const records=validateLibraryRecords(raw),db=await openDatabase();
        return new Promise((resolve,reject)=>{
            const names=[...LIBRARY_STORES],tx=db.transaction([...names,'restorePoints','assetState','assetIndex'],'readwrite');let conflict;
            const report={written:0,retained:0,deletedRetained:0,mode},deleted=new Map();
            const apply=()=>{try{
                if(mode==='replace')tx.objectStore('assetIndex').clear();
                for(const row of records.changeLog??[])if(Number(row.value?.deletedAt)>(deleted.get(row.key)??0))deleted.set(row.key,Number(row.value.deletedAt));
                for(const name of names){
                    const store=indexedStore(tx,name);
                    if(mode==='replace')store.clear();
                    for(const row of records[name]??[]){
                        const value=row.value;
                        const target=name==='gallery'?'image:'+value.id:name==='comicHistory'?'comic:'+value.id:name==='resourceCatalog'?'resource:'+value.id:name==='comics'?'comic:'+value.historyId:'';
                        if(mode==='merge'&&target&&deleted.has(target)&&deleted.get(target)>=Number(value.updatedAt??value.date??value.historyAt??0)){report.deletedRetained++;continue;}
                        const put=()=>{if(store.keyPath)store.put(value);else store.put(value,row.key);report.written++;};
                        if(mode==='replace'){put();continue;}
                        const request=store.get(row.key);
                        request.onsuccess=()=>{try{
                            if(request.result===undefined||(name==='changeLog'&&Number(value.deletedAt)>Number(request.result.deletedAt)))put();else report.retained++;
                        }catch(error){conflict=error;tx.abort();}};
                    }
                }
            }catch(error){conflict=error;tx.abort();}};
            // The undo copy and restored records commit in one transaction. If space is
            // insufficient, the whole transaction aborts and the live library stays intact.
            const previous={};let pending=names.length;
            for(const name of names){previous[name]=[];const request=tx.objectStore(name).openCursor();request.onsuccess=()=>{
                const cursor=request.result;if(cursor){previous[name].push({key:cursor.primaryKey,value:cursor.value});if(name==='changeLog')deleted.set(cursor.primaryKey,Number(cursor.value.deletedAt)||0);cursor.continue();return;}
                if(--pending)return;
                try{const revision=tx.objectStore('assetState').get('revision');revision.onsuccess=()=>{try{
                    const current=Number(revision.result)||0;
                    if(expectedRevision!==undefined&&current!==expectedRevision){conflict=Object.assign(Error('图库在检查后发生了变化，恢复已停止，请重新读取备份。'),{assetConflict:true});tx.abort();return;}
                    if(!preserveRestorePoint){const undo=tx.objectStore('restorePoints');undo.clear();undo.put({id:'latest',createdAt:Date.now(),records:previous});}
                    tx.objectStore('assetState').put(current+1,'revision');report.revision=current+1;apply();
                }catch(error){conflict=error;tx.abort();}};}catch(error){conflict=error;tx.abort();}
            };}
            tx.oncomplete=()=>resolve(report);tx.onabort=()=>reject(conflict??transactionErrors.get(tx)??tx.error??Error('作品恢复失败，图库未改动。'));
        });
    }
    async function referencesTo(id,{kind='image'}={}) {
        const found=await externalReferences(kind,id),db=await openDatabase();
        return new Promise((resolve,reject)=>{
            const owners=['gallery','comics','comicHistory','posterProjects','resourceCatalog'],tx=db.transaction(owners,'readonly');
            for(const name of owners){const request=tx.objectStore(name).openCursor();request.onsuccess=()=>{
                const cursor=request.result;if(!cursor)return;
                const paths=collectAssetReferences(cursor.value,id);if(paths.length)found.push({store:name,key:cursor.primaryKey,paths});cursor.continue();
            };}
            tx.oncomplete=()=>resolve(found);tx.onabort=()=>reject(tx.error??Error('图片引用暂时无法读取。'));
        });
    }
    async function cleanupOrphanComicArt({dryRun=true,protectedArt=[]}={}) {
        const db=await openDatabase();return new Promise((resolve,reject)=>{
            const owners=['comics','comicHistory','comicArt','resourceCatalog'];
            const tx=db.transaction(dryRun?owners:[...owners,'assetState'],dryRun?'readonly':'readwrite');
            if(!dryRun)bumpRevision(tx);
            const keep=new Set(protectedArt),art=[],report={images:0,bytes:0,dryRun:!!dryRun};let waiting=owners.length;
            const finish=()=>{if(--waiting)return;for(const {key,value}of art)if(!keep.has(key)){report.images++;report.bytes+=value?.size??value?.blob?.size??0;if(!dryRun)tx.objectStore('comicArt').delete(key);}};
            for(const name of owners){
                const request=tx.objectStore(name).openCursor();request.onsuccess=()=>{
                    const cursor=request.result;if(!cursor){finish();return;}
                    if(name==='comicArt')art.push({key:cursor.primaryKey,value:cursor.value});
                    else if(name==='resourceCatalog')for(const id of layoutImageIds(cursor.value))keep.add(id);
                    else for(const id of imageIds(name==='comicHistory'?cursor.value.record:cursor.value))keep.add(id);
                    cursor.continue();
                };
            }
            tx.oncomplete=()=>resolve(report);tx.onabort=()=>reject(transactionErrors.get(tx)??tx.error??Error('未使用漫画底图回收失败。'));
        });
    }
    function updateGallery(id,changes) {
        return operation('gallery','readwrite',store=>{
            const request=store.get(id);request.onsuccess=()=>{if(request.result)store.put({...request.result,...changes});};
        });
    }
    async function cleanupHistory({before,kind='all',protectedAssets=[]}={}) {
        if (!Number.isFinite(Number(before)) || Number(before)<=0) throw Error('请选择有效的清理时间。');
        if (!['all','image','comic'].includes(kind)) throw Error('请选择有效的图库。');
        const external=await externalReferences('all','');
        const protectedSet=new Set([...protectedAssets,...external.filter(row=>['image','comic'].includes(row.kind)&&typeof row.id==='string').map(row=>row.kind+':'+row.id)]);
        const safe=(row,type)=>{
            const m=historyMetadata(row,type),prefix=type==='image'?'image:':'comic:';
            return m.managed && (!row.returnedImage||row.returnedImage.confirmed===true) && m.date>0 && m.date<Number(before) && !m.favorite && !m.inserted &&
                ![...protectedSet].some(value=>value===prefix+m.id || value.startsWith(prefix+m.id+':'));
        };
        const db=await openDatabase();
        return new Promise((resolve,reject)=>{
            const tx=db.transaction(['gallery','comicHistory','comics','comicArt','posterProjects','resourceCatalog','changeLog','assetState','assetIndex'],'readwrite');bumpRevision(tx);
            const stores=Object.fromEntries(['gallery','comicHistory','comics','comicArt','posterProjects','resourceCatalog','changeLog'].map(key=>[key,indexedStore(tx,key)]));
            const rows={},report={images:0,comics:0,bytes:0};let remaining=5;
            for(const name of ['gallery','comicHistory','comics','posterProjects','resourceCatalog']){
                rows[name]=[];const request=stores[name].openCursor();
                request.onsuccess=()=>{
                    const cursor=request.result;
                    if(cursor){rows[name].push({key:cursor.primaryKey,value:cursor.value});cursor.continue();return;}
                    if(--remaining) return;
                    const removed=new Set();
                    const isReferenced=id=>['comicHistory','comics','posterProjects','resourceCatalog'].some(name=>rows[name].some(row=>collectAssetReferences(row.value,id).length));
                    const tombstone=(kind,id)=>stores.changeLog.put({id:kind+':'+id,kind,resourceId:id,deletedAt:Date.now()});
                    if(kind!=='comic') for(const {key,value} of rows.gallery) if(safe(value,'image')&&!isReferenced(value.id)){
                        stores.gallery.delete(key);tombstone('image',value.id);report.images++;report.bytes+=value.blob?.size || 0;
                    }
                    if(kind!=='image') for(const {key,value} of rows.comicHistory) if(safe(value,'comic')&&!isReferenced('comic:'+value.id)){
                        stores.comicHistory.delete(key);tombstone('comic',value.id);removed.add(value.id);report.comics++;
                    }
                    const keep=new Set(),candidates=new Set();
                    for(const {value} of rows.resourceCatalog)for(const id of layoutImageIds(value))keep.add(id);
                    for(const {value} of rows.comicHistory){
                        for(const id of imageIds(value.record))(removed.has(value.id)?candidates:keep).add(id);
                    }
                    for(const {key,value} of rows.comics){
                        if(removed.has(value.historyId)) {
                            stores.comics.put({...value,revision:(value.revision??0)+1,panels:value.panels.map(clearArt)},key);
                            for(const id of comicForegroundAssetIds(value))keep.add(id);
                        }
                        else for(const id of imageIds(value))keep.add(id);
                    }
                    for(const id of candidates) if(!keep.has(id)){
                        const read=stores.comicArt.get(id);read.onsuccess=()=>{report.bytes+=read.result?.size || 0;stores.comicArt.delete(id);};
                    }
                };
            }
            tx.oncomplete=()=>resolve(report);tx.onabort=()=>reject(transactionErrors.get(tx)??tx.error??Error('清理失败，图库未改动。'));
        });
    }
    async function restoreReturnedComic({comic,scope,imageId,blob,gpt,artistSchedule}) {
        if(comic.recognizeOnly===true){
            const history=await getRecord('comicHistory',comic.historyId);
            if(history?.record?.scope!==scope)return false;
            const panel=history.record.panels.find(row=>row.id===comic.panelId);
            if(panel?.imageId!==imageId&&panel?.previousImageId!==imageId)return false;
            return !!(await getRecord('comicArt',imageId))?.size;
        }
        const matches=(await scanStore('comics')).filter(({value})=>value.historyId===comic.historyId&&value.scope===scope);
        if(matches.length!==1)return false;
        const {key,value:record}=matches[0];
        const panel=record.panels.find(row=>row.id===comic.panelId);
        if(!panel)return false;
        // A prior commit may already have succeeded. Never allocate a second
        // art ID or replace a panel edited since the receipt was written.
        if(panel.imageId===imageId&&!panel.artNeedsUpdate){
            const saved=await getRecord('comicArt',imageId);
            if(saved?.size)return true;
        }
        if(record.revision!==comic.revision)return false;
        const panels=record.panels.map(row=>row.id===comic.panelId?{...row,imageId,artNeedsUpdate:false,
            previousImageId:row.imageId,previousGeneration:row.generation,previousLetterAreas:row.letterAreas,
            letterAreas:undefined,generation:artistSchedule?{artistSchedule}:normalizeGptImageRecord(gpt)}:row);
        try {
            await commitComic(key,{...record,panels,retentionManaged:false},record.revision,[[imageId,blob]]);
            return true;
        }catch(error){if(error.comicConflict)return false;throw error;}
    }
    async function applyAssetMerge({records={},deletions={},expectedRevision,changeEvents=[]}={}){
        if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error('请先预览资产合并，并保留本机图库版本。');
        const clean=validateLibraryRecords(records),remove={};let deletionCount=0;
        for(const [name,keys]of Object.entries(deletions)){
            if(!LIBRARY_STORES.includes(name)||!Array.isArray(keys))throw Error('资产删除计划包含不支持的数据表。');
            const seen=new Set();remove[name]=keys.map(key=>{const encoded=libraryKey(key);if(seen.has(encoded)||++deletionCount>100000)throw Error('资产删除计划重复或过大。');seen.add(encoded);if((clean[name]??[]).some(row=>libraryKey(row.key)===encoded))throw Error('同一资产不能同时写入和删除。');return key;});
        }
        if(!Array.isArray(changeEvents)||changeEvents.length>100000)throw Error('资产变更记录无效。');
        const events=validateLibraryRecords({changeLog:changeEvents.map(value=>({key:value?.id,value}))}).changeLog;
        const db=await openDatabase();return new Promise((resolve,reject)=>{
            const tx=db.transaction([...LIBRARY_STORES,'assetState','assetIndex'],'readwrite');let conflict;
            const report={written:0,deleted:0,revision:expectedRevision+1};
            const read=tx.objectStore('assetState').get('revision');read.onsuccess=()=>{try{
                if((Number(read.result)||0)!==expectedRevision){conflict=Object.assign(Error('图库在预览后已有新变化，资产合并已停止，请重新预览。'),{assetConflict:true});tx.abort();return;}
                for(const [name,rows]of Object.entries(clean)){const store=indexedStore(tx,name);for(const row of rows){if(store.keyPath)store.put(row.value);else store.put(row.value,row.key);report.written++;}}
                for(const [name,keys]of Object.entries(remove)){const store=indexedStore(tx,name);for(const key of keys){store.delete(key);report.deleted++;}}
                for(const row of events)tx.objectStore('changeLog').put(row.value);
                tx.objectStore('assetState').put(report.revision,'revision');
            }catch(error){conflict=error;tx.abort();}};
            tx.oncomplete=()=>resolve(report);tx.onabort=()=>reject(conflict??transactionErrors.get(tx)??tx.error??Error('资产合并未完成，图库保持原样。'));
        });
    }
    async function queryAssetPage({cursor,limit=18,filters={},anchor}={}){
        if(!Number.isSafeInteger(limit)||limit<1||limit>48)throw Error('图库每页请使用1—48项。');
        const clean=normalizeGalleryFilter(filters),filterKey=galleryFilterKey(clean),db=await openDatabase();
        return new Promise((resolve,reject)=>{
            const tx=db.transaction(['assetIndex','assetState'],'readonly');let error,result;
            const index=tx.objectStore('assetIndex');
            const read=tx.objectStore('assetState').get('revision');read.onsuccess=()=>{try{
                const revision=Number(read.result)||0,last=decodeGalleryCursor(cursor,{revision,filterKey});
                const encode=key=>encodeGalleryCursor(key,revision,filterKey);
                function scan(target){
                let rows=[],found=false,start=cursor??null,first;
                const previousCursors=[];
                const range=last&&host.IDBKeyRange?.upperBound?host.IDBKeyRange.upperBound(last,true):null;
                const request=index.index('byDateKindId').openCursor(range,'prev');
                request.onsuccess=()=>{try{const entry=request.result;
                    if(!entry||rows.length>limit&&(!target||found)){
                        if(target&&!found&&first){rows=first;start=null;previousCursors.length=0;}
                        const page=rows.slice(0,limit),more=rows.length>limit;
                        result={rows:page,more,revision,nextCursor:more?encode(page.at(-1).sortKey):null,
                            ...(anchor&&{foundAnchor:found,cursor:start,previousCursors})};return;
                    }
                    const value=entry.value;
                    if((!last||compareGalleryKey(value.sortKey,last)<0)&&galleryAssetMatches(value,clean)){
                        if(target&&!found&&rows.length===limit){
                            if(!first)first=[...rows,value];
                            previousCursors.push(start);start=encode(rows.at(-1).sortKey);rows=[];
                        }
                        rows.push(value);if(target===value.id)found=true;
                    }
                    entry.continue();
                }catch(caught){error=caught;tx.abort();}};
                }
                if(!anchor||cursor)scan();
                else{
                    const asset=index.get(anchor);
                    asset.onsuccess=()=>{try{scan(asset.result&&galleryAssetMatches(asset.result,clean)?anchor:undefined);}catch(caught){error=caught;tx.abort();}};
                }
            }catch(caught){error=caught;tx.abort();}};
            tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(error??tx.error??Error('图库索引暂时无法读取。'));
        });
    }
    async function getAssetFacets({filters={}}={}){
        const clean=normalizeGalleryFilter(filters),db=await openDatabase();return new Promise((resolve,reject)=>{
            const tx=db.transaction('assetIndex','readonly'),sets={characters:new Map(),models:new Map(),styles:new Map(),artists:new Map(),outfits:new Map()};let limited=false;
            const add=(kind,id,label)=>{if(!id||sets[kind].has(id))return;if(sets[kind].size>=200){limited=true;return;}sets[kind].set(id,{id,label:label||id});};
            const read=tx.objectStore('assetIndex').openCursor();read.onsuccess=()=>{const cursor=read.result;if(!cursor)return;const row=cursor.value;if(galleryAssetMatches(row,clean)){
                row.characterIds?.forEach((id,index)=>add('characters',id,row.characterNames?.[index]||id));
                add('models',row.model,row.model);add('styles',row.styleName,row.styleName);add('artists',row.artistId,row.artistName);row.outfitIds?.forEach((id,index)=>add('outfits',id,row.outfitNames?.[index]||id));
            }cursor.continue();};
            tx.oncomplete=()=>resolve({...Object.fromEntries(Object.entries(sets).map(([key,map])=>[key,[...map.values()].sort((a,b)=>a.label.localeCompare(b.label))])),limited});tx.onabort=()=>reject(tx.error??Error('图库筛选项暂时无法读取。'));
        });
    }
    async function getAssetPreview(kind,id){
        if(!['image','comic'].includes(kind)||typeof id!=='string'||!id)throw Error('请先选择作品。');
        const row=await getRecord(kind==='comic'?'comicHistory':'gallery',id);if(!row)throw Error('这份作品已被移除，请刷新图库。');
        const imageId=kind==='comic'?row.record?.panels?.find(panel=>panel.imageId)?.imageId:undefined;
        const blob=kind==='comic'?(imageId?await getRecord('comicArt',imageId):null):row.blob;
        if(!blob||typeof blob.arrayBuffer!=='function')throw Error('这份作品还没有可预览的原图。');
        return {blob,metadata:projectGalleryAsset(historyMetadata(row,kind),row,kind)};
    }
    const api={
        queryAssetPage,getAssetFacets,getAssetPreview,applyAssetMerge,
        getAssetRecord:(kind,id)=>{if(!['image','comic'].includes(kind)||typeof id!=='string'||!id)throw Error('请先选择作品。');return getRecord(kind==='comic'?'comicHistory':'gallery',id);},
        revision:async()=>Number(await getRecord('assetState','revision'))||0,
        registerAssetReferenceProvider(name,provider){if(typeof name!=='string'||!name||typeof provider!=='function')throw Error('资料引用检查器无效。');referenceProviders.set(name,provider);return()=>referenceProviders.delete(name);},
        listStoreRecords(storeName){if(!LIBRARY_STORES.includes(storeName))throw Error('不支持这类资料。');return scanStore(storeName);},
        async listProjects(){
            const db=await openDatabase();
            return new Promise((resolve,reject)=>{
                const tx=db.transaction(['comics','posterProjects'],'readonly'),rows=[];
                for(const name of ['comics','posterProjects']){
                    const request=tx.objectStore(name).openCursor();request.onsuccess=()=>{
                        const cursor=request.result;if(!cursor)return;
                        // Project values can contain many original Blob handles. Project
                        // browsing retains only this small projection before advancing.
                        const key=cursor.primaryKey,value=cursor.value;
                        if(name==='comics'){
                            const decoded=decodedSource({sourceKey:key},'comic');
                            rows.push({key,kind:'comic',scope:value.scope??(decoded?JSON.stringify(decoded):''),title:String(value.title??'漫画项目'),characterId:'',updatedAt:value.historyAt??value.updatedAt??0});
                        }else{
                            let parts=[];try{parts=JSON.parse(key);}catch{}
                            const title=String(value.title??value.name??value.characterName??value.draft?.design?.brief?.slice(0,36)??'').trim()||'海报项目';
                            rows.push({key,kind:'poster',scope:value.scope??(parts[0]==='portrait'?parts[1]:'')??'',title,characterId:value.characterId??value.character_id??value.personId??value.sourceCharacterId??(parts[0]==='portrait'?parts[2]:'')??'',updatedAt:value.updatedAt??value.savedAt??0});
                        }
                        cursor.continue();
                    };
                }
                tx.oncomplete=()=>resolve(rows.sort((a,b)=>b.updatedAt-a.updatedAt));
                tx.onabort=()=>reject(tx.error??Error('创作项目目录暂时无法读取。'));
            });
        },
        exportRecords,importRecords,referencesTo,cleanupOrphanComicArt,
        async lastRestorePoint(){const point=await getRecord('restorePoints','latest');return point?{id:point.id,createdAt:point.createdAt}:null;},
        async undoLastRestore(){const point=await getRecord('restorePoints','latest');if(!point)throw Error('还没有可撤销的作品恢复记录。');return importRecords(point.records,{mode:'replace'});},
        async listResources({kind,query=''}={}){const rows=(await scanStore('resourceCatalog')).map(row=>row.value);const text=String(query).trim().toLocaleLowerCase();return rows.filter(row=>(!kind||row.kind===kind)&&(!text||[row.name,row.description,...(row.tags??[])].join(' ').toLocaleLowerCase().includes(text))).sort((a,b)=>(b.updatedAt??0)-(a.updatedAt??0));},
        getResource:id=>getRecord('resourceCatalog',id),
        putResource(record){if(!record?.id||typeof record.id!=='string'||!record.kind||!record.name)throw Error('资料需要编号、类型和名称。');return operation('resourceCatalog','readwrite',store=>store.put({...record,updatedAt:Date.now()}));},
        putResources(records){
            if(!Array.isArray(records)||!records.length||records.length>2000||records.some(record=>!record?.id||typeof record.id!=='string'||!record.kind||!record.name)||new Set(records.map(row=>row.id)).size!==records.length)throw Error('素材列表需要唯一编号、类型和名称。');
            return operation('resourceCatalog','readwrite',store=>{for(const record of records)store.put({...record,updatedAt:Date.now()});});
        },
        async removeResource(id){
            const db=await openDatabase();return new Promise((resolve,reject)=>{
                const tx=db.transaction(['resourceCatalog','changeLog','assetState'],'readwrite');bumpRevision(tx);
                tx.objectStore('resourceCatalog').delete(id);tx.objectStore('changeLog').put({id:'resource:'+id,kind:'resource',resourceId:id,deletedAt:Date.now()});
                tx.oncomplete=()=>resolve();tx.onabort=()=>reject(transactionErrors.get(tx)??tx.error??Error('资料未能删除。'));
            });
        },
        getPosterProject:key=>getRecord('posterProjects',key),
        async getPosterArtworkUses(id,{scope,characterId}={}){
            if(!id)return [];
            const uses=[];
            for(const {key,value} of await scanStore('posterProjects'))for(const ref of value.draft?.references??[]){
                const origin=ref.sourceArtwork;
                if(origin?.workId!==id||scope&&origin.scope!==scope||characterId&&origin.characterId!==characterId)continue;
                uses.push({projectKey:key,scope:origin.scope,characterId:origin.characterId,referenceId:ref.id,composition:origin.composition});
            }
            return uses;
        },
        removePosterProject:key=>operation('posterProjects','readwrite',store=>store.delete(key)),
        async commitPosterProject(key,record,revision=0,{sourceArtwork}={}) {
            const db=await openDatabase();return new Promise((resolve,reject)=>{
                const tables=sourceArtwork?['posterProjects','assetState','gallery']:['posterProjects','assetState'];
                const tx=db.transaction(tables,'readwrite'),store=tx.objectStore('posterProjects');let next,conflict;bumpRevision(tx);
                tx.oncomplete=()=>resolve(next);tx.onabort=()=>reject(conflict??transactionErrors.get(tx)??tx.error??Error('本机写真草稿保存失败。'));
                const commit=()=>{
                    const read=store.get(key);read.onsuccess=()=>{
                        try {
                            if((read.result?.storageRevision??0)!==revision){conflict=Object.assign(Error('另一窗口已修改这份写真草稿，请重新打开核对；当前未保存内容仍在窗口中。'),{posterConflict:true});tx.abort();return;}
                            next={...record,updatedAt:Date.now(),storageRevision:revision+1};store.put(next,key);
                        }catch(error){conflict=error;tx.abort();}
                    };
                };
                if(!sourceArtwork){commit();return;}
                const original=tx.objectStore('gallery').get(sourceArtwork.id);
                original.onsuccess=()=>{
                    const row=original.result;
                    if(row?.blob?.size!==sourceArtwork.size||historyMetadata(row).scope!==sourceArtwork.scope){conflict=Error('图库原图已移除或改变，海报草稿保留。');tx.abort();return;}
                    commit();
                };
            });
        },
        getComic: key => getRecord('comics',key),
        async getComicProjectKey(scope,historyId) {
            if(!scope||!historyId)return undefined;
            const history=await getRecord('comicHistory',historyId);
            if(history?.record?.scope===scope)return history.sourceKey;
            return (await scanStore('comics')).find(({value})=>value.scope===scope&&value.historyId===historyId)?.key;
        },
        getComicArt: id => getRecord('comicArt',id),
        commitComic,
        restoreReturnedComic,
        listHistory(kind,offset=0,limit=24,filter={}) {
            return operation(kind==='comic'?'comicHistory':'gallery','readonly',(store,result)=>{
                const rows = [];
                let skipped = 0;
                const request = store.index('byDate').openCursor(null,'prev');
                request.onsuccess = () => {
                    const cursor = request.result;
                    if (!cursor || rows.length>limit) return result({rows:rows.slice(0,limit),more:rows.length>limit});
                    if(!historyMatches(cursor.value,kind,filter)){cursor.continue();return;}
                    if(skipped<offset){skipped++;cursor.continue();return;}
                    rows.push(cursor.value);
                    cursor.continue();
                };
            });
        },
        findHistoryIndex(kind,id,filter={}) {
            return operation(kind==='comic'?'comicHistory':'gallery','readonly',(store,result)=>{
                const target=store.get(id);
                target.onsuccess=()=>{
                    if(!target.result||!historyMatches(target.result,kind,filter))return result(-1);
                    let position=0;
                    const request=store.index('byDate').openCursor(null,'prev');
                    request.onsuccess=()=>{
                        const cursor=request.result;
                        if(!cursor)return result(-1);
                        if(cursor.value.id===id)return result(position);
                        if(historyMatches(cursor.value,kind,filter))position++;
                        cursor.continue();
                    };
                };
            });
        },
        renameComic(id,title) {
            return editComicHistory(id,record=>({...record,title}));
        },
        clearComicPage(id,page,cellCount) {
            return editComicHistory(id,record=>({...record,panels:record.panels.map((panel,index)=>
                Math.floor(index/cellCount)===page ? clearArt(panel) : panel)}));
        },
        dropComic(id) {
            return editComicHistory(id,record=>({...record,panels:record.panels.map(clearArt)}));
        },
        async list(source) {
            const rows = await operation('gallery', 'readonly', (store, result) => {
                const matches = [];
                const bounds = host.IDBKeyRange.bound([source.key, 0, ''], [source.key, Number.MAX_SAFE_INTEGER, '\uffff']);
                const request = store.index('bySource').openCursor(bounds, 'prev');
                request.onsuccess = () => {
                    const cursor = request.result;
                    if (!cursor || matches.length >= 30) return result(matches);
                    if (cursor.value.text === source.text) matches.push(cursor.value);
                    cursor.continue();
                };
            });
            if (rows.length) return rows;
            const old = await operation('images', 'readonly', (store, result) => {
                const request = store.get(source.key);
                request.onsuccess = () => result(request.result);
            });
            return old?.blob && old.text === source.text ? [{...old, index:source.index}] : [];
        },
        add(record,{ifAbsent=false}={}) {
            return operation('gallery','readwrite',(store,_result,abort,transaction)=>{
                const put=()=>{
                    store.put({...record,retentionManaged:true});
                    settleArtistArtwork(transaction,record.artistSchedule,record.id,record.scope,abort);
                };
                if(!ifAbsent){put();return;}
                const current=store.get(record.id);
                current.onsuccess=()=>{try{if(current.result===undefined)put();}catch(error){abort(error);}};
            });
        },
        readArtistSchedule:key=>getRecord('assetState',key),
        writeArtistSchedule:(key,policy)=>operation('assetState','readwrite',store=>store.put(policy,key)),
        getImage: id=>getRecord('gallery',id),
        finishReturnedImage(id,key,{recovered=false}={}){
            return operation('gallery','readwrite',(store,_result,abort)=>{
                const read=store.get(id);
                read.onsuccess=()=>{
                    try{
                        const row=read.result;
                        if(row?.returnedImage?.key!==key||row.returnedImage.confirmed===true)return;
                        store.put({...row,returnedImage:{...row.returnedImage,confirmed:true},retentionManaged:!recovered});
                    }catch(error){abort(error);}
                };
            });
        },
        setFavorite(kind,id,favorite){return kind==='comic'?editComicHistory(id,record=>({...record,favorite:!!favorite})):updateGallery(id,{favorite:!!favorite});},
        markInserted(kind,id,inserted=true){return kind==='comic'?editComicHistory(id,record=>({...record,inserted:!!inserted})):updateGallery(id,{inserted:!!inserted});},
        cleanupHistory,
        async storageSummary(){
            const [gallery,comics,art,references,posters]=await Promise.all(['gallery','comicHistory','comicArt','identityImages','posterProjects'].map(scanStore));
            const bytes=rows=>rows.reduce((n,row)=>n+(row.value.blob?.size ?? row.value.size ?? 0),0);
            const posterBytes=posters.reduce((n,row)=>n+(row.value.assets??[]).reduce((s,asset)=>s+(asset.blob?.size??0),0),0);
            const undo=await getRecord('restorePoints','latest'),seen=new Set();
            const binaryBytes=value=>{if(value instanceof Blob)return value.size;if(!value||typeof value!=='object'||seen.has(value))return 0;seen.add(value);return Object.values(value).reduce((sum,item)=>sum+binaryBytes(item),0);};
            const restoreBytes=binaryBytes(undo?.records);
            return {images:gallery.length,comics:comics.length,posterProjects:posters.length,posterBytes,restoreBytes,imageBytes:bytes(gallery),comicBytes:bytes(art),referenceBytes:bytes(references)+posterBytes,
                bytes:bytes(gallery)+bytes(art)+bytes(references)+posterBytes+restoreBytes,favorites:gallery.filter(row=>historyMetadata(row.value).favorite).length+
                    comics.filter(row=>historyMetadata(row.value,'comic').favorite).length};
        },
        async listMetadata(kind='image'){return (await scanStore(kind==='comic'?'comicHistory':'gallery')).map(row=>historyMetadata(row.value,kind));},
        async putStyleImages(entries){
            if(!Array.isArray(entries)||entries.some(([id,blob])=>typeof id!=='string'||!blob||typeof blob.arrayBuffer!=='function'))throw Error('参考原图格式无效。');
            return operation('identityImages','readwrite',store=>{for(const [id,blob] of entries)store.put(blob,['style',id]);});
        },
        async drop(id) {
            const external=await externalReferences('image',id);
            if(external.length)throw Object.assign(Error('这张图仍被 '+external.length+' 份人物、项目或素材使用。先取消引用，再删除。'),{assetReferenced:true,references:external});
            const db=await openDatabase();return new Promise((resolve,reject)=>{
                const owners=['comics','comicHistory','posterProjects','resourceCatalog'];
                const tx=db.transaction(['gallery','changeLog','assetState','assetIndex',...owners],'readwrite');let remaining=owners.length,blocked;bumpRevision(tx);
                const references=[];
                for(const name of owners){
                    const request=tx.objectStore(name).openCursor();request.onsuccess=()=>{
                        const cursor=request.result;
                        if(cursor){const paths=collectAssetReferences(cursor.value,id);if(paths.length)references.push({store:name,key:cursor.primaryKey,paths});cursor.continue();return;}
                        if(--remaining)return;
                        if(references.length){blocked=Object.assign(Error('这张图仍被 '+references.length+' 份项目或素材使用。先取消引用，再删除。'),{assetReferenced:true,references});tx.abort();return;}
                        indexedStore(tx,'gallery').delete(id);tx.objectStore('changeLog').put({id:'image:'+id,kind:'image',resourceId:id,deletedAt:Date.now()});
                    };
                }
                tx.oncomplete=()=>resolve();tx.onabort=()=>reject(blocked??transactionErrors.get(tx)??tx.error??Error('图片未能删除。'));
            });
        },
        renameImage(id,title) {
            return operation('gallery','readwrite',store=>{
                const read = store.get(id);
                read.onsuccess = () => { if (read.result) store.put({...read.result,title}); };
            });
        },
        getIdentityImage(key) {
            return operation('identityImages','readonly',(store, result) => {
                const request = store.get(key);
                request.onsuccess = () => result(request.result);
            });
        },
        putIdentityImage(key, image) {
            return operation('identityImages','readwrite',store => store.put(image,key));
        },
        async dropIdentityImage(key) {
            const id=Array.isArray(key)?key.at(-1):key;
            const refs=await referencesTo(id,{kind:'reference'});
            if(refs.length)throw Object.assign(Error('这张原图仍有 '+refs.length+' 处引用，先取消引用再删除。'),{assetReferenced:true,references:refs});
            return operation('identityImages','readwrite',store => store.delete(key));
        },
        getStyleImage(id) {
            return getRecord('identityImages',['style',id]);
        },
        putStyleImage(id,image) {
            return operation('identityImages','readwrite',store=>store.put(image,['style',id]));
        },
        async removeStyleImage(id) {
            const refs=await referencesTo(id,{kind:'reference'});
            if(refs.length)throw Object.assign(Error('这张原图仍有 '+refs.length+' 处引用，先取消引用再删除。'),{assetReferenced:true,references:refs});
            return operation('identityImages','readwrite',store=>store.delete(['style',id]));
        },
        close() { database?.then(db => db.close()).catch(() => {}); }
    };
    // Every public write shares one lock across tabs. A restore can hold that lock
    // across its formal-archive, resources and configuration phases using the raw
    // facade below, without recursively waiting for its own navigator lock.
    const writes=new Set(['removePosterProject','commitPosterProject','commitComic','restoreReturnedComic','renameComic','clearComicPage','dropComic','add','finishReturnedImage','setFavorite','markInserted','cleanupHistory','putStyleImages','drop','renameImage','putIdentityImage','dropIdentityImage','putStyleImage','removeStyleImage','importRecords','putResource','putResources','removeResource','undoLastRestore','applyAssetMerge']);
    const locked={...api};
    for(const key of writes)locked[key]=(...args)=>exclusive(()=>api[key](...args));
    locked.cleanupOrphanComicArt=options=>options?.dryRun===false?exclusive(()=>api.cleanupOrphanComicArt(options)):api.cleanupOrphanComicArt(options);
    locked.withExclusive=action=>{if(typeof action!=='function')throw Error('资料操作缺少处理函数。');return exclusive(()=>action(api));};
    return locked;
}
