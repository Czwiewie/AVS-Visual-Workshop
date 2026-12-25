import {resolveNaiConnection} from './nai-relay.js';
import {artistPromptTemplates,readArtistString} from './anime-art.js';
import {artistTemplateInput} from './artist-template.js';

// This policy governs submission, not the low-level preview/compiler APIs.
// A receipt in styleTrace is diagnostic text and cannot authorize a request.
const selectedArtists=new WeakMap();
const policyError=(code,message)=>Object.assign(new Error(message),{code});
const required=()=>policyError('NAI_ARTIST_REQUIRED','NovelAI 文生图需要先选择有效画师串。请在「画风」中选择或粘贴后保存。无串的历史图片或旧任务，请选串后从原文新建生成或重新加入清单；直接重试不会更改旧设置。');
const invalid=()=>policyError('NAI_ARTIST_INVALID','本次 NovelAI 画师串无效或提示词已变化。请重新选择有效画师串；自适应模板需先完成审核。本次未提交生图。');

export function isNaiArtistRequired(connection) {
    return resolveNaiConnection(connection ?? {}).imageProtocol==='nai';
}

/** Early UI preflight; does not analyze raw strings, contact an API, or mutate them. */
export function assertNaiArtist(connection,artist,{allowPending=false}={}) {
    if(!isNaiArtistRequired(connection))return null;
    if(artist===undefined || artist===null)throw required();
    try {
        if(typeof artist!=='object' || Array.isArray(artist))throw Error('画师串记录格式异常，请重新粘贴并保存。');
        if(artist.negative!=null && typeof artist.negative!=='string')throw Object.assign(Error('负面画师串须为文字。'),{field:'artistNegative'});
        if(artist.mode!=null && !['raw','adaptive'].includes(artist.mode))throw Error('画师串模式无法识别，请重新选择原串或自适应后保存。');
        const source=readArtistString(artist);
        // Local syntax validation never rewrites raw text or invokes a model.
        artistTemplateInput(source);
        if(allowPending && artist.mode==='adaptive')return {positive:source.positive,negative:source.negative};
        return artistPromptTemplates(artist);
    }catch(error){
        throw Object.assign(policyError('NAI_ARTIST_INVALID',error.message||invalid().message),{field:error.field||'artistPositive',position:error.position});
    }
}

function isMaskedInfill(body) {
    const parameters=body?.parameters ?? body?.nai?.parameters;
    // A marker such as request.inpaint alone must not bypass text-generation policy.
    return (body?.action ?? body?.nai?.action)==='infill' &&
        typeof parameters?.image==='string' && !!parameters.image.trim() &&
        typeof parameters?.mask==='string' && !!parameters.mask.trim();
}

const referenceChanged=()=>policyError('NAI_REFERENCE_CHANGED','NovelAI 参考图或参考参数已变化，请重新选择并审阅。本次未提交生图。');
const referenceField=key=>/^(?:(?:director_|normalize_)?reference(?:s?$|_)|images?$|image_url$|mask$)/.test(key);
const referenceKeys=p=>Object.keys(p).filter(referenceField);

// Keep string references in the private receipt. Never serialize image bytes
// into an extra request, preview, fingerprint or error message.
function snapshot(value){
    if(Array.isArray(value))return value.map(snapshot);
    if(!value||typeof value!=='object')return value;
    return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,snapshot(v)]));
}
function unchanged(a,b){
    if(a===b)return true;
    if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
    const keys=Object.keys(a);
    return keys.length===Object.keys(b).length&&(!Array.isArray(a)||a.length===b.length)&&
        keys.every(k=>Object.hasOwn(b,k)&&unchanged(a[k],b[k]));
}
function checkReferences(body,p,expected){
    if(referenceKeys(body).length||body.nai&&referenceKeys(body.nai).length||
        referenceKeys(p).length!==expected.size)throw referenceChanged();
    for(const [key,value] of expected)if(!Object.hasOwn(p,key)||!unchanged(value,p[key]))throw referenceChanged();
}

// These adapters emit plain JSON data. A late serializer or accessor could
// otherwise transmit different values after the final equality checks.
function checkWireData(body){
    const queue=[body],seen=new Set();
    while(queue.length){
        const node=queue.pop();
        if(!node||typeof node!=='object'||seen.has(node))continue;
        seen.add(node);
        if('toJSON' in node)throw invalid();
        for(const key of Object.getOwnPropertyNames(node)){
            if(key==='length'&&Array.isArray(node))continue;
            const prop=Object.getOwnPropertyDescriptor(node,key);
            if(!prop.enumerable||!Object.hasOwn(prop,'value'))throw invalid();
            if(prop.value&&typeof prop.value==='object')queue.push(prop.value);
        }
    }
}

// commitLayout may permute the three character arrays after approval.
// Follow its stable row keys while verifying every copy of the reviewed text.
function characters(request,p){
    const roles=p.characterPrompts,pos=p.v4_prompt?.caption?.char_captions,neg=p.v4_negative_prompt?.caption?.char_captions;
    const layout=request.naiLayout?.rows;
    if(![roles,pos,neg].every(Array.isArray)||pos.length!==roles.length||neg.length!==roles.length||
        layout&&layout.length!==roles.length)throw invalid();
    const fields=new Map();
    for(let i=0;i<roles.length;i++){
        const role=roles[i],key=layout?.[i]?.key??i;
        if(fields.has(key)||typeof role?.prompt!=='string'||typeof role.uc!=='string'||
            pos[i]?.char_caption!==role.prompt||neg[i]?.char_caption!==role.uc)throw invalid();
        fields.set(key,[role.prompt,role.uc]);
    }
    return fields;
}

// A user may explicitly rewrite any prompt field in the review dialog.
// Re-register the approved strings, never a new reference hidden in that edit.
export function registerNaiArtistRequest(connection,request,artist) {
    if(!isNaiArtistRequired(connection)||!artist)return request;
    const prior=selectedArtists.get(request),body=request.body;
    if(!prior&&isMaskedInfill(body))return request;
    assertNaiArtist(connection,artist);
    const p=body?.parameters;
    if(!p)throw invalid();
    const refs=prior?.refs??new Map(referenceKeys(p).map(k=>[k,snapshot(p[k])]));
    checkReferences(body,p,refs);
    selectedArtists.set(request,{positive:body.input,negative:p.negative_prompt,characters:characters(request,p),
        model:body.model,action:body.action,refs,reviewed:!!prior});
    return request;
}

/** Two arguments check the compiled request. A third checks the actual
 * transport body, after the relay adapter and onRequest callback. */
export function assertNaiArtistRequest(connection,request,body=request?.body ?? request) {
    const route=resolveNaiConnection(connection??{});
    if(route.imageProtocol!=='nai')return;
    const selected=selectedArtists.get(request);
    if(!selected){
        if(isMaskedInfill(body))return;
        throw required();
    }
    const final=arguments.length>=3;
    if(final)checkWireData(body);
    const generations=final&&route.naiRelayTransport==='generations';
    const envelope=generations&&route.naiRelayPayload==='nai-extension';
    const native=envelope?body?.nai:body,p=native?.parameters;
    const {positive,negative,refs}=selected;
    if(!p||body.model!==selected.model||native.action!==selected.action||
       typeof positive!=='string'||!positive.trim()||typeof negative!=='string'||
       body.negative_prompt!==undefined||
       (envelope?body.input!==undefined||body.parameters!==undefined||native.negative_prompt!==negative||
            native.input!==undefined||native.prompt!==undefined:
            body.nai!==undefined||body.input!==positive)||
       (generations||body.prompt!==undefined)&&body.prompt!==positive||
       p.negative_prompt!==negative||p.v4_prompt?.caption?.base_caption!==positive||
       p.v4_negative_prompt?.caption?.base_caption!==negative)throw invalid();
    const roles=characters(request,p);
    if(roles.size!==selected.characters.size)throw invalid();
    for(const [key,pair] of roles)if(!unchanged(pair,selected.characters.get(key)))throw invalid();
    // The pre-review compiler may still be preparing optional Vibe inputs.
    // Once reviewed, or at the wire boundary, every reference is fixed.
    if(final||selected.reviewed||refs.size||p.director_reference_images)
        checkReferences(body,p,refs);
}
