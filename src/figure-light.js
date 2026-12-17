// Figure paint belongs to the current wearer. A finish never supplies a new
// hairstyle, pigment, lamp or piece of jewelry. Keep the cue filters local.
const matte=/\b(?:(?:matte|matt|powdery|powdered|non[- ]glossy|shine[- ]free|non[- ]reflective) (?:(?:pale|light|dark|fair|deep|tan|brown|warm|cool|smooth|soft) ){0,2}(?:skin|complexion)|(?:skin|complexion) (?:is |looks |stays |remains |with (?:a )?)?(?:matte|powdery|non[- ]glossy|shine[- ]free)|(?:no|without|avoid) (?:visible )?(?:skin (?:lustre|luster|shine|sheen|gloss|highlights?)|(?:shine|gloss|highlights?) on (?:the |her |his )?skin|glossy skin))\b|(?:哑光|雾面|磨砂)(?:的)?(?:皮肤|肌肤|肤质|肤感)|(?:皮肤|肌肤|肤质|肤感)(?:保持|呈现|呈|为|是)?(?:哑光|雾面|消光|不反光|没有油光|无油光|无高光)|(?:皮肤|肌肤)(?:不要|无|不带|避免|没有)(?:高光|油光|光泽|油亮)|(?:不要|避免|无)(?:肌肤|皮肤)(?:有)?(?:高光|光泽|油光|油亮)/iu;
// Match loss of the hair itself. "No hair accessories" and "without
// hair clips" name excluded objects. They must not erase the hairstyle.
const missingHair=/\b(?:bald|hairless|clean[- ]shaven head|shaved head|(?:hair|scalp) (?:is )?(?:fully |completely )?(?:covered|hidden|concealed))\b|\b(?:no|without) (?:visible )?hair\b(?=\s*(?:$|[,;.!，。；\n]|under\b|is visible\b|visible\b|at all\b|on (?:her |his |the )?head\b|and\b|beneath\b|showing\b|can be seen\b|out of\b))|光头|秃头|剃光头发|头发(?:被完全|完全被|全部被|完全|全被)(?:遮住|包住|挡住|遮盖)|(?:不露出?|没有|无)头发(?!饰|夹|带|卡|簪)/iu;
const noGloss=/\b(?:no|without|avoid) (?:a |an )?(?:oily|greasy|shiny|dewy|glossy) (?:skin|complexion)|\b(?:skin|complexion) (?:with )?(?:no|without) (?:visible )?(?:oil|gloss|sheen|shine|highlights?)\b|(?:皮肤|肌肤|肤感|肤质)(?:避免|不要|不能|没有|不应|不|无|不带)(?:有|显得)?(?:油腻|油润|泛油|油亮|油光|反光|高光)|(?:不要|避免)(?:油腻|油亮|油光|反光)(?:的)?(?:肌肤|皮肤|肤感)/iu;
const obscuredCheek=/\b(?:face (?:is )?(?:covered|concealed|hidden)|mask(?:ed)?|visor|opaque veil|covered cheeks?|back (?:view|to camera))\b|面具|口罩|蒙面|遮面|遮住脸|面罩|背影|背对镜头/iu;
const blockSheen=/\b(?:(?:oily|greasy|glossy|dewy|shiny|glistening) skin|skin (?:sheen|shine|highlights?|gloss))\b|(?:肌肤|皮肤)(?:高光|油光|油腻|油亮)|油腻(?:皮肤|肌肤)|油亮肌肤|油亮皮肤|油光皮肤/iu;
const blockPink=/\b(?:blush|rosy skin|pink skin|flushed skin)\b|红晕|腮红|粉嫩肌肤|粉色皮肤/iu;
const blockHairShine=/\b(?:hair highlights?|glossy hair|hair shine)\b|头发高光|发丝高光|油亮头发/iu;
const hairMatte=/\b(?:matte hair|no hair (?:highlights?|shine))\b|头发哑光|发丝无高光|哑光头发/iu;
const damp=/\b(?:droplets?|dripping|sweat|wet skin|rain(?:fall|ing)?|splashes)\b|水珠|汗珠|雨滴|淋雨|汗水|下雨|湿漉漉/iu;
const keptFlat=/\b(?:thin|fine thinning|thinning|sparse|flat|fine flat|sleek|slicked[- ]back|cropped|close[- ]cropped|plastered|soaking wet|wet|buzzed|very short|tightly pulled[- ]back) (?:[\w-]+ ){0,2}(?:hair|bun|ponytail|cut|bob)\b|\b(?:buzz cut|crew cut|pixie cut|hair (?:is )?(?:sparse|thinning|slicked back|tied tightly|flat against|plastered))\b|贴头皮|稀疏(?:的)?(?:头发|发丝|短发|长发)|发量(?:少|稀|偏少|稀薄)|寸头|板寸|湿发|湿透的头发|贴服的头发|紧贴头部|超短发/iu;
const curl=/\b(?:(?:curly|coily|braided) (?:hair|ponytail|bun|pigtails?|locks?|bob)|(?:twin |side |hair |french |fishtail )braids?|afro|curls|ringlets?|dreadlocks?|cornrows?)\b|卷发|发辫|辫子|麻花辫|脏辫|爆炸头/iu;
const tied=/\b(?:ponytails?|pigtails?|twin[- ]?tails?)\b|马尾|双尾/iu;
const updo=/\b(?:bun|chignon|updo|topknot)\b|盘发|发髻|丸子头/iu;
const monochrome=/\b(?:monochrome|grayscale|greyscale)\b|黑白(?:画|线稿|漫画)|灰度|单色画/iu;
const noTint=/\b(?:no blush|without (?:any )?blush|no (?:pink|red) tint|monochrome|grayscale|greyscale|(?:blue|violet|mint|green|gray|grey|purple) skin|pallid complexion)\b|黑白(?:画|线稿|漫画)|灰度|单色画|不(?:要|带)红晕|毫无血色|无血色|无红晕|(?:无|不带|避免|不要)腮红|(?:肌肤|皮肤)(?:不要|无|不带|避免)(?:粉色|粉嫩|红晕|红润)|冷白无血色|(?:蓝|绿|灰|紫)色(?:的)?(?:皮肤|肌肤)/iu;
const dark=/\b(?:brown|tan|tanned|bronze|deep|dark|ebony|umber|black)(?:[- ](?:brown|umber|tan|olive|bronze|warm|cool))? (?:skin|complexion)\b|深色(?:皮肤|肌肤)|深肤色|深棕(?:色)?(?:皮肤|肌肤)|棕肤|褐色(?:肌肤|皮肤)|黝黑|小麦色|古铜色/iu;
const hiddenSkin=/\b(?:no (?:visible|exposed) skin|fully (?:enclosed|armou?red)|skin (?:completely |fully )?covered|full[- ]body armou?r with (?:a )?(?:sealed )?helmet)\b|(?:皮肤|肌肤)(?:没有外露|完全遮住)|全身密封|没有(?:可见|裸露)的?皮肤|无皮肤外露/iu;
const exposedLimb=/\b(?:bare|exposed) (?:arms?|hands?|shoulders?|legs?)\b|露出(?:胳膊|手臂|肩膀|小腿)/iu;
const silver=/\b(?:platinum|silver|white|silvery|pale blond|ash blond|ice[- ]blue)(?:[- ](?:white|grey|gray|blonde?|blue|straight|long|short|silvery)){0,3}[- ]hair\b|白发|银发|银白(?:色)?(?:长发|短发|头发|发丝)|浅金(?:色)?(?:长发|短发|头发)/iu;
// Local undertones never change the base complexion or the framing.
// Match the current wearer's visible skin, not other people in the scene.
const fingersShown=/\b(?:fingerless|open[- ]finger(?:ed)?|half[- ]finger) (?:\w+ )?gloves?\b|露指手套|半指手套|无指手套/iu;
const coveredHands=/\b(?:gloves?|gloved|gauntlets?|mittens?|covered hands?|hands? (?:are )?covered)\b|手套|手甲|手部被遮|双手被遮/iu;
const hideParts=/\b(?:hands and feet|feet and hands) (?:are )?(?:covered|hidden|out of frame)\b|手脚(?:都|全|均)?(?:在画外|被遮挡|不露)/iu;
const outHands=/\b(?:hands?|palms?) (?:are |is )?(?:hidden|in (?:her |his |their )?pockets|out of frame|outside (?:the )?frame|behind (?:her|his|the) back)\b|双手(?:插兜|插在口袋|被遮挡|在画(?:面)?外|藏在身后)|不露手/iu;
const shownHands=/\b(?:hands?(?![- ](?:painted|drawn|inked|held|crafted|made|stitched|sewn))|fingers?|fingertips?|finger pads?|palms?(?![- ](?:tree|leaf|leaves|frond))|barehanded|knuckles?)\b|(?:双|左|右|伸|抬|举|摊|握|赤|裸)手|手指|手掌|掌心|指尖|指腹|指节/iu;
const bareHandEvidence=/\b(?:(?:bare|ungloved|uncovered) (?:(?:right|left) )?hands?|(?:right|left) hand (?:is |stays )?(?:bare|ungloved|uncovered))\b|(?:左手|右手|另一只手|一只手)(?:赤手|未戴手套|没有戴手套|裸露|不戴手套)|(?:露出|摊开)(?:左|右)?手掌/iu;
const handBack=/\b(?:back of (?:the |a |her |his )?hands?|palms? (?:hidden|down|facing away))\b|手背(?:朝向|朝上|特写)|掌心(?:向下|朝下|不可见)/iu;
const openShoes=/\b(?:open[- ]toed?|peep[- ]toed?)\b|露趾|鱼嘴鞋|露出脚趾/iu;
const hosiery=/\b(?:socks?|stockings?|hosiery|tights|pantyhose|footed leggings|tights-covered)\b|袜|足袋/iu;
const coveredFeet=/\b(?:sandals?|footwear|shoes?|boots?|heels?|loafers?|pumps|slippers?|sneakers?|trainers?)\b|鞋|靴|足甲/iu;
const bareFeet=/\b(?:barefoot(?:ed)?|bare (?:feet|foot|toes?)|toe (?:tips?|pads?)|toes?|toetips?|foot soles?|soles? of (?:the |her |his )?(?:feet|foot))\b|赤脚|光脚|赤足|裸足|脚趾|趾尖|趾腹|脚掌|足底|脚底/iu;
const outFeet=/\b(?:feet|toes|lower body) (?:are |is )?(?:hidden|out of frame|outside (?:the )?frame)\b|(?:双脚|脚部|下半身)(?:被遮挡|在画(?:面)?外)|不露脚/iu;
const armBends=/\b(?:bare|visible|exposed|uncovered) (?:arms?|elbows?|wrists?|shoulders?)\b|\b(?:sleeveless|short[- ]sleeved|rolled[- ]up sleeves?|elbow creases?)\b|露(?:出)?(?:手腕|手肘|肘部|双臂|胳膊|肩膀?)|裸露的?(?:手腕|肘部|手臂|肩部)|无袖|短袖|挽起(?:衣)?袖|肘窝/iu;
const legBends=/\b(?:bare|visible|exposed|uncovered) (?:legs?|knees?|ankles?)\b|\b(?:open (?:ring[- ]shaped )?knee (?:guards?|braces?)|knee creases?|shorts|short skirt)\b|露(?:出)?(?:膝盖|膝部|脚踝|双腿)|裸露的?(?:膝盖|膝部|脚踝|双腿)|短裤|短裙|膝窝|膝盖外露/iu;
const blockLocal=/\b(?:no|without|avoid) (?:any )?(?:pink|rosy|red) (?:tint|undertone|shading|flush)\b|不(?:要|带)(?:任何)?粉色|不泛红|不透粉|无粉色|禁止粉色/iu;
const tintLabels={
    fingers:'fingertips and finger pads', palm:'palms', toes:'toe tips and pads', sole:'soles', bend:'bare joint bends'
};
function localAreas(raw,seen,crop) {
    const {wide,face,detail,handCrop,footCrop,upper}=crop;
    const keys=[];
    const fingers=fingersShown.test(seen);
    const gloves=coveredHands.test(seen)&&!bareHandEvidence.test(raw);
    const socks=hosiery.test(seen);
    const shoes=coveredFeet.test(seen);
    const hand=!hideParts.test(raw)&&!outHands.test(raw)&&(handCrop||!detail&&(shownHands.test(seen)||fingers||bareHandEvidence.test(seen)))&&(!gloves||fingers);
    const foot=!hideParts.test(raw)&&!outFeet.test(raw)&&(!upper||footCrop)&&(!detail||footCrop)&&!socks&&
        (openShoes.test(seen)||!shoes&&(bareFeet.test(seen)||footCrop));
    if(!wide&&!face){
        if(hand){
            keys.push('fingers');
            if(!gloves&&!handBack.test(seen))keys.push('palm');
        }
        if(foot){
            keys.push('toes');
            if(!shoes&&!openShoes.test(seen))keys.push('sole');
        }
        if((hand&&!fingers)||(foot&&!shoes&&!openShoes.test(seen))||
            (!detail&&(armBends.test(seen)||!upper&&!socks&&legBends.test(seen))))keys.push('bend');
    }
    return {keys,hand,foot};
}

export function figureLayers(raw,visible,concealed,face,back,avoid,base,crop) {
    const hidden=concealed.test(raw);
    const hair=!hidden&&!missingHair.test(raw);
    const {keys:areas,hand,foot}=crop?localAreas(raw.startsWith(base)?raw:base+' '+raw,visible,crop):{};
    const sceneMatte=!!crop&&(matte.test(base)||noGloss.test(base));
    const keepHue=!!crop&&(noTint.test(base)||blockLocal.test(base)||blockLocal.test(raw)||blockLocal.test(avoid));
    const exposed=hand||foot||exposedLimb.test(visible);
    const skin=!hiddenSkin.test(raw)&&(crop?.detail ? hand||foot : !hidden||!face&&exposed);
    const gray=monochrome.test(base)||monochrome.test(raw);
    const mute=hairMatte.test(raw)||blockHairShine.test(avoid);
    return {areas,hand,foot,skin,hair,gray,mute,cheek:skin&&!hidden&&!back&&!obscuredCheek.test(raw),wet:damp.test(visible)||damp.test(base),
        matte:sceneMatte||matte.test(raw)||noGloss.test(raw)||blockSheen.test(avoid),flat:keptFlat.test(visible),curl:curl.test(visible),
        tail:tied.test(visible),up:updo.test(visible),silver:!gray&&silver.test(visible),
        fringe:!back&&/\b(?:bangs|fringe)\b|刘海/iu.test(visible),dark:dark.test(visible),neutral:keepHue||gray||noTint.test(raw)||blockPink.test(avoid)};
}

// Equal instructions are sent once. In a mixed scene only the matching
// subjects receive a specific sheen or treatment for a tied style.
export function paintLayers(c) {
    const groups=new Map(),looks=c.layers;
    function say(select,words){
        const ids=looks.flatMap((s,i)=>select(s)?['Subject '+(i+1)]:[]);
        if(!ids.length)return;
        const key=ids.length===looks.length?'':ids.join(' and ');
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push(words);
    }
    const hand=c.bareHand;
    const skin=s=>s.skin&&(c.splash||!c.detail||hand);
    const hair=s=>s.hair&&!c.detail;
    if(c.splash&&c.skin){
        say(s=>skin(s)&&!s.gray,'Keep each skin tone and undertone unchanged. Model smooth anime skin in its own hue with luminous midtones and soft reflected light.');
        say(s=>skin(s)&&s.gray,'Use soft monochrome halftones on smooth anime skin.');
        // Limit this cue to parts already shown. Never introduce an extra limb,
        // displace a glove or flood the whole subject with the accent color.
        const zones=new Map();
        for(const s of looks)if(skin(s)&&!s.neutral&&s.areas.length){
            const k=s.areas.join(',');
            if(!zones.has(k))zones.set(k,s.areas.map(v=>tintLabels[v]).join(', '));
        }
        for(const [key,names] of zones)say(s=>skin(s)&&!s.neutral&&s.areas.join(',')===key,
            'Only where already visible on uncovered skin, feather a trace of muted pink into '+names+'. Keep the surrounding base color intact.');
        const glow='Like absorbed body serum, paint small broken soft-edged highlights on lit curves only. Keep contrast low, without white spots or mirror reflections.';
        say(s=>skin(s)&&!s.matte&&!s.wet,glow+' No droplets.');
        say(s=>skin(s)&&!s.matte&&s.wet,glow);
        if(c.bareHand)say(s=>skin(s)&&s.hand,'Draw a stylized 2D anime hand. Keep slender colored contours and simplified nails. When extended together, the middle finger reaches furthest. Preserve the pose and foreshortening. Describe knuckles with one soft cel shadow. Keep skin smooth and untextured.');
        if(c.bareFoot)say(s=>skin(s)&&s.foot,'Simplify the foot with a flowing arch, a soft heel curve and short tapered toe lines.');
    } else if(c.skin&&(!c.detail||hand)){
        say(s=>skin(s)&&!s.gray,'Keep each skin tone. Give smooth anime skin soft contours and a warm halftone around the turn.');
        say(s=>skin(s)&&s.gray,'Use soft monochrome halftones on smooth anime skin.');
        say(s=>skin(s)&&!s.neutral&&!s.dark,'Lay a soft, translucent petal pink half-shadow over rounded forms, rich coral at the turn fading into the base color. Keep it plush and tender.');
        say(s=>skin(s)&&!s.neutral&&s.dark,'Deepen the soft half-shadow with muted rose, keeping the rich base tone.');
        const glow='Paint a distinct oil sheen only on lit skin. For a glossy film, break a few soft-edged highlights into uneven patches. Add a bright curved stroke and a smaller white accent within the strongest patch. Keep shadows free of shine.';
        say(s=>skin(s)&&!s.matte&&!s.wet,glow+' No droplets.');
        say(s=>skin(s)&&!s.matte&&s.wet,glow);
        say(s=>skin(s)&&!s.neutral&&!s.matte,'Thin backlit edges pick up a soft rose tint.');
        // Portrait accents stay local to the visible cheek. Do not add an
        // extra gloss instruction on a hand study, a mask or a full figure.
        if(c.portrait&&!c.detail&&!c.back&&!c.coveredFace){
            const cheek=s=>skin(s)&&s.cheek;
            say(s=>cheek(s)&&!s.neutral&&!s.dark,'Feather translucent warm pink across the cheeks, most saturated below the eyes.');
            say(s=>cheek(s)&&!s.matte,'Pair two unequal white accents on the light-facing cheek. Keep the nose mark quiet.');
        }
        if(hand)say(skin,'Draw a stylized 2D anime hand. Use clean, slender colored outlines, rounded finger pads and simplified nails. Describe knuckles with one soft cel shadow. Keep skin perfectly smooth and untextured. Reserve fine surface detail for non-skin materials already in view.');
    }
    if(c.hair&&!c.detail){
        say(hair,'Keep the haircut, part and length.');
        say(s=>hair(s)&&!s.flat,'Build a full rounded crown with broad overlapping locks over a solid back mass. Draw flat colored shadow pockets only where locks cross.');
        say(s=>hair(s)&&s.flat,'Keep the stated low volume. Separate overlaps with narrow cast shadows within the existing outline.');
        say(s=>hair(s)&&s.curl,'Keep the existing curl or braid pattern. Group its interlocking sections with a single shaded underside.');
        say(s=>hair(s)&&!s.curl&&!s.flat,'Layer unequal tapered locks in front. Reserve translucent tips for a few fine wisps.');
        say(s=>hair(s)&&s.tail&&!s.flat&&!s.curl&&!c.face,'Fan the thick tail from its tie in uneven locks with a common shaded underside.');
        say(s=>hair(s)&&s.up&&!s.flat&&!c.face,'Wrap the gathered locks around the rounded updo in overlapping bands.');
        say(s=>hair(s)&&s.silver,'Use cool lavender-gray shadows under the pale layers.');
        say(s=>hair(s)&&!s.curl&&!s.mute,'Stagger fine wedge highlights in broken clusters. Leave most hair its local color.');
        say(s=>hair(s)&&s.fringe,'Taper the shadow beneath the fringe.');
    }
    return Array.from(groups,([k,v])=>(k?'For '+k+' only: ':'')+v.join(' '));
}
