import {sourceAt,withPassages} from './scene.js';
import {sourceSelectionTarget} from './source-selection-store.js';
import {readDrawingCanon} from './fandom.js';
import {archiveScope} from './identity.js';
import {sourceEvidenceFingerprint} from './source-evidence.js';

export const SOURCE_READ_VERSION=1;

export function describeSourceRead({policy,origin}){
    const mode=policy?.mode??'auto';
    return {state:!policy?'unconfirmed':mode==='disabled'?'disabled':'configured',origin,mode,revision:policy?.revision??0};
}

function resolveSourceRequest(context,request){
    if(request?.version!==SOURCE_READ_VERSION)throw Error('共同读源契约版本不支持。');
    if(request.scope!==undefined&&request.scope!==archiveScope(context))throw Error('共同读取的聊天已改变。');
    if(!Number.isInteger(request.floor)||request.floor<0)throw Error('共同读源需要指定非负整数楼层。');
    const source=sourceAt(context,request.floor);
    if(request.replyKey!==undefined&&request.replyKey!==source.key)throw Error('共同读取的楼层或回复版本已改变。');
    if(request.ranges===undefined)return source;
    if(!Array.isArray(request.ranges)||request.ranges.length<1||request.ranges.length>40||
        request.ranges.some(row=>!Number.isInteger(row?.start)||!Number.isInteger(row?.end)))throw Error('共同读源选段范围不完整。');
    return withPassages(source,request.ranges.map(({start,end})=>({start,end,text:source.visualText.slice(start,end)})));
}

export function createSharedSourceReader({getContext,store,owner,hostActivation}){
    async function read(context,source,signal,{includeOnce=true,consumeOnce=false}={}){
        const scope=archiveScope(context),target=sourceSelectionTarget(context,source);
        function assertCurrent(){
            signal?.throwIfAborted();
            const current=getContext();
            if(archiveScope(current)!==scope)throw Error('聊天已改变，请重新读取资料。');
            if(target){
                const now=sourceAt(current,source.index);
                if(sourceSelectionTarget(current,{...now,passage:source.passage})!==target)throw Error('楼层或回复版本已改变，请重新读取资料。');
            }
        }
        async function readDecision(decision){
            assertCurrent();
            const canon=await readDrawingCanon(context,owner,source,signal,{selection:decision.policy,hostActivation:()=>hostActivation?.(context,source)});
            assertCurrent();
            return canon;
        }
        let decision=store.resolved(source,{includeOnce}),canon=await readDecision(decision);
        if(consumeOnce&&decision.token&&!store.takeOneUse(decision.token,source)){
            decision=store.resolved(source,{includeOnce:false});
            canon=await readDecision(decision);
        }
        return {canon,scope,selection:describeSourceRead(decision)};
    }
    return {
        async drawingCanon(context,source,signal,{consumeOnce=true}={}){
            return (await read(context,source,signal,{includeOnce:consumeOnce,consumeOnce})).canon;
        },
        async readSourceSelection(request){
            const context=getContext(),source=resolveSourceRequest(context,request);
            const {canon,scope,selection}=await read(context,source,request.signal);
            return {format:'avs-shared-source-read',version:SOURCE_READ_VERSION,floor:source.index,scope,
                reply:{key:source.key,fingerprint:sourceEvidenceFingerprint(source)},selection,
                inputs:{cards:canon.cards,lore:canon.lore,referenceEvidence:canon.referenceEvidence??[]},receipt:canon.sourceReceipt??null};
        }
    };
}
