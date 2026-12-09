import {projectGalleryAsset} from './gallery-index.js';
import {historyMetadata} from './library.js';
import {PORTRAIT_COMPOSITIONS,PORTRAIT_REFERENCE_TYPES} from './portrait-project.js';

export function galleryPosterArtwork(row,scope) {
    if(!row?.id||!(row.blob instanceof Blob)||!row.blob.size)throw Error('图库作品的本地原图不存在，请重新读取或选择另一份作品。');
    const history=historyMetadata(row);
    if(!scope||history.scope!==scope)throw Error('请回到原作品所属聊天，再为当前档案角色选取参考。');
    const {title,characterIds}=projectGalleryAsset(history,row);
    const label=value=>typeof value==='string'&&value.length<=160&&!/[\r\n]|:\/\/|Bearer\s/i.test(value)?value:undefined;
    const parameters=Object.fromEntries(Object.entries({model:row.model,protocol:row.imageProtocol,seed:row.seed,
        width:row.resultSize?.width,height:row.resultSize?.height,sampler:row.draw?.sampler,steps:row.draw?.steps,
        scale:row.draw?.scale,rescale:row.draw?.rescale}).map(([key,value])=>[key,Number.isFinite(value)?value:label(value)]).filter(([,value])=>value!==undefined));
    return {id:row.id,blob:row.blob,title,characterIds,parameters};
}

export function assertPosterArtworkTarget(artwork,characterId,albumRole='') {
    if(!characterId)throw Error('请选择唯一的档案角色编号。');
    if(albumRole&&albumRole!==characterId)throw Error('原作品已有相册归属，请选择该相册的档案角色。');
    if(artwork.characterIds.length&&!artwork.characterIds.includes(characterId))throw Error('原作品已明确关联其他角色，请选择该作品中的档案角色。');
}

export async function matchesArtworkBytes(first,second){
    if(first.size!==second.size)return false;
    const [left,right]=await Promise.all([first.arrayBuffer(),second.arrayBuffer()]);
    const expected=new Uint8Array(left),actual=new Uint8Array(right);
    return expected.every((byte,index)=>byte===actual[index]);
}

const options=items=>Object.entries(items).map(([id,label])=>`<option value="${id}">${label}</option>`).join('');
export function galleryPosterReferenceMarkup(){
    return `<dialog class="studio-library-window" data-field="historyPosterReferenceDialog" aria-labelledby="avs-gallery-poster-reference">
      <header><h2 id="avs-gallery-poster-reference">用作角色海报参考</h2><button type="button" data-field="historyPosterReferenceCancel" autofocus>返回</button></header>
      <div class="studio-scroll studio-stack">
        <figure data-field="historyPosterReferencePreview" hidden><img class="studio-reference-thumb" data-field="historyPosterReferenceImage" alt="图库原图预览"><figcaption data-field="historyPosterReferenceCaption"></figcaption></figure>
        <label>档案角色<select data-field="historyPosterReferencePerson"></select></label>
        <label>海报构图<select data-field="historyPosterReferenceComposition"><option value="">沿用当前草稿构图</option>${options(PORTRAIT_COMPOSITIONS)}</select></label>
        <label>参考分类<select data-field="historyPosterReferenceType">${options(PORTRAIT_REFERENCE_TYPES)}</select></label>
        <p class="studio-note" data-field="historyPosterReferenceStatus" role="status"></p>
      </div>
      <footer><button type="button" class="studio-primary" data-field="historyPosterReferenceConfirm" disabled>确认加入海报参考</button></footer>
    </dialog>`;
}

export function createGalleryPosterReference({host,field,scope,busy,loadImage,loadRoles,authorizeRole,albumRole,normalizeImage,addReference}){
    const modal=()=>field('historyPosterReferenceDialog');
    const status=message=>{field('historyPosterReferenceStatus').textContent=message;};
    let session;
    const controls=['historyPosterReferenceCancel','historyPosterReferencePerson','historyPosterReferenceType','historyPosterReferenceComposition'];
    const lock=value=>{for(const key of controls)field(key).disabled=value;};
    function reset(){
        if(session?.url)host.URL.revokeObjectURL(session.url);
        session=undefined;
        lock(false);
        field('historyPosterReferenceImage').removeAttribute('src');
        field('historyPosterReferencePreview').hidden=true;
    }
    function close(){if(modal()?.open)modal().close();reset();}
    const valid=selected=>session===selected&&modal().open&&selected.scope===scope()&&!busy();
    async function open(id){
        if(!id||busy())throw Error('请先选择已保存作品，并等待当前任务完成。');
        if(modal().open)return;
        const selected={id,scope:scope(),saving:false};session=selected;
        field('historyPosterReferenceConfirm').disabled=true;
        field('historyPosterReferenceType').value='composite';
        field('historyPosterReferenceComposition').value='';
        const person=field('historyPosterReferencePerson');
        person.replaceChildren(new host.Option('请选择档案角色编号',''));
        modal().showModal();status('正在读取本机原图和当前聊天档案…');
        try{
            const artwork=galleryPosterArtwork(await loadImage(id),selected.scope);
            const [blob,roles,boundRole]=await Promise.all([normalizeImage(artwork.blob),loadRoles(),albumRole(selected.id,selected.scope)]);
            if(!valid(selected))return;
            selected.url=host.URL.createObjectURL(blob);
            const image=field('historyPosterReferenceImage');image.src=selected.url;
            try{await image.decode();}catch{throw Error('图库原图无法解码，请选择可正常打开的参考图。');}
            if(!valid(selected))return;
            selected.artwork={...artwork,blob};selected.roles=roles;selected.boundRole=boundRole;
            person.append(...roles.map(role=>new host.Option(role.name+' · '+role.id,role.id)));
            field('historyPosterReferenceCaption').textContent=[artwork.title,artwork.id,artwork.parameters.model,
                image.naturalWidth+'×'+image.naturalHeight].filter(Boolean).join(' · ');
            field('historyPosterReferencePreview').hidden=false;
            status(roles.length?'核对原图、档案角色和参考分类。本次仅保存到海报草稿。':'当前聊天没有可用的已录入角色。');
        }catch(error){if(valid(selected))status(error.message);}
    }
    function bind(){
        field('historyPosterReferencePerson').onchange=()=>{field('historyPosterReferenceConfirm').disabled=!session?.artwork||!field('historyPosterReferencePerson').value;};
        field('historyPosterReferenceCancel').onclick=()=>{if(!session?.saving)close();};
        modal().addEventListener('cancel',event=>{if(session?.saving)event.preventDefault();});
        modal().addEventListener('close',()=>{if(!modal().open)reset();});
        field('historyPosterReferenceConfirm').onclick=async()=>{
            const selected=session;
            if(!selected?.artwork||!valid(selected)||selected.saving)return;
            const person=field('historyPosterReferencePerson').value,type=field('historyPosterReferenceType').value;
            const composition=field('historyPosterReferenceComposition').value;
            selected.saving=true;lock(true);field('historyPosterReferenceConfirm').disabled=true;
            try{
                assertPosterArtworkTarget(selected.artwork,person,selected.boundRole);
                const role=selected.roles.find(role=>role.id===person);
                if(!role)throw Error('所选档案角色已不可用。');
                await authorizeRole(person);
                const fresh=galleryPosterArtwork(await loadImage(selected.id),selected.scope);
                assertPosterArtworkTarget(fresh,person,await albumRole(selected.id,selected.scope));
                if(!await matchesArtworkBytes(selected.artwork.blob,fresh.blob))throw Error('原图在预览后已改变，请重开作品预览再确认。');
                if(!valid(selected)||field('historyPosterReferencePerson').value!==person||field('historyPosterReferenceType').value!==type||field('historyPosterReferenceComposition').value!==composition)
                    throw Error('聊天或选择已改变，请重新核对参考。');
                await addReference({scope:selected.scope,person,characterName:role.name,composition,type,artwork:{...fresh,blob:selected.artwork.blob}});
                if(session===selected)close();
            }catch(error){if(session===selected)status(error.message);}
            finally{if(session===selected){selected.saving=false;lock(false);field('historyPosterReferenceConfirm').disabled=!field('historyPosterReferencePerson').value;}}
        };
    }
    return {bind,open,close};
}
