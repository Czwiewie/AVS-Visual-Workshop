import {hasPromptCharacterReferences,resolvePromptCharacterReferences} from './prompt-character-references.js';

const locationLabel=entry=>entry.label+' · 第 '+entry.line+' 行，第 '+entry.column+' 列';
const sourceLabel=entry=>entry.source.label??entry.source.kind;
const issueMessages={
    ambiguous:'同名或别名冲突，请选择本次使用的人物。',
    'archive-stale':'正式档案与当前聊天分支尚未同步，请先核对角色档案，或移除失效的引用。',
    unknown:'找不到此角色引用，请改为已登记的名字、别名或角色编号。',
    malformed:'引用格式不完整，请检查名称和结尾的双花括号。',
    'outfit-format':'套装引用须填写角色 ID、竖线和套装名称或编号，并用双花括号闭合。',
    'outfit-role':'找不到此角色 ID。请先核对本次引用的角色编号。',
    'outfit-unknown':'该角色的衣橱中没有这个套装名称或编号。',
    'outfit-ambiguous':'该角色有同名套装，请选择本轮的稳定套装 ID。',
    'outfit-source':'套装缺少可核验的版本或物品明细，请检查来源、重新预览或修改此处。',
};
const referenceLocation=ref=>JSON.stringify([ref.key,ref.start,ref.token]);
const versionLabel=entry=>entry.source.versionId??'修订 '+(entry.source.revision??'未确认');

export function createPromptCharacterReview(document,fields,inputs,{loadIndex,onChange=()=>{}}) {
    const box=document.createElement('section'),button=document.createElement('button'),output=document.createElement('div');
    box.dataset.reviewCharacterReferences='';
    button.type='button';
    button.dataset.reviewCharacterExpand='';
    button.textContent='检查并预览角色与套装引用';
    box.append(button,output);
    const choices=Object.create(null);
    let catalog,report;
    const entered=()=>fields.map(({key,label})=>({key,label,value:inputs[key].value}));
    const marked=()=>entered().some(({value})=>hasPromptCharacterReferences(value));
    function locate(entry) {
        const node=document.createElement('button');
        node.type='button';
        node.dataset.reviewCharacterLocation='';
        node.textContent=locationLabel(entry)+' · '+entry.token;
        node.onclick=()=>{
            const input=inputs[entry.key];
            input.focus();
            input.setSelectionRange(entry.start,entry.end);
        };
        return node;
    }
    function render() {
        box.hidden=!marked();
        output.replaceChildren();
        if(box.hidden||!catalog) {report=undefined;onChange();return;}
        report=resolvePromptCharacterReferences(entered(),catalog.index,choices);
        const activeChoices=new Set(report.issues.map(issue=>issue.id));
        for(const ref of [...report.references,...report.outfitReferences])activeChoices.add(referenceLocation(ref));
        for(const key of Object.keys(choices))if(!activeChoices.has(key))delete choices[key];
        for(const issue of report.issues) {
            const row=document.createElement('div'),note=document.createElement('p');
            note.className='studio-note';
            note.textContent=issueMessages[issue.code];
            row.append(locate(issue),note);
            if(issue.candidates.length) {
                const select=document.createElement('select');
                select.dataset[issue.outfit?'reviewOutfitChoice':'reviewCharacterChoice']='';
                select.setAttribute('aria-label',(issue.outfit?'选择套装':'选择角色')+' · '+locationLabel(issue));
                const option=document.createElement('option');
                option.value='';
                option.textContent='请选择';
                select.append(option);
                for(const person of issue.candidates) {
                    const candidate=document.createElement('option');
                    candidate.value=person.id;
                    candidate.textContent=person.name+' · '+sourceLabel(person)+' · '+person.id+
                        (issue.outfit?' · '+versionLabel(person)+(person.snapshot?'':' · 来源待核对'):'');
                    select.append(candidate);
                }
                select.value=choices[issue.id]??'';
                select.onchange=()=>{
                    if(!select.value)return;
                    choices[issue.id]=select.value;
                    render();
                    output.querySelector(issue.outfit?'[data-review-outfit-reset], [data-review-outfit-choice]':'[data-review-character-reset]')?.focus();
                };
                row.append(select);
            }
            output.append(row);
        }
        for(const ref of [...report.references,...report.outfitReferences]) {
            const row=document.createElement('div'),note=document.createElement('p');
            note.className='studio-note';
            const outfit=!!ref.snapshot;
            note.textContent=ref.displayName+' · '+sourceLabel(ref)+' · '+ref.id+
                (outfit?' · 角色 '+ref.characterId+' · '+versionLabel(ref):
                    ref.appearanceSource&&ref.appearanceSource.recordId!==ref.source.recordId?' · 外貌依据：'+ref.appearanceSource.label:'');
            row.append(locate(ref),note);
            const key=referenceLocation(ref);
            if(Object.hasOwn(choices,key)) {
                const reset=document.createElement('button');
                reset.type='button';
                reset.dataset[outfit?'reviewOutfitReset':'reviewCharacterReset']='';
                reset.textContent=outfit?'重选同名套装':'重选同名角色';
                reset.onclick=()=>{
                    delete choices[key];
                    render();
                    output.querySelector(outfit?'[data-review-outfit-choice]':'[data-review-character-choice]')?.focus();
                };
                row.append(reset);
            }
            output.append(row);
        }
        onChange();
        if(report.issues.length||!report.references.length&&!report.outfitReferences.length)return;
        const preview=document.createElement('details'),summary=document.createElement('summary');
        preview.open=true;
        summary.textContent='引用展开后的发送文本';
        preview.append(summary);
        const changed=new Set([...report.references,...report.outfitReferences].map(ref=>ref.key));
        for(const key of changed) {
            const label=document.createElement('label'),field=document.createElement('textarea');
            label.textContent=fields.find(item=>item.key===key).label;
            field.dataset.reviewCharacterPreview=key;
            field.value=report.fields[key];
            field.rows=4;
            field.readOnly=true;
            label.append(field);
            preview.append(label);
        }
        output.append(preview);
    }
    button.onclick=async()=>{
        button.disabled=true;
        const reread=!!catalog;
        catalog=undefined;
        report=undefined;onChange();
        try{catalog=await loadIndex(reread);render();}
        catch(error){output.textContent=error.message;}
        finally{button.disabled=false;}
    };
    for(const input of Object.values(inputs))input.addEventListener('input',render);
    render();
    return {box,budgetFields(){
        if(!marked())return {};
        return !report||report.issues.length?{pending:true}:{values:report.fields};
    },prepare(){
        if(!marked())return {fields:Object.fromEntries(entered().map(({key,value})=>[key,value])),references:[]};
        if(!report)throw Error('提示词有角色或套装引用，请先检查并预览。');
        if(report.issues.length){
            const issue=report.issues[0];
            throw Error(locationLabel(issue)+(issue.outfit?' 的套装引用尚未处理。':' 的角色引用尚未处理。'));
        }
        return {...report,catalog};
    }};
}
