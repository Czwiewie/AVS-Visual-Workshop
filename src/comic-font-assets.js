export const COMIC_FONT_MAX_BYTES=12*1024*1024;
export const COMIC_FONT_TOTAL_BYTES=32*1024*1024;
export const isComicFontId=value=>typeof value==='string'&&/^font-[a-f0-9]{64}$/.test(value);
export const comicFontFamily=id=>{if(!isComicFontId(id))throw Error('漫画字体编号无效。');return 'AVSComic_'+id.slice(5);};
const loadedByDocument=new WeakMap(),checkedBlobs=new WeakMap();
function fontFormat(bytes){
    const head=String.fromCharCode(...bytes.subarray(0,4)),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    if(head==='wOF2'||head==='wOFF'){if(bytes.length<48||view.getUint32(8,false)!==bytes.length||!view.getUint16(12,false))throw Error('字体文件的声明长度或字表不完整。');return head==='wOF2'?'woff2':'woff';}
    if(head==='OTTO'||bytes[0]===0&&bytes[1]===1&&bytes[2]===0&&bytes[3]===0){if(bytes.length<28||!view.getUint16(4,false))throw Error('字体字表不完整。');return head==='OTTO'?'otf':'ttf';}
    throw Error('请选择真实的WOFF2、TTF或OTF字体文件，不能把改扩展名的其它文件当字体。');
}
const mime={woff2:'font/woff2',woff:'font/woff',ttf:'font/ttf',otf:'font/otf'};
export function validateComicFontAssets(raw=[]){
    if(!Array.isArray(raw)||raw.length>8)throw Error('一本漫画最多保存8份字体，请先移除未使用的字体。');
    const ids=new Set();let bytes=0;
    return raw.map(row=>{
        if(!row||!isComicFontId(row.id)||ids.has(row.id)||typeof row.name!=='string'||!row.name.trim()||row.name.length>240||!row.blob||typeof row.blob.arrayBuffer!=='function'||row.blob.size<=0||row.blob.size>COMIC_FONT_MAX_BYTES)throw Error('漫画字体资料不完整、编号重复或超过12MiB。');
        ids.add(row.id);bytes+=row.blob.size;if(bytes>COMIC_FONT_TOTAL_BYTES)throw Error('本书字体合计超过32MiB。');
        if(typeof row.licenseNote!=='undefined'&&(typeof row.licenseNote!=='string'||row.licenseNote.length>4000))throw Error('字体备注过长或格式无效。');
        return {id:row.id,name:row.name.trim(),blob:row.blob,bytes:row.blob.size,format:row.format??'',licenseNote:row.licenseNote??'',sourceName:typeof row.sourceName==='string'?row.sourceName.slice(0,300):''};
    });
}
async function checkedFont(host,asset){
    const previous=checkedBlobs.get(asset.blob);if(previous&&(!asset.id||previous.id===asset.id))return previous;
    if(!host.crypto?.subtle)throw Error('当前浏览器不能核对字体摘要，请使用支持Web Crypto的酒馆页面。');
    const bytes=new Uint8Array(await asset.blob.arrayBuffer()),format=fontFormat(bytes);
    const digest=Array.from(new Uint8Array(await host.crypto.subtle.digest('SHA-256',bytes)),number=>number.toString(16).padStart(2,'0')).join('');
    const id='font-'+digest;if(asset.id&&asset.id!==id)throw Error('字体文件与编号摘要不一致，本轮没有使用替换内容。');
    const result={id,format,bytes};checkedBlobs.set(asset.blob,result);return result;
}
export async function loadComicFontAssets(host,assets=[],usedIds){
    const clean=validateComicFontAssets(assets),ids=usedIds?new Set(usedIds):new Set(clean.map(row=>row.id));
    for(const id of ids)if(!clean.some(row=>row.id===id))throw Error('本书缺少正在使用的字体文件，请重新导入完整项目，或明确改选内置字体。');
    if(!ids.size)return [];
    if(!host.FontFace||!host.document?.fonts?.add)throw Error('当前浏览器不能载入本书字体，文字仍保留，请换支持FontFace的浏览器或改选内置字体。');
    let cache=loadedByDocument.get(host.document);if(!cache){cache=new Map();loadedByDocument.set(host.document,cache);}
    const result=[];for(const asset of clean.filter(row=>ids.has(row.id))){const checked=await checkedFont(host,asset);let face=cache.get(asset.id)?.face;
        if(!face){try{face=new host.FontFace(comicFontFamily(asset.id),checked.bytes.buffer,{style:'normal',weight:'100 900'});await face.load();if(face.status!=='loaded')throw Error();host.document.fonts.add(face);}catch(error){throw Object.assign(Error('字体“'+asset.name+'”未能被浏览器识别或载入，请保留原文件并重新选择。'),{cause:error});}}
        cache.delete(asset.id);cache.set(asset.id,{face,bytes:asset.blob.size});
        result.push({id:asset.id,family:comicFontFamily(asset.id),status:face.status});
    }
    let total=[...cache.values()].reduce((sum,row)=>sum+row.bytes,0);
    for(const [id,row]of cache){if(cache.size<=16&&total<=64*1024*1024)break;if(ids.has(id))continue;host.document.fonts.delete?.(row.face);cache.delete(id);total-=row.bytes;}
    return result;
}
export async function importComicFont(host,file,{name=file?.name??'本书字体',licenseNote=''}={}){
    if(!file||typeof file.arrayBuffer!=='function'||!file.size||file.size>COMIC_FONT_MAX_BYTES)throw Error('字体文件请保持在12MiB以内。');
    const checked=await checkedFont(host,{blob:file});const asset={id:checked.id,name:String(name).trim()||'本书字体',blob:new Blob([checked.bytes],{type:mime[checked.format]}),format:checked.format,bytes:file.size,licenseNote,sourceName:file.name??''};
    validateComicFontAssets([asset]);await loadComicFontAssets(host,[asset]);return asset;
}
const encode=bytes=>{let value='';for(let at=0;at<bytes.length;at+=32768)value+=String.fromCharCode(...bytes.subarray(at,at+32768));return btoa(value);};
export async function encodeComicFontAssets(assets=[]){return Promise.all(validateComicFontAssets(assets).map(async row=>({...row,blob:undefined,data:encode(new Uint8Array(await row.blob.arrayBuffer()))})));}
export function decodeComicFontAssets(raw=[]){
    if(!Array.isArray(raw)||raw.length>8)throw Error('项目字体数量无效。');
    const assets=raw.map(row=>{if(!row||typeof row.data!=='string'||row.data.length>Math.ceil(COMIC_FONT_MAX_BYTES/3)*4||row.data.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(row.data))throw Error('项目中的字体编码不完整。');const bytes=Uint8Array.from(atob(row.data),char=>char.charCodeAt(0)),format=fontFormat(bytes);if(bytes.length!==row.bytes)throw Error('项目字体文件长度不一致。');return {...row,format,blob:new Blob([bytes],{type:mime[format]})};});
    return validateComicFontAssets(assets);
}
export function usedComicFontIds(panels=[]){return [...new Set(panels.flatMap(panel=>(panel.letters??[]).map(letter=>letter.font)).filter(isComicFontId))];}
