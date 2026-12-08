import {createVisualResourceRepository,visualClone,visualText,visualId} from './visual-resource-store.js';

export const ARCHIVE_VISUAL_FIELDS=Object.freeze({
    overview:['姓名','种族','实际年龄','外貌年龄','肤色与肌肤质感','所属势力','身份背景','性格与喜好','风格与气质','与User的关系','当前具体位置','整体打扮与当前概况'],
    beauty:['脸型轮廓','眉形与眉妆','眼型与眼神','虹膜与瞳孔','鼻型','唇型与唇妆','眼妆','发色发质','发长刘海与鬓发','具体发型','头面妆饰与花钿','美甲'],
    body:['身高与头身比','整体身形体态','肩颈与锁骨','胸型与大小','背部手臂与手部','腰腹','胯臀与双腿'],
    clothing:['整体穿搭风格','外罩与披搭','上身外衣','连体外衣','中衣','连体中衣','下装','胸罩','内裤','连体内衣','丝袜','高跟鞋'],
    accessories:['发饰','额饰','面饰','耳饰','颈饰','胸饰','肩饰','臂饰','手饰','指饰','腰饰','腿饰','足饰'],
    scene:['当前活动','身体动作姿势与表情目光','具体场景及环境互动']
});
export const archiveFieldCatalog=()=>Object.entries(ARCHIVE_VISUAL_FIELDS).flatMap(([group,labels])=>labels.map(label=>({fieldId:group+'.'+label,path:[group,label],group,label})));
const text=(value,label,max=64000)=>visualText(value,{label,max});
function sourceEvidence(rows=[]){
    if(!Array.isArray(rows))throw Error('图片证据应使用列表。');
    return rows.map(row=>({imageId:text(row?.imageId,'来源图编号',240),detail:text(row?.detail,'图片证据',12000),
        ...(Array.isArray(row?.region)?{region:row.region.map(Number)}:{})}));
}
export function normalizeArchiveCandidate(raw){
    if(!['appearance','outfit','artwork'].includes(raw.mode))throw Error('候选类型不正确。');
    if(raw.fields!==undefined&&!Array.isArray(raw.fields))throw Error('外貌候选字段需要使用列表。');
    if(raw.items!==undefined&&!Array.isArray(raw.items))throw Error('服装候选需要使用列表。');
    if(raw.referenceIds!==undefined&&!Array.isArray(raw.referenceIds))throw Error('候选原图编号需要使用列表。');
    const target=raw.target??{},scope=text(target.scope,'聊天来源',4096);
    const fields=(raw.fields??[]).map(row=>{
        const path=Array.isArray(row.path)?row.path:String(row.fieldId??'').split('.');
        if(path.length!==2||!ARCHIVE_VISUAL_FIELDS[path[0]]?.includes(path[1]))throw Error('候选包含不属于59项档案的字段。');
        return {fieldId:path.join('.'),path:[...path],fact:text(row.fact,'候选事实'),prose:text(row.prose,'候选文学描写'),
            evidence:sourceEvidence(row.evidence),confidence:Number.isFinite(Number(row.confidence))?Math.max(0,Math.min(1,Number(row.confidence))):0,
            uncertainty:text(row.uncertainty,'待核对内容',16000),selectFact:row.selectFact===true,selectProse:row.selectProse===true};
    });
    if(fields.length>59||new Set(fields.map(row=>row.fieldId)).size!==fields.length)throw Error('候选字段重复或超过59项。');
    const items=(raw.items??[]).map(row=>({slot:text(row.slot,'物品类别',100),name:text(row.name,'物品名称',240),
        design:{fact:text(row.design?.fact,'服装事实'),prose:text(row.design?.prose,'服装文学描写')},
        evidence:sourceEvidence(row.evidence),confidence:Number.isFinite(Number(row.confidence))?Math.max(0,Math.min(1,Number(row.confidence))):0,
        uncertainty:text(row.uncertainty,'待核对内容',16000),selected:row.selected===true}));
    if(items.length>120)throw Error('单套候选最多120件，请分套整理。');
    return {id:raw.id,version:1,mode:raw.mode,target:{characterId:text(target.characterId,'角色编号',240),name:text(target.name,'角色名称',240),
        sourceRevision:Number.isSafeInteger(target.sourceRevision)&&target.sourceRevision>=0?target.sourceRevision:null,scope},
        name:text(raw.name,'套装名称',240),description:text(raw.description,'候选说明'),
        tags:(raw.tags??[]).map(value=>text(value,'服装分类标签',100)),
        referenceIds:[...new Set((raw.referenceIds??[]).map(id=>visualId(id,'参考图编号')))],fields,items,
        referenceAssets:(raw.referenceAssets??[]).map(row=>({referenceId:visualId(row.referenceId,'参考编号'),assetId:visualId(row.assetId,'原图编号'),
            revision:Number.isSafeInteger(row.revision)?row.revision:0,purpose:text(row.purpose,'参考用途',100),transfer:text(row.transfer,'参考接收方',100),
            name:text(row.name,'参考名称',500),characterId:text(row.characterId,'参考角色',240),scope:text(row.scope,'参考聊天',4096)})),
        observationDirty:raw.observationDirty===true,
        changeScope:['current','permanent','design'].includes(raw.changeScope)?raw.changeScope:'current',
        uncertainties:(raw.uncertainties??[]).map(value=>text(value,'未确定内容',16000)),conflicts:(raw.conflicts??[]).map(value=>typeof value==='string'?text(value,'冲突',16000):visualClone(value)),
        receipt:visualClone(raw.receipt??{}),sourceArtwork:visualClone(raw.sourceArtwork??{}),
        status:['draft','observed','saved-public','adopted'].includes(raw.status)?raw.status:'draft',
        ...(raw.adoption?{adoption:visualClone(raw.adoption)}:{}),...(raw.publicDesignId?{publicDesignId:visualId(raw.publicDesignId)}:{})};
}
export function createArchiveCandidateStore(host,options={}){
    const repo=createVisualResourceRepository(host,{namespace:'archive-visual-candidates',normalize:normalizeArchiveCandidate,...options});
    return {...repo,async listFor({characterId,scope,mode}={}){return (await repo.list()).filter(row=>(!characterId||row.target.characterId===characterId)&&(!scope||row.target.scope===scope)&&(!mode||row.mode===mode));}};
}
export function candidateProposal(candidate){
    candidate=normalizeArchiveCandidate(candidate);
    if(candidate.observationDirty)throw Error('参考图已改变，请重新看图核对，原候选仍保留。');
    const fields=candidate.fields.filter(row=>row.selectFact||row.selectProse).map(row=>({path:[...row.path],fieldId:row.fieldId,
        ...(row.selectFact?{fact:row.fact}:{}),...(row.selectProse?{prose:row.prose}:{}),evidence:visualClone(row.evidence)}));
    const selectedItems=candidate.items.map((row,index)=>({...visualClone(row),candidateIndex:index})).filter(row=>row.selected);
    return {kind:candidate.mode==='appearance'?'appearance':'outfit',characterId:candidate.target.characterId,sourceRevision:candidate.target.sourceRevision,scope:candidate.target.scope,
        name:candidate.name,changeScope:candidate.mode==='appearance'?candidate.changeScope:'design',source:{imageIds:[...candidate.referenceIds],mode:candidate.mode,observedAt:candidate.receipt.observedAt??Date.now(),model:candidate.receipt.model??'',
            notes:JSON.stringify({candidateId:candidate.id,receipt:candidate.receipt,artworkId:candidate.sourceArtwork.id??''})},
        fields,items:selectedItems.map(row=>({slot:row.slot,name:row.name,design:visualClone(row.design),evidence:visualClone(row.evidence)}))};
}
