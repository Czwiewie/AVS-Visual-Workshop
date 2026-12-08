import {stripWorkshopMarkers} from './host-world-info.js';
import {archiveScope} from './identity.js';
import {workComicFingerprint} from './private-work-records.js';
import {passageRanges,sourceAt,withPassages} from './scene.js';

const storagePrefix='avs-workshop-drawing-groups-v1:';
const maxGroups=24,maxPassageChars=16000,maxManualChars=16000,maxRequirementChars=400;
const isId=value=>typeof value==='string'&&/^[a-z\d-]{1,90}$/i.test(value);
const floorName=index=>'第 '+index+' 楼';
const overlaps=(a,b)=>a.start<b.end&&b.start<a.end;
export const groupedDrawingOutputId=(taskId,index)=>taskId+'-image-'+index;

export function groupSourceVersion(ctx,source){
    const raw=stripWorkshopMarkers(ctx?.chat?.[source.index]?.mes).replace(/\s+/g,' ').trim();
    return workComicFingerprint(JSON.stringify([source.key,source.readingPolicy,source.visualText,raw]));
}

export function groupedDrawingSource(ctx,group){
    if(!group.source)throw Error('请先选择楼层及回复版本。');
    const {index,key,version}=group.source;
    if(!Number.isSafeInteger(index)||index<0)throw Error('楼层无效，请重新选择。');
    let source;
    try{source=sourceAt(ctx,index);}catch{throw Error(floorName(index)+' 已不存在或无可用正文，请重新选段。');}
    if(source.key!==key||groupSourceVersion(ctx,source)!==version)throw Error(floorName(index)+' 的楼层或回复版本已改变，请重新选段。');
    if(!Array.isArray(group.ranges)||!group.ranges.length)throw Error('请至少选择一段完整正文。');
    const valid=new Map(passageRanges(source.visualText).map(range=>[range.start,range]));
    const sorted=[...group.ranges].sort((a,b)=>a.start-b.start||a.end-b.end),ranges=[];
    let size=0;
    for(const {start,end} of sorted){
        if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>source.visualText.length)
            throw Error(floorName(index)+' 的正文范围已越界，请重新选段。');
        if(ranges.length&&overlaps(ranges.at(-1),{start,end}))throw Error('同组正文区间重叠，请取消重复选段。');
        const original=valid.get(start);
        if(!original||original.end!==end)throw Error(floorName(index)+' 存在截断或不可选正文，请重新选择完整片段。');
        ranges.push(original);size+=end-start;
    }
    if(size+2*(ranges.length-1)>maxPassageChars)throw Error('本组正文超过 '+maxPassageChars+' 字符，未截断。请缩小选段或拆到不同组。');
    const selected=withPassages(source,ranges);
    return {...selected,earlierInReply:'',background:[],referenceModules:[],focus:group.requirement};
}

export function collectGroupedDrawings(ctx,draft){
    const rows=[],problems=[];
    const selected=draft.groups.flatMap((group,index)=>group.selected&&!group.frozen?[{group,index}]:[]);
    if(!selected.length)problems.push('请勾选尚未冻结的分组。');
    for(const {group,index} of selected){
        try{
            if(!Number.isInteger(group.count)||group.count<1||group.count>4)throw Error('张数须为 1–4。');
            if(group.requirement.length>maxRequirementChars||group.manual.length>maxManualChars)throw Error('画面要求或手写提示词超过本地上限。');
            rows.push({group,index,source:groupedDrawingSource(ctx,group)});
        }catch(error){problems.push('第'+(index+1)+'组：'+error.message);}
    }
    for(const [i,a] of rows.entries())for(const b of rows.slice(i+1)){
        if(a.source.key===b.source.key&&a.group.ranges.some(range=>b.group.ranges.some(other=>overlaps(range,other))))
            problems.push('第'+(a.index+1)+'组与第'+(b.index+1)+'组的正文区间重叠，请调整选段。');
    }
    for(const row of rows)for(const [i,frozen] of draft.groups.entries()){
        if(frozen.frozen&&frozen.source?.key===row.group.source.key&&frozen.source.version===row.group.source.version&&
            row.group.ranges.some(range=>frozen.ranges.some(other=>overlaps(range,other))))
            problems.push('第'+(row.index+1)+'组与已冻结的第'+(i+1)+'组正文区间重叠；可调整选段，或明确另开草稿。');
    }
    return {rows,problems};
}

export function normalizeGroupedDrawingOrigin(row,scope,taskId,imageId){
    if(row?.version!==1||!isId(row.groupId)||!isId(row.draftId)||row.taskId!==taskId||!isId(taskId)||
        !Number.isInteger(row.outputIndex)||row.outputIndex<0||row.outputIndex>3||groupedDrawingOutputId(taskId,row.outputIndex)!==imageId||
        !Number.isInteger(row.count)||row.count<=row.outputIndex||row.count>4||!row.source||typeof row.source.key!=='string'||
        !Number.isSafeInteger(row.source.index)||row.source.index<0||!/^[\da-f]{16}$/.test(row.source.version)||
        !Array.isArray(row.ranges)||!row.ranges.length||row.ranges.length>maxPassageChars)return undefined;
    let identity;
    try{identity=JSON.parse(row.source.key);}catch{return undefined;}
    if(!Array.isArray(identity)||identity.length!==5||JSON.stringify(identity.slice(0,3))!==scope||identity[3]!==row.source.index||
        !Number.isSafeInteger(Number(identity[4]))||Number(identity[4])<0)return undefined;
    const ranges=row.ranges.map(range=>({start:range?.start,end:range?.end})).sort((a,b)=>a.start-b.start||a.end-b.end);
    if(ranges.some(({start,end},index)=>!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||
        index>0&&overlaps(ranges[index-1],{start,end})))return undefined;
    if(ranges.reduce((sum,row)=>sum+row.end-row.start,2*(ranges.length-1))>maxPassageChars)return undefined;
    const {draftId,groupId,count,outputIndex}=row;
    return {version:1,draftId,groupId,taskId,count,outputIndex,source:{key:row.source.key,index:row.source.index,version:row.source.version},ranges};
}

export function restoreGroupedSource(ctx,origin){
    const message=ctx.chat?.[origin.source.index];if(!message)return undefined;
    const [, , ,index,swipe]=JSON.parse(origin.source.key);
    if(String(message.swipe_id??0)!==String(swipe)){
        const mes=message.swipes?.[Number(swipe)];if(typeof mes!=='string')return undefined;
        const chat=[...ctx.chat];chat[index]={...message,mes,swipe_id:swipe};ctx={...ctx,chat};
    }
    try{return groupedDrawingSource(ctx,{source:origin.source,ranges:origin.ranges});}catch{return undefined;}
}

function cleanDraft(row){
    if(row?.version!==1||!isId(row.id)||!Number.isSafeInteger(row.revision)||!Array.isArray(row.groups)||row.groups.length>maxGroups)
        throw Error('已保存的分组草稿不可读，原记录保留。');
    if(new Set(row.groups.map(group=>group?.id)).size!==row.groups.length||new Set(row.groups.map(group=>group?.taskId)).size!==row.groups.length)
        throw Error('分组草稿编号重复，原记录保留。');
    const groups=row.groups.map(group=>{
        if(!isId(group?.id)||!isId(group.taskId)||!Array.isArray(group.ranges)||typeof group.requirement!=='string'||typeof group.manual!=='string')
            throw Error('已保存的分组资料不完整，原记录保留。');
        if(group.source&&(!Number.isSafeInteger(group.source.index)||typeof group.source.key!=='string'||!/^[\da-f]{16}$/.test(group.source.version)))
            throw Error('已保存的分组来源不完整，原记录保留。');
        const source=group.source&&{index:group.source.index,key:group.source.key,version:group.source.version};
        return {id:group.id,taskId:group.taskId,source,ranges:group.ranges.map(({start,end})=>({start,end})),count:group.count,
            requirement:group.requirement,manual:group.manual,selected:group.selected!==false,frozen:group.frozen===true};
    });
    return {version:1,id:row.id,revision:row.revision,groups};
}

export function groupedDrawingStore(storage,uniqueId){
    const key=scope=>{
        if(!scope)throw Error('请先打开一个已保存的聊天。');
        return storagePrefix+scope;
    };
    function readCatalog(scope){
        const contents=storage.getItem(key(scope));
        if(contents===null)return {active:undefined,rows:[]};
        const data=JSON.parse(contents);
        if(data?.version===1&&Array.isArray(data.groups))return {active:data.id,rows:[cleanDraft(data)]};
        if(data?.version!==2||!isId(data.active)||!Array.isArray(data.rows))throw Error('已保存的分组草稿目录不可读，原记录保留。');
        const rows=data.rows.map(cleanDraft);
        if(!rows.some(row=>row.id===data.active)||new Set(rows.map(row=>row.id)).size!==rows.length)throw Error('分组草稿目录编号无效，原记录保留。');
        return {active:data.active,rows};
    }
    function saveCatalog(scope,{active,rows}){
        try{storage.setItem(key(scope),JSON.stringify({version:2,active,rows}));}
        catch{throw Error('分组草稿未能写入本机。已保存的组和原任务均保留。');}
    }
    function read(scope){const {active,rows}=readCatalog(scope);return rows.find(row=>row.id===active);}
    function fresh(){return {version:1,id:uniqueId(),revision:0,groups:[]};}
    function write(scope,draft,groups){
        const stored=readCatalog(scope),previous=stored.rows.find(row=>row.id===stored.active);
        if(previous?(previous.id!==draft.id||previous.revision!==draft.revision):draft.revision!==0)
            throw Error('分组草稿已在另一页更新，请关闭后重开。');
        const next=cleanDraft({...draft,groups,revision:draft.revision+1});
        saveCatalog(scope,{active:next.id,rows:previous?stored.rows.map(row=>row.id===previous.id?next:row):[next]});
        return next;
    }
    function change(scope,draft,target){
        const stored=readCatalog(scope),previous=stored.rows.find(row=>row.id===stored.active);
        if(previous?.id!==draft.id||previous.revision!==draft.revision)throw Error('分组草稿已在另一页更新，请关闭后重开。');
        const next=target?stored.rows.find(row=>row.id===target):fresh();
        if(!next)throw Error('所选分组草稿已不可用。');
        saveCatalog(scope,{active:next.id,rows:target?stored.rows:[...stored.rows,next]});return next;
    }
    return {read,write,fresh,change,list:scope=>readCatalog(scope).rows.map(row=>({id:row.id,groups:row.groups.length}))};
}

export function groupedDrawingMarkup(){
    return `<dialog class="studio-library-window studio-grouped-drawing" data-field="groupDrawingDialog" aria-labelledby="avs-group-drawing-title">
      <header><h2 id="avs-group-drawing-title">分组画片段</h2><button type="button" data-field="groupDrawingClose">返回</button></header>
      <div class="studio-scroll studio-stack">
        <p class="studio-note">每组独立选楼层、片段及张数。确认来源后进入待画清单。生成仍须审阅实际提示词。</p>
        <label>分组草稿<select data-field="groupDrawingDraft"></select></label>
        <div class="studio-row"><button type="button" data-field="groupDrawingAdd">新增一组</button><button type="button" data-field="groupDrawingNew">另开分组草稿</button><button type="button" data-field="groupDrawingQueue">打开待画清单</button></div>
        <div data-field="groupDrawingRows" class="studio-stack"></div>
        <section data-field="groupDrawingSummary" class="studio-card studio-stack" aria-label="采用的正文和张数" hidden></section>
        <p data-field="groupDrawingStatus" class="studio-note" role="status" aria-live="polite"></p>
      </div>
      <footer class="studio-actions"><button type="button" data-field="groupDrawingPreview">审阅所选组</button>
      <button type="button" data-field="groupDrawingCancelReview" hidden>取消本次审阅</button>
      <button type="button" data-field="groupDrawingConfirm" class="studio-primary" hidden>确认来源与张数，加入待画清单</button></footer>
    </dialog>`;
}

export function createGroupedDrawingView({host,field,context,uniqueId,defaultFloor,defaultCount,defaultPassage,busy,enqueue,openQueue,taskStatus,resultCount}){
    const store=groupedDrawingStore(host.localStorage,uniqueId),doc=host.document;
    const view=()=>field('groupDrawingDialog');
    const element=(tag,text)=>{const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
    const note=message=>{field('groupDrawingStatus').textContent=message;};
    let draft,scope,review,confirming=false,paintVersion=0;

    function controls(){
        const active=!!review&&!confirming;
        field('groupDrawingConfirm').hidden=field('groupDrawingCancelReview').hidden=!active;
        field('groupDrawingPreview').disabled=confirming||!draft?.groups.some(group=>!group.frozen&&group.selected);
        field('groupDrawingAdd').disabled=confirming||draft?.groups.length>=maxGroups;
        field('groupDrawingQueue').disabled=confirming;
        field('groupDrawingClose').disabled=confirming;
        field('groupDrawingDraft').disabled=field('groupDrawingNew').disabled=confirming;
    }
    function clearReview(){
        review=undefined;field('groupDrawingSummary').replaceChildren();field('groupDrawingSummary').hidden=true;
        controls();
    }
    function commit(groups){
        if(scope!==archiveScope(context()))throw Error('聊天已切换。本聊天的旧草稿已保留。');
        draft=store.write(scope,draft,groups);clearReview();note('分组草稿已保存。');
    }
    function edit(id,values,rerender){
        if(confirming)return;
        try{
            commit(draft.groups.map(group=>group.id===id&&!group.frozen?{...group,...values}:group));
            if(rerender)render();
        }catch(error){note(error.message);if(rerender)render();}
    }
    function readFloor(ctx,index){
        if(!Number.isInteger(index)||index<0)return undefined;
        try{return sourceAt(ctx,index);}catch{return undefined;}
    }
    function locate(ctx,source){
        return {index:source.index,key:source.key,version:groupSourceVersion(ctx,source)};
    }
    function floorOptions(ctx){
        return (ctx.chat??[]).flatMap((row,index)=>row?.is_user||row?.is_system?[]:[readFloor(ctx,index)].filter(Boolean)).reverse();
    }
    function attachLabel(parent,text,control){const label=element('label',text);label.append(control);parent.append(label);return label;}
    function selectFloor(ctx,group,sources){
        const select=element('select');select.dataset.groupFloor='';
        const placeholder=element('option','请选择已有 AI 回复');placeholder.value='';select.append(placeholder);
        for(const source of sources){
            const [,,,,swipe]=JSON.parse(source.key),choice=element('option',floorName(source.index)+' · 回复版本 '+(Number(swipe)+1)+' · '+source.visualText.replace(/\s+/g,' ').slice(0,65));
            choice.value=String(source.index);select.append(choice);
        }
        const index=group.source?.index;
        if(index!==undefined&&!sources.some(source=>source.index===index)){
            const absent=element('option',floorName(index)+' · 已失效');absent.value=String(index);select.append(absent);
        }
        select.value=index===undefined?'':String(index);
        select.onchange=()=>{
            const live=readFloor(context(),select.value===''?null:Number(select.value));
            edit(group.id,{source:live?locate(context(),live):undefined,ranges:[]},true);
        };
        return select;
    }
    function sourceEditor(ctx,group,sources,card){
        const select=selectFloor(ctx,group,sources);
        attachLabel(card,'目标楼层',select);
        const floor=sources.find(source=>source.index===group.source?.index);
        const isCurrent=floor&&groupSourceVersion(ctx,floor)===group.source?.version&&floor.key===group.source?.key;
        if(group.source&&!isCurrent){
            const warning=element('p',floorName(group.source.index)+' 的楼层或回复版本已改变。请核对后从当前回复重新选段。');
            warning.className='studio-note';warning.dataset.groupStale='';card.append(warning);
            if(floor){const accept=element('button','用当前回复版本重新选段');accept.type='button';accept.dataset.groupRelocate='';
                accept.onclick=()=>{const live=readFloor(context(),floor.index);if(live)edit(group.id,{source:locate(context(),live),ranges:[]},true);};card.append(accept);}
        }
        if(!isCurrent)return;
        const parts=element('div');parts.className='studio-passage-list studio-stack';parts.setAttribute('role','group');parts.setAttribute('aria-label','选择本组的完整正文片段');
        for(const range of passageRanges(floor.visualText)){
            const check=element('input');check.type='checkbox';check.dataset.groupPassage='';
            check.dataset.start=String(range.start);check.dataset.end=String(range.end);
            check.checked=group.ranges.some(row=>row.start===range.start&&row.end===range.end);
            const label=element('label');label.className='studio-check studio-group-passage';
            const body=element('span',range.text);label.append(check,body);parts.append(label);
            check.onchange=()=>{
                const current=draft.groups.find(row=>row.id===group.id);
                const ranges=current.ranges.filter(row=>row.start!==range.start||row.end!==range.end);
                if(check.checked)ranges.push({start:range.start,end:range.end});
                edit(group.id,{ranges});
            };
        }
        card.append(parts);
    }
    function render(){
        if(!draft)return;
        const ctx=context(),sources=floorOptions(ctx),version=++paintVersion;
        const picker=field('groupDrawingDraft');
        picker.replaceChildren(...store.list(scope).map((row,i)=>{const option=element('option','草稿 '+(i+1)+' · '+row.groups+' 组');option.value=row.id;return option;}));
        picker.value=draft.id;
        const content=draft.groups.map((group,index)=>{
            const card=element('section');card.className='studio-card studio-stack';card.dataset.drawingGroupId=group.id;card.dataset.groupTaskId=group.taskId;
            card.append(element('h3','第'+(index+1)+'组'));
            if(group.frozen){
                const current=taskStatus?.(group.taskId),message=element('p',(group.source?floorName(group.source.index)+' · ':'')+group.count+' 张 · '+(current||'已冻结，正在核对作品'));
                message.dataset.groupResult='';card.append(message,element('p','任务 '+group.taskId));
                if(resultCount)void resultCount(scope,group).then(completed=>{
                    if(version!==paintVersion)return;
                    if(completed===group.count)message.textContent=group.count+' / '+group.count+' 张 · 已保存';
                    else if(!current)message.textContent=completed+' / '+group.count+' 张 · 原任务暂不可用，未重发';
                    else message.textContent=completed+' / '+group.count+' 张 · '+current;
                }).catch(()=>{if(version===paintVersion&&!current)message.textContent='原作品暂不可查询，未重发。';});
                return card;
            }
            const include=element('input');include.type='checkbox';include.checked=group.selected;include.dataset.groupSelected='';
            attachLabel(card,'纳入本次审阅',include).className='studio-check';include.onchange=()=>edit(group.id,{selected:include.checked});
            sourceEditor(ctx,group,sources,card);
            const count=element('select');count.dataset.groupCount='';
            for(let i=1;i<=4;i++){const option=element('option',i+' 张');option.value=String(i);count.append(option);}
            count.value=String(group.count);attachLabel(card,'本组张数',count);count.onchange=()=>edit(group.id,{count:Number(count.value)});
            const requirement=element('textarea');requirement.dataset.groupRequirement='';requirement.rows=2;requirement.maxLength=maxRequirementChars;requirement.value=group.requirement;
            attachLabel(card,'画面要求（可选）',requirement);requirement.oninput=()=>edit(group.id,{requirement:requirement.value});
            const manual=element('textarea');manual.dataset.groupManual='';manual.rows=2;manual.maxLength=maxManualChars;manual.value=group.manual;
            attachLabel(card,'完整手写提示词（可选，填写后直接审阅）',manual);manual.oninput=()=>edit(group.id,{manual:manual.value});
            const remove=element('button','移除本组');remove.type='button';remove.dataset.groupRemove='';
            remove.onclick=()=>{try{commit(draft.groups.filter(row=>row.id!==group.id));render();}catch(error){note(error.message);}};
            card.append(remove);return card;
        });
        field('groupDrawingRows').replaceChildren(...content);controls();
    }
    function add(){
        try{
            if(confirming||draft.groups.length>=maxGroups)return;
            const ctx=context(),nativeSelection=draft.groups.length?undefined:defaultPassage?.(),
                source=nativeSelection??readFloor(ctx,defaultFloor?.())??floorOptions(ctx)[0];
            const ranges=nativeSelection?.passage?(nativeSelection.passage.ranges??[nativeSelection.passage]).map(({start,end})=>({start,end})):[];
            commit([...draft.groups,{id:uniqueId(),taskId:uniqueId(),source:source?locate(ctx,source):undefined,ranges,
                count:defaultCount?.()??1,selected:true,frozen:false,requirement:'',manual:''}]);render();
        }catch(error){note(error.message);}
    }
    function preview(){
        if(confirming)return;
        clearReview();
        try{
            if(scope!==archiveScope(context()))throw Error('请回到原聊天后重开分组草稿。');
            const {rows,problems}=collectGroupedDrawings(context(),draft);
            if(problems.length)throw Error(problems.join(' '));
            const detail=rows.map(({group,index,source})=>{
                const card=element('section');card.dataset.groupReviewId=group.id;
                const [,,,,swipe]=JSON.parse(source.key);
                card.append(element('h4','第'+(index+1)+'组 · '+floorName(source.index)+' · 回复版本 '+(Number(swipe)+1)+' · '+group.count+' 张'),
                    element('p',group.requirement?'画面要求 · '+group.requirement:'沿用已选正文的画面要求'));
                const excerpt=element('pre',source.selectedText);excerpt.dataset.groupReviewText='';excerpt.className='studio-prompt-view';card.append(excerpt);
                if(group.manual){const manual=element('pre',group.manual);manual.className='studio-prompt-view';card.append(manual);}
                return card;
            });
            const total=rows.reduce((sum,row)=>sum+row.group.count,0);
            field('groupDrawingSummary').replaceChildren(element('h3',rows.length+' 组 · 共 '+total+' 张'),...detail);
            field('groupDrawingSummary').hidden=false;
            review={draftId:draft.id,revision:draft.revision,rows};controls();
            note('请核对各组采用的原文、楼层和张数。');
        }catch(error){note(error.message);}
    }
    async function confirm(){
        if(confirming||!review)return;
        confirming=true;controls();
        try{
            const before=review;
            const perform=async()=>{
                if(scope!==archiveScope(context())||draft.revision!==before.revision||store.read(scope)?.revision!==before.revision)
                    throw Error('分组草稿或聊天已改变，请重开后重新审阅。');
                const rows=before.rows,ids=new Set(rows.map(row=>row.group.id));
                const validate=()=>{
                    if(scope!==archiveScope(context())||draft.revision!==before.revision||store.read(scope)?.revision!==before.revision)
                        throw Error('分组草稿或聊天已改变，请重新审阅。');
                    const live=collectGroupedDrawings(context(),draft);
                    if(live.problems.length)throw Error(live.problems.join(' '));
                    if(live.rows.some((row,i)=>row.group.id!==rows[i]?.group.id||row.source.selectedText!==rows[i]?.source.selectedText))
                        throw Error('采用的原文已改变，请重新审阅分组。');
                };
                validate();
                await enqueue({scope,draftId:draft.id,rows,validate,freeze:()=>{
                    commit(draft.groups.map(group=>ids.has(group.id)?{...group,selected:false,frozen:true}:group));
                    render();
                }});
                note('已冻结 '+rows.length+' 组。请在待画清单审阅实际提示词。');
            };
            if(host.navigator?.locks?.request)await host.navigator.locks.request(storagePrefix+scope,perform);else await perform();
        }catch(error){clearReview();note(error.message);}
        finally{confirming=false;controls();}
    }
    function open(){
        if(confirming||busy()||view().open)return;
        const nextScope=archiveScope(context());
        draft=store.read(nextScope)??store.fresh();scope=nextScope;
        view().showModal();clearReview();note('');
        if(draft.groups.length)render();else add();
    }
    function switchDraft(target){
        if(confirming)return;
        try{
            if(scope!==archiveScope(context()))throw Error('聊天已切换，现有草稿保留。');
            draft=store.change(scope,draft,target);
            clearReview();note('已保存其它草稿。');if(draft.groups.length)render();else add();
        }catch(error){field('groupDrawingDraft').value=draft.id;note(error.message);}
    }
    function close(){if(view().open)view().close();}
    function invalidate(chatChanged=false){
        if(!view().open)return;
        if(chatChanged){close();return;}
        if(review){clearReview();note('回复或读取规则已变化。请重新核对选段。');}
        render();
    }
    function bind(){
        field('groupDrawingClose').onclick=()=>{if(!confirming)close();};
        field('groupDrawingAdd').onclick=add;
        field('groupDrawingNew').onclick=()=>switchDraft();
        field('groupDrawingDraft').onchange=event=>switchDraft(event.target.value);
        field('groupDrawingPreview').onclick=preview;
        field('groupDrawingCancelReview').onclick=()=>{clearReview();note('已保留各组，未冻结任务。');};
        field('groupDrawingConfirm').onclick=confirm;
        field('groupDrawingQueue').onclick=()=>{if(!confirming){close();openQueue();}};
        view().addEventListener('cancel',event=>{if(confirming)event.preventDefault();});
        view().addEventListener('close',()=>{++paintVersion;clearReview();});
    }
    return {bind,open,close,invalidate};
}
