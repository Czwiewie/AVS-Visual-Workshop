import {archiveScope} from '../identity.js';
import {fandomCardKey} from '../fandom.js';
import {passageRanges,prose,sourceAt} from '../scene.js';
import {buildVisualState,visualStatePassage} from '../visual-state.js';
import {replyRevision} from '../moment.js';

// Compare complete events. No substring, edit-distance or word-bag match:
// one extra character can change the actor, direction, outcome or negation.
function eventKey(text){
    if(typeof text!=='string'||text.length>640)return;
    // The same pronoun may refer to a different participant one floor later.
    if(/[她他它祂你我您]|(?:^|[，,；;：:、\s])(?:对方|两人|众人|少女|女孩|女子|少年|男人|女人|那人|那个人|自己)|\b(?:he|she|it|they|we|i|you|her|him|them)\b/iu.test(text))return;
    const s=text.trim().replace(/[。.!！…]+$/gu,'')
        .replace(/[，、；：,;:](?!\d)/gu,' ').replace(/\s+/gu,' ')
        .replace(/(?<=\p{Script=Han}) | (?=\p{Script=Han})/gu,'').trim();
    if((s.match(/\p{Script=Han}/gu)??[]).length<8&&
        (s.length<24||(s.match(/[a-zA-Z]+/g)??[]).length<5))return;
    // Only collapse a small set of interchangeable forms. Keep adverbs
    // such as 再次/差点, all nouns, quantities and pre/post conditions.
    return s.replace(/(稳稳|缓缓|轻轻|紧紧|慢慢)地(?=[伸接递捧放拾握抬走推拿靠])/gu,'$1')
        .replace(/(接住|握住|抓住|拾起|捡起|推开|打开|伸出|抬起|递出|举起|抱住|拉住|扶住|取出)了/gu,'$1')
        .replace(/捡起/gu,'拾起').replace(/以([左右]手)/gu,'用$1')
        .replace(/(接住|握住|抓住|托住|捧住|拾起|拿起)那一([枚颗块把张本只朵封])/gu,'$1那$2');
}

const indexes=new WeakMap();
export function repeatedFloor(text,memory){
    if(!Array.isArray(memory)||!memory.length)return;
    const key=eventKey(text);
    if(!key)return;
    const index=indexes.get(memory);
    if(index)return index.get(key);
    let floor;
    for(const row of memory){
        if(Number.isSafeInteger(row?.floor)&&row.floor>=0&&eventKey(row.text)===key)
            floor=Math.max(floor??0,row.floor);
    }
    return floor;
}

function drawnSentence(row,source,lines){
    if(!row||typeof row.id!=='string'||!row.id||row.parentId||row.editModel||row.poster||
        row.comicRecovery||row.comicTarget||row.comic||row.panelId||['comic','poster','edit','inpaint'].includes(row.kind)||
        !(row.blob?.size>0)||Object.prototype.toString.call(row.blob)!=='[object Blob]'||!/^image\/(?:png|webp|jpeg)$/i.test(row.blob.type))return;
    if(row.source!==source.key||row.index!==source.index||row.text!==source.text||
        row.cardKey!==source.cardKey||row.scope!==source.scope||
        row.replyRevision!==source.replyRevision||row.readingPolicy!==source.readingPolicy)return;
    // A failed receipt must never be rescued with a looser quote search.
    const plan=row.requestPlan??row.plan??{};
    const receipt=row.visualState??buildVisualState({...source,passage:row.passage,moment:row.moment},plan);
    const hit=visualStatePassage(receipt,source);
    if(!hit)return;
    let range=hit;
    // One image of a selection does not establish that every sentence was
    // drawn. For larger selections require a single quoted event inside it.
    if(hit.ranges||receipt.mode==='manual'&&plan.sourceQuote){
        if(!plan.sourceQuote)return;
        range=visualStatePassage(buildVisualState({...source,passage:hit},{scene:{sourceQuote:plan.sourceQuote}}),source);
        if(!range)return;
    }
    if(range.text.length>640)return;
    const line=lines().find(r=>r.start<=range.start&&r.end>=range.end);
    // Allow omission of surrounding punctuation only. A fragment such as
    // “她伸手接住方块” inside “如果她伸手接住方块…” is not evidence.
    if(!line||/[\p{L}\p{N}\p{S}？?]/u.test(source.visualText.slice(line.start,range.start)+
        source.visualText.slice(range.end,line.end)))return;
    return range.text;
}

const same=(a,b)=>a?.key===b.key&&a?.text===b.text&&a?.visualText===b.visualText&&a?.replyRevision===b.replyRevision&&a?.readingPolicy===b.readingPolicy;
export async function readBeatMemory(ctx,source,pictures){
    if(!ctx?.chat||!Number.isSafeInteger(source?.index)||source.index<1||source.index>=ctx.chat.length||!pictures?.list)return [];
    const scope=archiveScope(ctx),cardKey=fandomCardKey(ctx);
    const current=()=>{
        try{return scope&&cardKey&&scope===archiveScope(ctx)&&cardKey===fandomCardKey(ctx)&&
            same(source,sourceAt(ctx,source.index));}
        catch{return false;}
    };
    if(!current())return [];
    const previous=[];
    for(let i=source.index-1;i>=0&&previous.length<14;i--){
        if(prose(ctx.chat[i],ctx))previous.push({...sourceAt(ctx,i),scope,cardKey});
    }
    const memory=[],index=new Map();
    // The gallery's bySource cursor returns at most thirty Blob handles.
    // Read one floor at a time without decoding or retaining any images.
    for(const prior of previous){
        const rows=await pictures.list(prior);
        if(!Array.isArray(rows))continue;
        let lines;
        for(const row of rows){
            let text;
            try{text=drawnSentence(row,prior,()=>lines??=passageRanges(prior.visualText));}
            catch{continue;}
            const key=eventKey(text);
            if(!key||index.has(key))continue;
            index.set(key,prior.index);
            memory.push(Object.freeze({floor:prior.index,text}));
        }
    }
    if(!current()||previous.some(s=>!prose(ctx.chat[s.index],ctx)||replyRevision(ctx.chat[s.index])!==s.replyRevision))return [];
    indexes.set(memory,index);
    return Object.freeze(memory);
}
