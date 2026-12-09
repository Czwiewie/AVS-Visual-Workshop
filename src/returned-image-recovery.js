import {readArtistSettlement} from './artist-schedule.js';
import {gptImageRecord,normalizeGptImageRecord} from './gpt-capabilities.js';
import {normalizeArtRepairRequest} from './art-repair-request.js';
import {normalizeGroupedDrawingOrigin} from './grouped-drawing.js';

import {safeWorkOrigin} from './work-origin.js';

const STORE='receipts';

function receiptKey(scope,taskId) {
    if(typeof scope!=='string'||!scope||scope.length>2000||typeof taskId!=='string'||!taskId||taskId.length>160)
        throw Error('没有可核对的原任务或聊天编号。');
    return JSON.stringify([scope,taskId]);
}

export function returnedImageReceipt({scope,taskId,imageId,completed,remaining,receivedAt,comic,artistSchedule,gpt,repair,repairRequest,groupedDrawing,originReceipt},blob) {
    const key=receiptKey(scope,taskId);
    if(typeof imageId!=='string'||!imageId||imageId.length>160||!blob?.size||typeof blob.arrayBuffer!=='function')
        throw Error('回图尚未包含可保存的原始文件。');
    if(comic&&(typeof comic.historyId!=='string'||!comic.historyId||comic.historyId.length>200||
        typeof comic.panelId!=='string'||!comic.panelId||comic.panelId.length>160||
        comic.recognizeOnly!==true&&(!Number.isSafeInteger(comic.revision)||comic.revision<0)))
        throw Error('没有可核对的原画格和项目版本。');
    const schedule=readArtistSettlement(artistSchedule,imageId,scope);
    const imageRecord=normalizeGptImageRecord(gpt??gptImageRecord(blob));
    const identifier=value=>typeof value==='string'&&value.length>0&&value.length<=160;
    if(repair&&(repair.version!==1||!identifier(repair.parentId)||repair.parentId===imageId||!identifier(repair.draftId)||
        !identifier(repair.seriesId)||typeof repair.mask!=='boolean'||!Number.isInteger(repair.issueCount)||repair.issueCount<1||repair.issueCount>20))
        throw Error('没有可核对的返工父作品或草稿编号。');
    const repairInput=repair&&normalizeArtRepairRequest(repairRequest);
    const origin=safeWorkOrigin(originReceipt);
    const grouped=groupedDrawing&&normalizeGroupedDrawingOrigin(groupedDrawing,scope,taskId,imageId);
    if(groupedDrawing&&!grouped)throw Error('没有可核对的原分组、楼层及作品编号。');
    return {key,scope,taskId,imageId,blob,receivedAt:Number.isFinite(receivedAt)?receivedAt:Date.now(),
        ...(origin&&{originReceipt:origin}),
        ...(schedule&&{artistSchedule:schedule}),
        ...(imageRecord&&{gpt:imageRecord}),
        ...(repair&&{repair:{version:1,parentId:repair.parentId,draftId:repair.draftId,mask:repair.mask,issueCount:repair.issueCount,seriesId:repair.seriesId}}),
        ...(repairInput&&{repairRequest:repairInput}),
        ...(grouped&&{groupedDrawing:grouped}),
        ...(comic?{comic:{historyId:comic.historyId,panelId:comic.panelId,
            ...(comic.recognizeOnly===true?{recognizeOnly:true}:{revision:comic.revision})}}:{}),
        completed:Number.isSafeInteger(completed)&&completed>0?completed:1,remaining:remaining===true};
}

export function createReturnedImageRecovery(host,{namespace,library,resolveGroupSource}) {
    let opening;
    function open() {
        if(!opening)opening=new Promise((resolve,reject)=>{
            const request=host.indexedDB.open(namespace+'-returned-images',1);
            request.onupgradeneeded=()=>request.result.createObjectStore(STORE,{keyPath:'key'}).createIndex('scope','scope');
            request.onsuccess=()=>{
                const db=request.result;
                db.onversionchange=()=>{db.close();opening=undefined;};
                resolve(db);
            };
            request.onblocked=()=>reject(Error('暂存库正在被其它页面更新。'));
            request.onerror=()=>reject(request.error??Error('原图暂存库无法打开。'));
        }).catch(error=>{opening=undefined;throw error;});
        return opening;
    }
    async function transact(mode,action) {
        const db=await open();
        return new Promise((resolve,reject)=>{
            const tx=db.transaction(STORE,mode);
            let value,failure;
            const abort=error=>{failure=error;tx.abort();};
            tx.oncomplete=()=>resolve(value);
            tx.onabort=()=>reject(failure??tx.error??Error('原图暂存写入未完成。'));
            try{action(tx.objectStore(STORE),result=>{value=result;},abort);}
            catch(error){abort(error);}
        });
    }
    async function stage(receipt) {
        const key=receiptKey(receipt.scope,receipt.taskId);
        if(key!==receipt.key)throw Error('暂存任务编号已变化。');
        const safe=returnedImageReceipt(receipt,receipt.blob);
        await transact('readwrite',(store,_result,abort)=>{
            const current=store.get(key);
            current.onsuccess=()=>{
                try{
                    if(!current.result){store.add(safe);return;}
                    if(current.result.imageId!==receipt.imageId)abort(Error('原任务还有一张待保存图。'));
                }catch(error){abort(error);}
            };
        });
    }
    function list(scope) {
        if(!scope)return Promise.resolve([]);
        return transact('readonly',(store,result)=>{
            const rows=store.index('scope').getAll(scope);
            rows.onsuccess=()=>result(rows.result);
        });
    }
    function protection({kind,id}) {
        return transact('readonly',(store,result)=>{
            const request=store.getAll();
            request.onsuccess=()=>result(request.result.flatMap(row=>[
                ...((kind==='all'||kind==='image'&&id===row.imageId)?[{kind:'image',id:row.imageId}]:[]),
                ...(row.comic&&(kind==='all'||kind==='comic'&&id===row.comic.historyId)?[{kind:'comic',id:row.comic.historyId}]:[])
            ]));
        });
    }
    async function save(receipt,record) {
        if(receipt.comic&&await library.restoreReturnedComic(receipt))return;
        // Both live and restored saves use one asset ID. The protected marker is
        // written together with the image so cleanup cannot race the queue ack.
        const returnedImage={key:receipt.key,assetId:receipt.imageId};
        const fallback={id:receipt.imageId,scope:receipt.scope,source:'returned-image:'+receipt.imageId,text:'',
            index:null,title:'已恢复原图',date:receipt.receivedAt,...normalizeGptImageRecord(receipt.gpt)};
        const origin=safeWorkOrigin(receipt.originReceipt);
        if(origin){
            fallback.originReceipt=origin;
            if(origin.draftId)fallback.draftId=origin.draftId;
            if(origin.manual)fallback.source='manual';
            if(origin.posterId)fallback.poster={id:origin.posterId,scope:receipt.scope,name:origin.posterId};
            if(origin.floor)fallback.index=origin.floor.index;
        }
        if(receipt.repair)Object.assign(fallback,{title:'已补存返工子版本',repairFrom:receipt.repair,seriesId:receipt.repair.seriesId,
            ...(receipt.repairRequest&&{repairRequest:receipt.repairRequest})});
        if(receipt.groupedDrawing){
            const grouped=normalizeGroupedDrawingOrigin(receipt.groupedDrawing,receipt.scope,receipt.taskId,receipt.imageId);
            if(!grouped)throw Error('原图的分组来源记录不可读，原图仍保留在待保存清单。');
            const source=resolveGroupSource?.(receipt.scope,grouped);
            Object.assign(fallback,{title:'分组插画 · 已补存原图',draftId:grouped.draftId,groupedDrawing:grouped,
                source:grouped.source.key,index:grouped.source.index,
                ...(source&&{text:source.text,passage:source.passage})});
        }
        await library.add({...fallback,...record,id:receipt.imageId,scope:receipt.scope,blob:receipt.blob,returnedImage,
            ...(receipt.artistSchedule&&{artistSchedule:receipt.artistSchedule})},{ifAbsent:true});
        const saved=await library.getImage(receipt.imageId);
        if(saved?.scope!==receipt.scope||saved.returnedImage?.key!==receipt.key||
            saved.returnedImage?.assetId!==receipt.imageId||!saved.blob?.size)
            throw Error('图库已有不同来源的同号文件，原图仍留在本地待保存。');
        return saved;
    }
    async function acknowledge(receipt,{recovered=false,durable=true}={}) {
        if(durable)await transact('readwrite',(store,_result,abort)=>{
            const row=store.get(receipt.key);
            row.onsuccess=()=>{
                try{
                    if(!row.result)return;
                    if(row.result.imageId!==receipt.imageId){abort(Error('原图暂存的版本已变化。'));return;}
                    store.delete(receipt.key);
                }catch(error){abort(error);}
            };
        });
        // Gallery bytes are already committed. A failed protection release
        // leaves the original pinned, and does not turn this into a retry.
        await library.finishReturnedImage(receipt.imageId,receipt.key,{recovered}).catch(()=>{});
    }
    return {stage,list,protection,save,acknowledge};
}
