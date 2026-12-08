function canonical(value,markup=false) {
    const skip=new Uint8Array(value.length), replacements=new Map();
    if (markup) {
        const remove=(start,end)=>skip.fill(1,start,end);
        for (const match of value.matchAll(/<\/?[a-z][^>]*>/gi)) remove(match.index,match.index+match[0].length);
        for (const match of value.matchAll(/!\[[^\]\n]*\]\([^\n)]*\)/g)) remove(match.index,match.index+match[0].length);
        for (const match of value.matchAll(/(?<!!)\[([^\]\n]+)\]\([^\n)]*\)/g)) {
            remove(match.index,match.index+1);remove(match.index+1+match[1].length,match.index+match[0].length);
        }
        for (const pattern of [/(\*\*|__|~~|`)([^\n]+?)\1/g,/(?<!\*)\*([^\n*]+)\*(?!\*)/g]) {
            for (const match of value.matchAll(pattern)) {
                const count=match.length===3?match[1].length:1;
                remove(match.index,match.index+count);remove(match.index+match[0].length-count,match.index+match[0].length);
            }
        }
        const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
        for (const match of value.matchAll(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi)) {
            const raw=match[1].toLowerCase();
            const code=raw.startsWith('#x')?parseInt(raw.slice(2),16):raw.startsWith('#')?Number(raw.slice(1)):null;
            const text=code===null?entities[raw]:code>0&&code<=0x10ffff&&!(code>=0xd800&&code<=0xdfff)?String.fromCodePoint(code):null;
            if (text!==null) replacements.set(match.index,{text,end:match.index+match[0].length});
        }
    }
    const map=[];let text='';
    const add=(chars,start,end)=>{
        for (const char of chars) {
            if (/\s/u.test(char)) {
                if (!text || text.endsWith(' ')) {if(text)map[map.length-1].end=end;continue;}
                text+=' ';map.push({start,end});
            } else {
                text+=char;
                for (let j=0;j<char.length;j++) map.push({start,end});
            }
        }
    };
    for (let i=0;i<value.length;) {
        if (skip[i]) {i++;continue;}
        const replacement=replacements.get(i);
        if (replacement) {add(replacement.text,i,replacement.end);i=replacement.end;continue;}
        const char=String.fromCodePoint(value.codePointAt(i));add(char,i,i+char.length);i+=char.length;
    }
    if (text.endsWith(' ')) {text=text.slice(0,-1);map.pop();}
    return {text,map};
}

function matchingOffsets(source,selected) {
    const at=[];
    for(let i=source.indexOf(selected);i>=0;i=source.indexOf(selected,i+1)) at.push(i);
    return at;
}

/** Map rendered text back to original UTF-16 ranges without guessing. */
export function inlineSourceOccurrences(raw,wanted,preferDirect=false) {
    if (typeof raw!=='string'||typeof wanted!=='string'||!wanted) return [];
    if (preferDirect) {
        const direct=matchingOffsets(raw,wanted);
        if (direct.length) return direct.map(start=>({start,end:start+wanted.length}));
    }
    return inlineSourceMatcher(raw)(wanted);
}

export function inlineSourceMatcher(raw) {
    const normalized=canonical(raw,true);
    return wanted=>{
        const needle=canonical(wanted).text;
        if (!needle) return [];
        return matchingOffsets(normalized.text,needle).map(at=>({
            start:normalized.map[at].start,end:normalized.map[at+needle.length-1].end
        }));
    };
}

/** Returns an exact source substring; formatting-only normalization never guesses between repeated passages. */
export function resolveInlineSelection(source,selected) {
    const raw=source?.visualText;
    if (typeof raw!=='string' || typeof selected!=='string') throw Error('无法读取这段剧情，请在视觉工坊内重新选段。');
    const wanted=selected.trim();
    if (!wanted || !/[\p{L}\p{N}]/u.test(wanted)) throw Error('请选择包含正文文字的片段。');
    if (wanted.length>24000) throw Error('所选正文过长，请分段加入待画清单。');
    const matches=inlineSourceOccurrences(raw,wanted,true);
    if(matches.length>1) throw Error('这段文字在本楼重复出现，无法唯一定位，请多选一点上下文。');
    if(!matches.length) throw Error('屏幕上的文字与本楼原文无法精确对应，请在视觉工坊内重新选段。');
    const {start,end}=matches[0];
    return {start,end,text:raw.slice(start,end)};
}
