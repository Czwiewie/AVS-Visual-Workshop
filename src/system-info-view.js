import {createDiagnosticsBundle,redactDiagnosticText} from './diagnostics.js';
import {readLocalRelease} from './update-info.js';
const CSS=`
.avs-system-info{box-sizing:border-box;position:fixed;top:calc(var(--avs-visible-top,0px) + 12px);left:calc(var(--avs-visible-left,0px) + var(--avs-visible-width,100vw)/2);transform:translateX(-50%);width:min(760px,calc(var(--avs-visible-width,100vw) - 24px));max-height:calc(var(--avs-visible-height,100dvh) - 24px);margin:0;padding:0;overflow:hidden;border:1px solid var(--avs-theme-line,#c9e1ef);border-top:3px solid var(--avs-theme-accent,#30b3e7);border-radius:8px;background:var(--avs-theme-surface,#fff);color:var(--avs-theme-text,#244861);font:400 12px/1.65 'AVS UI Sans',system-ui,sans-serif;box-shadow:0 14px 45px #173a5c38}
.avs-system-info[open]{display:flex;flex-direction:column}.avs-system-info *{box-sizing:border-box;min-width:0}.avs-system-info::backdrop{background:var(--avs-theme-backdrop,#17364c75)}.avs-system-info header,.avs-system-info footer{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;flex:none;border-bottom:1px solid var(--avs-theme-line,#deebf4)}.avs-system-info footer{border-top:1px solid var(--avs-theme-line,#deebf4);border-bottom:0;flex-wrap:wrap}.avs-system-info h2{margin:0;font-size:15px;font-weight:500}.avs-system-info h3{margin:10px 0 6px;font-size:13px;font-weight:500}.avs-system-info p{margin:7px 0;overflow-wrap:anywhere}.avs-system-info .si-body{overflow:auto;overscroll-behavior:contain;padding:0 14px 14px;flex:1;min-height:0}.avs-system-info .si-note{color:var(--avs-theme-muted,#607e95)}.avs-system-info .si-row{display:flex;align-items:center;gap:7px;flex-wrap:wrap}.avs-system-info label{display:grid;gap:4px;margin:8px 0}.avs-system-info :is(button,input){font:inherit;line-height:1.65;color:inherit;background:var(--avs-theme-input,#fff);border:1px solid var(--avs-theme-line,#cfe2ef);border-radius:4px;max-width:100%;min-height:44px;padding:7px 10px}.avs-system-info input{width:100%}.avs-system-info button{cursor:pointer;touch-action:manipulation}.avs-system-info button:active{background:var(--avs-theme-selected,#e7f5ff);transform:translateY(1px)}.avs-system-info button:disabled{opacity:.55;cursor:default}.avs-system-info :focus-visible{outline:2px solid var(--avs-theme-accent,#29b0df);outline-offset:2px}.avs-system-info a{color:var(--avs-theme-accent,#1687b6);overflow-wrap:anywhere}.avs-system-info .si-status{padding:8px 14px;margin:0;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--avs-theme-muted,#607e95)}.avs-system-info pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;overflow:auto;padding:9px;background:var(--avs-theme-soft,#f2f9fc);font:400 11px/1.7 'AVS UI Sans',system-ui,sans-serif}.avs-system-info table{width:100%;border-collapse:collapse;margin:9px 0}.avs-system-info td,.avs-system-info th{padding:7px;text-align:left;border-bottom:1px solid var(--avs-theme-line,#deebf4);font-weight:400;overflow-wrap:anywhere}.avs-system-info details{padding:5px 0;border-bottom:1px solid var(--avs-theme-line,#deebf4)}.avs-system-info summary{min-height:38px;display:flex;align-items:center;cursor:pointer}.avs-system-info [hidden]{display:none!important}.avs-system-info .si-primary{background:var(--avs-theme-selected,#e2f3ff);color:var(--avs-theme-accent,#1388bb);border-color:var(--avs-theme-accent,#35b5e5)}
@media(max-width:380px){.avs-system-info header,.avs-system-info footer{padding-inline:10px}.avs-system-info .si-body{padding-inline:10px}}@media(prefers-reduced-motion:reduce){:root:not([data-avs-workshop-motion=full]) .avs-system-info button:active{transform:none}}
`;
const labels={workshop:'视觉工坊',archive:'角色档案 Core',archive_ui:'角色档案界面',worldbook:'配套世界书'};
export function createSystemInfoView(host,{getDiagnostics,version='',componentVersions={},download}={}){
    const D=host.document,versions={workshop:version,...componentVersions};let dialog,style,body,notice,diagnosticSection,updateSection,diagnosticSummary,diagnosticPreview,sourceInput,updateResult,readButton,exportButton,report,release,busy=false,disposed=false,epoch=0,previousFocus;const actions=[];
    const el=(tag,text,parent)=>{const n=D.createElement(tag);if(text!==undefined)n.textContent=text;if(parent)parent.append(n);return n;};const say=text=>{if(notice)notice.textContent=redactDiagnosticText(text);};
    function action(label,fn,parent,primary=false){const button=el('button',label,parent);button.type='button';if(primary)button.className='si-primary';button.onclick=()=>run(fn);actions.push(button);return button;}
    function availability(){for(let i=actions.length-1;i>=0;i--)if(!actions[i].isConnected)actions.splice(i,1);for(const button of actions)button.disabled=busy;if(sourceInput)sourceInput.disabled=busy;readButton.disabled=busy||typeof getDiagnostics!=='function';exportButton.disabled=busy||!report||typeof download!=='function';}
    async function run(fn){if(disposed||busy)return;busy=true;availability();try{await fn();}catch(error){if(!disposed)say(error.message);}finally{busy=false;if(!disposed)availability();}}
    function close(){epoch++;dialog?.close();previousFocus?.focus?.();}
    function table(parent,rows){const node=el('table',undefined,parent),head=el('tr',undefined,el('thead',undefined,node));for(const title of ['组件','当前工坊配套版本','所选文件版本'])el('th',title,head);const tbody=el('tbody',undefined,node);for(const row of rows){const tr=el('tr',undefined,tbody);for(const text of row)el('td',text,tr);}return node;}
    function paintUpdate() {
        updateResult.replaceChildren();
        table(updateResult,Object.keys(labels).map(key=>[labels[key],versions[key]||'未记录',release?.componentVersions[key]||'未提供']));
        if (!release) return;
        el('p','文件 '+release.source,updateResult);
        const notes=el('details',undefined,updateResult);
        el('summary','文件中的发布说明',notes);
        el('pre',release.notes||'此文件只提供组件版本。',notes);
    }
    async function readDiagnostics(){const token=epoch,raw=await getDiagnostics();if(disposed||token!==epoch)return;report=createDiagnosticsBundle({...raw,componentVersions:versions});diagnosticSummary.textContent='已读取当前实际记录：'+report.tasks.length+'项任务、'+report.requests.length+'类请求、'+report.events.length+'条阶段记录。原始正文、提示词、档案、图像及凭据均省略。';diagnosticPreview.textContent=JSON.stringify(report,null,2);say('诊断已准备。这里只导出当前记录，没有执行连通性测试或补交生图。');}
    async function readVersionFile() {
        const file=sourceInput.files?.[0];
        if (!file) return;
        const token=epoch;
        release=undefined;
        paintUpdate();
        const next=await readLocalRelease(file,versions);
        if (disposed||epoch!==token) return;
        release=next;
        paintUpdate();
        say(Object.values(next.comparison).includes(1)?'所选文件包含较新的组件版本。':'已读取所选文件的组件版本。');
    }
    function tab(name){diagnosticSection.hidden=name!=='diagnostics';updateSection.hidden=name!=='updates';for(const button of dialog.querySelectorAll('[data-info-tab]'))button.setAttribute('aria-pressed',String(button.dataset.infoTab===name));}
    function ensure(){if(dialog)return;style=el('style',CSS,D.head);dialog=el('dialog',undefined,D.body);dialog.className='avs-system-info';dialog.setAttribute('aria-label','诊断与版本');const header=el('header',undefined,dialog);el('h2','诊断与版本',header);const back=el('button','返回',header);back.type='button';back.onclick=close;body=el('div',undefined,dialog);body.className='si-body';const nav=el('nav',undefined,body);nav.className='si-row';for(const [key,title]of [['diagnostics','诊断记录'],['updates','本地版本']]){const button=el('button',title,nav);button.type='button';button.dataset.infoTab=key;button.onclick=()=>tab(key);}
        diagnosticSection=el('section',undefined,body);el('p','导出当前运行的技术信息，便于定位编写、提交、取回或保存阶段的问题。默认不包含正文、角色档案、完整提示词、原图、密钥或服务商原始错误回显。',diagnosticSection).className='si-note';const tools=el('div',undefined,diagnosticSection);tools.className='si-row';readButton=action('读取当前诊断',readDiagnostics,tools);exportButton=action('导出脱敏诊断JSON',()=>download(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),'AVS-Diagnostics-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json'),tools,true);diagnosticSummary=el('p',typeof getDiagnostics==='function'?'尚未读取当前诊断。':'本入口尚未连接实际运行记录，不能导出虚构诊断。',diagnosticSection);const preview=el('details',undefined,diagnosticSection);el('summary','查看将要导出的实际内容',preview);diagnosticPreview=el('pre','尚无诊断内容。',preview);
        updateSection=el('section',undefined,body);
        el('p','从 AVS 安装包选择 release-components.json，或选择已保存的 AVS 发布说明 JSON。',updateSection);
        const sourceLabel=el('label','对照本地版本文件',updateSection);
        sourceInput=el('input',undefined,sourceLabel);
        sourceInput.type='file';
        sourceInput.accept='.json,application/json';
        sourceInput.onchange=()=>run(readVersionFile);
        updateResult=el('div',undefined,updateSection);notice=el('p',undefined,dialog);notice.className='si-status';notice.setAttribute('role','status');const footer=el('footer',undefined,dialog);el('span','文件仅在本机读取',footer).className='si-note';dialog.addEventListener('cancel',event=>{event.preventDefault();close();});paintUpdate();tab('diagnostics');availability();
    }
    return {async open({tab:chosenTab='diagnostics'}={}){if(disposed)throw Error('诊断窗口已卸载。');ensure();previousFocus=D.activeElement;++epoch;tab(chosenTab);if(!dialog.open)dialog.showModal();return {ok:true};},close,currentDiagnostics:()=>report?structuredClone(report):null,currentRelease:()=>release?structuredClone(release):null,dispose(){disposed=true;epoch++;dialog?.close();dialog?.remove();style?.remove();actions.length=0;}};
}
