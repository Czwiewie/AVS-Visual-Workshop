import {portableResource} from './full-backup.js';
import {isRetiredBundledMaterial} from './material-catalogue.js';

const copy=value=>portableResource(structuredClone(value));
const identifier=value=>{
    if(typeof value!=='string'||!value.trim()||value.length>250)throw Error('编号无效。');
    return value;
};

export function installVisualPublicAPI(host,{library,openDraft=async()=>{throw Error('当前工坊没有打开创作入口。');},status=()=>({}),version='1.0',scope,archive,taskList,activeDrafts}={}) {
    const previous=host.AVSVisualAPI;
    let active=true;
    const drafts=new Map();
    const assertVersion=expected=>{
        if(expected!==undefined&&expected!==version&&!(version==='1.2'&&expected==='1.1'))throw Object.assign(Error('公共接口版本不匹配。'),{code:'AVS_API_VERSION'});
    };
    const requireActive=()=>{if(!active)throw Error('公共接口已停用。');};
    const currentScope=()=>{requireActive();const key=scope();if(!key)throw Error('请先打开聊天。');return key;};
    async function scoped(read){
        const key=currentScope(),data=await read(key);
        if(currentScope()!==key)throw Error('聊天已切换，请重试。');
        return copy(data);
    }
    const capabilities=['status','resources.list','resources.read','draft.open'];
    if(archive)capabilities.push('archive.list','archive.read','archive.outfits');
    if(scope)capabilities.push('works.list');
    if(scope&&activeDrafts)capabilities.push('draft.lookup');
    if(scope&&taskList)capabilities.push('tasks.list');
    const api=Object.freeze({
        apiVersion:version,
        capabilities:Object.freeze(capabilities),
        requireVersion(expected){requireActive();assertVersion(expected);return expected??version;},
        status:()=>{requireActive();return Object.freeze(copy({...status(),apiVersion:version,canGenerateWithoutReview:false}));},
        resources:Object.freeze({
            async list(filter={}){
                requireActive();
                const rows=await library.listResources({kind:filter.kind,query:filter.query});
                requireActive();
                return rows.filter(row=>!isRetiredBundledMaterial(row))
                    .map(({id,kind,name,tags,source,updatedAt})=>({id,kind,name,tags:[...(tags??[])],source:copy({sourceUrl:source}).sourceUrl,updatedAt}));
            },
            async read(id){
                requireActive();
                const row=await library.getResource(identifier(id));
                requireActive();
                if(!row||isRetiredBundledMaterial(row))return null;
                const safe=portableResource(structuredClone(row),{sharing:true});
                safe.source=copy({sourceUrl:safe.source}).sourceUrl;
                return safe;
            }
        }),
        ...(archive&&{archive:Object.freeze({
            list:()=>scoped(()=>archive.list()),
            read:id=>scoped(()=>archive.read(identifier(id))),
            outfits:id=>scoped(()=>archive.outfits(identifier(id)))
        })}),
        ...(scope&&{works:Object.freeze({
            list:({cursor,limit=18,kind,query,favorite=false,draftId}={})=>scoped(async key=>{
                if(kind&&!['image','comic'].includes(kind))throw Error('作品类型无效。');
                const page=await library.queryAssetPage({cursor,limit,filters:{scope:key,kind,query,favorite,...(draftId!==undefined?{draftId:identifier(draftId)}:{})}});
                const rows=page.rows.map(({resourceId:id,kind,mode,title,date,styleName,favorite,draftId})=>({id,kind,mode,title,date,styleName,favorite,draftId}));
                return {rows,nextCursor:page.nextCursor,more:page.more};
            })
        })}),
        ...(scope&&taskList&&{tasks:Object.freeze({
            list:()=>scoped(async key=>(await taskList()).filter(row=>row.snapshot?.scope===key)
                .map(({id,kind,state,label,createdAt,updatedAt})=>({id,kind,state,label,createdAt,updatedAt})))
        })}),
        draft:Object.freeze({
            ...(scope&&activeDrafts&&{lookup:(id,{cursor,limit=18}={})=>scoped(async key=>{
                const draftId=identifier(id);
                const works=await library.queryAssetPage({cursor,limit,filters:{scope:key,draftId}});
                const tasks=(await taskList()).filter(row=>row.snapshot?.scope===key&&row.snapshot.draftId===draftId)
                    .map(row=>({id:row.id,state:row.state,kind:row.snapshot.kind}));
                const editing=Object.entries(activeDrafts(key)).find(([,value])=>value===draftId)?.[0]??null;
                return {draftId,editing,jobs:tasks,works:works.rows.map(row=>({id:row.resourceId,kind:row.kind,mode:row.mode,title:row.title})),
                    nextCursor:works.nextCursor,more:works.more};
            })}),
            async open(input){
            requireActive();
            if(!input||!['draw','comic','poster'].includes(input.kind)||typeof input.brief!=='string'||input.brief.length>16000)throw Error('创作请求需要类型和16000字以内的要求。');
            if(input.generate||input.autoSubmit)throw Error('公共接口只打开待编辑草稿，生图需要用户确认。');
            assertVersion(input.apiVersion);
            const draft={kind:input.kind,brief:input.brief,characterId:typeof input.characterId==='string'?identifier(input.characterId):'',manual:input.manual===true};
            let job;
            if(input.requestId!==undefined){
                const key=JSON.stringify([scope?scope():null,identifier(input.requestId)]),intent=JSON.stringify(draft),prior=drafts.get(key);
                if(prior&&prior.intent!==intent)throw Object.assign(Error('请求编号已用于另一份草稿。'),{code:'AVS_REQUEST_CONFLICT'});
                if(prior)job=prior.job;
                else{
                    if(drafts.size>=64){
                        const old=[...drafts].find(([,record])=>record.done);
                        if(!old)throw Error('草稿请求过多，请先完成当前操作。');
                        drafts.delete(old[0]);
                    }
                    job=Promise.resolve().then(()=>{requireActive();return openDraft(draft);});
                    const record={intent,job,done:false};
                    drafts.set(key,record);
                    job.then(result=>{record.done=true;if(result?.cancelled)drafts.delete(key);},()=>drafts.delete(key));
                }
            }else job=openDraft(draft);
            const result=await job;
            requireActive();
            return copy(result);
        }})
    });
    host.AVSVisualAPI=api;
    return {api,dispose(){
        active=false;drafts.clear();
        if(host.AVSVisualAPI!==api)return;
        if(previous===undefined)delete host.AVSVisualAPI;
        else host.AVSVisualAPI=previous;
    }};
}
