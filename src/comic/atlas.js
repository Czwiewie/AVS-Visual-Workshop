import {inspectDraft} from './director.js';
import {spanAt,placeAt} from './geometry.js';

export function repairSet(record){
    const result=new Map();
    record.panels.forEach((p,i)=>{
        if(!p.imageId||p.artNeedsUpdate)return;
        const issues=p.letterAreas?.review;
        if(!Array.isArray(issues)||!issues.length)return;
        const fix=issues.map(item=>item.fix).filter(Boolean).join(', ');
        if(fix)result.set(i,{...p.scene,base:fix+', '+p.scene.base});
    });
    return result;
}
export function renderAtlas({document,field,target,spec,visit}){
    const {record,page}=target;
    const current=spec.sheetPlan[page];
    const strip=field('comicLeaves'),prev=strip.scrollLeft,last=strip.dataset.page;
    const element=(tag,value)=>{const el=document.createElement(tag);el.textContent=value;return el;};
    const button=(i,text)=>{
        const el=element('button',text);el.type='button';el.onclick=()=>visit(i);return el;
    };
    const svg=name=>document.createElementNS('http://www.w3.org/2000/svg',name);
    const tabs=spec.shapes.map((shapes,n)=>{
        const range=spanAt(spec,n);
        const el=button(range.start,'');
        el.setAttribute('aria-pressed',String(n===page));
        el.setAttribute('aria-label','第 '+(n+1)+' 页 · '+range.size+' 格');
        const card=svg('svg');card.setAttribute('viewBox','0 0 60 84');card.setAttribute('aria-hidden','true');
        for(const [i,shape] of shapes.entries()){
            const path=svg('polygon'),p=record.panels[range.start+i];
            path.setAttribute('points',shape.points.map(([x,y])=>(1+58*x)+','+(1+82*y)).join(' '));
            path.setAttribute('fill','currentColor');
            path.setAttribute('fill-opacity',p.id===target.panel?'1':p.imageId?'.65':'.3');
            path.setAttribute('stroke','var(--paper,#fdfdfd)');path.setAttribute('stroke-width','2');
            card.append(path);
        }
        el.append(card,element('span','第'+(n+1)+'页 · '+range.size+'格'));return el;
    });
    strip.replaceChildren(...tabs);strip.scrollLeft=prev;
    strip.dataset.page=String(page);
    if(last!==String(page)){
        const tab=tabs[page],left=tab.offsetLeft;
        if(left<prev||left+tab.offsetWidth>prev+strip.clientWidth)strip.scrollLeft=Math.max(0,left-8);
    }
    field('comicTurn').textContent=[current.purpose,current.turn&&'翻页 · '+current.turn].filter(Boolean).join('　');
    const warnings=inspectDraft(record,spec);
    const reviewed=record.panels.flatMap((p,i)=>(p.letterAreas?.review||[]).map(issue=>({i,msg:issue.why})));
    const notes=[...reviewed,...warnings];
    const count=record.panels.filter(p=>Array.isArray(p.letterAreas?.review)).length;
    field('comicCheckSummary').textContent='分镜提示 '+warnings.length+(count?' · 已看图 '+count+' 格 · 问题 '+reviewed.length:' · 尚未看图复核');
    field('comicCheckList').replaceChildren(...(notes.length?notes.map(({i,msg})=>button(i,placeAt(spec,i)+' · '+msg)):
        [element('p','未发现明显的分镜衔接问题。')]));
    if(reviewed.length&&!field('comicChecks').dataset.found){field('comicChecks').open=true;field('comicChecks').dataset.found='1';}
    const fixes=repairSet(record);
    field('comicRepair').hidden=!fixes.size;
    field('comicRepair').textContent='审阅返修 · '+fixes.size+' 格';
}

