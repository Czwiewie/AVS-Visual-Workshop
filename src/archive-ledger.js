import {readForDrawing,readerGuide} from './archive-reading.js';
// Mirrors the read-only V4.3.0 visual groups. No writes to the archive.
export const archiveFields={
  "overview": [
    "姓名",
    "种族",
    "种族外貌与特殊生理特征",
    "实际年龄",
    "外貌年龄",
    "所属势力",
    "身份背景",
    "性格与喜好",
    "风格与气质",
    "与User的关系",
    "当前具体位置",
    "人物整体印象"
  ],
  "beauty": [
    "面部整体容貌",
    "脸型轮廓",
    "眉形与眉妆",
    "眼型与眼神",
    "睫毛与眼睑",
    "虹膜与瞳孔",
    "眼妆",
    "鼻型",
    "唇型与唇妆",
    "面部肤质与妆面",
    "耳部外形",
    "发色发质",
    "发长刘海与鬓发",
    "具体发型",
    "头面妆饰与花钿",
    "美甲"
  ],
  "body": [
    "身高与身体比例",
    "整体身形与体态",
    "肌肤色泽与质感",
    "肩颈与锁骨",
    "胸型与大小",
    "背部与肩胛",
    "腰腹与腰线",
    "臀胯与身体曲线",
    "双臂与手腕",
    "双手与手指",
    "双腿与膝部",
    "脚踝与双足"
  ],
  "clothing": [
    "整体穿搭风格",
    "外罩与披搭",
    "上身外衣",
    "连体外衣",
    "中衣",
    "连体中衣",
    "下装",
    "胸罩",
    "内裤",
    "连体内衣",
    "丝袜",
    "高跟鞋"
  ],
  "accessories": [
    "发饰",
    "额饰",
    "面饰",
    "耳饰",
    "颈饰",
    "胸饰",
    "肩饰",
    "臂饰",
    "手饰",
    "指饰",
    "腰饰",
    "腿饰",
    "足饰"
  ],
  "scene": [
    "当前活动",
    "身体动作与姿势",
    "面部表情与目光",
    "当前妆发与肌肤状态",
    "当前衣饰呈现",
    "具体场景及环境互动",
    "完整当前画面"
  ]
};
export const archiveSlots=[...archiveFields.clothing.slice(1),...archiveFields.accessories];
const slotOf=s=>s==='鞋履'?'高跟鞋':s;
const bad=x=>/^(lost|destroyed|discarded|missing|deleted|已遗失|已销毁|已丢弃)$/i.test(x?.condition);
const state=x=>x?.wearState??x?.wear_state;
const owner=x=>x?.ownerId??x?.owner_id;
const idOf=x=>x?.item_id??x?.id;
const array=a=>Array.isArray(a)?a:[];
const rows=p=>p?.wardrobe?.shootOnly?array(p.worn):array(p?.archiveItems??p?.items??p?.worn);
const stable=x=>typeof x==='string'?x.trim().slice(0,160):'';
export function withinMoment(p,source){
    if(p.archiveSource?.characterId&&p.archiveSource.characterId!==p.id || p.wardrobe?.characterId&&p.wardrobe.characterId!==p.id)return false;
    if(!source||!p.archiveSource)return true;
    const {messageId,swipe}=p.archiveSource;
    return Number.isInteger(messageId)&&messageId>=0&&Number.isInteger(source.index)&&
        (messageId<source.index||messageId===source.index&&!source.passage&&
         (!Number.isInteger(swipe)||!Number.isInteger(source.swipe)||source.swipe===swipe));
}
function itemState(p,x,duplicate){
    const shoot=p.wardrobe?.shootOnly&&x.source==='selected-wardrobe-for-this-shoot';
    if(duplicate)return 'conflict';
    if(bad(x)||x.quantity===0)return 'absent';
    if(owner(x)&&owner(x)!==p.id)return 'elsewhere';
    if(shoot)return 'selected';
    const members=array(x.members);
    if(state(x)==='not_worn')return 'off';
    if(members.length){
        const worn=members.filter(m=>!bad(m)&&state(m)==='worn'&&(!owner(m)||owner(m)===p.id));
        if(worn.length!==members.length)return worn.length?'partial':'uncertain';
    }
    // Earlier poster snapshots already filtered wear, then dropped wearState.
    if(!state(x)&&!members.length&&!p.archiveItems&&!p.items&&array(p.worn).includes(x))return 'worn';
    return state(x)==='worn'?'worn':state(x)==='partial'?'partial':'uncertain';
}
export function wardrobeLedger(people,source){
    const ids=new Map();
    const valid=array(people).filter(p=>p?.id&&withinMoment(p,source));
    for(const p of valid)for(const x of rows(p)){
        const key=stable(idOf(x));if(key)ids.set(key,(ids.get(key)||0)+1);
    }
    return valid.map(p=>{
        const entries=[];
        for(const [i,x] of rows(p).entries()){
            if(!x||!archiveSlots.includes(slotOf(x.slot)))continue;
            const key=stable(idOf(x));
            const status=itemState(p,x,!!key&&ids.get(key)>1);
            const prior=!!source&&(p.archiveSource?.messageId!==source.index||p.archiveSource?.kind==='last_known'||p.archiveSource?.timing==='before this reply');
            entries.push({i,key,slot:slotOf(x.slot),status:prior&&['worn','partial'].includes(status)?'prior':status});
        }
        return {person:p,entries};
    });
}
const rule=' Treat garmentState as a per-person item index. Only worn or selected is positive wardrobe evidence. Partial means use individual worn members only. Prior requires confirmation at this beat. Off, elsewhere, absent, uncertain and conflict never establish wear. A legal owner is not a wearer. Keep off-body items only at a location actually shown in the story. Respect the requested crop, local changes and user selections. Never print index keys.';
export function projectWardrobe(input,people,source,crop=()=>false){
    const ledger=wardrobeLedger(people,source);
    let sent=false;
    const indexed=(p,record)=>{
        const row=ledger.find(r=>r.person===p);
        if(!row)return {archiveId:p.id,name:p.name,...(record.fandomIdentity?{fandomIdentity:record.fandomIdentity}:{})};
        const earlier=!!source&&(source.passage||p.archiveSource?.timing==='before this reply'||p.archiveSource?.kind==='last_known'||
            (Number.isInteger(p.archiveSource?.messageId)&&p.archiveSource.messageId<source.index));
        if(!row.entries.length&&!earlier)return record;
        const out={...record};
        for(const k of ['facts','literature']){
            if(!record[k])continue;
            out[k]={...record[k]};
            if(earlier){
                delete out[k].scene;
                if(out[k].overview){
                    out[k].overview={...out[k].overview};
                    delete out[k].overview['当前具体位置'];
                    delete out[k].overview['人物整体印象'];
                    delete out[k].overview['整体打扮与当前概况'];
                }
            }
            for(const g of ['clothing','accessories']){
                if(!out[k][g])continue;
                out[k][g]={...out[k][g]};
                // Do not send a stale free-text garment as a second outfit.
                for(const slot of Object.keys(out[k][g]))if(row.entries.some(e=>e.slot===slotOf(slot)&&!['selected','worn'].includes(e.status)))delete out[k][g][slot];
            }
            if(out[k].scene && (p.wardrobe?.shootOnly || row.entries.some(e=>!['worn','selected'].includes(e.status)))){
                out[k].scene={...out[k].scene};
                delete out[k].scene['当前衣饰呈现'];
                delete out[k].scene['完整当前画面'];
            }
            if(out[k].clothing&&row.entries.some(e=>!['worn','selected'].includes(e.status)))delete out[k].clothing['整体穿搭风格'];
            if(out[k].overview&&row.entries.some(e=>!['worn','selected'].includes(e.status))){
                out[k].overview={...out[k].overview};delete out[k].overview['整体打扮与当前概况'];delete out[k].overview['人物整体印象'];
            }
        }
        if(!row.entries.length)return out;
        const key=p.wardrobe?.shootOnly?'worn':Array.isArray(p.archiveItems)?'archiveItems':Array.isArray(p.items)?'items':'worn';
        if(key==='worn'&&!p.wardrobe?.shootOnly&&row.entries.every(e=>e.status==='worn'))return out;
        if(Array.isArray(out[key])&&out[key].length===rows(p).length){
            sent=true;
            out.garmentState={list:key,byIndex:row.entries.map(({i,status})=>[i,status])};
            // Preserve indices used by appearance references. Do not reproduce a
            // second, potentially stale, positive worn list in portrait mode.
            if(key==='archiveItems')delete out.worn;
        }
        return out;
    };
    let edition=false;
    const clean=(p,record)=>{
        const row=ledger.find(r=>r.person===p);
        if(p.archiveFormat===72&&row)edition=true;
        return readForDrawing(indexed(p,record),p,row,source,crop);
    };
    if(source&&Array.isArray(input.optionalAppearance)){
        input.optionalAppearance=input.optionalAppearance.map(record=>{
            const p=people.find(p=>p.id===record.archiveId);return p?clean(p,record):record;
        });
    }else if(!source&&input.character&&people.length===1){
        if(!withinMoment(people[0]))throw Error('海报档案与本次人物或衣橱不一致，请重新选择。');
        input.character=clean(people[0],input.character);
    }
    const attached=source?array(input.optionalAppearance):[input.character].filter(Boolean);
    const reading=attached.some(r=>r.facts||r.literature)?
        ' Read the archive as evidence for this character only. The chosen excerpt and explicit shot changes determine the instant. Resolve left and right wear from current item members. Use facts for stable anatomy, colors, cut and material. Extract only visible details from literary descriptions after checking these facts. Keep posture, gaze and lighting only if consistent with this beat. Do not turn metaphors, examples of normal wear, old locations, or absent details into props or tags. Respect the crop.':'';
    return {ledger,instruction:(sent?rule:'')+reading+(edition?readerGuide:'')};
}
