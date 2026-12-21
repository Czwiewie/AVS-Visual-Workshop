import {includesCue} from './nai-vocabulary.js';

export function figureOrigin(data){
    return [data.wardrobe?'本次衣橱':'角色档案',Number.isInteger(data.floor)?'第 '+data.floor+' 楼':'',
        Number.isInteger(data.swipe)?'回复 '+(data.swipe+1):'',Number.isSafeInteger(data.revision)?'修订 '+data.revision:'',
        data.prior?'早前记录':'',data.edition,data.view].filter(Boolean).join(' · ');
}
// Search only the subject's positive paragraph. Do not credit a cue from a
// different subject, the negative appendix, an artist prefix or a reference.
export function subjectSpan(text,index,count){
    const heads=[...text.matchAll(/(?:^|\n)Subject (\d+) in the scene\. */gi)];
    const matches=heads.filter(h=>Number(h[1])===index+1);
    if(matches.length!==1&&(count>1||heads.length))return;
    const first=matches[0];
    const start=first?first.index+first[0].length:0;
    const body=text.slice(start).split(/\n| Avoid for this subject:| Scene exclusions:| Exclude /i)[0];
    return {text:body,start,end:start+body.length};
}

export function showFigureReceipt(card,request,fields,inputs){
    if(!Array.isArray(request.frameShapes)||request.naiLooks)return;
    const editors=fields.filter(f=>f.required).map(f=>inputs[f.key]).filter(Boolean);
    if(!editors.length)return;
    const make=(tag,value)=>{const e=card.ownerDocument.createElement(tag);e.textContent=value??'';return e;};
    for(const [index,data] of request.frameShapes.entries()){
        if(!data?.rows?.length)continue;
        const detail=make('details'),summary=make('summary'),list=make('div');
        const edit=make('button','修改本图提示词');
        detail.className='avs-look';edit.type='button';edit.style.minHeight='44px';
        edit.setAttribute('aria-label','修改人物 '+(index+1)+' 的本图提示词');
        detail.append(summary,make('p',figureOrigin(data)+'。只核对本图正向词。改稿不写回档案。'),list,edit);
        const locate=()=>editors.map(editor=>({editor,span:subjectSpan(editor.value,index,request.frameShapes.length)}));
        edit.onclick=()=>{
            const entries=locate(),{editor,span}=entries.find(e=>e.span)||entries[0];
            editor.focus();
            if(span)editor.setSelectionRange(span.start,span.end);
        };
        function paint(){
            const entries=locate();
            list.textContent='';
            let kept=0;
            for(const row of data.rows){
                const line=make('div');line.className='avs-look-line';
                const hits=entries.filter(({span})=>span&&row.tags.length&&row.tags.every(t=>includesCue(span.text,t))).length;
                const reason=row.reason||'未找到对应词';
                const state=hits===entries.length?(row.reason?'已写入 · '+row.reason:row.corrected?'已纠正归属':'已写入'):
                    hits?'部分节点写入':entries.some(e=>!e.span)?'合并文本，需人工核对归属'+(row.reason?' · '+reason:''):'省略 · '+reason;
                if(hits===entries.length&&!row.reason)kept++;
                line.append(make('strong',[row.key,row.side&&row.side+'侧',row.itemId,...row.tags].filter(Boolean).join(' · ')),make('span',state));
                list.append(line);
            }
            summary.textContent='人物 '+(index+1)+' · '+data.name+'　造型已核对 '+kept+' / '+data.rows.length;
        }
        for(const editor of editors)editor.addEventListener('input',paint);
        paint();editors[0].parentNode.before(detail);
    }
}
