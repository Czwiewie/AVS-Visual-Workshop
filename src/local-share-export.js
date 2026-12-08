import {comicPagesZip} from './comic-project.js';
import {verifyLocalShareExamples} from './local-share-image-view.js';

const postId=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

function readablePost(row,id){
    if(!postId.test(id)||row?.id!==id||!Number.isSafeInteger(row.revision)||row.revision<1
        ||typeof row.title!=='string'||!row.title.trim()||row.title.length>120
        ||typeof row.text!=='string'||!row.text.trim()||row.text.length>8000
        ||!Array.isArray(row.tags)||row.tags.length>12||row.tags.some(tag=>typeof tag!=='string'||tag.length>32))
        throw Error('本机帖子内容无效，未采用这份读取结果。');
    return {source:{postId:id,revision:row.revision},title:row.title,text:row.text,tags:[...row.tags]};
}

export async function readLocalShareExport(client,id,query='',crypto=globalThis.crypto){
    if(!postId.test(id))throw Error('本机帖子编号无效。');
    const row=await client('/'+id+query);
    const post=readablePost(row,id);
    const verified=await verifyLocalShareExamples({crypto},row.attachments,{withBlob:true});
    const examples=verified.map(({name,mime,bytes,width,height,sha256,blob},index)=>({order:index+1,name,mime,bytes,width,height,sha256,blob}));
    return {post,examples};
}

function withoutBlob({blob,...info}){return info;}
function selectedExamples(snapshot,selection){
    const examples=snapshot.examples.filter(item=>selection.has(item.sha256));
    if(examples.length!==selection.size)throw Error('所选本机帖子例图已变化，请重新预览。');
    return examples;
}

export function matchesLocalShareExport(review,current,selection){
    if(JSON.stringify(review.post)!==JSON.stringify(current.post))return false;
    const before=selectedExamples(review,selection);
    const after=current.examples.filter(item=>selection.has(item.sha256));
    return JSON.stringify(before.map(withoutBlob))===JSON.stringify(after.map(withoutBlob));
}

function escapeHtml(value){
    return String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
}

function exportPage(manifest){
    const {title,text,tags,source,examples}=manifest;
    return `<!doctype html>
<html lang="zh-CN">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src file:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${escapeHtml(title)}</title>
<style>
body{font:16px/1.65 system-ui,sans-serif;margin:2rem auto;padding:0 1rem;max-width:68rem}
p,li,figcaption{overflow-wrap:anywhere}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}
figure{margin:1.5rem 0}img{display:block;max-width:100%;height:auto}
</style>
<main>
<h1>${escapeHtml(title)}</h1>
<p>本机帖子静态包 v1 · 来源修订 ${source.revision}</p>
<p>帖子 ID <code>${source.postId}</code></p>
<p>标签 ${escapeHtml(tags.join('、')||'无')}</p>
<pre>${escapeHtml(text)}</pre>
${examples.map(item=>`<figure><img src="${item.file}" width="${item.width}" height="${item.height}" alt="所选例图"><figcaption>原顺序 ${item.order} · 本地文件 ${escapeHtml(item.name)}</figcaption></figure>`).join('\n')}
</main>
</html>
`;
}

export async function buildLocalShareExport(snapshot,selection){
    const examples=selectedExamples(snapshot,selection);
    const files=examples.map((item,index)=>({name:'example-'+String(index+1).padStart(2,'0')+'.png',blob:item.blob}));
    const manifest={kind:'avs-local-share-export',version:1,...snapshot.post,examples:examples.map((item,index)=>({
        order:item.order,file:files[index].name,name:item.name,mime:item.mime,bytes:item.bytes,
        width:item.width,height:item.height,sha256:item.sha256,
    }))};
    const blob=await comicPagesZip([
        {name:'index.html',blob:new Blob([exportPage(manifest)],{type:'text/html'})},
        {name:'manifest.json',blob:new Blob([JSON.stringify(manifest,null,2)+'\n'],{type:'application/json'})},
        ...files,
    ]);
    const {postId,revision}=manifest.source;
    return {blob,filename:'AVS-本机帖子-'+postId+'-r'+revision+'.zip'};
}

export function localShareExportMarkup(){
    return `<section class="studio-stack" data-field="localShareExportReview" aria-label="本机帖子静态导出预览" tabindex="-1" hidden>
    <pre class="studio-prompt-view" data-field="localShareExportDetails"></pre>
    <div class="studio-stack" data-field="localShareExportExamples"></div>
    <p class="studio-note" data-field="localShareExportCount" aria-live="polite"></p>
    <div class="studio-row"><button type="button" data-field="localShareExportConfirm">确认下载 ZIP</button><button type="button" data-field="localShareExportCancel">取消导出</button></div>
    </section>`;
}

export function bindLocalShareExport(host,field,{download,status,run}){
    const get=name=>field('localShareExport'+name);
    if(!get('Review')||typeof download!=='function')return {open(){status('当前页面无法下载静态帖子包。');},close(){}};
    let review,epoch=0;
    const urls=[];
    function close(){
        review=undefined;epoch++;
        for(const url of urls.splice(0))host.URL.revokeObjectURL(url);
        get('Review').hidden=true;
        get('Details').textContent='';
        get('Examples').replaceChildren();
        get('Count').textContent='';
    }
    function updateCount(){
        get('Count').textContent=review.snapshot.examples.length
            ? '已勾选 '+review.selected.size+'／'+review.snapshot.examples.length+' 张。确认后仅下载本帖与勾选的例图。'
            : '此版本无例图。确认后仅下载本帖。';
    }
    function render(snapshot){
        const {source,title,text,tags}=snapshot.post;
        get('Details').textContent=title+'\n来源修订 '+source.revision+' · 帖子 '+source.postId+'\n标签 '+(tags.join('、')||'无')+'\n\n'+text;
        for(const item of snapshot.examples){
            const group=host.document.createElement('div'),label=host.document.createElement('label');
            const input=host.document.createElement('input'),image=host.document.createElement('img'),description=host.document.createElement('span');
            group.className='studio-stack';label.className='studio-check';
            input.type='checkbox';input.dataset.exportExample=item.sha256;
            input.onchange=()=>{
                if(input.checked)review.selected.add(item.sha256);
                else review.selected.delete(item.sha256);
                updateCount();
            };
            description.textContent='第 '+item.order+' 张 · 本地文件 '+item.name+' · '+item.width+' × '+item.height;
            image.src=host.URL.createObjectURL(item.blob);urls.push(image.src);
            image.className='studio-reference-thumb';image.alt='第 '+item.order+' 张例图预览';image.loading='lazy';
            label.append(input,description);group.append(image,label);get('Examples').append(group);
        }
        get('Confirm').disabled=false;
        updateCount();get('Review').hidden=false;get('Review').focus();
    }
    async function open(row,context){
        close();
        if(!context.isCurrent())return;
        const opened=epoch;
        const snapshot=await readLocalShareExport(context.client,row.id,context.query,host.crypto);
        if(opened!==epoch||!context.isCurrent())return;
        review={context,snapshot,selected:new Set()};
        render(snapshot);
    }
    get('Cancel').onclick=()=>{close();status('已取消导出。');};
    get('Confirm').onclick=()=>run(async()=>{
        const accepted=review;
        if(!accepted)return;
        const {context,snapshot}=accepted;
        const active=()=>review===accepted&&context.isCurrent();
        if(!active()){close();status('连接或筛选已变化，请重新预览。');return;}
        const selected=new Set(accepted.selected);
        const choices=[...get('Examples').querySelectorAll('input[type="checkbox"]')];
        get('Confirm').disabled=true;
        for(const input of choices)input.disabled=true;
        try{
            const fresh=await readLocalShareExport(context.client,snapshot.post.source.postId,context.query,host.crypto);
            if(review!==accepted)return;
            if(!active()||!matchesLocalShareExport(snapshot,fresh,selected)){
                close();status('帖子修订、例图或当前读取范围已变化，请重新预览。');return;
            }
            const file=await buildLocalShareExport(fresh,selected);
            if(review!==accepted)return;
            if(!active()){close();status('连接或筛选已变化，请重新预览。');return;}
            download(file.blob,file.filename);
            close();status('已下载本机静态帖子包。');
        }catch(error){
            if(review!==accepted)return;
            close();status('静态帖子未导出，请重新预览。'+(error.name==='AbortError'?'':error.message));
        }finally{
            get('Confirm').disabled=false;
            for(const input of choices)input.disabled=false;
        }
    });
    return {open,close};
}
