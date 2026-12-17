// NAI only. Preserve native image/ZIP and streaming responses. Relay JSON is
// unwrapped locally, never fetched or submitted again by this adapter.
const imageLimit=64*1024*1024,replyLimit=100*1024*1024;
const invalid=()=>Error('NAI 中转没有返回可用的最终图片，请核对回图格式。');
const large=()=>Error('NAI 中转回图过大或结构过于复杂。');
const waiting=()=>Error('NAI 中转任务还在排队或处理中，未返回最终图片。请核对任务状态，避免重复提交。');
const failed=()=>Error('NAI 中转报告任务失败，未使用响应中的图片。请核对中转站的任务记录。');

function format(bytes){
    const starts=(...prefix)=>prefix.every((n,i)=>bytes[i]===n);
    if(starts(137,80,78,71,13,10,26,10))return 'png';
    if(starts(255,216,255))return 'jpeg';
    if(starts(82,73,70,70)&&String.fromCharCode(...bytes.subarray(8,12))==='WEBP')return 'webp';
    if(starts(80,75,3,4))return 'zip';
}

function imageBytes(value){
    const header=/^data:(?:image\/(png|jpe?g|webp)|application\/(zip|octet-stream));base64,/i.exec(value);
    const source=value.slice(header?.[0].length??0).replace(/[ \r\n\t]+/g,'');
    const count=source.length-(source.endsWith('==')?2:source.endsWith('=')?1:0);
    const size=Math.floor(count*3/4);
    if(size>imageLimit)throw large();
    if(!size||count%4===1||source.length!==count&&source.length%4!==0||
        !/^[A-Za-z0-9+/]+={0,2}$/.test(source))throw invalid();
    const bytes=new Uint8Array(size);
    // Avoid materialising a second full binary string or JS array of numbers.
    try{
        for(let i=0,k=0;i<source.length;i+=32768){
            const chunk=atob(source.slice(i,i+32768));
            for(let j=0;j<chunk.length;j++)bytes[k++]=chunk.charCodeAt(j);
        }
    }catch{throw invalid();}
    const actual=format(bytes),expected=(header?.[1]||header?.[2])?.toLowerCase().replace('jpg','jpeg');
    if(!actual||expected&&expected!=='octet-stream'&&expected!==actual)throw invalid();
    return bytes;
}

function reference(value,field){
    if(!/^https?:\/\//i.test(value))return imageBytes(value);
    // Never interpret corrupt Base64 as a request to download something.
    if(/base64|^b64/i.test(field)||value.length>8192||/^https?:\/\/[/?#]/i.test(value)||
        /[\s\\\u0000-\u001f\u007f]/u.test(value))throw invalid();
    let url;
    try{url=new URL(value);}catch{throw invalid();}
    if(!url.hostname||url.username||url.password||url.hash)throw invalid();
    return new TextEncoder().encode(value);
}

function parseEnvelope(text){
    // Bound the structure *before* JSON.parse can allocate a huge collection.
    // String contents (notably long image data) do not consume the node budget.
    let depth=0,quoted=false,count=0;
    const tokens=/["\\[\]{},:]/g;
    for(let m;(m=tokens.exec(text));){
        const c=m[0];
        if(c==='"')quoted=!quoted;
        else if(quoted){if(c==='\\')tokens.lastIndex++;}
        else{
            if(c==='['||c==='{')depth++;
            if(c===']'||c==='}')depth--;
            if(depth>16||++count>8192)throw large();
        }
    }
    try{return JSON.parse(text);}
    catch{throw Error('NAI 中转返回的 JSON 不完整或格式无效。');}
}

function checkState(row){
    const own=k=>Object.hasOwn(row,k)?row[k]:undefined;
    const flag=(k,on)=>{
        const v=own(k);
        return v===on||v===Number(on)||typeof v==='string'&&v.length<=10&&
            (on?/^(?:true|1)$/i:/^(?:false|0)$/i).test(v.trim());
    };
    const errors=own('errors');
    if(own('error')||(Array.isArray(errors)?errors.length:errors)||
        ['failed','is_error'].some(k=>flag(k,true))||['success','ok'].some(k=>flag(k,false)))throw failed();
    if(['queued','pending','processing'].some(k=>flag(k,true))||
        ['done','completed','is_final'].some(k=>flag(k,false)))throw waiting();
    for(const k of ['status','state','task_status','taskStatus','event_type','code','statusCode','status_code','error_code','errorCode']){
        const raw=own(k);
        if(raw==null||raw==='')continue;
        if(typeof raw!=='string'&&typeof raw!=='number'||String(raw).length>64)throw failed();
        const status=String(raw).trim().toLowerCase();
        if(/^(?:202|accepted|submitted|created|waiting|in[_ -]?progress|queue[d]?|pending|running|processing|generating|排队中|处理中)$/.test(status))throw waiting();
        if(!/^(?:0|200|201|ok|success(?:ful)?|succeeded|ready|done|complete[d]?|finished|final|成功|已完成)$/.test(status))throw failed();
    }
}

// Visit only known image fields. An outer envelope may wrap one result
// collection; individual results cannot introduce arbitrary new envelopes.
const values=['b64_json','base64','b64','image_base64','imageBase64','image','url','image_url','imageUrl'];
const wrappers=['data','images','output','result','results'];
function extract(root){
    let remaining=128,selected;
    function visit(node,level,field=''){
        if(node==null)return;
        if(--remaining<0)throw large();
        if(typeof node==='string'){
            const value=node.trim();
            if(value&&!selected)selected={value,field};
            return;
        }
        if(Array.isArray(node)){
            if(node.length>32)throw large();
            for(let i=node.length-1;i>=0;i--){
                if(Array.isArray(node[i]))throw invalid();
                visit(node[i],level,field);
            }
            return;
        }
        if(typeof node!=='object')throw invalid();
        checkState(node);
        if(Object.hasOwn(node,'task')&&node.task&&typeof node.task==='object')checkState(node.task);
        for(const k of [...values,...wrappers]){
            if(!Object.hasOwn(node,k))continue;
            const child=node[k];
            if(child&&typeof child==='object'){
                if(level>=2||(!wrappers.includes(k)&&!['image','image_url','imageUrl'].includes(k))){
                    if(Object.keys(child).length)throw invalid();
                    continue;
                }
                visit(child,level+1,k);
            }else visit(child,level,k);
        }
    }
    visit(root,0);
    if(!selected)throw invalid();
    return reference(selected.value,selected.field);
}

export function normalizeNaiReply(bytes,contentType=''){
    if(!bytes?.byteLength)throw invalid();
    if(bytes.byteLength>replyLimit)throw large();
    if(/msgpack|^text\/event-stream(?:\s*;|$)/i.test(contentType))return bytes;
    const kind=format(bytes);
    if(kind&&kind!=='zip'&&bytes.byteLength>imageLimit)throw large();
    if(kind||bytes[0]===80&&bytes[1]===75)return bytes;
    if(bytes.length>=5&&bytes[0]<=4&&(bytes[4]>=128&&bytes[4]<=143||bytes[4]===222||bytes[4]===223))return bytes;
    let text;
    try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes).trim();}
    catch{throw invalid();}
    if(text.startsWith('<'))throw Error('NAI 中转返回了网页，请检查 API 地址或中转登录状态。');
    return /^[{["]/.test(text)?extract(parseEnvelope(text)):reference(text,'');
}
