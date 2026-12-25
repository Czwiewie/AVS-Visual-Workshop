// Local shortlist for the existing single illustration planner. Never choose
// a subject just because their archive has more fields or their name recurs.
import {passageRanges} from '../scene.js';
import {inspectBeats,shortlist,skippedBeat} from './beat-ranking.js';
// The source is the *filtered* narrative. A position is scoped to this
// revision. Keep real UTF-16 offsets local; IDs are never inserted in the text.
export function storyPositions(text){
    if(typeof text!=='string'||!text.trim()||text.length>160000)return [];
    return passageRanges(text).map((row,i)=>({...row,id:'P'+String(i+1).padStart(3,'0')}));
}
export function storyBeats(source,limit=4){
    if(!source||source.passage||source.selectedText!=null||source.groupId||source.index===null)return [];
    const body=source.visualText??source.text;
    if(typeof body!=='string'||!body.trim()||body.length>160000)return [];
    return shortlist(inspectBeats(passageRanges(body),body,source.beatMemory),limit);
}
// A bounded index, not a second copy of the story. If a very long reply
// exceeds the cue budget, the planner can still quote any other sentence.
function positionHints(rows,candidates) {
    const eligible=rows.filter(r=>r.line.text.length<=640&&!r.administrative).map(r=>r.line);
    const max=36;
    if(eligible.length<=max)return eligible;
    const keep=new Set(eligible.filter(r=>candidates.some(c=>r.start<=c.start&&c.end<=r.end)).map(r=>r.start));
    const left=max-keep.size;
    for(let i=0;i<left;i++)keep.add(eligible[Math.round(i*(eligible.length-1)/(left-1))].start);
    return eligible.filter(r=>keep.has(r.start));
}
export function offerBeats(source,input){
    if(source.passage||source.groupId||source.selectedText!=null||source.index===null||!input.selectedReply?.trim()||input.drawingBrief?.scene)return;
    const original=input.selectedReply;
    const lines=storyPositions(original);
    const rows=inspectBeats(lines,original,source.beatMemory);
    const candidates=shortlist(rows,4);
    const auto=source.automatic===true&&!input.requestedFocus&&!input.drawingBrief;
    if(!auto&&!candidates.length&&!Number.isInteger(source.index)&&!/[。！？\n.!?].+\S/u.test(original))return;
    const hints=candidates.map(({id,kind,text})=>({id,kind,excerpt:Array.from(text).slice(0,110).join('')}));
    if(hints.length)input.shotCandidates=hints;
    const positions=positionHints(rows,candidates);
    // Reveal only IDs in this reply. Keep the memory and its floor numbers local.
    const repeated=new Set(rows.filter(r=>r.repeatFloor!==undefined).map(r=>r.line.id));
    const illustrated=positions.filter(r=>repeated.has(r.id)).map(r=>r.id);
    if(illustrated.length)input.illustratedPositions=illustrated;
    if(positions.length)input.storyPositions=Object.fromEntries(positions.map(({id,text})=>{
        const chars=Array.from(text);
        return [id,chars.length<=9?text:chars.slice(0,4).join('')+'…'+chars.slice(-4).join('')];
    }));
    const instruction='\nChoose ONE illustration beat from selectedReply. Compare the whole reply for a NEW visible consequence. Prefer contact and its immediate reaction, a gaze or expression shifting, or a reveal that changes the situation over routine gestures and scenery. A small change can outweigh spectacle. Show one precise moment, not a montage. Ignore dialogue content, wishes, recollections, dreams, unrealized plans, menus and denied actions as current facts. After an expectation is overturned, quote the actual outcome alone. Respect explicit focus first. Keep only people actually in frame at that time; use prior facts for continuity and discard state changes that occur later, including end-of-reply clothing and inventory. '+
        (illustrated.length?'illustratedPositions lists already illustrated sentence IDs in this reply. Prefer a new development, not a rephrasing of a covered moment. ':'')+
        (hints.length?'shotCandidates are optional local hints. Choose freely from the complete story. If a hint fits, add beatId from that entry. ':'')+
        (positions.length?'storyPositions lists sentence IDs with short cues in reading order. Return top-level position (the listed P ID for the sentence where the action becomes clear), especially for repeated text. For unlisted positions omit the ID and quote the exact words. Never quote an abbreviated cue. ':'')+
        'Return sourceQuote as a short exact continuous excerpt of selectedReply containing the actual visible action or expression. No invented quotes, explanations, scores or candidate IDs in drawing text.'+
        (auto?' If no new paintable moment remains, including a reply of repeated moments alone, return only {"skipIllustration":true}.':'');
    return {auto,candidates,positions,original,instruction,rows};
}
// Tolerate typesetting variation, not rewrites. Preserve punctuation
// semantics and interior word/number boundaries, as in "a part" vs "apart".
const typography={'“':'"','”':'"','‘':"'",'’':"'",'，':',','。':'.','！':'!','？':'?','：':':','；':';','（':'(','）':')'};
function comparisonKey(text,offsets){
    const chars=[];
    for(let i=0;i<text.length;i++){
        let c=text[i];
        if(/\s/u.test(c)){
            const previous=text[i-1];
            while(i+1<text.length&&/\s/u.test(text[i+1]))i++;
            if(!/[a-zA-Z0-9]/u.test(previous||'')||!/[a-zA-Z0-9]/u.test(text[i+1]||''))continue;
            c=' ';
        }
        chars.push(typography[c]??c);
        offsets?.push(i);
    }
    return chars.join('');
}
function locate(body,quote,anchor){
    // Limit the search first so equal sentences at different times can be
    // disambiguated. A contextual excerpt may end at the selected sentence.
    const origin=anchor?.start??0;
    const area=anchor?.text??body;
    const at=area.indexOf(quote);
    if(at!==-1){
        if(area.indexOf(quote,at+1)!==-1)return null;
        return {start:origin+at,end:origin+at+quote.length};
    }
    if(anchor&&quote.endsWith(area)&&body.slice(anchor.end-quote.length,anchor.end)===quote)
        return {start:anchor.end-quote.length,end:anchor.end};
    if(quote.length>10000||body.length>160000)return;
    const needle=comparisonKey(quote);
    if(needle.length<2)return;
    const offsets=[],haystack=comparisonKey(area,offsets),index=haystack.indexOf(needle);
    if(index<0)return;
    if(haystack.indexOf(needle,index+1)!==-1)return null;
    const start=origin+offsets[index],end=origin+offsets[index+needle.length-1]+1;
    if(!/\r?\n\s*\r?\n/u.test(body.slice(start,end)))return {start,end};
}
export function verifyBeat(selection,raw,body){
    if(!selection)return;
    if(selection.auto&&raw?.skipIllustration===true&&!raw.base)return {skip:true};
    const id=raw?.beatId,position=raw?.position;
    const hasId=id!=null&&id!=='',hasPosition=position!=null&&position!=='';
    const entry=hasId?selection.candidates.find(c=>c.id===id):undefined;
    const point=hasPosition?selection.positions?.find(c=>c.id===position):undefined;
    if(hasId&&!entry||hasPosition&&!point||entry&&point&&(entry.start<point.start||entry.end>point.end))
        throw Error('选幕编号无效或互相冲突，请重新编写。未提交生图。');
    const anchor=entry||point;
    if(anchor&&selection.original!==body)throw Error('选幕后正文已改变，请重新选择。未提交生图。');
    const quote=typeof raw?.sourceQuote==='string'?raw.sourceQuote.trim():'';
    if(!quote&&!anchor){
        if(selection.auto)throw Error('选幕缺少原文依据。已停止本次自动选幕，未提交生图。');
        return;
    }
    let match=quote?locate(body,quote,anchor):anchor;
    // A B hint may stop at a comma before a negation. The quoted complete
    // P sentence is stronger evidence when it covers that exact B span.
    // Never cross sentence boundaries, switch beats or relax history checks.
    if(match===undefined&&entry&&point&&quote&&quote.length<=640&&point.text===body.slice(point.start,point.end)){
        const start=point.text.indexOf(quote);
        if(start>=0&&start===point.text.lastIndexOf(quote)){
            const a=point.start+start,b=a+quote.length;
            if(a<=entry.start&&entry.end<=b&&!selection.candidates.some(other=>other!==entry&&other.start<b&&other.end>a))
                match={start:a,end:b};
        }
    }
    if(match===null){
        if(!selection.auto&&!anchor)return;
        throw Error('选幕引文在回复中重复，无法确定唯一位置。请点选正文片段，未提交生图。');
    }
    if(!match)throw Error('选幕编号或引文与这条回复不一致，未提交生图。请重新编写。');
    const {start,end}=match;
    if(selection.auto&&selection.rows){
        const skip=skippedBeat(selection.rows,start,end);
        if(skip)return skip;
    }
    const hint=entry||selection.candidates.find(c=>c.start<=start&&end<=c.end);
    return {start,end,quote:body.slice(start,end),reason:hint?.reason||'剧情画面'};
}
export function beatNote(source,receipt){
    const t=source?.visualText??source?.text;
    if(!receipt?.autoBeat||!t||source.passage||source.replyRevision!==receipt.revision)return '';
    const {start,end}=receipt.autoBeat;
    if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||start>=end||end>t.length)return '';
    return '自动选幕 · '+receipt.autoBeat.reason+'　'+t.slice(start,Math.min(start+112,end))+(end-start>112?'…':'');
}
