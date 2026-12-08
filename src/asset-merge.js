import {LIBRARY_STORES,libraryKey,validateLibraryRecords} from './library.js';
import {portableResource,encodePortable,decodePortable,FULL_BACKUP_LIMIT,parseFullWorkshopBackup} from './full-backup.js';
import {parseAvsSystemBackup} from './system-backup.js';
import {ASSET_SYNC_STATE_ID,ASSET_SYNC_REPOSITORIES,assetEntityId,assetContentHash,assetSyncCheckpoint,buildAssetSyncManifest,verifyAssetSyncManifest,validateAssetSyncManifest} from './asset-sync-manifest.js';

const clone=value=>structuredClone(value);
const own=(object,key)=>Object.hasOwn(object??{},key);
const rowKey=(store,key)=>store+'\u001f'+libraryKey(key);
const repositoryKeys={identities:'identities',wardrobe:'wardrobe',references:'references',candidates:'archiveCandidates',archiveCandidates:'archiveCandidates'};
const counts=()=>({add:0,update:0,delete:0,keep:0,conflict:0});
function display(value){if(value instanceof Blob)return '原图 '+value.type+' / '+value.size+' 字节';if(!value||typeof value!=='object')return String(value??'');return String(value.name??value.title??value.record?.title??value.poster?.name??value.id??'未命名资料');}
function compareText(value){
    const clean=item=>item instanceof Blob?{原图格式:item.type,字节:item.size}:Array.isArray(item)?item.map(clean):item&&typeof item==='object'?Object.fromEntries(Object.entries(item).filter(([key])=>key!=='data').map(([key,item])=>[key,clean(item)])):item;
    const text=JSON.stringify(clean(value),null,2);return text.length>16000?text.slice(0,16000)+'\n…这里只折叠比较显示，实际完整内容保留。':text;
}
function libraryMap(records){const map=new Map();for(const [store,rows]of Object.entries(records))if(store!=='changeLog')for(const row of rows)map.set(assetEntityId('library',store,row.key),row.value);return map;}
function allValues(records,repositories){const map=libraryMap(records);for(const name of ASSET_SYNC_REPOSITORIES)for(const row of repositories[name]?.records??[])map.set(assetEntityId('repository',name,row.id),row);return map;}
function repositorySnapshots(extra){return Object.fromEntries(ASSET_SYNC_REPOSITORIES.filter(name=>extra?.[name]).map(name=>[name,extra[name]]));}

export function parseAssetMergeFile(text){
    if(typeof text!=='string'||new Blob([text]).size>FULL_BACKUP_LIMIT)throw Error('资产文件超过512 MiB，请分批迁移。');
    let raw;try{raw=JSON.parse(text,(key,value)=>{if(['__proto__','prototype','constructor'].includes(key))throw Error();return value;});}catch{throw Error('资产文件不是完整JSON。');}
    if(raw?.format==='avs-system-backup'){const parsed=parseAvsSystemBackup(text);return {...parsed.workshop,assetOnly:true,formalArchiveIgnored:true};}
    if(raw?.format==='avs-complete-workshop')return {...parseFullWorkshopBackup(text),assetOnly:true};
    if(raw?.format!=='avs-asset-transfer'||raw.version!==1)throw Error('请选择AVS多端资产包、完整作品备份或整套AVS备份。');
    const records=validateLibraryRecords(portableResource(decodePortable(raw.records))),repositories=portableResource(decodePortable(raw.repositories??{}));
    return {format:raw.format,version:1,records,repositories,assetSync:validateAssetSyncManifest(raw.assetSync),assetOnly:true};
}

/** Explicit file exchange; this never touches formal Core archives or connection settings. */
export function createAssetMergeService({library,repositories={},crypto=globalThis.crypto,now=()=>Date.now(),uniqueId=()=>crypto.randomUUID()}={}){
    const stores={};for(const [name,repo]of Object.entries(repositories)){const key=repositoryKeys[name];if(key)stores[key]=repo;}
    const plans=new WeakMap();
    const locked=fn=>library.withExclusive?library.withExclusive(fn):fn(library);
    async function snapshots(){const out={};for(const [name,repo]of Object.entries(stores))out[name]=await repo.exportSnapshot();return out;}
    async function current(raw){const revision=await raw.revision(),records=validateLibraryRecords(portableResource(await raw.exportRecords())),repositories=portableResource(await snapshots());if(await raw.revision()!==revision)throw Error('读取期间图库有新变化，请重新预览。');return {revision,records,repositories};}
    async function manifestFor(records,repos,rawManifest){return rawManifest?verifyAssetSyncManifest(rawManifest,records,repos,{crypto,now}):buildAssetSyncManifest(records,repos,{crypto,now});}
    async function exportPackage(){return locked(async raw=>{
        const state=await current(raw),manifest=await buildAssetSyncManifest(state.records,state.repositories,{crypto,now});
        await raw.applyAssetMerge({records:{changeLog:[{key:ASSET_SYNC_STATE_ID,value:{id:ASSET_SYNC_STATE_ID,manifest}}]},expectedRevision:state.revision});
        const records={...state.records,changeLog:[...(state.records.changeLog??[]).filter(row=>row.key!==ASSET_SYNC_STATE_ID),{key:ASSET_SYNC_STATE_ID,value:{id:ASSET_SYNC_STATE_ID,manifest}}]};
        const archive={format:'avs-asset-transfer',version:1,createdAt:new Date(now()).toISOString(),records:await encodePortable(portableResource(records)),repositories:await encodePortable(portableResource(state.repositories)),assetSync:manifest,
            notice:'仅含作品、原图和人物/服装/候选素材；不含正式角色档案、连接凭据、待画清单或页面草稿。合并前按实体预览。'};
        const blob=new Blob([JSON.stringify(archive)],{type:'application/json'});if(blob.size>FULL_BACKUP_LIMIT)throw Error('多端资产包超过512 MiB，请分批迁移。');return blob;
    });}
    async function prepare(input){
        const incoming=typeof input==='string'?parseAssetMergeFile(input):input;if(!incoming?.records)throw Error('请先读取对端资产文件。');
        const remoteRecords=validateLibraryRecords(clone(incoming.records)),remoteRepos=repositorySnapshots(incoming.repositories??incoming.extraResources);
        for(const [name,snapshot]of Object.entries(remoteRepos)){if(!stores[name])throw Error('本机尚未接入“'+name+'”素材库，不能完整合并。');remoteRepos[name]=stores[name].validateSnapshot(snapshot);}
        const remoteManifest=await manifestFor(remoteRecords,remoteRepos,incoming.assetSync);
        return locked(async raw=>{
            const local=await current(raw),localManifest=await buildAssetSyncManifest(local.records,local.repositories,{crypto,now});
            const left=new Map(localManifest.entities.map(row=>[row.id,row])),right=new Map(remoteManifest.entities.map(row=>[row.id,row]));
            const localValues=allValues(local.records,local.repositories),remoteValues=allValues(remoteRecords,remoteRepos),rows=[],summary=counts();
            for(const id of new Set([...left.keys(),...right.keys()])){
                const a=left.get(id),b=right.get(id);let action='keep',reason='仅本机有这份资料',conflict=false;
                if(!a){action=b.deleted?'delete':'add';reason=b.deleted?'记录对端删除，不导入旧像素':'对端新增';}
                else if(b){
                    if(a.hash===b.hash&&a.deleted===b.deleted)reason='两端内容相同';
                    else if(a.parents.includes(b.hash)){reason=a.deleted?'本机删除包含这个旧版本，不能复活旧副本':'本机已包含对端版本';}
                    else if(b.parents.includes(a.hash)&&!a.deleted){action=b.deleted?'delete':'update';reason='对端基于本机版本继续修改';}
                    else{action='conflict';conflict=true;reason=a.deleted&&!b.deleted?'本机已有删除记录，对端内容需另存或保留删除':b.deleted?'对端删除与本机内容冲突':'两端分别修改，不能比较数字版本判断新旧';}
                }
                const entry=b??a,localValue=localValues.get(id),remoteValue=remoteValues.get(id);
                const canCopy=!!b&&!b.deleted&&entry.domain==='library'&&['gallery','resourceCatalog'].includes(entry.store);
                const remoteAllowed=!(a?.deleted&&!b?.deleted);
                rows.push({id,domain:entry.domain,store:entry.store,key:clone(entry.key),name:display(remoteValue??localValue??entry.key),action,reason,conflict,canCopy,remoteAllowed,
                    local:a?{hash:a.hash,deleted:a.deleted,description:a.deleted?'本机已删除':compareText(localValue)}:null,
                    remote:b?{hash:b.hash,deleted:b.deleted,description:b.deleted?'对端已删除':compareText(remoteValue)}:null});summary[action]++;
            }
            const plan=Object.freeze({format:'avs-asset-merge-preview',version:1,revision:local.revision,rows,summary,legacy:!incoming.assetSync&&!assetSyncCheckpoint(remoteRecords),formalArchiveIgnored:!!incoming.formalArchiveIgnored});
            plans.set(plan,{local,remoteRecords,remoteRepos,localManifest,remoteManifest,localValues,remoteValues,left,right,rows:clone(rows)});return plan;
        });
    }
    function resolve(plan,decisions={}){
        const internal=plans.get(plan);if(!internal)throw Error('请重新读取并预览这份资产包。');
        const finalRecords=clone(internal.local.records),finalRepos=clone(internal.local.repositories),changes={},deletions={},repoChanged=new Set(),resolved=[],summary={...counts(),copy:0};
        const put=(store,key,value)=>{const rows=finalRecords[store]??=[];const at=rows.findIndex(row=>libraryKey(row.key)===libraryKey(key));if(at>=0)rows[at]={key:clone(key),value:clone(value)};else rows.push({key:clone(key),value:clone(value)});(changes[store]??=[]).push({key:clone(key),value:clone(value)});};
        for(const row of internal.rows){
            const a=internal.left.get(row.id),b=internal.right.get(row.id);let decision=own(decisions,row.id)?decisions[row.id]:row.conflict?undefined:(row.action==='keep'?'local':'remote');
            if(!['local','remote','copy'].includes(decision))throw Error('请先处理“'+row.name+'”的两端差异。');
            if(decision==='remote'&&!row.remoteAllowed)throw Error('旧副本不能恢复本机已删除的原编号；可以保留删除，或把图片/素材另存为新编号。');
            if(decision==='copy'&&!row.canCopy)throw Error('这类项目含稳定引用，不能直接另存编号。请保留一侧，或单独导出项目。');
            if(decision==='local'){summary.keep++;if(a)resolved.push({...clone(a),parents:[...new Set([...(a.parents??[]),...(b&&b.hash!==a.hash?[b.hash,...b.parents]:[])])].slice(0,64)});continue;}
            if(decision==='copy'){
                const value=clone(internal.remoteValues.get(row.id)),id='merged-'+uniqueId();value.id=id;if(own(value,'title'))value.title=String(value.title??row.name)+'（对端副本）';if(own(value,'name'))value.name=String(value.name??row.name)+'（对端副本）';
                put(row.store,id,value);summary.copy++;if(a)resolved.push({...clone(a),parents:[...new Set([...(a.parents??[]),b.hash,...b.parents])].filter(hash=>hash!==a.hash).slice(0,64)});continue;
            }
            if(!b)throw Error('对端缺少所选资料，未开始写入。');
            const adopted={...clone(b),parents:[...new Set([...b.parents,...(a&&a.hash!==b.hash?[a.hash,...a.parents]:[])])].filter(hash=>hash!==b.hash).slice(0,64)};resolved.push(adopted);
            if(row.domain==='library'){
                if(b.deleted){finalRecords[row.store]=(finalRecords[row.store]??[]).filter(item=>libraryKey(item.key)!==libraryKey(row.key));if(a&&!a.deleted)(deletions[row.store]??=[]).push(clone(row.key));summary.delete++;}
                else{put(row.store,row.key,internal.remoteValues.get(row.id));summary[a&&!a.deleted?'update':'add']++;}
            }else{
                const snapshot=finalRepos[row.store]??clone(internal.remoteRepos[row.store]);if(!snapshot)throw Error('缺少对应素材库。');
                const value=internal.remoteValues.get(row.id)??{id:row.key,revision:(a?.revision??0)+1,deleted:true,updatedAt:now()};
                snapshot.records=snapshot.records.filter(item=>item.id!==row.key);snapshot.records.push(clone(value));finalRepos[row.store]=snapshot;repoChanged.add(row.store);summary[b.deleted?'delete':a&&!a.deleted?'update':'add']++;
            }
        }
        return {...internal,records:finalRecords,repositories:finalRepos,changes,deletions,repoChanged,resolved,summary};
    }
    async function checkClosure(records,repos){
        const styles=new Set((records.identityImages??[]).filter(row=>Array.isArray(row.key)&&row.key[0]==='style').map(row=>row.key[1])),art=new Set((records.comicArt??[]).map(row=>row.key)),gallery=new Set((records.gallery??[]).map(row=>row.key)),comicIds=(records.comicHistory??[]).map(row=>String(row.key));
        const failures=[],references=new Set((repos.references?.records??[]).filter(row=>!row.deleted).map(row=>row.id));
        const inlineIds=(value,found=new Set())=>{if(!value||typeof value!=='object'||value instanceof Blob)return found;if(value.blob instanceof Blob&&typeof value.id==='string')found.add(value.id);for(const item of Object.values(value))if(item&&typeof item==='object')inlineIds(item,found);return found;};
        const check=(value,path='',inline=new Set())=>{if(!value||typeof value!=='object'||value instanceof Blob)return;for(const [key,item]of Object.entries(value)){
            const next=path?path+'.'+key:key;
            if(typeof item==='string'&&['assetId','sourceAsset'].includes(key)&&!styles.has(item)&&!inline.has(item)&&!(item.startsWith('image:')&&gallery.has(item.slice(6))))failures.push(next+' 的原图缺失：'+item);
            if(typeof item==='string'&&key==='galleryImageId'&&!gallery.has(item))failures.push(next+' 的成图缺失：'+item);
            if(typeof item==='string'&&key==='asset'&&item.startsWith('image:')&&!gallery.has(item.slice(6)))failures.push(next+' 的成图缺失：'+item.slice(6));
            if(typeof item==='string'&&key==='asset'&&item.startsWith('comic:')&&!comicIds.some(id=>item==='comic:'+id||item.startsWith('comic:'+id+':')))failures.push(next+' 的漫画作品缺失：'+item);
            if(typeof item==='string'&&key==='imageId'&&!styles.has(item)&&!gallery.has(item)&&!art.has(item)&&!inline.has(item))failures.push(next+' 的图片缺失：'+item);
            if(key==='referenceIds'&&Array.isArray(item))for(const id of item){const saved=value.referenceAssets?.find(row=>row.referenceId===id&&styles.has(row.assetId));if(!references.has(id)&&!saved)failures.push(next+' 的参考或原图快照缺失：'+id);}
            if(item&&typeof item==='object')check(item,next,inline);
        }};
        for(const store of ['comics','comicHistory'])for(const row of records[store]??[]){const record=store==='comicHistory'?row.value.record:row.value;for(const panel of record?.panels??[])for(const key of ['imageId','previousImageId'])if(panel[key]&&!art.has(panel[key]))failures.push(store+' '+String(row.key)+' 的漫画底图缺失：'+panel[key]);}
        for(const [store,snapshot]of Object.entries(repos))for(const row of snapshot.records??[])if(!row.deleted)check(row,store+' '+row.id,inlineIds(row));
        for(const store of ['comics','comicHistory','posterProjects','resourceCatalog'])for(const row of records[store]??[])check(row.value,store+' '+String(row.key),inlineIds(row.value));
        // Older projects can use other reference schemes. Only explicit known
        // fields are validated; incidental prompt strings are never filenames.
        if(failures.length)throw Object.assign(Error('合并后的引用不完整，请保留对应原图或调整选择：'+failures.slice(0,4).join('；')),{assetMergeMissingReferences:true,failures});
    }
    async function inspectChoices(plan,decisions={}){const value=resolve(plan,decisions);await checkClosure(value.records,value.repositories);return {summary:value.summary,complete:true};}
    function previewImages(plan,id){
        const state=plans.get(plan),row=state?.rows.find(row=>row.id===id);if(!row)throw Error('请重新读取这份资产的比较预览。');
        const select=values=>{let value=values.get(id);if(row.domain==='library'&&['comics','comicHistory'].includes(row.store)){const record=row.store==='comicHistory'?value?.record:value,imageId=record?.panels?.find(panel=>panel.imageId)?.imageId;value=imageId?values.get(assetEntityId('library','comicArt',imageId)):null;}
            const blob=value instanceof Blob?value:value?.blob instanceof Blob?value.blob:value?.image instanceof Blob?value.image:value?.assets?.find(row=>row.blob instanceof Blob)?.blob;
            return blob&&blob.type.startsWith('image/')?blob:null;
        };
        return {local:select(state.localValues),remote:select(state.remoteValues)};
    }
    async function apply(plan,decisions={}){
        const selected=resolve(plan,decisions);await checkClosure(selected.records,selected.repositories);
        return locked(async raw=>{
            if(await raw.revision()!==plan.revision)throw Object.assign(Error('图库在预览后已有新变化，请重新预览；原选择仍保留。'),{assetConflict:true});
            const prepared=[];
            for(const name of selected.repoChanged){const repo=stores[name],next=await repo.prepareSnapshotRestore(selected.repositories[name],{mode:'replace'});
                if(await assetContentHash(next.rollbackSnapshot,{crypto,exact:true})!==await assetContentHash(selected.local.repositories[name],{crypto,exact:true}))throw Error('“'+name+'”在预览后已修改，请重新预览。');prepared.push({name,repo,plan:next});}
            let revision=plan.revision,pixelsCommitted=false;const receipts=[];
            try{
                if(Object.values(selected.changes).some(rows=>rows.length)){const result=await raw.applyAssetMerge({records:selected.changes,expectedRevision:revision});revision=result.revision;pixelsCommitted=true;}
                for(const row of prepared)receipts.push({...row,receipt:await row.repo.applyPreparedSnapshot(row.plan)});
                for(const [store,keys]of Object.entries(selected.deletions))for(const key of keys){
                    const kind=store==='gallery'?'image':store==='identityImages'?'reference':null;if(!kind||typeof raw.referencesTo!=='function')continue;
                    const id=Array.isArray(key)?key.at(-1):key,refs=(await raw.referencesTo(id,{kind})).filter(row=>row.owner);
                    if(refs.length)throw Error('原图仍被当前设置、草稿或任务引用，不能采用删除。请先取消引用，再重新预览。');
                }
                const afterRepos=portableResource(await snapshots()),manifest=await buildAssetSyncManifest(selected.records,afterRepos,{previous:{format:'avs-asset-lineage',version:1,entities:selected.resolved},crypto,now});
                const events=[];for(const row of selected.resolved.filter(row=>row?.deleted&&row.domain==='library')){
                    const legacy={gallery:'image',comicHistory:'comic',resourceCatalog:'resource'}[row.store],id=legacy?legacy+':'+row.key:'asset-delete:'+row.id;
                    events.push({id,kind:legacy??'asset',store:row.store,targetKey:clone(row.key),resourceId:clone(row.key),deletedAt:now(),contentHash:row.hash});
                }
                const result=await raw.applyAssetMerge({records:{changeLog:[{key:ASSET_SYNC_STATE_ID,value:{id:ASSET_SYNC_STATE_ID,manifest}}]},deletions:selected.deletions,changeEvents:events,expectedRevision:revision});
                plans.delete(plan);return {complete:true,revision:result.revision,summary:selected.summary,formalArchiveChanged:false};
            }catch(error){
                const failures=[];for(const row of receipts.reverse())try{await row.repo.rollbackAppliedSnapshot(row.receipt);}catch(failure){failures.push(failure);}
                if(pixelsCommitted||failures.length)throw Object.assign(Error('资产合并没有全部完成。已保留本机资料和已写入原图，不会自动重试或删除这些图片。请重新读取预览。'+error.message),{assetMergePartial:true,cause:error,rollbackErrors:failures});throw error;
            }
        });
    }
    return {exportPackage,prepare,inspectChoices,previewImages,apply,parse:parseAssetMergeFile};
}
