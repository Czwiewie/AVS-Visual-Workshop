import {comicSpec,comicLettering} from './comics.js';
import {comicContinuityPromptState} from './comic-continuity.js';

export const COMIC_BOOK_MAX_PANELS=240;
export const COMIC_BATCH_MAX_PANELS=12;
const clone=value=>structuredClone(value);
const sourceFields=['key','index','text','visualText','selectedText','passage','readingPolicy','reading','referenceModules','earlierInReply','manualComic','focus','background','cardCanon','speaker','latest'];

export function comicSourceSnapshot(source) {
    if(!source||typeof source.key!=='string'||typeof source.text!=='string')throw Error('追加分镜缺少明确的正文来源。');
    return Object.fromEntries(sourceFields.filter(key=>source[key]!==undefined).map(key=>[key,clone(source[key])]));
}

export function longComicRecord(record,source) {
    if(!record?.panels?.length)throw Error('请先建立第一批分镜。');
    const anchor=record.anchorSource??comicSourceSnapshot(source),panels=record.panels.map(panel=>({...panel,sourceSnapshot:panel.sourceSnapshot??clone(anchor)}));
    return {...record,documentVersion:4,projectVersion:4,longForm:true,sourceMode:'panels',anchorSource:anchor,panels,
        bookBatches:record.bookBatches??[{id:'initial:'+record.historyId,startPanel:0,panelCount:panels.length,startPage:0,pages:record.pages,source:clone(anchor)}]};
}

/** Continuation context contains editable design data, never previous page pixels. */
export function comicContinuationContext(record,source,{brief=''}={}) {
    const current=longComicRecord(record,source),spec=comicSpec(current.layout,current.pages,current),last=current.panels.slice(-spec.cells.length),cast=new Map();
    for(const panel of current.panels)for(const role of panel.scene?.characters??[]){const id=role.archiveId||role.comicCastId||role.label||role.id;if(!id)continue;
        cast.set(id,{id,label:role.label||id,appearance:role.positive??'',outfit:role.outfit??'',lastPanelId:panel.id});}
    for(const panel of current.panels)for(const role of panel.continuityState?.roles??[]){
        const id=role.characterId;
        cast.set(id,{...cast.get(id),id,label:role.name,lastPanelId:panel.id,confirmedState:comicContinuityPromptState({continuityState:{roles:[role]}})});
    }
    const text=source.selectedText??source.visualText??source.text,matching=current.panels.filter(panel=>panel.sourceSnapshot?.key===source.key),quotes=matching.map(panel=>panel.scene?.sourceQuote).filter(Boolean);
    let throughOffset=0;for(const quote of quotes){const index=text.indexOf(quote,Math.max(0,throughOffset-quote.length));if(index>=0)throughOffset=Math.max(throughOffset,index+quote.length);}
    return {bookId:current.historyId,title:current.title,pagesAlreadyPlanned:current.pages,panelsAlreadyPlanned:current.panels.length,
        readingDirection:current.readingDirection??'rtl',letterFlow:current.letterFlow??'vertical',cast:[...cast.values()],
        lastPage:last.map(panel=>({id:panel.id,scene:clone(panel.scene),letters:clone(panel.letters??[]),beat:panel.beat??'',continuity:panel.continuity??'',
            ...(panel.continuityState&&{confirmedState:comicContinuityPromptState(panel)})})),
        sameSourceProgress:{throughOffset,recentQuotes:quotes.slice(-8),sourceKey:source.key},
        userContinuationBrief:String(brief).trim(),contract:'Append new panels only. Preserve existing pages, IDs, art and lettering. Explicit source changes are valid; do not reset characters to obsolete clothes.'};
}

export function appendComicBatch(record,batch,{source,uniqueId,brief=''}={}) {
    const current=longComicRecord(record,source),spec=comicSpec(batch.layout,batch.pages,batch);
    if(spec.count>COMIC_BATCH_MAX_PANELS||batch.panels?.length!==spec.count)throw Error('每批追加需要1—12格，且页数和版式对应。');
    const oldSpec=comicSpec(current.layout,current.pages,current);
    if(spec.cells.length!==oldSpec.cells.length||batch.layout!==current.layout)throw Error('追加分镜需要沿用本书每页格数。可在追加后单独调整新页格形。');
    if(current.panels.length+batch.panels.length>COMIC_BOOK_MAX_PANELS)throw Error('本书已达到240格。请另存下一册；已有内容不会被覆盖。');
    const nextId=uniqueId??(()=>globalThis.crypto.randomUUID()),used=new Set(current.panels.map(p=>p.id)),newPanels=batch.panels.map(panel=>{
        let id=nextId();for(let attempt=0;used.has(id)&&attempt<10;attempt++)id=nextId();if(used.has(id))throw Error('新画格编号重复，未追加不完整的分镜。');used.add(id);
        const {imageId,previousImageId,generation,previousGeneration,letterAreas,previousLetterAreas,...design}=clone(panel);
        return {...design,id,letters:comicLettering(design.letters??[]),sourceSnapshot:comicSourceSnapshot(source),artNeedsUpdate:false};
    });
    const batchId=nextId(),cast=new Map((current.cast??[]).map(role=>[role.id,clone(role)]));
    for(const role of batch.cast??[])if(!cast.has(role.id))cast.set(role.id,clone(role));
    return {...current,pages:current.pages+batch.pages,panels:[...current.panels,...newPanels],cast:[...cast.values()],
        bookBatches:[...current.bookBatches,{id:batchId,startPanel:current.panels.length,panelCount:newPanels.length,startPage:current.pages,pages:batch.pages,
            source:comicSourceSnapshot(source),brief:String(brief),lastState:newPanels.at(-1)?.continuity??''}],
        continuationRevision:(current.continuationRevision??0)+1};
}

export function comicBatchIndices(record,{fromPage=1,toPage=fromPage,includeDone=false}={}) {
    const spec=comicSpec(record.layout,record.pages,record),start=Number(fromPage),end=Number(toPage);
    if(!Number.isInteger(start)||!Number.isInteger(end)||start<1||end<start||end>record.pages)throw Error('请填写本书范围内的起止页码。');
    const first=(start-1)*spec.cells.length,last=end*spec.cells.length,
        indices=record.panels.flatMap((panel,index)=>index>=first&&index<last&&(includeDone||!panel.imageId||panel.artNeedsUpdate)?[index]:[]);
    if(indices.length>COMIC_BATCH_MAX_PANELS)throw Error('本批超过12个待画格。请缩小页码范围；已完成的画格不会重复生成。');
    return indices;
}

export function applyComicBatchEdits(batch,edits) {
    if(!Array.isArray(edits)||edits.length!==batch.panels.length)throw Error('追加预览的画格数量已改变。');
    const panels=batch.panels.map((panel,index)=>{
        const edit=edits[index],base=String(edit.base??panel.scene?.base??'').trim();if(!base)throw Error('每个新画格都需要画面描述。');
        return {...panel,beat:String(edit.beat??panel.beat??''),continuity:String(edit.continuity??panel.continuity??''),
            scene:{...panel.scene,base},letters:comicLettering(edit.letters??panel.letters??[])};
    });
    return {...batch,panels};
}
