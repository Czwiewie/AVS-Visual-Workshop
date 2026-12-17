// Local, advisory only. Exclude negative text and intentionally off-frame archive descriptions.
export function portraitWarnings(plan={},design={}){
    if(design.manual)return [];
    const out=[];
    const visible=(...keys)=>keys.map(k=>String(plan[k]??'')).join('，')
        .split(/[。！；，,;\n]/).filter(s=>!/(?:避免|无需|不要|禁止|去掉|不画|别画|不出现|不含|\b(?:no|not|without|avoid|exclude)\b)/i.test(s)).join(' ');
    const framing=visible('framing','camera','layout');
    const pose=visible('pose','focus'),scene=visible('base','layout');
    const head=/头像|头肩|脸部特写|面部特写|\b(head(?:shot|.and.shoulders)|face close[- ]?up|bust portrait)\b/i.test(framing);
    const half=/半身|腰部以上|\b(waist[- ]up|upper body|half[- ]body)\b/i.test(framing);
    const full=/全身|从头到脚|\b(full[- ]body|head to (?:toe|shoes))\b/i.test(framing);
    if([head,half,full].filter(Boolean).length>1)out.push('景别与机位不一致，统一头像、半身或全身取景。');
    if((head||half)&&/脚尖|脚步|鞋底|脚踝|鞋跟|\b(feet|toes?|footwork|ankles?|heels?)\b/i.test(pose))
        out.push('当前取景可能裁掉脚部动作，可调整景别或视觉重点。');
    if(head&&/举起|手握|握住|递给|托着|手势|\b(gestur\w*|hands?|grip\w*|holding)\b/i.test(pose))
        out.push('头肩取景含手部动作，请确认手和接触点在画内。');
    if(/双人合照|两位主角|两人并肩|\b(two (?:main )?(?:characters|girls|women|people)|group portrait)\b/i.test(scene))
        out.push('场景包含多名主体，请核对选定角色和配角的主次。');
    if(/水印|醒目标题|\b(watermark|large caption|title text|logo overlay)\b/i.test(scene))
        out.push('场景含文字或标志要求，请核对是否与负向词冲突。');
    if(!String(plan.appearance??'').trim())out.push('人物外貌为空，请补充可辨认的面部与头发特征。');
    return out;
}
