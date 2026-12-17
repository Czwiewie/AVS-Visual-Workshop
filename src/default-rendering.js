import {figureLayers,paintLayers} from './figure-light.js';
import {surfaceCues} from './figure-surfaces.js';
// Positive, on-screen cues only. Each line describes a mark or an edge.
// No expression, pose, light direction, color or material is a style default.
// Keep the existing treatment for environment-only frames.
const environmentRules = [
    [/\b(?:silk|silken|silks|satin|charmeuse)\b|丝绸|真丝|蚕丝|灵丝|丝绢|缎面|绸缎/iu,
        'Taper the luminous band on silk or satin along each fold, breaking it at the turn.'],
    [/\b(?:coarse|burlap|jute|hemp|rough (?:cotton|linen))\b|粗布|粗麻|黄麻/iu,
        'Use broken matte edges and irregular yarns on coarse fibers.'],
    [/\b(?:linen|cotton|denim|canvas|wool)\b|棉布|棉质|亚麻|牛仔布|羊毛|帆布/iu,
        'Give matte cloth broad, quiet planes. Keep fabric weave local to near folds.'],
    [/\b(?:jacquard|brocade|damask|woven (?:motifs?|patterns?))\b|提花|暗纹|织锦|织花/iu,
        'Turn tone-on-tone woven motifs with the folds.'],
    [/\bembroider(?:y|ed|ies)\b|needlework|刺绣|绣线|绣纹/iu,
        'Catch light on individual embroidery stitches along the design.'],
    [/\b(?:sheer|gauze|chiffon|organza|tulle|voile|veil)\b|薄纱|披纱|轻纱|纱袖|面纱|头纱|雪纺/iu,
        'Show underlying color through sheer cloth and deepen it at overlaps.'],
    [/\b(?:leather|suede)\b|皮革|皮靴|皮鞋|麂皮|皮衣/iu,
        'Let reflections on leather bend and break at creases.'],
    [/\b(?:patent leather|lacquer|latex|glossy plastic)\b|漆皮|亮漆|乳胶/iu,
        'Give glossy surfaces short, hard-edged reflections.'],
    [/\b(?:metal|steel(?![- ]blue)|brass|bronze|iron|chrome|gilded|metallic (?:trim|ornaments?|studs?|fixtures?)|(?:gold|silver|golden|platinum)(?:[- ]\w+){0,2}[- ](?:earrings?|pendants?|ornaments?|chains?|clasps?|fasteners?|studs?|brooch|trim|buckles?|buttons?|hairclips?|bracelets?|necklaces?|rings?|pins?))\b|金属|黄铜|青铜|钢制|[金银铜](?:色|质|制)?(?:星形|星型)?(?:扣|耳|簪|链|饰|发夹|边|环|镯|冠)/iu,
        'Pair a short bevel glint with a dark reflection on metal edges.'],
    [/\b(?:gems?|gemstones?|faceted|diamonds?|jewels?|rubies|sapphires?|emeralds?)\b|宝石|钻石|镶钻|水晶/iu,
        'Vary gem facets between deep inner color and a pinpoint of light.'],
    [/\b(?:jade(?=[ -](?:stone|bead|jewel|ornament|bracelet|pendant|earring|ring|carving|bangle|hairpin|amulet|brooch|clasp|cabochon|necklace))|(?:carved|polished|inlaid|made of) jade|pearls?|nacre)\b|玉石|白玉|玉佩|翡翠|珍珠/iu,
        'Set a small glint against softly graded body color on rounded stones.'],
    [/\b(?:glass|crystal pane)\b|玻璃/iu,
        'Let the setting show between narrow reflected edges on clear glass.'],
    [/\b(?:fur|fluffy trim)\b|绒毛|毛领|皮草|毛绒/iu,
        'Break the fur silhouette into tapered tufts against larger shadow masses.']
];
// Filter ambiguous design words in the cue detector only. Leave the actual scene untouched.
const surfaces=text=>text
    .replace(/\b(?:square|wide|vertical|tall|horizontal|landscape|portrait|panoramic|image|blank|\d+(?:\s*[x×:]\s*\d+)?)\s+canvas\b|\bcanvas\s+(?:edge|size|ratio|center|width|height)\b|(?:方形|横版|竖版|正方形)?画布/giu,' ')
    .replace(/\b(?:graphic|geometric|painted|floating|flat|printed|decorative|abstract|outlined)\s+diamonds?\b|\bdiamond[- ](?:shaped|pattern|motif|outline|shape|print)\b/giu,' ')
    .replace(/\b(?:steel|silver|gold|jade|emerald|pearl)[- ](?:blue|black|red|white|green|grey|gray|brown|colored|coloured|toned|eyes?|irises|hair|accents?)\b/giu,' ');
const garment=/\b(?:clothes|coat|suit|dress|gowns?|jacket|shirt|skirt|blouses?|robe|scarf|sleeves?|cape|apron|trousers|uniform|outfit|fabric|cloth|tunic|hoodie|garment|clothes|kimono|sash|stole|shawls?|cardigan|blazer|bodice|cheongsam|coatdress|shorts|trenchcoat|gloves?|tights|stockings)\b|衣|袍|裙|围巾|披风|袖|西装|制服|裤|布料|披肩|外套|夹克|礼服|羽绒服/iu;
const shoes=/\b(?:shoes?|boots?|heels?|sandals?|loafers?|pumps|flats|sneakers?|footwear)\b|鞋|靴|木屐/iu;
const accessory=/\b(?:hair[ -]?(?:clip|pin)|brooch|earrings?|necklaces?|bracelets?|pendants?|buckles?|barrette|jewell?ery|badges?|clasps?|ornaments?|fasteners?|studs?|cuffs?|belt fittings|hair ornaments?|ear drops?|tiaras?|chains?|chokers?|circlets?|hair ribbons?|lockets?|rings?|beads?|bangles?|amulets?|hairpins?|zipper pulls?|diadems?)\b|发饰|发夹|簪|耳坠|耳环|项链|吊坠|胸针|饰扣|手镯|腰饰|发卡|耳饰|金属扣|头饰|发带|耳钉|首饰|戒指|项圈|玉佩|头冠|饰链/iu;
const hand=/\b(?:hands?|fingertips?|fingers?|grips?|reaches|holds?|grasp|holding|passes|handing|touches|touching|passing)\b|手掌|手指|指尖|[左右双]手|握|递给|接住|扶住/iu;
const positive=value=>String(value??'').replace(/\b(?:without|do not add|exclude|no|never add|omit|remove|off[- ]screen|out of frame)\b[^,;.\n]*|(?:不含|不要|排除|无须|没有|未佩戴|未穿|画面外|不佩戴|不穿|未戴|不戴|并无|无(?=饰品|耳饰|刺绣|蕾丝|装饰|金属|首饰))[^，,。；;\n]*/giu,' ');
export function frameCues(plan,base,people,splash=false) {
    const visible=[base,...people].map(positive).join(', ');
    const framing=positive(plan.shot?.framing || base.match(/Framing: ([^.]+)/i)?.[1] || base);
    const wide=/\b(?:wide shot|very wide|long shot|panoram\w*|distant (?:view|figures?)|extreme long)\b|远景|大全景|大远景/iu.test(framing);
    const face=/\b(?:head[ -]?shot|(?:face|facial|eye|head)[ -]?(?:only|portrait|close[ -]?up)|close[ -]?up (?:of )?(?:(?:her|his|the) )?(?:eyes?|face|head))\b|头像|大头照|(?:脸|面|眼|头)部?特写/iu.test(framing);
    const portrait=(face||/\b(?:bust|waist[ -]?up|head and shoulders|upper[ -]body|chest[ -]?up|half[ -]?body|portrait)\b|半身|胸像|肖像/iu.test(framing))&&
        !/\b(?:eye|eyes|mouth|nose|lips?) (?:detail|only|close[ -]?up)|close[ -]?up of (?:the )?(?:eyes?|mouth|nose|lips?)\b|(?:眼|嘴|唇|鼻)部?特写/iu.test(framing);
    const cropped=face||/\b(?:close[ -]?up|bust|waist[ -]?up|head and shoulders|upper body|chest[ -]?up|half[ -]?body|medium shot|cowboy shot)\b|特写|半身|胸像|近景|中景/iu.test(framing);
    const limbStudy=splash&&/\b(?:(?:hands?|fingers?|palms?|foot|feet|toes?|soles?)[- ](?:only|detail|close[ -]?up)|close[ -]?up of (?:the |her |his )?(?:hands?|palms?|fingers?|feet|foot|toes?|soles?))\b|(?:双?手|手指|手掌|掌心|指尖|指腹|脚|足|脚掌|脚趾|趾尖|趾腹|足底)部?特写/iu.test(framing);
    const detail=limbStudy||/\b(?:(?:hand|hands|object|product|shoe|foot|feet)s?[- ](?:only|detail|close[ -]?up)|close[ -]?up of (?:the |her |his )?(?:hands?|shoes?|feet|object))\b|(?:双?手|物件|物品|鞋|脚|足)部?特写/iu.test(framing);
    const one=people.length<=1;
    // A crop is a visibility constraint. Read it before positive() removes
    // "out of frame" from the words used to infer visible details.
    const coverage=one?[base,...people].join(', '):'';
    const back=one&&/\b(?:back (?:to|towards?) (?:the )?(?:viewer|camera)|facing away|face (?:is )?(?:hidden|out of frame)|back view|rear view)\b|背影|背对镜头|面部不可见|脸(?:部)?在画(?:面)?外/iu.test(coverage)&&
        !/looking (?:back|over)|glanc\w* back|回眸|回头/iu.test(visible);
    const closed=one&&/\b(?:eyes (?:are )?(?:closed|shut|covered)|closed eyes|blindfolded)\b|闭眼|闭上双眼|双眼紧闭|双目紧闭|蒙眼/iu.test(visible);
    const hiddenHands=one&&/\b(?:both )?hands (?:are )?(?:hidden|out of frame|outside (?:the )?frame|behind (?:her|his|the) back)\b|双手(?:被遮挡|在画(?:面)?外|藏在身后)/iu.test(coverage);
    // Continue a visible item's description through its mount and inlays.
    // Reset when the next clause names something outside the crop. No state
    // is shared by two people or by the scene and a person's description.
    const handCrop=detail&&(splash?/\b(?:hands?|fingers?|palms?)\b|(?:双?手|手指|手掌|掌心|指尖|指腹)部?特写/iu.test(framing):(hand.test(framing)||/手部?特写/u.test(framing)));
    const footCrop=splash&&detail&&/\b(?:foot|feet|toes?|soles?)\b|(?:脚|足|脚掌|脚趾|趾尖|趾腹|足底)部?特写/iu.test(framing)&&
        !/\b(?:shoe|boot) soles?\b|鞋底/iu.test(framing);
    const shoeCrop=detail&&(shoes.test(framing)||footCrop);
    const hands=/\b(?:hands?|wrist|rings?|fingers?|gloves?|bangles?|bracelets?|cuffs?|holds?|holding|manicure|nails?)\b|手|腕|戒|袖口|镯|指尖|指甲/iu;
    const feet=/\b(?:shoelaces?|heel cap|ankle strap|anklets?|ankles?)\b|鞋带|鞋扣|踝带|脚链|脚踝/iu;
    const head=/\b(?:ears?|earrings?|ear drops?|ear studs?|headband|veil|tiara|hat|crown|barrette|glasses|hair[ -]?(?:clip|pin|ribbon|ornament)s?|nose ring|ear cuffs?)\b|头纱|发箍|发夹|发钗|王冠|帽檐|眼镜|发饰|耳|簪|发卡/iu;
    const cropAnchor=part=>face?head.test(part):shoeCrop?shoes.test(part)||feet.test(part):hands.test(part);
    const continuation=/\b(?:its|inlay|inlaid|set with|mounted|attached|edged|facets?|cabochon|bezel|center|centre|rim|engraved|backing|setting|inset|surrounded by|bordered|flanked|on either side|at one side|on the other side)\b|它的|其上|上面|边缘|两侧|一侧|另一侧|内侧|外侧|镶|嵌|中央|中间|表面|点缀|围着|刻有|托座|包裹着|缀有/iu;
    const focusParts=value=>{
        let linked=false;
        return surfaces(positive(value)).split(/[,，;；.。\n]/u).filter(part=>{
            if(!part.trim()) return false;
            if(face||shoeCrop||handCrop){
                if(cropAnchor(part)){linked=true;return true;}
                if(head.test(part)||hands.test(part)||shoes.test(part)||feet.test(part)||garment.test(part)||
                    /\b(?:necklace|skirt|belt|cape|bodice|background|window|table|door|wall|ceiling|bag|brooch)\b|衣领|胸针|包带|腰间|项链|背景|墙面|桌面/iu.test(part)){linked=false;return false;}
                if(linked&&continuation.test(part))return true;
                linked=face&&accessory.test(part);
                return linked;
            }
            return !(cropped&&shoes.test(part)&&!garment.test(part));
        }).join(', ');
    };
    const subjectSurfaces=people.map(focusParts);
    const commonSurfaces=focusParts(base.split(/(?:Framing|Camera|Layout|Focus|Lighting):/iu)[0])
        .split(', ').filter(part=>!people.length||face||shoeCrop||handCrop||garment.test(part)||accessory.test(part)||shoes.test(part)).join(', ');
    const wardrobe=face||shoeCrop||handCrop?[commonSurfaces,...subjectSurfaces].join(', '):surfaces(visible);
    const subjects=one?[[base,...people].join(' ')]:people;
    const concealed=/\b(?:opaque full[- ]face helmet|full[- ]face (?:helmet|mask)|head (?:fully )?(?:hidden|out of frame)|headless)\b|全封闭头盔|全罩式头盔|全脸面具|头部(?:完全被遮住|在画外)/iu;
    const whole=/\b(?:full[- ](?:body|length|figure)|whole (?:body|figure)|head[- ]to[- ](?:toe|foot))\b|全身/iu.test(framing);
    const upper=(!whole&&portrait)||/\b(?:upper body|waist up|chest up)\b|上半身|上身/iu.test(framing);
    const crop={face,detail,wide,handCrop,footCrop,upper};
    const fullFigure=splash&&!hiddenHands&&!detail&&!cropped&&!wide&&!upper&&
        (whole||/\bseated\b|坐姿|端坐/iu.test(framing+' '+base));
    const layers=subjects.map((v,i)=>figureLayers(v,positive(v),concealed,face,back,
        [plan.negative,plan.characters?.[i]?.negative].filter(Boolean).join(', '),base,splash?crop:null));
    const coveredFace=subjects.every(v=>concealed.test(v));
    const hair=layers.some(x=>x.hair),skin=layers.some(x=>x.skin);
    const drySkin=layers.some(x=>x.skin&&x.matte);
    // A hovering hand cannot flatten fabric or skin. Keep a light touch
    // separate from a weight-bearing contact and from a prop in the scene.
    const pressure=value=>{
        const contactText=positive(value).replace(/\b(?:before (?:any )?contact|not touching|almost touching|hovering|just short of|just above)\b[^,;.]*|(?:尚未接触|悬停|没有碰到|未接触|即将碰到)[^，,。；]*/giu,' ');
        const lightTouch=/\b(?:rest(?:s|ing)? lightly|touch(?:es|ing)? gently|lightly touch(?:es|ing)?|graz(?:es|ing))\b|轻触|轻搭|轻放|轻轻(?:搭|放|触|碰)/iu.test(contactText);
        const compression=/\b(?:tight (?:cuff|strap|band|bracelet)|snug (?:cuff|strap|band|bracelet)|press(?:ing|es|ed) (?:into|against|on)|leans? (?:on|against)|resting (?:lightly )?on|rests? (?:lightly )?on|supporting (?:her|his|their) weight)\b|按在|压在|压住|勒住|托住|倚在|撑在|紧贴手腕/iu.test(contactText);
        return lightTouch?'light':compression?'load':'';
    };
    const pressures=one?[pressure(visible)]:people.map(pressure);
    const compression=pressures.includes('load'),lightTouch=pressures.includes('light');
    const attested=plan.withIdentityReference||plan.userDirected||plan.characters?.some(p=>p.drawIdentity||p.identity||p.useReferenceImage);
    // This only guides otherwise unspecified portrait styling. Do not
    // override an explicit adornment, a character reference, or a style.
    const unadorned=face&&hair&&!coveredFace&&one&&!attested&&!back&&!detail&&!accessory.test(visible)&&
        !/\b(?:ear\w*|pierc\w*|studs?|pendants?|cuffs?|hoops?|jewell?e?ry|earphones?|ornaments?|ribbons?|bows?|clips?|pins?|head\w+|flowers?|laurels?|crowns?|tiara|adorn\w*|ornate|accessor\w*|hair\s*(?:bands?|ties?)|chains?|veils?|hat|cap|pearls?|gold|gems?|crystal|glasses|mask|bandana)\b|耳|簪|钗|发夹|发箍|头饰|发饰|头纱|发圈|发带|冠|花|帽|佩戴|装饰|首饰|珍珠|宝石|眼镜|面具/iu.test(visible);
    const bareFoot=footCrop&&layers.some(s=>s.foot&&s.skin);
    const bareHand=splash?handCrop&&layers.some(s=>s.hand&&s.skin):handCrop&&!/\bglov(?:e|es|ed)\b|手套/iu.test(visible);
    return {splash,fullFigure,upper,wide,face,portrait,detail,bareHand,bareFoot,back,closed,unadorned,drySkin,hair,skin,layers,compression,lightTouch,pressures,coveredFace,subjectSurfaces,commonSurfaces,garment:!face&&garment.test(visible),accessory:accessory.test(wardrobe),
        contact:!face&&!hiddenHands&&(hand.test(visible)||!!plan.interactions?.length),
        footwear:(!cropped||detail&&shoes.test(framing))&&shoes.test(visible),wardrobe};
}
export function paintFinish(cues,hasFigure) {
    const c=cues;
    const guidance=[];
    const paintContact=(light,load)=>{
        for(const [kind,phrase] of [['light',light],['load',load]]){
            const group=c.pressures.flatMap((value,i)=>value===kind?['Subject '+(i+1)]:[]);
            if(group.length)guidance.push((group.length<c.pressures.length?'For '+group.join(' and ')+' only: ':'')+phrase);
        }
    };
    if (hasFigure&&!c.detail) {
        if(c.wide)guidance.push(c.hair?'Separate distant figures by silhouette and grouped hair masses.':'Separate distant figures by silhouette.');
        else {
            if(c.back)guidance.push('Keep the face out of sight and separate the back silhouette from the setting.');
            else if(c.coveredFace)guidance.push('Preserve the existing head coverage.');
            else if(c.closed)guidance.push('Preserve the covered or closed eyes and use minimal nose and lip marks.');
            else guidance.push('Draw anime facial features with a tapered upper lash, shaded upper iris, clear lower gradient and small catchlight. Use a tiny nose mark and a fine mouth line. Keep the face luminous and flat.');
            guidance.push(...paintLayers(c));
            if(c.skin&&!c.face)paintContact('Show light touch with a narrow fading shadow and barely any indentation.',
                    'Only at pressure points let skin yield slightly and round out beside the contact.');
            if(c.unadorned)guidance.push('Keep visible earlobes bare and hair unadorned.');
        }
    }
    if(hasFigure&&(c.bareHand||c.bareFoot)&&c.skin&&!c.wide){
        guidance.push(...paintLayers(c));
        if(c.bareHand)paintContact('Use a thin contact shadow under a light touch.','Flatten the pads only at actual points of pressure.');
    }
    if(c.fullFigure)guidance.push('Keep shoulder, elbow and wrist spacing natural. Match hand scale at equal depth and foreshorten receding limbs.');
    if(c.contact)guidance.push(c.splash&&!c.wide&&!c.detail?
        'Keep hand contours separate at the stated grip, support or gap. Taper finger lines and simplify knuckles.':
        'Keep hand contours separate at the stated grip, support or gap.');
    if(c.garment&&!c.detail&&!hasFigure)guidance.push('Run folds from tension points as long tapered wedges. Keep broad panels quiet and darken the seam under each overlap.');
    if(hasFigure&&c.wide&&c.garment)guidance.push('Group clothing into a few broad masses.');
    if(hasFigure&&c.garment&&!c.wide&&!c.detail)guidance.push(c.splash?
        'Draw fabric folds as long curved shadow shapes from tension points. Soften the inner edge. Keep seams crisp and still areas quiet.':
        'Keep crisp edges on silhouettes and seams. Draw fabric folds as long curved shadow shapes tapering into quiet local color. Soften the inner edge and reserve shine for the stated materials.');
    if(c.accessory&&!c.wide)guidance.push(hasFigure?
        'Seat each fitting on its support with a tight attachment shadow.':
        'Seat each visible accessory with a tiny attachment shadow and a reflected tint from its support.');
    if(c.footwear)guidance.push('Match sole and ground shadows to each foot’s support or lift.');
    if(hasFigure)guidance.push(...surfaceCues(c).lines);
    else if(!c.wide)for(const [pattern,line] of environmentRules)if(pattern.test(c.wardrobe))guidance.push(line);
    return guidance.join(' ');
}
