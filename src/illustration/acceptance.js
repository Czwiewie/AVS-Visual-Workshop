import {packTrialFiles,trialIndex} from './nai-trial-save.js';
import {endfieldCases,rubric} from './endfield-cases.js';
import {families,others,classify} from './endfield-routes.js';
import {markTotal} from './endfield.js';

// Both original reference files and the smaller previews bundled with this build.
const known=new Set([...endfieldCases.map(c=>c.refSHA256),
    'c0cea882344a9d96527b89059aa49d131194c2b7cf5425e7748fac7a1fdd9300',
    'c2e0f798772748b7efb04654a2c7d033b5c622b94a55e7be35e8be499f8a5158',
    'abbf307ccdf63e72ad7f6e4a443e2ffe01f04e622814164bee44067dce2e1ad4']);
const hex=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const formats={'image/png':'png','image/webp':'webp','image/jpeg':'jpg','image/gif':'gif','image/avif':'avif'};
export async function sha256(input){
    if(!globalThis.crypto?.subtle)throw Error('验收校验需要浏览器的 SHA-256 支持。请使用本机 127.0.0.1 或 HTTPS 打开酒馆。');
    const bytes=typeof input==='string'?new TextEncoder().encode(input):await input.arrayBuffer();
    const result=await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(result),v=>v.toString(16).padStart(2,'0')).join('');
}
// Local comparison only. Never export the address, workflow, artist or this digest.
export async function tagRound(batch,round,alias=''){
    const r=batch.report,c=batch.entries[0].connection;
    const detected=classify(c),family=detected||(c.imageProtocol==='openai'&&others.includes(alias)?alias:'');
    if(!family||!Number.isSafeInteger(round)||round<1)throw Error('请先为兼容线路选择对应模型。');
    const line=await sha256(JSON.stringify([r.version,c.imageBase?.trim().replace(/\/+$/,''),r.model,r.protocol,r.geometry,r.transport,
        c.imageProtocol==='nai'?c.artistString:null,c.imageProtocol==='comfy'?c.comfyWorkflow:null,
        c[c.imageProtocol+'Quality'],c.imageProtocol==='openai'?c.otherQuality:null,c.imageProtocol==='minimax'?c.minimaxWatermark:null]));
    for(const [i,row] of r.rows.entries()){
        row.promptSHA256=await sha256(row.prompt);
        row.requestSHA256=await sha256(batch.stamps[i]);
    }
    Object.assign(r,{round,family,line,manualFamily:!detected});
    return r;
}
function categories(marks){
    if(markTotal(marks)===null)return null;
    let j=0;
    return rubric.counts.map(n=>marks.slice(j,j+=n).reduce((a,x)=>a+x,0));
}
export function indexFor(r){
    const entry={...trialIndex(r),model:r.model,version:r.version};
    if(!Object.hasOwn(families,r.family)||!hex(r.line)||!Number.isSafeInteger(r.round)||r.round<1)return entry;
    const {family,line,manualFamily,round,protocol,geometry,transport}=r;
    return {...entry,family,line,manualFamily,round,protocol,geometry,transport,
        rows:r.rows.map(({id,status,http,sha256,promptSHA256,requestSHA256,width,height,marks})=>({id,status:status==='sending'?'unknown':status,http,
            sha256,promptSHA256,requestSHA256,width,height,points:status==='received'?categories(marks):null,score:status==='received'?markTotal(marks):null}))};
}
export function roundList(history,version){
    return [...new Set(history.filter(h=>h.version===version&&h.round&&h.line).map(h=>h.round))].sort((a,b)=>b-a);
}
const fresh=()=>endfieldCases.map(({file,name})=>({id:file,name,status:'missing',score:null}));
const summary=rows=>{
    const received=rows.filter(r=>r.status==='received'),usable=received.filter(r=>!r.flag&&r.score!==null);
    const low=usable.filter(r=>r.score<rubric.pass).length;
    const mean=usable.length===rows.length?Number((usable.reduce((n,x)=>n+x.score,0)/rows.length).toFixed(2)):null;
    const groups=usable.length?rubric.groups.map((name,i)=>({
        name,earned:usable.reduce((n,x)=>n+x.points[i],0),possible:5*rubric.counts[i]*usable.length
    })):[];
    return {mean,groups,total:rows.length,received:received.length,flagged:received.filter(r=>r.flag).length,graded:usable.length,low,
        passed:low?false:usable.length===rows.length?true:null};
};
export function scoreboard(history,version,round){
    // Oldest submission binds the line, earliest decodable result binds each slot.
    const entries=history.filter(h=>h.version===version&&h.round===round&&hex(h.line)&&Array.isArray(h.rows))
        .sort((a,b)=>a.date-b.date||a.id.localeCompare(b.id));
    const routes=Object.keys(families).map(family=>({family,rows:fresh(),excluded:0}));
    const seen=new Map(),locked=new Map();
    for(const e of entries){
        const group=routes.find(t=>t.family===e.family);
        if(!group||!e.rows.some(r=>r.status!=='queued'))continue;
        if(!group.line){
            if(locked.has(e.line)&&locked.get(e.line)!==e.family){group.excluded++;continue;}
            locked.set(e.line,e.family);
            const {model,line,manualFamily,protocol,transport,geometry}=e;
            Object.assign(group,{model,line,manualFamily,protocol,transport,geometry});
        }
        if(group.line!==e.line||group.model!==e.model||group.protocol!==e.protocol||group.transport!==e.transport||group.geometry!==e.geometry){
            group.excluded++;continue;
        }
        for(const row of e.rows){
            const item=group.rows.find(v=>v.id===row.id);
            if(!item||row.status==='queued'||item.status==='received'||['unknown','invalid'].includes(item.status))continue;
            const {id,status,http,sha256,promptSHA256,requestSHA256,width,height,score,points}=row;
            Object.assign(item,{id,status,http,sha256,promptSHA256,requestSHA256,width,height,score,points,record:e.id,date:e.date});
            if(status!=='received')continue;
            if(score!==null&&(!Array.isArray(points)||points.length!==rubric.counts.length||points.reduce((a,b)=>a+b,0)!==score)||!hex(sha256)||!hex(promptSHA256)||!hex(requestSHA256)||!(width>0&&height>0))item.flag='incomplete';
            else if(known.has(sha256))item.flag='reference';
            else if(seen.has(sha256)){item.flag='duplicate';seen.get(sha256).flag='duplicate';}
            else seen.set(sha256,item);
        }
    }
    for(const t of routes)t.summary=summary(t.rows);
    return {version,round,routes,other:summary(routes.filter(t=>others.includes(t.family)).flatMap(t=>t.rows)),
        all:summary(routes.flatMap(t=>t.rows))};
}
export function missing(board,report){
    const group=board.routes.find(t=>t.family===report.family);
    if(!group||!hex(report.line)||board.version!==report.version||board.round!==report.round)throw Error('请核对轮次和线路。');
    if(group.line&&group.line!==report.line||board.routes.some(t=>t.family!==report.family&&t.line===report.line))
        throw Error('本轮已绑定另一配置。恢复相同型号、连接与参数，或切换到新一轮。');
    // Unknown server acceptance, timeouts and malformed responses must never be silently resubmitted.
    return group.rows.filter(r=>r.status==='missing'||r.status==='failed'&&[400,401,403,404,405,413,415,422,429].includes(r.http)).map(r=>r.id);
}
export const flags={incomplete:'缺少校验信息',reference:'与原画文件相同',duplicate:'重复回图'};
export const decision=s=>s.passed===true?'逐张达到 90 分':s.passed===false?'有图低于 90 分':'待核验';
export const cellText=r=>flags[r.flag]||(r.status==='received'?(r.score===null?'待评分':r.score+' 分'):
    ({unknown:'受理未知',failed:'失败 '+(r.http||''),invalid:'图不可读',missing:'待出图'}[r.status]||'待核对'));
export async function exportRound(history,version,round,read){
    const board=scoreboard(history,version,round),files=[];
    const payload={schema:'avs.endfield.round.1',version,round,scoring:'manual',threshold:rubric.pass,other:board.other,all:board.all,
        rubric,subjects:endfieldCases.map(({file:id,name,checks,refSHA256})=>({id,name,checks,refSHA256})),routes:[]};
    const lines=['AVS · 终末地首图对照　R'+version+'　第 '+round+' 轮',
        '按客户端所选型号汇总。每张 20 项人工评分。需核对实际图片和线路，文件校验不能证明服务商身份。',rubric.rule,
        '其它模型　'+decision(board.other)+'　全组　'+decision(board.all),''];
    for(const g of board.routes){
        const {family,model,protocol,geometry,transport,manualFamily,summary,excluded}=g;
        const group={family,model,protocol,geometry,transport,manualFamily,summary,excluded,rows:[]};
        lines.push(families[family]+'　'+(model||'未测')+'　'+decision(summary));
        if(summary.groups.length)lines.push('  已评图分项　'+summary.groups.map(v=>v.name+' '+v.earned+'/'+v.possible).join(' · '));
        for(const item of g.rows){
            const {record,...data}=item;
            if(record){
                const report=await read(record),row=report?.rows.find(r=>r.id===item.id);
                if(!row||report.model!==g.model||report.protocol!==g.protocol||report.geometry!==g.geometry||report.transport!==g.transport||report.version!==version||report.round!==round||report.family!==family||report.line!==g.line||
                    row.status!==item.status||report.date!==item.date||row.requestSHA256!==item.requestSHA256||await sha256(row.prompt)!==item.promptSHA256)
                    throw Error('本轮记录有变化，请重新打开测试，核对后导出。');
                if(row.status==='received'){
                    const ext=formats[row.blob?.type];
                    if(!ext||await sha256(row.blob)!==item.sha256||markTotal(row.marks)!==item.score||JSON.stringify(categories(row.marks))!==JSON.stringify(item.points)||row.width!==item.width||row.height!==item.height)
                        throw Error('回图或评分与记录不一致，请刷新后重新核对。');
                    data.marks=[...row.marks];data.image=family+'_'+item.id+'.'+ext;
                    files.push([data.image,row.blob]);
                }
                if(others.includes(family))data.prompt=row.prompt;
            }
            group.rows.push(data);lines.push('  '+item.name+'　'+cellText(item)+'　'+(data.image||''));
        }
        payload.routes.push(group);
    }
    files.unshift(['report.json',new Blob([JSON.stringify(payload,null,2)])],['summary.txt',new Blob(['\ufeff'+lines.join('\r\n')])]);
    return packTrialFiles(files);
}
