import {comicPageDecoration,COMIC_FOREGROUND_LIMITS,validComicForegroundBlob,validComicForegroundPixels} from './comic-page-layers.js';
import {pageGeometry} from './comic-layout.js';

const edges=[['left','左'],['top','上'],['right','右'],['bottom','下']];
const toCoordinates=rect=>rect?.map(value=>Number((value*1000).toPrecision(12))).join(', ')??'';

function readCoordinates(value,optional=false) {
    const text=value.trim();
    if(optional&&!text)return undefined;
    const numbers=text.split(/[,，\s]+/).filter(Boolean).map(Number);
    if(numbers.length!==4||!numbers.every(Number.isFinite))throw Error('请填写四个有效数字：左、上、宽、高。');
    return numbers.map(value=>value/1000);
}

export function mountComicLayerControls(host,{read,commit,busy,uniqueId,status}) {
    const {document,Option}=host;
    const root=document.createElement('details');root.className='studio-stack studio-comic-layer-controls';root.dataset.comicPageDecoration='';
    const title=document.createElement('summary');title.textContent='本页出血与跨格前景（可选）';
    const note=document.createElement('p');note.className='studio-note';
    note.textContent='出血区透明，可由前景覆盖。跨格图层在画格上方、独立叠字下方。脸部或重要区域尚未标记时，请核对预览。';
    const controls=[],bleedBox=document.createElement('div');bleedBox.className='studio-grid';
    const say=document.createElement('p');say.className='studio-note';say.dataset.comicForegroundStatus='';say.setAttribute('role','status');
    let selection='',active,working=false,report;

    function input(parent,caption,control){
        const label=document.createElement('label');label.textContent=caption;label.append(control);parent.append(label);
        control.dataset.lock='';controls.push(control);return control;
    }
    function button(parent,key,caption,action){
        const control=document.createElement('button');control.type='button';control.dataset[key]='';control.textContent=caption;controls.push(control);
        control.onclick=async()=>{
            if(working||busy())return;
            working=true;availability();
            try{await action();}catch(error){status(error.message,'warning');}
            finally{working=false;availability();}
        };
        parent.append(control);return control;
    }
    const bleedInputs=edges.map(([edge,label])=>{
        const field=document.createElement('input');Object.assign(field,{type:'number',min:0,max:COMIC_FOREGROUND_LIMITS.maxBleed,step:1,inputMode:'numeric'});
        field.dataset.comicBleed=edge;return input(bleedBox,label+'出血（px）',field);
    });
    const selector=document.createElement('select');selector.dataset.comicForegroundSelect='';
    const fields=document.createElement('div');fields.className='studio-grid';
    const frame=document.createElement('input');frame.dataset.comicForegroundFrame='';
    const crop=document.createElement('input');crop.dataset.comicForegroundCrop='';
    const fit=document.createElement('select');fit.dataset.comicForegroundFit='';fit.replaceChildren(new Option('保留完整前景','contain'),new Option('填满前景框','cover'));
    const add=document.createElement('input'),replace=document.createElement('input');
    for(const element of [add,replace]){element.type='file';element.accept='image/png,image/jpeg,image/webp';}
    add.dataset.comicForegroundUpload='';replace.dataset.comicForegroundReplace='';
    const commands=document.createElement('div');commands.className='studio-row';

    const decoration=state=>comicPageDecoration(state.record.pageDecorations?.[state.page],pageGeometry(state.record));
    const selectedLayer=state=>state&&decoration(state).layers.find(layer=>layer.id===selection);
    function availability(){
        const inactive=working||busy()||!active;
        for(const control of controls)control.disabled=inactive;
        const layers=active?decoration(active).layers:[],at=layers.findIndex(layer=>layer.id===selection);
        for(const control of [frame,crop,fit,replace,apply,remove])control.disabled=inactive||at<0;
        up.disabled=inactive||at<0||at===layers.length-1;
        down.disabled=inactive||at<=0;
        add.disabled=inactive||layers.length>=COMIC_FOREGROUND_LIMITS.maxLayers;
    }
    function updateStatus(){
        if(!active){say.textContent='请先打开漫画项目。';return;}
        const {layers}=decoration(active),messages=['第 '+(active.page+1)+' 页 · '+layers.length+' 个前景层'];
        const missing=report?.missingForeground??[];
        if(missing.length)messages.push('本地素材缺失或无法读取：'+layers.filter(layer=>missing.includes(layer.assetId)).map(layer=>layer.name||layer.assetId).join('、')+'。原项目已保留，可替换选中的素材。');
        for(const warning of report?.foregroundWarnings??[]){
            const name=layers.find(layer=>layer.id===warning.id)?.name||'前景';
            if(warning.facePanels.length||warning.protectedPanels.length)messages.push(name+' 已避开标记的脸部或保护区。');
            if(warning.letterPanels.length)messages.push(name+' 与叠字相交，独立文字仍显示在前景之上，请核对对比度。');
        }
        say.textContent=messages.join(' · ');
    }
    function sync(state){
        if(state?.record!==active?.record||state?.page!==active?.page)report=undefined;
        active=state;
        root.hidden=!state;
        const {layers,bleed}=state?decoration(state):comicPageDecoration();
        for(const [index,value] of bleed.entries())bleedInputs[index].value=String(value);
        if(!layers.some(layer=>layer.id===selection))selection=layers.at(-1)?.id??'';
        selector.replaceChildren(...(layers.length?layers.map((layer,index)=>new Option((index+1)+' · '+(layer.name||layer.id),layer.id)):[new Option('未添加前景','')]));
        selector.value=selection;
        const layer=selectedLayer(state);
        frame.value=toCoordinates(layer?.frame);crop.value=toCoordinates(layer?.crop);fit.value=layer?.fit??'contain';
        updateStatus();availability();
    }
    function change(action){
        const state=read(),current=decoration(state);
        return commit(state,action(current));
    }
    function editLayer(action){
        return change(value=>{
            const index=value.layers.findIndex(layer=>layer.id===selection);
            if(index<0)throw Error('请先选择一个前景图层。');
            action(value.layers,index);return value;
        });
    }
    async function imageFile(file,replacing){
        if(!file||working||busy())return;
        working=true;availability();
        try{
            const state=read(),value=decoration(state),existing=replacing?selectedLayer(state):null;
            if(replacing&&!existing)throw Error('请先选择缺图的图层。');
            if(!validComicForegroundBlob(file))throw Error('前景需要 PNG、JPG 或 WebP，原文件不超过 16 MiB。');
            const url=host.URL.createObjectURL(file),image=new host.Image();
            try{
                image.src=url;await image.decode();
                if(!validComicForegroundPixels(image.naturalWidth,image.naturalHeight))throw Error('前景图片不可超过 4096×4096 像素，且总像素不可超过 800 万。');
            }finally{host.URL.revokeObjectURL(url);}
            const assetId=uniqueId(),id=existing?.id??uniqueId(),name=file.name||'前景图';
            const layer={...(existing??{frame:[.1,.25,.8,.5],fit:'contain'}),id,assetId,name};
            if(existing)value.layers=value.layers.map(row=>row.id===existing.id?layer:row);
            else value.layers.push(layer);
            selection=id;
            await commit(state,value,[[assetId,file]]);
        }catch(error){status(error.message,'warning');}
        finally{working=false;availability();}
    }

    root.append(title,note,bleedBox);
    button(root,'comicBleedApply','应用本页出血',()=>change(value=>({...value,bleed:bleedInputs.map(control=>control.valueAsNumber)})));
    input(root,'添加本地跨格前景',add);input(root,'选中前景（从底到顶）',selector);
    input(fields,'前景框：左、上、宽、高（以裁切页 1000 为满宽/高）',frame);
    input(fields,'前景原图裁切：左、上、宽、高（0—1000，可留空）',crop);
    input(fields,'前景如何放入框内',fit);root.append(fields);
    const apply=button(commands,'comicForegroundApply','应用前景位置与裁切',()=>editLayer((rows,index)=>{
        rows[index]={...rows[index],frame:readCoordinates(frame.value),crop:readCoordinates(crop.value,true),fit:fit.value};
    }));
    const move=delta=>editLayer((rows,index)=>{
        const next=index+delta;
        if(next>=0&&next<rows.length)[rows[index],rows[next]]=[rows[next],rows[index]];
    });
    const up=button(commands,'comicForegroundUp','前移一层',()=>move(1)),down=button(commands,'comicForegroundDown','后移一层',()=>move(-1));
    const remove=button(commands,'comicForegroundRemove','移除本页选中层',()=>editLayer((rows,index)=>rows.splice(index,1)));
    root.append(commands);input(root,'替换选中层的原图',replace);root.append(say);
    selector.onchange=()=>{selection=selector.value;sync(active);};
    for(const [control,replacing] of [[add,false],[replace,true]])control.onchange=()=>{const file=control.files?.[0];control.value='';return imageFile(file,replacing);};
    sync();
    return {root,sync,availability,painted(state,result){
        if(active?.record!==state.record||active?.page!==state.page)return;
        report=result;updateStatus();
    }};
}
