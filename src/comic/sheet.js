import {naiPages,partitions,adaptWeights} from './nai-page.js';
import {spanAt} from './geometry.js';
import {comicBrief} from './director.js';
import {currentFrameNotes} from './continuity.js';

// A sheet is an optional optimization for flat strips. Complex pages and partial reruns stay panel-native.
export function sheetGroups(record,spec,indices,options){
    const jobs=new Map(),enabled=new Set(indices);
    const {imageProtocol,openaiReferenceMode,artistString}=options.connection??{};
    if(imageProtocol==='nai')return naiPages(record,spec,indices,options);
    if(!spec.sheetPlan||!['openai','gemini'].includes(imageProtocol)||artistString||
       (imageProtocol==='openai'&&openaiReferenceMode?.endsWith('-json'))||options.style?.artist)return jobs;
    for(let page=0;page<spec.pages;page++){
        const plan=spec.sheetPlan[page],{start,end,size}=spanAt(spec,page);
        if(size<2||size>3||plan.mood==='fight'||plan.black)continue;
        const cells=spec.sheets[page];
        const vertical=cells.every(([,y,,h])=>y===0&&h===1);
        const horizontal=cells.every(([x,,w])=>x===0&&w===1);
        if(!vertical&&!horizontal)continue;
        if(plan.rows.some(r=>r.tilt||r.shots.some(f=>f.tilt||f.edge!=='frame')))continue;
        if(cells.some(c=>c[vertical?2:3]<.23))continue;
        const members=record.panels.slice(start,end);
        if(members.some((p,i)=>!enabled.has(start+i)||p.imageId||p.scene.userDirected||p.artNeedsUpdate))continue;
        const roles=new Map(),places=[];
        for(const [i,panel] of members.entries()){
            const {scene}=panel,shot=scene.shot??{};
            const cast=scene.characters.map(r=>{
                const id=r.archiveId||r.comicCastId||r.label||panel.id+'/'+r.id;
                if(!roles.has(id))roles.set(id,{...r,id:'p'+(roles.size+1),side:'auto',pose:'',depth:'auto'});
                return [roles.get(id).id,r.label,r.side,r.pose].filter(Boolean).join(' ');
            });
            const pos=vertical?0:1,a=cells[i][pos],b=a+cells[i][pos+2];
            const bounds=(vertical?'x':'y')+' '+Math.round(a*100)+'% to '+Math.round(b*100)+'%';
            places.push([bounds,cast.length?cast.join(' & '):'no visible cast',scene.base,shot.framing,shot.camera,shot.layout,shot.focus,shot.lighting,
                panel.blocking?currentFrameNotes(panel):panel.continuity,comicBrief(panel),panel.letters?.length?'quiet open background for later lettering':''].filter(Boolean).join(', '));
        }
        if(roles.size>4)continue;
        const base=['A single portrait manga page, EXACTLY '+size+(vertical?' full-height strips from the left':' stacked full-width strips from the top')+
            '. Origin upper left. Place the following frames at the stated percentages. Keep the same setting and character designs throughout. Leave a continuous straight white gutter exactly 1% wide at each internal border. No labels, no characters of writing, no balloons, no page number, no outer margin.',
            ...places].join('\n');
        if(base.length>4600)continue;
        jobs.set(start,{page,start,end,size,vertical,cells,panel:{wholeSheet:true,beat:'同页合绘 · 第 '+(page+1)+' 页，共 '+size+' 格',
            letters:[],scene:{base,characters:[...roles.values()],interactions:[],negative:'letters, speech balloons, text, credits, labels, logos, broken gutters'}}});
    }
    return jobs;
}

// Accept only a light continuous gutter near every requested boundary. No blind slicing.
export function findGutters(data,width,height,vertical,cells){
    const size=vertical?width:height,cross=vertical?height:width;
    const boundaries=cells.map(c=>c[vertical?0:1]).sort((a,b)=>a-b).slice(1);
    const shade=[];
    for(let t=0;t<size;t++){
        let ink=0,total=0;
        for(let k=0;k<cross;k+=Math.max(1,Math.floor(cross/650))){
            const i=4*(vertical?k*width+t:t*width+k);
            if(data[i+3]>127&&Math.min(data[i],data[i+1],data[i+2])<231)ink++;
            total++;
        }
        shade.push(ink/total);
    }
    return boundaries.map(edge=>{
        const mid=edge*size,radius=Math.min(96,Math.round(size*.055)),candidates=[];
        for(let t=Math.max(0,Math.round(mid)-radius);t<=mid+radius;t++){
            if(shade[t]>.012)continue;
            const left=t;
            while(t+1<size&&shade[t+1]<=.012)t++;
            const length=t-left+1;
            if(length<Math.max(2,size*.0015)||length>size*.046)continue;
            const flank=Math.ceil(size*.024);
            if(!shade.slice(Math.max(0,left-flank),left).some(v=>v>.16)||!shade.slice(t+1,t+1+flank).some(v=>v>.16))continue;
            candidates.push({left,right:t+1,delta:Math.abs((left+t)/2-mid)});
        }
        candidates.sort((a,b)=>a.delta-b.delta);
        if(!candidates.length||candidates[1]?.delta<=candidates[0].delta+size*.004)throw Error('没找到可确认的分格线');
        return candidates[0];
    });
}
export async function splitSheet(host,blob,job){
    const url=host.URL.createObjectURL(blob);
    const image=new host.Image(),canvas=host.document.createElement('canvas');
    try{
        image.src=url;await image.decode();
        const w=image.naturalWidth,h=image.naturalHeight;
        if(w*h>18000000||w<480||h<640||Math.abs(w/h-2/3)>.12)throw Error('回图尺寸不适合拆页');
        canvas.width=w;canvas.height=h;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(image,0,0);
        const {vertical,cells}=job;
        if(job.nai){
            const {rects,sizes}=partitions(ctx.getImageData(0,0,w,h).data,w,h,job,findGutters);
            const outputs=[];
            for(const frame of rects){
                canvas.width=frame[2];canvas.height=frame[3];
                ctx.drawImage(image,...frame,0,0,frame[2],frame[3]);
                outputs.push(await new Promise((res,rej)=>canvas.toBlob(b=>b?.size?res(b):rej(Error('未能保存画格')),'image/png')));
            }
            return {outputs,extents:sizes};
        }
        const edges=findGutters(ctx.getImageData(0,0,w,h).data,w,h,vertical,cells);
        const order=cells.map((cell,i)=>[i,cell[vertical?0:1]]).sort((a,b)=>a[1]-b[1]);
        const outputs=[],extents=[];
        for(const [i,[slot]] of order.entries()){
            const a=edges[i-1]?.right??0,b=edges[i]?.left??(vertical?w:h);
            if(b-a<110)throw Error('分格线太接近');
            extents[slot]=b-a;
            const frame=vertical?[a,0,b-a,h]:[0,a,w,b-a];
            canvas.width=frame[2];canvas.height=frame[3];
            ctx.drawImage(image,...frame,0,0,frame[2],frame[3]);
            outputs[slot]=await new Promise((res,rej)=>canvas.toBlob(b=>b?.size?res(b):rej(Error('未能保存拆页')),'image/png'));
        }
        return {outputs,extents};
    }finally{canvas.width=canvas.height=1;host.URL.revokeObjectURL(url);}
}


// Convert physical strip lengths back to weights with the same minimum-width constraints as the planner.
export function fitPageToGutters(spec,job,extents){
    const page=structuredClone(spec.sheetPlan[job.page]);
    if(job.nai)return adaptWeights(page,extents);
    const rows=page.rows.length>1;
    const group=rows?page.rows:page.rows[0].shots;
    if(group.length!==extents.length||extents.some(v=>!Number.isFinite(v)||v<=0))throw Error('拆页尺寸与分镜不符。');
    const total=extents.reduce((a,b)=>a+b,0),cols=page.axis==='columns';
    const min=rows?(cols?.155:.126):(cols?.15:.19);
    // Invert divisions() with a scale of six. Preserve the same reading order and panel IDs.
    const values=extents.map(v=>Math.max(.001,v/total-min)),max=Math.max(...values);
    group.forEach((entry,i)=>entry.weight=Math.max(.18,6*values[i]/max));
    return page;
}
