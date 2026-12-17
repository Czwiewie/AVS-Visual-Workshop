// These heuristics order local suggestions. Absence of an action keyword
// does not disqualify a frame that the planner found in a quiet scene.
import {repeatedFloor} from './beat-memory.js';

const administrative=/^\s*(?:[-*#>]+\s*)?(?:【|\[)?(?:选项|选择|候选|备选行动|请选择|行动建议|行动选项|可选行动|下一步|指令|系统提示|总结|任务目标|状态栏|当前状态|系统消息|剧情摘要|好感度|option[s]?|choices?|summary|status)(?:\s*[：:\d「【】\]]|\s*$)/iu;
const option=/^\s*(?:[-*]?\s*\[[ xX]\]|[①-⑳]|[（(]?[0-9一二三四五六七八九]{1,2}\s*[）)、、]|[A-HＡ-Ｈ]\s*[.．、)）:：]|\||\{["']|(?:[-*]|\d+[.)、])\s*【)/u;
const hide=s=>' '.repeat(s.length);
function mask(body){
    // Mask in UTF-16 units across sentence boundaries. Dialogue often
    // contains multiple sentences. Do not remove bytes from the original.
    const blanked=body.replace(/\x60{3}[\s\S]*?(?:\x60{3}|$)|\x60[^\n\x60]*\x60|“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*"/gu,hide);
    let menu=false;
    return blanked.replace(/[^\r\n]+/gu,line=>{
        if(administrative.test(line)){menu=true;return hide(line);}
        if(option.test(line)||menu&&/^\s*(?:[-*]|\d+\s*[.)、])/u.test(line))return hide(line);
        menu=false;
        return line;
    });
}
// Temporal framing is deliberately conservative: a bounded flashback
// or prediction may continue after a full stop, until the narrative cuts back.
const past=/(?:那(?:时|天|年|晚|夜|一晚|一日)|当时|当初|往日|昔日|上(?:回|一次|个月|周)|昨(?:日|天|晚|夜)|从前|以前|早年|曾(?:经|在|有|伸|把|将|经常)|[零一二三四五六七八九十百几多半\d]+(?:秒|分钟|小时|天|月|周|年)前|多年前|旧日)/u;
const forecast=/(?:预想|预期|预计|预定|预案|推演|预测|预言|预感|照计划|接下来会|晚些|稍后|再过|届时|过一会|等到|等她|等他|下(?:个[年月星期]|周|次|一回)|未来|将来|明(?:年|晚|早|日)|后天|说不定|假若|若(?:是|能|有|他|她|我|你)|难道|莫非|岂(?:会|能)|[会能]不会|将(?:在|于|与|和|伸|接|拉|握|见|走|穿|转|做|要|向|被)|一定会|到时候|很快就会|或将|可能要|可望|盼着|只盼|只愿|愿能|多希望|多么想|祈求|想必|估计|想过|脑补)/u;
const returnNow=/^(?:切回|如今|眼下|现在|此刻|此时|这一刻|眼前|这时|现实|然而现实|可眼下|与此同时|当下|回到(?:眼前|现在|现实)|回过神|直到|就在这时|忽然|突然|下一(?:刻|秒))|(?:从梦中|猛然|猛地|骤然)?(?:惊醒|醒来|回过神|回到现实)|(?:但|而|可|然而|就在|直到)(?:此时|这时|现在|眼前|如今|此刻|这一刻|现实)/u;
const flashback=/(?:回忆起|想起|记得|回想起|梦见|梦到|梦中|梦里|在梦里|回到那年|陷入回忆|往事浮现|脑海中浮现|眼前浮现|记忆里|闪回|回忆中|旧日的画面|做了个梦)/u;
const unreal=/原(?:本)?以为|本以为|一度以为|如果|假如|要是|倘若|假使|假设|想象|想像|幻想|设想|希望|心愿|祈祷|期盼|但愿|愿望|盼望|多想|真想|好想|想要|想(?:伸手|握住|接住|抱住|拉住)|渴望|祈愿|计划|准备|打算|将要|将会|即将|明天|日后|或许|也许|可能会|会不会|没准|想起|记起|记得|回想|回忆|脑海中|梦(?:见|到|中|里|境)|曾经|当年|那时候|仿佛看到|原本想|据说|听说|传说中|\b(?:if|would|might|tomorrow|imagine[ds]?|wished?|hoped|dream(?:t|ed)|remembered|planned)\b/iu;
const hypothetical=s=>unreal.test(s)||past.test(s)||forecast.test(s);
const negative=/谈不上|更别说|遑论|何曾|何尝|不曾|根本没|未曾|并非|没来得及|压根没|不可能|差点|险些|差一点|几乎要|并未|没有(?!犹豫|迟疑|停顿)|尚未|没(?:哭|笑|说|抬|转|推|能|敢|去|来得及|握|接|抱|抓|伸|碰)|未能|从未|还未|并不|不会|无法|不敢|不愿|不要|别再|\b(?:never|not|didn't|almost)\b/iu;
const current=/^(?:然而|但是|但此刻|可此刻|而此刻|这时|此刻|此时|眼下|现实中|实际上|事实上|没想到|谁知|下一秒|忽然间|回过神|醒来|眼前|直到|却|反而|但(?!愿)|可(?!能)|(?:but|instead|now)\b)|^.{1,9}(?:却|竟然真的|真的就|还是伸手|还是接住)/iu;
const speech=/^(?:.{0,12}(?:说(?:道)?|喊(?:道)?|回答|念道|叮嘱|命令|嘱咐|大叫|低语|提醒)(?:了?一声)?\s*[:：,，]?|.{0,20}\b(?:said|shouted|whispered)\b[\s,:]*)[。！?!]*$/iu;
const meaningful=/[\p{L}\p{N}]/u;

function fragments(line,view,framed){
    const spans=[];
    const words=view.trim();
    if(!meaningful.test(words))return spans;
    const reported=/^(.{0,12}?)(?:说(?:道)?|喊(?:道)?|回答|命令|嘱咐|提醒)(?:[：:]|她|他|我|你)/u.exec(words);
    if(reported&&!rules.some(r=>r[2].test(reported[1])))return spans;
    if(speech.test(words)&&!rules.some(r=>r[2].test(words)))return spans;
    // A conditional or remembered setup can span several clauses. Negated
    // gestures are local. An explicit return to the present ends the setup.
    let pending=framed,from;
    const save=end=>{
        if(from==null)return;
        const value=view.slice(from,end),trimmed=value.trim();
        if(meaningful.test(trimmed)){
            const at=from+value.indexOf(trimmed),text=line.text.slice(at,at+trimmed.length);
            spans.push({start:line.start+at,end:line.start+at+text.length,text,visible:trimmed});
        }
        from=undefined;
    };
    for(const m of view.matchAll(/[^，,；;：:]+/gu)){
        let at=m.index,s=m[0].trim();
        if(!meaningful.test(s))continue;
        if(current.test(s)||returnNow.test(s))pending=false;
        if(hypothetical(s)||negative.test(s)){
            const pivot=s.search(/却(?!没|未|不)|然而|但是|谁知|反而|但此刻|此刻她|\bbut\b/iu);
            if(pivot>0&&!/^(?:如果|假如|要是|倘若)/u.test(s)){
                save(at);
                at+=m[0].indexOf(s)+pivot;s=s.slice(pivot);pending=false;
            }
        }
        if(hypothetical(s))pending=true;
        if(pending||negative.test(s)){
            save(m.index);continue;
        }
        from??=at;
    }
    save(view.length);
    return spans;
}

export function inspectBeats(lines,body,memory){
    if(!lines.length)return [];
    const visible=mask(body);
    let carry=0;
    return lines.map(line=>{
        const view=visible.slice(line.start,line.end);
        const words=view.trim();
        if(returnNow.test(words))carry=0;
        const parts=fragments(line,view,carry>0);
        if(carry)carry--;
        if(!returnNow.test(words)&&(flashback.test(words)||/(?:设想|预演|想象|计划|祈愿|回忆|梦境|场景|很久以前)[。！：:…]$/u.test(words)))
            carry=2;
        const repeatFloor=parts.length&&memory?.length?repeatedFloor(line.text,memory):undefined;
        return {line,parts,repeatFloor,administrative:administrative.test(line.text)||option.test(line.text)};
    });
}

export function skippedBeat(rows,start,end){
    const selected=rows.filter(({line})=>line.start<end&&line.end>start);
    if(!selected.length)return;
    // Check the entire containing sentence, even when a model quoted just
    // a noun. A new consequence in the same sentence must not be lost.
    const live=selected.filter(({parts})=>parts.some(p=>p.start<end&&p.end>start&&
        meaningful.test(p.visible.slice(Math.max(0,start-p.start),end-p.start))));
    if(!live.length)return {skip:true};
    if(live.every(r=>r.repeatFloor!==undefined))return {skip:true,duplicate:true};
}

// Chinese resultative compounds and transfer patterns describe changes
// that plain action tags miss, even for unfamiliar characters and props.
const transfer=/(?:递|塞|送|交|让|还|推|寄|传|扔|丢|抛|搁|放|递还)(?:了|回|还|过|来|到|向|进|入|至|给|在).{0,16}(?:手|怀|掌|臂|面前|身边|她|他|你|我|里|上)|(?:接|拿|取|夺|抢|抽|换|捧|递|交|收|拉)(?:过|来|给|去|回|走)|(?:往|向|朝).{1,12}(?:身边|那边|这边|身侧|面前|一侧|方向).{0,4}(?:偏|挪|倾|推|移|靠)|(?:放|别|扣|披|系|戴|贴|压|夹|搭|绕|垫|撑)(?:在|到|上|进).{1,12}(?:领|肩|胸|头|颈|手|身|膝|怀|背|腕|臂|脸|脚|掌|腰)/u;
const result=/(?:捏|托|抓|扣|拽|咬|拦|按|抵|抱|夹|扶|卡|攥|勾|兜|挡|捂|绊|踩|碰|缠|揽|压|握)(?:了?住|紧|牢|在)|(?:拧|撕|折|扯|掰|压|扭|击|撞|敲|咬|剪|割|砸|踩|拆|划|拔|掀|拍|扳|按|旋|推|踢|挤|拨|拉|弹|洇|晕|翻|冲|掷|甩|滑|刺|烧|滚|抖|散|化|蜷|钻)(?:了)?(?:断|碎|裂|破|掉|成|开|紧|弯|灭|倒|飞|入|过|穿|歪|落|塌|翻|到|下|进|出|散|来)|(?:转|抬|亮|动|摇|立|浮|升|跃|燃|飘|熄|滑|滚|摔|落|停|合|松|滴)(?:了)?(?:起来|下去|下来|过来|出去|进去)|(?:把|将).{1,18}(?:偏|翻|塞|藏|插|拧|推|放|置|按|摊|拢|收|扣|抛|折|交|递|夹|压|扔|掷|抓|接|拽|扯|握|撞|扎|抱|拉|掀|捏|搁|挂|绑|扳|拆|掰|叠|摆|摘|举|摔|摁|扶)(?:了|在|上|下|出|住|开|回|成|进|到|给|向|过)/u;
const contact=/接住|握(?:紧|住|着她|着他)|攥住|拉住|牵(?:起|住)|递(?:给|出|到)|交到|交给|拥住|抱住|搀扶|挡在|揽住|相触|相扣|相拥|抓住|托住|相视|对视|撞进|扑进|松开|抚(?:过|摸|上)|替.{0,12}(?:擦|系|披|拭|整理|掖)|(?:指尖|手指|掌心|双手).{0,10}(?:碰|触|按|抵|贴|扣|搭|重合|交叠|交错|叠在|合拢|勾住)|\b(?:caught|catches|grabbed|embrace[ds]?|handed|reached for|locked eyes)\b/iu;
const effect=/显出|显露|显现|变成|渗出|绽开|翻转|映现|看清|辨认出|认出|重合|重叠|停下|凝固|坍塌|裂开|崩塌|冲破|炸开|碎裂|破碎|摔碎|断裂|现身|揭开|熄灭|熄了|消散|散开|露出|浮现|映出|亮起|亮了|洒落|停在半空|定格|脱手|掉落|掉在|溅起|砸在|涌出|推门而入|\b(?:shatter(?:ed|s)|erupted|revealed|crumbled|emerged)\b/iu;
const expression=/(?:目光|视线|眼神|眼底|眉(?:头|梢|峰)?|嘴角|唇角|眼尾|睫毛|眼睫|眼帘|眼眶|瞳孔|笑容|笑意|神色|表情|脸色|呼吸|指尖|手指|肩膀|脚步|笔尖|动作|筷子|手腕|喉结|鼻尖|眼角|下巴|眼皮|睫羽|指节).{0,12}(?:移|躲|偏|垂|避|停|顿|微|抬|颤|缩|红|僵|收|松|紧|黯|亮|暗|散|弯|扬|翘|落|沉|皱|蹙|挑|勾|闪|变|转|淡|凝|掠|滞|扫|下压|抖|眨|褪)|泪(?:水|珠|光|痕)|落泪|微笑|红了眼|哽咽|怔住|愣住|僵住|垂眸|抿(?:了抿|紧)?唇|咬唇|颤抖|手一顿|低下眼|别开(?:脸|视线)|移开(?:视线|目光)|\b(?:gasped|smiled|tears?|flinched|averted|hesitated|trembled)\b/iu;
const motion=/蹲下|弯腰|探身|起身|侧身|翻身|后退|靠近|冲向|扑向|摊开|捧起|跪倒|躬身|抬眼|偏头|低头|摘下|拂去|伸出|伸手|跃起|腾空|踉跄|奔向|纵身|回身|转身|飞扑|俯身|跪下|抬手|抬起|冲出|回头|回眸|抬眸|拂过|展开|倒下|飘起|掠过|落在|滑落|翻涌|坠落|摔落|\b(?:turned|leapt|dashed|sprang|knelt|fell|rushed)\b/iu;
const setting=/逆光|余晖|暮色|倒影|曙光|日出|霞光|星河|极光|雪幕|灯火|烟花|照亮|闪电|雨幕|夕阳|破晓|\b(?:silhouette|lightning|sunlight|sunset|reflections?)\b/iu;
const detail=/水珠|雨滴|发梢|指尖|掌心|袖口|衣摆|裙摆|眼睫|睫毛|脸颊|侧脸|肩头|鞋尖|倒映|光斑|花瓣|碎片|\b(?:fingertips|droplets|sleeves|petals)\b/iu;
const shift=/突然|忽然|猛地|竟然|骤然|终于|却|刹那|一瞬|就在这时|\bsuddenly\b/iu;
const rules=[
    ['contact','人物互动',{test:t=>contact.test(t)||transfer.test(t)},12],['reaction','表情变化',expression,10],
    ['turn','可见转折',{test:t=>effect.test(t)||result.test(t)},10],['action','动作瞬间',motion,6],
    ['setting','环境揭示',setting,3],['detail','可见细节',detail,2]
];
function rankPart(part,n,repeatFloor){
    const {visible:t,start,end,text}=part;
    if(t.length<3||t.length>640)return;
    const hits=rules.filter(r=>r[2].test(t));
    if(!hits.length)return;
    const [kind,label,,weight]=hits[0],concrete=weight>=6;
    const next=hits.slice(1).find(r=>r[3]>=6);
    const pivot=concrete&&shift.test(t);
    const paired=concrete&&/(?:另一(?:只|条)?手|双手|左手.{0,30}右手|右手.{0,30}左手|两人|对方|两只|一手.{0,20}一手|指缝|指腹|手背|双臂|肩膀|腕|肘|膝弯)/u.test(t);
    const consequence=concrete&&/(?:[扭撕割剪掰砸折拧打撞摔碰击](?:了)?[断破碎成裂]|终于|随即|紧接着|下一秒|顿时|竟|才发现|这才|第一次|第[二三]次|刹那|露出|一点点|渐渐|逐渐)/u.test(t);
    const score=weight+(paired?2:0)+(consequence?2:0)+(next?4:0)+(pivot?2:0)+(t.length>=10&&t.length<=140?1:0);
    const reason=label+(next?' · '+next[1]:pivot?' · 剧情转折':'');
    return {text,start,end,kind,reason,n,score,repeatFloor,key:t.replace(/[\s\p{P}\p{S}]+/gu,'').toLowerCase()};
}
function near(a,b){
    if(a===b)return true;
    if(Math.min(a.length,b.length)<6)return false;
    const pairs=new Set();
    for(let i=1;i<a.length;i++)pairs.add(a.slice(i-1,i+1));
    let n=0;
    for(let i=1;i<b.length;i++)if(pairs.delete(b.slice(i-1,i+1)))n++;
    return n>.77*(Math.max(a.length,b.length)-1);
}

export function shortlist(rows,limit){
    const candidates=[];
    rows.forEach(({parts,repeatFloor},n)=>{
        for(const part of parts){
            const row=rankPart(part,n,repeatFloor);
            if(row)candidates.push(row);
        }
    });
    const chosen=[];
    for(let i=0;i<Math.min(5,Math.floor(limit));i++){
        let best,value=-Infinity;
        for(const row of candidates){
            if(chosen.some(x=>near(x.key,row.key)))continue;
            const score=row.score-(row.repeatFloor!==undefined?32:0)-
                (chosen.some(x=>x.kind===row.kind)?5:0)-(chosen.some(x=>Math.abs(x.n-row.n)<=1)?2:0);
            if(score>value){value=score;best=row;}
        }
        if(!best)break;
        chosen.push(best);
    }
    return chosen.map(({text,start,end,kind,reason,repeatFloor},i)=>({
        id:'B'+(i+1),text,start,end,kind,reason,...(repeatFloor===undefined?{}:{repeatFloor})
    }));
}
