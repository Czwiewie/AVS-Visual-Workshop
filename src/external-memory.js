// ST-BaiBai-Book PUBLIC_API.md, JavaScript API v1. Read only.
export function baiBaiReadBridge(host){
    const api=host.STBaiBaiBook;
    return api?.apiVersion===1&&typeof api.getSnapshot==='function'&&typeof api.getFloor==='function'?api:undefined;
}

export function readBaiBaiExcerpt(host,{chatId,index}){
    const api=baiBaiReadBridge(host);
    if(!api)return {state:'unavailable'};
    if(typeof chatId!=='string'||!chatId||!Number.isSafeInteger(index)||index<0)return {state:'no-floor'};
    const snapshot=api.getSnapshot({floor:index,at:'before'});
    if(snapshot?.chat?.id!==chatId||snapshot?.point?.floor!==index||snapshot?.point?.at!=='before')return {state:'mismatch'};
    const floor=api.getFloor(index);
    if(floor?.omitted||floor?.memory?.valid!==true||typeof floor.memory.summary!=='string'||!floor.memory.summary.trim())return {state:'missing'};
    return {state:'ready',pluginVersion:typeof api.pluginVersion==='string'?api.pluginVersion:'',summary:floor.memory.summary.trim().slice(0,6000),
        coverageComplete:snapshot.coverage?.complete===true};
}
