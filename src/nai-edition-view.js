import {editionSettings} from './nai-edition.js';
import {lessonLibrary,lessons} from './comic/lessons.js';
export function attachEdition({field,settings,save,run,raster,learnLayout,confirm,status,uniqueId}){
    const names={filter:'editionFilter',canvas:'editionCanvas',max:'editionLimit',zoom:'editionZoom',relayPages:'editionRelay'};
    const list=field('lessonPick'),file=field('lessonFile'),send=field('lessonSend'),remove=field('lessonRemove');
    function paint(){
        const library=lessonLibrary(settings().comicLessons);
        const options=lessons(library);
        list.replaceChildren();
        for(const item of [{id:'auto',name:'自动匹配剧情'},{id:'off',name:'关闭技法参考'},...options]){
            const o=list.ownerDocument.createElement('option');
            o.value=item.id;o.textContent=(item.id.startsWith('user-')?'已学 · ':'')+item.name;list.append(o);
        }
        list.value=library.choice;
        remove.hidden=!list.value.startsWith('user-');
        const l=options.find(o=>o.id===list.value);
        field('lessonText').textContent=l?[l.technique,l.sound].join(' '):list.value==='auto'?'自动导演按正文挑选最多两种技法。页数与版式跟随情节。':'只根据正文和角色档案设计分镜。';
    }
    function refresh(){
        const v=editionSettings(settings().naiStudio);
        for(const [key,n] of Object.entries(names))field(n)[typeof v[key]==='boolean'?'checked':'value']=v[key];
        file.value='';send.hidden=true;field('lessonFileName').textContent='';
        paint();
    }
    for(const [key,n] of Object.entries(names))field(n).onchange=()=>{
        const v=editionSettings(settings().naiStudio),el=field(n);
        if(key==='max'&&(!el.validity.valid||el.value==='')){
            el.value=v.max;status('请填写 0 到 128 的整数。','warning');return;
        }
        v[key]=key==='max'?Number(el.value):typeof v[key]==='boolean'?el.checked:el.value;
        settings().naiStudio=editionSettings(v);save();
    };
    list.onchange=()=>{settings().comicLessons={...lessonLibrary(settings().comicLessons),choice:list.value};paint();save();};
    remove.onclick=async()=>{
        const id=list.value;
        if(!id.startsWith('user-')||!await confirm('删除当前所学技法？',{title:'分镜技法',accept:'删除',danger:true}))return;
        const {custom}=lessonLibrary(settings().comicLessons);
        settings().comicLessons={choice:'auto',custom:custom.filter(o=>o.id!==id)};paint();save();
    };
    field('lessonChoose').onclick=()=>file.click();
    file.onchange=()=>{
        const f=file.files?.[0];
        field('lessonFileName').textContent=f?.name||'';
        send.hidden=!f;
    };
    send.onclick=()=>run(async signal=>{
        const f=file.files?.[0];
        if(!f||!/^image\/(png|jpeg|webp)$/i.test(f.type)||f.size>16*1024*1024)throw Error('选择不超过 16 MB 的 PNG、JPEG 或 WebP 截图。');
        const config=Object.fromEntries(['visionModel','visionBase','visionKey'].map(k=>[k,field(k).value.trim()]));
        if(!config.visionModel||!config.visionKey)throw Error('请先在设置中配置可读图的提示词模型。');
        const l=lessonLibrary(settings().comicLessons);
        if(l.custom.length>=24)throw Error('已存满 24 条，请先删除一条已学技法。');
        const image=await raster(f,2048);signal.throwIfAborted();
        const result=await learnLayout(config,image,signal);signal.throwIfAborted();
        const id='user-'+uniqueId().replace(/[^a-z0-9-]/ig,'').slice(-64);
        settings().comicLessons={choice:id,custom:[{id,...result},...l.custom]};
        save();refresh();status('已学会「'+result.name+'」，下次自动分镜时参考。');
    });
    refresh();
    return {refresh};
}
