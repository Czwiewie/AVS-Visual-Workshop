import {pieceWords,designIssue,drawingText,ornaments as itemOrnaments} from './design-details.js';
import {shapeField,shapeWords,shapeOccupied} from './body-shape.js';
// Local fallback for complete, literal facts only. Never scan a paragraph
// looking for a colour: it could describe the past, a reflection or a negation.
const colors = {
    银白:'silver-white',银灰:'silver-gray',银:'silver',纯白:'white',雪白:'white',白:'white',
    乌黑:'black',墨黑:'black',黑:'black',灰:'gray',金:'gold',浅金:'light gold',琥珀:'amber',
    褐:'brown',深棕:'dark brown',棕:'brown',红:'red',深红:'dark red',粉:'pink',粉红:'pink',
    紫:'purple',淡紫:'lavender',蔚蓝:'sky blue',蓝:'blue',深蓝:'dark blue',藏蓝:'navy blue',
    水蓝:'aqua',浅蓝:'light blue',青绿:'teal',翠绿:'emerald green',碧绿:'green',绿:'green',
    暗红:'dark red',绯红:'crimson',黄:'yellow',淡黄:'pale yellow',橙:'orange',米白:'ivory',米:'beige',酒红:'burgundy'
};
const styles = {
    低髻:'low bun',低发髻:'low bun',高发髻:'high bun',半束发:'half updo',半扎发:'half updo',高髻:'high bun',
    编发盘髻:'braided bun',编发低髻:'low braided bun',侧编发:'side braid',侧辫:'side braid',鱼骨辫:'fishtail braid',
    法式编发:'french braid',双环髻:'double looped buns',双髻:'double bun',飞天髻:'high looped bun',公主切:'hime cut',
    高马尾:'high ponytail',低马尾:'low ponytail',单马尾:'ponytail',马尾辫:'ponytail',马尾:'ponytail',
    双马尾:'twintails',低双马尾:'low twintails',双辫:'twin braids',单麻花辫:'single braid',侧马尾:'side ponytail',
    齐刘海:'blunt bangs',空气刘海:'wispy bangs',斜刘海:'swept bangs',中分:'parted bangs',
    齐耳短发:'bob cut',波波头:'bob cut',短发:'short hair',及肩发:'shoulder-length hair',齐肩发:'shoulder-length hair',
    长发:'long hair',长直发:'long straight hair',直发:'straight hair',卷发:'curly hair',长卷发:'long curly hair',
    披肩长发:'long hair down',披发:'hair down',盘发:'hair up',丸子头:'hair bun',双丸子头:'double bun',
    姬发式:'hime cut',波浪卷发:'wavy hair',长波浪发:'long wavy hair',及腰长发:'waist-length hair'
};
const skinTones={
    白皙:'fair skin',白皙肤色:'fair skin',白皙肌肤:'fair skin',白皙细腻:'fair skin',冷白:'cool fair skin',瓷白:'porcelain skin',
    暖白:'warm fair skin',象牙白:'ivory skin',浅棕:'light brown skin',小麦:'wheat-toned skin',古铜:'bronze skin',
    棕:'brown skin',深棕:'dark brown skin',深褐:'dark brown skin',黝黑:'dark skin'
};
const fabrics={真丝:'silk',丝绸:'silk',缎面:'satin',棉质:'cotton',纯棉:'cotton',亚麻:'linen',羊毛:'wool',
    雪纺:'chiffon',薄纱:'sheer',丝绒:'velvet',天鹅绒:'velvet',皮革:'leather',皮质:'leather',
    纯银:'sterling silver',金属:'metal',珍珠:'pearl',翡翠:'jade',水晶:'crystal'};
const forms={
    脸型轮廓:{鹅蛋脸:'oval face',椭圆脸:'oval face',圆脸:'round face',瓜子脸:'tapered oval face',心形脸:'heart-shaped face',心型脸:'heart-shaped face',小圆脸:'round face'},
    眼型与眼神:{杏眼:'almond-shaped eyes',杏仁眼:'almond-shaped eyes',上挑眼:'upturned eyes',下垂眼:'droopy eyes',丹凤眼:'elongated upturned eyes',凤眼:'upturned eyes',桃花眼:'soft curved eyes',瑞凤眼:'elongated upturned eyes',狐狸眼:'upturned eyes',猫眼:'catlike eyes'},
    眉形与眉妆:{柳叶眉:'slender arched eyebrows',远山眉:'soft arched eyebrows',弦月眉:'crescent eyebrows',新月眉:'crescent eyebrows',弯月眉:'crescent eyebrows',平直眉:'straight eyebrows',一字眉:'straight eyebrows',剑眉:'angled eyebrows'},
    唇型与唇妆:{花瓣唇:'petal-shaped lips',弓形唇:'cupid bow lips',弓唇:'cupid bow lips',爱心唇:'heart-shaped lips',樱桃唇:'small full lips',微笑唇:'upturned lips',M形唇:'cupid bow lips'},
    鼻型:{直鼻:'straight nose',小翘鼻:'small upturned nose',翘鼻:'upturned nose',小直鼻:'small straight nose',直挺鼻:'straight nose'},
    眼妆:{眼尾一道酒红细线:'thin burgundy eyeliner',酒红眼线:'burgundy eyeliner',上扬眼线:'winged eyeliner',细眼线:'thin eyeliner',黑色眼线:'black eyeliner'}
};
function complexHair(value){
    const parts=value.split(/[，。；,;、]/).map(t=>t.trim()).filter(Boolean);
    const first=parts.shift()?.replace(/^(?:发型[：:]?)?(?:(?:人物)?[左右](?:侧|边|耳后))?/u,'');
    const base=styles[first];
    if(typeof base!=='string')return [];
    const tags=[base];
    for(const s of parts){
        if(/^(?:发梢|发尾|尾端|尾梢)(?:微微|略微|稍|微|轻轻)?内卷$/u.test(s))tags.push('inward-curled hair ends');
        else if(/^(?:发梢|发尾|尾端|尾梢)(?:微微|略微|稍|微|轻轻)?外翘$/u.test(s))tags.push('flipped hair ends');
        else if(/刘海$/.test(s)&&typeof styles[s]==='string')tags.push(styles[s]);
        else if(/假发|染|发色|发型|辫|马尾|短发|长发|双髻|盘发|[红黄蓝紫白黑金银灰绿棕]/.test(s))return [];
    }
    return [...new Set(tags)];
}
const clothes = {
    礼裙:'gown',长礼裙:'long gown',礼服:'gown',鱼尾裙:'mermaid skirt',旗袍:'cheongsam',吊带裙:'strappy dress',
    短斗篷:'short cape',披帛:'draped scarf',一字肩连衣裙:'off-shoulder dress',燕尾服:'tailcoat',马甲:'waistcoat',
    短外套:'jacket',外套:'jacket',夹克:'jacket',西装外套:'blazer',大衣:'coat',风衣:'trench coat',
    衬衫:'shirt',衬衣:'shirt',短袖衬衫:'short-sleeved shirt',长袖衬衫:'long-sleeved shirt',毛衣:'sweater',针织衫:'knit sweater',
    上衣:'top',连帽衫:'hoodie',卫衣:'sweatshirt',背心:'tank top',连衣裙:'dress',长裙:'long skirt',
    短裙:'short skirt',半身裙:'skirt',百褶裙:'pleated skirt',长裤:'pants',牛仔裤:'jeans',短裤:'shorts',
    围巾:'scarf',领带:'necktie',领结:'bow tie',蝴蝶结:'bow',披肩:'shawl',披风:'cape',斗篷:'cloak',
    手套:'gloves',连裤袜:'pantyhose',丝袜:'stockings',长筒袜:'thighhighs',短袜:'socks',
    高跟鞋:'high heels',平底鞋:'flats',运动鞋:'sneakers',短靴:'boots',长靴:'tall boots',皮靴:'leather boots',
    发夹:'hairclip',发卡:'hairclip',发箍:'headband',发带:'hair ribbon',发簪:'hair stick',缎带:'ribbon',
    耳钉:'stud earrings',耳环:'earrings',项链:'necklace',吊坠:'pendant',手镯:'bangle',手链:'bracelet',
    戒指:'ring',眼镜:'glasses',腰带:'belt',贝雷帽:'beret',胸针:'brooch'
};
const ornaments={'星形':'star','星型':'star','星星':'star','月牙形':'crescent','心形':'heart','蝴蝶形':'butterfly','花形':'flower'};
function garment(value) {
    const noun=Object.keys(clothes).sort((a,b)=>b.length-a.length).find(k=>value.endsWith(k));
    if(!noun)return '';
    let rest=value.slice(0,-noun.length);
    const shape=Object.keys(ornaments).find(k=>rest.startsWith(k)||rest.endsWith(k));
    if(shape)rest=rest.replace(shape,'');
    const fabric=Object.keys(fabrics).find(k=>rest.startsWith(k)||rest.endsWith(k));
    if(fabric)rest=rest.replace(fabric,'');
    const color=rest&&colors[rest.replace(/色$/,'')];
    if(rest&&typeof color!=='string')return '';
    return [color,ornaments[shape],fabrics[fabric],clothes[noun]].filter(Boolean).join(' ');
}
export function literalWords(field,value,wear) {
    if(typeof value!=='string'||!value.trim()||value.length>64)return [];
    const parts=value.trim().replace(/[。.]$/,'').split(/[、，,；;]/).map(t=>t.trim());
    if(parts.length>4)return [];
    const tags=parts.map(word=>{
        // Strip only an explicit label for this field. No substring searching.
        if(field==='肤色与肌肤质感')return skinTones[word.replace(/^肤色[：:为]?/,'').replace(/色$/,'')];
        if(field==='发色发质')word=word.replace(/^发色[：:]/,'');
        if(field==='虹膜与瞳孔')word=word.replace(/^(?:虹膜颜色|瞳色|虹膜)[：:]/,'');
        if(field==='具体发型')word=word.replace(/^发型[：:]/,'');
        if(wear)return garment(word);
        if(field==='发色发质'||field==='虹膜与瞳孔'){
            const hair=field==='发色发质';
            const color=colors[word.replace(hair?/^(?:发色为?)|(?:头发|发丝|发)$/g:/^(?:虹膜为?|瞳色为?)|(?:眼睛|眼瞳|瞳|眼|虹膜)$/g,'').replace(/色$/,'')];
            return typeof color==='string'&&((hair&&color==='gold'?'blonde':color)+(hair?' hair':' eyes'));
        }
        if(['具体发型','发长刘海与鬓发'].includes(field))return styles[word];
        if(Object.hasOwn(forms,field))return forms[field][word.replace(/^(?:脸型|眼型|眉型|眉形|唇型|鼻型)[：:为]/u,'')];
    });
    if(!tags.every(tag=>typeof tag==='string'&&tag))return [];
    const unique=[...new Set(tags)];
    if(unique.length>1&&['发色发质','虹膜与瞳孔','肤色与肌肤质感'].includes(field))return [];
    return unique;
}

// Allow structured phrases with an exact leading fact plus texture details.
// Reject temporal or speculative prose and mixed colours as an automatic source.
export function factWords(field,value,wear,detail){
    if(wear){value=drawingText(value);if(designIssue(field,value,detail))return [];}
    if(!wear&&shapeField(field))return shapeWords(field,value);
    if(field==='肌肤色泽与质感')field='肤色与肌肤质感';
    if(field==='发色发质'&&typeof value==='string'){
        const streak=value.match(/^([一-龥]{1,5})[，,；;](?:发束内侧|内层|里层|发尾)(?:藏|有|带)?(?:一[道缕])?([一-龥]{1,3}?)色?挑染[。.]?$/u);
        if(streak){
            const origin=literalWords(field,streak[1],false),color=colors[streak[2]];
            if(origin.length===1&&typeof color==='string')return [...origin,color+' inner streak'];
        }
    }
    const whole=literalWords(field,value,wear);
    if(whole.length&&wear&&detail){
        const withDetails=pieceWords(field,value,detail);
        if(withDetails.length)return withDetails;
    }
    if(whole.length||typeof value!=='string'||!value||value.length>420||/不|未|没有|已|曾|改|时而|之前|原|往日|过往|或|似乎|可能|转为|变|换|褪|渐变|挑染|异色|不同|脱|取下|摘下|落在|放在|搭在|手持|像是|反射|倒映|遮住|染成|假发|美瞳|摘掉|应为|假如|想象|推测|未知/.test(value))return whole;
    if(wear){
        const tags=pieceWords(field,value,detail);
        if(tags.length)return tags;
        const [head,...other]=value.split(/[，,；;。]/);
        if(other.length&&/外衣|中衣|下装|披搭|饰/.test(field)&&other.every(c=>!c||/^(?:袖口|领口|裙摆|手背|腕口|腰侧|胸前|前襟|下摆|肩头)/.test(c))){
            const primary=garment(head.trim());
            if(primary)return [primary,...itemOrnaments(value,detail,field)];
        }
    }
    if(['具体发型','发长刘海与鬓发'].includes(field)){
        const tags=complexHair(value);
        if(tags.length)return tags;
    }
    const [first,...rest]=value.split(/[，。；,;、]/);
    if(field==='发色发质'&&!rest.some(t=>/[银白黑金灰绿蓝红紫棕褐橙青粉黄]|颜色|发色|头发|长发|短发/.test(t))){
        const hair=first.trim().match(/^(?:发色[为：:]?)?([一-龥]{1,3}?)色?(长直发|长卷发|及腰长发|长发|短发|直发|卷发)$/);
        if(hair){
            const base=literalWords(field,hair[1],false);
            if(base.length)return [...base,styles[hair[2]]];
        }
    }
    if(!first||!rest.length)return [];
    if(rest.some(t=>/(?:发色|颜色|银|白|黑|金|灰|绿|蓝|红|紫|棕|褐|橙|青|粉|黄|色|双瞳|头发|假发|发型|辫|马尾|短发|长发)/.test(t)))return [];
    return literalWords(field,first,wear);
}

export const normalText=value=>String(value??'').toLowerCase().replace(/[_\s-]+/g,' ').trim();
export function includesCue(value,cue) {
    // Whole words, including inside NAI weights; "short hair" ≠ "short hairclip".
    return (' '+normalText(value).replace(/[^a-z0-9 ]/g,' ').replace(/ +/g,' ')+' ').includes(' '+normalText(cue)+' ');
}
const incompatible=[
    /\b(?:fair|porcelain|dark|pale|brown|bronze|tanned|tan|ivory|olive|light|white|black|deep|wheat toned)(?: [a-z]+){0,2} skin\b|\b(?:complexion|skin tone)\b/,
    /\b(?:silver|white|black|blonde|blond|gold|golden|brunette|brown|auburn|red|pink|green|blue|orange|purple|gray|grey|aqua|lavender|teal|burgundy|navy|ivory|yellow|violet|platinum|raven|ginger|chestnut|crimson|turquoise|lilac|indigo)(?: [a-z]+){0,2} hair\b/,
    /\b(?:(?:silver|white|black|gold|golden|brown|amber|red|pink|green|blue|orange|purple|gray|grey|aqua|lavender|teal|burgundy|navy|ivory|yellow|violet|crimson|turquoise|lilac|indigo|emerald|hazel|ruby|sapphire|jade|copper)(?: [a-z]+)? (?:eyes?|iris|irises)|heterochromia)\b/,
    /\b(?:eyebrows|brows)\b/,/\blips\b/,/\bnose\b/,/\b(?:gloves?|bare hands)\b/,
    /\b(?:almond shaped|upturned|droopy|round|downturned|narrow|wide|catlike|curved) eyes\b/,
    /\b(?:ponytail|twintails|hair down|hair up|braids?|bun|bob cut|pixie cut|buzz cut|bald)\b/,
    /\b(?:long|short|medium|shoulder length|waist length)(?: straight| curly| wavy)? hair\b/,
    /\b(?:bangs|forehead)\b/,/\b(?:straight|wavy|curly) hair\b/,/\b(?:oval|round|heart shaped) face\b/,
    /\b(?:dress|gown|kimono|uniform|jumpsuit)\b/,/\b(?:coat|jacket|blazer|hoodie|cloak|cape|raincoat)\b/,
    /\b(?:shirt|top|sweater|blouse|vest)\b/,/\b(?:pants|jeans|shorts|skirt)\b/,
    /\b(?:shoes?|boots?|heels?|flats|loafers|sandals|sneakers|barefoot)\b/,/\b(?:stockings|pantyhose|socks|thighhighs|bodystocking|bare legs)\b/,
    /\b(?:hairclip|hair clip|hairpin|hair ribbon|headband|hair ornament|hair stick)\b/,
    /\b(?:scarf|choker|necktie|bow tie|necklace)\b/,/\b(?:rings?|band on [a-z ]*finger)\b/,
    /\b(?:bangles?|bracelets?|wristwatch|watch)\b/,/\b(?:earrings?|ear studs?)\b/
];
export function occupied(cue,value) {
    const current=normalText(value),tag=normalText(cue);
    const occupiedShape=shapeOccupied(tag,current);
    if(occupiedShape!==undefined)return occupiedShape;
    const noun=tag.split(' ').at(-1);
    if(!['hair','eyes','face','cut','down','up','bun'].includes(noun)&&includesCue(current,noun))return true;
    if(/\bskin$/.test(tag)&&/肤色|肌肤|冷白皮|小麦色|白皙/.test(current))return true;
    if(/\beyes$/.test(tag)&&/眼瞳|瞳色|虹膜|[黑白蓝紫金粉红绿棕]瞳/.test(current))return true;
    if(/\bhair$/.test(tag)&&/发色|[黑白金银红蓝粉绿棕紫](?:色)?[长短直卷]*发(?!夹|饰|卡)/.test(current))return true;
    return incompatible.some(re=>re.test(tag)&&re.test(current))||
        (/\b(?:pants|jeans|skirt|shorts|shirt|blouse|sweater)\b/.test(tag)&&/\b(?:dress|kimono|jumpsuit|gown)\b/.test(current))||
        (/\b(?:bob cut|short hair)\b/.test(tag)&&/\b(?:ponytail|long hair|twintails)\b/.test(current))||
        (/\b(?:ponytail|long hair|twintails)\b/.test(tag)&&/\b(?:bob cut|short hair|hair down)\b/.test(current));
}
