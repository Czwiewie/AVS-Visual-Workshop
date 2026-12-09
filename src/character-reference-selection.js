const key=(targetKey,characterId)=>JSON.stringify([targetKey,characterId]);

export function readCharacterReferenceSelection(records,targetKey,characterId){
    const row=records?.[key(targetKey,characterId)]??records?.[characterId];
    return row?.targetKey===targetKey?row:undefined;
}

export function saveCharacterReferenceSelection(records,row){
    const next={...records};
    if(next[row.characterId]?.targetKey===row.targetKey)delete next[row.characterId];
    next[key(row.targetKey,row.characterId)]=structuredClone(row);
    return next;
}

export function replaceCharacterReferenceSelections(records,targetKey,rows){
    let next=Object.fromEntries(Object.entries(records??{}).filter(([,row])=>row?.targetKey!==targetKey));
    for(const row of rows??[])next=saveCharacterReferenceSelection(next,{...row,targetKey});
    return next;
}

export function characterReferenceSubject(roles,reference,{allowEmptySubject=false}={}){
    const matches=roles.map((role,index)=>({role,index})).filter(({role})=>(role.archiveId||role.id)===reference.characterId);
    if(matches.length===1)return matches[0].index;
    if(matches.length>1)throw Error('人物原图对应了多个画面人物，请核对人物分栏。');
    const named=roles.map((role,index)=>({role,index})).filter(({role})=>reference.characterName&&role.label===reference.characterName);
    if(named.length===1&&!named[0].role.archiveId)return named[0].index;
    if(!roles.length&&allowEmptySubject)return 0;
    throw Error('参考图“'+reference.name+'”尚未唯一绑定到本次画面人物，请检查人物分栏或取消这张原图直传。');
}
