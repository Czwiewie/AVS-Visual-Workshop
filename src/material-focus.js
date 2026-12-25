// Light describes a material the plan already names. Never infer from colour or add jewellery.
const surfaces=[
 [/雪纺|薄纱|欧根纱|\b(chiffon|organza|gauze)\b/i,'Layered sheer fabric darkens at overlaps, light comes through free edges','sheer edge light, deeper overlapping folds'],
 [/丝绸|真丝|绸缎|缎面|\b(silk|satin)\b/i,'Tapered bands of sheen follow the curved cloth, broken at seams','curved satin sheen, soft fold shadows'],
 [/蕾丝|\blace\b/i,'Small gaps between lace threads, quiet shadow on the layer beneath','fine lace openings, soft contact shadows'],
 [/天鹅绒|丝绒|\bvelvet\b/i,'Velvet absorbs light across the pile with a soft bloom along turned edges','matte velvet, soft pile highlights'],
 [/金属|银饰|黄铜|铁扣|钢制|\b(metal(?:lic)?|steel|brass|bronze)\b/i,'Sharp glints on rigid metal bevels against clean dark reflection shapes','crisp metal bevel glints, hard reflection edges'],
 [/宝石|水晶|玻璃|\b(gemstone|jewel|crystal|glass)s?\b/i,'A small glint at the rim, refracted accent inside the transparent edge','tiny edge glint, controlled internal refraction'],
 [/皮革|真皮|\bleather\b/i,'Broad muted reflections bend over leather with fine creases at flex points','subtle leather grain, broad curved highlights']
];
const lower=/裙摆|裤脚|鞋|长靴|脚踝|\b(boots?|shoes?|heels?|anklets?|trousers|skirt|stockings?)\b/i;
const head=/发夹|发饰|耳饰|耳环|领口|项链|\b(hairpin|earring|collar|necklace)s?\b/i;
export function materialFocus(fields,design,context={}){
    if(design.manual||context.artist||context.referenceStyle||context.template||design.borrowedStyle||
        design.fields?.lighting||Object.hasOwn(design.promptOverrides??{},'lighting')||
        context.observations?.some(x=>['composite','lighting','style'].includes(x.type)))return '';
    if(/无光|消光|哑光|不反光|逆光剪影|\b(matte|flat lighting|no highlights?|silhouette)\b/i.test([design.brief,fields.lighting,fields.outfit].join(' ')))return '';
    const pieces=String(fields.outfit||'').split(/[,，。;；\n]/);
    for(const piece of pieces){
        if(/(?:不戴|去掉|移除|无|并非|非|脱下|不要)|\b(?:no|without|discarded|removed|not)\b/i.test(piece))continue;
        if(design.composition==='head'&&!head.test(piece))continue;
        if(['head','half'].includes(design.composition)&&lower.test(piece))continue;
        const hit=surfaces.find(([match])=>match.test(piece));
        if(hit)return hit[context.tags?2:1];
    }
    return '';
}
