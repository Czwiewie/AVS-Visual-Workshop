import {matchingCharacters} from '../identity.js';
const actions=/换上|换成|换了|换下|改穿|穿上|披上|穿回|脱下|脱去|脱掉|取下|摘下|卸下|戴上|系上|丢掉|转交|递给|交给|染成|剪短|剪去|剪掉|扎起|松开发|解开|解下|盘起|换装|更衣|重新梳|换穿|换回|捡起|收起|放下|扔下|穿好|戴回|脱掉|\b(?:changed into|put on|puts on|took off|takes off|removed|dyed|cut her hair)\b/i;
const uncertain=/差点|将要|准备|打算|想要|没有|并未|并没|不曾|还没|尚未|未曾|要是|假如|如果|以为|回想|曾经|本想|打算|没能|放弃|取消|明天|或许|可能|似乎|不肯|拒绝|没换|没脱|没穿|不换|不脱|不穿/;
const slots=[
 [/发型|发色|头发|发髻|长发|短发|刘海|马尾|辫子|染发|hair/i,/发色发质|具体发型|发长刘海/],
 [/外套|风衣|上衣|大衣|夹克|西装|衬衣|衬衫|jacket|coat|shirt/i,/上身外衣|连体外衣|中衣/],
 [/连衣裙|裙子|长裙|短裙|裤子|牛仔裤|dress|skirt|pants/i,/下装|连体外衣|连体中衣/],
 [/披肩|披风|斗篷|披帛|cape/i,/外罩/],[/袜|stocking/i,/丝袜/],[/靴|鞋|shoe|boot|heel/i,/鞋|足饰/],
 [/发夹|发卡|发饰|头绳|簪|发带|头饰|帽子|hairpin/i,/发饰|头面/],[/耳环|耳钉|耳坠|耳饰|earring/i,/耳饰/],
 [/项链|颈饰|围巾|丝巾|necklace/i,/颈饰/],[/手套|手镯|手环|腕表|腕带|手链|glove|bracelet/i,/手饰/],
 [/戒指|指环|ring\b/i,/指饰/],[/腰带|腰饰|皮带|belt/i,/腰饰/],[/眼镜|面具|口罩|glasses/i,/面饰/],
 [/胸针|胸饰|brooch/i,/胸饰/],[/脚链|足镯|足环/i,/足饰/],[/臂钏|臂环/i,/臂饰/]
];
// Keep the exact cut point. Repeated short source quotes are not unique evidence.
export function frameEvidence(input,scene,end){
    const body=input.selectedReply??'',q=scene?.sourceQuote;
    if(!Number.isInteger(end)&&q&&body.indexOf(q)>=0&&body.indexOf(q)===body.lastIndexOf(q))end=body.indexOf(q)+q.length;
    if(!Number.isInteger(end)||end<0||end>=body.length)return {input,after:''};
    return {input:{...input,selectedReply:body.slice(0,end)},after:body.slice(end)};
}
export function changedLater(after,people,id){
    const affected=new Set();let actor='';
    if(!after)return ()=>false;
    const body=after.replace(/“[^”]*”|「[^」]*」|“[^”]*$/gu,' ');
    for(const clause of body.split(/[。！？!?\n，；;,]/u)){
        const names=matchingCharacters(people,clause);
        if(names.length)actor=names.length===1?names[0]:'';
        else if(/^(?:她们|两人|二人|众人|所有人|其余人)/u.test(clause.trim()))actor='';
        if(actor&&actor!==id||!actions.test(clause)||uncertain.test(clause))continue;
        let found=false;
        for(const [re,key]of slots)if(re.test(clause)){affected.add(key);found=true;}
        if(!found||/全套|换装|更衣|整套/.test(clause))affected.add('wear');
    }
    return e=>[...affected].some(r=>r==='wear'?e.wear:r.test(e.key));
}
