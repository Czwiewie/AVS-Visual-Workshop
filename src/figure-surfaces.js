// Only the visible description is used for matching. Never change wardrobe text,
// fill in an unmentioned material, or use one subject's trim on a second subject.
const text = s => s
    .replace(/\b(?:padded (?:seat|chair|straps?|bench|backrest|headphones?)|quilted (?:bag|purse|coverlet)|stiff breeze|long sleeves? of light)\b|棉质背包|绗缝包|软垫椅/giu,' ')
    .replace(/(?:木质|木制|木雕|玻璃|水晶|金属)(?:的)?(?:地板|背景|墙|桌|桥|幕墙|窗|门|屋|楼|栏杆|拱廊|建筑)|\b(?:glass|wooden|metal|steel|iron|brass|marble|copper)[ -](?:windows?|walls?|floors?|doors?|railings?|skyline|tables?|bridges?|staircases?|buildings?|ceilings?|roofs?|frames? of the building)\b/giu,' ')
    .replace(/\b(?:gold|silver|bronze|steel|copper|metallic)[ -](?:tone[d]?|colou?red|painted|finish)\b|[金银铜]色(?=树脂|塑料|亚克力|丝线)|金属质感的?(?=树脂|塑料|亚克力)/giu,' ')
    .replace(/\b(?:crystal[- ]clear|glass[- ]like|ruby[- ]red|sapphire[- ]blue|turquoise[- ]blue|diamond[- ]quilted|pearl[- ]grey|braided hair)\b|琉璃色|祖母绿(?:色|的?眼|的?眸)|钻石纹|金属色|丝绸般|珍珠般|玻璃般/giu,' ')
    .replace(/\b(?:diamond|sapphire|ruby|emerald|pearl|jade|amber|crystal|silver|gold|glass)(?:[- ]\w+){0,1}[- ](?:iris(?:es)?|pupils?|eyes?|hair|gaze)\b|(?:红宝石|蓝宝石|琥珀|珍珠|水晶|翡翠)(?:般的?|一样的?|色的?|色)?(?:眼睛?|瞳孔?|双眸|眼眸|秀发|长发|发色)/giu,' ')
    .replace(/\b(?:steel|slate|sapphire|ruby|emerald|jade|pearl|amber|gold|silver|ivory|copper|bronze|brass)[- ](?:blue|red|pink|black|green|white|grey|gray|brown|tinted|colou?red|tones?|hue|eyes?|irises|hair|light|glow|sky|accents?)\b/giu,' ')
    .replace(/(?:宝石蓝|翡翠绿|蓝宝石色|珍珠白|红宝石色|琥珀色|金色瞳|银发|水晶般|如玉的|钢蓝)/gu,' ')
    .replace(/\b(?:lace[- ]up|shoe ?laces?|leather[- ]like color|eye shadow|diamond[- ]shaped)\b|系带式|鞋带/giu,' ');

// One definition per visible optical effect. The prose and short-tag routes
// share both detection and stable ordering, including saved-prompt replay.
const finishes = [
    [/\b(?:pantyhose|stockings?|thighhighs|bodystocking|(?:calf[ -]high|over[ -]knee) socks|nylon tights)\b|丝袜|连裤袜|吊带袜|大腿袜|过膝袜|小腿袜|连体袜/iu,
        'close-fitting hosiery sheen','Follow each leg with a smooth stretch sheen. Match opacity to the stated denier or fabric, and keep edge trim at its attachment.'],
    [/\b(?:acrylic|crystal|glass)(?:[- ](?:high|stiletto|block|shoe|kitten|platform|clear)){0,2}[- ](?:heels?|shoes?|pumps?|buckles?|ankle straps?)\b|(?:水晶|玻璃|亚克力)(?:高跟鞋|细跟|鞋跟|跟柱|鞋扣|踝带)/iu,
        'refracted heel edges','Bend light through the clear shoe parts, keeping contact edges precise.'],

    [/\b(?:silks?|silken)\b|丝绸|真丝|蚕丝|灵丝|丝绢/iu,
        'fine tightly woven silk', ''],
    [/\b(?:silks?|silken|satin|charmeuse)\b|丝绸|真丝|蚕丝|灵丝|丝绢|缎面|绸缎|锦缎/iu,
        'tapered satin highlights','Sweep a luminous band on silk or satin over curved folds, tapering into the base color.'],
    [/\b(?:coarse (?:cloth|fabric|fibers?)|burlap|jute|hemp|rough (?:cotton|linen)|coarse (?:unbleached )?(?:cotton|linen))\b|粗布|粗麻|黄麻/iu,
        'broken matte fiber edges','Show irregular yarns along a few coarse cloth edges.'],
    [/\b(?:linen|cotton|denim|canvas|wool|knit(?:wear|ted)?)\b|棉布|棉质|亚麻|牛仔布|羊毛|帆布|针织/iu,
        'broad matte fabric planes','Keep matte cloth lights broad and fabric weave faint near seams.'],
    [/\b(?:padded|puffer|quilted|down jacket)\b|绗缝|棉服|棉袄|羽绒(?:服|外套|夹克)|蓬松夹克/iu,
        'soft quilted volume',''],
    [/\b(?:pleated|pleats?)\b|百褶|压褶/iu,
        'alternating pleat shadows','Keep pleats aligned at the stitched edge, fanning open with softer tips.'],
    [/\b(?:sheer|gauze|chiffon|organza|tulle|voile|veil)\b|薄纱|披纱|轻纱|纱袖|面纱|头纱|雪纺|半透明纱/iu,
        'sheer weave following folds','Show underlying color through sheer cloth. Overlap in soft arcs of increasing opacity.'],
    [/\b(?:velvet|velour|suede)\b|天鹅绒|丝绒|麂皮|绒面/iu,
        'velvety nap sheen','Keep pile shadows rich with a soft grazing sheen along the nap.'],
    [/\b(?:patent leather|lacquer(?:ed)?|latex|glossy plastic)\b|漆皮|亮漆|乳胶/iu,
        'short lacquered reflections','Use short, hard-edged reflections following the curvature of glossy finishes.'],
    [/\b(?:leather|hide boots?)\b|皮革|皮靴|皮鞋|皮衣/iu,
        'creased leather sheen','Bend leather sheen over rounded edges, breaking it into fine grain at stress creases.'],
    [/\b(?:jacquard|brocade|damask|woven (?:motifs?|patterns?))\b|提花|暗纹|织锦|织花/iu,
        'tone-on-tone woven motifs','Let tone-on-tone woven motifs appear where the weave turns toward light.'],
    [/\bembroider(?:y|ed|ies)\b|needlework|刺绣|绣线|绣纹|金线绣|银线绣/iu,
        'fine embroidery stitches','Turn embroidery stitches with the motif. Light only raised threads.'],
    [/\b(?:lace|lacy|openwork|eyelet trim|cutwork)\b|蕾丝|镂空花边|透雕/iu,
        'openwork edge shadows','Let lace cast a delicate pattern only near its backing, softening across gaps.'],
    [/\b(?:printed|print|striped|printed motifs?|floral pattern|stripes?)\b|印花|印染|条纹|印纹/iu,
        'foreshortened fabric print','Foreshorten printed marks around folds. Keep the ink flush with the cloth.'],
    [/\b(?:piping|braided trim|braid trim|bound edge|binding tape|contrast trim|welt seam|edging)\b|包边|滚边|嵌条|滚条|绲边/iu,
        'contoured seam piping','Round the piping over a narrow seam shadow.'],
    [/\b(?:tassels?|fringed trim|knotted cords?|braided cords?|ribbons?|fabric bows?|decorative knots?|cords?)\b|流苏|穗饰|编绳|中国结|蝴蝶结|缎带|丝带/iu,
        'weighted textile trim','Let trim follow its seam or hang from the actual anchor.'],
    [/\b(?:metal(?![- ](?:thread|yarn|fabric|color|paint))|metallic (?:trim|ornaments?|studs?|fixtures?|buckles?|buttons?|rings?|earrings?|pendants?|hairpins?|clasps?|jewell?ery|fasteners?|settings?)|steel|brass|bronze|copper|titanium|iron|chrome|gilded|(?:made of|solid|sterling) (?:gold|silver|platinum)|(?:gold|silver|platinum)(?:[- ]\w+){0,2}[- ](?:earrings?|pendants?|ornaments?|chains?|clasps?|fasteners?|studs?|brooch|trim|buckles?|buttons?|hairclips?|bracelets?|necklaces?|rings?|pins?|chokers?|tiaras?|bezels?|inlays?|hairpins?|zipper pulls?|pulls?|settings?|filigree|mounts?|links?|frame))\b|金属|黄铜|青铜|钛合金|铂金|纯金|纯银|银制|金制|不锈钢|钢制|[金银铜](?:质|制)?(?:星形|星型)?(?:扣|耳|簪|链|饰|发夹|边|环|镯|冠|丝框|托|镶|框)/iu,
        'metal bevel glints','Pair bright metal edges with dark reflected stripes. Keep broad faces quieter.'],
    [/\b(?:gems?|gemstones?|faceted (?:stones?|gems?|crystals?|jewels?)|diamonds?|jewels?|rub(?:y|ies)|sapphires?|emeralds?|cut crystal)\b|宝石|钻石|镶钻|祖母绿|切割水晶|水晶(?:吊坠|饰品|胸针|花|耳|项链)|红钻/iu,
        'faceted jewel highlights','Alternate deep and luminous gem facets under one pinpoint, with color returning at the rim.'],
    [/\b(?:jade(?=[ -](?:stone|bead|jewel|ornament|bracelet|pendant|earring|ring|carving|bangle|hairpin|amulet|brooch|clasp|cabochon|necklace))|(?:carved|polished|inlaid|made of) jade)\b|玉石|白玉|玉佩|翡翠/iu,
        'soft jade reflections','Give rounded stones of jade cloudy depth and a diffuse glow at thin edges.'],
    [/\b(?:pearls?|nacre)\b|珍珠/iu,
        'soft nacre reflections','Place a soft reflected crescent beneath the pinpoint on each pearl.'],
    [/\b(?:glass|crystal pane)\b|玻璃/iu,
        'transparent glass edges','Bend the background at thick clear glass edges. Leave the center transparent.'],
    [/\b(?:enamel(?:led|ed)?|cloisonn[eé])\b|珐琅|景泰蓝|掐丝釉/iu,
        'glossy enamel depth','Pool even enamel color under one curved reflection within the rim.'],
    [/\b(?:brushed|matte|satin[- ]finished)\s+(?:metal|steel|alumin(?:i)?um|silver|gold|brass|titanium)\b|拉丝(?:金属|银|钢|铜|铝|钛|黄铜)|磨砂金属/iu,
        'directional brushed sheen','Diffuse light across the grain of brushed faces, retaining a sharp rim.'],
    [/\b(?:wooden (?:(?:carved|bead|hair) )?(?:hairpins?|pins?|buttons?|beads?|bangles?|earrings?|bracelets?|pendants?|necklaces?|clogs?|ornaments?|beadwork|hairclips?|brooch|heels?|rings?|combs?|bead bracelets?|clips?|charms?)|carved wood|wood grain|sandalwood|rosewood)\b|木制|木质|檀木|木雕/iu,
        'following wood grain','Curve fine grain through the carved wood. Broaden its satin reflection on worn edges.'],
    [/\b(?:resin|acrylic)\b|树脂|亚克力/iu,
        'molded resin sheen','Give molded surfaces a smooth reflection rolled around their thickness. Keep the local body color.'],
    [/\b(?:(?:gathered|rolled[- ]up|pushed[- ]up|bunched) (?:sleeves?|skirts?|bodices?|fabric|blouses?|hems?|waists?)|(?:sleeves?|skirts?|fabric|cloth|blouses?|hems?|waists?) (?:are |is )?(?:gathered|rolled[- ]up|pushed[- ]up|bunched)|ruched)\b|抽褶|堆褶|挽起的?袖|袖子(?:撸起|卷起|挽起)|束口袖/iu,
        'soft gathered folds',''],
    [/\b(?:fur|fluffy trim)\b|绒毛|毛领|皮草|毛绒/iu,
        'tapered fur tufts','Break the fur edge into lit tufts over a larger soft shadow.']
];
// Resolve the shape of cloth separately from its surface. No rule adds a
// garment, a pose, wind or a support. Tags keep a stable order for replay.
const drape=[
    ['firm','structured fabric panels','Keep structured panels firm, flexing only at seams and joints.'],
    ['puff','rounded padded folds','Let padding bulge between recessed seams. Keep broad inflated surfaces smooth.'],
    ['pushed','compressed padded sleeves','At the pushed-up sleeve, stack a few thick curved rolls. Narrow warm shadows sit only where the rolls touch.'],
    ['gather','rounded gathered folds','Ease a few uneven folds out of each gather. Fade the ridges before the next joint.'],
    ['sleeve','continuous hanging sleeve folds','Hang loose sleeves from the arm in long U-shaped folds. Carry one broad light side into a shaded hollow with a soft curling rim.'],
    ['bend','curved elbow compression','Keep the outside of a bent sleeve smooth. Short rounded folds nest inside the bend.'],
    ['skirt','continuous cloth valleys','Carry long skirt folds in widening curves toward the hem. Turn the underside into view with soft reflected light.'],
    ['drape','weighty curved drapery','Hang loose spans in weighted arcs. Keep taut spans smooth. Let short rounded folds fade out from pressure points.'],
    ['shawl','layered hanging shawl','Let the wrap sag in shallow curves between its supports. Keep folds sparse, broad and rounded.']
];
export const surfaceTags=[...finishes.map(x=>x[1]),...drape.map(x=>x[1])];
const matchOf = tag => finishes.find(row=>row[1]===tag)[0];
const puff=matchOf('soft quilted volume'), gathered=matchOf('soft gathered folds');
const rigid=/\b(?:starched|boned|structured tailoring|(?:stiff|rigid) (?:fabric|shirt|skirt|coat|dress|collar|cloth|bodice|sleeves?|corset|panels?))\b|浆硬|硬挺|挺括|硬质衣料/iu;
const cloth=/\b(?:blouses?|sleeves?|shirts?|jackets?|suits?|coat|bodice|dresses|dress|gowns?|skirts?|robes?|tunic|hoodie|garment|trousers|kimono|outfit|scarves|scarf|sash|blazer|uniform|cloak|shawl|cape|stole|cloth|fabric)\b|衫|裙|腰带|衣|袍|袖|礼服|外套|夹克|长裤|披肩|披风|围巾|布料/iu;
// Length alone says nothing about fullness. Exclude a fitted detached sleeve
// and avoid matching across garment boundaries such as "wide belt and sleeves".
const looseSleeve=/\b(?:wide|loose|draped|hanging|flowing|detached|bell|kimono)[- ](?:(?!(?:and|with|belt|skirt|collar|pants|blouse)\b)[\w-]+ ){0,2}sleeves?\b|\bsleeves? (?:hanging (?:loose|freely)|draped (?:from|over))\b|宽(?:大|松)?(?:的)?(?:长)?袖|广袖|垂袖|水袖|分离袖|飘袖|喇叭袖/iu;
const fittedSleeve=/\b(?:tight|fitted|form[- ]fitting|skin[- ]tight|slim|narrow|stiff|starched|rigid)[- ](?:(?!(?:and|with|belt|skirt|collar|pants|blouse|gloves?)\b)[\w-]+ ){0,3}sleeves?\b|\bsleeves? (?:fit snugly|hugging|fitted to)\b|(?:贴身|紧身|修身|贴臂|紧贴|紧窄|窄|硬挺)(?:的)?(?:长|短|衣|分离)?袖/iu;
const bend=/\b(?:bent (?:arms?|elbows?)|elbows? bent|bends? (?:her |his |their )?(?:arm|elbow)|arms? folded)\b|屈肘|手肘弯曲|弯起手臂|手臂弯曲/iu;
const longSkirt=/\b(?:long|floor[- ]length|flowing|sweeping|full[- ]length|maxi|trailing|ankle[- ]length) (?:(?!(?:and|with|hair|sleeves?|short|mini)\b)[\w-]+ ){0,3}(?:gown|skirt|robe|dress)\b|长裙|裙摆|拖地礼服|曳地|长袍/iu;
const wrap=/\b(?:shawl|stole|draped scarf|wrap around (?:her|the|his|their) (?:arms|shoulders))\b|披肩|披帛|披纱/iu;
// A heavy coat or belt should not change the fall of an adjacent silk skirt.
// Bind a weight to the garment in its own phrase, never to the whole cast.
const skirtNoun=/\b(?:skirts?|gowns?|robes?|dress(?:es)?|hemlines?|dress hems?)\b|裙|礼服|长袍/iu;
const lightCloth=/\b(?:lightweight|gossamer|silk(?:en)?|satin|chiffon|organza|voile|gauze|tulle|airy|flowing|sheer|fine crepe)\b|轻盈|轻薄|薄纱|真丝|绸缎|丝绸|雪纺|薄绢|缎面/iu;
const denseCloth=/\b(?:heavy|stiff|thick|rigid|structured|starched|tailored|boned|padded|quilted|velvet|wool(?:l?en)?|denim|leather|armou?red|felt|tweed|stiffened|brocade)\b|厚|硬挺|挺括|硬质|硬纱|定型|羊毛|毛呢|呢绒|牛仔|绗缝|丝绒|皮裙|皮革|铠甲|织锦/iu;
function skirtFold(s,upper){
    if(upper||!skirtNoun.test(s))return '';
    const pieces=s.split(/[,.;，。；、\n]|\b(?:and|plus|with|over|under)\b|搭配|配有|配着|以及|外搭/iu)
        .filter(piece=>skirtNoun.test(piece));
    if(pieces.some(section=>denseCloth.test(section)))return '';
    if(longSkirt.test(s)||pieces.some(section=>lightCloth.test(section)))return 'lightSkirt';
    return '';
}
const splashDrape=[...drape,['lightSkirt',null,
    'Draw widening curves toward the hem with supple, uneven folds. Keep turned edges fine, shadows narrow and reflected light soft beneath them. Preserve lining and opacity.']];
function foldsFor(own,common,c){
    const s=own+', '+common;
    const out=new Set();
    if(!cloth.test(s)&&!puff.test(s)&&!gathered.test(s))return out;
    const firm=rigid.test(s), thick=puff.test(s), gather=gathered.test(s);
    const arm=/\bsleeves?\b|袖/iu.test(s);
    if(firm)out.add('firm');
    if(thick)out.add('puff');
    if(gather)out.add(thick&&arm&&/\b(?:pushed|rolled)[ -]up\b|挽起|卷起|撸起/iu.test(s)?'pushed':'gather');
    if(arm&&!gather&&!thick&&!/\b(?:stiff|starched|rigid) sleeves?\b|硬挺衣袖/iu.test(s)){
        if(looseSleeve.test(s)&&!fittedSleeve.test(s))out.add('sleeve');
        if(bend.test(s))out.add('bend');
    }
    const light=c.splash&&skirtFold(s,c.upper);
    if(light)out.add(light);
    else if((!c.splash||!c.upper&&!firm)&&longSkirt.test(s)&&!/\b(?:stiff|starched|rigid) (?:\w+ ){0,2}(?:skirt|dress|gown)\b|硬挺长裙/iu.test(s))out.add('skirt');
    if(wrap.test(s))out.add('shawl');
    const secondary=/\b(?:sash|shirt|scarf|blouse)\b|衬衫|围巾/iu.test(s);
    if(!out.size || (secondary&&!firm&&!gather&&!out.has('sleeve')&&!out.has('skirt')&&!out.has('lightSkirt')&&!out.has('shawl')))out.add('drape');
    return out;
}


function ownSurfaces(value,isLeather){
    return isLeather?value.replace(/\bpatent leather\b|漆皮(?:靴|鞋)?|麂皮(?:靴|鞋)?|绒面皮革/giu,' '):value;
}
const splashMaterial=new Map([
    ['tapered satin highlights','Sweep a luminous band on silk or satin in short tapered strokes across curved folds.'],
    ['tone-on-tone woven motifs','Curve tone-on-tone woven motifs with the cloth, fading them into shadow.'],
    ['sheer weave following folds','Show underlying color through sheer cloth. Deepen overlaps and keep opaque lining solid.'],
    ['metal bevel glints','Pair bright metal edges with a dark reflection at each rigid bevel. Keep broad faces quieter.']
]);
export function surfaceCues(c){
    if(c.wide)return {tags:[],lines:[]};
    const subjects=c.subjectSurfaces.map(text),common=text(c.commonSurfaces);
    const tags=[],groups=new Map();
    for(const [pattern,tag,prose] of finishes){
        const matches=s=>pattern.test(ownSurfaces(s,tag==='creased leather sheen'));
        const owners=subjects.flatMap((s,i)=>matches(s)?[i+1]:[]);
        if(!owners.length&&!matches(common))continue;
        // Keep the legacy tag in surfaceTags so older drafts still strip it.
        // The shape pass below chooses a single gather treatment.
        if(tag!=='soft gathered folds')tags.push(tag);
        if(!prose)continue;
        const key=subjects.length>1&&owners.length&&owners.length<subjects.length
            ?owners.map(i=>'Subject '+i).join(' and '):'';
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push(c.splash ? splashMaterial.get(tag) ?? prose : prose);
    }
    // Resolve each person separately. A pleated skirt and a compressed
    // sleeve must never ask for two incompatible treatments of one patch.
    if(c.garment&&!c.detail&&!c.face){
        const owners=subjects.length?subjects:[common];
        const decisions=owners.map(subject=>foldsFor(subject,subjects.length===1?common:'',c));
        const byLine=new Map();
        for(const [i,chosen] of decisions.entries()){
            for(const item of chosen){
                if(!byLine.has(item))byLine.set(item,[]);
                byLine.get(item).push(i+1);
            }
        }
        for(const [id,tag,prose] of c.splash?splashDrape:drape){
            if(!byLine.has(id))continue;
            if(tag)tags.push(tag);
            const active=byLine.get(id);
            const who=active.length===owners.length?'':active.map(i=>'Subject '+i).join(' and ');
            if(!groups.has(who))groups.set(who,[]);
            groups.get(who).push(prose);
        }
    }
    const lines=Array.from(groups,([owner,phrases])=>(owner?'For '+owner+' only: ':'')+phrases.join(' '));
    return {tags,lines};
}
