import {comicSpec} from './comics.js';
import {comicContinuityPromptState} from './comic-continuity.js';

/** Build one actual image request from the currently reviewed, route-neutral storyboard. */
export function wholeComicPagePlan(record,page,{bakedText=false}={}) {
    const spec=comicSpec(record.layout,record.pages,record),first=page*spec.cells.length,
        panels=record.panels.slice(first,first+spec.cells.length);
    if(!panels.length)throw Error('这页没有可绘制的分镜。');
    const cast=new Map(),letters=[];
    const frames=panels.map((panel,index)=>{
        const rect=panel.frame??spec.cells[index];
        const scene=structuredClone(panel.scene),people=scene.characters??[];
        people.forEach(role=>{const key=role.archiveId||role.comicCastId||role.label||role.id;
            if(!cast.has(key))cast.set(key,{...role,id:'p'+(cast.size+1),outfit:'',pose:'',expression:'',gaze:'',side:'',depth:''});});
        for(const letter of panel.letters??[]){
            const at=letter.position??letter.preferredPosition??[record.readingDirection==='ltr'?50:600,50],speaker=people.find(p=>p.id===letter.speaker);
            letters.push({...letter,speaker:speaker?.label||letter.speaker,
                position:undefined,target:undefined,locked:false,sourcePanelId:panel.id,
                preferredPosition:[Math.round((rect[0]+rect[2]*at[0]/1000)*1000),Math.round((rect[1]+rect[3]*at[1]/1000)*1000)]});
        }
        const confirmedState=comicContinuityPromptState(panel);
        return {order:index+1,rect:rect.map(n=>Math.round(n*1000)),shape:panel.clipPolygon??'rectangle',
            beat:panel.beat??'',continuity:panel.continuity??'',scene,...(confirmedState&&{confirmedState}),
            ...(bakedText?{exactLettering:panel.letters??[]}:{letteringSpace:(panel.letters??[]).map(({type,speaker,text})=>({type,speaker,characterCount:Array.from(text).length}))})};
    });
    const instructions=[
        'Create ONE complete professionally composed ACGN manga PAGE, with all requested frames inside the same page image. This is a multi-frame narrative page, not one ordinary illustration.',
        `Reading direction: ${record.readingDirection==='ltr'?'left to right':'right to left'}, then top to bottom. Preserve the explicit numbered frame order and normalized frame rectangles (coordinates 0..1000).`,
        'Each frame is a different depicted instant. Keep named identities and recurring objects consistent across frames; the same named person appearing in several frames is intentional, not an extra person in one frame.',
        'Use clear panel borders, deliberate gutters, varied camera distances, coherent action progression and room around faces, hands and contacts. Complete every frame; do not collapse all actions into one scene.',
        bakedText?'Render ONLY the exact supplied dialogue and sound effects in their stated frame; retain the original language. Text will be baked into the image and cannot be independently edited.':'The artwork must contain NO rendered text, NO letters, NO speech balloons, and NO empty balloons. Reserve quiet visual space for the supplied text amounts; the app will compose editable lettering afterwards.',
        'Follow the selected art style. Stylized appealing anime proportions are welcome; joint connections, limb ownership, prop contact, perspective and spatial continuity must remain coherent.',
        'PAGE STORYBOARD:\n'+JSON.stringify({title:record.title,frames})
    ];
    return {id:'whole-page-'+page,wholePage:true,textBaked:bakedText,
        scene:{base:instructions.join('\n'),negative:bakedText?'unreadable text, wrong dialogue, duplicated panels, omitted frames':'text, letters, speech balloons, empty balloons, illegible symbols',
            shot:{framing:'one complete multi-frame manga page',camera:'varied per the ordered storyboard',layout:'exact numbered panel rectangles',focus:'page-level narrative readability',lighting:'consistent with each frame'},
            characters:[...cast.values()],interactions:[],userDirected:true,wholePage:true,textBaked:bakedText},
        letters,sourcePanels:panels.map(panel=>{const {imageId,previousImageId,generation,previousGeneration,letterAreas,previousLetterAreas,...design}=panel;return structuredClone(design);}),sourceLayout:structuredClone(spec.cells)};
}

export function assertWholePageConnection(connection) {
    const model=connection.imageModel??connection.model??'';
    if(connection.imageProtocol==='nai')throw Error('NovelAI请使用逐格绘制。整页生成可选择GPT图片模型，或已配置的自然语言ComfyUI整页工作流。');
    if(connection.imageProtocol==='comfy'){
        if(connection.comfyPromptMode==='tags')throw Error('整页漫画需要能读取自然语言分镜的ComfyUI工作流。请使用MOSS或其它已确认的整页工作流，并选择自然语言提示词。');
        return;
    }
    if(connection.imageProtocol!=='openai'||!/(?:gpt.*image|image.*gpt|chatgpt-image)/i.test(model))throw Error('本次整页路线仅接入GPT图片模型和自然语言ComfyUI工作流；其它模型可以继续逐格绘制。');
}
