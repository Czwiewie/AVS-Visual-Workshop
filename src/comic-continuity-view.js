import {COMIC_CONTINUITY_FIELDS,comicContinuityChanges,comicContinuityEvidence,comicContinuityRole,previousComicContinuity,recentComicProps} from './comic-continuity.js';

const evidenceLabel=value=>value?.kind==='reply-quote'?'第 '+value.index+' 楼 · 回复 '+(value.swipe+1):value?'用户设定':'';
const outfitKey=row=>JSON.stringify([row.id,row.revision,row.source?.versionId]);
function outfitChoices(panel,role,existing){
    const values=[role.outfit,existing?.outfit];
    for(const entry of panel.generation?.promptReview?.outfitReferences??[]){
        if(entry.characterId!==role.characterId||!entry.snapshot)continue;
        const revision=entry.snapshot.revision??entry.source?.revision??entry.source?.versionId??entry.source?.outfitVersion??entry.snapshot.version;
        values.push({characterId:entry.characterId,id:entry.id,name:entry.displayName,revision,source:entry.source,snapshot:entry.snapshot});
    }
    return [...new Map(values.filter(Boolean).map(row=>[outfitKey(row),row])).entries()];
}

export function openComicContinuityEditor({document,record,panel,sourceFor,sourceMatches,valid,adopt,uniqueId,track}){
    const saved=new Map((panel.continuityState?.roles??[]).map(row=>[row.characterId,row]));
    const roles=new Map([...saved].map(([id,row])=>[id,row.identity]));
    for(const row of record.creationIdentity?.roles??[])roles.set(row.characterId,row);
    if(!roles.size)throw Error('请先在“项目人物来源”中确认入画人物，再记录本格状态。');
    const make=(tag,text)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
    const button=(text,id)=>{const node=make('button',text);node.type='button';node.dataset[id]='';return node;};
    const label=(text,control)=>{const node=make('label',text);node.append(control);return node;};
    const option=(text,value)=>{const node=make('option',text);node.value=value;return node;};
    const modal=track(make('dialog'));
    modal.dataset.comicContinuity='';
    modal.className='studio-prompt-review';
    modal.setAttribute('aria-label','记录本格人物与状态');
    const header=make('header'),heading=make('div'),body=make('div'),footer=make('footer');
    body.className='studio-review-scroll studio-stack';
    const number=record.panels.indexOf(panel)+1,close=button('返回','continuityClose');
    heading.append(make('h2','第 '+number+' 格 · 人物与状态'),make('p','逐位核对状态。确认后保存到本格，并用于本格的生图审阅。'));
    header.append(heading,close);
    const roleSelect=make('select');
    roleSelect.dataset.continuityRole='';
    roleSelect.append(...[...roles.values()].map(role=>option(role.name+' · '+role.characterId,role.characterId)));
    const outfit=make('select');outfit.dataset.continuityOutfit='';
    const identityVersion=make('select');identityVersion.dataset.continuityIdentity='';
    const versionLabel=label('人物快照',identityVersion);
    const source=make('select');source.dataset.continuitySource='';
    const modeLabels={panel:'本格原楼层',current:'当前所选楼层',design:'用户设定'};
    const fields={};
    for(const [key,title] of Object.entries({...COMIC_CONTINUITY_FIELDS,quote:'正文证据原句或用户设定依据'})){
        const input=make(key==='quote'?'textarea':'input');
        input.dataset.continuityValue=key;input.maxLength=key==='quote'?600:300;
        if(key==='quote')input.rows=3;
        fields[key]={input,label:label(title,input)};
    }
    const sourceNote=make('p'), identityNote=make('p');
    sourceNote.className=identityNote.className='studio-note';
    const sources={panel:sourceFor('panel'),current:sourceFor('current')};
    for(const key of ['panel','current'])if(sources[key]?.index!=null)source.append(option(modeLabels[key]+' · 第 '+sources[key].index+' 楼',key));
    source.append(option(modeLabels.design,'design'));
    const propList=make('div');propList.className='studio-stack';
    const add=button('登记一件道具','continuityAddProp');
    const preview=button('预览本格变化','continuityPreview');
    const confirm=button('确认并保存本格状态','continuityConfirm');
    confirm.className='studio-primary';confirm.disabled=true;
    const status=make('p');status.setAttribute('role','status');
    const result=make('div');result.className='studio-stack';result.dataset.continuityDiff='';
    body.append(label('本格人物',roleSelect),versionLabel,identityNote,label('套装快照',outfit),...Object.keys(COMIC_CONTINUITY_FIELDS).map(key=>fields[key].label),
        label('状态依据来源',source),sourceNote,fields.quote.label,propList,add,status,result);
    footer.append(preview,confirm);modal.append(header,body,footer);
    let activeOutfits,activeProps,prior,draft,previewSource,rows=[],working=false;
    const resetPreview=()=>{draft=undefined;confirm.disabled=true;result.replaceChildren();status.textContent='';};
    const setSourceNote=()=>{
        if(source.value==='design')sourceNote.textContent='注明依据或本格设定，独立于酒馆正文保存。';
        else if(sources[source.value]?.index!=null)sourceNote.textContent='仅核对这版回复的可见选段。证据需在其中逐字且唯一出现。';
        else sourceNote.textContent='原楼层无法读取。已保存快照仍可预览，请另选可核对楼层或明确填为用户设定。';
    };
    const appendProp=(value={})=>{
        if(rows.length>=16)throw Error('每位人物每格最多登记16件道具。');
        const box=make('fieldset'),choose=make('select'),name=make('input'),position=make('input'),remove=button('移除此道具','continuityRemoveProp');
        choose.dataset.continuityProp='id';name.dataset.continuityProp='label';position.dataset.continuityProp='position';
        choose.append(option('新道具',''),...activeProps.map(item=>option(item.label+' · '+item.id,item.id)));
        if(value.id&&!activeProps.some(item=>item.id===value.id))choose.append(option(value.label+' · '+value.id,value.id));
        choose.value=value.id??'';name.value=value.label??'';position.value=value.position??'';
        name.maxLength=120;position.maxLength=300;
        choose.onchange=()=>{const previous=activeProps.find(item=>item.id===choose.value);name.value=previous?.label??'';position.value=previous?.position??'';resetPreview();};
        const row={choose,name,position};rows.push(row);
        remove.onclick=()=>{box.remove();rows=rows.filter(item=>item!==row);resetPreview();};
        box.append(label('道具编号',choose),label('道具名',name),label('位置或状态',position),remove);propList.append(box);
    };
    const currentIdentity=()=>identityVersion.value==='saved'?saved.get(roleSelect.value).identity:roles.get(roleSelect.value);
    function showIdentity(){
        const role=currentIdentity(),stored=saved.get(roleSelect.value);
        identityNote.textContent=[role.identity?.kind==='archive'?'正式档案快照':'工坊人物快照',
            role.identity?.revision!=null?'版本 '+role.identity.revision:'',
            role.source?.index!=null?'采用来源第 '+role.source.index+' 楼':'未绑定档案来源楼层'].filter(Boolean).join(' · ');
        activeOutfits=outfitChoices(panel,roles.get(roleSelect.value),stored);
        outfit.replaceChildren(option('本格未选套装',''),...activeOutfits.map(([id,row])=>option(row.name+' · '+row.id+' @ '+(row.source?.versionId??row.revision),id)));
        const selected=identityVersion.value==='saved'?stored?.outfit:role.outfit;
        outfit.value=selected?outfitKey(selected):'';
    }
    function showRole(){
        const stored=saved.get(roleSelect.value),role=roles.get(roleSelect.value);
        prior=previousComicContinuity(record,panel.id,role.characterId);
        const latest=record.creationIdentity?.roles?.some(row=>row.characterId===role.characterId);
        identityVersion.replaceChildren(...(stored?[option('保留本格已保存快照','saved')]:[]),...(latest||!stored?[option('采用当前项目确认的快照','project')]:[]));
        versionLabel.hidden=identityVersion.options.length<2;
        showIdentity();
        const evidence=stored?.evidence;
        for(const key of Object.keys(COMIC_CONTINUITY_FIELDS))fields[key].input.value=stored?.[key]??'';
        fields.quote.input.value=evidence?.quote??panel.scene?.sourceQuote??'';
        const matching=Object.entries(sources).find(([,item])=>item?.key===evidence?.sourceKey&&item?.index!=null)?.[0];
        source.querySelector('option[value="missing"]')?.remove();
        if(evidence?.kind==='reply-quote'&&!matching){
            source.append(option(evidenceLabel(evidence)+' · 原来源未取得','missing'));
            source.value='missing';
        }else source.value=evidence?.kind==='user-design'?'design':matching??(sources.panel?.index!=null?'panel':sources.current?.index!=null?'current':'design');
        setSourceNote();rows=[];propList.replaceChildren();
        activeProps=recentComicProps(record,panel.id);
        for(const prop of stored?.props??[])appendProp(prop);
        resetPreview();
        if(stored)status.textContent='已保存 · '+evidenceLabel(stored.evidence);
    }
    function verify(){
        if(!valid())throw Error('聊天、画格或项目已变化，请返回重新打开。');
        const selected=source.value==='design'?undefined:sources[source.value];
        if(source.value!=='design'&&(!selected||!sourceMatches(selected)))throw Error('原楼层或回复版本已变化，请重新选择可核对的来源。');
        return selected;
    }
    preview.onclick=()=>{
        try{
            previewSource=verify();
            const identity=currentIdentity();
            const row={characterId:identity.characterId,identity,outfit:activeOutfits.find(([id])=>id===outfit.value)?.[1],
                evidence:comicContinuityEvidence(source.value,fields.quote.input.value,previewSource),
                ...Object.fromEntries(Object.keys(COMIC_CONTINUITY_FIELDS).map(key=>[key,fields[key].input.value])),
                props:rows.map(item=>({id:item.choose.value||uniqueId(),label:item.name.value,position:item.position.value}))};
            draft=comicContinuityRole(row);
            const changes=comicContinuityChanges(prior?.role,draft);
            result.replaceChildren(make('strong',(prior?'与第 '+(prior.index+1)+' 格比对':'本人物的首次记录')+' · '+identity.name),
                make('p',evidenceLabel(draft.evidence)+' · '+draft.evidence.quote));
            if(changes.length){
                const list=make('ul');
                for(const change of changes)list.append(make('li',change.label+'：'+(change.before||'未登记')+' → '+(change.after||'未登记')));
                result.append(list);
            }else result.append(make('p','已登记状态没有变化。'));
            confirm.disabled=false;status.textContent='请核对证据和变化，然后确认。';
        }catch(error){resetPreview();status.textContent=error.message;}
    };
    confirm.onclick=async()=>{
        if(working||!draft)return;
        try{
            const selected=verify();if(selected!==previewSource)throw Error('采用来源已变化，请重新预览。');
            working=true;confirm.disabled=true;preview.disabled=true;
            await adopt(draft,()=>verify()===previewSource);
            modal.close();
        }catch(error){status.textContent=error.message;}
        finally{working=false;preview.disabled=false;confirm.disabled=!draft;}
    };
    add.onclick=()=>{try{appendProp();resetPreview();}catch(error){status.textContent=error.message;}};
    close.onclick=()=>{if(!working)modal.close();};
    modal.addEventListener('cancel',event=>{if(working)event.preventDefault();});
    roleSelect.onchange=showRole;identityVersion.onchange=()=>{resetPreview();showIdentity();};source.onchange=()=>{resetPreview();setSourceNote();};
    body.addEventListener('input',event=>{if(event.target!==roleSelect&&event.target!==source)resetPreview();});
    modal.addEventListener('close',()=>modal.remove(),{once:true});
    showRole();document.body.append(modal);modal.showModal();return modal;
}
