// The request log receives the same object as before. Keep only shallow lists of
// keys and original values, never encode file contents or duplicate data URLs.
const changed=()=>Object.assign(Error('发送预览期间生图内容发生变化，已停止提交。请重新核对提示词和参考图。'),{code:'AVS_IMAGE_WIRE_CHANGED'});
function capture(body){
    if(typeof FormData!=='undefined'&&body instanceof FormData){
        const before=Array.from(body.entries());
        return ()=>{
            const after=Array.from(body.entries());
            if(after.length!==before.length||before.some(([k,v],i)=>k!==after[i][0]||v!==after[i][1]))throw changed();
        };
    }
    const pending=[body],seen=new Set(),nodes=[];
    while(pending.length){
        const obj=pending.pop();
        if(!obj||typeof obj!=='object'||seen.has(obj))continue;
        seen.add(obj);
        if('toJSON' in obj)throw changed();
        const keys=Object.keys(obj);
        const values=keys.map(k=>{
            const d=Object.getOwnPropertyDescriptor(obj,k);
            if(!d||!Object.hasOwn(d,'value'))throw changed();
            const v=d.value;
            if(v&&typeof v==='object')pending.push(v);
            return v;
        });
        nodes.push({obj,keys,values,length:Array.isArray(obj)?obj.length:null});
    }
    return ()=>{
        for(const {obj,keys,values,length} of nodes){
            if('toJSON' in obj||(length!==null&&obj.length!==length))throw changed();
            const now=Object.keys(obj);
            if(now.length!==keys.length)throw changed();
            for(let i=0;i<keys.length;i++){
                const d=Object.getOwnPropertyDescriptor(obj,keys[i]);
                if(now[i]!==keys[i]||!d||!Object.hasOwn(d,'value')||!Object.is(values[i],d.value))throw changed();
            }
        }
    };
}
export function reviewWire(config,path,body,trace,validate){
    const check=typeof config.onRequest==='function'?capture(body):null;
    config.onRequest?.('image',path,body,trace);
    validate?.();
    check?.();
}
