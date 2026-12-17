import {checkGroups,groupDraft,limit,outstanding} from './groups.js';

// Input order is the recommendation priority. Only the accepted additions are
// sorted into story order; previous groups and their submission slots stay put.
export function beatBatch(rows,source,beats,makeId,focus=''){
    if(!Array.isArray(beats)||!beats.length||beats.length>3)throw Error('一次请选择 1 至 3 幕。');
    checkGroups(rows);
    const open=rows.reduce((n,row)=>n+(row.selected?outstanding(row).length:0),0);
    const remaining=limit-Math.max(rows.length,open);
    const used=rows.filter(r=>r.index===source.index&&r.swipe===source.swipe&&r.revision===source.replyRevision)
        .flatMap(r=>r.ranges);
    const fresh=[];
    for(const beat of beats){
        const row=groupDraft(source,[beat],makeId,focus);
        const range=row.ranges[0];
        if(used.some(p=>p.start<range.end&&range.start<p.end))continue;
        if(remaining<=0)throw Error('最多 '+limit+' 组，每次最多审阅 '+limit+' 张。请先移除部分分组或取消勾选。');
        if(fresh.length>=remaining)continue;
        fresh.push(row);used.push(range);
    }
    fresh.sort((a,b)=>a.ranges[0].start-b.ranges[0].start);
    const next=rows.concat(fresh);
    checkGroups(next);
    return {rows:next,added:fresh.length,skipped:beats.length-fresh.length};
}
