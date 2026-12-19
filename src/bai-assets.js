import {prepareNaiReference} from './nai-reference.js';
import {arr,str} from './bai-source.js';
export const BAI_ENCODING='application/vnd.avs.nai-vibe';
const b64=bytes=>{let text='';for(let i=0;i<bytes.length;i+=32768)text+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(text);};
const decode=value=>{
    const text=str(value).replace(/^data:image\/(?:png|jpeg|webp);base64,/,'');
    if(!text||text.length>22369624||!/^[a-zA-Z\d+/]+={0,2}$/.test(text))throw Error('附件编码无效');
    return Uint8Array.from(atob(text),ch=>ch.charCodeAt(0));
};
function asImage(text){
    const bytes=decode(text);
    const type=bytes[0]===137?'image/png':bytes[0]===255?'image/jpeg':bytes[0]===82?'image/webp':'';
    if(!type)throw Error('无法识别图片格式');
    return new Blob([bytes],{type});
}
function localGet(host,type,id){
    const vibe=type==='vibe',store=vibe?'vibes':'precise_refs';
    return new Promise((resolve,reject)=>{
        const open=host.indexedDB.open('baibai_image_'+store);
        open.onupgradeneeded=()=>open.transaction.abort();
        open.onerror=()=>reject(Error('未找到本机参考库'));
        open.onblocked=()=>reject(Error('本机参考库正忙'));
        open.onsuccess=()=>{
            const db=open.result;
            try{
                const req=db.transaction(store,'readonly').objectStore(store).get(id);
                req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
            }catch(e){reject(e);}finally{db.close();}
        };
    });
}
export function baiFiles(source){
    const nai=source.nai??{},refs=[...arr(nai.preciseRefs)];
    for(const card of Object.values(nai.cardPreciseRefs??{}))refs.push(...arr(card?.refs));
    return [...arr(nai.vibes).map(r=>['vibe',r]),...refs.map(r=>['precise',r]),...arr(nai.artistPresets).filter(r=>r.previewPath).map(r=>['preview',r])];
}
async function resource(host,kind,row,live,files){
    const path=str(kind==='preview'?row.previewPath:row.dataPath);
    const file=files.get(decodeURIComponent(path.split('/').pop()));
    if(file)return kind==='preview'?file:JSON.parse(await file.text());
    if(!live)throw Error('请一并选择对应附件');
    if(kind!=='preview'&&path.startsWith('idb:'))return localGet(host,kind,path.slice(4));
    const url=new URL(path,host.location.origin);
    const local=decodeURIComponent(url.pathname);
    if(url.origin!==host.location.origin||url.search||url.hash||!(kind==='preview'?/^\/user\/images\/柏宝绘_画师串\/[^/]+\.(?:jpe?g|png|webp)$/i:/^\/user\/files\/bbi-(?:vibe|pref)-[\w.-]+\.json$/).test(local))throw Error('缺少本机附件');
    const response=await host.fetch(url.href,{redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!response.ok)throw Error('未找到原始文件');
    return kind==='preview'?response.blob():response.json();
}
export async function stageBaiAssets({host,bank,live,files=new Map(),old,uniqueId}){
    const saved=[...arr(old?.assets)],writes=[],missing=[];
    function keep(row,type,blob,model=''){
        if(!blob.size||blob.size>16777216||!['image/jpeg','image/png','image/webp',BAI_ENCODING].includes(blob.type))throw Error('附件格式或大小超限');
        if(saved.some(a=>a.id===row.id&&a.type===type&&a.model===model))return;
        const imageId='bb-'+uniqueId();
        saved.push({id:row.id,type,imageId,model});writes.push([imageId,blob]);
    }
    for(const [kind,row] of baiFiles(bank.pack.source)){
        if(saved.some(a=>a.type===kind&&a.id===row.id)&&!files.size)continue;
        try{
            const data=await resource(host,kind,row,live,files);
            if(kind==='preview')keep(row,kind,data);
            else{
                if(data?.image)keep(row,kind,asImage(data.image));
                let ready=false;
                if(kind==='vibe')for(const [model,e] of Object.entries(data?.encodings??{})){
                    if(!e?.encoding)continue;
                    keep(row,'encoding',new Blob([decode(e.encoding)],{type:BAI_ENCODING}),model);ready=true;
                }
                if(kind==='vibe'?!ready:!data?.image)throw Error(kind==='vibe'?'缺少氛围编码':'缺少精确参考原图');
            }
        }catch(e){missing.push((row.name||row.id)+' · '+e.message);}
    }
    return {pack:{...bank.pack,assets:saved},writes,missing};
}
const clip=(v,max=1)=>Math.max(0,Math.min(max,Number(v??1)));
export async function baiReferenceData(plan,bank,library,cardName='',prompt='',host,avatar){
    if(!plan?.refs||bank?.id!==plan.bank)return {};
    const nai=bank.pack.source.nai??{},assets=bank.pack.assets,v5=plan.model.startsWith('nai-diffusion-5-'),result={};
    async function get(row,type,model=''){
        const meta=assets.find(a=>a.type===type&&a.id===row.id&&a.model===model);
        const blob=meta&&await library.getStyleImage(meta.imageId);
        if(!blob)throw Error('缺少柏宝绘参考附件「'+(row.name||row.id)+'」。请补导附件或关闭随方案使用参考图。');
        if(type==='precise'&&host)return prepareNaiReference(host,blob,v5);
        return b64(new Uint8Array(await blob.arrayBuffer()));
    }
    if(!v5&&plan.vibeIds.length){
        const cached=[],strengths=[],key=plan.model.endsWith('curated')?'v4-5curated':'v4-5full';
        for(const id of plan.vibeIds){
            const row=arr(nai.vibes).find(r=>r.id===id);
            if(!row)throw Error('缺少关联氛围参考 '+id);
            cached.push({cache_secret_key:crypto.randomUUID(),data:await get(row,'encoding',key)});
            strengths.push(clip(row.strength));
        }
        const total=strengths.reduce((sum,v)=>sum+v,0);
        result.reference_image_multiple_cached=cached;
        result.reference_strength_multiple=strengths.map(n=>plan.normalize&&total>1?n/total:n);
    }
    if(plan.precise){
        const keyed=avatar&&Object.hasOwn(nai.cardPreciseRefs??{},avatar)?nai.cardPreciseRefs[avatar]:null;
        const card=keyed?(keyed.enabled?keyed:null):Object.values(nai.cardPreciseRefs??{}).find(c=>c?.enabled&&c.cardName&&c.cardName===cardName);
        const refs=[...(card?.ignoreGlobal?[]:arr(nai.preciseRefs)),...arr(card?.refs)];
        if(card?.useCardAvatar&&avatar&&host)refs.unshift({...card.avatarRef,enabled:true,avatar:true});
        const active=refs.filter(r=>r.enabled!==false&&(!r.matchName||[cardName,prompt].some(t=>t.includes(r.matchName)))&&(v5||r.refType!=='costume'));
        if(active.length>16)throw Error('柏宝绘精确参考超过 16 张，请先减少启用数量，本次未提交。');
        if(active.length){
            result.director_reference_images=[];
            for(const r of active){
                if(r.avatar===true&&card?.useCardAvatar&&host&&avatar){
                    const resp=await host.fetch('/characters/'+encodeURIComponent(avatar),{redirect:'error',signal:AbortSignal.timeout(10000)});
                    if(!resp.ok)throw Error('未能读取当前角色卡封面。');
                    result.director_reference_images.push(await prepareNaiReference(host,await resp.blob(),v5));
                }else result.director_reference_images.push(await get(r,'precise'));
            }
            result.director_reference_descriptions=active.map(r=>{
                let type=r.refType||'character&style';
                if(v5&&type==='character'&&r.preferSameOutfit)type='character_mainoutfit';
                if(v5&&type==='character&style'&&!r.preferSameOutfit)type='character&style_anyoutfit';
                return {caption:{base_caption:type,char_captions:[]},legacy_uc:false};
            });
            result.director_reference_strength_values=active.map(r=>clip(r.strength,v5?5:1));
            result.director_reference_information_extracted=active.map(()=>1);
            result.director_reference_secondary_strength_values=active.map(r=>v5?0:Number((1-clip(r.fidelity)).toFixed(6)));
        }
    }
    return result;
}
