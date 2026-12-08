export const EXCERPT_VARIANTS=Object.freeze({
    excerpt:'剧情摘录',timeline:'时间线',annotation:'批注',monologue:'心声',photo:'相纸'
});
export const EXCERPT_SUGGESTION_LIMIT=600;

export function excerptSuggestionInput(text,variant) {
    if(!Object.hasOwn(EXCERPT_VARIANTS,variant))throw Error('请选择有效的卡片样式。');
    const excerpt=typeof text==='string'?text.trim():'';
    if(!excerpt || excerpt.length>3600)throw Error('请填写 1 至 3600 字的摘录，再请求补写。');
    return {variant,excerpt};
}

export function normalizeExcerptSuggestion(value) {
    const note=typeof value?.note==='string'?value.note.trim():'';
    if(!note || note.length>EXCERPT_SUGGESTION_LIMIT)throw Error('提示词服务未返回 600 字以内的补充建议。');
    excerptLines(note,26,56);
    return note;
}

const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[char]));
export function excerptLines(value,width=26,max=180) {
    if(!Number.isInteger(width)||width<1||!Number.isInteger(max)||max<1)throw Error('卡片行宽或行数无效。');
    const lines=[];
    for(const paragraph of String(value??'').replace(/\r\n?/g,'\n').split('\n')){
        const chars=Array.from(paragraph);if(!chars.length)lines.push('');
        if(lines.length>max)throw Error('摘录过长，请分成多张卡片。');
        while(chars.length){lines.push(chars.splice(0,width).join(''));if(lines.length>max)throw Error('摘录过长，请分成多张卡片。');}
    }
    return lines;
}
export async function excerptSvg({title,text,image,theme='default',variant='excerpt',note='',date}={}) {
    const body=String(text??'').trim();if(!body)throw Error('请先选择或填写摘录文字。');
    if(body.length>12000)throw Error('摘录过长，请分成多张卡片。');
    if(!Object.hasOwn(EXCERPT_VARIANTS,variant))throw Error('请选择有效的卡片样式。');
    const heading=title?.trim()||EXCERPT_VARIANTS[variant];
    const annotation=String(note??'').trim();
    if(annotation.length>1800)throw Error('补充文字请控制在1800字以内。');
    const lines=excerptLines(body,26,145);
    const noteLines=annotation?excerptLines(annotation,26,56):[];
    const dark=theme==='night',background=dark?'#152238':'#ffffff',ink=dark?'#e6f3ff':'#263e53';
    let imageMarkup='',imageHeight=0;
    if(image){
        if(!(image instanceof Blob)||!['image/png','image/jpeg','image/webp'].includes(image.type)||image.size>16*1024*1024)throw Error('摘录配图请用16 MiB以内的PNG、JPG或WebP。');
        const bytes=new Uint8Array(await image.arrayBuffer());let value='';for(let index=0;index<bytes.length;index+=32768)value+=String.fromCharCode(...bytes.subarray(index,index+32768));
        imageHeight=360;imageMarkup='<image x="40" y="112" width="640" height="320" preserveAspectRatio="xMidYMid meet" href="data:'+image.type+';base64,'+btoa(value)+'"/>';
    }
    const accent={excerpt:'#48bde3',timeline:'#438ed5',annotation:'#ca8538',monologue:'#a17bc8',photo:'#579889'}[variant];
    const y=130+imageHeight,noteY=y+lines.length*35+20,height=Math.max(320,noteY+noteLines.length*32+55);
    const bodyX=variant==='timeline'?65:42;
    const svg='<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="720" height="'+height+'" viewBox="0 0 720 '+height+'">'+
        '<rect width="720" height="'+height+'" fill="'+background+'"/><path d="M40 40h7v45h-7Z" fill="'+accent+'"/>'+ 
        '<text x="62" y="72" fill="'+ink+'" font-family="sans-serif" font-size="27" font-weight="500">'+escape(Array.from(heading).slice(0,24).join(''))+'</text>'+imageMarkup+
        (variant==='timeline'?'<path d="M45 '+(y-20)+'V'+(y+(lines.length-1)*35)+'" stroke="'+accent+'" stroke-width="3"/>':'')+
        lines.map((line,index)=>'<text x="'+bodyX+'" y="'+(y+index*35)+'" fill="'+ink+'" font-family="sans-serif" font-size="24">'+escape(line)+'</text>').join('')+
        noteLines.map((line,index)=>'<text x="42" y="'+(noteY+index*32)+'" fill="'+ink+'" font-family="sans-serif" font-size="22">'+escape(line)+'</text>').join('')+
        '<text x="42" y="'+(height-30)+'" fill="'+ink+'" font-family="sans-serif" font-size="14">AVS · '+escape(EXCERPT_VARIANTS[variant]+(date?' · '+date:''))+'</text></svg>';
    return new Blob([svg],{type:'image/svg+xml'});
}

export async function excerptPng(host,options) {
    const svg=await excerptSvg(options),url=host.URL.createObjectURL(svg);
    try{
        const image=new host.Image();await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('卡片预览失败，仍可导出SVG。'));image.src=url;});
        const canvas=host.document.createElement('canvas');canvas.width=image.naturalWidth;canvas.height=image.naturalHeight;
        const context=canvas.getContext('2d');if(!context)throw Error('当前浏览器不能导出PNG，请改用SVG。');context.drawImage(image,0,0);
        return await new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('PNG导出失败，请改用SVG。')),'image/png'));
    }finally{host.URL.revokeObjectURL(url);}
}
