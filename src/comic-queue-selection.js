export function selectedComicPanelIds(record,snapshot={}){
    const all=record?.panels??[];
    let ids=snapshot.comicPanelIds;
    if(ids===undefined){
        if(record?.longForm)throw Error('长篇漫画需要先选择本次画格，再加入任务清单。');
        ids=all.filter(panel=>!panel.imageId||panel.artNeedsUpdate).map(panel=>panel.id);
    }
    if(!Array.isArray(ids)||ids.length>12||ids.some(id=>typeof id!=='string'||!id)||new Set(ids).size!==ids.length)throw Error('本次漫画任务请选择不重复的1—12格，原书没有改动。');
    const known=new Set(all.map(panel=>panel.id));if(ids.some(id=>!known.has(id)))throw Error('选中的画格已改变，请重新选择本次批次。');
    return new Set(ids);
}
