import {replyReader} from './reply-reading.js';

// Formatting can remove markup, decode entities or substitute typographic quotes.
// Keep the display coordinates separate from this comparison key.
const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',hellip:'…',mdash:'—',ndash:'–',ldquo:'“',rdquo:'”',
    lsquo:'‘',rsquo:'’',ensp:' ',emsp:' ',thinsp:' ',laquo:'«',raquo:'»',middot:'·'};
const markdownLeader=/^[ \t]*(?:>|#{1,6}\s|[-+*]\s|\d{1,9}[.)]\s)/m;
const readable=/[\p{L}\p{N}\p{Extended_Pictographic}]/u;
const entityPattern=/&(#x[\da-f]+|#\d+|[a-z]+);/gi;
function decodeEntity(match,id){
    id=id.toLowerCase();
    if(!id.startsWith('#'))return Object.hasOwn(entities,id)?entities[id]:match;
    const n=id[1]==='x'?parseInt(id.slice(2),16):Number(id.slice(1));
    return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):match;
}
// Keep a reversible UTF-16 projection only when locating a source range.
// Link labels are visible, destinations and Markdown images are not.
function plain(text,positions,stripLeaders=false) {
    if(!positions&&!stripLeaders&&!text.includes('['))return text.replace(entityPattern,decodeEntity);
    const parts=[];
    function render(start,end){
        if(start===end)return;
        const part=text.slice(start,end);
        let from=0;
        parts.push(part.replace(entityPattern,(match,id,at)=>{
            const decoded=decodeEntity(match,id);
            if(positions){
                for(let i=from;i<at;i++)positions.push(start+i);
                for(let k=0;k<decoded.length;k++)positions.push(start+at);
                from=at+match.length;
            }
            return decoded;
        }));
        if(positions)for(let i=from;i<part.length;i++)positions.push(start+i);
    }
    let next=0;
    const pattern=stripLeaders
        ? /^ {0,3}(?:>[ \t]*|#{1,6}[ \t]+|(?:[-+*]|\d{1,9}[.)])[ \t]+)+|(!?)\[([^\[\]\n]*)\]\([^\n)]*\)/gm
        : /(!?)\[([^\[\]\n]*)\]\([^\n)]*\)/g;
    for(const token of text.matchAll(pattern)){
        render(next,token.index);
        if(token[1]===''&&token[2])render(token.index+1,token.index+1+token[2].length);
        next=token.index+token[0].length;
    }
    render(next,text.length);
    return parts.join('');
}
function compact(text,map) {
    let value='';
    for(let i=0;i<text.length;i++){
        const c=text[i];
        if(/[\s*_~`\u200b-\u200f\ufeff]/u.test(c))continue;
        value+=/[“”＂]/.test(c)?'"':/[‘’]/.test(c)?"'":c;
        map?.push(i);
    }
    return value;
}
function appendRange(out,source,block,left,right) {
    // Window long single-paragraph replies without changing their DOM insertion offsets.
    const first=left;
    while(left<right){
        let end=Math.min(left+640,right);
        if(end<right){
            const split=source.slice(left+320,end).search(/[。！？!?](?:[”」』])?(?=\s*[^”」』]|$)/u);
            if(split>=0){
                end=left+320+split+1;
                if(/[”」』]/.test(source[end]))end++;
            }
            const limit=end;
            while(end>left&&splitsCharacter(source,end))end--;
            // A long sequence of combining marks should not stall iteration.
            if(end===left)end=limit+Number(/[\udc00-\udfff]/.test(source[limit]));
            if(right-end<=16&&!readable.test(source.slice(end,right)))end=right;
        }
        const fragment=source.slice(left,end),text=fragment.trim();
        if(text&&(left>first||end<right||readable.test(text)))out.push({text,block,start:left+fragment.indexOf(text)});
        left=end;
    }
}

// Project only approved narrative onto what the host actually rendered. Unknown
// wrappers, headings, state lists and controls are never fallback paragraphs.
export function chatArtStory(blocks,message,ctx){
    const config=replyReader.config(ctx),raw=String(message?.mes??'');
    const original=replyReader.read(raw,config);
    if(!original.narrative)return [];
    const display=message.extra?.display_text;
    const readings=[original];
    if(typeof display==='string'&&display.trim()&&display!==raw){
        const alternate=replyReader.read(display,config);
        // Translations have their own displayed body. Never promote an entire
        // flattened copy of the source including a removed status/options panel.
        const visible=compact(plain(alternate.narrative));
        const leaked=[...original.references,...original.excluded].some(x=>{
            const hidden=compact(plain(x.text.replace(/<[^>]*>/g,'')));
            return hidden&&visible.includes(hidden);
        });
        if(!leaked)readings.push(alternate);
    }
    const sources=readings.map(r=>plain(r.narrative));
    for(const r of readings)if(markdownLeader.test(r.narrative))sources.push(plain(r.narrative,null,true));
    const corpus=sources.map(s=>compact(s)).join('\0');
    const out=[];
    let lines;
    for(const [block,row] of blocks.entries()){
        const value=row.text;
        // Sometimes the host passes a single text node with literal newlines.
        for(const line of value.matchAll(/[^\r\n]+/g)){
            const text=line[0],at=line.index;
            const map=[],key=compact(text,map);
            if(!key||!readable.test(key))continue;
            if(corpus.includes(key)){
                appendRange(out,value,block,at,at+text.length);continue;
            }
            // A template can flatten the story and a UI panel into one <p>.
            // Recover exact body spans, retaining UTF-16 offsets for splitText.
            lines??=[...new Set(sources.flatMap(s=>s.split(/[\r\n]+/g)).map(s=>compact(s)).filter(s=>/[\p{L}\p{N}]/u.test(s)))];
            const ranges=[];
            for(const marker of lines){
                if(marker.length>key.length)continue;
                for(let i=key.indexOf(marker);i>=0;i=key.indexOf(marker,i+marker.length)){
                    if(marker.length<3&&key.length>marker.length)continue;
                    ranges.push([map[i],map[i+marker.length-1]+1]);
                }
            }
            ranges.sort((a,b)=>a[0]-b[0]||b[1]-a[1]);
            let next=0;
            for(const [start,end] of ranges){
                if(start<next)continue;
                appendRange(out,value,block,at+start,at+end);next=end;
            }
        }
    }
    return out;
}

export function chatArtQuote(rows,passage){
    const raw=passage?.ranges?.at(-1)?.text??passage?.text;
    if(typeof raw!=='string')return;
    const wanted=compact(plain(raw));
    if(!wanted)return;
    const parts=rows.map(row=>compact(row.text)),all=parts.join(''),start=all.indexOf(wanted);
    if(start<0||start!==all.lastIndexOf(wanted))return;
    let end=start+wanted.length;
    for(const [i,part] of parts.entries()){
        if(end<=part.length){
            const map=[];compact(rows[i].text,map);
            return {i,offset:map[end-1]+1};
        }
        end-=part.length;
    }
}

// Source ranges index the reply reader's narrative, never raw message.mes or
// the flattened selectedText. Output coordinates index the projected story
// rows, not their containing DOM blocks. Only a complete, aligned projection
// can disambiguate an occurrence. A partial translation may keep a name or
// even a whole sentence verbatim; that alone is not an insertion target.
function storyProjection(text,stripLeaders) {
    const positions=[],map=[];
    const key=compact(plain(text,positions,stripLeaders),map);
    const boundary=offset=>{
        let low=0,high=map.length;
        while(low<high){
            const mid=(low+high)>>>1;
            if(positions[map[mid]]<offset)low=mid+1;
            else high=mid;
        }
        return low;
    };
    return {key,boundary};
}
function splitsCharacter(text,index){
    if(index<=0||index>=text.length)return false;
    return /[\udc00-\udfff]/.test(text[index])||text[index-1]==='\u200d'||/^[\u200d\p{M}\p{Emoji_Modifier}]/u.test(text.slice(index,index+2));
}
function repeated(body,key){
    const pos=body.indexOf(key);
    return pos>=0&&body.indexOf(key,pos+1)>=0;
}
export function locateStoryRange(blocks,source,ranges,opts={}) {
    const missing={status:'missing'},ambiguous={status:'ambiguous'};
    const text=source?.visualText??source?.text;
    if(typeof text!=='string'||!text||!Array.isArray(blocks)||!blocks.length||
       !Array.isArray(ranges)||!ranges.length||blocks.some(r=>typeof r?.text!=='string'))return missing;
    const endPoints=new Set();
    let prior=0;
    for(const range of ranges){
        const start=range?.start,end=range?.end;
        if(!Number.isInteger(start)||!Number.isInteger(end)||start<prior||end<=start||end>text.length||
            splitsCharacter(text,start)||splitsCharacter(text,end)||
            (range.text!==undefined&&range.text!==text.slice(start,end)))return missing;
        endPoints.add(start);endPoints.add(end);prior=end;
    }
    // A partial entity has no actual address on the displayed text.
    for(const token of text.matchAll(entityPattern)){
        if(decodeEntity(token[0],token[1])===token[0])continue;
        for(let i=1;i<token[0].length;i++)if(endPoints.has(token.index+i))return missing;
    }
    const keys=blocks.map(r=>compact(r.text)),display=keys.join('');
    if(!display)return missing;
    let projection=storyProjection(text,false);
    if(projection.key!==display&&markdownLeader.test(text)){
        const stripped=storyProjection(text,true);
        if(stripped.key===display)projection=stripped;
    }
    let end,wanted;
    for(const range of ranges){
        const start=projection.boundary(range.start);
        end=projection.boundary(range.end);
        wanted=projection.key.slice(start,end);
        if(!wanted||!/[\p{L}\p{N}\p{S}]/u.test(wanted))return missing;
    }
    if(projection.key!==display){
        return display.includes(wanted)&&(repeated(display,wanted)||repeated(projection.key,wanted))?ambiguous:missing;
    }
    for(let block=0;block<keys.length;block++){
        if(end<=keys[block].length){
            const map=[],value=blocks[block].text;
            compact(value,map);
            const offset=map[end-1]+1;
            if(!Number.isInteger(offset)||splitsCharacter(value,offset))return missing;
            return {status:'exact',block,offset};
        }
        end-=keys[block].length;
    }
    return missing;
}
