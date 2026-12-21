// Shared, source-equivalent measurement reader in the companion Core.
  // Read role-local, explicitly stated measurements. A prose conflict must not
  // fall through to a different old fact. Never infer one measure from another.
  function avs5BodyRead(body){
    const normalize=s=>typeof s==='string'?s.normalize('NFKC').toUpperCase().replace(/(\d)\s+(?=\d)/g,'$1、').replace(/[\s\u200b\ufeff]+/g,'').replace(/CM|公分/g,'厘米').replace(/CUP/g,'罩杯'):'';
    function number(t){
      const s=t.replace(/[一二三四五六七八九零〇两]/g,c=>'123456789002'['一二三四五六七八九零〇两'.indexOf(c)]).replace('点','.');
      if(/^\d{1,4}(?:\.\d{1,2})?$/.test(s))return Number(s);
      const m=/^(?:([1-9]?)百)?(?:([1-9]?)十([1-9]?)|0([1-9]))?(\.\d{1,2})?$/.exec(s);
      if(!m||!/[十百]/.test(s))return NaN;
      return (m[1]!=null?Number(m[1]||1)*100:0)+(m[2]!=null?Number(m[2]||1)*10:0)+Number(m[3]||m[4]||0)+Number(m[5]||0);
    }
    const prefix=/(?:约为|约有|大约|高达|恰有|仅有|不过|只有|足有|足足|已有|达到|达到了|正好|恰好|仅为|同为|整整|刚好|则是|恰是|[为是在有达约仅:=]){0,3}$/;
    function blocked(pre,post,letter=false){
      return /(?:并非|不是|不及|不到|不足|至少|不超过|超过|高于|低于|介于|大于|小于|近|原为|原本|曾是|曾经|原先|穿鞋后?|连鞋|着鞋|束胸后?|穿戴后?|[<>=~±至到或—–-])$/.test(pre)||
        (letter?/[A-Z][、/和与]$/:/[\d一二三四五六七八九十百零〇米][、/和与]$/).test(pre)||
        /^(?:[~±—–-]|至|或更|[到与和、/或](?:约)?[\d〇零一二三四五六七八九十百两]|[，,](?:约)?[\d〇零一二三四五六七八九十百两]+(?:厘米|米|M)|变为|改为|变成|及?以[上下内]|多|余|几|开外|出头|左右不等|毫米|分米|公斤|英寸|斤|岁|[A-Z%])/u.test(post)||
        letter&&/^[到与和、/或][A-Z]/.test(post);
    }
    function cm(raw,label,height){
      if(!raw)return;
      const s=raw.replace(/上下胸围|下胸围|胸下围|胸围差|胸围增幅/g,'其他');
      const left=new RegExp('(?:'+label+')$'),right=new RegExp('^(?:左右|上下)?的?(?:'+label+')');
      const values=new Set();
      const re=/([\d一二三四五六七八九零〇两十百]+(?:[.点][\d一二三四五六七八九零〇]+)?)(?:米([\d一二三四五六七八九零〇两十]+)(?:厘米)?|(厘米|米|M))?/gu;
      for(const m of s.matchAll(re)){
        const before=s.slice(Math.max(0,m.index-40),m.index),after=s.slice(m.index+m[0].length,m.index+m[0].length+40);
        const head=before.replace(prefix,''),lead=left.test(head)||height&&head==='高',tail=right.test(after);
        const meter=m[2]!=null||m[3]==='米'||m[3]==='M',unit=meter||!!m[3];
        const rest=after.replace(/^[A-Z]{1,3}罩杯/,'');
        const standalone=!head&&(/^[。，,；;!！]?$/.test(rest)||unit&&/^[。，,；;!！]/.test(rest)&&!/^.[\d〇零一二三四五六七八九十百两]+(?:厘米|米|M)/u.test(rest));
        if(!lead&&!tail&&!standalone)continue;
        if(!unit&&!/^(?:$|[。，,；;、!！()（）]|的)/.test(rest))return null;
        if(blocked(lead?head.replace(left,''):head,rest)||meter&&/^(?:分|寸)/.test(after))return null;
        let n=number(m[1]);
        if(m[2]&&(/[.点]/.test(m[1])||number(m[2])>=100))return null;
        if(meter)n=Math.round(n*100)+(m[2]?number(m[2])*(m[2].length===1&&m[2]!=='十'?10:1):0);
        if(!(n>0&&Number.isFinite(n))||!unit&&n<10)return null;
        values.add(n);
      }
      if(values.size&&/(?:同伴|另一(?:个)?人|另一个|变身后|改为|变为|涨到|长到|增至|减至|对方).{0,6}[\d一二三四五六七八九十百零〇](?:厘米|米|M)/.test(s))return null;
      if(new RegExp('(?:'+label+')(?:尚|仍|暂)?(?:未知|不明|不详|不确定|未定|待定|未确认|无数据)').test(s))return null;
      return values.size>1?null:values.values().next().value;
    }
    function cup(s){
      const values=new Set();
      for(const m of s.matchAll(/([A-Z]{1,3})(?:罩杯|杯)|(?:罩杯|杯码)(?:大小)?(?:为|是|达到|:|=)?([A-Z]{1,3})/g)){
        const v=m[1]||m[2],pre=s.slice(0,m.index),post=s.slice(m.index+m[0].length);
        if(/[A-Z]$/.test(pre)||blocked(pre.replace(/达到$/,''),post,true)||!/^([A-Z])\1*$/.test(v))return null;
        values.add(v);
      }
      if(/罩杯(?:尚|仍|暂)?(?:未知|不明|不详|不确定|未定|待定|未确认|无数据)/.test(s))return null;
      return values.size>1?null:values.values().next().value;
    }
    function read(key,label,isHeight=false){
      const rec=body?.[key];
      const parse=t=>typeof t==='string'&&t.length>16000?null:label?cm(normalize(t),label,isHeight):cup(normalize(t));
      const v=parse(typeof rec==='string'?rec:rec?.prose);
      return v===undefined?(parse(rec?.fact)??null):v;
    }
    return {height:read('身高与身体比例','身高|身量|净高|个头|个子|身长',true),bust:read('胸型与大小','上胸围|胸围|胸部围度'),cup:read('胸型与大小'),
      waist:read('腰腹与腰线','腰围|腰部围度'),hips:read('臀胯与身体曲线','臀围|臀部围度')};
  }
export {avs5BodyRead};
