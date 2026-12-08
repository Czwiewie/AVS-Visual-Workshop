const text=value=>typeof value==='string'?value.trim():'';
const strings=values=>[...new Set(values.flat(Infinity).filter(value=>typeof value==='string'&&value.trim()).map(value=>value.trim()))];
export function projectGalleryAsset(metadata,row,kind='image'){
    const record=kind==='comic'?row.record??{}:row;
    const generation=record.generationBaseline??record.panels?.find(panel=>panel.generation)?.generation??record;
    const roles=kind==='comic'?(record.cast??[]).concat(record.panels?.flatMap(panel=>panel.scene?.characters??[])??[]):record.requestPlan?.characters??[];
    const design=record.posterDesign??record.design??{},outfit=design.outfit??{};
    const people=new Map();for(const [id,name]of [[record.poster?.id,record.poster?.name],[record.characterId||record.character_id,record.characterName],[record.archiveSnapshot?.id||record.archiveSnapshot?.character_id,record.archiveSnapshot?.name],...roles.map(role=>[role.archiveId||role.characterId,role.label||role.name])])if(text(id)&&!people.has(text(id)))people.set(text(id),text(name)||text(id));
    const characterIds=[...people.keys()],characterNames=[...people.values()];
    const style=generation.requestStyle??record.requestStyle??{};
    const artist=style.artist??generation.artistString??record.artistString??{};
    const mode=kind==='comic'?'comic':record.poster?'poster':'illustration';
    return {...metadata,id:kind+':'+metadata.id,resourceId:metadata.id,kind,mode,date:Number.isFinite(metadata.date)?metadata.date:0,
        title:metadata.title||({comic:'漫画',poster:'角色海报',illustration:'剧情插画'})[mode],
        model:text(generation.model||record.model),styleName:text(metadata.styleName||style.name),
        draftId:text(record.draftId),artistId:text(artist.id),artistName:text(artist.name),characterIds,characterNames,
        outfitIds:strings([design.outfitId,outfit.id,outfit.outfit_id]),outfitNames:strings([outfit.name,design.outfitName]),
        previewImageId:kind==='comic'?record.panels?.find(panel=>panel.imageId)?.imageId??'':'',
        sortKey:[Number.isFinite(metadata.date)?metadata.date:0,kind,String(metadata.id)],
        updatedAt:Number(record.updatedAt??record.historyAt??record.date)||0};
}
export function normalizeGalleryFilter(raw={}){
    const output={};
    for(const key of ['scope','cardKey','cardScope','characterId','model','styleName','artistId','outfitId','draftId'])if(text(raw[key]))output[key]=text(raw[key]);
    if(['image','comic'].includes(raw.kind))output.kind=raw.kind;
    if(['illustration','poster','comic'].includes(raw.mode))output.mode=raw.mode;
    for(const key of ['favorite','unassigned'])if(raw[key]===true)output[key]=true;
    for(const key of ['from','to'])if(raw[key]!==undefined&&raw[key]!==null&&raw[key]!==''){
        const number=Number(raw[key]);if(!Number.isFinite(number)||number<0)throw Error('图库日期范围无效。');output[key]=number;
    }
    if(output.from!==undefined&&output.to!==undefined&&output.from>output.to)throw Error('开始日期不能晚于结束日期。');
    const query=text(raw.query).toLocaleLowerCase();if(query.length>400)throw Error('搜索内容过长，请缩短关键词。');if(query)output.query=query;
    return output;
}
export const galleryFilterKey=filter=>JSON.stringify(normalizeGalleryFilter(filter));
export function galleryAssetMatches(row,raw={}){
    const f=normalizeGalleryFilter(raw);
    for(const key of ['scope','kind','mode','model','styleName','artistId','draftId'])if(f[key]&&row[key]!==f[key])return false;
    if(f.cardKey&&row.cardKey!==f.cardKey)return false;
    if(f.cardScope&&row.cardScope!==f.cardScope)return false;
    if(f.characterId&&!row.characterIds?.includes(f.characterId))return false;
    if(f.outfitId&&!row.outfitIds?.includes(f.outfitId))return false;
    if(f.favorite&&!row.favorite||f.unassigned&&row.scope)return false;
    if(f.from!==undefined&&row.date<f.from||f.to!==undefined&&row.date>f.to)return false;
    if(f.query&&!strings([row.title,row.model,row.styleName,row.artistName,row.characterNames??[],row.outfitNames??[]]).join(' ').toLocaleLowerCase().includes(f.query))return false;
    return true;
}
export function decodeGalleryCursor(cursor,{revision,filterKey}){
    if(!cursor)return null;let raw;
    try{if(typeof cursor!=='string'||cursor.length>12000)throw Error();raw=JSON.parse(cursor);}catch{throw Error('图库翻页位置无效，请重新筛选。');}
    if(raw.version!==1||!Number.isSafeInteger(raw.revision)||!Array.isArray(raw.last)||raw.last.length!==3||!Number.isFinite(raw.last[0])||!['image','comic'].includes(raw.last[1])||typeof raw.last[2]!=='string')throw Error('图库翻页位置无效，请重新筛选。');
    if(raw.revision!==revision||raw.filterKey!==filterKey)throw Object.assign(Error('图库或筛选条件已变化，请点击“刷新结果”重新浏览，避免漏图或重复。'),{galleryCursorStale:true});
    return raw.last;
}
export const compareGalleryKey=(a,b)=>a[0]-b[0]||(a[1]<b[1]?-1:a[1]>b[1]?1:0)||(a[2]<b[2]?-1:a[2]>b[2]?1:0);
export const encodeGalleryCursor=(last,revision,filterKey)=>JSON.stringify({version:1,revision,filterKey,last});
