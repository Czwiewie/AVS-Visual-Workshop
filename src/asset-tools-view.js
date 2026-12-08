import {bindLocalShare,localShareMarkup} from './local-share-view.js';
import {artistExampleCount,commitArtistExampleImport,prepareArtistExampleImport} from './artist-example-pack.js';
import {RESOURCE_KINDS,RESOURCE_PACKAGE_LIMIT,readCatalogResource,exportResourcePackage,parseResourcePackage,fetchSharedCatalog,planResourceImport,filterSharedResources} from './resource-exchange.js';
import {EXCERPT_VARIANTS,EXCERPT_SUGGESTION_LIMIT,excerptSuggestionInput,normalizeExcerptSuggestion,excerptSvg,excerptPng} from './excerpt-card.js';
import {MATERIAL_CATEGORIES,createMaterialCatalogue,imageMaterialResources,isRetiredBundledMaterial,materialImages} from './material-catalogue.js';

export function assetToolsMarkup(){return `<details class="studio-card studio-stack" data-field="assetToolsBox">
  <summary>素材、分享与摘录</summary>
  <p class="studio-note">浏览你上传或导入的素材。导入后可预览，按本次需要选用。</p>
  <div class="studio-grid"><label>素材类型<select data-field="assetKind"><option value="">全部类型</option>${Object.entries(RESOURCE_KINDS).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('')}</select></label>
    <label>搜索素材<input data-field="assetQuery" placeholder="名称、说明或标签"></label></div>
  <label class="studio-check"><input type="checkbox" data-field="assetFavorites">只看收藏</label>
  <div class="studio-grid"><label>画面分类<select data-field="assetCategory"><option value="">全部分类</option>${Object.entries(MATERIAL_CATEGORIES).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('')}</select></label><label class="studio-check"><input type="checkbox" data-field="assetImagesOnly">只看有原图的素材</label></div>
  <p class="studio-note" data-field="assetCollectionNote"></p>
  <div data-field="assetCards" role="group" aria-label="真实素材预览" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px"></div>
  <div class="studio-row"><button type="button" data-field="assetPagePrev">上一页</button><span data-field="assetPageNote" class="studio-note"></span><button type="button" data-field="assetPageNext">下一页</button></div>
  <label data-field="assetLegacyList" hidden>素材列表<select data-field="assetChoice" size="5" aria-label="本机素材列表"></select></label>
  <div class="studio-row"><button type="button" data-field="assetUseMany">使用勾选的素材</button><button type="button" data-field="assetClearSelection">清空勾选</button></div>
  <p class="studio-note" data-field="assetSelectionNote">还没有勾选素材。不会自动发送图片。</p>
  <div data-field="assetImagePreview" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px"></div>
  <p class="studio-note" data-field="assetImageStatus"></p>
  <p class="studio-note" data-field="assetSelectedNote"></p>
  <pre class="studio-prompt-view" data-field="assetPreview" style="max-height:220px;overflow:auto;white-space:pre-wrap"></pre>
  <div class="studio-row"><button type="button" data-field="assetUse">用于当前创作</button><button type="button" data-field="assetFavorite">收藏／取消收藏</button><button type="button" data-field="assetShare">导出所选素材</button><button type="button" data-field="assetRemove">删除所选素材</button></div>
  <button type="button" data-field="assetShareArtistExamples" hidden>导出画师串与关联例图</button>
  <div class="studio-row"><button type="button" data-field="assetExportAll">导出全部素材</button><label class="studio-file">读取素材包<input type="file" accept=".json,application/json" data-field="assetImport"></label></div>
  <div class="studio-stack" data-field="assetImportPreview" hidden><p class="studio-note" data-field="assetImportNote"></p><label>导入类型<select data-field="assetImportKind"><option value="">全部类型</option>${Object.entries(RESOURCE_KINDS).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('')}</select></label><label data-field="assetImportConflictRow">同编号素材<select data-field="assetImportConflict"><option value="copy">另存新素材</option><option value="skip">跳过冲突</option><option value="replace">覆盖同编号</option></select></label><button type="button" data-field="assetApplyImport">加入本机素材</button></div>
  <details class="studio-stack"><summary>导入真实图片素材</summary>
    <p class="studio-note">先选分类，再选图片。会保留原图；同一张图重复导入不会重复保存或覆盖原有编辑。</p>
    <label>图片分类<select data-field="assetUploadCategory">${Object.entries(MATERIAL_CATEGORIES).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('')}</select></label>
    <label>借鉴哪些部分（可选）<textarea data-field="assetUploadInstruction" rows="2" placeholder="例如只借鉴发型轮廓，保留本次角色的发色"></textarea></label>
    <label>原图来源网页（可选）<input data-field="assetUploadSource" inputmode="url"></label>
    <label class="studio-file">读取图片（每次最多24张）<input type="file" accept="image/png,image/jpeg,image/webp,image/avif" multiple data-field="assetImageImport"></label>
  </details>
  <details class="studio-stack"><summary>保存提示词或设计素材</summary>
    <label>名称<input data-field="assetName" maxlength="120"></label><label>类型<select data-field="assetNewKind">${Object.entries(RESOURCE_KINDS).filter(([key])=>key!=='excerpt').map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('')}</select></label>
    <label>内容<textarea data-field="assetContent" rows="4" placeholder="填写提示词、设计说明，或粘贴素材JSON"></textarea></label>
    <label>标签（逗号分开，可选）<input data-field="assetTags"></label><label>来源网页（可选）<input data-field="assetSource" inputmode="url"></label>
    <button type="button" data-field="assetSave">保存为素材</button>
  </details>
  <details class="studio-stack" data-field="excerptBox"><summary>制作图文摘录</summary>
    <button type="button" data-field="excerptSelection">读取当前选中的文字</button>
    <label>卡片样式<select data-field="excerptVariant">${Object.entries(EXCERPT_VARIANTS).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('')}</select></label>
    <label>卡片标题<input data-field="excerptTitle" maxlength="120" placeholder="留空使用样式名"></label>
    <label>摘录文字<textarea data-field="excerptText" rows="5" maxlength="12000" placeholder="先选中正文再读取，也可以直接填写"></textarea></label>
    <label>补充文字（可选）<textarea data-field="excerptNote" rows="2" maxlength="1800"></textarea></label>
    <div class="studio-row"><button type="button" data-field="excerptSuggest">AI 补写建议</button><button type="button" data-field="excerptSuggestStop" hidden>停止等待</button></div>
    <div class="studio-stack" data-field="excerptSuggestionBox" hidden>
      <label>补充建议（可编辑）<textarea data-field="excerptSuggestion" rows="4" maxlength="${EXCERPT_SUGGESTION_LIMIT}"></textarea></label>
      <div class="studio-row"><button type="button" data-field="excerptAdoptSuggestion">采用到补充文字</button><button type="button" data-field="excerptDismissSuggestion">舍弃建议</button></div>
    </div>
    <button type="button" data-field="excerptReopen">编辑所选摘录</button>
    <label class="studio-file">配图（可选）<input type="file" accept="image/png,image/jpeg,image/webp" data-field="excerptImage"></label><button type="button" data-field="excerptClearImage">移除配图</button>
    <div class="studio-row"><button type="button" data-field="excerptPreviewButton">预览卡片</button><button type="button" data-field="excerptSave">保存摘录</button><button type="button" data-field="excerptPng">导出PNG</button><button type="button" data-field="excerptSvg">导出SVG</button></div>
    <img data-field="excerptPreview" alt="摘录卡片预览" hidden style="width:100%;max-height:440px;object-fit:contain">
  </details>
  <details class="studio-stack"><summary>读取共享目录（可选）</summary>
    <p class="studio-note">填写兼容AVS素材包的公开JSON地址，点击后才连接。共享服务不可用时，本机素材照常使用。</p>
    <label>目录地址<input data-field="assetSharedUrl" inputmode="url" placeholder="https://…/resources.json"></label>
    <button type="button" data-field="assetSharedRead">读取并预览</button>
    <label>筛选共享目录<input data-field="assetSharedQuery" maxlength="120"></label>
    <label>屏蔽作者<input data-field="assetSharedAuthors" maxlength="500" placeholder="用逗号分隔"></label>
    <label>屏蔽标签<input data-field="assetSharedTags" maxlength="500" placeholder="用逗号分隔"></label>
    <label class="studio-check"><input type="checkbox" data-field="assetHideSpoilers" checked>隐藏标有剧透的条目</label>
  </details>
  ${localShareMarkup()}
  <p class="studio-note" data-field="assetStatus" role="status" aria-live="polite"></p>
</details>`;}

export function createAssetToolsView({host,field,library,download,confirm=async()=>true,selection=()=>host.getSelection?.()?.toString()??'',prepareExcerptSuggestion,busy=()=>false,onChanged=()=>{},onUse,onUseMany,resourceProviders=[],theme=()=> 'default',uniqueId=()=>host.crypto?.randomUUID?.()??'asset-'+Date.now()+'-'+Math.random().toString(36).slice(2)}) {
    let disposed=false,operating=false,epoch=0,rows=[],pending,excerptImage,excerptDate,previewUrl,controller,page=0,viewEpoch=0,detailEpoch=0,previewController;
    let excerptSuggestion,excerptController,excerptRevision=0;
    const localIds=new Set(),selected=new Map(),previewUrls=new Set(),detailUrls=new Set(),pageSize=12;
    const catalogue=createMaterialCatalogue({library,providers:resourceProviders,crypto:host.crypto??globalThis.crypto});
    const localResources=async(source=library)=>(await source.listResources()).filter(row=>!isRetiredBundledMaterial(row));
    const canDraw=()=>!!host.document?.createElement&&typeof field('assetCards')?.append==='function';
    const visible=()=>field('assetToolsBox')?.open&&field('assetToolsBox')?.closest?.('dialog')?.open!==false;
    const el=(tag,text)=>{const node=host.document.createElement(tag);if(text!==undefined)node.textContent=text;return node;};
    function release(urls){for(const url of urls)host.URL.revokeObjectURL(url);urls.clear();}
    function close(){++viewEpoch;++detailEpoch;clearExcerptSuggestion();previewController?.abort();release(previewUrls);release(detailUrls);if(canDraw()){field('assetCards').replaceChildren();field('assetImagePreview').replaceChildren();}}
    const current=()=>rows.find(row=>row.id===field('assetChoice')?.value);
    const report=message=>{if(!disposed&&field('assetStatus'))field('assetStatus').textContent=message;};
    function selectionNote(){field('assetSelectionNote').textContent=selected.size?'已勾选 '+selected.size+' 份素材。点击使用后供本次提示词分析，生成前仍可审阅。':'还没有勾选素材。不会自动发送图片。';field('assetUseMany').disabled=operating||!selected.size;field('assetClearSelection').disabled=operating||!selected.size;}
    async function paintImage(row,target,{detail=false,signal,token}={}){
        const result=await catalogue.previewBlob(row,{signal});if(disposed||token!==(detail?detailEpoch:viewEpoch)||!target.isConnected)return false;
        if(!result)return false;const image=el('img');image.alt=row.alt??row.name;image.loading=detail?'eager':'lazy';image.decoding='async';image.style.cssText='width:100%;height:'+(detail?'180px':'116px')+';object-fit:'+(detail?'contain':'cover')+';border-radius:6px;background:var(--studio-soft,#f2f7fb)';
        const url=result instanceof Blob?host.URL.createObjectURL(result):result.url;if(result instanceof Blob)(detail?detailUrls:previewUrls).add(url);image.src=url;image.onerror=()=>{if(token===(detail?detailEpoch:viewEpoch))target.replaceChildren(el('p','原图暂时读不到，请重新连接原图库。'));};target.replaceChildren(image);return true;
    }
    function paintCards(){
        if(!canDraw()||!visible())return;const token=++viewEpoch;previewController?.abort();previewController=new AbortController();release(previewUrls);
        const cards=field('assetCards');cards.replaceChildren();const pages=Math.max(1,Math.ceil(rows.length/pageSize));page=Math.min(page,pages-1);
        for(const row of rows.slice(page*pageSize,(page+1)*pageSize)){
            const card=el('section');card.style.cssText='min-width:0;border:1px solid var(--studio-line,#dceaf4);border-radius:8px;padding:8px;overflow-wrap:anywhere';card.dataset.materialId=row.id;
            const picture=el('div',row.imageStatus==='text-only'?'文字设计 · 没有预览图':'正在读取原图…');picture.style.minHeight='36px';card.append(picture);
            const name=el('button',row.name);name.type='button';name.style.cssText='width:100%;text-align:left;white-space:normal;overflow-wrap:anywhere';name.onclick=()=>{field('assetChoice').value=row.id;preview();};card.append(name,el('p',(MATERIAL_CATEGORIES[row.category]??'其它')+' · '+(row.sourceLabel??'本机素材')));
            const check=el('label'),input=el('input');input.type='checkbox';input.checked=selected.has(row.id);input.disabled=operating;input.setAttribute('aria-label','选择素材：'+row.name);input.onchange=()=>{if(input.checked){if(selected.size>=12){input.checked=false;report('一次最多勾选12份素材，请先使用或清空当前选择。');return;}selected.set(row.id,row);}else selected.delete(row.id);selectionNote();};check.append(input,el('span','本次选用'));card.append(check);cards.append(card);
            if(row.imageStatus!=='text-only')void paintImage(row,picture,{signal:previewController.signal,token}).then(ok=>{if(!ok&&token===viewEpoch)picture.textContent='原图未提供，不能把它当作看图素材。';}).catch(error=>{if(token===viewEpoch&&!previewController.signal.aborted)picture.textContent='原图不可用：'+error.message;});
        }
        if(!rows.length)cards.append(el('p','当前没有可用素材。可以上传图片、导入素材包，或直接创作。'));
        field('assetPageNote').textContent=rows.length?'第 '+(page+1)+' / '+pages+' 页 · '+rows.length+' 份':'0份';field('assetPagePrev').disabled=page<=0;field('assetPageNext').disabled=page>=pages-1;selectionNote();
    }
    function preview(){
        for(const name of ['assetKind','assetQuery','assetFavorites','assetCategory','assetImagesOnly','assetImageImport','assetImport'])field(name).disabled=operating;
        for(const name of ['assetExportAll','assetSave'])field(name).disabled=operating;
        field('assetApplyImport').disabled=operating||!pending;
        if(canDraw())for(const input of field('assetCards').querySelectorAll('input[type=checkbox]'))input.disabled=operating;
        const row=current();field('excerptReopen').disabled=operating||row?.kind!=='excerpt';
        field('assetShareArtistExamples').hidden=!artistExampleCount(row);
        field('assetShareArtistExamples').disabled=operating;
        field('excerptSuggest').disabled=operating||!prepareExcerptSuggestion;
        field('assetSelectedNote').textContent=row?[RESOURCE_KINDS[row.kind],(row.tags??[]).join('、'),row.authors?.length?'作者：'+row.authors.join('、'):'',row.source,row.originNote].filter(Boolean).join(' · '):'请选择一份素材。';
        field('assetPreview').textContent=row?[row.description,typeof row.payload?.text==='string'?row.payload.text:JSON.stringify(row.payload,null,2)].filter(Boolean).join('\n\n'):'';
        for(const name of ['assetUse','assetFavorite','assetShare','assetRemove'])field(name).disabled=operating||!row;
        if(field('assetUse'))field('assetUse').textContent=onUse?'用于当前创作':'复制素材文字';
        field('assetRemove').disabled=operating||!row||!localIds.has(row.id);field('assetRemove').textContent=row?.originRef||row?.payload?.originRef?'移除本机收藏':'删除所选素材';
        selectionNote();if(canDraw()&&visible()){
            const token=++detailEpoch;release(detailUrls);const target=field('assetImagePreview');target.replaceChildren();
            field('assetImageStatus').textContent=row?[row.license?'许可：'+row.license:'许可未提供',row.imageStatus==='text-only'?'这份素材只有文字。':'采用后可供支持读图的提示词模型参考。'].join(' · '):'';
            if(row&&row.imageStatus!=='text-only')void paintImage(row,target,{detail:true,token}).catch(error=>{if(token===detailEpoch)field('assetImageStatus').textContent='原图不可用：'+error.message;});
        }
    }
    async function refresh(preferred=field('assetChoice')?.value){
        const token=++epoch;const local=await localResources();const result=await catalogue.list({kind:field('assetKind')?.value||undefined,query:field('assetQuery')?.value??'',category:field('assetCategory')?.value||undefined,favorite:field('assetFavorites')?.checked,imagesOnly:field('assetImagesOnly')?.checked});
        if(disposed||token!==epoch)return;localIds.clear();for(const row of local)localIds.add(row.id);rows=result.rows;
        for(const row of rows)if(selected.has(row.id))selected.set(row.id,row);
        field('assetCollectionNote').textContent='可选素材 '+result.total+' 份'+(result.errors.length?' · '+result.errors.join('；'):'');
        field('assetChoice').replaceChildren(...rows.map(row=>new host.Option((row.favorite?'★ ':'')+row.name+' · '+RESOURCE_KINDS[row.kind],row.id)));
        field('assetChoice').value=rows.some(row=>row.id===preferred)?preferred:rows[0]?.id??'';paintCards();preview();
    }
    async function run(action){if(disposed||operating||busy())return;operating=true;preview();try{await action();}catch(error){report(error.message);}finally{operating=false;if(!disposed)preview();}}
    function importOptions(){
        return {kind:field('assetImportKind').value,conflict:field('assetImportConflict').value||'copy',imageImport:pending?.imageImport};
    }
    const baseline=(value,local)=>{
        const byId=new Map(local.map(row=>[row.id,row]));
        return JSON.stringify(value.resources.map(row=>{
            const old=byId.get(value.imageImport?row.id:row.provenance?.importedFrom);
            return old?[old.id,old.kind,old.updatedAt]:null;
        }));
    };
    function importRows(value){
        return value.shared?filterSharedResources(value.resources,{query:field('assetSharedQuery').value,
            blockedAuthors:field('assetSharedAuthors').value,blockedTags:field('assetSharedTags').value,
            hideSpoilers:field('assetHideSpoilers').checked}):value.resources;
    }
    function describeImport(){
        if(!pending)return;
        const options=importOptions(),visible=importRows(pending),resources=visible.filter(row=>!options.kind||row.kind===options.kind);
        try{
            const {counts}=planResourceImport(visible,pending.local,options);
            const groups=Object.entries(RESOURCE_KINDS).map(([kind,label])=>[label,resources.filter(row=>row.kind===kind).length]).filter(([,count])=>count);
            field('assetImportNote').textContent=groups.map(([label,count])=>label+' '+count).join(' · ')+'。新增 '+counts.added+'，覆盖 '+counts.replaced+'，跳过 '+counts.skipped+'。'+resources.slice(0,8).map(row=>row.name+' · v'+(row.contentVersion??1)+(artistExampleCount(row)?' · '+artistExampleCount(row)+' 张例图':'')+(row.spoiler?' · 剧透':'')+(row.authors?.length?' · '+row.authors.join('、'):'')+(row.source?'（'+row.source+'）':'')).join('、')+(pending.unavailable?' · 略过 '+pending.unavailable+' 条只引用旧版内置素材的记录。':'');
        }catch(error){field('assetImportNote').textContent=error.message;}
    }
    async function showImport(value){
        if(value.shared&&value.resources.some(artistExampleCount))throw Error('画师串关联例图包只支持本地文件导入。');
        const examples=await prepareArtistExampleImport(host,value.resources);
        const local=await localResources();
        if(disposed)return;
        const resources=examples.rows.filter(row=>!isRetiredBundledMaterial(row));
        if(!resources.length)throw Error('文件里只有旧版内置素材引用。请上传原图或导入含原图的素材包。');
        const reviewed={...value,resources,unavailable:examples.rows.length-resources.length};
        pending={...reviewed,exampleImages:examples.images,local,baseline:baseline(reviewed,local)};
        field('assetImportKind').value='';
        field('assetImportConflict').value='copy';
        field('assetImportConflictRow').hidden=!!value.imageImport;
        field('assetImportPreview').hidden=false;
        describeImport();
        report('素材已读取，尚未导入。');
    }
    const excerptOptions=()=>({title:field('excerptTitle').value,text:field('excerptText').value,note:field('excerptNote').value,
        variant:field('excerptVariant').value||'excerpt',image:excerptImage,theme:theme(),date:excerptDate});
    function clearExcerptPreview(){
        if(previewUrl)host.URL.revokeObjectURL(previewUrl);
        previewUrl=undefined;
        field('excerptPreview').hidden=true;
        field('excerptPreview').removeAttribute?.('src');
    }
    function clearExcerptSuggestion(){
        ++excerptRevision;
        excerptController?.abort();
        excerptSuggestion=undefined;
        field('excerptSuggestionBox').hidden=true;
        field('excerptSuggestion').value='';
    }
    function excerptChanged(){clearExcerptPreview();clearExcerptSuggestion();}
    async function requestExcerptSuggestion(){
        const {text,variant}=excerptOptions();
        excerptSuggestionInput(text,variant);
        const before=excerptRevision;
        const connection=prepareExcerptSuggestion();
        if(!await confirm('将摘录正文与卡片样式发送到 '+connection.destination+'（'+connection.model+'）。配图与补充文字保留在本地。',{title:'请求摘录补写',accept:'发送摘录正文'}))return;
        if(disposed||before!==excerptRevision||!connection.current())throw Error('摘录或连接已变化，请重新确认。');
        clearExcerptSuggestion();
        const revision=excerptRevision;
        const abort=new AbortController();
        excerptController=abort;
        field('excerptSuggestStop').hidden=false;
        report('正在等待补充建议…');
        try {
            const note=await connection.generate({text,variant},abort.signal);
            if(disposed||abort.signal.aborted||revision!==excerptRevision)return;
            if(!connection.current())throw Error('聊天或连接已变化，本次建议未采用。');
            excerptSuggestion={connection,revision};
            field('excerptSuggestion').value=note;
            field('excerptSuggestionBox').hidden=false;
            report('建议已返回。可以编辑后采用到补充文字。');
        } catch(error) {
            if(!abort.signal.aborted)throw error;
        } finally {
            if(excerptController===abort)excerptController=undefined;
            field('excerptSuggestStop').hidden=true;
        }
    }
    let localShare;
    function openExcerpt({title,text,image}){
        excerptChanged();excerptImage=image;excerptDate=undefined;
        field('excerptTitle').value=String(title??'').slice(0,120);
        field('excerptText').value=Array.from(String(text??'')).slice(0,3600).join('');
        field('excerptNote').value='';field('excerptVariant').value='photo';
        field('excerptBox').open=true;
        field('excerptBox').scrollIntoView?.({block:'start'});
    }
    function bind(){
        localShare=bindLocalShare(host,field,confirm,download);
        field('assetToolsBox')?.closest?.('dialog')?.addEventListener('close',()=>localShare.disconnect());
        field('assetChoice').onchange=preview;
        for(const name of ['assetKind','assetFavorites','assetCategory','assetImagesOnly'])field(name).onchange=()=>run(async()=>{page=0;await refresh();});
        field('assetQuery').oninput=()=>{page=0;void refresh().catch(error=>report(error.message));};
        field('assetPagePrev').onclick=()=>{if(operating)return;page=Math.max(0,page-1);paintCards();};field('assetPageNext').onclick=()=>{if(operating)return;page++;paintCards();};
        field('assetClearSelection').onclick=()=>{selected.clear();paintCards();selectionNote();};
        field('assetUseMany').onclick=()=>run(async()=>{if(!selected.size)return;const values=[];for(const row of selected.values())values.push(await catalogue.materialize(row));if(onUseMany)await onUseMany(values);else if(values.length===1&&onUse)await onUse(values[0]);else throw Error('当前创作入口只接收一份素材，请单独选用；原勾选仍保留。');report('已带回 '+values.length+' 份真实素材，请在创作中查看和审阅。');});
        field('assetFavorite').onclick=()=>run(async()=>{const row=current();if(!row)return;await library.putResource({...row,favorite:!row.favorite});await refresh(row.id);onChanged();});
        field('assetRemove').onclick=()=>run(async()=>{const row=current();if(!row)return;if(!await confirm('删除素材「'+row.name+'」？已生成的作品不受影响。',{title:'删除素材',accept:'删除',danger:true})||disposed)return;await library.removeResource(row.id);await refresh();onChanged();report('素材已删除。');});
        field('assetUse').onclick=()=>run(async()=>{const selectedRow=current();if(!selectedRow)return;const row=await catalogue.materialize(selectedRow);if(onUse){await onUse(row);report('已带到当前创作，请查看并确认采用内容。');}else{const value=typeof row.payload?.text==='string'?row.payload.text:JSON.stringify(row.payload,null,2);if(!host.navigator?.clipboard?.writeText)throw Error('当前浏览器不能自动复制，请在上方内容框手动选择。');await host.navigator.clipboard.writeText(value);report('素材文字已复制。');}});
        field('assetShare').onclick=()=>run(async()=>{const selectedRow=current();if(!selectedRow)return;const row=await catalogue.materialize(selectedRow,{includeExamples:false});download(await exportResourcePackage([row],{title:row.name}),'AVS-Resource-'+Date.now()+'.json');report(artistExampleCount(selectedRow)?'已导出画师串。需要附带例图时可单独选择对应入口。':'素材包已导出。');});
        field('assetShareArtistExamples').onclick=()=>run(async()=>{
            const selectedRow=current(),count=artistExampleCount(selectedRow);
            if(!count||!await confirm('将这份画师串和 '+count+' 个例图引用保存为本地素材包？PNG 例图只包含画面。',{title:'导出关联例图',accept:'下载素材包'})||disposed)return;
            const row=await catalogue.materialize(selectedRow);
            const images=row.payload?.images?.map(({id,sha256,name,blob})=>({id,sha256,name,blob}));
            if(!images?.length)throw Error('没有读到关联例图。');
            download(await exportResourcePackage([{...row,payload:{...row.payload,images}}],{title:row.name}),'AVS-Artist-Examples-'+Date.now()+'.json');
            report('已下载 '+images.length+' 张例图和画师串。');
        });
        field('assetExportAll').onclick=()=>run(async()=>{const actual=[];for(const row of await localResources())actual.push(await catalogue.materialize(row,{includeExamples:false}));download(await exportResourcePackage(actual),'AVS-Resources-'+Date.now()+'.json');report('本机素材包已导出。画师例图使用单条素材的例图导出入口。');});
        field('assetImport').onchange=event=>{const file=event.target.files?.[0];event.target.value='';if(!file)return;return run(async()=>{if(file.size>RESOURCE_PACKAGE_LIMIT)throw Error('素材包超过64 MiB。');await showImport(parseResourcePackage(await file.text(),{uniqueId}));});};
        field('assetImportKind').onchange=field('assetImportConflict').onchange=describeImport;
        for(const name of ['assetSharedQuery','assetSharedAuthors','assetSharedTags','assetHideSpoilers'])field(name).oninput=describeImport;
        field('assetApplyImport').onclick=()=>run(async()=>{
            if(!pending)throw Error('请先读取素材包。');
            const value=pending,options=importOptions(),incoming=importRows(value);
            const {counts}=planResourceImport(incoming,value.local,options);
            if(!counts.added&&!counts.replaced)throw Error('本次没有需要加入或覆盖的素材。');
            if(!await confirm('新增 '+counts.added+'、覆盖 '+counts.replaced+'、跳过 '+counts.skipped+' 份素材？',{title:'导入素材',accept:'确认导入',danger:counts.replaced>0})||disposed)return;
            const apply=async raw=>{
                const local=await localResources(raw);
                if(disposed)return;
                if(baseline(value,local)!==value.baseline)throw Error('本机同编号素材已变化，请重新读取素材包并核对。');
                const result=planResourceImport(incoming,local,options);
                const images=new Map();
                for(const row of result.resources)if(row.kind==='artist'&&row.payload?.artistExamples===1)for(const ref of row.payload.images){
                    const blob=value.exampleImages.get(ref.assetId);if(!blob)throw Error('例图校验结果已失效，请重新读取素材包。');
                    images.set(ref.assetId,blob);
                }
                if(images.size)await commitArtistExampleImport(raw,{rows:result.resources,images});
                else await raw.putResources(result.resources);
            };
            if(library.withExclusive)await library.withExclusive(apply);else await apply(library);
            pending=undefined;field('assetImportPreview').hidden=true;
            await refresh();onChanged();
            report('已新增 '+counts.added+'、覆盖 '+counts.replaced+'、跳过 '+counts.skipped+' 份素材。');
        });
        field('assetImageImport').onchange=event=>{const files=[...(event.target.files??[])];event.target.value='';if(!files.length)return;return run(async()=>{const decodeImage=host.createImageBitmap?async blob=>{const bitmap=await host.createImageBitmap(blob);bitmap.close();}:host.Image?async blob=>{const url=host.URL.createObjectURL(blob);try{const img=new host.Image();img.src=url;await img.decode();}finally{host.URL.revokeObjectURL(url);}}:undefined;const resources=await imageMaterialResources(files,{category:field('assetUploadCategory').value||'other',text:field('assetUploadInstruction').value,source:field('assetUploadSource').value,crypto:host.crypto??globalThis.crypto,decodeImage});await showImport({resources,imageImport:true});});};
        field('assetSave').onclick=()=>run(async()=>{const value=field('assetContent').value.trim();if(!value)throw Error('请先填写素材内容。');let payload={text:value};if(/^[\[{]/.test(value)){try{payload=JSON.parse(value);}catch{throw Error('JSON内容没有写完整，或直接改为普通文字说明。');}}const resource=readCatalogResource({id:uniqueId(),kind:field('assetNewKind').value,name:field('assetName').value,payload,tags:field('assetTags').value.split(/[,，]/),source:field('assetSource').value});await library.putResource(resource);field('assetKind').value='';field('assetQuery').value='';await refresh(resource.id);onChanged();report('素材已保存。');});
        for(const name of ['excerptText','excerptTitle','excerptNote','excerptVariant'])field(name).oninput=excerptChanged;
        field('excerptSuggest').onclick=()=>run(requestExcerptSuggestion);
        field('excerptSuggestStop').onclick=()=>{excerptController?.abort();report('已停止等待，本机摘录保留。');};
        field('excerptDismissSuggestion').onclick=clearExcerptSuggestion;
        field('excerptAdoptSuggestion').onclick=()=>run(async()=>{
            if(!excerptSuggestion?.connection.current()||excerptRevision!==excerptSuggestion.revision)throw Error('摘录或连接已变化，请重新请求建议。');
            field('excerptNote').value=normalizeExcerptSuggestion({note:field('excerptSuggestion').value});
            excerptChanged();
            report('已采用到补充文字。保存、预览或导出仍由你选择。');
        });
        field('excerptSelection').onclick=()=>{
            const value=String(selection()??'');if(!value.trim())return report('还没有选中文字。也可以直接填写。');
            if(value.length>12000)return report('选中文字超过12000字，请缩短选段。');
            excerptChanged();field('excerptText').value=value;report('选中文字已带入卡片。');
        };
        field('excerptReopen').onclick=()=>run(async()=>{
            const row=current();if(row?.kind!=='excerpt')return;
            const {text,note,variant,image,date}=row.payload;
            excerptChanged();
            field('excerptBox').open=true;
            field('excerptTitle').value=row.name;
            field('excerptText').value=text??'';
            field('excerptNote').value=note??'';
            field('excerptVariant').value=Object.hasOwn(EXCERPT_VARIANTS,variant)?variant:'excerpt';
            excerptImage=image;excerptDate=date;
            field('excerptBox').scrollIntoView?.({block:'start'});
            report('已打开摘录。保存会新建一份素材。');
        });
        field('excerptClearImage').onclick=()=>{excerptImage=undefined;clearExcerptPreview();report('已移除配图。');};
        field('excerptImage').onchange=event=>{
            const file=event.target.files?.[0];event.target.value='';if(!file)return;
            return run(async()=>{
                if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>16*1024*1024)throw Error('配图请用16 MiB以内的PNG、JPG或WebP。');
                if(host.createImageBitmap){const image=await host.createImageBitmap(file);image.close();}
                if(disposed)return;
                excerptImage=file;clearExcerptPreview();report('已选配图：'+file.name);
            });
        };
        field('excerptPreviewButton').onclick=()=>run(async()=>{
            const options=excerptOptions(),blob=await excerptSvg(options);
            if(disposed||Object.entries(options).some(([key,value])=>excerptOptions()[key]!==value))return;
            clearExcerptPreview();previewUrl=host.URL.createObjectURL(blob);
            field('excerptPreview').src=previewUrl;field('excerptPreview').hidden=false;report('卡片预览已更新。');
        });
        field('excerptSave').onclick=()=>run(async()=>{
            const options=excerptOptions(),date=options.date??new Date().toISOString().slice(0,10);
            await excerptSvg({...options,date});
            if(disposed)return;
            const resource=readCatalogResource({id:uniqueId(),kind:'excerpt',name:options.title.trim()||EXCERPT_VARIANTS[options.variant],
                payload:{version:1,text:options.text,note:options.note,variant:options.variant,date,...(options.image?{image:options.image}:{})}});
            await library.putResource(resource);
            field('assetKind').value='excerpt';field('assetQuery').value='';
            await refresh(resource.id);onChanged();report('摘录已保存，可编辑、分享或随备份迁移。');
        });
        field('excerptSvg').onclick=()=>run(async()=>download(await excerptSvg(excerptOptions()),'AVS-Excerpt-'+Date.now()+'.svg'));
        field('excerptPng').onclick=()=>run(async()=>download(await excerptPng(host,excerptOptions()),'AVS-Excerpt-'+Date.now()+'.png'));
        field('assetSharedRead').onclick=()=>run(async()=>{controller=new AbortController();const timer=host.setTimeout?.(()=>controller?.abort(),30000);try{report('正在读取共享目录…');const value=await fetchSharedCatalog(field('assetSharedUrl').value,{fetcher:host.fetch?.bind(host)??globalThis.fetch,signal:controller.signal,uniqueId});await showImport({...value,shared:true});}finally{if(timer!=null)host.clearTimeout?.(timer);controller=undefined;}});
        void refresh().catch(error=>report(error.message));
        field('assetToolsBox')?.closest?.('dialog')?.addEventListener('close',close);
        field('assetToolsBox')?.addEventListener?.('toggle',()=>{if(field('assetToolsBox').open)void refresh().catch(error=>report(error.message));else close();});
    }
    return {bind,refresh,close,openExcerpt,open(){const box=field('assetToolsBox');box.open=true;box.scrollIntoView?.({block:'start'});void refresh().catch(error=>report(error.message));},dispose(){localShare?.disconnect();disposed=true;++epoch;controller?.abort();close();if(previewUrl)host.URL.revokeObjectURL(previewUrl);}};
}
