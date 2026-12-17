// A local, bounded receipt. Only the source offsets are evidence. Shot details
// are artistic directions, never a patch to the archive or a model input.
import {replyRevision} from './moment.js';
import {storyPositions} from './illustration/story-beats.js';

const hash=mes=>replyRevision({mes});
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const rows=x=>Array.isArray(x)?x:[];
const modeNames={manual:'手选片段',auto:'自动选幕',quote:'原句定位',unlocated:'待定位'};
const locationIssues={ambiguous:'原句重复，请在本楼选择插入点。',missing:'没有唯一原句，可手动定位。',mismatch:'原有选段与这条回复不符，请重新选择。'};
const option=(o,k)=>Object.hasOwn(o,k)?o[k]:'';
const secret=/(?:https?:\/\/|data:[\w+./-]+;base64,|\b(?:bearer|basic)\s+\S{6,}|\b(?:sk-|ghp_|github_pat_)[\w-]{6,}|(?:api[-_ ]?key|access[-_ ]?token|authorization|password|cookie)\s*["']?\s*[:=]|[A-Za-z0-9+/]{128,})/i;
function brief(value,n=144){
    if(typeof value!=='string'||secret.test(value))return '';
    const line=value.trim().replace(/\s+/gu,' ');
    return line.length>n?line.slice(0,n).replace(/[\ud800-\udbff]$/,'')+'…':line;
}
const compact=obj=>Object.fromEntries(Object.entries(obj).filter(([,v])=>v!==''&&v!=null));
const select=(v,names,max)=>compact(Object.fromEntries(names.map(k=>[k,brief(v?.[k],max)])));
const origin=source=>({
    floor:source.index,swipe:source.swipe??0,revision:brief(source.replyRevision,96),
    origin:hash(source.key),readingPolicy:hash(source.readingPolicy)
});
const bodyOf=source=>typeof source?.visualText==='string'?source.visualText:'';
const split=(body,n)=>/[\ud800-\udbff]/.test(body[n-1])&&/[\udc00-\udfff]/.test(body[n]);
function valid(body,r){
    return integer(r?.start)&&integer(r?.end)&&r.start<r.end&&r.end<=body.length&&
        !split(body,r.start)&&!split(body,r.end)&&!!body.slice(r.start,r.end).trim();
}
const locate=(mode,ranges)=>({mode,ranges:ranges.map(({start,end})=>({start,end}))});
const unresolved=issue=>({...locate('unlocated',[]),issue});
function offsets(source,scene,panel,body){
    const p=source.passage;
    const quote=typeof scene.sourceQuote==='string'?scene.sourceQuote.trim():'';
    let window;
    if(p){
        window=p.ranges??[p];
        if(!Array.isArray(window)||!window.length||window.some((r,i)=>!valid(body,r)||
            (i>0&&r.start<window[i-1].end)||r.text!==body.slice(r.start,r.end)))return unresolved('mismatch');
        const selected=window.map(r=>r.text).join('\n\n');
        if(p.start!==window[0].start||p.end!==window.at(-1).end||p.text!==selected||
            (source.selectedText!=null&&source.selectedText!==selected))return unresolved('mismatch');
        // A panel has its own evidence; never pin all panels to the end of a selection.
        if(!panel)return locate('manual',window);
    }
    if(!panel){
        const a=scene.autoBeat??source.moment?.autoBeat;
        if(a){
            if(!scene.autoBeat&&source.moment.revision!==source.replyRevision)return unresolved('mismatch');
            if(!valid(body,a)||quote&&body.slice(a.start,a.end)!==quote)return unresolved('mismatch');
            return locate('auto',[a]);
        }
    }
    if(!quote)return unresolved('missing');
    let match;
    for(const r of window??[{start:0,end:body.length}]){
        const area=body.slice(r.start,r.end),index=area.indexOf(quote);
        if(index<0)continue;
        if(match||area.lastIndexOf(quote)!==index)return unresolved('ambiguous');
        const start=r.start+index;
        match={start,end:start+quote.length};
    }
    return match&&valid(body,match)?locate('quote',[match]):unresolved('mismatch');
}

// Only select named visual fields. Never spread a plan, look, or source into storage.
function designOf(scene,panel,looks,source){
    const s=scene.sceneStructure,b=panel?.blocking,roles=rows(scene.characters).slice(0,22);
    const people=roles.map((r,index)=>{
        const id=brief(r?.id,16)||'p'+(index+1);
        const archiveId=r?.identityOverride==='replace'?'':brief(r?.archiveId,120);
        const bound=archiveId&&roles.filter(x=>x?.archiveId===archiveId).length===1;
        const look=bound&&rows(looks).find(x=>x?.id===archiveId);
        const prior=bound&&rows(source.moment?.people).find(x=>x?.id===archiveId);
        const floor=look?.archiveSource?.messageId??prior?.floor;
        const actors=bound?rows(b?.actors).filter(x=>x?.id===archiveId):[];
        const actor=actors.length===1?actors[0]:null;
        const pose=rows(s?.poses).find(x=>x?.actor===id);
        return compact({id,label:brief(r?.label,54)||brief(look?.name,54)||brief(prior?.name,54)||id,
            archiveId:bound?archiveId:'',held:bound?rows(r.archiveHeld).filter(k=>typeof k==='string'&&/^[一-龥]{2,12}$/.test(k)).slice(0,12).join('、'):'',referenceFloor:integer(floor)&&floor<=source.index?floor:undefined,
            ...select(pose,['phase','orientation','limbs','support','visibility'],92),
            ...select(r,['side','depth','pose','expression','gaze','outfit'],108),
            ...select(actor,['side','left','right','action','gaze','outfit'],80)});
    });
    return {
        ...select(s,['moment','scale','clearance','time','weather']),
        environment:brief(s?.environment,180)||brief(scene.base,180),
        ...select(scene.shot,['framing','camera','layout','focus','lighting']),
        ...select(b,['space','axis','change']),people,
        objects:rows(s?.objects).slice(0,8).map(o=>select(o,['id','description','placement','state','sizeRelation'],100)),
        contacts:rows(scene.interactions).slice(0,12).map(c=>select(c,['actor','target','object','holder','action','response','contact'],118)),
        relations:rows(s?.relations).slice(0,12).map(r=>select(r,['actor','target','kind','detail'])),
        mustShow:rows(s?.mustShow).slice(0,6).map(t=>brief(t)).filter(Boolean)
    };
}

const seal=(body,state)=>hash([hash(body),state.mode,state.ranges.map(r=>[r.start,r.end])]);
export function buildVisualState(source,plan,looks=[]){
    if(!integer(source?.index)||!integer(source.swipe??0)||!plan||plan.skipIllustration)return;
    const panel=plan.scene&&typeof plan.scene==='object'?plan:null;
    const scene=panel?.scene??plan,body=bodyOf(source);
    const state={version:1,...origin(source),...offsets(source,scene,panel,body),design:designOf(scene,panel,looks,source)};
    if(state.ranges.length){
        state.mark=seal(body,state);
        state.excerpt=brief(state.ranges.slice(0,3).map(r=>body.slice(r.start,r.end)).join(' … '),190);
        if(state.ranges.length>3&&state.excerpt)state.excerpt+=' …';
        const last=state.ranges.at(-1);
        const position=storyPositions(body).find(p=>p.start<last.end&&last.end<=p.end);
        if(position)state.position=position.id;
    }
    return state;
}

// Recreate the passage only after re-reading the same branch with matching
// filters. Do not search for a similar passage on a changed or unrelated floor.
export function visualStatePassage(state,source){
    if(state?.version!==1||!source?.key||!source.replyRevision||!['manual','auto','quote'].includes(state.mode)||
        !Array.isArray(state.ranges)||!state.ranges.length)return;
    const body=bodyOf(source);
    if(!body||Object.entries(origin(source)).some(([k,v])=>v!==state[k]))return;
    let prev=0;
    for(const r of state.ranges){
        if(!valid(body,r)||r.start<prev)return;
        prev=r.end;
    }
    if(state.mark!==seal(body,state))return;
    const parts=state.ranges.map(({start,end})=>({start,end,text:body.slice(start,end)}));
    return parts.length===1?parts[0]:{start:parts[0].start,end:parts.at(-1).end,text:parts.map(r=>r.text).join('\n\n'),ranges:parts};
}

const sides={left:'画面左侧',right:'画面右侧',center:'画面中央'};
const depths={foreground:'前景',midground:'中景',background:'后景'};
const kinds={contact:'接触',support:'支撑',occlusion:'遮挡',relative:'位置',scale:'比例'};
export function visualStateText(state){
    if(state?.version!==1||!integer(state.floor)||!integer(state.swipe))return '';
    const d=state.design??{},lines=[];
    const add=(label,...details)=>{
        const values=[...new Set(details.filter(t=>typeof t==='string'&&t))];
        if(values.length)lines.push(label+'　'+values.join(' · '));
    };
    add('剧情来源','第 '+state.floor+' 楼','回复 '+(state.swipe+1),option(modeNames,state.mode),state.position);
    if(state.excerpt)add('原文依据',state.excerpt);
    else add('原文依据',option(locationIssues,state.issue)||'仅记录位置，未摘录正文。');
    const start=lines.length;
    add('瞬间',d.moment);
    add('场景',d.time,d.weather,d.environment,d.space);
    add('镜头',d.framing,d.camera,d.layout,d.focus,d.axis);
    add('光线',d.lighting);
    add('空间',d.scale,d.clearance);
    const names=new Map([['scene','场景']]);
    for(const p of rows(d.people)){
        if(!p?.label)continue;
        const label=rows(d.people).filter(x=>x?.label===p.label).length>1?p.label+'（'+p.id+'）':p.label;
        names.set(p.id,label);
        if(p.held)add('未从档案补画',label,p.held);
        add('人物',label,integer(p.referenceFloor)?'参考第 '+p.referenceFloor+' 楼档案':'',option(sides,p.side),option(depths,p.depth),p.expression,p.gaze);
        add('穿搭',p.outfit);
        add('动作',p.action,p.pose,p.phase,p.orientation,p.limbs,p.support,p.visibility);
        add('持物',p.left&&'左手 '+p.left,p.right&&'右手 '+p.right);
    }
    for(const o of rows(d.objects)){
        if(!o)continue;
        if(o.id&&o.description)names.set(o.id,o.description);
        add('物品',o.description||o.id,o.placement,o.state,o.sizeRelation);
    }
    const entity=id=>names.get(id)||id;
    for(const c of rows(d.contacts))if(c){
        add('互动',entity(c.actor),c.action,entity(c.target),c.response,entity(c.object),c.contact,
            c.holder==='scene'?'由场景支撑':c.holder&&'持有者 '+entity(c.holder));
    }
    for(const r of rows(d.relations))if(r)add(option(kinds,r.kind)||'关系',entity(r.actor),entity(r.target),r.detail);
    add('变化',d.change);
    add('重点',...rows(d.mustShow).slice(0,6));
    if(lines.length>start)lines.splice(start,0,'','画面设计（仅本次绘制，不写入档案）');
    return lines.join('\n');
}
