import {sheetGroups,splitSheet,fitPageToGutters} from './sheet.js';
import {directedSpec,spanAt} from './geometry.js';

// Only plain settings are persisted. Old tasks have no v1 descriptor and
// intentionally use the original per-panel execution and lettering rules.
export function productionOptions(mode,audit,autoScan){
    return {version:1,mode:['smart','hybrid','individual'].includes(mode)?mode:'individual',
        audit:audit===true,autoScan:autoScan===true};
}
export function batchSheets(record,spec,indices,options,flow,{single=false,repairs=false,replayId}={}){
    if(flow?.version!==1||single||repairs||!spec.sheetPlan||
       !(flow.mode==='hybrid'||flow.mode==='smart'&&options.connection?.imageProtocol==='nai'))return new Map();
    const jobs=sheetGroups(record,spec,indices,options);
    // A frozen panel already has a reviewed draw contract. It must not silently
    // expand to a full page. A failed split also becomes individual-only.
    for(const [start,s] of jobs){
        if(record.unsplitPages?.some(p=>p.page===s.page)||
           replayId&&record.panels.slice(start,s.end).some(p=>p.id===replayId))jobs.delete(start);
    }
    return jobs;
}
export const needsComicScan=p=>p.imageId&&p.letters.some(l=>l.anchor!=='margin'&&l.text.trim());
export function pageSubjects(record,spec,page,audit,force=false){
    const {start,end}=spanAt(spec,page);
    const panels=record.panels.slice(start,end).filter(panel=>audit?!!panel.imageId:needsComicScan(panel)&&(force||panel.letterAreas===undefined));
    const prior=audit&&start>0&&panels[0]===record.panels[start]?record.panels[start-1]:null;
    const items=prior?.imageId?[prior,...panels]:panels;
    const contexts=items.map(panel=>({
        ...(audit?{audit:{referenceOnly:panel===prior,expected:panel.direction,blocking:panel.blocking,camera:panel.scene.shot,
            previous:record.panels[record.panels.indexOf(panel)-1]?.blocking}}:{}),
        characters:panel.scene.characters.map(role=>({id:role.id,name:role.label,appearance:role.positive,pose:role.pose})),
        letters:panel.letters.map(({speaker,type,effectSource,text,soundKind})=>({speaker,type,effectSource,text,soundKind}))
    }));
    return {panels,items,contexts};
}
export async function inspectPage({record,spec,page,signal,audit,force,read,scan,valid}){
    const {panels,items,contexts}=pageSubjects(record,spec,page,audit,force);
    if(!panels.length)return;
    const ensure=()=>{
        signal.throwIfAborted();
        if(!valid())throw Error('原分镜已切换，未写入识别结果。');
    };
    ensure();
    const blobs=await Promise.all(items.map(p=>read(p.imageId)));
    ensure();
    if(blobs.some(b=>!b))throw Error('无法读取部分画格。');
    const seen=await scan(blobs,signal,contexts);
    ensure();
    if(!Array.isArray(seen)||seen.length!==items.length)throw Error('页内画格与识别结果数量不符。');
    const regions=seen.slice(items.length-panels.length);
    const byImage=new Map(panels.map((p,i)=>[p.imageId,regions[i]??p.letterAreas??null]));
    return {apply:current=>({...current,panels:current.panels.map(p=>byImage.has(p.imageId)?
        {...p,letterAreas:byImage.get(p.imageId)}:p)}),
        incomplete:audit&&regions.some(r=>!Array.isArray(r?.review))};
}

// Sheet receipts deliberately contain no role text, prompts, pixels or extra
// layout copies. Rebuild geometry only against the exact revision of the claim.
export function sheetStamp(job){
    return {page:job.page,size:job.size,vertical:!!job.vertical,nai:!!job.nai};
}
export function sheetFor(record,ticket){
    const {page,size,vertical,nai}=ticket.sheet;
    if(!Number.isInteger(page)||page<0||page>=record.pages||record.layout!=='director')throw Error('整页编号与原分镜不符。');
    const spec=directedSpec(record.pages,record),span=spanAt(spec,page);
    if(span.start!==ticket.index||span.size!==size||size<2||size>5||
        record.panels.slice(span.start,span.end).some(p=>p.imageId||p.artNeedsUpdate))throw Error('本页已有变化，未覆盖画格。');
    return {spec,job:{...span,page,nai,vertical,cells:spec.sheets[page],layout:spec.sheetPlan[page]}};
}
export async function sheetResult(host,record,ticket,data,attach,baseline){
    const {spec,job}=sheetFor(record,ticket);
    let parts;
    try{parts=await splitSheet(host,ticket.blob,job);}
    catch(e){throw Object.assign(Error('第 '+(job.page+1)+' 页'+e.message+'。可下载原页或保留后改为逐格。'),{sheetUnclear:true});}
    if(parts.outputs.length!==job.size||parts.outputs.some(b=>!b?.size))throw Error('拆页结果不完整，保留原页。');
    const fitted=fitPageToGutters(spec,job,parts.extents);
    const images=parts.outputs.map((blob,i)=>[i?ticket.id+'-cut-'+i:ticket.id,blob]);
    const original={page:job.page,imageId:ticket.id+'-sheet'};
    images.push([original.imageId,ticket.blob]);
    const {promptReview,requestPlan,...shared}=data;
    const next={...record,cardKey:record.cardKey||data.cardKey,scope:record.scope||data.scope,retentionManaged:true,
        sheetOriginals:[...(record.sheetOriginals??[]).filter(v=>v.page!==job.page),original],
        sheetPlan:record.sheetPlan.map((entry,i)=>i===job.page?fitted:entry),
        generationBaseline:record.generationBaseline??baseline?.(data)??data,
        panels:record.panels.map((p,i)=>i<job.start||i>=job.end?p:attach(p,p,images[i-job.start][0],
            {...shared,requestPlan:p.scene,comicSheet:{page:job.page,slot:i-job.start,size:job.size,
                ...(i===job.start?{fitted:weights(fitted)}:{})}}))};
    return {next,images};
}

// Reconstruct the original fingerprint after a measured split, without
// writing any character names, captions or prompts to the queue journal.
const weights=layout=>layout.rows.map(r=>[r.weight,...r.shots.map(s=>s.weight)]);
export function progressRecipe(expected){
    try{
        const base=JSON.parse(expected);
        const stale=base[3]?.continuity?.flatMap((v,i)=>v[2]?[i]:[])??[];
        return {stale,weights:base[0]==='director'?base.at(-3).map(weights):[]};
    }catch{return null;}
}
export function progressFingerprint(record,fingerprint,recipe,checkpoint){
    if(!recipe||!checkpoint)return null;
    try{
        const projection=structuredClone(record),panels=projection.panels;
        if(record.layout==='director'){
            if(recipe.weights.length!==projection.sheetPlan.length)return null;
            const spec=directedSpec(record.pages,record);
            for(const [p,layout] of projection.sheetPlan.entries()){
                const {start,end,size}=spanAt(spec,p),old=recipe.weights[p];
                const actual=JSON.stringify(weights(layout));
                if(actual===JSON.stringify(old))continue;
                const fitted=panels[start].generation?.comicSheet?.fitted;
                if(!fitted||actual!==JSON.stringify(fitted))return null;
                if(!panels.slice(start,end).every((panel,j)=>{
                    const meta=panel.generation?.comicSheet;
                    return panel.imageId&&meta?.page===p&&meta.slot===j&&meta.size===size;
                }))return null;
                for(const [i,r] of layout.rows.entries()){
                    r.weight=old[i][0];
                    for(const [k,s] of r.shots.entries())s.weight=old[i][k+1];
                }
            }
        }
        for(const i of recipe.stale)if(panels[i]?.imageId)panels[i].artNeedsUpdate=true;
        return fingerprint(projection);
    }catch{return null;}
}
export function matchesProgress(record,snapshot,fingerprint,checkpoint){
    const expected=snapshot.comicFingerprint;
    if(fingerprint(record)===expected)return true;
    return !!(snapshot.comicFlow&&expected&&
        progressFingerprint(record,fingerprint,progressRecipe(expected),checkpoint)===expected);
}
