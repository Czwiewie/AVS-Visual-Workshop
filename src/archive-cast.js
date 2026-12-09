import {aliasKey,briefCastHints,matchingCharacters} from './identity.js';

// Core IDs belong to one chat. Older frozen records have no verified chat of origin.
export function archiveBaseInScope(row,scope) {
    return row?.kind==='archive' && (scope ? row.source?.scope===scope : !row.source?.scope || row.source.scope==='global');
}

export function storedCastIds(values,workshop) {
    const legacy=new Map(workshop.filter(row=>row.kind==='archive').map(row=>[row.id,row.archiveId]));
    return [...new Set((values??[]).map(id=>legacy.get(id)??id))];
}

export function drawingCastRoster(archiveRows,workshop,context,scope) {
    let root=context?.chatMetadata?.variables?.acgn_visual_v4;
    if(typeof root==='string')try{root=JSON.parse(root);}catch{root=null;}
    const people=archiveRows.map(person=>{
        const formal=root?.characters?.[person.id];
        const savedAliases=formal?.character_id===person.id&&Array.isArray(formal.identity?.aliases)?formal.identity.aliases:[];
        const frozen=workshop.find(row=>row.archiveId===person.id&&row.frozen&&archiveBaseInScope(row,scope));
        return {...person,kind:'archive',aliases:[...new Set([...(person.aliases??[]),...savedAliases,
            ...(frozen?[frozen.name,...(frozen.aliases??[])]:[])])]};
    });
    for(const row of workshop)if(row.kind!=='archive')people.push({id:row.id,name:row.name,kind:row.kind,aliases:row.aliases??[]});
    return people;
}

// Resolve named mentions as a group so that a shorter alias cannot claim a longer name.
// A single shared nickname needs a user selection before an archive detail is read.
export function resolveDrawingCast(people,source,brief,explicitIds) {
    const ids=new Set(people.map(person=>person.id));
    for(const id of explicitIds)if(!ids.has(id))throw Error('已选人物 '+id+' 在这条聊天或所选楼层中不可用。请打开“选择入画人物”核对并移除失效选择。');
    const selected=new Set(explicitIds);
    const aliases=new Map();
    for(const person of people){
        for(const name of [person.name,...(person.aliases??[])]){
            const key=aliasKey(name);
            if(!key)continue;
            const rows=aliases.get(key)??new Set();rows.add(person.id);aliases.set(key,rows);
        }
    }
    const tokens=[...aliases.keys()].map(key=>({id:key,name:key}));
    const visible=source.selectedText??source.visualText??source.text??'';
    const named=new Set([...matchingCharacters(tokens,visible,source.speaker),...matchingCharacters(tokens,source.earlierInReply),
        ...briefCastHints(brief).flatMap(value=>matchingCharacters(tokens,value))]);
    for(const name of named){
        const matches=aliases.get(name);
        if(matches.size===1)selected.add([...matches][0]);
        else if(!explicitIds.some(id=>matches.has(id)))throw Error('“'+name+'”对应多位人物。请在“选择入画人物”按编号勾选本次人物。');
    }
    return [...selected];
}
