import {redactDiagnosticText} from './diagnostics.js';
export const UPDATE_INFO_LIMIT=1024*1024;
export function normalizeVersion(value){if(typeof value!=='string')throw Error('版本号无效。');const match=/^[RV]?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([A-Za-z0-9.-]+))?$/.exec(value.trim());if(!match||match.slice(1,4).some(n=>!Number.isSafeInteger(Number(n))))throw Error('版本号须为R1.10.0或1.10.0这类格式。');return match.slice(1,4).join('.')+(match[4]?'-'+match[4]:'');}
export function compareVersions(a,b){const [an,ap]=normalizeVersion(a).split(/-(.*)/s),[bn,bp]=normalizeVersion(b).split(/-(.*)/s),av=an.split('.').map(Number),bv=bn.split('.').map(Number);for(let i=0;i<3;i++)if(av[i]!==bv[i])return av[i]>bv[i]?1:-1;if(ap===bp)return 0;if(!ap)return 1;if(!bp)return -1;const aa=ap.split('.'),bb=bp.split('.');for(let i=0;i<Math.max(aa.length,bb.length);i++){if(aa[i]===bb[i])continue;if(aa[i]===undefined)return -1;if(bb[i]===undefined)return 1;const numericA=/^\d+$/.test(aa[i]),numericB=/^\d+$/.test(bb[i]);if(numericA&&numericB)return Number(aa[i])>Number(bb[i])?1:-1;if(numericA!==numericB)return numericA?-1:1;return aa[i]>bb[i]?1:-1;}return 0;}

export async function readLocalRelease(file, localVersions={}) {
    if (!file || !/\.json$/i.test(file.name) || file.size<2 || file.size>UPDATE_INFO_LIMIT) {
        throw Error('请选择不超过 1 MiB 的本地发布说明 JSON。');
    }
    let data;
    try { data=JSON.parse(await file.text()); } catch { throw Error('所选文件无法作为 JSON 读取。'); }
    const keys=['workshop','archive','archive_ui','worldbook'];
    let components;
    if (data?.format==='avs-release-info' && data.version===1) {
        components=data.components;
    } else if (data?.schema===1 && typeof data.import_files?.core==='string' &&
        typeof data.import_files?.worldbook==='string' && typeof data.import_files?.ui==='string') {
        components=data;
    }
    if (!components || !Object.hasOwn(components,'workshop')) throw Error('请选择 AVS 的 release-components.json 或 avs-release-info 发布说明。');
    const componentVersions={},comparison={};
    for (const key of keys) {
        if (!Object.hasOwn(components,key)) continue;
        componentVersions[key]=normalizeVersion(components[key]);
        comparison[key]=localVersions[key]?compareVersions(components[key],localVersions[key]):null;
    }
    return {
        source:file.name.split(/[\\/]/).pop().slice(0,255), componentVersions,comparison,
        notes:typeof data.notes==='string'?redactDiagnosticText(data.notes,{maxLength:40000}):'',
    };
}
