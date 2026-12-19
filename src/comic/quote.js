// A literal source match always wins. Recover wrapping and typography changes only,
// preserving original offsets for archive timing and sequential quote checks.
export function sourceSpan(visible,raw,start=0){
    const quote=typeof raw==='string'?raw.trim():'';
    if(!quote||visible.indexOf(quote,start)>=0)return quote;
    const punctuation={'“':'"','”':'"','‘':"'",'’':"'",'，':',','。':'.','！':'!','？':'?','：':':','；':';'};
    const normalize=c=>punctuation[c]??c;
    const text=quote.replace(/\s/gu,'').split('').map(normalize).join('');
    if(text.length<2)return quote;
    const chars=[],pos=[];
    for(let i=start;i<visible.length;i++){
        const c=visible[i];
        if(/\s/u.test(c))continue;
        chars.push(normalize(c));pos.push(i);
    }
    const found=chars.join('').indexOf(text);
    if(found<0)return quote;
    const exact=visible.slice(pos[found],pos[found+text.length-1]+1);
    return exact.includes('\n\n')?quote:exact;
}
