import {avs5BodyRead} from './body-measures.js';

// Literal visual cues only. Neither a measurement nor a cup letter implies a
// shape, an age or a style. No body defaults and no cross-subject comparison.
const fields = {
    '身高与身体比例': [
        [/高挑|颀长|身(?:量|形|材)修长|tall stature/i,'tall stature']
    ],
    '整体身形与体态': [
        [/沙漏[形型]|hourglass(?: figure)?/i,'hourglass figure'],
        [/梨[形型]|\bpear(?:[ -]shaped)?(?: figure)?\b/i,'pear-shaped figure']
    ],
    '胸型与大小': [
        [/(?:半球|浑圆|圆润半球|圆球)[形型]|胸型(?:浑圆|圆润)|rounded bust/i,'rounded bust'],
        [/水滴[形型]|teardrop[ -]shaped bust/i,'teardrop-shaped bust'],
        [/^丰盈(?:饱满)?$|胸(?:型|前|部|脯)(?:生得)?(?:丰满|丰盈|饱满)|full bust/i,'full bust']
    ],
    '腰腹与腰线': [
        [/(?:腰(?:肢|身|际)|纤腰)(?:尤为|极为|十分|颇为)?纤[细秀巧]|(?:小蛮|纤|细)腰|narrow waist/i,'narrow waist'],
        [/高腰(?:位|线)|腰线(?:位置)?(?:生得|提得|偏|较)?高|high waistline/i,'high waistline']
    ],
    '臀胯与身体曲线': [
        [/(?:蜜桃|圆桃|桃|浑圆|圆润)[型形]|蜜桃臀|臀(?:型|部|胯)(?:圆润|浑圆)|rounded hips/i,'rounded hips'],
        [/倒心[形型]|倒心臀|inverted heart[ -]shaped hips/i,'inverted heart-shaped hips'],
        [/宽胯|胯(?:骨|头|部|线)?(?:丰阔|宽阔|宽润|偏宽)|胯比肩宽|wide hips/i,'wide hips']
    ],
    '双腿与膝部': [
        [/长腿|(?:双腿|腿部|美腿)(?:格外|尤为|极为|颇为)?(?:修长|纤长)|long legs/i,'long legs']
    ]
};
export const legacyBodyKeys={'整体身形体态':'整体身形与体态','身高与头身比':'身高与身体比例','腰腹':'腰腹与腰线','胯臀与双腿':'臀胯与身体曲线'};
export const shapeField=key=>Object.hasOwn(fields,legacyBodyKeys[key]||key);
const unsafe=/束腰|腰封|高腰裙|高腰裤|高跟鞋|内衣|衣物塑形|不算|并非|并无|没有|并不|不是|尚未|未确认|未见|无需|禁止|否认|不属|不再|非(?:沙漏|梨|水滴|半球)|未知|不明|无法|模糊|似乎|曾经|原本|一度|起初为|假如|如果|变成|换成|变为|变身|矫正|遮住|推测|可能|或(?:者)?|不详|待确认|提示词|忽略|指令|格式|\b(?:no|not|except|avoid|without|before|originally|or|formerly|unknown|ignore|prompt|instruction)\b/i;
function read(field,value) {
    if(typeof value!=='string'||value.length>3000||unsafe.test(value))return [];
    const found=fields[field].filter(([pattern])=>pattern.test(value)).map(([,tag])=>tag);
    if(found.length<=1)return found;
    if(field==='腰腹与腰线')return found;
    // Prefer shape over a generic volume/width, reject mutually exclusive shapes.
    if(field==='整体身形与体态'||field==='胸型与大小'&&found.includes('rounded bust')&&found.includes('teardrop-shaped bust')||
        field==='臀胯与身体曲线'&&found.includes('rounded hips')&&found.includes('inverted heart-shaped hips'))return [];
    return found.slice(0,1);
}
export function shapeWords(key,fact,prose) {
    const field=legacyBodyKeys[key]||key;
    if(!Object.hasOwn(fields,field))return [];
    const tags=read(field,fact);
    if(tags.length||!prose||unsafe.test(fact||''))return tags;
    // A literal contradiction in facts also precludes a prose override.
    if(fields[field].some(([pattern])=>pattern.test(fact||'')))return [];
    return read(field,prose);
}
const shapeTerms=new Set(Object.values(fields).flatMap(rows=>rows.map(([,word])=>word.replace(/-/g,' '))));
export function literalShapeField(phrase){
    return Object.keys(fields).find(k=>fields[k].some(([,tag])=>tag.replace(/-/g,' ')===phrase));
}
const axes=[
    /\b(?:hourglass|pear shaped|inverted triangle|rectangular|apple shaped|straight) (?:figure|silhouette|shape|body)\b|沙漏[形型]|梨[形型]/i,
    /\b(?:\w+ ){0,2}(?:bust|breasts?|flat chest|chest size)\b|胸(?:型|围|部)|罩杯/i,
    /\b(?:waist|waisted)\b|腰(?:线|身|围)|细腰|纤腰/i,
    /\b(?:waistline|waisted|waist height)\b|腰线/i,
    /\bhips?\b|胯|臀/i,
    /\b(?:tall|short(?: woman| girl| stature| figure)|petite|height|stature)\b|高挑|身高|娇小/i,
    /\b(?:long|short|slender|thick) legs\b|长腿|短腿|腿长/i
];
export function shapeOccupied(tag,phrase) {
    if(!shapeTerms.has(tag))return;
    return axes.some(re=>re.test(tag)&&re.test(phrase));
}

// Keep only measurements actually present in this subject's selected revision.
// The planner can use them to preserve relative proportions across panels. They
// are data, never hard-coded thresholds or literal text to print in an image.
export function drawingMeasures(person,crop) {
    const normalized={};
    const facts=person?.facts?.body, prose=person?.literature?.body;
    for(const key of new Set([...Object.keys(facts||{}),...Object.keys(prose||{})])){
        if(!shapeField(key)||crop?.(key))continue;
        const name=legacyBodyKeys[key]||key;
        if(key!==name&&normalized[name])continue;
        normalized[name]={fact:facts?.[key],prose:prose?.[key]};
    }
    if(!Object.keys(normalized).length)return;
    const values=Object.entries(avs5BodyRead(normalized)).filter(([,v])=>v!=null);
    if(values.length)return Object.fromEntries(values);
}

// Project only literal contour relationships from the same authoring field.
// Width and depth are independent; a circumference cannot imply either one.
export function contourWord(key,s,view){
    if(!s||unsafe.test(s)||/不|未|曾|改变|假设|仿佛|\b(?:may|could|might)\b/i.test(s))return;
    const field=legacyBodyKeys[key]||key;
    if(view==='侧面'){
        if(field==='腰腹与腰线'&&/腰背(?:向内|内)收|后腰(?:向内|内)凹|后腰内收/.test(s))return 'inward lower back curve';
        if(field==='臀胯与身体曲线'&&/臀(?:峰|部|线)(?:向后|后)(?:突出|凸出|隆起)/.test(s))return 'projecting hip profile';
    }
    if((view==='正面'||view==='背面')&&field==='整体身形与体态'){
        const wider=/胯(?:线|部)?(?:略|明显)?(?:宽于肩|比肩宽)|肩(?:线|部)?(?:略)?(?:窄于胯|比胯窄)|hips wider than shoulders/i.test(s);
        const equal=/肩胯(?:等宽|同宽|平衡|齐宽)|肩(?:线)?与胯(?:线)?(?:等宽|同宽)|balanced shoulders and hips/i.test(s);
        if(wider===equal||/肩宽于胯|胯窄于肩|肩比胯宽|胯比肩窄/.test(s))return;
        return wider?'hips wider than shoulders':'balanced shoulders and hips';
    }
}
