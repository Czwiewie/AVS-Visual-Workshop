import {surfaceCues,surfaceTags} from './figure-surfaces.js';
import {frameCues,paintFinish} from './default-rendering.js';
import {compileArtistTemplate,artistNotation} from './artist-template.js';
import {REFERENCE_TECHNIQUE_FIELDS,REFERENCE_NAI_TAG_FIELDS,REFERENCE_SIGNATURE_FIELDS} from './style-analysis.js';
import {transformSceneStructure} from './scene-structure.js';
export {REFERENCE_TECHNIQUE_FIELDS,REFERENCE_NAI_TAG_FIELDS,REFERENCE_SIGNATURE_FIELDS} from './style-analysis.js';

const LEGACY_TAGS = '2d anime illustration, azur lane style, anime game key visual, fine tapered lineart, layered cel shading, painted fabric highlights, graphic hair highlights';
const PREVIOUS_ANIME_TAGS = [
    '2d anime illustration', 'azur lane style', 'polished anime game key visual', 'clear character silhouette',
    'fine tapered lineart', 'colored inner outlines', 'layered cel shading', 'soft painted color transitions',
    'detailed anime eyes', 'layered hair locks', 'graphic hair highlights', 'painted textile folds',
    'controlled material highlights', 'readable hands'
];
const PREVIOUS_BASE_TAGS = [
    '2d anime illustration', 'azur lane style', 'polished anime game key visual',
    'fine tapered lineart', 'colored inner lineart', 'clean silhouette', 'layered cel shading',
    'selective soft gradients'
];
const PREVIOUS_CHARACTER_TAGS = [
    'detailed anime eyes', 'layered hair locks', 'graphic hair highlights', 'painted textile folds',
    'distinct material highlights'
];
const PREVIOUS_SPLASH_TAGS = [
    '2d anime illustration', 'azur lane style', 'polished anime game character splash art',
    'fine tapered lineart', 'colored inner lineart', 'clear silhouette',
    'layered cel shading', 'soft painted color transitions', 'colored reflected light'
];
const PREVIOUS_SPLASH_CHARACTER_TAGS = [
    'detailed anime eyes', 'layered hair locks', 'graphic hair highlights',
    'painted fabric folds', 'fine costume details', 'distinct material highlights', 'readable hands'
];
const ARCHIVE_182_TAGS = [
    '2d anime illustration', 'azur lane style', 'polished anime game character splash art',
    'fine tapered lineart', 'colored inner lineart', 'clear silhouette', 'layered cel shading',
    'clean broad shadow shapes', 'soft painted color transitions', 'selective edge highlights'
];
const ARCHIVE_182_FACE = [
    'expressive anime eyes', 'tapered upper lashes', 'simplified drawn nose and mouth',
    'layered hair locks', 'broken bands of hair highlights', 'soft skin shading'
];
// The style title is a rendering cue only. Keep all cast facts in the scene.
const ARCHIVE_183_TAGS = [
    '2d anime illustration', 'wuthering waves style', 'fine tapered lineart',
    'colored inner lineart', 'angular cel shadows', 'soft painted color transitions',
    'selective edge highlights', 'coherent reflected light'
];
const SETTING_TAGS = ['2d anime illustration','hand-painted environment','fine tapered lineart',
    'layered cel shading','soft painted color transitions','atmospheric depth'];
const ARCHIVE_183_FACE = [
    'expressive anime eyes','tapered upper lashes','broken lower eyelid lines',
    'shaded upper irises','luminous lower iris crescents','soft matte skin',
    'warm skin halftones','layered hair locks','segmented hair highlights'
];
const ANIME_TAGS = [
    '2d anime illustration','azur lane style','fine tapered lineart','tinted inner contours',
    'layered cel shading','soft painted color transitions','local reflected color','selective edge highlights'
];
const ARCHIVE_184_FACE = [
    'expressive anime eyes','tapered upper lashes','layered iris gradients','small catchlights',
    'grouped hair locks','broken bands of hair highlights','luminous skin shading',
    'warm skin halftones','soft reflected light on skin'
];
// Stable order is also used when stripping a complete saved workshop prefix.
const EYE_TAGS=['expressive anime eyes','tapered upper lashes','layered iris gradients','small catchlights'];
const ARCHIVE_186_FORM=['layered tapered hair locks','shadow pockets between locks','staggered hair highlights','fine tapering ends',
    'rounded skin volumes','warm skin halftones','soft reflected light on skin','soft skin sheen','weighty curved drapery',
    'soft skin transitions','localized skin contact shadows','light touch shading'];
const HAIR_TAGS=['full rounded hair volume','dense layered hair masses','broad overlapping locks','deep overlap shadows in hair','staggered hair highlights'];
const SKIN_TAGS=['smooth luminous anime skin','warm skin halftones','soft reflected light on skin'];
const ARCHIVE_187_FORM=['satin skin sheen','curved skin highlights'];
const CEL_TAGS=['flat local colors','clean cel shadow shapes'];
const GLOW_TAGS=['translucent rosy skin shading','soft pink halftones','localized oily skin sheen','broken skin highlights'];
const EDGE_TAGS=['localized skin contact shadows','light touch shading'];
const FORM_TAGS=[...EYE_TAGS,...ARCHIVE_186_FORM,...CEL_TAGS,...HAIR_TAGS,...SKIN_TAGS,...GLOW_TAGS,...ARCHIVE_187_FORM,...EDGE_TAGS];
const DISTANT_TAGS=['distinct figure silhouettes','grouped hair masses'];
const HIDDEN_TAGS=['layered hair locks','broken bands of hair highlights','silhouette accents'];
const DETAIL_TAGS=['clear overlapping contours'];
const CONDITIONAL_TAGS=['readable hands','painted fabric folds','attached accessories','foot contact shadows'];
const PREVIOUS_FINISH_TAGS = [
    'expressive anime eyes', 'simplified drawn nose and mouth', 'layered hair locks', 'graphic hair highlights',
    'light peach skin halftones', 'small painted skin highlights', 'painted fabric folds',
    'fine directional fabric weave', 'material-specific painted highlights', 'readable hands'
];
const TEXTILE_FINISH_TAGS = [
    [/\b(?:jacquard|brocade|damask|woven (?:motifs?|patterns?))\b|提花|暗纹|织锦|织花/iu, 'tone-on-tone woven motifs'],
    [/\b(?:embroidery|embroidered|needlework|embroideries)\b|刺绣|绣线|绣纹/iu, 'fine embroidery stitches'],
    [/\b(?:sheer|gauze|chiffon|organza|tulle|voile)\b|薄纱|披纱|轻纱|纱袖|雪纺/iu, 'sheer weave following folds'],
    [/\b(?:silk|silken|silks)\b|丝绸|真丝|蚕丝|灵丝|丝绢/iu, 'fine tightly woven silk']
];
// R1.8.3 replay only. Current prose and tags use the shared surface table.
const MATERIAL_TAGS = [
    [/\b(?:pleated|pleats?)\b|百褶|压褶/iu,'alternating pleat shadows'],
    [/\b(?:satin|charmeuse|silk|silken)\b|缎面|绸缎|丝绸|真丝|灵丝/iu,'tapered satin highlights'],
    [/\b(?:linen|cotton|canvas|wool|denim)\b|亚麻|棉布|帆布|牛仔布|羊毛/iu,'broad matte fabric planes'],
    [/\b(?:metal|brass|bronze|silver|gold)(?:[- ]\w+){0,2}[- ](?:trim|studs?|earrings?|buckles?|ornaments?|clasps?|brooch|chains?|pendants?|fasteners?|buttons?|hairclips?|rings?)\b|金属|[金银铜](?:色|质|制)?(?:扣|耳|簪|链|饰|发夹|边|环|镯|冠)/iu,'metal bevel glints'],
    [/\b(?:jewels?|gemstones?|faceted|diamonds?|rubies|sapphires?|emeralds?)\b|宝石|钻石|镶钻/iu,'faceted jewel highlights']
];
const DEFAULT_FOCUS_TAG = 'character focal point';
const ANIME_EXCLUSIONS = [
    '3d render', 'cgi', 'photorealistic', 'live action', 'realistic face', 'realistic skin texture', 'skin pores',
    'waxy skin', 'plastic skin', 'doll-like face', 'plastic figurine rendering',
    'uniform highlights across unrelated materials',
    'flat vector art', 'thick uniform outlines',
    'muddy shading', 'uniform detail density', 'extra limbs', 'fused fingers', 'floating accessories'
];
export const DEFAULT_ART_TARGET = 'contemporary 2D anime game character illustration with fine contours, layered cel shadows and soft reflected color';
export const DEFAULT_ART_LABEL = '默认画风 ·《碧蓝航线》近年女角色立绘';
// Recognize complete historical wrappers. An explicit source title in a scene remains a fact.
const PREVIOUS_ART_DIRECTIONS = [
    'Create one original hand-drawn 2D anime game character illustration. For the figures only, use the linework and shading of Wuthering Waves 2D Resonator illustrations.',
    'Create one original hand-drawn 2D anime game character illustration. Give it the layered finish of a contemporary mobile game splash illustration.',
    'Create one original hand-drawn 2D anime illustration that meets the visual standard of contemporary Azur Lane female character splash art (2023 onward).',
    'Create one hand-drawn 2D anime scene in the painted environment style of contemporary Azur Lane illustrations (2023 onward).',
    'Create one original, hand-drawn 2D anime illustration with the visual finish of contemporary Azur Lane female character splash art.',
    'Create one original hand-drawn 2D anime illustration with the art finish of contemporary Azur Lane character key art.'
];
const ART_DIRECTION = 'Create one original hand-drawn 2D anime game character illustration. Use the luminous painted finish of Azur Lane character splash art (2023 onward) for the figures only.';
// Only the six Other-model adapters use this treatment. ComfyUI prose
// and the separate NovelAI/ComfyUI tag compiler retain their existing style.
const OTHER_PROTOCOLS = new Set(['openai','gemini','grok','qwen','seedream','minimax']);
const SPLASH_DIRECTION = 'Create one original hand-drawn 2D anime game character illustration. Use the luminous painted finish of Azur Lane character splash art (2024 onward) for the figures only.';
const LANDSCAPE_DIRECTION = 'Create one original hand-painted 2D anime environment illustration.';
// Name only a recognized compiler prefix. Do not relabel historical gallery entries.
export function compiledDefaultArtLabel(prompt){
    if(typeof prompt==='string'){
        if(prompt.startsWith(SPLASH_DIRECTION)||prompt.startsWith(ART_DIRECTION)||prompt.startsWith(ANIME_TAGS.join(', ')))return DEFAULT_ART_LABEL;
        if(prompt.startsWith(LANDSCAPE_DIRECTION)||prompt.startsWith(SETTING_TAGS.join(', ')))return '默认画风 · 场景';
    }
    return '默认画风';
}
const ART_PRIORITY = 'Apply the style to the drawing only. Preserve identity, cut, proportions, colors, pose, framing and setting. Match the listed ornaments exactly in count, location and fastening.';
const DEFAULT_FOCUS_PROSE = 'Keep peak contrast on the face and key action.';
const DIRECTED_FOCUS_PROSE = 'Concentrate detail and contrast on the specified visual focus. Preserve stated exclusions.';
const SCENE_FOCUS = {
    action:{tag:'action focal point',prose:'Concentrate detail and contrast on the planned action, body orientation and key contact points. Keep the necessary supporting surfaces, object parts and surrounding space readable at the planned scale.'},
    environment:{tag:'environment focal point',prose:'Concentrate detail and contrast on the planned environment, its spatial layers, structural boundaries and visible clearances. Keep any people at their planned relative scale and retain the stated room or landscape extent.'},
    object:{tag:'object focal point',prose:'Concentrate detail and contrast on the named focal object, its structure, material, attachments and key contact points. Keep any people and surrounding setting at the planned relative scale.'},
    balanced:{tag:'balanced scene composition',prose:'Distribute detail and contrast according to the planned relationships between people, objects and setting. Keep the important action and the necessary environmental structure readable together.'}
};
function sceneFocus(plan, tagMode = false) {
    if (plan.userDirected) return tagMode ? '' : DIRECTED_FOCUS_PROSE;
    const focus = SCENE_FOCUS[plan.sceneStructure?.intent] ??
        (!plan.sceneStructure && plan.interactions?.length && !tagMode ? SCENE_FOCUS.action : null);
    if (focus) return tagMode ? focus.tag : focus.prose;
    return plan.characters.length ? tagMode ? DEFAULT_FOCUS_TAG : DEFAULT_FOCUS_PROSE : '';
}
const DRAWING_FINISH = 'Draw fine tapered outlines with lighter colored inner lines. Shape volume with broad cel shadows, crisp overlap edges and soft painted color transitions. Place small sharp highlights against deep local shadows. Tint reflected light with nearby colors.';
const FIGURE_FINISH = 'Draw fine tapered outlines that stay visible through the light. Use flat local colors with one broad, clean-edged shadow and a small second tone at overlaps. Limit soft painted color transitions within cel shadows to selected edges. Use the same light direction across materials. Avoid sculpted 3D shading, all-over gradients and continuous rim light.';
// Only shorten workshop-authored art direction. The original scene, roles,
// individual finish constraints and user instructions are always carried in full.
const SPLASH_FINISH = 'Draw fine tapered outlines and tinted inner lines. Set flat local colors under one broad clean-edged shadow. Deepen overlaps. Use soft painted color transitions within cel shadows only at selected turns. Use the same light direction across materials, tinting reflected light locally. Avoid sculpted 3D shading and continuous rim light.';
const QWEN_FINISH = 'Draw fine tapered outlines, flat local colors, broad cel shadows and small overlap shadows. Keep soft painted color transitions within cel shadows sparse. One light direction. No CG gradients.';
const QWEN_PRIORITY = 'Style only. Keep identity, pose, framing, colors, costume and exact ornament placement, count and mounting.';
const ENVIRONMENT_FINISH = 'Arrange foreground, midground and background by overlap, decreasing contrast into depth. Carry the design through light and surface texture. Leave unmarked surfaces plain.';
const ART_EXCLUSIONS = 'Exclude live-action photography, CGI, plastic skin, added lettering and watermarks.';
const PROVIDER_FINISH = {
    openai:'Paint the stated lens effects with edge softness.',
    gemini:'Keep the same line weight hierarchy across layers.',
    grok:'Keep the planned depth order clear at overlaps.'
};
const REFERENCE_LABEL = 'Optional reference accents: ';
const NAI_REFERENCE_WEIGHT = '0.75::';
export const ARTIST_NAME_LIMIT = 70;
export const ARTIST_PROMPT_LIMIT = 8000;
export const ARTIST_SCENE_SLOT = '{{scene}}';
export const ARTIST_NEGATIVE_SLOT = '{{negative}}';

export function readArtistString(input) {
    const name = typeof input?.name==='string' ? input.name.trim() : '';
    const positive = typeof input?.positive==='string' ? artistNotation(input.positive) : '';
    const negative = typeof input?.negative==='string' ? artistNotation(input.negative) : '';
    if (!name || !positive.replaceAll(ARTIST_SCENE_SLOT,'').trim()) throw Error('请填写画师串名称和正面词。');
    for(const [label,field,value,limit] of [['名称','artistName',name,ARTIST_NAME_LIMIT],['正面词','artistPositive',positive,ARTIST_PROMPT_LIMIT],['负面词','artistNegative',negative,ARTIST_PROMPT_LIMIT]]) {
        if(value.length>limit)throw Object.assign(Error('画师串'+label+'有 '+value.length+' 个字符，最多 '+limit+' 个。'),{field});
    }
    return {name,positive,negative};
}

export function artistPromptTemplates(artist) {
    const {positive,negative}=readArtistString(artist);
    return artist.mode==='adaptive' ? compileArtistTemplate(artist) : {positive,negative};
}
const CONFLICTING_MEDIUM = /\b(?:photo[ -]?realism|photo[ -]?realistic|hyper[ -]?realism|hyper[ -]?realistic|live[ -]?action|3d[ -]?(?:render\w*|cg|model\w*|animation|style)|cgi|octane(?: render)?|unreal engine|subsurface scattering|skin pores|realistic (?:face|facial (?:features|anatomy)|skin(?: texture| shaders?)?)|plastic figurine (?:style|rendering)|dslr|western comic style|pixel art|flat vector(?: art)?|watercolou?r (?:painting|style))\b|写实\s*3d|三维渲染|真人摄影|真人写实|照片级写实|写实(?:人脸|五官|肤质)|真人(?:五官|皮肤)|皮肤毛孔|像素画风|欧美漫画风|扁平矢量风/gi;
const OPPOSING_EXCLUSION = /^(?:2d|anime(?: style| illustration| face| facial features| eyes)?|2d anime illustration|azur lane(?: style)?|wuthering waves style|(?:fine tapered )?line ?art|(?:layered )?cel shad(?:ing|ows)|hand[ -]drawn (?:art|illustration|rendering)|stylized facial features|二次元(?:脸|五官|画风)?|赛璐璐(?:阴影)?|细线稿)$/i;

const PALETTES = [
    [/\b(?:teal|jade|turquoise|cyan)\b|青绿|青蓝|蓝绿/i, 'muted teal accents'],
    [/\b(?:blue|indigo|navy)\b|冷蓝|靛蓝|深蓝/i, 'cool blue accents'],
    [/\b(?:crimson|burgundy|warm red|red palette)\b|暖红|酒红|绯红/i, 'muted warm red accents'],
    [/\b(?:violet|lavender|purple)\b|紫调|薰衣草紫/i, 'muted violet accents'],
    [/\b(?:gold|golden|amber)\b|金色|琥珀/i, 'restrained golden accents']
];
const LIGHT_ACCENTS = [
    [/\b(?:cool|blue)\b.*\b(?:rim|edge)\b|冷色轮廓光/i, 'subtle cool rim light'],
    [/\b(?:warm|golden|amber)\b.*\b(?:rim|edge|glow|light)\b|暖光|暖色轮廓光/i, 'subtle warm accent light'],
    [/\b(?:soft backlight|soft ambient light|diffuse light)\b|柔和逆光|柔和环境光/i, 'soft secondary light']
];

function referenceAccents(style) {
    return [[PALETTES, style?.color], [LIGHT_ACCENTS, style?.light]].flatMap(([choices, value]) => {
        const match = typeof value === 'string' && choices.find(([pattern]) => pattern.test(value));
        return match ? [match[1]] : [];
    });
}

function savedAccents(value = '') {
    const choices = value.split(', ');
    return [PALETTES,LIGHT_ACCENTS].map(group => group.find(([,phrase]) => choices.includes(phrase))?.[1]).filter(Boolean);
}

function mediumTag(tag) {
    return tag.trim().replace(/^(?:[+-]?\d+(?:\.\d+)?::|[\[{])+|(?:::|[\]}])+$/g,'').trim();
}

function mediumFragments(value) {
    const fragments = [];
    let start = 0, depth = 0, emphasized = false;
    for (let i = 0; i < value.length; i++) {
        const char = value[i];
        if (char === '\\') { i++; continue; }
        if (char === ':' && value[i+1] === ':' &&
            (emphasized || /(?:^|[\s(\[{])[-+]?\d+(?:\.\d+)?$/.test(value.slice(start,i)))) {
            emphasized = !emphasized;
            i++;
            continue;
        }
        if (emphasized) continue;
        if ('([{'.includes(char)) depth++;
        if (')]}'.includes(char)) depth = Math.max(0,depth-1);
        if (!depth && ',，;；\n'.includes(char)) {
            fragments.push(value.slice(start,i),char);
            start = i+1;
        }
    }
    fragments.push(value.slice(start));
    return fragments;
}

const generatedStyleTag = /^(?:artist\s*[:：]|(?:art|illustration|drawn|painted|rendered)\s+by\b|(?:art\s+)?style\s*[:：]|(?:in|drawn in|painted in|rendered in)\s+.*\bstyle\b|画师\s*[:：]|(?:画风|风格)\s*[:：])/iu;
const generatedMediumTag = /^(?:(?:best|high|low|worst) quality|masterpiece|(?:layered )?cel shading|(?:anime|anime game|manga|watercolou?r(?: painting)?|oil painting|photorealistic|3d render|cgi|pixel art)(?: style| illustration)?|azur lane style|wuthering waves style|胶片摄影|写实风格|水彩画|像素画风)[.!。]?$/iu;

// These phrases are generated by the workshop's own default-style layer.
// They can survive in old compiled drafts or planner output, but must not
// compete with a newly selected reference or an immutable artist template.
// Physical weave detail is deliberately kept: it can be a garment fact.
const WORKSHOP_RENDERING_TAGS = new Set([
    ...LEGACY_TAGS.split(', '), ...PREVIOUS_ANIME_TAGS, ...PREVIOUS_BASE_TAGS,
    ...PREVIOUS_CHARACTER_TAGS, ...PREVIOUS_SPLASH_TAGS, ...PREVIOUS_SPLASH_CHARACTER_TAGS,
    ...ARCHIVE_182_TAGS, ...ARCHIVE_182_FACE, ...ARCHIVE_183_TAGS, ...ARCHIVE_183_FACE, ...surfaceTags,
    ...ANIME_TAGS, ...SETTING_TAGS, ...ARCHIVE_184_FACE, ...FORM_TAGS, ...MATERIAL_TAGS.map(row=>row[1])
].filter(tag=>!['fine directional fabric weave','fine tightly woven silk','tone-on-tone woven motifs','fine embroidery stitches','sheer weave following folds','clear silhouette','clean silhouette','clear character silhouette','readable hands'].includes(tag)).map(tag=>tag.toLowerCase()));
function isWorkshopRenderingTag(tag) {
    return WORKSHOP_RENDERING_TAGS.has(tag.replace(/[.!。]$/u,'').toLowerCase());
}
function stripWorkshopRendering(value) {
    if (typeof value!=='string') return value;
    return mediumFragments(value).map((part,index)=>index%2 || !isWorkshopRenderingTag(mediumTag(part)) ? part : '')
        .join('').replace(/(?:\s*[,，;；]\s*){2,}/g,', ').replace(/^[\s,，;；]+|[\s,，;；]+$/g,'');
}
function selectedStyleScene(plan) {
    if (!plan || typeof plan!=='object') return plan;
    const fields=(entry,keys)=>!entry || typeof entry!=='object' ? entry : {...entry,
        ...Object.fromEntries(keys.filter(key=>typeof entry[key]==='string').map(key=>[key,stripWorkshopRendering(entry[key])]))};
    return {...fields(plan,['base']),
        shot:fields(plan.shot,['framing','camera','layout','focus','lighting']),
        ...(plan.sceneStructure && {sceneStructure:transformSceneStructure(plan.sceneStructure,stripWorkshopRendering)}),
        characters:Array.isArray(plan.characters)?plan.characters.map(role=>
            fields(role,['positive','outfit','pose','expression','gaze'])):plan.characters,
        interactions:Array.isArray(plan.interactions)?plan.interactions.map(relation=>
            fields(relation,['action','response','object','contact'])):plan.interactions};
}
// Clean structured scene text before it is expanded into labelled sentences.
// Keep the selected reference/artist source itself outside this cleanup.
export const cleanSelectedStyleScene = selectedStyleScene;

function stripArtistOverrides(value) {
    if (typeof value !== 'string') return value;
    return mediumFragments(value).map((part,index)=>{
        if (index%2) return part;
        const tag=mediumTag(part);
        if (generatedStyleTag.test(tag) || generatedMediumTag.test(tag) || isWorkshopRenderingTag(tag)) return '';
        return part.replace(/\s+(?:in the style of|rendered in the style of)\s+.*$/iu,'')
            .replace(/{{(?:scene|negative)}}|::|[{}]/g,'');
    }).join('').replace(/(?:\s*[,，;；]\s*){2,}/g,', ').replace(/^[\s,，;；]+|[\s,，;；]+$/g,'');
}

function stripArtistFields(entry,keys,fix=stripArtistOverrides) {
    if (!entry || typeof entry !== 'object') return entry;
    return {...entry,...Object.fromEntries(keys.filter(key=>typeof entry[key]==='string')
        .map(key=>[key,fix(entry[key])]))};
}

export function filterArtistPlannerScene(plan,normalize) {
    const fix=typeof normalize==='function'?v=>stripArtistOverrides(normalize(v)):stripArtistOverrides;
    const fields=(item,keys)=>stripArtistFields(item,keys,fix);
    if (!plan || typeof plan !== 'object') return plan;
    return {...fields(plan,['base','negative']),
        shot:fields(plan.shot,['framing','camera','layout','focus','lighting']),
        ...(plan.sceneStructure && {sceneStructure:transformSceneStructure(plan.sceneStructure,fix)}),
        characters:Array.isArray(plan.characters) ? plan.characters.map(role=>
            fields(role,['positive','negative','outfit','pose','expression','gaze'])) : plan.characters,
        interactions:Array.isArray(plan.interactions) ? plan.interactions.map(relation=>
            fields(relation,['action','response','object','contact'])) : plan.interactions};
}

const RENDER_TECHNIQUE = /\b(?:ray[ -]?trac(?:ed|ing)|physically based render(?:ing)?|pbr(?: (?:material|texture)s?)?|realistic portrait photograph)\b|物理渲染|写实建模/gi;
const PRODUCT_PHOTOGRAPHY = /\b(?:(?:commercial|studio) (?:product|beauty|fashion) photography(?: lighting)?|product (?:photo|photography|render) lighting|product photography)\b|(?:商品|商业)摄影(?:级)?(?:光影|布光)?/gi;
const OPTICAL_CUES = /\b(?:\d{2,3}\s*mm\s+(?:(?:prime|portrait|camera)\s+)?lens|f\s*\/\s*\d+(?:\.\d+)?|photographic bokeh|film grain)\b/gi;
const FIGURE_SUBJECT = /\b(?:\d+(?:girls?|boys?)|woman|women|man|men|girl|boy|people|portrait of)\b|女子|少女|少年|人物立绘|角色海报|女性|男性|女人|男人|女孩|男孩|女角色|男子|人像|全身立绘|单人立绘|半身立绘/iu;
const EMPTY_SCENE = /(?:^|,\s*)(?:(?:an?|the) )?(?:empty|unoccupied)\b|\b(?:no|without) (?:visible )?(?:people|figures|humans|characters)\b|空镜|无人(?:的|场景|庭院|街道|房间)|无人物|没有人物|纯风景/iu;

function cleanScene(text = '', preserveOpticalCues = false) {
    return mediumFragments(text).map((fragment,index) => {
        if (index % 2) return fragment;
        let value = fragment.replace(PRODUCT_PHOTOGRAPHY,'controlled painted reflections')
            .replace(CONFLICTING_MEDIUM,'').replace(RENDER_TECHNIQUE,'');
        if (!preserveOpticalCues) value = value.replace(OPTICAL_CUES,'');
        if (value !== fragment) value = value.replace(/[ \t]{2,}/g,' ').trim();
        const tag = mediumTag(value);
        if (!tag || /^(?:3d|photograph|photography|写实|3d风格|by\s+[^,]+|artist\s*[:：].*|作画风格\s*[:：].*)$/i.test(tag)) return '';
        return value;
    }).join('').replace(/(?:\s*[,，;；]\s*){2,}/g,', ').replace(/^[\s,，;；]+|[\s,，;；]+$/g,'');
}

function artTags(values) {
    return [...new Set(values.flatMap(value => mediumFragments(value || '').filter((_,index) => index % 2 === 0))
        .map(tag => tag.trim()).filter(Boolean))].join(', ');
}

function approvedNegative(value = '') {
    const tags = mediumFragments(value).filter((_,index) => index % 2 === 0);
    return tags.map(tag => tag.trim()).filter(tag => tag && !OPPOSING_EXCLUSION.test(mediumTag(tag))).join(', ');
}

function visibleSubject(role,index,preserveOpticalCues = false) {
    const positive = cleanScene(role.positive,preserveOpticalCues);
    if (!positive) throw Error('第 ' + (index+1) + ' 个人物分栏缺少可画的人物描述。');
    return positive;
}

function unpackArtPlan(plan) {
    const tagPrefix = [
        ...[SETTING_TAGS,ARCHIVE_183_TAGS,
            ...[ARCHIVE_183_FACE,DISTANT_TAGS,HIDDEN_TAGS,DETAIL_TAGS].map(tags=>[...ARCHIVE_183_TAGS,...tags]),
            ARCHIVE_182_TAGS,[...ARCHIVE_182_TAGS,...ARCHIVE_182_FACE],
            ...[DISTANT_TAGS,HIDDEN_TAGS,DETAIL_TAGS,PREVIOUS_FINISH_TAGS].map(tags=>[...ARCHIVE_182_TAGS,...tags]),
            ANIME_TAGS,[...ANIME_TAGS,...ARCHIVE_184_FACE],
            [...ANIME_TAGS,...DISTANT_TAGS],[...ANIME_TAGS,DISTANT_TAGS[0]],[...ANIME_TAGS,...HIDDEN_TAGS],[...ANIME_TAGS,...DETAIL_TAGS],PREVIOUS_BASE_TAGS,
            [...PREVIOUS_BASE_TAGS,...PREVIOUS_CHARACTER_TAGS],PREVIOUS_ANIME_TAGS,
            PREVIOUS_SPLASH_TAGS,[...PREVIOUS_SPLASH_TAGS,...PREVIOUS_SPLASH_CHARACTER_TAGS]]
            .flatMap(tags=>[DEFAULT_FOCUS_TAG,...Object.values(SCENE_FOCUS).map(focus=>focus.tag),'']
                .map(focus=>[...tags,...(focus?[focus]:[])].join(', '))),LEGACY_TAGS
    ].sort((a,b)=>b.length-a.length)
        .find(prefix => plan.base?.startsWith(prefix + ', '));
    if (tagPrefix) {
        const priorExclusions = ANIME_EXCLUSIONS.join(', ')
            .replace('plastic figurine rendering, uniform highlights across unrelated materials',
                'plastic figurine, metallic fabric sheen');
        const defaultPrefix=[ANIME_EXCLUSIONS.join(', '),priorExclusions].find(value=>
            plan.negative===value || plan.negative?.startsWith(value+', '));
        // Only a complete, recognized default wrapper authorizes removing its
        // exclusion prefix. Identical individual user/style exclusions survive.
        const negative=defaultPrefix ? plan.negative.slice(defaultPrefix.length).replace(/^, /,'') : plan.negative;
        plan = {...plan,negative};
        let base = plan.base.slice(tagPrefix.length + 2);
        const suffixTags=tagPrefix.startsWith(ANIME_TAGS.join(', '))?surfaceTags:
            [...TEXTILE_FINISH_TAGS,...MATERIAL_TAGS].map(pair=>pair[1]);
        for (const tag of [...FORM_TAGS,DEFAULT_FOCUS_TAG,...Object.values(SCENE_FOCUS).map(f=>f.tag),...CONDITIONAL_TAGS,...suffixTags]) {
            if (base.startsWith(tag + ', ')) base = base.slice(tag.length + 2);
        }
        const suffix = ', ' + NAI_REFERENCE_WEIGHT;
        const tail = base.lastIndexOf(suffix);
        if (tail === -1 || !base.endsWith('::')) return {...plan,base};
        const prior = base.slice(tail + suffix.length,-2);
        const accents = savedAccents(prior);
        return accents.length && accents.join(', ') === prior ? {...plan,base:base.slice(0,tail),accents} : {...plan,base};
    }
    if (![SPLASH_DIRECTION,ART_DIRECTION,LANDSCAPE_DIRECTION,...PREVIOUS_ART_DIRECTIONS].some(direction=>plan.base?.startsWith(direction+'\n\n'))) return plan;
    const blocks = plan.base.split(/\n\n+/).slice(1);
    const sceneIndex = blocks.findIndex(block => block.startsWith('Scene to illustrate: '));
    if (sceneIndex === -1) return plan;
    const sceneEnd = blocks.findIndex((block,index) => index > sceneIndex &&
        /^(?:Subject \d+ in the scene\.|Additional compatible art cues:|Optional reference accents:|Scene exclusions:|Draw |Exclude )/.test(block));
    const scene = blocks.slice(sceneIndex,sceneEnd === -1 ? blocks.length : sceneEnd).join('\n\n');
    const characters = blocks.flatMap(block => {
        const subject = /^Subject \d+ in the scene\. ([\s\S]+)$/.exec(block);
        if (!subject) return [];
        const [positive, negative = ''] = subject[1].split(' Avoid for this subject: ');
        return [{positive,negative}];
    });
    const negative = blocks.find(block => block.startsWith('Scene exclusions: '))?.slice('Scene exclusions: '.length);
    const prior = blocks.find(block => block.startsWith(REFERENCE_LABEL))?.slice(REFERENCE_LABEL.length);
    return {...plan, base:scene.slice('Scene to illustrate: '.length), characters:[...characters,...plan.characters],
        negative:artTags([negative,plan.negative]), accents:savedAccents(prior)};
}

export function animeTagPlan(input, style) {
    const plan = unpackArtPlan(input);
    const base = cleanScene(plan.base);
    if (!base) throw Error('请填写明确的场景或画面主体。');
    const accents = style ? referenceAccents(style) : plan.accents ?? [];
    const hasFigure = plan.characters.length > 0 || FIGURE_SUBJECT.test(base) && !EMPTY_SCENE.test(base);
    const characters = plan.characters.map((role,index) => ({
        positive:visibleSubject(role,index), negative:approvedNegative(role.negative)
    }));
    const cues=frameCues(plan,base,characters.map(role=>role.positive));
    const allHair=cues.layers.every(s=>s.hair);
    const allSkin=cues.layers.every(s=>s.skin);
    const tagHair=allHair ? HAIR_TAGS.filter((_,i)=>
        (i>=3||!cues.layers.some(s=>s.flat))&&(i!==4||!cues.layers.some(s=>s.mute))) : [];
    const skinTags=allSkin?[
        ...SKIN_TAGS.filter((_,i)=>i!==1||!cues.layers.some(s=>s.gray)),
        ...(cues.layers.some(s=>s.neutral)?[]:cues.layers.some(s=>s.dark)?[GLOW_TAGS[0]]:GLOW_TAGS.slice(0,2)),
        ...(!cues.drySkin?GLOW_TAGS.slice(2):[]),
        ...(cues.compression&&!cues.face?[EDGE_TAGS[0]]:[]),
        ...(cues.lightTouch&&!cues.face?[EDGE_TAGS[1]]:[])
    ]:[];
    const figureTags=!hasFigure ? [] : cues.detail ? [...DETAIL_TAGS,...(cues.bareHand?skinTags:[])] :
        cues.wide ? (allHair?DISTANT_TAGS:DISTANT_TAGS.slice(0,1)) : [
        ...(!cues.closed&&!cues.back&&!cues.coveredFace?EYE_TAGS:[]),
        ...CEL_TAGS,...tagHair,...skinTags
    ];
    const detailTags=CONDITIONAL_TAGS.filter((tag,i)=>[cues.contact,cues.garment&&!cues.detail,cues.accessory&&!cues.wide,cues.footwear][i]);
    const visibleMaterials = cues.wide ? '' : cues.wardrobe;
    const textileTags = hasFigure?surfaceCues(cues).tags:TEXTILE_FINISH_TAGS.filter(([pattern]) => pattern.test(visibleMaterials)).map(([,tag]) => tag);
    return {
        base:artTags([...(hasFigure?ANIME_TAGS:SETTING_TAGS),...figureTags,
            sceneFocus(plan,true),...detailTags,...textileTags,base,
            accents.length ? NAI_REFERENCE_WEIGHT + accents.join(', ') + '::' : '']),
        negative:artTags([...ANIME_EXCLUSIONS,approvedNegative(plan.negative)]),
        characters
    };
}

const REFERENCE_FINISH_TAGS = ['coherent lighting'];
const REFERENCE_FIGURE_TAGS = ['coherent anatomy'];
const REFERENCE_STRUCTURE_NEGATIVE = ['bad anatomy','bad hands','fused fingers','disconnected limbs','floating accessories'];
const REFERENCE_FINISH_PROSE = 'Explicit user and scene requirements determine the subjects, identity, wardrobe design, assigned object colors, actions and framing. The reference determines how those facts are drawn: its shape language, feature simplification, line hierarchy, color and value relationships, shadow boundaries, highlight shapes and deliberate omissions. Do not borrow its people, clothing, pose or layout. Preserve its level of simplification and detail; do not replace it with a generic polished finish, added surface texture or more realism. Keep named parts attached and object contact coherent within that drawing language.';
const REFERENCE_DETAIL_PRIORITY_PROSE = 'Specific observed relationships in the signature and rendering techniques take priority over broad style labels and summary adjectives. Preserve their relative widths, shapes, edge connections, value ranges, shadow coverage and omissions rather than substituting a generic treatment. Color matching includes the relationships between base values, shadow hues and highlight intensity, not merely a similar palette.';
const REFERENCE_FIGURE_PROSE = 'Depict the specified identity through the reference’s facial-feature and eye-construction conventions. Face silhouette, relative feature placement and scale, eyelid and lash connections, stroke width and taper, iris zoning and skin-value structure are transferable drawing conventions, not prohibited character-identity copying. Preserve explicitly requested individual traits and body design while following those construction rules; do not add unobserved layers, separation, contrast or highlights. Follow the observed skin base-value relationships, warm/cool shifts, blush coverage and highlight amount rather than replacing them with generic pale, smooth or glossy skin.';
const REFERENCE_FIGURE_CUE = /\b(?:faces?|facial|eyes?|iris(?:es)?|eyelashes|lashes|pupils?|eyebrows?|nose|mouth|lips?|cheeks?|skin|hair|hands?|fingers?|limbs?|anatomy|costume|garments?|clothing|fabric|body|bodily)\b|眼|睫毛|虹膜|发束|头发|肌肤|脸|五官|服饰|衣服|手指/iu;
const REFERENCE_SIGNATURE_LABELS = {medium:'Medium and drawing process visible in the result',shapeLanguage:'Shape language and simplification',lineHierarchy:'Contour and internal-line hierarchy',shadowDesign:'Shadow shape and edge rules',highlightDesign:'Highlight shapes and placement',detailBudget:'Detail density and deliberate omissions'};
const REFERENCE_CONTENT_TAG = /\b(?:\d+\s*(?:girls?|boys?|women|men)|solo|(?:blue|red|green|golden|silver|white|black|brown|pink|purple|blond|blonde) (?:hair|eyes)|(?:long|short|medium) hair|dress|skirt|blouse|jacket|coat|uniform|bedroom|sitting|standing|looking at viewer|full body|upper body|close-up)\b|\b(?:artist|copyright)\s*:/iu;
const REFERENCE_QUALITY_TAG = /^(?:masterpiece|best quality|very aesthetic|no text|location)$/iu;
const REFERENCE_TECHNIQUE_TAGS = [
    [/\b(?:fine|thin|tapered)\s+(?:line|contour)|细线/iu,'fine lineart'],[/colored (?:inner )?(?:lines?|lineart)|tinted linework/iu,'colored lineart'],
    [/pastel|粉彩/iu,'pastel colors'],[/muted|desaturated|低饱和/iu,'muted colors'],
    [/hard (?:shadow|edge)|crisp shadow|硬边阴影/iu,'hard-edged shadows'],[/soft (?:shadow|shading|transition)|柔和过渡/iu,'soft shading'],
    [/backlight|逆光/iu,'backlighting'],[/diffus(?:e|ed)|soft (?:ambient |key )?light|漫射光/iu,'soft lighting'],
    [/cel shad|赛璐璐/iu,'cel shading'],[/painterly|painted color|厚涂/iu,'painterly shading'],
    [/flat (?:fills?|colou?rs?)|平涂/iu,'flat colors'],[/graphic (?:shape|silhouette)|图形化/iu,'graphic shapes'],
    [/rounded (?:shape|form)|圆润造型/iu,'rounded shapes'],[/angular (?:shape|form)|几何折角/iu,'angular shapes'],
    [/watercolou?r|水彩/iu,'watercolor'],[/oil paint|油画/iu,'oil painting'],[/textured brush|brush grain|笔触肌理/iu,'textured brushwork'],
    [/\b3d\b|三维|三渲二/iu,'3d rendering'],[/photorealis|照片级|写实摄影/iu,'photorealistic'],
    [/grouped hair|hair locks|发束/iu,'grouped hair locks'],[/graphic hair|banded hair|块状发光/iu,'graphic hair highlights'],
    [/fine.*(?:weave|filament)|细密.*(?:织|纹)/iu,'fine fabric weave'],[/embroider|绣线|刺绣/iu,'fine embroidery detail'],
    [/metal.*reflect|reflect.*metal|金属反光/iu,'controlled metallic reflections'],[/gem.*(?:facet|highlight)|宝石.*切面/iu,'faceted gemstone highlights']
];

function appendUnique(base, values) {
    const present = new Set(mediumFragments(base || '').filter((_,index)=>index%2===0).map(value=>value.trim().toLowerCase()));
    const added = values.filter(value=>{
        const key=value.trim().toLowerCase();
        if (!key || present.has(key)) return false;
        present.add(key);
        return true;
    });
    return added.length ? (base ? base+', ' : '')+added.join(', ') : base || '';
}

export function referenceNaiQuality(base, model, enabled) {
    if (!enabled) return base;
    const tags = [...(model==='nai-diffusion-4-5-full' ? ['location'] : []),'very aesthetic','masterpiece','no text'];
    // Inspect existing text without reserializing it: embedded fixed fragments
    // retain their original whitespace, separators and emphasis byte for byte.
    const absent = tags.filter(tag=>!new RegExp('\\b'+tag.replace(/ /g,'\\s+')+'\\b','iu').test(base));
    return appendUnique(base,absent);
}

const REFERENCE_NEGATION = /\b(?:no|not|never|without|avoid|avoiding|exclude|excluding|omit|omitting|rather than|instead of|free of|absence of|absent|lacks?|do not|does not)\b|\bno[-_]?(?:3d|photoreal|fabric[-_]?weave)|\bnon[-\s](?=3d|photoreal|realistic)|不要|避免|不使用|不采用|不画|没有|而不是|非写实|无(?:纹理|肌理|高光|笔触|三维|写实)/iu;

function positiveTechniqueParts(value) {
    if (typeof value!=='string' || !value.trim()) return [];
    // A comma after "avoid" can continue an exclusion list. Keep that scope
    // until a sentence/semicolon, instead of turning "avoid 3D, pores" into
    // positive 3D or skin tags. Missing a weak hint is safer than reversing it.
    return value.split(/[;；\r\n]+|(?<=[A-Za-z])\.[ \t]+|\bbut\b|\bhowever\b/iu).flatMap(sentence=>{
        let exclusion=false;
        return mediumFragments(sentence).filter((_,index)=>index%2===0).map(part=>{
            exclusion ||= REFERENCE_NEGATION.test(part);
            return exclusion ? '' : part.trim();
        }).filter(Boolean);
    });
}

function shortTechniqueTags(value) {
    const parts=positiveTechniqueParts(value);
    const short=parts.filter(part=>
        part && part.length<=64 && part.split(/\s+/).length<=7 && !/[.!?]/.test(part) &&
        !REFERENCE_CONTENT_TAG.test(part) && !REFERENCE_QUALITY_TAG.test(part) && !REFERENCE_NEGATION.test(part));
    // A short, explicit observation keeps its qualifiers. For a long rule,
    // broad medium vocabulary is a conservative fallback, but collapsing an
    // eyelid/lash or skin construction into "grouped eyelashes"/"dewy skin"
    // discards the very limits that distinguish one reference from another.
    const known=parts.filter(part=>!short.includes(part)).flatMap(part=>REFERENCE_TECHNIQUE_TAGS
        .filter(([pattern])=>pattern.test(part)).map(([,tag])=>tag));
    return [...new Set([...short,...known])];
}

function referenceStyleSource(style) {
    return {...Object.fromEntries(['line','color','light','rendering','composition'].map(key=>[key,style[key] ?? ''])),
        techniques:style.techniques ?? {},signature:style.signature ?? {},avoid:style.avoid ?? []};
}

function referenceExclusions(style,hasFigure) {
    return (Array.isArray(style.avoid)?style.avoid:[]).filter(value=>typeof value==='string' && value.trim() &&
        (hasFigure || !REFERENCE_FIGURE_CUE.test(value))).map(value=>value.trim()
        .replace(/^(?:do not use|do not add|never use|avoid|exclude|omit|without|no)\s+/iu,'')
        .replace(/^(?:不要|避免|不使用|不采用|不画)\s*/u,'')).filter(Boolean);
}

function applicableReferenceText(value,hasFigure) {
    if (typeof value!=='string' || !value.trim()) return '';
    if (hasFigure) return value.trim();
    // A signature can mention both universal edge rules and face-only rules.
    // Retain independently stated environment rules without adding a figure.
    return value.split(/[;；\r\n]+|(?<=[A-Za-z])\.[ \t]+/u)
        .filter(part=>!REFERENCE_FIGURE_CUE.test(part)).map(part=>part.trim()).filter(Boolean).join('; ');
}

function compactReferenceTags(style, hasFigure) {
    const source=referenceStyleSource(style);
    const cached=style.naiTags && (!style.naiTagsSource ||
        JSON.stringify(referenceStyleSource(style.naiTagsSource))===JSON.stringify(source));
    const keys = hasFigure ? REFERENCE_NAI_TAG_FIELDS : ['style'];
    const usable=tag=>typeof tag==='string' && tag.trim() && tag.length<=64 &&
        !REFERENCE_CONTENT_TAG.test(tag) && !REFERENCE_QUALITY_TAG.test(tag) &&
        !REFERENCE_NEGATION.test(tag) && (hasFigure || !REFERENCE_FIGURE_CUE.test(tag));
    // A usable explicit group overrides only that group. Missing or fully
    // filtered groups can still use the existing conservative short projection;
    // one broad style tag must not swallow a precise, supported eye cue.
    const tags=keys.flatMap(key=>{
        const explicit=cached && Array.isArray(style.naiTags[key]) ? style.naiTags[key].filter(usable) : [];
        if(explicit.length)return explicit;
        const traits=key==='style'
            ? [...REFERENCE_SIGNATURE_FIELDS.map(field=>style.signature?.[field]),
                style.line,style.color,style.light,style.rendering,style.composition]
            : [style.techniques?.[key]];
        return traits.map(value=>applicableReferenceText(value,hasFigure)).flatMap(shortTechniqueTags).filter(usable);
    });
    return [...new Set([...tags,...shortTechniqueTags(style.positive)
            .filter(tag=>hasFigure || !REFERENCE_FIGURE_CUE.test(tag))])].slice(0,32);
}

export function referenceStylePrompt(input, style, protocol, separateNegative = false) {
    const plan = selectedStyleScene(unpackArtPlan(input));
    if (!plan.base?.trim()) throw Error('请填写明确的场景或画面主体。');
    const hasFigure = plan.characters.length>0 || FIGURE_SUBJECT.test(plan.base) && !EMPTY_SCENE.test(plan.base);
    const finish = [...REFERENCE_FINISH_TAGS,...(hasFigure ? REFERENCE_FIGURE_TAGS : [])];
    const defects = hasFigure ? REFERENCE_STRUCTURE_NEGATIVE : [];
    const exclusions = referenceExclusions(style,hasFigure);
    const traits = [
        ...REFERENCE_SIGNATURE_FIELDS.map(key=>[REFERENCE_SIGNATURE_LABELS[key],style.signature?.[key]]),
        ['Linework',style.line],['Color',style.color],['Light and shadows',style.light],
        ['Rendering and materials',style.rendering],['Detail balance',style.composition],['Additional style cues',style.positive],
        ...(hasFigure ? REFERENCE_TECHNIQUE_FIELDS.map(key=>[key+' rendering technique',style.techniques?.[key]]) : [])
    ].map(([label,value])=>[label,applicableReferenceText(value,hasFigure)]).filter(([,value])=>value);
    if (style.embeddedPrompt && style.metadataImageOnly!==true) {
        const compiled=artistPrompt(plan,style.embeddedPrompt,protocol,separateNegative);
        if (protocol==='nai') return {...compiled,base:appendUnique(compiled.base,
            [...compactReferenceTags(style,hasFigure),...finish]),
            negative:appendUnique(compiled.negative,[...exclusions,...defects,style.negative].filter(Boolean))};
        return {...compiled,base:[compiled.base,
            traits.length && 'Additional reference technique overrides:\n'+traits.map(([label,value])=>label+': '+value).join('\n'),
            REFERENCE_FINISH_PROSE,
            REFERENCE_DETAIL_PRIORITY_PROSE,
            hasFigure && REFERENCE_FIGURE_PROSE,
            !separateNegative && defects.length && 'Avoid structural defects: '+defects.join(', '),
            !separateNegative && (exclusions.length || style.negative) &&
                'Additional style exclusions: '+[...exclusions,style.negative].filter(Boolean).join(', ')].filter(Boolean).join('\n\n'),
            negative:separateNegative ? appendUnique(compiled.negative,[...exclusions,...defects,style.negative].filter(Boolean)) : compiled.negative};
    }
    const negative = appendUnique([style.negative,plan.negative].filter(Boolean).join(', '),[...exclusions,...defects]);
    const characters = plan.characters.map((role,index)=>{
        if (typeof role.positive!=='string' || !role.positive.trim()) throw Error('第 '+(index+1)+' 个人物分栏缺少可画的人物描述。');
        return {positive:role.positive,negative:role.negative || ''};
    });
    if (protocol==='nai') return {
        base:appendUnique([...compactReferenceTags(style,hasFigure),plan.base].filter(Boolean).join(', '),
            finish),negative,characters
    };
    const art = traits.map(([label,value])=>label+': '+value).join('\n');
    const people = characters.map((role,index)=>'Subject '+(index+1)+': '+role.positive+
        (!separateNegative && role.negative ? ' Avoid: '+role.negative : ''));
    return {base:['Illustrate using these reference art techniques:\n'+art,
        'Use the style on the requested scene. Derive the people, clothes, objects, viewpoint and layout from the scene below.',
        REFERENCE_FINISH_PROSE,
        REFERENCE_DETAIL_PRIORITY_PROSE,
        hasFigure && REFERENCE_FIGURE_PROSE,
        'Scene to illustrate: '+plan.base,...people,!separateNegative && negative && 'Exclusions: '+negative].filter(Boolean).join('\n\n'),
        negative:separateNegative ? appendUnique(negative,characters.map(role=>role.negative).filter(Boolean)) : negative,characters:[]};
}

function fillArtistSlot(template,slot,value,joiner) {
    if (!template) return value;
    if (template.includes(slot)) return template.replaceAll(slot,()=>value);
    return value ? template+joiner+value : template;
}

export function artistPrompt(input,artist,protocol,separateNegative=false) {
    const {positive,negative}=artistPromptTemplates(artist);
    const plan = selectedStyleScene(unpackArtPlan(input));
    if (!plan.base?.trim()) throw Error('请填写明确的场景或画面主体。');
    const characters = plan.characters.map((role,index)=>{
        if (!role.positive?.trim()) throw Error('第 ' + (index+1) + ' 个人物分栏缺少可画的人物描述。');
        return {positive:role.positive,negative:role.negative || ''};
    });
    if (protocol==='nai' || protocol==='comfy-tags') {
        const embedded = protocol==='comfy-tags';
        const scene = [plan.base,...(embedded ? characters.map(role=>role.positive) : [])].filter(Boolean).join(', ');
        const exclusions = [plan.negative,...(embedded ? characters.map(role=>role.negative) : [])].filter(Boolean).join(', ');
        return {base:fillArtistSlot(positive,ARTIST_SCENE_SLOT,scene,', '),
            negative:fillArtistSlot(negative,ARTIST_NEGATIVE_SLOT,exclusions,', '),characters:embedded?[]:characters};
    }
    const positionedNegative=negative.includes(ARTIST_NEGATIVE_SLOT);
    const combinedNegative=separateNegative || positionedNegative;
    const subjects = characters.map((role,index)=>
        'Subject ' + (index+1) + ' in the scene. ' + role.positive +
        (!combinedNegative && role.negative ? ' Avoid for this subject: ' + role.negative : ''));
    const scene = positive.includes(ARTIST_SCENE_SLOT)
        ? fillArtistSlot(positive,ARTIST_SCENE_SLOT,[plan.base,...subjects].join('\n\n'),'')
        : ['Art direction for the whole illustration:\n' + positive,
            'Use these cues for the visual treatment. Follow the scene for the subjects, their appearance and actions, framing and focus.',
            'Scene to illustrate: ' + plan.base,...subjects].join('\n\n');
    const exclusions = combinedNegative
        ? fillArtistSlot(negative,ARTIST_NEGATIVE_SLOT,[plan.negative,...characters.map(role=>role.negative)].filter(Boolean).join(', '),', ')
        : negative;
    const base = [scene,!separateNegative && exclusions && 'Style exclusions: ' + exclusions,
        !combinedNegative && plan.negative && 'Scene exclusions: ' + plan.negative].filter(Boolean).join('\n\n');
    return {base,negative:separateNegative?exclusions:'',characters:[]};
}

export function animeProsePlan(input, style, protocol, separateNegative = false) {
    const plan = unpackArtPlan(input);
    const base = cleanScene(plan.base,true);
    if (!base) throw Error('请填写明确的场景或画面主体。');
    const accents = style ? referenceAccents(style) : plan.accents ?? [];
    const negatives = approvedNegative(plan.negative);
    const roleNegatives = plan.characters.map(role => approvedNegative(role.negative));
    const positives=plan.characters.map((role,index)=>visibleSubject(role,index,true));
    const subjects = positives.map((positive,index) => {
        const negative = separateNegative ? '' : roleNegatives[index];
        return 'Subject ' + (index+1) + ' in the scene. ' + positive + (negative ? ' Avoid for this subject: ' + negative : '');
    });
    const empty = !plan.characters.length && EMPTY_SCENE.test(base);
    const figure = !empty && (plan.characters.length || FIGURE_SUBJECT.test(base));
    const splash = !!figure && OTHER_PROTOCOLS.has(protocol);
    const cues=frameCues(plan,base,positives,splash);
    const spatialSetting = !figure || cues.wide || plan.sceneStructure && plan.sceneStructure.intent !== 'character';
    const focus = (cues.detail||cues.wide||cues.back||cues.coveredFace)&&!plan.userDirected&&(!plan.sceneStructure||plan.sceneStructure.intent==='character') ?
        '' : sceneFocus(plan);
    const provider=protocol==='openai'&&!/lens|bokeh|depth of field|grain|焦距|景深|镜头|焦外|光斑/iu.test(base) ? '' : PROVIDER_FINISH[protocol];
    const compact=figure&&protocol==='qwen';
    const figurePaint=compact?QWEN_FINISH:splash?SPLASH_FINISH:FIGURE_FINISH;
    const finish = [figure?figurePaint:DRAWING_FINISH,paintFinish(cues,figure),spatialSetting && ENVIRONMENT_FINISH,focus,provider]
        .filter(Boolean).join(' ');
    return {
        base:[splash?SPLASH_DIRECTION:figure?ART_DIRECTION:LANDSCAPE_DIRECTION,figure&&(compact?QWEN_PRIORITY:ART_PRIORITY), 'Scene to illustrate: ' + base, ...subjects, finish,
            accents.length && REFERENCE_LABEL + accents.join(', '),
            !separateNegative && negatives && 'Scene exclusions: ' + negatives,
            !separateNegative && ART_EXCLUSIONS].filter(Boolean).join('\n\n'),
        negative:separateNegative ? artTags([...ANIME_EXCLUSIONS,negatives,...roleNegatives]) : '',
        characters:[]
    };
}
