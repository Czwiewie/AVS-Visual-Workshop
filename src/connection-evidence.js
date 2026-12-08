import {supportsHostWorldInfo} from './host-world-info.js';
import {baiBaiReadBridge} from './external-memory.js';

const probePrefix='avs-illustration-studio:diagnostic-probe:';
const row=(id,label,state,source,note)=>({id,label,state,source,note});
function isExposed(check) {
    try{return !!check();}
    catch{return false;}
}

function probeStorage(host) {
    try {
        const storage=host.localStorage;
        const bytes=host.crypto.getRandomValues(new Uint8Array(16));
        const testValue=Array.from(bytes,value=>value.toString(16).padStart(2,'0')).join('');
        const key=probePrefix+testValue;
        if(storage.getItem(key)!==null)return false;
        let readBack=false;
        try {
            storage.setItem(key,testValue);
            readBack=storage.getItem(key)===testValue;
        } finally {
            storage.removeItem(key);
        }
        return readBack&&storage.getItem(key)===null;
    }catch {
        return false;
    }
}

function publicHostEvidence(host) {
    let context,st='unavailable';
    try {
        if(typeof host.SillyTavern?.getContext==='function'){
            st='unconfirmed';
            const current=host.SillyTavern.getContext();
            if(current&&typeof current==='object'&&!Array.isArray(current)){context=current;st='available';}
        }
    }catch { /* A public getter may not be ready. */ }
    const world=isExposed(()=>supportsHostWorldInfo(context));
    const archive=isExposed(()=>{
        const core=host.__AVS_V4_BRIDGE__;
        return typeof core?.fullInspector==='function'&&typeof core?.wardrobeDetail==='function';
    });
    const reader=isExposed(()=>baiBaiReadBridge(host));
    return [
        row('sillytavern','酒馆公开上下文',st,'SillyTavern.getContext',st==='available'?'公开接口已返回上下文。':
            st==='unavailable'?'当前页面没有提供公开接口。':'接口存在，当前尚未返回可用上下文。'),
        row('world-info','世界书激活事件',world?'available':context?'unavailable':'unconfirmed','酒馆公开事件目录',
            world?'可订阅当前会话的激活事件。':'当前无法核实激活事件桥。没有扫描正文。'),
        row('archive-core','AVS 档案读取桥',archive?'available':'unavailable','AVS V4 档案公开只读方法',
            archive?'档案详情和衣橱方法可用。本次只核对方法。':'当前页面缺少档案详情或衣橱读取方法。'),
        row('baibaibook','柏宝书读取桥',reader?'available':'unavailable','STBaiBaiBook 公开 API v1',
            reader?'楼层及快照方法已出现。本次未读取楼层。':'当前页面缺少匹配的只读 API v1。'),
        row('additional-hosts','TT／Sifang／助手专属桥','unconfirmed','当前 AVS 已适配的公开接口',
            '专属接口和实机行为未核实。兼容的 SillyTavern 公开上下文结果独立显示。')
    ];
}

/** Read current in-memory evidence and touch only one disposable browser-storage key. */
export function collectConnectionEvidence(host,{visionModels,imageModels,comfyConnection,comfyWorkflow,comfySimple}={}) {
    const storage=probeStorage(host);
    const models=(id,label,status)=>row(id,label,status==='ready'||status==='empty'?'available':status==='failed'?'unavailable':'unconfirmed',
        '已有的模型目录 GET',status==='ready'?'当前连接曾返回模型目录，实际模型调用未验证。':
            status==='empty'?'当前连接返回了空目录。':
            status==='failed'?'当前连接上一次无法读取模型目录。':'当前连接没有匹配的模型目录记录。');
    const comfyState=comfyConnection==='available'||comfyConnection==='unavailable'?comfyConnection:'unconfirmed';
    const workflowState=comfyWorkflow==='checked'?'available':['invalid','issues'].includes(comfyWorkflow)?'unavailable':'unconfirmed';
    const simpleState=comfySimple==='available'||comfySimple==='unavailable'?comfySimple:'unconfirmed';
    return [
        ...publicHostEvidence(host),
        row('local-storage','浏览器本地存储',storage?'available':'unavailable','本页随机专用 localStorage 键',
            storage?'临时键写入、回读、删除均已验证。':'临时键的完整写入、回读、删除未能通过。'),
        models('vision-models','提示词模型目录',visionModels),
        models('image-models','兼容生图模型目录',imageModels),
        row('comfy-connection','ComfyUI 只读连接',comfyState,'已有的系统状态与节点说明读取',
            comfyState==='available'?'当前连接已返回系统状态和节点说明。':
            comfyState==='unavailable'?'当前连接上一次未能完成有效的只读检查。':'当前连接没有匹配的只读检查记录。'),
        row('comfy-workflow','当前 ComfyUI 工作流',workflowState,'本地导入校验和已有的只读依赖检查',
            comfyWorkflow==='checked'?'节点和依赖检查通过，实际执行未验证。':
            comfyWorkflow==='issues'?'上一次只读检查发现节点或依赖问题。':
            comfyWorkflow==='invalid'?'本地格式或提示词绑定还不完整。':
            comfyWorkflow==='local'?'本地格式与绑定已核对，服务端依赖待核实。':'尚无可检查的当前工作流。'),
        row('comfy-simple','ComfyUI 简易模板',simpleState,'当前连接已读节点目录与模板前置条件',
            simpleState==='available'?'目录满足 Checkpoint 模板的前置条件，实际执行未验证。':
            simpleState==='unavailable'?'未能确认当前目录满足 Checkpoint 模板的前置条件。':'当前连接没有模板目录证据。')
    ];
}

export function paintConnectionEvidence(output,rows) {
    const {ownerDocument:document}=output;
    output.replaceChildren(...rows.map(({id,label,state,source,note})=>{
        const item=document.createElement('p');
        item.className='studio-note';
        item.dataset.checkItem=id;
        item.dataset.checkState=state;
        const title=document.createElement('strong');
        title.textContent=label+' · '+({available:'可用',unavailable:'不可用',unconfirmed:'未确认'})[state];
        item.append(title,document.createTextNode(' · '+source+'。'+note));
        return item;
    }));
    output.hidden=false;
}
