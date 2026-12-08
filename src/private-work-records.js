const HEALTHY_PHASES=new Set(['draft','preparing']);
const progressFields=['completed','lastImageId','lastPanelId','panelId','panelImageId','nextSeed','panelSeed'];
const sourceFields=new Set(['source','sourceSnapshot','anchorSource']);

function fingerprint(value) {
    let first=2166136261,second=5381;
    for(const char of JSON.stringify(value)){
        first=Math.imul(first^char.codePointAt(0),16777619);
        second=Math.imul(second,33)^char.codePointAt(0);
    }
    return [first,second].map(value=>(value>>>0).toString(16).padStart(8,'0')).join('');
}

export function workConnectionFingerprint(protocol,base) {
    if(typeof base!=='string'||!base.trim())return '';
    try{
        const url=new URL(base);
        url.pathname=url.pathname.replace(/\/+$/,'').replace(/\/prompt$/,'');
        url.username='';url.password='';url.search='';url.hash='';
        return fingerprint([protocol,url.origin,url.pathname.replace(/\/+$/,'')]);
    }catch{return '';}
}

function sourceFingerprint(source) {
    return fingerprint([source.key,source.text??'',source.visualText??'']);
}
export const workComicFingerprint=value=>typeof value==='string'?fingerprint(value):undefined;
export function sourceLocator(source) {
    if(!source||typeof source.key!=='string')return undefined;
    const {key,index,passage,manualComic}=source;
    const saved=typeof source.replyFingerprint==='string'&&/^[0-9a-f]{16}$/.test(source.replyFingerprint);
    const ranges=(saved?source.ranges:passage&&(passage.ranges??[passage]))?.map(({start,end})=>({start,end}));
    return {key,index,manualComic,replyFingerprint:saved?source.replyFingerprint:sourceFingerprint(source),...(ranges&&{ranges})};
}

export function restoreWorkSource(locator,actual,withRanges) {
    if(!locator?.replyFingerprint)return locator;
    if(locator.index===null)return {...locator,text:'',visualText:''};
    if(!actual||actual.key!==locator.key||sourceFingerprint(actual)!==locator.replyFingerprint)return undefined;
    if(!locator.ranges?.length)return actual;
    return withRanges(actual,locator.ranges.map(({start,end})=>({start,end,text:actual.visualText.slice(start,end)})));
}

function withoutAddressesAndReplies(value) {
    if(!value||typeof value!=='object')return value;
    if(Array.isArray(value))return value.map(withoutAddressesAndReplies);
    const clean={};
    for(const [key,item] of Object.entries(value)){
        if(['__proto__','constructor','prototype'].includes(key)||/^(?:connection|comicSource|sourceKey|endpoint|url|href|requestBody|responseBody)$/i.test(key)||/(?:[a-z]Base|Url|Endpoint)$/.test(key))continue;
        if(sourceFields.has(key)&&typeof item?.key==='string')clean[key]=sourceLocator(item);
        else clean[key]=withoutAddressesAndReplies(item);
    }
    return clean;
}

/** Keep the work record separate from editable authored drafts and project snapshots. */
export function privateWorkRecords(rows,workspace,{onDraftFailure=()=>{throw Error('原草稿未能存好。');}}={}) {
    const updates=new Map();
    function drafts(scope) {
        if(!updates.has(scope))updates.set(scope,{...(workspace.read(scope)?.taskProjectDrafts??{})});
        return updates.get(scope);
    }
    const result=rows.map(row=>{
        const snapshot=row.snapshot;
        if(!snapshot?.scope||!snapshot.drawingGroup&&!row.failure&&!row.saveFailed&&!row.comfyTask&&!row.remoteTask&&!row.submissionUnknown&&HEALTHY_PHASES.has(row.phase??'draft')&&!snapshot.taskDraftRef)return row;
        const {scope,kind,connection,draw,source,draftId,card,comicHistory,comicFingerprint,comicCheck,character,output,drawingGroup}=snapshot;
        const {imageProtocol,authenticated}=connection??{};
        const stored=privateTaskDraft(snapshot,row.checkpointData);
        const copyDraft=snapshot.taskDraftRef&&snapshot.taskDraftRef!==row.id;
        if(!snapshot.taskDraftRef||copyDraft||Object.keys(stored.project).length||Object.keys(stored.progress).length){
            const value=drafts(scope),old=value[row.id];
            const authored=copyDraft?value[snapshot.taskDraftRef]?.project:old?.project;
            value[row.id]={project:{...authored,...stored.project},progress:{...old?.progress,...stored.progress}};
        }
        return {...row,snapshot:{scope,kind,source:sourceLocator(source),draftId,card,comicHistory,comicCheck:comicCheck??workComicFingerprint(comicFingerprint),
            character:character?.id?{id:character.id}:undefined,output,draw:draw?.count?{count:draw.count}:undefined,taskDraftRef:row.id,
            ...(drawingGroup&&{drawingGroup}),
            ...(kind==='comfy-manual-recovery'&&snapshot.mossLayout===true&&{mossLayout:true}),
            connection:{imageProtocol,authenticated,connectionFingerprint:connection?.connectionFingerprint??workConnectionFingerprint(imageProtocol,connection?.imageBase),
                ...(connection?.comfyWorkflow?.output&&{comfyWorkflow:{output:connection.comfyWorkflow.output}})}},
            checkpointData:Object.fromEntries(progressFields.filter(key=>row.checkpointData?.[key]!==undefined).map(key=>[key,row.checkpointData[key]]))};
    });
    const live=new Set(rows.map(row=>row.id));
    for(const scope of workspace.list()){
        for(const id of Object.keys(scope.taskProjectDrafts??{}))if(!live.has(id))delete drafts(scope.scope)[id];
    }
    for(const [scope,value] of updates){
        if(JSON.stringify(workspace.read(scope)?.taskProjectDrafts??{})===JSON.stringify(value))continue;
        if(!workspace.write(scope,{taskProjectDrafts:value},{restoreOnFailure:true}))onDraftFailure();
    }
    return result;
}

function privateTaskDraft(snapshot,checkpoint={}) {
    const projectFields=['style','brief','plan','posterBrief','posterDesign','creationIdentity','comicAutoScan','comicPanelIds','selectedPanelIds','comicBatchVersion'];
    const project=Object.fromEntries(projectFields.filter(key=>snapshot[key]!==undefined).map(key=>[key,snapshot[key]]));
    if(snapshot.draw&&Object.keys(snapshot.draw).some(key=>key!=='count'))project.draw=snapshot.draw;
    if(snapshot.character?.name)project.character={id:snapshot.character.id,name:snapshot.character.name};
    if(typeof snapshot.source?.focus==='string')project.focus=snapshot.source.focus;
    const progress=Object.fromEntries(Object.entries(checkpoint??{}).filter(([key])=>!progressFields.includes(key)));
    if(snapshot.drawingGroup){
        for(const row of [project,progress])if(row.plan?.sourceQuote!==undefined){
            const {sourceQuote,...rest}=row.plan;row.plan=rest;
        }
    }
    return {project:withoutAddressesAndReplies(project),progress:withoutAddressesAndReplies(progress)};
}

export function openPrivateWorkRecord(snapshot,checkpoint,workspace) {
    if(!snapshot?.taskDraftRef)return {snapshot,checkpoint};
    const draft=workspace.read(snapshot.scope)?.taskProjectDrafts?.[snapshot.taskDraftRef];
    return {snapshot:{...snapshot,...draft?.project},checkpoint:{...draft?.progress,...checkpoint}};
}
