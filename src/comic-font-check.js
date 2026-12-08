import {comicFontStack} from './manga-lettering.js';

/** Advisory only: an uncertain font result never removes or replaces user text. */
export async function diagnoseComicFont(host,text,{font='sans',maxGlyphs=300}={}) {
    if(typeof text!=='string')throw Error('请先填写要检查的文字。');
    const stack=comicFontStack(font);
    const segmenter=typeof Intl.Segmenter==='function'?new Intl.Segmenter('zh',{granularity:'grapheme'}):null,
        segments=segmenter?[...segmenter.segment(text)].map(row=>row.segment):Array.from(text),
        unique=[...new Set(segments.filter(value=>!/^\s+$/u.test(value)))],glyphs=unique.slice(0,maxGlyphs),probableMissing=[];
    await host.document.fonts?.ready;
    const canvas=host.document.createElement('canvas');canvas.width=128;canvas.height=96;const ctx=canvas.getContext?.('2d',{willReadFrequently:true});
    if(!ctx?.getImageData||!ctx?.measureText)return {checked:0,totalUnique:unique.length,probableMissing,uncertain:true,note:'当前画布不能检查字形，请直接核对预览；文字没有改动。'};
    ctx.font='600 32px '+stack;ctx.textAlign='left';ctx.textBaseline='top';ctx.fillStyle='#000';
    const signature=value=>{ctx.clearRect(0,0,128,96);ctx.fillText(value,4,4);const pixels=ctx.getImageData(0,0,128,96).data;let hash=0x811c9dc5,ink=0;for(let i=3;i<pixels.length;i+=4){const n=pixels[i];hash=Math.imul(hash^n,0x01000193);if(n)ink++;}return {hash:hash>>>0,width:Math.round(ctx.measureText(value).width*100),ink};};
    const missing=signature('\u{10ffff}');
    for(const glyph of glyphs){const result=signature(glyph);if(glyph==='�'||result.ink&&result.hash===missing.hash&&result.width===missing.width)probableMissing.push(glyph);}
    return {checked:glyphs.length,totalUnique:unique.length,remaining:Math.max(0,unique.length-glyphs.length),probableMissing,uncertain:true,
        note:probableMissing.length?'这些字可能没有对应字形，请核对预览；原文没有删改。':'暂未发现相同的缺字方框。此检查只作提示，请仍核对预览；原文没有删改。'};
}
