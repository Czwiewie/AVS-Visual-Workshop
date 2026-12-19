import {pack,checksum} from '../local-zip.js';
import {trialMethods,trialLabels,trialStatus} from './nai-trial.js';

// Keep the small index separate from original files. Looking at history must
// not load every old image into memory, especially on phones.
export function trialIndex(report){
    const count=report.rows.filter(r=>r.status==='received').length;
    return {id:report.id,date:report.date,label:report.sources.length>1?'三个场景':report.sources[0].label,
        method:report.method,count,total:report.rows.length};
}
export function recoverTrial(report){
    if(!report)return;
    for(const row of report.rows)if(row.status==='sending')row.status='unknown';
    return report;
}
export function trialStore(host,storeName='avs-nai-trials',indexFor=trialIndex){
    let opened;
    function db(){
        if(opened)return opened;
        opened=new Promise((resolve,reject)=>{
            const req=host.indexedDB.open(storeName,1);
            req.onupgradeneeded=()=>{
                req.result.createObjectStore('rows',{keyPath:'id'});
                req.result.createObjectStore('index',{keyPath:'id'});
            };
            req.onerror=()=>reject(req.error);
            req.onblocked=()=>reject(Error('实测记录被另一页面占用。'));
            req.onsuccess=()=>{
                const conn=req.result;
                conn.onversionchange=()=>{conn.close();opened=undefined;};
                resolve(conn);
            };
        }).catch(err=>{opened=undefined;throw err;});
        return opened;
    }
    async function execute(name,write,work){
        const conn=await db();
        return new Promise((resolve,reject)=>{
            const tx=conn.transaction(write?['index','rows']:name,write?'readwrite':'readonly');
            let query;
            tx.oncomplete=()=>resolve(query?.result);
            tx.onerror=tx.onabort=()=>reject(tx.error??Error('无法保存实测。'));
            try{query=work(tx.objectStore(name),write?tx.objectStore('index'):null);}
            catch(err){tx.abort();reject(err);}
        });
    }
    return {
        async list(){return (await execute('index',false,s=>s.getAll())).sort((a,b)=>b.date-a.date);},
        async read(id){return recoverTrial(await execute('rows',false,s=>s.get(id)));},
        put:report=>execute('rows',true,(s,i)=>{s.put(report);i.put(indexFor(report));}),
        remove:id=>execute('rows',true,(s,i)=>{s.delete(id);i.delete(id);}),
        close(){opened?.then(d=>d.close()).catch(()=>{});opened=undefined;}
    };
}

const extension={'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/avif':'avif','image/gif':'gif'};
export async function trialZip(report){
    const {format,version,date,method,template,model,transport,payload,planner,extraParameters,sources,review,opinion}=report;
    const data={format,version,date:new Date(date).toISOString(),method,template,model,transport,payload,planner,extraParameters,
        sources,review,opinion,rows:[],assessment:'Images need human review. Request fields describe the client, not confirmed provider settings.'};
    const files=[],summary=['AVS · NovelAI 出图实测  '+version,data.date,model+' · '+trialMethods[method],
        '本组只记录客户端提交的条件。模型实际采用的参数与图片效果需另行核对。',
        'A 为旧词序，B 为分配去重后。实时编写单独标记为 L。固定组不调用提示词模型。',
        '请仅在确认图片及画师串可分享后转发。报告未附连接地址、鉴权头或聊天记录。',
        ...(extraParameters?['启用了自定义高级参数。报告仅列常用字段。']:[]),'我对图片的评价：'+(opinion||'未填')];
    for(const src of sources){
        summary.push('','【'+src.label+'】',src.story,src.focus,...src.checks.map(c=>'· '+c),'选择：'+(review[src.id]||'尚未评价'));
        for(const row of report.rows.filter(r=>r.id===src.id)){
            const {id,side,seed,names,status,lengths,actual,http,submitted,proposal,identical}=row;
            const details={id,side,seed,names,status,lengths,actual,http,submitted,identical};
            if(!submitted)details.preparedOnly=proposal;
            if(row.blob){
                const name=id+'-'+side+'.'+(extension[row.blob.type]||'bin');
                const crc=await checksum(row.blob);
                details.image={name,bytes:row.blob.size,crc32:crc.toString(16).padStart(8,'0')};
                files.push([name,row.blob,crc]);
            }
            data.rows.push(details);
            summary.push('',trialLabels[side]+' · '+trialStatus[status]+(http?' HTTP '+http:'')+' '+(details.image?.name||''));
            if(identical)summary.push('本组两份返回文件逐字节相同。请核对中转缓存及参数映射。');
            if(!submitted){summary.push('缺少客户端提交记录。');continue;}
            const p=submitted.parameters;
            summary.push(p.width+'×'+p.height+' · '+p.steps+' 步 · '+p.sampler+' · CFG '+p.scale+' · 种子 '+seed,
                '全局正向　'+submitted.positive,'全局负向　'+submitted.negative);
            submitted.people.forEach((person,i)=>summary.push((names[i]||'人物 '+(i+1))+'　'+person.positive,'负向　'+person.negative));
        }
    }
    const file=s=>new Blob([s],{type:'text/plain;charset=utf-8'});
    files.unshift(['summary.txt',file('\ufeff'+summary.join('\r\n'))],['report.json',file(JSON.stringify(data,null,2)+'\n')]);
    return pack(files);
}

export {pack as packTrialFiles};
