import {readBaiBaiFile,planBaiBai,applyBaiBai} from './artist-migration.js';
export function migrationMarkup(){
    return '<details class="studio-card" data-field="bbBox" data-nai-only><summary>从柏宝绘迁移画师串 · 只选文字</summary>'+
        '<div class="studio-stack"><p class="studio-note">需要绑定参数、配方和任务预设时，请打开设置 → 备份空间。这里仅复制用户画师串和已填写的正负词、质量词。保留当前选择和所有旧串。同名另存，内容相同跳过。方案只用来标出柏宝绘当前选择，旧方案里的词不导入。内置串请先在柏宝绘复制为用户条目。</p>'+
        '<button type="button" data-lock data-field="bbRead">读取本酒馆画师串</button>'+
        '<label class="studio-file">读取柏宝绘 JSON<input data-field="bbFile" type="file" accept=".json,application/json" data-lock></label>'+
        '<p class="studio-note" role="status" data-field="bbStatus"></p>'+
        '<div class="studio-stack" data-field="bbPreview" hidden>'+
        '<div class="studio-row"><button type="button" data-field="bbAll" data-lock>全选可迁移项</button><button type="button" data-field="bbNone" data-lock>全不选</button></div>'+
        '<label>按名称查找<input type="search" data-field="bbSearch" data-lock></label>'+
        '<p class="studio-note" data-field="bbCount"></p><div class="studio-stack" data-field="bbRows" style="overflow:auto;max-height:38dvh;overflow-wrap:anywhere"></div>'+
        '<div class="studio-row"><button type="button" data-field="bbBack" data-lock>上一页</button><button type="button" data-field="bbNext" data-lock>下一页</button></div>'+
        '<button type="button" class="studio-primary" data-lock data-field="bbApply">迁移所选</button>'+
        '<button type="button" data-lock data-field="bbCancel">取消预览</button></div></div></details>';
}
export function bindMigration({host,field,context,settings,save,uniqueId,scope,valid,sync}){
    const doc=host.document,selected=new Set(),size=20;
    let batch,sourceScope,page=0,epoch=0;
    const el=(type,t)=>{const n=doc.createElement(type);if(t!==undefined)n.textContent=t;return n;};
    const info=t=>{field('bbStatus').textContent=t;};
    const count=()=>{field('bbApply').textContent='迁移所选 '+selected.size+' 条';};
    function clear(){
        epoch++;batch=null;sourceScope=null;selected.clear();page=0;
        field('bbSearch').value='';field('bbPreview').hidden=true;field('bbRows').replaceChildren();field('bbFile').value='';info('');
    }
    function render(){
        if(!batch)return;
        const q=field('bbSearch').value.trim().toLowerCase(),list=field('bbRows');
        const rows=batch.rows.map((r,i)=>({r,i})).filter(({r})=>!q||r.name.toLowerCase().includes(q));
        const pages=Math.max(1,Math.ceil(rows.length/size));
        page=Math.max(0,Math.min(page,pages-1));list.replaceChildren();list.scrollTop=0;
        field('bbCount').textContent='第 '+(page+1)+' / '+pages+' 页，共 '+rows.length+' 条。勾选和全选跨页保留，搜索只筛选显示。';
        field('bbBack').hidden=!page;field('bbNext').hidden=page+1>=pages;
        for(const {r,i} of rows.slice(page*size,(page+1)*size)){
            if(r.status!=='new'){list.append(el('small',r.name+(r.current?' · 来源当前项':'')+' · '+r.message));continue;}
            const label=el('label'),input=el('input');
            label.className='studio-check';input.type='checkbox';input.dataset.lock='';input.checked=selected.has(i);
            input.onchange=()=>{if(input.checked)selected.add(i);else selected.delete(i);count();};
            label.append(input,el('span',r.name+(r.current?' · 来源当前项':'')+(r.renamed?' · 另存':'')));
            const detail=el('details'),e=r.entry;
            detail.append(el('summary','查看词串'));
            for(const [k,t] of [['正面',e.positive],['质量词',e.importedRecipe.qualityText],['负面',e.negative]]){
                const p=el('p',k+'　'+(t||'来源未填写'));p.style.whiteSpace='pre-wrap';detail.append(p);
            }
            list.append(label,detail);
        }
        count();
    }
    const select=all=>{
        selected.clear();
        if(all&&batch)batch.rows.forEach((r,i)=>{if(r.status==='new')selected.add(i);});
        render();
    };
    async function preview(file){
        if(!valid())return;
        clear();sourceScope=scope();
        const token=epoch;
        try{
            const src=file?await readBaiBaiFile(file):context().extensionSettings;
            if(token!==epoch||!valid())return;
            if(sourceScope!==scope())throw Error('读取期间已切换聊天或线路，请重读。');
            batch=planBaiBai(src,settings().artistStrings||[],!file);
            const total=status=>batch.rows.filter(r=>r.status===status).length;
            info('用户串 '+batch.sourceCount+' 条，新增候选 '+total('new')+' 条，重复 '+total('same')+' 条，跳过 '+total('skip')+' 条。'+
                (batch.available<total('new')?'当前最多可选 '+batch.available+' 条。':'')+
                (!batch.sourceCount?'来源中没有已保存的用户串。':''));
            field('bbPreview').hidden=!batch.rows.length;select(true);
        }catch(e){if(epoch===token)info(e.message);}
    }
    field('bbRead').onclick=()=>preview();
    field('bbFile').onchange=e=>{const f=e.target.files?.[0];if(f)void preview(f);};
    field('bbAll').onclick=()=>select(true);field('bbNone').onclick=()=>select(false);
    field('bbSearch').oninput=()=>{page=0;render();};
    field('bbBack').onclick=()=>{page--;render();};field('bbNext').onclick=()=>{page++;render();};
    field('bbCancel').onclick=clear;
    field('bbApply').onclick=()=>{
        if(!valid()||!batch)return;
        if(scope()!==sourceScope){clear();info('聊天或线路已改变，请重新读取。');return;}
        let added;
        try{added=applyBaiBai({batch,selected,settings:settings(),save,uniqueId});}
        catch(e){info(e.message);return;}
        clear();
        info('已新增 '+added.length+' 条。原串及当前选择保持不变，可在上方选择新串。');
        sync(added);
    };
    field('bbBox').ontoggle=()=>{if(!field('bbBox').open)clear();};
    return clear;
}
