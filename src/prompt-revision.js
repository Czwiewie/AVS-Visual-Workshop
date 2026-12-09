import {artistPromptTemplates} from './anime-art.js';
import {comfySlots,isComfySlotBound} from './comfyui.js';

const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
export function approvedRevisionContract(review,fields,connection={}){
    if(!record(review?.fields))return null;
    const current={};
    for(const [key,value]of Object.entries(review.fields)){
        if(['__proto__','constructor','prototype'].includes(key)||typeof value!=='string'||value.length>250000)throw Error('原最终提示词记录不完整，请先打开原图提示词核对。');
        current[key]=value;
    }
    const paths=fields.map(field=>field.path),native=Object.keys(current).some(key=>/^character:\d+$/.test(key));
    const global=paths.some(path=>!path.startsWith('characters.')&&!path.endsWith('negative'));
    const negative=paths.some(path=>path.endsWith('negative'));
    const roleIndexes=new Set(paths.map(path=>/^characters\.(\d+)\./.exec(path)?.[1]).filter(index=>index!==undefined));
    const kinds={...review.fieldKinds};
    if(connection.comfyWorkflow?.graph)for(const slot of comfySlots(connection.comfyWorkflow.graph)){
        const positive=isComfySlotBound(slot,connection.comfyWorkflow.positive,'positive');
        const exclusion=isComfySlotBound(slot,connection.comfyWorkflow.negative,'negative');
        if(positive||exclusion)kinds['node:'+slot.id]=positive?'positive':'negative';
    }
    const allowed=[];
    for(const key of Object.keys(current)){
        const role=/^character:(\d+)$/.exec(key),roleNegative=/^character-negative:(\d+)$/.exec(key);
        if(role){if(roleIndexes.has(role[1]))allowed.push(key);continue;}
        if(roleNegative){if(paths.includes('characters.'+roleNegative[1]+'.negative'))allowed.push(key);continue;}
        if(key==='negative'){if(negative)allowed.push(key);continue;}
        if(key==='positive'){if(!native||global)allowed.push(key);continue;}
        if(key.startsWith('text:')){if(paths.some(path=>!path.endsWith('negative')))allowed.push(key);continue;}
        if(key.startsWith('node:')){
            if(kinds[key]==='positive'&&paths.some(path=>!path.endsWith('negative'))||kinds[key]==='negative'&&negative)allowed.push(key);
        }
    }
    if(!allowed.length)throw Error('原最终稿没有与这项修改对应的可编辑字段。请手动修改最终提示词，或从当前设计重新编写。');
    return {current,allowed,protected:Object.keys(current).filter(key=>!allowed.includes(key))};
}

/** Merge only declared fields. All other original wire text remains byte-for-byte. */
export function mergeApprovedRevision(contract,changes,artist){
    if(!record(changes))throw Error('模型没有返回原最终稿的对应修改，已停止，原文字仍保留。');
    const allowed=new Set(contract.allowed),next={...contract.current};let count=0;
    const templates=artist?artistPromptTemplates(artist):null;
    const fragments=templates?[...templates.positive.split('{{scene}}'),...templates.negative.split('{{negative}}')].filter(part=>part.trim()):[];
    for(const [key,value]of Object.entries(changes)){
        if(!allowed.has(key))throw Error('模型改动了未开放的最终稿字段 '+key+'，本次没有采用。');
        if(typeof value!=='string'||value.length>250000||key==='positive'&&!value.trim())throw Error('最终稿修改字段无效或过长，原文字仍保留。');
        const original=contract.current[key];
        for(const fragment of fragments)if(original.includes(fragment)&&!value.includes(fragment))throw Error('模型改动了已锁定的画师串，原文字仍保留。请在最终审阅中亲自修改。');
        const artists=text=>new Set((text.match(/(?:[+-]?\d+(?:\.\d+)?::)?artist\s*:[^,\n]+/gi)??[]).map(item=>item.trim()));
        const oldArtists=artists(original);
        if([...artists(value)].some(item=>!oldArtists.has(item)))throw Error('模型加入或改写了画师标签，本次没有采用。');
        next[key]=value;if(value!==original)count++;
    }
    if(!count)throw Error('原最终稿没有产生可采用的变化，请调整修改要求。');
    return next;
}
