import {artistPrompt,referenceStylePrompt,DEFAULT_ART_TARGET} from './anime-art.js';

/** A page is a sequence of separate moments, never one crowded splash illustration. */
export function compileWholePagePrompt(plan,style,protocol,{separateNegative=false}={}){
    if(!plan?.wholePage||typeof plan.base!=='string'||!plan.base.trim())throw Error('整页漫画缺少可用的页面分镜。');
    if(protocol==='nai'||protocol==='comfy-tags')throw Error('整页漫画需要自然语言分镜接口。NovelAI请使用逐格绘制。');
    if(style?.artist)return artistPrompt(plan,style.artist,protocol,separateNegative);
    if(style?.reference)return referenceStylePrompt(plan,style,protocol,separateNegative);
    const cast=(plan.characters??[]).map((role,index)=>'Recurring character '+(role.label||role.archiveId||index+1)+': '+role.positive+(role.negative?' Avoid for this identity: '+role.negative:''));
    const textRule=plan.textBaked?'Render only exact dialogue explicitly assigned to a frame. Exclude unrequested text, logos and watermarks.':'Do not render lettering or balloons; the app adds editable text layers after generation.';
    const exclusions=[plan.negative,'disconnected limbs, confused character ownership, unintended prop intersections, collapsed panel order, omitted frames'].filter(Boolean).join(', ');
    return {base:[
        'Create a complete hand-drawn 2D ACGN manga page. Use '+DEFAULT_ART_TARGET+' as a benchmark for deliberate character drawing and art finish, while following the page-specific color treatment and selected manga style.',
        'The numbered storyboard controls the page layout, panel cameras, cast in each frame, action progression and current state. Repeated identities across panels are intentional. Do not replace this page with a centered character poster, force every panel into one framing, or merge different instants.',
        plan.base,...cast,textRule,!separateNegative&&exclusions?'Page exclusions: '+exclusions:''
    ].filter(Boolean).join('\n\n'),negative:separateNegative?exclusions:'',characters:[]};
}
