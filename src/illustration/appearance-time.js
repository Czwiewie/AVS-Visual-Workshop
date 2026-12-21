import {displaySide} from './design-details.js';
import {matchingCharacters} from '../identity.js';
const actions=/变身|形态改变|切换形态|身体缩小|身形变化|体型变化|body transformation|shapeshift|换上|换成|换了|换下|改穿|穿上|披上|穿回|摘掉|褪去|松开|脱下|脱去|脱掉|取下|摘下|卸下|戴上|系上|丢掉|转交|递给|交给|染成|剪短|剪去|剪掉|扎起|松开发|解开|解下|盘起|换装|更衣|重新梳|换穿|换回|捡起|收起|放下|扔下|穿好|戴回|脱掉|\b(?:changed into|put on|puts on|took off|takes off|removed|dyed|cut her hair)\b/i;
const uncertain=/差点|将要|准备|打算|想要|没有|并未|并没|不曾|还没|尚未|未曾|要是|假如|如果|以为|回想|曾经|本想|打算|没能|放弃|取消|明天|或许|可能|似乎|不肯|拒绝|没换|没摘|没取|没卸|没脱|没穿|未摘|未取|未卸|未脱|不换|不脱|不穿/;
const slots=[
 [/变身|形态改变|切换形态|身体缩小|身形变化|体型变化|body transformation|shapeshift/i,/身高|整体身形|胸型|腰腹|臀胯|胯臀|双腿/],
 [/发型|发色|头发|发髻|长发|短发|刘海|马尾|辫子|染发|hair/i,/发色发质|具体发型|发长刘海/],
 [/外套|风衣|上衣|大衣|夹克|西装|衬衣|衬衫|jacket|coat|shirt/i,/上身外衣|连体外衣|中衣/],
 [/连衣裙|裙子|长裙|短裙|裤子|牛仔裤|dress|skirt|pants/i,/下装|连体外衣|连体中衣/],
 [/披肩|披风|斗篷|披帛|cape/i,/外罩/],[/袜|stocking/i,/丝袜/],[/靴|鞋|shoe|boot|heel/i,/鞋/],
 [/插梳|发梳|发钗|发夹|发卡|发饰|头绳|簪|发带|头饰|帽子|hairpin/i,/发饰|头面/],[/耳环|耳钉|耳坠|耳饰|earring/i,/耳饰/],
 [/颈圈|颈环|项圈|项链|颈饰|围巾|丝巾|necklace/i,/颈饰/],[/腕镯|手套|手镯|手环|腕表|腕带|手链|glove|bracelet/i,/手饰/],
 [/戒指|指环|ring\b/i,/指饰/],[/腰带|腰饰|皮带|belt/i,/腰饰/],[/眼镜|面具|口罩|glasses/i,/面饰/],
 [/胸链|胸针|胸饰|brooch/i,/胸饰/],[/脚链|踝链|足链|足镯|足环/i,/足饰/],[/腿饰|腿环|腿链/i,/腿饰/],[/臂钏|臂环/i,/臂饰/]
];
// Keep the exact cut point. Repeated short source quotes are not unique evidence.
export function frameEvidence(input,scene,end){
    const body=input.selectedReply??'',q=scene?.sourceQuote;
    if(!Number.isInteger(end)&&q&&body.indexOf(q)>=0&&body.indexOf(q)===body.lastIndexOf(q))end=body.indexOf(q)+q.length;
    if(!Number.isInteger(end)||end<0||end>=body.length)return {input,after:''};
    return {input:{...input,selectedReply:body.slice(0,end)},after:body.slice(end)};
}
const itemKinds=[
    ['手饰',/手套|gloves?/i],['手饰',/手镯|腕镯|手环|腕带|手链|腕表|bracelet/i],
    ['胸饰',/胸链|胸前链|chest chain/i],['胸饰',/胸针|徽章|brooch/i],
    ['发饰',/发梳|插梳|梳子|hair comb/i],['发饰',/头绳|发带|发绳|hair ribbon/i],
    ['发饰',/发钗|发簪|簪子|发夹|发卡|hairpin/i],['耳饰',/耳坠|耳环|耳钉|earring/i],
    ['足饰',/脚链|踝链|足链|anklet/i],
    ['腿饰',/腿环|腿链|garter band/i],['颈饰',/颈圈|项圈|颈环|choker/i],['颈饰',/项链|necklace/i]
];
const all=/全套|换装|更衣|整套|new outfit/i;
function primary(clause){
    return clause.replace(/(?:带有?|固定的?|附带|一体式?)?(?:脚链|踝链|足链)(?=.{0,10}(?:鞋|靴))/gu,'')
        .replace(/(?:固定的?|一体式?)?腿环(?=.{0,10}袜)/gu,'');
}
// A slot can contain multiple independent objects. A side is the character's
// own side. A mirror or a switch of screen position never swaps item owners.
export function itemApplies(e,value){
    if(!e.wear||all.test(value))return true;
    if(!e.plain&&!e.itemId&&!e.side)return true;
    const key=e.key==='鞋履'?'高跟鞋':e.key;
    const specs=itemKinds.filter(([k])=>key===k);
    const own=specs.filter(([,re])=>re.test(e.plain||''));
    const side=e.side||displaySide(e.plain);
    return value.split(/(?:并且|然后|随后|接着|并|又|同时|以及|、|而后|再)/u).some(piece=>{
        const clause=primary(piece);
        const explicit=clause.match(/(?:item[_ ]?id|编号|物品ID)\s*[:：#=]?\s*([a-z0-9_.-]+)/i);
        if(explicit&&e.itemId)return explicit[1]===String(e.itemId);
        const named=slots.filter(([re])=>re.test(clause));
        if(named.length&&!named.some(([,test])=>test.test(key)))return false;
        const target=displaySide(clause);
        if(target&&side&&target!=='双'&&side!=='双'&&side!==target)return false;
        if(own.length&&specs.some(([,re])=>re.test(clause))&&!own.some(([,re])=>re.test(clause)))return false;
        return true;
    });
}
export function changedLater(after,people,id){
    const affected=[];let actor='';
    if(!after)return ()=>false;
    const body=after.replace(/“[^”]*”|「[^」]*」|“[^”]*$/gu,' ');
    for(const value of body.split(/[。！？!?\n，；;,]|(?:并且|接着|随后|然后|同时|并|却|又|再)(?=脱|摘|取|卸|解|戴|穿|换)/u)){
        const names=matchingCharacters(people,value);
        if(names.length)actor=names.length===1?names[0]:'';
        else if(/^(?:她们|两人|二人|众人|所有人|其余人)/u.test(value.trim()))actor='';
        if(actor&&actor!==id||!actions.test(value)||uncertain.test(value))continue;
        const clause=primary(value);
        const keys=slots.filter(([re])=>re.test(clause)).map(([,key])=>key);
        affected.push(e=>(keys.some(key=>key.test(e.key))||e.wear&&(!keys.length||all.test(clause)))&&itemApplies(e,clause));
    }
    return e=>affected.some(match=>match(e));
}
