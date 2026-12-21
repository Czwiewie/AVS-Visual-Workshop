// Rendering projections only. Keep a separate source for each permanent item.
// The small bilingual lexicon translates evidence, never restricts the design.
const hosiery={
    连体无缝丝袜:'seamless bodystocking',小腿袜:'calf-high socks',过膝袜:'over-knee socks',
    大腿袜:'thighhighs',吊带袜:'garter stockings',连裤袜:'pantyhose',
    连体袜:'bodystocking',长筒袜:'thighhighs',丝袜:'stockings'
};
const trims={
    '蝴蝶结/装饰吊带款':'decorated garter straps','蕾丝花边吊带款':'lace-edged garter straps',
    '腿环/吊带一体款':'integrated garter band','蝴蝶结/装饰款':'decorated top band',
    蕾丝花边款:'lace-trimmed top band',吊带款:'garter straps',无装饰:'plain edge'
};
const textures={纯色:'solid-color',波点:'polka-dot',菱格:'diamond-patterned',蕾丝提花:'lace jacquard',网眼镂空:'open mesh',印花:'printed'};
const finishes={镜面漆皮:'glossy patent leather',缎面丝绸:'satin',水晶:'crystal',玻璃:'glass',亚克力:'acrylic'};
const parts={
    鞋跟:'heel',后跟:'back',鞋尖:'toe',鞋头:'toe',鞋面:'upper',踝带:'ankle strap',
    鞋扣:'buckle',跟柱:'heel',袜口:'top band',手背:'back of hand',腕口:'wrist',
    领口:'neckline',袖口:'cuff',裙摆:'hem',腰侧:'side waist',胸前:'chest',发尾:'hair ends'
};
const objects={
    蝴蝶结:'bow',缎花:'satin rosette',垂坠:'drop',流苏:'tassel',吊坠:'pendant',脚链:'anklet chain',
    链穗:'chain tassel',短链:'short chain',银链:'silver chain',珠串:'bead strand',垂链:'draped chain',
    花扣:'floral clasp',方扣:'square buckle',搭扣:'buckle',蝴蝶:'butterfly',蝴蝶扣:'butterfly clasp',
    蕾丝花边:'lace trim',滚边:'piping',刺绣:'embroidery',水钻:'rhinestones',珍珠:'pearl',腿环:'garter'
};
const clean=s=>typeof s==='string'?s.normalize('NFKC').replace(/\s+/gu,''):'';
const find=(s,map)=>Object.keys(map).sort((a,b)=>b.length-a.length).find(k=>s.includes(k));
const known=(map,k)=>Object.hasOwn(map,k)?k:'';
const array=x=>Array.isArray(x)?x:[];
const uniq=a=>[...new Set(a.filter(Boolean))];
const join=xs=>xs.filter(Boolean).join(' ');
const tint=s=>({
    黑:'black',白:'white',银:'silver',红:'red',酒红:'burgundy',粉:'pink',紫:'purple',深蓝:'navy blue',蓝:'blue',金:'gold',灰:'gray',肤:'skin-tone'
})[s.match(/(?:酒红|深蓝|[黑白银红粉紫蓝金灰肤])(?=色|薄|蕾丝|漆皮|缎面|尼龙|(?:小腿|过膝|大腿|吊带|连裤|连体|丝|长筒)袜|长手套|手套|细跟|高跟)/u)?.[0]];
const forbiddenPart=/(?:防\s*滑|止\s*滑|防\s*脱)(?:用的?|的)?\s*(?:[硅矽]\s*)?[胶膠]\s*(?:细|窄|薄|小)?\s*[条條带帶圈边邊]|[硅矽]\s*[胶膠]\s*(?:防\s*滑|止\s*滑|防\s*脱)?\s*(?:细|窄|薄|小)?\s*(?:[条條带帶圈边邊点贴]|内衬)|(?:non[- ]?slip |anti[- ]?slip )?silicone\s+(?:grip(?:per)? |non[- ]?slip |anti[- ]?slip )?(?:strips?|bands?|grip(?:per)?s?|lining|dots?)/giu;
export function drawingText(s){
    if(typeof s!=='string')return s;
    const cleaned=s.replace(forbiddenPart,'');
    return s===cleaned?s:cleaned.replace(/[，；,;、]+(?=[，；,;、。]|$)|^[，；,;、]+/gu,'');
}
export function displaySide(s,detail){
    const v=clean(s);
    if(/左右|双侧|双手|一对|双耳|一双/.test(v)||/左/.test(v)&&/右/.test(v))return '双';
    return v.match(/[左右](?=侧|手|耳|腕|臂|腿|脚|足|边|肩|踝|眼|掌)/u)?.[0]||(['左','右','双'].includes(detail?.side)?detail.side:'');
}
function finish(s){
    if(/漆皮|镜面亮皮|镜面皮革/.test(s))return '镜面漆皮';
    if(/缎面|丝缎|丝绸|绸缎|真丝/.test(s))return '缎面丝绸';
    return s.match(/亚克力|水晶|玻璃/u)?.[0];
}
function denierOf(s,detail){
    const numbers=Array.from(s.matchAll(/(?<![\d.A-Za-z-])(\d{1,8}(?:\.\d+)?)(?:d(?![a-zA-Z\d]|打印|立体|建模|图案|浮雕|印花技术)|丹尼尔|丹数)|(?:丹数|D数|纤度)(?:为|约|是|:)?(\d{1,8}(?:\.\d+)?)(?![\d.])/gi),m=>Number(m[1]??m[2]));
    const d=detail?.denier;
    if(typeof d==='number'&&Number.isFinite(d))numbers.push(d);
    return [...new Set(numbers)];
}
// Detect issues only on the garment being read. Other slots, locations and
// transferable accessories retain their own materials.
export function designIssue(key,value,detail){
    const s=clean(value).replace(/木质(?:的)?(?:地板|地面|墙|地台|台阶)|(?:棉花糖|木棉花|胡麻色|芝麻|亚麻色|羊毛白|真丝般|丝绸般|棉花白|麻花纹)/gu,'');
    if(key==='丝袜'){
        const d=denierOf(s,detail);
        if(d.some(n=>n>180||n<=0))return '该件丝袜丹数超出范围';
        if(d.length>1)return '该件丝袜丹数不一致';
        if(/棉|麻|羊毛|蚕丝|真丝|丝绸|羊绒|cotton|linen|wool|naturalsilk/i.test(s))return '该件丝袜面料待核对';
    }
    if(/^(?:高跟鞋|鞋履)$/.test(key)&&/高跟|细跟|粗跟|鞋跟|stiletto|highheels/i.test(s)&&
        /木质|木制|木跟|木底|实木|草编|麻布|毛毡|麂皮|原皮|天然大漆|未加工|绒面皮|金属|黄铜|纯银|牛皮|羊皮|磨砂皮|哑光漆皮|真皮|皮革|wooden|suede|leather/i.test(s.replace(/(?:patentleather|漆皮革|镜面皮革)/gi,'')))return '该件高跟鞋质感待核对';
    return array(detail?.issues).some(v=>/鞋材超出范围|丝袜材质不符|丹数冲突|丹数超过|丹数必须大于/.test(v))?'该件造型细节待核对':'';
}
const exactSide=(side,single,plural)=>side==='左'?'left '+single:side==='右'?'right '+single:plural;
export function ornaments(s,detail,base){
    const seen=[];
    for(const part of [...s.split(/[,;，；。及、]/),...array(detail?.decorations).map(clean)]){
        const name=find(part,objects),where=find(part,parts);
        if(!name||!where&&!/缀|配有|固定|带有|饰以|悬|垂挂|镶|带脚链|腿环吊带/.test(part))continue;
        if(base==='丝袜'&&(/蕾丝花边款|吊带款|一体款/.test(part)||name==='腿环'))continue;
        const material=finishes[finish(part.split(/缀|饰以|悬|垂挂|镶/).at(-1))]||(/珍珠/.test(part)&&name!=='珍珠'?'pearl':'');
        seen.push(join([material,objects[name],where&&'at '+parts[where]]));
    }
    return uniq(seen);
}
function hosieryWords(s,detail){
    const explicit=find(s,hosiery);
    const length=explicit&&explicit!=='丝袜'?explicit:known(hosiery,detail?.length)||explicit;
    if(!length)return [];
    const cuff=find(s,trims)||known(trims,detail?.cuff);
    const pattern=find(s.split(/[,;，；。]/).filter(c=>!/^袜口/.test(c)).join(' '),textures)||known(textures,detail?.pattern);
    const d=denierOf(s,detail)[0];
    const material=join([/锦纶|尼龙/.test(s)&&'nylon',/氨纶/.test(s)&&'spandex']);
    const base=join([d&&d+'-denier',tint(s),textures[pattern],material,hosiery[length]]);
    const trim=length==='连体无缝丝袜'?'':trims[cuff];
    const extra=ornaments(s,detail,'丝袜');
    return [base,...uniq([trim,...extra])];
}
function shoeWords(s,detail){
    const segments=s.split(/[,;，；。及、]|(?=鞋跟|后跟|踝带|鞋扣|跟柱)/).filter(Boolean);
    const heel=/高跟|细跟|粗跟|猫跟|跟鞋/.test(s);
    if(!heel)return [];
    const head=segments[0]||'';
    const surface=finish(head)||finish(segments.find(v=>v.includes('鞋面'))||'');
    const shape=/尖头/.test(s)?'pointed-toe':/圆头/.test(s)?'round-toe':/方头/.test(s)?'square-toe':'';
    const noun=/细跟/.test(s)?'stiletto heels':/粗跟/.test(s)?'block heels':/猫跟/.test(s)?'kitten heels':'high heels';
    const base=join([tint(head),shape,finishes[surface],/一字带/.test(s)&&'single-strap',noun]);
    const details=[];
    for(const segment of segments){
        const key=finish(segment.split(/缀|坠|配有|固定|带有|饰以|悬|垂挂|镶/)[0]),loc=find(segment,parts);
        if(key&&loc&&(loc!=='鞋面'||key!==surface))details.push(finishes[key]+' '+parts[loc]);
    }
    const decor=ornaments(s,detail,'高跟鞋');
    for(const key of array(detail?.finishes)){
        if(known(finishes,key)&&!base.includes(finishes[key])&&![...details,...decor].some(v=>v.includes(finishes[key])))
            details.push(finishes[key]+' shoe detail');
    }
    return [base,...uniq([...details,...decor])];
}
const accessory=[
    ['胸饰',/胸链|胸前链|胸饰链/,'chest chain'],
    ['颈饰',/颈圈|项圈|颈环/,'choker'],
    ['足饰',/脚链|踝链|足链/,'anklet'],
    ['腿饰',/腿环|腿链/,'thigh band'],
    ['发饰',/插梳|发梳|簪梳/,'hair comb'],
    ['发饰',/发钗|步摇|发簪/,'hairpin'],
    ['耳饰',/耳坠|耳环|耳钉/,'earring'],
    ['手饰',/手套/,'glove'],
    ['手饰',/腕镯|手镯/,'bangle']
];
export function pieceWords(field,value,detail){
    const s=clean(drawingText(value));
    if(!s||designIssue(field,s,detail))return [];
    if(field==='丝袜')return hosieryWords(s,detail);
    if(field==='高跟鞋'||field==='鞋履')return shoeWords(s,detail);
    const match=accessory.find(([slot,re])=>field===slot&&re.test(s))||accessory.find(([slot,re])=>field===slot&&re.test(clean(detail?.kind)));
    if(!match)return [];
    const side=displaySide(s,detail),noun=match[2],before=s.split(match[1])[0]||'';
    const type=join([tint(before+'色'),/月牙|新月/.test(before)&&'crescent',/青瓷/.test(before)&&'celadon',
        /双齿/.test(before)&&'two-prong',/露指/.test(before)&&'fingerless',/长手套|及肘|过肘/.test(s)&&'long',
        /缎面/.test(before)&&'satin',/蕾丝/.test(before)&&'lace',/珍珠/.test(before)&&'pearl',noun]);
    const plural=/^(?:earring|glove)$/.test(noun)?/单侧|单只/.test(s)?'single '+type:type+'s':type;
    return [exactSide(side,type,plural),...ornaments(s,detail,field)];
}
