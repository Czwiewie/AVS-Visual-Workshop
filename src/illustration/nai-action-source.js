// Literal backstop, not a second scene planner. Read a short selected beat or
// an explicit pose direction only. Never scan history for present actions.
import {matchingCharacters} from '../identity.js';

const nouns={
    方块:'cube',绿色方块:'green cube',绿色立方体:'green cube',绿方块:'green cube',玉质方块:'jade cube',玉块:'jade block',
    椅子扶手:'armrest',扶手:'armrest',座椅扶手:'armrest',椅子上的扶手:'armrest',椅扶手:'armrest',扶手椅扶手:'armrest',
    右侧扶手:'right armrest',左侧扶手:'left armrest',腿:'own lap',膝盖:'own knee',膝头:'own knee',膝:'own knee',
    黄伞:'yellow umbrella',黄色雨伞:'yellow umbrella',雨伞:'umbrella',伞:'umbrella',伞柄:'umbrella handle',
    铜钥匙:'copper key',银钥匙:'silver key',钥匙:'key',钥匙柄:'key handle',钥匙环:'key ring',
    茶杯:'teacup',瓷杯:'porcelain cup',咖啡杯:'coffee cup',玻璃杯:'glass',杯子:'cup',杯柄:'cup handle',
    托盘:'tray',书:'book',书本:'book',笔记本:'notebook',信封:'envelope',信:'letter',纸张:'paper',手机:'phone',
    花束:'bouquet',玫瑰:'rose',手提箱:'suitcase',行李箱:'suitcase',扇子:'fan',折扇:'folding fan',
    门把手:'doorknob',门框:'door frame',桌面:'tabletop',桌沿:'edge of the table',桌子:'table',桌:'table',
    椅背:'chair back',长椅:'bench',窗台:'windowsill',栏杆:'railing',墙壁:'wall',墙:'wall',地面:'ground'
};
const places={座椅:'seat',扶手椅:'armchair',木椅:'wooden chair',石阶:'stone steps',椅面:'seat',王座:'throne',长椅:'bench',椅子:'chair',沙发:'sofa',台阶:'steps',地上:'ground',地面:'ground',床沿:'edge of the bed',窗台:'windowsill'};
const signals={'比耶':'v sign','比出剪刀手':'v sign','比心':'finger heart','托腮':'under own chin','挥手':'waving','五指张开':'fingers spread','五指自然张开':'fingers spread','摊开手掌':'open palm',
    '掌心向上':'palm up','掌心朝上':'palm up','掌心朝下':'palm down','握拳':'clenched fist','垂下':'relaxed at side',
    '下垂':'relaxed at side','垂在身侧':'relaxed at side','抬起':'raised','举起':'raised',
    '叉腰':'on own hip','扶腰':'on own hip','撩起头发':'in own hair','捂嘴':'covering own mouth','捂住嘴':'covering own mouth','贴着脸颊':'on own cheek'};
const number=/^(?:(?:那|这)?一|那|这)[把只本份柄张朵束个封支面枚块颗座件]/;
const transitions=/接着|随后|之前|之后|然后|终于|刚才|准备|就要|原本|本来|想要|过去|将要|正要|打算|开始|上一次|轮到|即将|如果|假如|曾经|仿佛|似乎|忽然|而是|刚刚|继而|紧接|接下来|下一步|原先|本想|曾在|[“”「」『』"？?]|回忆|打算|下一秒|下一刻|一会儿|又把|再把|接过.{1,14}(?:递|放|转)/;
const noAction=/不要|不许|禁止|别让|避免|没有|不再|不应|放弃|并非|绝不|并不|不能|除非|例如|好像|或者|似的|比如|举例|想象|也许|并未|并没有|试图|差点|差一点/;
const handRe=/^(?:她|他|用|以|伸出|抬起|举起|将|的|她的|他的|再用|正用|并用|只用|则用|还用|仍用|另一只)?(左手|右手|双手|两手)(.*)$/;
const handName={'左手':'left','右手':'right','双手':'both','两手':'both'};
const gap=/尚未(?:碰|触|接)|还没(?:碰|触|接)|未(?:碰到|触及|接触)|相隔|仍有空隙|留有空隙/;
const known=(dict,k)=>Object.hasOwn(dict,k)?dict[k]:'';
// Shared literal names only. Never insert unknown story text into a request.
export function handTarget(value){
    return known(nouns,value.replace(number,'').replace(/(?:上|处)$/,'')
        .replace(/^(座椅|椅子|扶手椅)的扶手$/,'扶手'));
}
export function singleBeat(quote){
    return typeof quote==='string'&&quote.length<=360&&!transitions.test(quote)&&!noAction.test(quote);
}
function handEvent(clause,next){
    const match=clause.match(handRe);
    if(!match)return;
    const side=handName[match[1]],tail=match[2].replace(/^(?:仍然|正在|正|还|仍|依旧|轻轻|轻|紧紧|已经|刚刚|刚|自然地|自然|则)/,'');
    if(tail==='比心'&&side==='both')return [side,'gesture','heart hands'];
    if(tail==='合十'&&side==='both')return [side,'gesture','palms together'];
    if(known(signals,tail))return [side,'gesture',signals[tail]];
    if(/^(?:空着|空空|摊开|张开)$/.test(tail))return [side,'free',''];
    if(/^(?:藏在背后|背在身后|放在背后)$/.test(tail))return [side,'gesture','behind back'];
    if(/^(?:被.+挡住|被遮挡)$/.test(tail))return [side,'hidden',''];
    if(/^(?:在画面外|在画外|不入镜|未入镜)$/.test(tail))return [side,'out',''];
    if(/^(?:藏在身后|被衣袖遮住|被袖子挡住|被挡住|被遮住)$/.test(tail))return [side,'hidden',''];
    let verb,target;
    const give=tail.match(/^(?:将|把)(.{1,12}?)(?:递给|递向|递出|送向|伸向)/);
    if(give){verb='offer';target=give[1];}
    else {
        const m=tail.match(/^(握着|握住|紧握|拿着|拿起|提着|举着|抱着|捧着|端着|托着|接住|接过|持着|持|握|拿|提|端|捧|递出|递着|伸向|探向|伸出|伸过去|碰到|触碰|触到|触|轻触|搭在|搁在|放在|落在|平放在|靠在|搭着|搭上|按在|撑着|撑在|扶着|撑住|松开了|松开|放开)(.*)$/);
        if(!m)return;
        target=m[2];
        verb=/^(伸向|探向|伸出|伸过去)$/.test(m[1])?'reach':/^(触|碰|轻触|搭在|按在|搭着|搭上|放在|搁在|落在|平放在|靠在)/.test(m[1])?'touch':
            /^(撑|扶)/.test(m[1])?'support':/^(松|放)/.test(m[1])?'release':/^递/.test(m[1])?'offer':'hold';
    }
    if(verb==='reach'&&gap.test(next))verb='gap';
    const object=handTarget(target);
    if(!object&&(target||!['reach','gap'].includes(verb)))return;
    if(verb==='touch'&&/^(搭在|放在|搁在|落在|平放在|靠在|搭着|搭上)/.test(tail))
        return [side,'rest',object];
    return [side,verb,object];
}
export function oneMoment(scene,input,portrait){
    const direct=portrait?(input.design?.fields?.pose||input.design?.brief||input.posterDirections):
        (input.drawingBrief?.scene||input.requestedFocus);
    if(input.drawingBrief?.omit)return {};
    if(direct)return {direct:true,quote:direct};
    if(portrait||input.cardCanon||Object.keys(input.drawingBrief??{}).length)return {};
    const quote=scene.sourceQuote;
    if(!quote||!input.selectedReply?.includes(quote))return {};
    if(input.selectedPassages?.length&&!input.selectedPassages.some(s=>s.text?.includes(quote)))return {};
    return {direct:false,quote};
}
export function literalMotion(scene,input,people,portrait){
    const {direct,quote}=oneMoment(scene,input,portrait);
    const result=new Map();
    if(!singleBeat(quote))return result;
    if(portrait&&input.observations?.some(o=>['pose','props','composite'].includes(o.type))&&!input.design?.fields?.pose)return result;
    const single=scene.characters.length===1&&(portrait||direct);
    const repeated=new Set();
    for(const sentence of quote.split(/[。！!；;\n]/).map(s=>s.trim()).filter(Boolean)){
        const parts=sentence.split(/[，,]/).map(s=>s.trim());
        let role=single?scene.characters[0]:null;
        if(!portrait){
            // A later name may be the recipient in the same clause.
            // Only a unique leading subject can own the following verb.
            const prefix=people.flatMap(p=>[p.name,...(p.aliases??[])].filter(n=>typeof n==='string'&&n&&parts[0].startsWith(n)))
                .sort((a,b)=>b.length-a.length)[0];
            if(prefix){
                const ids=matchingCharacters(people,prefix);
                const candidates=scene.characters.filter(r=>ids.includes(r.archiveId));
                if(ids.length!==1||candidates.length!==1)continue;
                role=candidates[0];
                if(role.identityOverride==='replace')continue;
                if(!direct){
                    const evidence=matchingCharacters(people,role.evidence||'');
                    if(evidence.length!==1||evidence[0]!==role.archiveId||!quote.includes(role.evidence))continue;
                }
                parts[0]=parts[0].slice(prefix.length).trim();
                if(/^(?:看见|看着|看向|让|叫|请|要求|想起|记得|说|希望|告诉|听说|提到|以为|认为|梦见|的朋友)/.test(parts[0]))continue;
            }else if(matchingCharacters(people,parts[0]).length)continue;
            else if(!role&&scene.characters.length===1&&people.length<=1&&/^(?:她|他)(?:的)?(?:正|在|坐|端坐|站|跪|悬浮|左|右|双|用|重心)/.test(parts[0])){
                const only=scene.characters[0];
                if(only.archiveId&&people[0]?.id!==only.archiveId)continue;
                role=only;
                parts[0]=parts[0].replace(/^(她|他)的?/,'');
            }
        }
        if(!role)continue;
        if(role.identityOverride==='replace')continue;
        let stance='',support='',ambiguous=false;
        const limbs=new Map();
        const put=(part,action)=>{
            if(limbs.has(part)&&limbs.get(part)!==action)ambiguous=true;
            limbs.set(part,action);
        };
        const hands=[];
        for(const [i,part] of parts.entries()){
            if(i&&matchingCharacters(people,part).some(id=>id!==role.archiveId)&&!handRe.test(part))break;
            const current=part.replace(/^(?:正在|正好|仍然|还在|仍|则|她|他|正)(?=坐在|站在|跪在|倚靠|悬浮|端坐|靠坐|屈膝|重心|左脚|右脚)/,'');
            const sit=current.match(/^(靠坐在|端坐在|坐在|跪在|站在)(?:左侧|右侧)?(?:上一级|下一级)?(长椅|座椅|扶手椅|木椅|王座|石阶|椅面|椅子|台阶|沙发|地面|地上|床沿|窗台)(?:上|边|中|里)?$/);
            const posture=sit?({'靠坐在':'sitting back on','端坐在':'sitting upright on','坐在':'sitting on','跪在':'kneeling on','站在':'standing on'})[sit[1]]+' the '+places[sit[2]]:
                /^(?:悬浮在空中|漂浮在空中|悬在半空|悬浮在半空|双脚离地悬浮)$/.test(current)?'floating in midair':
                /^(?:腾空|跃在空中|跃至空中|跃起|腾空而起)$/.test(current)?'mid jump':
                known({端坐:'sitting upright',坐着:'sitting',站立:'standing',站着:'standing',蹲下:'crouching',蹲着:'crouching',单膝跪地:'kneeling on one knee',双膝跪地:'kneeling on both knees'},current);
            if(posture){
                if(stance&&stance!==posture)ambiguous=true;
                stance=posture;
            }
            if(/^(?:身体|上身|上半身)?(?:微微|略微|稍稍)?前倾$/.test(current)){
                if(support.startsWith('weight on '))put('torso','leaning forward');
                else support='leaning forward';
            }
            const weight=current.match(/^(?:重心落在|重心在|重心移到)(左|右)(脚|腿)(?:上)?$/);
            if(weight){
                const cue='weight on '+(weight[1]==='左'?'left':'right')+' '+(weight[2]==='脚'?'foot':'leg');
                if(support.startsWith('weight on ')&&support!==cue)ambiguous=true;
                if(support==='leaning forward')put('torso',support);
                support=cue;
            }
            const leg=current.match(/^(左|右)(脚|腿|膝|膝盖|脚跟|脚尖)(轻轻|微微|略微|稍稍)?(抬起|离地|悬空|着地|落地|踩地|踏地|踩在地上|平放在地上|点地|弯曲|微屈|屈起|向前伸出|向前伸直|向后弯曲|跪地|支撑|踮起)$/);
            if(leg){
                const side=leg[1]==='左'?'left':'right';
                const part=known({'脚':'foot','腿':'leg','膝':'knee','膝盖':'knee','脚跟':'heel','脚尖':'toes'},leg[2]);
                const state=known({'抬起':'raised','离地':'off the ground','悬空':'off the ground','着地':'on the ground',
                    '落地':'on the ground','踩地':'planted','踏地':'planted','踩在地上':'planted','平放在地上':'flat on the ground',
                    '点地':'touching the ground','弯曲':'bent','微屈':'slightly bent','屈起':'bent','向前伸出':'extended forward',
                    '向前伸直':'straight forward','向后弯曲':'bent back','跪地':'on the ground','支撑':'bearing weight','踮起':'raised'},leg[4]);
                put(side+' '+part,(leg[3]&&!state.startsWith('slightly ')?'slightly ':'')+state);
            }
            const crossed=current.match(/^(左|右)腿(?:搭在|叠在|搁在|交叠在)(右|左)(?:腿|膝盖?)(?:上)?$/);
            if(crossed&&crossed[1]!==crossed[2])put('legs',crossed[1]==='左'?'left leg crossed over right':'right leg crossed over left');
            if(/^(双腿交叠|双腿交叉|翘着二郎腿)$/.test(current))put('legs','crossed legs');
            if(/^(双脚并拢|双脚靠拢)$/.test(current))put('feet','feet together');
            if(/^(?:双脚|两脚)(?:平放在地上|平踩地面|平踏地面)$/.test(current))put('feet','both feet flat on the ground');
            if(/^(?:双脚|两脚)(?:离地|悬空)$/.test(current))put('feet','feet clear of the ground');
            const elbow=current.match(/^(左|右)(?:肘|手肘|臂)(微微|略微)?(弯曲|微屈|屈起)$/);
            if(elbow)put((elbow[1]==='左'?'left':'right')+' elbow',elbow[2]||elbow[3]==='微屈'?'slightly bent':'bent');
            const hand=handEvent(current,parts[i+1]||'');
            if(hand)hands.push(hand);
        }
        if(ambiguous||hands.length>2||hands.length===2&&(hands[0][0]===hands[1][0]||hands.some(h=>h[0]==='both'))){repeated.add(role.id);continue;}
        if(!hands.length&&!stance&&!support&&!limbs.size)continue;
        if(result.has(role.id))repeated.add(role.id);
        result.set(role.id,{hands,stance,support,limbs,direct,quote:sentence});
    }
    // A multi-beat account is not a licence to take the final state.
    for(const id of repeated)result.delete(id);
    return result;
}
