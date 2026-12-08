const idPattern=/^[A-Za-z0-9_.:-]{1,160}$/;
const kinds=new Set(['illustration','poster','comic']);

export function artistScheduleKey(scope,kind,target){
    if(typeof scope!=='string'||!scope||scope.length>2000||!kinds.has(kind)||typeof target!=='string'||!target||target.length>1000)return '';
    return 'artist-schedule:'+JSON.stringify([scope,kind,target]);
}

export function artistSchedulePolicy({id,mode,profiles}){
    if(!idPattern.test(id??'')||!['off','once','rotate'].includes(mode)||!Array.isArray(profiles)||profiles.length>24||
        new Set(profiles).size!==profiles.length||profiles.some(profile=>!idPattern.test(profile))||
        mode==='once'&&profiles.length!==1||mode==='rotate'&&!profiles.length)throw Error('请检查画师方案及使用顺序。');
    return {id,mode,profiles:mode==='off'?[]:[...profiles],position:0};
}

export function artistScheduleAt(policy,index){
    if(!policy||policy.mode==='off')return;
    const position=policy.position+index;
    if(policy.mode==='once'&&position!==0)return;
    return {policyId:policy.id,position,profileId:policy.profiles[position%policy.profiles.length]};
}

export function artistSettlement(decision,taskId){
    if(!decision)return;
    return readArtistSettlement({...decision,taskId},taskId);
}

export function readArtistSettlement(value,taskId,scope){
    if(!value)return;
    const {key,policyId,position,profileId,name}=value;
    if(typeof key!=='string'||!key.startsWith('artist-schedule:')||key.length>7000||!idPattern.test(policyId??'')||
        !idPattern.test(profileId??'')||!Number.isSafeInteger(position)||position<0||!idPattern.test(taskId??'')||value.taskId!==taskId)return;
    try{
        const parts=JSON.parse(key.slice('artist-schedule:'.length));
        if(!Array.isArray(parts)||parts.length!==3||artistScheduleKey(...parts)!==key||scope&&parts[0]!==scope)return;
    }catch{return;}
    return {key,policyId,position,profileId,taskId,...(typeof name==='string'&&{name:name.slice(0,80)})};
}

// Called in the same transaction as the artwork write. Old project settings
// remain independent when an original from an earlier policy is recovered.
export function settleArtistArtwork(transaction,value,taskId,scope,abort,done=()=>{}){
    const receipt=readArtistSettlement(value,taskId,scope);
    if(!receipt){done();return;}
    const store=transaction.objectStore('assetState');
    const settledKey='artist-schedule-settled:'+JSON.stringify([receipt.policyId,taskId]);
    const settled=store.get(settledKey);
    settled.onsuccess=()=>{
        if(settled.result){done();return;}
        const current=store.get(receipt.key);
        current.onsuccess=()=>{
            try{
                const policy=current.result;
                if(policy?.id!==receipt.policyId){done();return;}
                const selected=artistScheduleAt(policy,0);
                if(selected?.position!==receipt.position||selected?.profileId!==receipt.profileId){done();return;}
                store.put({...policy,position:policy.position+1},receipt.key);
                store.put(true,settledKey);
                done();
            }catch(error){abort(error);}
        };
    };
}

export function artistScheduleNote(decision){
    return decision?'画师方案 · '+decision.name:'';
}

export function artistScheduleMarkup(){
    return `<details class="studio-card studio-stack" data-field="artistScheduleBox">
      <summary>本项目画师方案</summary><p class="studio-note" data-field="artistScheduleTarget"></p>
      <label>使用方式<select data-field="artistScheduleMode" data-lock><option value="off">保持当前画师串</option><option value="once">下一张只用一次</option><option value="rotate">按图片轮换</option></select></label>
      <label>已保存的画师方案<select data-field="artistScheduleProfile" data-lock></select></label>
      <div class="studio-row"><button type="button" data-field="artistScheduleAdd" data-lock>加入顺序</button><button type="button" data-field="artistScheduleClear" data-lock>清空顺序</button></div>
      <ol data-field="artistScheduleSequence"></ol>
      <button type="button" data-field="artistScheduleSave" data-lock>保存本项目使用方式</button>
      <p role="status" class="studio-note" data-field="artistScheduleStatus"></p>
    </details>`;
}

export function createArtistScheduleView({field,target,profiles,load,save,report}){
    let key='',sequence=[],epoch=0;
    const inputKeys=['artistScheduleMode','artistScheduleProfile','artistScheduleAdd','artistScheduleClear','artistScheduleSave'];
    const disable=value=>{for(const name of inputKeys)field(name).disabled=value;};
    function render(){
        const list=profiles();
        field('artistScheduleProfile').replaceChildren(new Option('选择画师方案',''),...list.map(row=>new Option(row.name,row.id)));
        const root=field('artistScheduleSequence');
        root.replaceChildren(...sequence.map(id=>{
            const li=root.ownerDocument.createElement('li');li.textContent=list.find(row=>row.id===id)?.name??'原方案已删除';return li;
        }));
    }
    async function refresh(){
        const selected=target(),ticket=++epoch;
        key='';disable(true);
        try{
            const saved=selected.key?await load(selected.key):undefined;
            if(ticket!==epoch)return;
            key=selected.key;sequence=[...(saved?.profiles??[])];
            field('artistScheduleTarget').textContent=selected.label;
            field('artistScheduleMode').value=saved?.mode??'off';render();
            const next=artistScheduleAt(saved,0);
            field('artistScheduleStatus').textContent=next?'已结算 '+saved.position+' 张。下一张 · '+(profiles().find(row=>row.id===next.profileId)?.name??'原方案已删除'):
                saved?.mode==='once'?'本次方案已结算。':'当前使用平时选择的画师串。';
        }finally{if(ticket===epoch)disable(!key);}
    }
    function bind(){
        field('artistScheduleAdd').onclick=()=>{
            const id=field('artistScheduleProfile').value;
            if(id&&!sequence.includes(id)&&sequence.length<24){sequence.push(id);render();}
        };
        field('artistScheduleClear').onclick=()=>{sequence=[];render();};
        field('artistScheduleSave').onclick=async()=>{
            try{
                if(!key||key!==target().key)throw Error('创作目标已改变，请重新打开方案设置。');
                await save(key,field('artistScheduleMode').value,sequence);
                await refresh();
            }catch(error){report(error.message,'warning');}
        };
        field('artistScheduleBox').addEventListener('toggle',()=>{
            if(field('artistScheduleBox').open)void refresh().catch(error=>report(error.message,'warning'));
        });
    }
    return {bind,refresh};
}
