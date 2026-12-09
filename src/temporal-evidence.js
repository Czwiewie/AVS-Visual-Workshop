import {appearance} from './scene.js';

export async function readTemporalEvidence(bridge,source,{signal,timeout=10000}={}){
    if(typeof bridge?.readEvidenceAt!=='function'||!Number.isInteger(source?.index))return null;
    const passages=source.passage?(source.passage.ranges??[source.passage]).map(({start,end,text})=>({start,end,text})):[];
    let timer,abort;
    try{
        signal?.throwIfAborted();
        const limits=new Promise((_,reject)=>{
            timer=setTimeout(()=>reject(Error('正文时点资料读取超时，当前片段和输入仍保留。')),timeout);
            abort=()=>reject(signal.reason instanceof Error?signal.reason:new DOMException('已取消等待。','AbortError'));
            signal?.addEventListener('abort',abort,{once:true});
        });
        const value=await Promise.race([bridge.readEvidenceAt({messageId:source.index,...(passages.length&&{passages}),expectedNarrative:source.visualText}),limits]);
        signal?.throwIfAborted();
        if(!value||value.ok!==true)throw Error(value?.message||value?.error||'正文或读取规则已变化，请重新选择片段。');
        if(value.narrative!==source.visualText)throw Error('时点资料与当前正文不一致，请重新选择片段。');
        if(passages.length&&value.selectedText!==source.selectedText)throw Error('时点资料的选中片段不一致，请重新选择。');
        if(value.baseline?.messageId!==undefined&&value.baseline?.messageId!==null&&Number(value.baseline.messageId)>=source.index)throw Error('时点资料不能使用本楼结束或之后的状态作为片段起点。');
        return value;
    }finally{clearTimeout(timer);if(abort)signal?.removeEventListener('abort',abort);}
}

/** Only observed earlier text and candidate events are added to prompt input.
 * A full archive remains full; this packet never writes to it. */
export function temporalPromptPacket(evidence){
    if(!evidence)return undefined;
    return {sourceHash:evidence.sourceHash,baselineMessageId:evidence.baseline?.messageId??null,
        baselineTiming:'before this reply',earlierInSameReply:evidence.earlierInReply||'',
        selectedRanges:(evidence.ranges??[]).map(({start,end,text})=>({start,end,text})),
        observedChanges:(evidence.withinReplyChanges??[]).map(({start,end,quote,kind})=>({start,end,quote,kind,candidateOnly:true})),
        rule:'Use the selected scene and actual earlier actions to determine its state. Candidate events are evidence, not automatically committed facts. Reply-end reference details cannot override explicit earlier changes.'};
}

export function applyTemporalLooks(looks,evidence,source){
    if(!evidence)return looks;
    const baseline=new Map((evidence.baseline?.characters??[]).map(person=>[person.character_id??person.id,person]));
    return looks.map(person=>{
        const profile=baseline.get(person.id);
        if(profile)return {...person,...appearance(profile),archiveSource:{kind:'temporal_snapshot',messageId:evidence.baseline.messageId,timing:'before this reply'},
            temporalValidity:{canBeChangedByEarlierActions:true,sourceHash:evidence.sourceHash}};
        if(person.archiveSource?.timing==='before this reply'&&Number.isInteger(person.archiveSource.messageId)&&
            person.archiveSource.messageId<source?.index)return person;
        return {...person,temporalValidity:{kind:'reply_end_context_only',sourceHash:evidence.sourceHash,
            rule:'No earlier profile is verifiable for the selected moment. Use actual narrative and confirmed state. The full archive remains local context.'}};
    });
}
