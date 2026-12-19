import {impactGlyph} from './impact.js';
import {deliberateRest} from './performance.js';

export const soundKinds={ambient:'环境轻响',motion:'动作声',tension:'气氛字',impact:'冲击重音',echo:'余响'};
const kinds=Object.keys(soundKinds);
const short=(s,n)=>typeof s==='string'?Array.from(s.trim()).slice(0,n).join(''):'';
const key=s=>s.replace(/[\p{P}\p{Z}\s]/gu,'');
const restCue=t=>deliberateRest(t)&&!/(?:忽听|却听见|突然响起|随即响起)/u.test(t);
const sourceFor=(entry,i)=>short(entry.source||entry.effectSource,76)||'sound-'+(i+1);
function normalized(e,i){
    if(!e||typeof e.text!=='string'||!e.text.trim()||Array.from(e.text.trim()).length>8||/[<>\\\n{}]/u.test(e.text))return;
    const kind=e.kind||e.soundKind;
    return {type:'sfx',style:'effect',text:e.text.trim(),anchor:['tl','tr','bl','br'].includes(e.anchor)?e.anchor:'auto',
        soundKind:kinds.includes(kind)?kind:'motion',effectSource:sourceFor(e,i),
        ...(['vertical','horizontal'].includes(e.flow)?{flow:e.flow}:{})};
}
export function shotSound(raw,quote){
    if(raw.sound==='rest'||raw.silent===true)return 'rest';
    if(restCue(quote))return 'rest';
    if(Array.isArray(raw.sound)){
        const valid=raw.sound.slice(0,2).map(normalized).filter(Boolean);
        if(!raw.sound.length||valid.length)return valid;
    }
}
// Only a literal event in this frame may trigger the small compatibility pass.
// A planner can explicitly specify [] or "rest" to opt a frame out.
const found=[
    [/琴弦.*(?:响|颤)|弹响|勾过琴弦|拨(?:动|响|过)(?:了)?(?:琴)?弦|^铮[。！]?$/u,'铮','motion','琴弦'],
    [/(?:拉开|解开|扯开|拆开)(?:了)?(?:纸绳|纸包|包装纸)/u,'窸窣','ambient','纸包'],
    [/(?:铺天盖地的)?(?:电光|电弧|雷光).{0,10}(?:迸|掠|缠|窜|击)/u,'劈啪','motion','电弧'],
    [/(?:裂开|塌陷|轰塌|崩塌|崩裂|塌出|砸).{0,20}(?:坑|碎石|地面|石板)|(?:地面|石板|地砖|地表|山体).{0,18}(?:塌陷|陷落|崩塌|崩裂|炸开|砸穿|深坑)/u,'轰隆','impact','地面塌陷处'],
    [/(?:共鸣力|声纹|声波).{0,8}(?:聚集|亮起|漾开|明灭|颤|浮现|亮了|忽明忽暗)/u,'嗡—','tension','声纹'],
    [/(?:鸟|八哥|雀|鸽).{0,12}(?:振翅|拍翅|扑了扑翅膀)|扑扇着翅膀/u,'扑棱','motion','振翅处'],
    [/(?:尾梢|衣摆|袖口|衣袖).{0,10}(?:扫过|拂过|擦过)|理了理袖口/u,'沙','ambient','轻擦处'],
    [/(?:夜风|微风|晚风).{0,12}(?:吹过|穿过|拂过)|枝叶沙沙/u,'沙沙','echo','风过枝头'],
    [/(?:雨点|细雨|雨滴).{0,12}(?:敲|打|落在|落下)|滴下了?雨水/u,'滴答','ambient','落雨处'],
    [/(?:铃声响|铃铛响|摇响|风铃轻响)/u,'叮铃','ambient','铃'],
    [/(?:瓦片|碎石|碎瓦|石屑).{0,9}(?:滚落|落地|坠下|滚下|落回)/u,'哗啦','echo','碎屑落点'],
    [/(?:琴声|钟声|回声).{0,8}(?:渐远|回荡|远去|渐弱)/u,'嗡…','echo','余音消失处'],
    [/(?:鞋跟|高跟鞋).{0,6}(?:叩响|敲在|轻叩|踏响)/u,'嗒','motion','鞋跟落点'],
    [/(?:檐下|廊下).{0,7}(?:铜铃|风铃).{0,6}(?:轻摇|摇响|碰响)/u,'叮铃','ambient','檐铃'],
    [/(?:门扉|木门|房门).{0,6}(?:推开|缓缓打开)/u,'吱呀','motion','门轴']
];
export function scoreLetters(letters,shot,previous,limit=4){
    const words=letters.filter(l=>l.type!=='sfx');
    const {sound,quote=''}=shot;
    if(sound==='rest'||restCue(quote)||Array.isArray(sound)&&!sound.length)return words;
    const raw=letters.filter(l=>l.type==='sfx'&&l.text?.trim());
    const entries=Array.isArray(sound)?sound:raw.map((l,i)=>({...l,effectSource:sourceFor(l,i),
        soundKind:kinds.includes(l.soundKind)?l.soundKind:/轰|砰|嘭|咚|崩/u.test(l.text)?'impact':'motion'}));
    if(sound===undefined&&!entries.length&&!restCue(quote)&&!/(?:没有|未曾|并未|并不|不再|仿佛|似乎|如果|好像|假如)/u.test(quote)&&quote!==previous?.direction?.quote){
        const m=found.find(([re])=>re.test(quote))||
            (shot.acting?.recoil?[/./u,'轰隆','impact','坑沿']:null);
        if(m&&!(shot.stage==='setup'&&m[2]==='impact')&&!previous?.letters?.some(e=>e.type==='sfx'&&key(e.text)===key(m[1])))
            entries.push(normalized({text:m[1],kind:m[2],source:m[3]},0));
    }
    const chosen=[],seen=new Set(words.map(l=>key(l.text)));
    for(const s of entries){
        if(chosen.length+words.length>=limit)break;
        if(!s?.text||seen.has(key(s.text)))continue;
        if(shot.acting?.heel==='planted'&&shot.acting.power==='resonance'&&shot.stage==='setup'&&s.soundKind==='impact')continue;
        seen.add(key(s.text));
        chosen.push({...s});
    }
    return [...words,...chosen];
}

// Manual opt-in for previously saved plans. Claims no model understanding of the image.
export function fillSounds(record){
    let count=0;
    const panels=[];
    for(const panel of record.panels){
        const quote=panel.direction?.quote||panel.scene?.sourceQuote;
        const letters=panel.letters??[];
        if(!quote||panel.scene?.userDirected||panel.direction?.sound==='rest'||letters.some(l=>l.type==='sfx')||letters.length>=4){
            panels.push(panel);continue;
        }
        const next=scoreLetters(letters,{...panel.direction,quote},panels.at(-1));
        if(next.length>letters.length){panels.push({...panel,letters:next});count++;}
        else panels.push(panel);
    }
    return {record:count?{...record,panels}:record,count};
}
const sans='"Noto Sans CJK SC","Noto Sans SC","Microsoft YaHei",sans-serif';
const serif='"Kaiti SC","STKaiti","KaiTi","Noto Serif CJK SC","Songti SC",serif';
const settings={
    ambient:[.72,500,-5], motion:[1.04,900,-15], tension:[.93,700,5],
    impact:[1.88,900,-14], echo:[.78,600,7]
};
export const soundScale=e=>settings[e.soundKind]?.[0]??1;
export const soundAngle=e=>settings[e.soundKind]?.[2]??-10;
export function measureSound(entry,size,maxWidth,maxHeight){
    const kind=entry.soundKind;
    if(!Object.hasOwn(settings,kind)||entry.type!=='sfx'||!['effect','auto',undefined].includes(entry.style)||
        !entry.text||entry.text.includes('\n')||Array.from(entry.text).length>8)return;
    const bold=kind==='motion'||kind==='impact',ambient=kind==='ambient'||kind==='echo';
    const glyphs=Array.from(entry.text);
    const vertical=entry.flow==='vertical'||entry.flow!=='horizontal'&&(kind==='impact'||kind==='tension');
    const font=settings[kind][1]+' '+size+'px '+(bold?sans:serif);
    const step=size*(kind==='impact'?1.15:bold?.97:1.06),pad=size*(bold?.29:.2);
    const along=step*(glyphs.length-1)+size+2*pad,across=size+2*pad;
    const width=vertical?across:along,height=vertical?along:across;
    if(width>maxWidth||height>maxHeight)return null;
    return {font,size,step,pad,width,height,vertical,style:'effect',lines:[entry.text],sound:{kind,glyphs,bold,ambient}};
}
function streak(ctx,x,y,dx,dy,weight){
    ctx.beginPath();ctx.moveTo(x-weight,y-weight*.24);ctx.lineTo(x+dx,y+dy);
    ctx.lineTo(x+weight,y+weight*.24);ctx.closePath();ctx.fill();
}
// In the measured box: individual glyph rhythm, a tapered attack and a decaying tail.
// All marks are on the text layer; no font fetches and no drawing inside source blobs.
export function paintSound(ctx,row){
    const {kind,glyphs,bold}=row.sound;
    const {x,y,width,height,size,step,vertical,font}=row;
    const impact=kind==='impact',echo=kind==='echo',pressure=kind==='tension';
    const inverse=row.entry.reverseInk;
    const paper=inverse?'#080808':'#fff',ink=inverse?'#fff':'#080808';
    ctx.font=font;ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
    ctx.beginPath();ctx.rect(x,y,width,height);ctx.clip();
    for(let i=0;i<glyphs.length;i++){
        const ch=glyphs[i],f=(i-(glyphs.length-1)/2)*step;
        const drift=(i%2?1:-1)*size*(impact?.078:bold?.046:.014);
        const s=1-i*(echo?.085:impact?.06:bold?.05:.02);
        ctx.save();
        ctx.translate(x+width/2+(vertical?(impact?-drift:drift):f),y+height/2+(vertical?f:drift));
        if(vertical&&/[ー―—…～~]/u.test(ch))ctx.rotate(Math.PI/2);
        if(bold&&ctx.transform){
            ctx.rotate((i%2?.06:-.045));
            ctx.transform(.97,0,impact?-.15:-.11,1.07,0,0);
        }
        if(ctx.scale)ctx.scale(s,s);
        if(impact&&impactGlyph(ctx,ch,size,ink,paper)){ctx.restore();continue;}
        const m=ctx.measureText(ch);
        const dy=Number.isFinite(m.actualBoundingBoxAscent)?(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2:0;
        ctx.strokeStyle=paper;ctx.lineWidth=Math.max(3,size*(bold?.158:.126));
        ctx.strokeText(ch,0,dy);
        ctx.fillStyle=ink;
        if(bold||pressure){
            ctx.strokeStyle=ink;ctx.lineWidth=size*(impact?.041:pressure?.009:.017);
            ctx.strokeText(ch,0,dy);
        }
        ctx.fillText(ch,0,dy);
        if(bold&&!/[—…~！]/u.test(ch)){
            for(const [dx,k] of [[-.36,.21],[-.25,.12],[.36,.16]]){
                const start=dx<0?-.35:.33;
                streak(ctx,size*dx,size*start,size*k*(dx<0?-.42:.25),size*k*Math.sign(dx),size*(impact?.035:.019));
            }
        }
        ctx.restore();
    }
}

