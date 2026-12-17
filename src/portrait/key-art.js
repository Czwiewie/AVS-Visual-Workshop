import {materialFocus} from './material-focus.js';
// A poster's staging is independent of its rendering style. These choices describe
// placement and light only. They never add a prop, a costume, or an artist name.
export const KEY_ART = Object.freeze({
    auto:{label:'自动设计',hint:'根据景别和动作安排视觉重点。'},
    silhouette:{label:'角色立绘',hint:'先看人物轮廓，再看衣料层次和饰件。背景给头发和动作留出空间。',
        direction:'Let the figure own the frame. Frame the face against a quiet value mass. Pick one existing costume detail as the secondary accent, with a small gap separating the gesture from the torso. Keep bright contours selective.',
        layout:'Clear outer silhouette against quieter shapes, open gaps around the gesture',
        light:'Facial planes in soft light, restrained reflected color along fabric edges',
        tags:'clear silhouette, quiet backdrop, separated contours',lightTags:'soft face light, selective edge highlights'},
    motion:{label:'动态立绘',hint:'突出动作的来势和收势，利用发束与衣摆带出方向，保持眼睛和手势清晰。',
        direction:'Find one diagonal or arc in the actual pose. Echo it through the existing hair or loose garment edges with a slight lag. Keep the center of gravity plausible and give the gesture room. For a still pose use design lines rather than invented wind or an added action.',
        layout:'A single sweep through pose and costume lines, clear space ahead of the gesture',
        light:'Narrow edge light on the trailing contour, strongest contrast at the eyes',
        tags:'flowing diagonal composition, gesture clear of silhouette',lightTags:'selective rim light, high contrast at eyes'},
    place:{label:'场景主视觉',hint:'用已有前景、人物和远景拉开距离，让场景线条指向人物，避免景物压过脸和手。',
        direction:'Use only elements already in this setting to build depth. Offset the near edge, keep the figure distinct in the middle plane and simplify the distance. Point dominant scene lines toward the action. Tie the figure to the setting through a shared light or one plausible cast shadow.',
        layout:'Near and far shapes differ in scale, scene lines converge toward the figure',
        light:'Shared directional light, softer distant contrast and localized reflected color',
        tags:'layered scenery, leading lines toward subject',lightTags:'shared directional light, atmospheric depth'},
    plain:{label:'仅按要求编排',hint:'保留景别和你填写的要求，跳过额外的构图与布光建议。'}
});
export function keyArtMode(d){
    if(!d||d.manual||!d.composition||d.keyArt==='plain')return 'plain';
    if(d.keyArt&&d.keyArt!=='auto'&&Object.hasOwn(KEY_ART,d.keyArt))return d.keyArt;
    if(d.composition==='head')return 'silhouette';
    if(d.composition==='environment')return 'place';
    const s=[d.brief,d.fields?.pose].join(' ');
    if(/腾空|疾跑|奔跑|踏步|跃起|动态立绘|回旋|转身|迎风|飞舞|奔向|跳跃|飘动|跃过|\b(?:leap|running|midair|jumping|twirl|windblown)\b/i.test(s))return 'motion';
    return 'silhouette';
}
export function keyArtBrief(design){
    const view=({head:'头肩肖像，突出眼神与发束层次',half:'半身肖像，交代上身动作与手势',full:'全身立绘，发顶和鞋底均在画内',environment:'环境叙事，用人物的一处动作串联景物'})[design.composition];
    return view+'。保持档案人设和本次选定的造型，按角色气质设计姿势、表情和光线。画面中只出现她一人，不加文字。';
}
export function keyArtGuidance(design){
    const entry=KEY_ART[keyArtMode(design)];
    if(!entry.direction)return '';
    const crop=design.composition==='head'?'Only the face, hair and shoulder line participate in this design.':design.composition==='half'?
        'Keep elbows or hands inside the crop only when needed for the requested gesture.':
        design.composition==='environment'?'Let the figure stay recognizable at this distance.':
        'Keep hair tips and footwear inside the frame with a small margin. Leave clearance for the longest visible accessory.';
    return 'Compose a single character key visual. '+crop+' '+entry.direction+
        ' Derive specific layout and lighting phrases from these suggestions only where consistent with the brief, explicit fields, image references and selected style. '+
        'Give one visible material a characteristic light response where relevant: a narrow glint on a rigid bevel or a broad changing band across soft folds. Do not add inventory, type, logos, or visual effects to fill empty space. Never repeat these instructions as captions. ';
}
const append=(value,s)=>{
    if(value&&typeof value!=='string')return value;
    const words=(value||'').trim();
    if(!words)return s;
    if(words.length>125||/[\[\]{}<>]|::/.test(words)||words.toLowerCase().includes(s.toLowerCase()))return value;
    const combined=[words,s].join(', ');
    return combined.length<=250?combined:value;
};
// The second pass only fills gaps in a fresh response. Layout/lighting are
// ordinary visible, editable plan fields and never appended again on redraw.
export function stageKeyArt(fields,design,context={}){
    const mode=keyArtMode(design),entry=KEY_ART[mode];
    if(!entry.direction||context.referenceStyle||design.borrowedStyle)return fields;
    const refs=new Set(context.observations?.map(r=>r.type));
    if(refs.has('composite')||refs.has('style'))return fields;
    const tags=context.tags;
    const result={...fields};
    const head=design.composition==='head';
    const locked=design.promptOverrides||{};
    const layoutLocked=design.fields?.camera||refs.has('camera')||Object.hasOwn(locked,'layout');
    const lightLocked=design.fields?.lighting||refs.has('lighting')||Object.hasOwn(locked,'lighting');
    const template=context.template||'';
    if(!layoutLocked&&!/\b(?:composition|symmetry|silhouette|diagonal|layered|leading lines|negative space|frame within|isolated)\b|构图|居中|留白|对称/i.test([template,fields.layout].join(' '))){
        const layout=head?(tags?'clear hair contour, negative space beside gaze':'Open space in the gaze direction, clear hair and shoulder contour'):
            tags?entry.tags:entry.layout;
        result.layout=append(fields.layout,layout);
    }
    if(!lightLocked&&!context.artist&&!/\b(?:shadow|low[- ]key|flat|backlit|rim|diffuse|reflected|silhouette|monochrome|contrast|reflections?|glint)\b/i.test(fields.lighting||'')){
        const light=head?(tags?'soft facial planes, subtle eye highlights':'Soft planes across the cheeks, small eye highlights from the same source'):
            tags?entry.lightTags:entry.light;
        // Keep a supplied light direction intact, even in a very short response.
        const finish=materialFocus(fields,design,context);
        result.lighting=append(fields.lighting,finish||(fields.lighting?.trim()?(tags?'selective highlights':'Subtle highlights follow the existing light direction'):light));
    }
    return result;
}
