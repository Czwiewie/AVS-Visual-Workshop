import {matchingCharacters,witnessIds} from '../identity.js';
import {handTarget,oneMoment,singleBeat} from './nai-action-source.js';
import {normalText} from './nai-vocabulary.js';

// A part is not another copy of the prop. Keep the specific part for contact
// geometry and match it to a whole only in an unambiguous, directed exchange.
const additions={水杯:'cup',马克杯:'mug',碟子:'saucer',盘子:'plate',碗:'bowl',包:'bag',手提包:'handbag',箱子:'box',皮箱:'suitcase',行李箱提手:'suitcase handle',
    信件:'letter',纸条:'note',文件:'document',文件夹:'folder',卡片:'card',照片:'photograph',门:'door',栏杆:'railing',伞把:'umbrella handle',
    伞的把手:'umbrella handle',矿泉水瓶:'water bottle',水瓶:'water bottle',瓶子:'bottle',瓶身:'bottle body',桌面:'tabletop',柜台:'counter',柜台上:'counter',杯底:'cup base',书本:'book',书脊:'book spine',书角:'book corner'};
const hand={左手:'left',右手:'right',双手:'both',两手:'both'};
const parts={手:'hand',手掌:'palm',手腕:'wrist',手臂:'arm',臂:'arm',胳膊:'arm',前臂:'forearm',上臂:'upper arm',肩膀:'shoulder',肩:'shoulder',手肘:'elbow',肘部:'elbow',脸颊:'cheek',后背:'back',背部:'back'};
const item=s=>{
    const n=s.replace(/^(?:这|那)?一[把只本份柄张朵束个封支面枚块颗座件杯瓶条叠]/,'').replace(/(?:上|处)$/,'');
    return handTarget(n)||(Object.hasOwn(additions,n)?additions[n]:'');
};
const groups=[
    ['umbrella','yellow umbrella','umbrella handle'],['cup','teacup','coffee cup','porcelain cup','mug','cup handle','cup base'],
    ['cube','green cube','jade cube'],['key','silver key','copper key','key ring','key handle'],
    ['book','book spine','book corner'],['suitcase','suitcase handle'],['bottle','water bottle','bottle body']
];
export const itemKey=v=>normalText(v).replace(/^(?:the same |the |a |an |one |same )/,'').replace(/^(?:single |shared )/,'');
export function sameProp(a,b){
    const x=itemKey(a),y=itemKey(b);
    if(!x||!y)return false;
    if(x===y)return true;
    return groups.some(g=>g.includes(x)&&g.includes(y)&&
        (g[0]===x||g[0]===y||/ (?:handle|base|ring|spine|corner|body)$/.test(x)||/ (?:handle|base|ring|spine|corner|body)$/.test(y)));
}
const partName=value=>/ (?:handle|base|ring|spine|corner|body)$/.test(value);
const gap=/^(?:两人(?:的)?|双方(?:的)?|与(?:她的)?(?:指尖|手指|伞柄|把手)之间)?(?:手指|指尖|手掌|掌心|手)?(?:与.+?之间)?(?:还没有|尚未|还没|仍未|未曾|并未|没有|未)(?:碰到|碰上|触到|触及|接触到|接触|碰触|触碰)(?:它|对方|物品|伞柄|把手|杯柄|钥匙|方块|信封|手指|指尖)?$/;
const air=/^(?:双方|二人|两人|两者|手指|指尖|掌心|手掌)?(?:与.{1,6})?(?:之间|间)?(?:还|仍|尚)?(?:留有|留着|隔着|有)(?:一道|一条|一小段|一丝|一点|小小的|很小的|微小的)?(?:空隙|缝隙|间隙|距离)$/;
const handClause=/^(?:用|以|的|正用|并用|仍用|还用|则用|伸出|抬起)?(左手|右手|两手|双手)(?:的)?(.*)$/;
const wholeGrip=/^(握着|握住|拿着|提起|提着|拿起|紧握|持着|抓着|抓住|抱着|捧着|托着|端着|托起|托住|捧起|举着|握|夹着|拿|提|端|捧|持|接过了?|接住了?|接到)(.+)$/;
const handoff=/^(?:将|把)?(.{1,14}?)(递向|递给|递到|送向|交给|递往|递出)(.+?)$/;
const verb=/^(伸向|探向|碰到|碰触|触碰|轻触|触到|摸到|搭在|搭上|搁在|放在|撑在|按在|贴在|扶住|扶着|撑住|松开了?|放开了?)(.+)$/;
const release=/^(?:手指|手掌|指尖|手|[左右]手)?(?:已经|已|刚刚|随即)?(?:完全)?(?:松开|放开|离开)(?:了|杯子|杯柄|伞柄|桌面)?$/;
const supportive=word=>/^(?:托|端|捧)/.test(word);
const plain=v=>v.replace(/^(?:仍然|依然|仍|正在|轻轻地|自然地|轻轻|轻(?!触|握)|紧紧|已经|已|刚|自然|则|也|正|还|牢牢|同时){1,3}/,'');
const noJoint=/不愿|尚未递|还没递|尚未接过|还没接过|误以为|迟疑|假装|假设|装作|差点|仿佛|打算|先把|轮流|同时又|而后|转而|数秒后|片刻后|下一格|转场|(?:各|另|每)(?:自|拿|握|持|一)|两把|两个|两只|两枚|两本|两杯|两份|两封|[：:‘’]|想起|希望|曾说|命令|要求她|梦见|例如/;
const bodyVerbs={握住:'handclasp',握着:'handclasp',牵住:'handclasp',牵着:'handclasp',握紧:'handclasp',轻握:'handclasp',抓住:'grasp',拉住:'grasp',扶着:'steady',扶住:'steady',托住:'steady',搭在:'rest',搭上:'rest',搁在:'rest',放在:'rest',按在:'rest',触碰:'touch',轻触:'touch',碰到:'touch',拍了拍:'touch'};
const together={相拥:'hug',相互拥抱:'hug',互相拥抱:'hug',拥抱在一起:'hug',紧紧相拥:'hug',双手相握:'clasp',手牵手:'clasp',击掌:'highfive',掌心相贴:'highfive'};
const namesOf=p=>[p.name,...(p.aliases??[]),p.identity?.name,p.identity?.romanName,...(p.identity?.aliases??[])].filter(n=>typeof n==='string'&&n.trim());
const starts=(s,list)=>list.find(n=>s.startsWith(n)&&!(/[a-z0-9_]$/i.test(n)&&/^[a-z0-9_]/i.test(s.slice(n.length))));

// Pure local read. All IDs below are plan-local IDs, never array offsets.
export function contactEvents(scene,input,people=[],portrait=false){
    const {quote,direct}=oneMoment(scene,input,portrait);
    if(typeof quote!=='string'||!quote||!singleBeat(quote.replace(/(?:还没有|没有|并未)(?=触及|碰到|接触|碰触)/g,'尚未'))||noJoint.test(quote))return [];
    if(input.observations?.some(o=>['pose','props','composite'].includes(o.type))&&!input.design?.fields?.pose)return [];
    const actors=portrait&&input.character?[input.character]:people;
    const names=[...new Set(actors.flatMap(namesOf))].sort((a,b)=>b.length-a.length);
    const pick=name=>{
        const ids=matchingCharacters(actors,name);
        if(ids.length!==1||actors.some(p=>p.id===ids[0]&&p.castExcluded?.includes(name)))return;
        const rows=portrait?scene.characters:scene.characters.filter(r=>r.archiveId===ids[0]);
        if(rows.length!==1||rows[0].identityOverride==='replace')return;
        if(!direct&&witnessIds(actors,rows[0].evidence,[quote])[0]!==ids[0])return;
        return rows[0].id;
    };
    const facts=[];
    for(const sentence of quote.split(/[。！!；;\n]/u)){
        const clauses=sentence.split(/[，,]/u).map(v=>v.trim()).filter(Boolean);
        let actor=direct&&scene.characters.length===1?scene.characters[0].id:'';
        for(let i=0;i<clauses.length;i++){
            let s=clauses[i].replace(/^(?:而|同时|但)(?=.{1,16}(?:手|拥抱))/,'');
            const lead=starts(s,names);
            if(lead){
                actor=pick(lead);
                s=s.slice(lead.length).trim();
            }
            if(!actor||scene.characters.find(c=>c.id===actor)?.identityOverride==='replace')continue;
            const twin=s.match(/^(?:和|与|同)(.+)$/);
            if(twin){
                const name=starts(twin[1],names),target=name&&pick(name);
                const word=name&&twin[1].slice(name.length);
                if(target&&actor!==target&&Object.hasOwn(together,word))facts.push({actor,target,kind:together[word]});
                actor='';continue;
            }
            const hug=s.match(/^(?:紧紧)?(?:拥抱着|抱住了?|拥抱|抱着|搂住了?)(.+)$/);
            if(hug&&names.includes(hug[1])){
                const target=pick(hug[1]);
                if(target&&target!==actor)facts.push({actor,target,kind:'hug'});
                continue;
            }
            const m=s.match(handClause);
            if(!m){
                if(/说|想到|以为|看见|看着|听说|让|要求|提到|看向|朋友|回想|想起|希望|告诉/.test(s)||!i&&!lead&&!direct)actor='';
                continue;
            }
            const side=hand[m[1]],tail=plain(m[2]),next=clauses[i+1]||'';
            const prefix=Object.keys(bodyVerbs).find(k=>tail.startsWith(k));
            const person=prefix&&starts(tail.slice(prefix.length),names);
            if(person){
                const target=pick(person),rest=tail.slice(prefix.length+person.length);
                const where=rest.match(/^的?(左|右)?(手腕|手臂|手掌|手肘|手|前臂|上臂|臂|胳膊|肩膀|肩|脸颊|背部|后背|肘部)(?:上|处)?$/);
                if(target&&actor!==target&&where){
                    const targetSide=where[1]==='左'?'left':where[1]==='右'?'right':'';
                    const part=parts[where[2]];
                    const kind=bodyVerbs[prefix]==='handclasp'&&part!=='hand'?'grasp':bodyVerbs[prefix];
                    facts.push({actor,side,target,targetSide,part,kind});
                }
                continue;
            }
            const setDown=tail.match(/^(?:将|把)(.{1,14}?)(?:放在|放到|搁在|置于)(桌面|桌子|桌|台面|台阶|地面|地上|柜台|长椅|托盘|窗台)(?:上)?$/);
            if(setDown){
                const prop=item(setDown[1]),surface=item(setDown[2])||({台阶:'steps',地上:'ground',台面:'countertop'})[setDown[2]];
                if(prop&&surface&&release.test(next)&&!(/^[左右]手/.test(next)&&!next.startsWith(m[1]))){
                    facts.push({actor,side,prop,surface,kind:'placed'});i++;
                }
                continue;
            }
            const handOver=tail.match(handoff);
            if(handOver){
                const to=handOver[3].replace(/(?:手中|面前|手边)$/,'');
                const target=names.includes(to)&&pick(to),prop=item(handOver[1]);
                if(prop&&target&&target!==actor)facts.push({actor,side,prop,target,kind:'offer',ongoing:/递向|送向|递往/.test(handOver[2])});
                continue;
            }
            const take=tail.match(wholeGrip),other=tail.match(verb);
            const op=take||other;
            const prop=op&&item(op[2]);
            if(!prop){
                if(!release.test(s))facts.push({actor,side,occupied:true});
                continue;
            }
            let kind=take?(/^接/.test(op[1])?'take':supportive(op[1])?'palm':'grip'):
                /^(松|放开)/.test(op[1])?'release':/^(伸|探)/.test(op[1])?'reach':
                /^(撑|扶)/.test(op[1])?'brace':/^(搭|放在|搁|按|贴)/.test(op[1])?'rest':'touch';
            if(kind==='reach'&&(gap.test(next)||air.test(next)))kind='gap';
            facts.push({actor,side,kind,prop,retains:/仍|依然|还是/.test(m[2]),acquired:/已经接过|已接过|已经接住|已接住/.test(m[2])});
        }
    }
    return facts;
}
export function matchContacts(facts){
    const pairs=[],taken=new Set(),unsafe=new Set();
    const overlap=(a,b)=>!a||!b||a==='both'||b==='both'||a===b;
    const slots=a=>[[a.actor,a.side],...(!a.prop&&a.target&&(!a.part||/^(hand|palm|wrist|arm|forearm|upper arm|elbow)$/.test(a.part))?[[a.target,a.targetSide]]:[])];
    for(const a of facts)for(const b of facts){
        if(a===b)continue;
        if(slots(a).some(([p,u])=>slots(b).some(([q,v])=>p===q&&overlap(u,v)))){unsafe.add(a);unsafe.add(b);}
    }
    for(const a of facts){
        if(a.occupied||unsafe.has(a)||taken.has(a))continue;
        if(!a.prop){pairs.push(a);continue;}
        const peers=facts.filter(f=>f!==a&&sameProp(f.prop,a.prop));
        if(!peers.length){
            if(a.kind==='offer'&&facts.some(f=>f.actor===a.target&&(f.prop||f.occupied)))continue;
            if(['placed','grip','palm','brace','rest','touch'].includes(a.kind)||a.kind==='offer'&&a.ongoing)pairs.push(a);
            continue;
        }
        if(peers.length!==1||a.kind==='placed')continue;
        const b=peers[0];
        if(unsafe.has(b)||taken.has(b)||b.actor===a.actor||b.target&&b.target!==a.actor||a.target&&a.target!==b.actor)continue;
        const prop=partName(a.prop)||['umbrella','key','cube','cup','bottle'].includes(a.prop)&&!partName(b.prop)?b.prop:a.prop;
        const to={...a,prop,target:b.actor,receiver:b};
        if(a.kind==='offer'&&['gap','reach','touch'].includes(b.kind))pairs.push({...to,kind:b.kind==='touch'?'touching':b.kind});
        else if(a.kind==='offer'&&!a.ongoing&&b.acquired)pairs.push({...to,kind:'passed'});
        else if(a.kind==='release'&&['grip','take','palm'].includes(b.kind))pairs.push({...to,kind:'passed'});
        else if((a.kind==='grip'||a.kind==='palm')&&a.retains&&['touch','gap','reach','take','grip'].includes(b.kind))
            pairs.push({...to,kind:b.kind==='touch'?'touching':/grip|take/.test(b.kind)?'shared':b.kind});
        else continue;
        taken.add(a);taken.add(b);
    }
    return pairs;
}
