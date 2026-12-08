// Pixel observations are reviewable candidates, never canonical archive writes.
export const IMAGE_OBSERVATION_GROUPS=Object.freeze({
    overview:['姓名','种族','实际年龄','外貌年龄','肤色与肌肤质感','所属势力','身份背景','性格与喜好','风格与气质','与User的关系','当前具体位置','整体打扮与当前概况'],
    beauty:['脸型轮廓','眉形与眉妆','眼型与眼神','虹膜与瞳孔','鼻型','唇型与唇妆','眼妆','发色发质','发长刘海与鬓发','具体发型','头面妆饰与花钿','美甲'],
    body:['身高与头身比','整体身形体态','肩颈与锁骨','胸型与大小','背部手臂与手部','腰腹','胯臀与双腿'],
    clothing:['整体穿搭风格','外罩与披搭','上身外衣','连体外衣','中衣','连体中衣','下装','胸罩','内裤','连体内衣','丝袜','高跟鞋'],
    accessories:['发饰','额饰','面饰','耳饰','颈饰','胸饰','肩饰','臂饰','手饰','指饰','腰饰','腿饰','足饰'],
    scene:['当前活动','身体动作姿势与表情目光','具体场景及环境互动']
});
for(const fields of Object.values(IMAGE_OBSERVATION_GROUPS))Object.freeze(fields);
export const IMAGE_OBSERVATION_SLOTS=Object.freeze([...IMAGE_OBSERVATION_GROUPS.clothing.filter(label=>label!=='整体穿搭风格'),...IMAGE_OBSERVATION_GROUPS.accessories]);
const nonvisual=new Set(['姓名','种族','实际年龄','所属势力','身份背景','性格与喜好','与User的关系','当前具体位置'].map(label=>'overview.'+label));
const fieldMap=new Map(Object.entries(IMAGE_OBSERVATION_GROUPS).flatMap(([group,labels])=>labels.map(label=>[group+'.'+label,{fieldId:group+'.'+label,path:[group,label],group,label,observable:!nonvisual.has(group+'.'+label)}])));
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
function text(value,label,{required=false,max=64000}={}){
    if(value===undefined&&!required)return '';
    if(typeof value!=='string'||value.length>max||required&&!value.trim())throw Error(label+'缺少文字或超过'+max+'字符；内容没有被截断。');return value.trim();
}
function identifier(value,label){const out=text(value,label,{required:true,max:200});if(['__proto__','prototype','constructor'].includes(out))throw Error(label+'无效。');return out;}
function messages(value,label,max=100){if(value===undefined)return [];if(!Array.isArray(value)||value.length>max)throw Error(label+'格式不正确。');return value.map(row=>text(row,label,{required:true,max:16000}));}
function list(value,label,max=100){if(!Array.isArray(value)||value.length>max)throw Error(label+'需要有效列表。');return value;}
function confidence(value){if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>1)throw Error('观察把握需要0—1之间的数值。');return value;}
export function observationRegion(value,label='图片区域'){
    if(!Array.isArray(value)||value.length!==4||value.some(n=>typeof n!=='number'||!Number.isFinite(n)||n<0||n>1000)||value[2]<=value[0]||value[3]<=value[1])throw Error(label+'位置无效。');
    return [...value];
}
export function observationTarget(value={}){
    if(!record(value))throw Error('观察目标格式不正确。');
    return Object.fromEntries(['characterId','name','sourceRevision','artworkId'].filter(key=>value[key]!==undefined).map(key=>{
        const item=value[key];if(key==='sourceRevision'&&Number.isInteger(item)&&item>=0)return [key,item];
        if(typeof item!=='string'||item.length>500)throw Error('观察目标'+key+'无效。');return [key,item];
    }));
}
function imageIds(images){const rows=list(images,'观察原图',6).map(row=>identifier(row?.id,'图片编号'));if(!rows.length||new Set(rows).size!==rows.length)throw Error('观察原图编号缺失或重复。');return rows;}
function evidence(raw,ids,{regions}={}){
    const rows=list(raw,'像素观察证据',24);
    if(!rows.length)throw Error('观察候选缺少原图证据，不能作为可采用事实。');
    return rows.map(row=>{
        if(!record(row)||!ids.has(row.imageId))throw Error('观察证据引用了本次未提供的图片。');
        const region=row.region===undefined?undefined:observationRegion(row.region);
        if(row.regionId!==undefined&&(!regions||!regions.has(row.regionId)))throw Error('局部观察引用了未选择的区域。');
        return {imageId:row.imageId,...(region?{region}:{}),...(row.regionId?{regionId:row.regionId}:{}),detail:text(row.detail,'可见证据',{required:true,max:16000})};
    });
}
function receipt(task,images,extra={}){return {kind:'pixel-observation',version:1,task,pixelBased:true,imageIds:imageIds(images),...extra};}
export function observationFieldCatalog(requested){
    const rows=requested===undefined?[...fieldMap.values()].filter(row=>row.observable):list(requested,'要读取的档案项目',59).map(row=>{
        const key=typeof row==='string'?row:row?.fieldId??(Array.isArray(row?.path)?row.path.join('.'):typeof row?.group==='string'&&typeof row?.label==='string'?row.group+'.'+row.label:'');
        const field=fieldMap.get(key);if(!field)throw Error('图片读取项目不在AVS的59项字段中。');return field;
    });
    if(new Set(rows.map(row=>row.fieldId)).size!==rows.length)throw Error('图片读取项目重复，请保留一份。');
    return rows.map(row=>structuredClone(row));
}

export function normalizeAppearanceObservation(raw,{images,target={},requestedFields}={}){
    if(!record(raw))throw Error('图片外貌观察未返回对象。');
    const ids=new Set(imageIds(images)),requested=new Set(observationFieldCatalog(requestedFields).map(row=>row.fieldId)),seen=new Set(),uncertainties=messages(raw.uncertainties,'外貌未确定项');
    const fields=[];
    for(const row of list(raw.fields??[],'外貌观察项目',59)){
        if(!record(row))throw Error('外貌观察项目格式无效。');
        const key=row.fieldId??(Array.isArray(row.path)?row.path.join('.'):'');
        const field=fieldMap.get(key);if(!field||!requested.has(key)||seen.has(key))throw Error('外貌候选字段未请求、重复或不在59项规范中。');seen.add(key);
        const fact=text(row.fact,'结构化事实'),prose=text(row.prose,'完整文学描写');
        if(!fact&&!prose)throw Error('可采用外貌候选不能是空白。');
        if(nonvisual.has(key)){uncertainties.push(field.label+'：图片本身不能证明这项资料；请以正文或用户确认为准。');continue;}
        if(key==='overview.外貌年龄'&&/[0-9一二三四五六七八九十百]+\s*(?:岁|years?\s*old)/i.test(fact+' '+prose)){uncertainties.push('外貌年龄：只保留可见年龄感，不从图片推断准确岁数。');continue;}
        if(key==='body.身高与头身比'&&/\d+(?:\.\d+)?\s*(?:cm|厘米|公分|米高|meters?\s*tall)/i.test(fact+' '+prose)){uncertainties.push('身高与头身比：没有可靠尺度，图片不能证明准确身高。');continue;}
        fields.push({...field,fact,prose,evidence:evidence(row.evidence,ids),confidence:confidence(row.confidence),uncertainty:text(row.uncertainty,'观察保留意见',{max:16000})});
    }
    // Items from an appearance call are not silently adopted into the wardrobe.
    const items=raw.items===undefined?[]:normalizeObservationItems(raw.items,ids);
    return {version:1,kind:'appearance-observation',target:observationTarget(target),fields,items,
        uncertainties,conflicts:messages(raw.conflicts,'外貌冲突'),receipt:receipt('appearance-observation',images)};
}

function normalizeObservationItems(raw,ids){
    return list(raw,'服装与配饰实体',96).map(row=>{
        if(!record(row)||!IMAGE_OBSERVATION_SLOTS.includes(row.slot))throw Error('服饰候选必须使用AVS的24项物品类别。');
        const name=text(row.name,'服饰名称',{required:true,max:500});
        const fact=text(row.design?.fact,'服饰结构化事实'),prose=text(row.design?.prose,'服饰完整文学描写');
        if(!fact&&!prose)throw Error('服饰候选缺少可见设计。');
        // No owner, item_id, worn state or canonical position is created here.
        return {slot:row.slot,name,design:{fact,prose},evidence:evidence(row.evidence,ids),confidence:confidence(row.confidence),uncertainty:text(row.uncertainty,'服饰未确定项',{max:16000})};
    });
}
export function normalizeOutfitObservation(raw,{images,target={},kind='outfit-observation',artworkId}={}){
    if(!record(raw)||!['outfit-observation','wardrobe-proposal'].includes(kind))throw Error('图片服装观察格式无效。');
    const ids=new Set(imageIds(images));
    const tags=messages(raw.tags,'服装标签',40);
    return {version:1,kind,target:observationTarget({...target,...(artworkId?{artworkId}:{})}),name:text(raw.name,'服装方案名称',{required:true,max:500}),
        description:text(raw.description,'服装方案说明'),tags,items:normalizeObservationItems(raw.items??[],ids),
        conflicts:messages(raw.conflicts,'服装冲突'),uncertainties:messages(raw.uncertainties,'服装未确定项'),receipt:receipt(kind,images,{canonicalWrite:false})};
}

function poseSubjects(raw,ids){
    const seen=new Set();return list(raw??[],'姿势人物',22).map(row=>{
        const id=identifier(row?.id,'姿势人物编号');if(seen.has(id))throw Error('姿势人物编号重复。');seen.add(id);
        return {id,label:text(row.label,'人物说明',{required:true,max:500}),pose:text(row.pose,'可见姿势',{required:true}),evidence:evidence(row.evidence,ids),uncertainty:text(row.uncertainty,'姿势未确定项',{max:16000})};
    });
}
function poseContacts(raw,ids){return list(raw??[],'接触关系',40).map(row=>({description:text(row?.description,'可见接触',{required:true}),evidence:evidence(row.evidence,ids),uncertainty:text(row.uncertainty,'接触未确定项',{max:16000})}));}
export function normalizePoseObservation(raw,{images,target={}}={}){
    if(!record(raw))throw Error('姿势观察未返回有效对象。');
    const ids=new Set(imageIds(images)),seen=new Set();
    const detailCandidates=list(raw.detailCandidates??[],'建议复核区域',12).map(row=>{
        const id=identifier(row?.id,'局部区域编号');if(seen.has(id)||!ids.has(row.imageId))throw Error('建议复核区域引用无效。');seen.add(id);
        return {id,imageId:row.imageId,region:observationRegion(row.region),label:text(row.label,'区域名称',{required:true,max:500}),reason:text(row.reason,'复核原因',{required:true,max:16000})};
    });
    return {version:1,kind:'pose-observation',target:observationTarget(target),summary:text(raw.summary,'全图姿势摘要',{required:true}),subjects:poseSubjects(raw.subjects,ids),contacts:poseContacts(raw.contacts,ids),detailCandidates,
        uncertainties:messages(raw.uncertainties,'姿势未确定项'),refinementCount:0,receipt:receipt('pose-observation',images,{stage:'whole-image',additionalObservationLimit:1})};
}
export function normalizePoseRegions(raw,images){
    const ids=new Set(imageIds(images)),seen=new Set();const rows=list(raw,'用户选择的局部区域',4);
    if(!rows.length)throw Error('请先选择要复核的局部区域。');
    return rows.map(row=>{const id=identifier(row?.id,'区域编号');if(seen.has(id)||!ids.has(row.imageId))throw Error('局部区域编号重复或原图不匹配。');seen.add(id);return {id,imageId:row.imageId,region:observationRegion(row.region),label:text(row.label,'局部用途',{max:500})};});
}
export function normalizePoseRefinement(raw,{original,images,regions}={}){
    if(!record(original)||original.kind!=='pose-observation'||original.refinementCount!==0)throw Error('这份全图观察已经复核过一次。请保留结果，或明确重新开始一份全图观察。');
    const ids=new Set(imageIds(images)),selected=normalizePoseRegions(regions,images),regionIds=new Set(selected.map(row=>row.id));
    if(JSON.stringify([...ids].sort())!==JSON.stringify([...(original.receipt?.imageIds??[])].sort()))throw Error('复核原图与全图观察不一致。');
    if(!record(raw))throw Error('局部复核未返回对象。');
    const findings=list(raw.findings??[],'局部复核结果',12).map(row=>{
        if(!regionIds.has(row?.regionId)||!['confirmed','corrected','unclear'].includes(row.status))throw Error('局部复核引用了未选择区域或状态无效。');
        return {regionId:row.regionId,status:row.status,before:text(row.before,'复核前观察'),after:text(row.after,'复核后观察',{required:true}),evidence:evidence(row.evidence,ids,{regions:regionIds})};
    });
    if(!findings.length||selected.some(region=>!findings.some(row=>row.regionId===region.id)))throw Error('局部复核没有覆盖用户选择的每个区域。');
    const subjects=poseSubjects(raw.subjects??original.subjects,ids);
    if(subjects.some(row=>!original.subjects.some(before=>before.id===row.id)))throw Error('局部复核不能新增全图中未确认的人物。');
    return {version:1,kind:'pose-observation',target:structuredClone(original.target),summary:text(raw.summary,'复核摘要',{required:true}),subjects,contacts:poseContacts(raw.contacts??original.contacts,ids),detailCandidates:structuredClone(original.detailCandidates),
        uncertainties:messages(raw.uncertainties,'复核未确定项'),refinementCount:1,selectedRegions:selected,findings,originalObservation:structuredClone(original),receipt:receipt('pose-refinement',images,{stage:'detail-and-whole-image',additionalObservations:1,canonicalWrite:false})};
}
