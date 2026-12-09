const STATE_VERSION=1;
const MAX_PROPS=16;
export const COMIC_CONTINUITY_FIELDS={timing:'时点',axis:'轴线',gaze:'视线',action:'动作'};
const isObject=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
function string(value,label,max=200,required=false){
    if(value===undefined&&!required)return '';
    if(typeof value!=='string'||value.length>max||(required&&!value.trim()))throw Error('请核对'+label+'。');
    return value.trim();
}
function roleId(value,label='人物编号'){return string(value,label,240,true);}

export function comicContinuityEvidence(mode,quote,source){
    const selected=string(quote,mode==='design'?'用户设定依据':'正文证据',600,true);
    if(mode==='design')return {kind:'user-design',quote:selected};
    if(!source||!Number.isInteger(source.index)||typeof source.visualText!=='string')throw Error('未取得本格可核对的正文来源。');
    const range=source.passage;
    const ranges=range?(Array.isArray(range.ranges)?range.ranges:[range]):[{start:0,end:source.visualText.length}];
    const offsets=[];
    for(const {start,end} of ranges){
        if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>source.visualText.length||end<=start)throw Error('正文选段已失效。');
        for(let found=source.visualText.indexOf(selected,start);found>=0&&found+selected.length<=end;found=source.visualText.indexOf(selected,found+1)){
            offsets.push(found);if(offsets.length>1)throw Error('此证据在所选正文重复出现。请选择更长且唯一的片段。');
        }
    }
    if(!offsets.length)throw Error('证据必须逐字出现在所选的可见正文中。');
    const [, , chatId,floor,swipe]=parseSourceKey(source.key);
    if(floor!==source.index||!chatId)throw Error('正文楼层或回复版本无明确来源。');
    return {kind:'reply-quote',sourceKey:source.key,index:floor,swipe,start:offsets[0],end:offsets[0]+selected.length,quote:selected};
}
function parseSourceKey(value){
    try{
        const key=JSON.parse(value);
        if(Array.isArray(key)&&key.length===5&&typeof key[2]==='string'&&Number.isInteger(key[3])&&key[3]>=0&&Number.isInteger(key[4])&&key[4]>=0)return key;
    }catch{}
    throw Error('正文楼层或回复版本无明确来源。');
}
function readEvidence(value){
    if(!isObject(value))throw Error('画格状态缺少证据。');
    const quote=string(value.quote,'画格状态证据',600,true);
    if(value.kind==='user-design')return {kind:value.kind,quote};
    if(value.kind!=='reply-quote')throw Error('画格状态证据类型无效。');
    const sourceKey=string(value.sourceKey,'证据来源编号',1400,true),[, , ,index,swipe]=parseSourceKey(sourceKey);
    if(value.index!==index||value.swipe!==swipe||!Number.isInteger(value.start)||value.start<0||value.end!==value.start+quote.length)throw Error('画格状态证据位置无效。');
    return {kind:value.kind,sourceKey,index,swipe,start:value.start,end:value.end,quote};
}
function readOutfit(value,characterId){
    if(value===undefined||value===null)return undefined;
    if(!isObject(value)||value.characterId!==characterId||!isObject(value.snapshot))throw Error('本格套装快照与人物不匹配。');
    const id=roleId(value.id,'套装编号'),revision=value.revision;
    if((!Number.isInteger(revision)||revision<0)&&(!revision||typeof revision!=='string'||revision.length>200))throw Error('本格套装缺少版本。');
    if(!isObject(value.source)&&(!value.source||typeof value.source!=='string'))throw Error('本格套装缺少来源。');
    return {id,characterId,revision,name:string(value.name,'套装名称',240,true),source:structuredClone(value.source),snapshot:structuredClone(value.snapshot)};
}
function readProp(value,seen){
    if(!isObject(value))throw Error('画格道具格式无效。');
    const id=roleId(value.id,'道具编号');
    if(seen.has(id))throw Error('同一位人物不可重复登记同一件道具。');
    seen.add(id);
    return {id,label:string(value.label,'道具名称',120,true),position:string(value.position,'道具位置或状态',300,true)};
}
export function comicContinuityRole(value){
    if(!isObject(value)||!isObject(value.identity))throw Error('画格状态缺少已确认人物快照。');
    const characterId=roleId(value.characterId),identity=value.identity;
    if(identity.characterId!==characterId||!['original','fan'].includes(identity.origin)||!isObject(identity.identity))throw Error('画格状态与已确认人物快照不匹配。');
    const evidence=readEvidence(value.evidence);
    const outfit=readOutfit(value.outfit,characterId);
    const props=value.props??[];
    if(!Array.isArray(props)||props.length>MAX_PROPS)throw Error('每位人物每格最多登记16件道具。');
    const fields=Object.fromEntries(Object.entries(COMIC_CONTINUITY_FIELDS).map(([key,label])=>[key,string(value[key],label,300)]));
    const seen=new Set();
    const {outfit:identityOutfit,...sourceIdentity}=identity;
    return {characterId,name:string(identity.name,'人物名称',240,true),identity:structuredClone(sourceIdentity),...(outfit&&{outfit}),evidence,
        ...fields,props:props.map(item=>readProp(item,seen))};
}
export function normalizeComicContinuity(value){
    if(!isObject(value)||value.version!==STATE_VERSION||!Array.isArray(value.roles)||value.roles.length>20)throw Error('漫画画格状态版本或人物清单无效。');
    const roles=value.roles.map(comicContinuityRole);
    if(new Set(roles.map(role=>role.characterId)).size!==roles.length)throw Error('同格人物状态编号重复。');
    return {version:STATE_VERSION,roles};
}
export function withComicContinuityRole(panel,value){
    const next=comicContinuityRole(value);
    const current=panel.continuityState??{version:STATE_VERSION,roles:[]};
    const existing=current.roles.findIndex(row=>row.characterId===next.characterId);
    const roles=existing<0?[...current.roles,next]:current.roles.map((row,index)=>index===existing?next:row);
    const continuityState=normalizeComicContinuity({...current,roles});
    return {...panel,continuityState,...(panel.imageId&&JSON.stringify(continuityState)!==JSON.stringify(panel.continuityState)?{artNeedsUpdate:true}:{})};
}

export function previousComicContinuity(record,panelId,characterId){
    const index=record.panels.findIndex(row=>row.id===panelId);
    if(index<0)throw Error('本格已经变化，请重新打开。');
    for(let i=index-1;i>=0;i--){
        const panel=record.panels[i],role=panel.continuityState?.roles.find(row=>row.characterId===characterId);
        if(role)return {role,index:i,panelId:panel.id};
    }
    return undefined;
}
export function recentComicProps(record,panelId){
    const index=record.panels.findIndex(row=>row.id===panelId);
    const values=new Map();
    if(index<0)return [];
    for(const panel of record.panels.slice(0,index+1)){
        for(const role of panel.continuityState?.roles??[])for(const prop of role.props){
            values.set(prop.id,prop);
        }
    }
    return [...values.values()];
}
export function comicContinuityChanges(previous,next){
    const changed=[];
    const label=(key,value)=>key==='outfit'?(value?value.name+' ['+value.id+' @ '+(value.source?.versionId??value.revision)+']':''):
        key==='identity'?(value?value.name+' ['+value.characterId+' · '+(value.origin==='fan'?'原作参考':'非同人')+(value.variant?' · '+value.variant:'')+']':''):
        key==='floor'?(value?.kind==='reply-quote'?'第 '+value.index+' 楼 · 回复 '+(value.swipe+1):value?'用户设定':''):value??'';
    const add=(key,before,after,title)=>changed.push({field:key,label:title,before:label(key,before),after:label(key,after)});
    for(const [key,title] of Object.entries(COMIC_CONTINUITY_FIELDS))if((previous?.[key]??'')!==next[key])add(key,previous?.[key],next[key],title);
    const id=row=>row&&JSON.stringify([row.id,row.revision,row.source?.versionId]);
    if(id(previous?.outfit)!==id(next.outfit))add('outfit',previous?.outfit,next.outfit,'套装快照');
    const identity=row=>row&&JSON.stringify([row.characterId,row.origin,row.base,row.identity?.revision,row.variant,row.evidence?.fingerprint]);
    if(identity(previous?.identity)!==identity(next.identity))add('identity',previous?.identity,next.identity,'人物快照');
    if((previous?.evidence?.sourceKey??previous?.evidence?.kind)!==(next.evidence.sourceKey??next.evidence.kind))add('floor',previous?.evidence,next.evidence,'证据来源');
    const byId=new Map((previous?.props??[]).map(prop=>[prop.id,prop]));
    for(const prop of next.props){
        const before=byId.get(prop.id);
        if(!before||before.position!==prop.position||before.label!==prop.label)add('prop',before?before.label+' · '+before.position:'',prop.label+' · '+prop.position,'道具 '+prop.id);
        byId.delete(prop.id);
    }
    for(const prop of byId.values())add('prop',prop.label+' · '+prop.position,'未在本格登记','道具 '+prop.id);
    return changed;
}

const visualCue=(value,max=180)=>typeof value==='string'
    ? value.replace(/[{}\[\]\r\n]/g,' ').replace(/::+/g,' ').trim().slice(0,max):'';
function outfitVisual(row){
    if(!row)return '';
    const snapshot=row.snapshot,items=snapshot.items??snapshot.item_details??[];
    const details=[];
    function collect(item,depth){
        if(!item||depth>4||details.length>=24)return;
        const label=visualCue(item.name??item.slot,96),design=typeof item.design==='string'?item.design:item.design?.fact||item.design?.prose;
        const fact=visualCue(design);
        if(label||fact)details.push([label,fact].filter(Boolean).join(' · '));
        if(Array.isArray(item.members))for(const member of item.members.slice(0,24))collect(member,depth+1);
    }
    if(Array.isArray(items))for(const item of items.slice(0,24))collect(item,0);
    return [visualCue(row.name,120)+' ['+visualCue(row.id,240)+' @ '+visualCue(String(row.source?.versionId??row.revision),200)+']',
        details.join(' / ').slice(0,1300)].filter(Boolean).join(' · ');
}
function identityVisual(role){
    if(role.origin==='fan'&&role.base==='fan-evidence')return visualCue(role.evidence?.text,600);
    const {traits,signature}=role.identity??{};
    const visual=[typeof traits?.appearance==='string'?traits.appearance:traits?.appearance?.overall,
        typeof traits?.hair==='string'?traits.hair:traits?.natural_hair?.color,traits?.natural_hair?.length,
        typeof traits?.face==='string'?traits.face:traits?.face?.face_shape,traits?.face?.eyes,
        signature?.signature_hair,signature?.signature_face];
    return [...new Set(visual.map(value=>visualCue(value,120)).filter(Boolean))].join(' / ').slice(0,600);
}
export function comicContinuityPromptState(panel){
    const roles=panel.continuityState?.roles;
    if(!roles?.length)return '';
    return roles.map(row=>{
        const part=(key,value)=>value?key+': '+value:'';
        return [visualCue(row.name,240)+' ['+visualCue(row.characterId,240)+']',part('Confirmed appearance',identityVisual(row.identity)),
            part('Outfit',outfitVisual(row.outfit)),part('Project variant',row.identity.variant),
            part('Story time',row.timing),part('Action axis',row.axis),part('Gaze',row.gaze),part('Action',row.action),
            part('Props and positions',row.props.map(prop=>prop.label+' · '+prop.position).join(' / '))].filter(Boolean).join(' | ');
    }).join('\n');
}

/** A prior frame's confirmation stays immutable even if the project's current choice changes. */
export function comicContinuityIdentity(panel,project){
    const confirmed=panel.continuityState?.roles;
    if(!confirmed?.length)return project;
    const roles=new Map((project?.roles??[]).map(role=>[role.characterId,role]));
    for(const row of confirmed)roles.set(row.characterId,{...row.identity,...(row.outfit&&{outfit:row.outfit})});
    return {version:1,roles:[...roles.values()]};
}
