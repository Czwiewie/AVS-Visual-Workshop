import {spanAt} from "./geometry.js";
import {pack} from '../local-zip.js';
import {comicSpec,comicPageBlob} from '../comics.js';
export async function exportVolume(host,record,load,signal,stage=()=>{}){
    const spec=comicSpec(record.layout,record.pages,record);
    if(record.panels.length!==spec.count||record.panels.some(p=>!p.imageId))throw Error('本卷还有空格，完成后再下载全卷。');
    const pages=[];
    for(let i=0;i<spec.pages;i++){
        signal?.throwIfAborted();
        stage('排印第 '+(i+1)+' / '+spec.pages+' 页',i,spec.pages);
        pages.push([String(i+1).padStart(3,'0')+'.png',await comicPageBlob(host,spec,i,record.panels,load,true)]);
    }
    signal?.throwIfAborted();
    const blob=await pack(pages);
    signal?.throwIfAborted();
    return {name:(record.title||'AVS-comic').replace(/[\\/:*?"<>|]/g,'_')+'.cbz',blob};
}


const num=n=>Number.isFinite(n)?n:undefined;
const dims=o=>o&&num(o.width)&&num(o.height)?[o.width,o.height]:undefined;
const imageExt=blob=>({'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/avif':'avif','image/gif':'gif'})[blob.type]??'bin';
const enumValue=(value,values)=>values.includes(value)?value:undefined;

// This is a local inspection export. It never serializes a connection,
// a request payload, account identifiers, story text or free-form errors.
export function panelReceipt(panel,index){
    const g=panel.generation??{};
    const sheet=g.comicSheet;
    return {
        panel:index+1,kind:!panel.imageId?'empty':sheet?'sheet':'panel',
        slot:sheet?num(sheet.slot)+1:undefined,slots:num(sheet?.size),
        protocol:enumValue(g.imageProtocol,['nai','openai','gemini','grok','comfy','seedream','minimax','qwen']),
        route:enumValue(g.imageProvider,['official','other']),
        relay:enumValue(g.naiRelayTransport,['native','generations','auto']),
        naiModel:enumValue(g.naiModel??g.model,['nai-diffusion-4-5-full','nai-diffusion-5-full']),
        requestPixels:dims(g.draw),responsePixels:dims(g.resultSize),
        seed:num(g.seed),steps:num(g.draw?.steps),scale:num(g.draw?.scale),
        requestMs:num(g.drawMs),referenceCount:num(g.referenceCount)??num(g.identityImages?.length),
        savedRevisions:(panel.priorVersions?.length??0)+(panel.previousImageId?1:0),
        lettering:panel.letters?.length??0,reviewIssues:num(panel.letterAreas?.review?.length),
        recovered:g.recoveredPanel===true,needsUpdate:!!panel.artNeedsUpdate
    };
}
export async function exportPageFiles(host,record,page,read,signal){
    if(!Number.isInteger(page)||page<0||page>=record.pages)throw Error('请先选择需要导出的页面。');
    const spec=comicSpec(record.layout,record.pages,record);
    const {start,end}=spanAt(spec,page),panels=record.panels.slice(start,end);
    const rows=[],files=[],numPage=String(page+1).padStart(3,'0');
    const add=async(name,id)=>{
        signal?.throwIfAborted();
        const blob=await read(id);
        if(!blob?.size)throw Error('原图不可读取，未导出不完整的 ZIP。');
        const filename=name+'.'+imageExt(blob);
        files.push([filename,blob]);
        return {filename,bytes:blob.size};
    };
    const retained=record.unsplitPages?.find(p=>p.page===page)??record.sheetOriginals?.find(p=>p.page===page);
    const original=retained?await add('sheet-original',retained.imageId):undefined;
    for(const [i,p] of panels.entries()){
        const file=p.imageId?await add('panel-'+String(i+1).padStart(2,'0'),p.imageId):undefined;
        rows.push({...panelReceipt(p,start+i),...file});
    }
    if(!files.length)throw Error('还没有可导出的画面。');
    const complete=panels.every(p=>p.imageId);
    if(complete){
        signal?.throwIfAborted();
        files.push(['lettered.png',await comicPageBlob(host,spec,page,record.panels,read,true)]);
    }
    const report={version:1,page:page+1,complete,original,panels:rows,
        note:'合绘格的耗时、种子与尺寸属于同一次整页请求。未记录的值省略。图像保留原始文件数据。'};
    files.push(['receipt.json',new Blob([JSON.stringify(report,null,2)],{type:'application/json'})]);
    signal?.throwIfAborted();
    const blob=await pack(files);
    signal?.throwIfAborted();
    return {blob,name:'AVS-page-'+numPage+'.zip'};
}
