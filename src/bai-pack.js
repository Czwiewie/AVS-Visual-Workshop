import {naiRelayAddress,imageConnectionBindingKey} from './nai-relay.js';
import {arr,str,baseUrl,readBaiSource,contentId,baiTasks,baiChannels} from './bai-source.js';
import {qualityDefaults,negativeDefaults,builtInPrompt} from './bai-defaults.js';
import {frame,baiComfy,buildBaiWorkflow} from './bai-comfy.js';
import {artistEditorEntry} from './artist-editor-state.js';
import {readRecipe} from './recipes.js';
import {createGenerationCategories,captureGenerationCategory,selectGenerationCategory} from './generation-categories.js';
import {applyComfyProfile,COMFY_PROFILE_LIMIT} from './comfy-profiles.js';
const official='https://image.novelai.net',model5='nai-diffusion-5-full',model45='nai-diffusion-4-5-full';
const manual={version:1,mode:'manual'};
const trimmed=(v,d='')=>str(v).trim()||d;
const byId=(a,id)=>arr(a).find(e=>e.id===id);
const append=(current,list)=>{
    const ids=new Set(arr(current).map(e=>e.id));
    return [...arr(current),...list.filter(e=>!ids.has(e.id)&&ids.add(e.id))];
};
function planData(p,nai,legacy,artistId,index){
    const model=trimmed(p.model,model5);
    if(!Object.hasOwn(qualityDefaults,model))throw Error('未知型号 '+model);
    const v5=model.startsWith('nai-diffusion-5-'),medium=model.endsWith('-medium'),family=v5?model5:model45;
    const epId=p.endpointId||(legacy?p.activeEndpointId||'':'nep_official');
    const endpoint=byId(nai.endpoints,epId);
    const base=epId==='nep_official'?official:baseUrl(legacy?endpoint?.url||nai.url||(!epId?official:''):endpoint?.url).replace(/\/ai\/generate-image$/,'');
    if(!base)throw Error('未找到对应的接入点 '+epId);
    const orientationLock=p.orientationLock||'auto';
    const sizes={orientationLock,portraitSize:p.portraitSize||p.resolution||'832×1216',landscapeSize:p.landscapeSize||'1216×832'};
    const schedule=p.noiseSchedule||'karras';
    if(!['native','karras','exponential','polyexponential'].includes(schedule))throw Error('未知噪声调度 '+schedule);
    let sampler=medium?'k_euler_ancestral':p.sampler||'k_euler';
    if(sampler==='ddim_v3'&&v5)sampler='k_euler_ancestral';
    const draw={...frame(sizes),steps:medium?14:Number(p.steps??28),scale:Number(p.scale??p.cfgScale??5.5),
        rescale:medium?0:Number(p.cfgRescale??p.rescale??0),sampler:sampler==='ddim_v3'?'k_euler':sampler};
    const seed=Number(p.seed??0);
    const plan={sourceId:p.id||'plan-'+index,name:trimmed(p.name,'方案 '+(index+1)),artistId,model,family,base,epId,draw,sampler,seed,schedule,
        sizes,tag:v5?'naiV5':'nai',variety:p.varietyBoost!==false,normalize:p.normalizeRefStrength!==false,natural:p.naturalLanguage!==false,
        vibeIds:arr(p.vibeIds),precise:p.usePreciseRefs!==false,medium};
    return {...plan,id:'bbp-'+contentId(plan)};
}
function bind(artist,plan,wide=false){
    const model=plan?.model||model5;
    const qualityText=artist.quality.trim()?artist.quality:qualityDefaults[model];
    const negative=plan?.medium?negativeDefaults[model]:artist.negative.trim()?artist.negative:negativeDefaults[model];
    const draw=plan?{...plan.draw,...frame(plan.sizes,wide)}:undefined;
    const options=plan?{model:plan.family,draw,naiAdvanced:{noiseSchedule:plan.family===model5||plan.schedule==='native'?'karras':plan.schedule},
        seed:plan.seed,useSeed:plan.seed>0,useCount:false}:{};
    const entry=artistEditorEntry({name:artist.name.slice(0,70),positive:artist.prompt.trim()?artist.prompt:'{{scene}}, '+qualityText,negative,
        importedRecipe:{version:1,naiSource:true,source:{kind:'file',label:'柏宝绘 · '+(plan?.name??artist.name).slice(0,150),producer:'ST-BaiBai-Image'},
        qualityText:artist.prompt.trim()?qualityText:'',quality:{qualityToggle:true,ucPreset:3},...options}});
    return {...entry,id:artist.id};
}
function recipeFor(plan,entry){
    const {draw,naiAdvanced,quality,qualityText}=entry.importedRecipe;
    const native=plan.base===official;
    const recipe=readRecipe({name:plan.name,route:native?'nai-official':'nai-compatible',model:native?plan.family:plan.model,
        config:{format:plan.family,draw:{...draw,seed:plan.seed,quality:true},naiAdvanced,naiAdjustment:manual,naiImportedQuality:quality,naiImportedQualityText:qualityText}});
    return {...recipe,id:plan.id,baiPlan:plan.id};
}
export function inspectBai(input){
    const s=readBaiSource(input),id='bb-'+contentId(s),warnings=[],nai=s.nai??{};
    const modern=!!arr(nai.plans).length;
    const rawPlans=modern?[...nai.plans]:[];
    const nativeRecipes=[];
    for(const row of arr(s.recipes??nai.recipes)){
        if(row?.route){try{nativeRecipes.push({...readRecipe(row),id:'bbx-'+contentId(row)});}catch(e){warnings.push('额外配方仅归档 · '+e.message);}}
        else if(row&&typeof row==='object')rawPlans.push({...row.parameters,...row.draw,...row});
    }
    const rows=[...arr(nai.artistPresets)];
    if(!modern&&!rawPlans.length&&(nai.activeArtistId||nai.model||nai.url||nai.steps))rawPlans.push({...nai,id:'legacy',name:'原出图设置',artistId:nai.activeArtistId??rows[0]?.id,vibeIds:nai.vibeIds??arr(nai.vibes).filter(v=>v.enabled).map(v=>v.id)});
    if(rawPlans.some(p=>p.artistId==='bi_default')&&!byId(rows,'bi_default'))rows.push({id:'bi_default',name:'默认画师串',prompt:builtInPrompt});
    if(rawPlans.some(p=>!p.artistId))rows.push({id:'',name:'无附加画师词',prompt:''});
    const artists=[],plans=[],entries=[],recipes=[...nativeRecipes];
    for(const [i,row] of rows.entries()){
        const sourceId=row.id??'artist-'+i,name=trimmed(row.name,'画师 '+(i+1));
        const a={sourceId,name,prompt:str(row.prompt??row.positive),quality:str(row.quality??row.qualityTags)||(modern?'':str(nai.qualityTags)),
            negative:str(row.negative??row.negativePrompt)||(modern?'':[nai.undesiredContent,nai.negativePrompt].filter(Boolean).join(', '))};
        if(sourceId&&!a.prompt.trim()&&!a.quality.trim()&&!a.negative.trim()){warnings.push(name+' 为空白草稿，已归档');continue;}
        artists.push({...a,id:'bba-'+contentId(a)});
        const params=row.parameters??row.params??row.boundParams??row.recipe;
        if(params&&typeof params==='object')rawPlans.push({name, ...params,...params.draw,artistId:sourceId});
    }
    for(const [i,p] of rawPlans.entries()){
        const a=artists.find(a=>a.sourceId===(p.artistId??''));
        if(!a){warnings.push((p.name||'方案')+' 缺少画师 '+p.artistId+'，未擅自替换');continue;}
        try{
            const plan=planData(p,nai,p.id==='legacy',a.id,i);
            const entry=bind(a,plan);bind(a,plan,true);
            recipes.push(recipeFor(plan,entry));plans.push(plan);
            if(plan.medium&&a.negative.trim())warnings.push(plan.name+' 使用 Medium 固定负面词，原词保存在来源设置中');
        }catch(e){warnings.push((p.name||'方案')+' 仅归档 · '+e.message);}
    }
    const active=plans.find(p=>p.sourceId===nai.activePlanId)??(!nai.activePlanId?plans[0]:undefined);
    if(nai.activePlanId&&!active)warnings.push('原选中方案不可用，请手动选取方案');
    for(const a of artists){
        try{entries.push(bind(a,active?.artistId===a.id?active:plans.find(p=>p.artistId===a.id)));}
        catch(e){warnings.push(a.name+' 仅归档 · '+e.message);}
    }
    const workflows=baiComfy(s.comfyui,warnings),tasks=baiTasks(s),channels=baiChannels(s);
    const comfy=workflows.find(w=>w.sourceId===s.comfyui?.activeWorkflowId)??workflows[0];
    const defaultId=(s.defaultBackend==='comfyui'?comfy?.id:active?.id)??active?.id??(!plans.length&&!nai.activePlanId?comfy?.id:'');
    if(s.assignments?.tagGen&&!channels.some(c=>c.id===s.assignments.tagGen))warnings.push('原提示词渠道已不存在，保留本机连接');
    if(!s.autoTag?.prompts?.naiV5Spec&&!s.autoTag?.prompts?.naiV5Thinking&&plans.length&&!tasks.length)warnings.push('来源未保存自定义提示词规范，使用工坊现有任务预设');
    const pack={version:1,id,source:s,assets:[]};
    if(!entries.length&&!recipes.length&&!workflows.length&&!tasks.length&&!channels.length&&!arr(nai.endpoints).length&&!warnings.length)throw Error('柏宝绘设置里没有可识别的内容。');
    if(s.defaultBackend==='webui')warnings.push('旧版 WebUI 参数仅归档');
    return {id,pack,artists,entries,plans,recipes,workflows,tasks,channels,defaultId,warnings};
}
const cache=new WeakMap();
export function baiBanks(settings){
    return arr(settings.baiPacks).map(pack=>{
        if(!cache.has(pack))cache.set(pack,{...inspectBai(pack.source),id:pack.id,pack});
        return cache.get(pack);
    });
}
export function validateBaiPacks(packs){
    return arr(packs).map(p=>{
        if(p?.version!==1||!/^bb-[a-z0-9]+-[a-z0-9]+$/.test(p.id))throw Error('柏宝绘迁移记录版本无效。');
        const {pack}=inspectBai(p.source);
        return {...pack,id:p.id,assets:arr(p.assets).map(a=>({id:str(a.id),imageId:str(a.imageId),type:str(a.type),model:str(a.model)}))};
    });
}
export function mergeBai(current,bank){
    const next={...current,artistStrings:append(current.artistStrings,bank.entries),expertRecipes:append(current.expertRecipes,bank.recipes),
        baiPacks:append(current.baiPacks,[bank.pack]),automaticDrawing:{prepare:false,generate:false}};
    for(const key of ['artistStrings','expertRecipes','baiPacks'])if(next[key].length>2000)throw Error('合并后超出工坊备份 2000 条上限，请分批整理后再导入。');
    const prefs={...current.baiPreferred};
    for(const p of bank.plans)if(!prefs[p.artistId]||p.id===bank.defaultId&&!current.baiPreferred?.[p.artistId])prefs[p.artistId]=p.id;
    next.baiPreferred=prefs;
    if(bank.workflows.length){
        const profiles=append(current.comfyProfiles,bank.workflows.map(w=>w.profile));
        if(profiles.length>COMFY_PROFILE_LIMIT)throw Error('合并后超过 '+COMFY_PROFILE_LIMIT+' 套 ComfyUI 工作流，请先清理旧条目。');
        next.comfyProfiles=profiles;
    }
    return next;
}

export function useBaiTask(settings,bank,taskId,target){
    const item=byId(bank.tasks,taskId);
    if(!item||!['illustration','comic','poster','style'].includes(target))throw Error('请先选择任务和预设。');
    return {...settings,taskPresets:{...settings.taskPresets,[target]:item.text},baiTaskMap:{...settings.baiTaskMap,[target]:item.id}};
}
export function useBaiChannel(settings,bank,channelId){
    const row=byId(bank.channels,channelId);
    if(!row)return settings;
    if(row.id!=='main'&&(!row.url||!trimmed(row.model)))throw Error('提示词渠道缺少地址或模型，请选择保留本机连接。');
    const named=row.pref?.mode==='named-preset';
    return {...settings,baiChannel:{bank:bank.id,id:row.id},...(row.id==='main'?{}:{visionBase:row.url,visionModel:row.model}),
        visionPresetName:named?str(row.pref?.presetName):'',useVisionPreset:named&&!!row.pref.presetName};
}
// Applying an imported native endpoint should retain its original request
// format. Keep explicit non-native leaves and previously chosen AVS modes.
function importedRoute(current,base,model){
    const previous={otherProtocol:'nai',otherReferenceBinding:null};
    const existing=current.generationCategories?.categories?.nai?.relay;
    if(existing?.otherBase===base && existing.otherProtocol==='nai')return previous;
    if(current.otherBase===base && current.otherProtocol==='nai')return previous;
    if(/\/(?:images(?:\/(?:generations|edits))?|generate-image-stream)\/*$/.test(base))return previous;
    const key=imageConnectionBindingKey(base,model);
    return {otherProtocol:'openai',otherReferenceBinding:key?{key,mode:'nai-native-full'}:null};
}
function setCategory(next,category,fields){
    const sel=selectGenerationCategory(captureGenerationCategory(createGenerationCategories(next),category,fields),category);
    return {...next,...fields,...sel.fields,generationCategories:sel.state};
}
export function useBaiPlan(current,bank,id,{wide=false,tasks=false,refs=false}={}){
    let next={...current};
    const p=byId(bank.plans,id),w=byId(bank.workflows,id);
    if(!p&&!w)throw Error('出图方案已变更，请重新选择。');
    if(p){
        const artist=byId(bank.artists,p.artistId),existing=byId(next.artistStrings,p.artistId);
        if(!existing)throw Error('该方案绑定的画师已被删除，请重新导入。');
        const entry=bind(artist,p,wide),recipe=entry.importedRecipe,draw={...recipe.draw,seed:p.seed||'',quality:true,count:1};
        // Retain edits made in AVS. Model-dependent defaults belong only to this plan.
        const author=existing.importedRecipe?.source?.producer==='ST-BaiBai-Image';
        if(!author)throw Error('该画师已另行编辑，请重新导入原配方或另存编辑版。');
        if(artist.prompt.trim())entry.positive=existing.positive;
        if(!p.medium&&existing.negative!==artist.negative&&!Object.values(negativeDefaults).includes(existing.negative))entry.negative=existing.negative;
        next.artistStrings=next.artistStrings.map(item=>item.id===entry.id?entry:item);
        const route=p.base===official?{imageProvider:'official',naiBase:official}:
            {imageProvider:'other',otherBase:p.base,...importedRoute(current,p.base,p.model),otherModel:p.model,naiReferenceRelayBase:''};
        next=setCategory(next,'nai',{...route,naiModel:p.family,draw,applyStyle:true,selectedStyle:''});
        next.artistByProtocol={...next.artistByProtocol,nai:entry.id};
        next.naiAdvancedByModel={...next.naiAdvancedByModel,[p.family]:{...recipe.naiAdvanced}};
        next.naiAdvanced=recipe.naiAdvanced;next.naiAdjustment={...manual};
        next.naiImportedQuality=recipe.quality;next.naiImportedQualityText=recipe.qualityText;
        next.baiPreferred={...next.baiPreferred,[entry.id]:id};
    }else{
        const source=arr(bank.pack.source.comfyui.workflows).find(x=>x.id===w.sourceId)??bank.pack.source.comfyui;
        if(!w.url&&!next.comfyBase)throw Error('请先填写 ComfyUI 地址。');
        next=setCategory(next,'comfy',{imageProvider:'comfy',comfyBase:w.url||next.comfyBase,applyStyle:false,selectedStyle:''});
        const graph=buildBaiWorkflow(source,wide);
        next.comfyProfiles=arr(current.comfyProfiles).map(v=>v.id===id?{...v,workflow:graph}:v);
        applyComfyProfile(next,id);
        next.artistByProtocol={...next.artistByProtocol,comfy:''};
    }
    next.baiActive={bank:bank.id,id,wide,refs:!!refs,tasks:!!tasks};
    if(tasks){
        const item=(p?bank.tasks.find(t=>t.tag==='naiV5'):undefined)??bank.tasks.find(t=>t.tag===(p||w).tag)??bank.tasks.find(t=>t.tag===(p?'nai':'comfy'))??bank.tasks.find(t=>t.tag==='common');
        if(item)next=useBaiTask(next,bank,item.id,w?.kind==='comic'?'comic':'illustration');
        for(const t of bank.tasks.filter(t=>['illustration','poster','comic','style'].includes(t.tag)))next=useBaiTask(next,bank,t.id,t.target);

    }
    return next;
}
export function baiChoice(settings,artistId){
    if(!artistId)return;
    const banks=baiBanks(settings);
    const preferred=settings.baiPreferred?.[artistId];
    for(const b of banks){
        const p=b.plans.find(row=>row.artistId===artistId&&row.id===preferred);
        if(p)return [b,p];
    }
    for(const b of banks){
        const p=b.plans.find(row=>row.artistId===artistId&&row.id===b.defaultId)??b.plans.find(row=>row.artistId===artistId);
        if(p)return [b,p];
    }
}
const sameEndpoint=(connection,p)=>{const a=baseUrl(connection.imageBase);return a===p.base||p.base!==official&&a===naiRelayAddress(p.base,'native');};
export function baiRuntime(connection,settings){
    if(!settings.baiPacks?.length)return connection;
    const banks=baiBanks(settings),active=settings.baiActive;
    const bank=byId(banks,active?.bank),basePlan=byId(bank?.plans,active?.id);
    const override=bank&&active?.route?byId(baiRoutes(bank),active.route):null;
    const p=basePlan&&override?.kind==='nai'?{...basePlan,base:override.url,epId:override.sourceId}:basePlan;
    if(p&&connection.imageProtocol==='nai'&&connection.artistString?.id===p.artistId&&connection.artistString?.importedRecipe?.enabled!==false
        &&connection.naiModel===p.family&&sameEndpoint(connection,p)
        &&(connection.imageProvider==='official'?p.base===official:connection.imageModel===p.model)){
        const src=byId(bank.artists,p.artistId);
        connection.baiPlan={...p,bank:bank.id,refs:!override&&active.refs===true,
            autoNegative:!!src&&!src.negative.trim(),autoCanvas:p.sizes.orientationLock==='auto'};
    }
    const prefs=baiPreferences(settings);
    if(prefs){
        if(settings.baiPreferences.prefs===true)connection.baiStripTags=arr(prefs.excludes?.customStripTags);
        connection.baiJPEG=settings.baiPreferences.jpeg===true&&prefs.storage?.saveAsJpeg===true;
    }
    if(bank&&active?.tasks){
        const auto=bank.pack.source.autoTag;
        connection.baiGuidance={natural:p?.natural===true,min:auto?.minImages,max:auto?.maxImages};
    }
    const c=byId(byId(banks,settings.baiChannel?.bank)?.channels,settings.baiChannel?.id);
    if(c&&(c.id==='main'||c.url===baseUrl(connection.visionBase)&&c.model===connection.visionModel)){
        const exclude=arr(c.excludeParams),sampling={};
        for(const [k,v] of [['temperature',c.temperature],['max_tokens',c.maxTokens],['reasoning_effort',c.reasoningEffort]]){
            if(!exclude.includes(k)&&(Number.isFinite(v)||k==='reasoning_effort'&&v&&!['default','auto'].includes(v)))sampling[k]=v;
        }
        connection.baiVision={sampling,exclude:exclude.filter(v=>['temperature','max_tokens','top_p','frequency_penalty','presence_penalty','reasoning_effort','stream'].includes(v)),
            useCurrent:c.pref?.mode==='current-preset',main:c.id==='main',timeout:Number(c.timeoutSec)||0,stream:c.stream===true};
    }
    return connection;
}
export function finishBaiBody(body,connection,style){
    const p=connection.baiPlan;
    if(!p||style?.artist?.id!==p.artistId||!sameEndpoint(connection,p)||connection.naiModel!==p.family||style.artist.importedRecipe?.enabled===false)return body;
    const v=body.parameters;
    body.model=p.model;
    v.normalize_reference_strength_multiple=p.normalize;
    v.skip_cfg_above_sigma=p.family===model45&&p.variety?58*Math.sqrt(v.width*v.height/1011712):null;
    if((p.schedule==='native'||p.family===model5)&&v.noise_schedule==='karras')v.noise_schedule=p.schedule;
    if(p.sampler==='ddim_v3'&&v.sampler==='k_euler')v.sampler=p.sampler;
    if(p.medium){
        v.negative_prompt=negativeDefaults[p.model];v.v4_negative_prompt.caption.base_caption=v.negative_prompt;
        for(const c of v.characterPrompts)c.uc='';
        for(const c of v.v4_negative_prompt.caption.char_captions)c.char_caption='';
        Object.assign(v,{steps:14,sampler:'k_euler_ancestral',cfg_rescale:0});
    }
    if(p.refs&&connection.baiRefs)Object.assign(v,connection.baiRefs);
    return body;
}
export function baiDescription(p){
    if(!p)return '';
    if(!p.draw)return 'ComfyUI · '+p.name+' · '+(p.url||'未指定服务器');
    return [p.name,p.model.replace('nai-diffusion-','NAI ').replace('4-5','4.5').replace('-full',' Full').replace('-curated',' Curated').replace('-medium',' Medium'),p.sizes.orientationLock==='landscape'?p.sizes.landscapeSize:p.sizes.portraitSize,
        p.sampler,p.schedule,p.draw.steps+' 步','CFG '+p.draw.scale,'重缩放 '+p.draw.rescale,'种子 '+(p.seed||'随机'),p.base].join(' · ');
}

// The source library and the currently used preferences are independent.
export function baiPreferences(settings){
    if(!settings.baiPreferences?.bank)return;
    const b=byId(baiBanks(settings),settings.baiPreferences.bank);
    return b?.pack.source;
}
export function baiAutomaticAllowed(settings,context){
    const b=baiPreferences(settings);
    if(!b||settings.baiPreferences.prefs!==true)return true;
    const excluded=arr(b.excludes?.excludedChars),name=context?.characters?.[context.characterId]?.name||context?.name2;
    return !excluded.includes(name)&&b.autoTag?.enabled!==false&&b.autoTag?.maxImages!==0;
}
export function stripBaiSections(text,tags){
    if(!tags?.length||typeof text!=='string')return text;
    let result=text;
    for(const tag of tags){
        if(typeof tag!=='string'||!/^[-\w\u3400-\u9fff:.]{1,90}$/.test(tag))continue;
        const open='<'+tag+'>',end='</'+tag+'>';
        let i=0,out='';
        while(true){
            const at=result.indexOf(open,i);if(at<0)break;
            const close=result.indexOf(end,at+open.length);if(close<0)break;
            out+=result.slice(i,at);i=close+end.length;
        }
        result=out+result.slice(i);
    }
    return result;
}
export async function baiGalleryBlob(host,blob,connection){
    if(!connection.baiJPEG||!blob?.type?.startsWith('image/')||blob.type==='image/jpeg')return blob;
    let bmp;
    try{
        bmp=await host.createImageBitmap(blob);
        const canvas=host.document.createElement('canvas');
        canvas.width=bmp.width;canvas.height=bmp.height;
        const ctx=canvas.getContext('2d',{alpha:false});
        ctx.fillStyle='#fff';ctx.fillRect(0,0,bmp.width,bmp.height);ctx.drawImage(bmp,0,0);
        const jpeg=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.9));
        return jpeg?.size?jpeg:blob;
    }catch{return blob;}finally{bmp?.close?.();}
}

// A route override is deliberately local to the active plan. Changing a destination clears attachment approval.
export function baiRoutes(bank){
    const source=bank.pack.source;
    return [...arr(source.nai?.endpoints).map((r,i)=>({kind:'nai',id:'n'+i,sourceId:r.id,
        name:'NAI · '+(r.name||r.id||'接入点'),url:r.id==='nep_official'?official:baseUrl(r.url).replace(/\/ai\/generate-image$/,'')})),
        ...arr(source.comfyui?.servers).map((r,i)=>({kind:'comfy',id:'c'+i,sourceId:r.id,name:'ComfyUI · '+(r.name||r.id||'服务器'),url:baseUrl(r.url)}))].filter(r=>r.url);
}
export function useBaiRoute(current,bank,key){
    const r=byId(baiRoutes(bank),key);
    if(!r)throw Error('请选择有效的接入点。');
    const active=current.baiActive,match=active?.bank===bank.id;
    if(r.kind==='comfy'){
        const w=match&&byId(bank.workflows,active.id)||bank.workflows.find(w=>w.id===bank.defaultId)||bank.workflows[0];
        let next=w?useBaiPlan(current,{...bank,workflows:bank.workflows.map(v=>v.id===w.id?{...v,url:r.url}:v)},w.id,{tasks:!!active?.tasks,wide:!!active?.wide}):
            setCategory({...current,baiActive:null},'comfy',{imageProvider:'comfy'});
        return {...next,comfyBase:r.url,...(w?{baiActive:{...next.baiActive,route:key}}:{})};
    }
    const p=match&&byId(bank.plans,active.id)||byId(bank.plans,bank.defaultId)||bank.plans[0];
    if(p){
        const next=useBaiPlan(current,{...bank,plans:bank.plans.map(v=>v.id===p.id?{...v,base:r.url,epId:r.sourceId}:v)},p.id,
            {tasks:!!active?.tasks,wide:!!active?.wide,refs:false});
        return {...next,baiActive:{...next.baiActive,route:key}};
    }
    const model=current.naiModel||model5;
    return setCategory({...current,baiActive:null},'nai',r.url===official?{imageProvider:'official',naiBase:official,naiModel:model}:
        {imageProvider:'other',...importedRoute(current,r.url,model),otherBase:r.url,naiModel:model,otherModel:model,naiReferenceRelayBase:''});
}
