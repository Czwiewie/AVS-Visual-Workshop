// Coordinates are normalized to the trim rectangle, not to provider output pixels.
// Store a compact score per page. Derive the same vertices in planning, editing and replay.
export const AUTO_LAYOUT='director';
export const volumeLimit=128;
const clip=(v,min,max)=>Math.max(min,Math.min(max,v));
const number=(v,d=1)=>Number.isFinite(+v)?+v:d;
const weight=v=>clip(number(v),.18,6);
const slope=v=>clip(number(v,0),-1,1);
const text=(v,n)=>typeof v==='string'?Array.from(v.trim()).slice(0,n).join(''):'';
function list(v,max,label){
    if(!Array.isArray(v)||v.length<1||v.length>max||v.some(r=>!r||typeof r!=='object'||Array.isArray(r)))throw Error(label+'应有 1 至 '+max+' 项。');
    return v;
}
export function normalizePages(pages) {
    let total=0;
    const result=list(pages,32,'单卷页数').map((p,i)=>{
        const rows=list(p.rows,5,'第 '+(i+1)+' 页的分组');
        let count=0;
        const bands=rows.map((row,j)=>{
            const shots=list(row.shots,4,'第 '+(i+1)+' 页第 '+(j+1)+' 组的镜头');
            count+=shots.length;
            return {weight:weight(row.weight),tilt:slope(row.tilt),shots:shots.map(s=>({
                weight:weight(s.weight),tilt:slope(s.tilt),edge:['open','break','inset'].includes(s.edge)?s.edge:'frame'
            }))};
        });
        if(count>8)throw Error('第 '+(i+1)+' 页超过 8 格，请将密集段落分页。');
        total+=count;
        return {axis:p.axis==='columns'?'columns':'rows',purpose:text(p.purpose,120),turn:text(p.turn,120),
            mood:['fight','quiet','tension','comic','reveal'].includes(p.mood)?p.mood:'story',
            black:p.black===true,rows:bands};
    });
    if(total>volumeLimit)throw Error('本卷已超过 '+volumeLimit+' 格，请拆成两段正文。');
    return result;
}
function divisions(items,minimum){
    const total=items.reduce((x,c)=>x+c.weight,0),n=items.length;
    const extents=items.map(c=>minimum+(1-n*minimum)*c.weight/total);
    let edge=0;
    return [[0,0],...items.slice(0,-1).map((c,i)=>{
        edge+=extents[i];
        const a=c.tilt*Math.min(extents[i],extents[i+1])*.21;
        return [edge-a,edge+a];
    }),[1,1]];
}
const lerp=(pair,t)=>pair[0]+t*(pair[1]-pair[0]);
function boundaries(page,rtl) {
    const cols=page.axis==='columns';
    const bands=divisions(page.rows,cols?.155:.126),frames=[];
    page.rows.forEach((row,r)=>{
        const slots=divisions(row.shots,cols?.15:.19);
        const point=(x,i)=>{
            const y=lerp(bands[i],x);
            const [u,v]=cols?[y,x]:[x,y];
            return [rtl?1-u:u,v];
        };
        row.shots.forEach((s,j)=>{
            const a=slots[j],b=slots[j+1];
            const points=[point(a[0],r),point(b[0],r),point(b[1],r+1),point(a[1],r+1)];
            if(s.edge==='inset'&&j>0&&row.shots.length===2){
                // The previous shot owns the full band. Place this reaction in the exit corner.
                const prev=frames.at(-1);
                prev.points=[point(0,r),point(1,r),point(1,r+1),point(0,r+1)];
                const u=clip(1-(1-a[0])*.85,.49,.69);
                const pos=(x,y)=>point(x,r).map((v,k)=>v+(point(x,r+1)[k]-v)*y);
                frames.push({points:[pos(u,.4),pos(.975,.4),pos(.975,.96),pos(u,.96)],edge:'inset'});
                prev.holdCorner=true;
            }else frames.push({points,edge:s.edge==='inset'?'frame':s.edge});
        });
    });
    for(const f of frames){
        const xs=f.points.map(a=>a[0]),ys=f.points.map(a=>a[1]);
        const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
        if(w<.117||h<.094)throw Error('画格过窄，请调整组合后重新生成分镜。');
        f.cell=[x,y,w,h];
    }
    return frames;
}
export function directedSpec(pages,o){
    const sheetPlan=normalizePages(o.sheetPlan);
    if(sheetPlan.length!==pages)throw Error('漫画页数与排版记录不一致。');
    const readingDirection=o.readingDirection==='ltr'?'ltr':'rtl';
    const shapes=sheetPlan.map(p=>boundaries(p,readingDirection==='rtl'));
    const sheets=shapes.map(arr=>arr.map(f=>f.cell));
    let count=0;
    const offsets=sheets.map(row=>{const start=count;count+=row.length;return start;});
    if(o.panels&&o.panels.length!==count)throw Error('画格数量与分镜记录不一致，已保留原稿。');
    return {layout:AUTO_LAYOUT,sheetPlan,shapes,pages,sheets,cells:sheets[0],offsets,count,readingDirection,
        letterFlow:o.letterFlow==='horizontal'?'horizontal':'vertical',letteringStyle:o.letteringStyle==='subtitle'?'subtitle':'manga',ink:!!o.ink};
}
export function spanAt(spec,page){
    if(!Number.isInteger(page)||page<0||page>=spec.pages)throw Error('漫画页码越界。');
    const size=(spec.sheets?.[page]??spec.cells).length;
    const start=spec.offsets?.[page]??page*size;
    return {start,end:start+size,size};
}
export function locate(spec,index){
    if(!Number.isInteger(index)||index<0||index>=(spec.count??spec.pages*spec.cells.length))throw Error('画格编号超出分镜。');
    let page=0;
    if(!spec.offsets)return {page:Math.floor(index/spec.cells.length),slot:index%spec.cells.length};
    while(page+1<spec.offsets.length&&spec.offsets[page+1]<=index)page++;
    return {page,slot:index-spec.offsets[page]};
}
export function placeAt(spec,i){
    const {page,slot}=locate(spec,i);
    return '第 '+(page+1)+' 页第 '+(slot+1)+' 格';
}
export function trimShape(shape,frame,gap=15){
    const [x,y,w,h]=shape.cell;
    const points=shape.points.map(([u,v])=>[frame.x+(u-x)/w*frame.width,frame.y+(v-y)/h*frame.height]);
    const center=points.reduce((a,v)=>[a[0]+v[0]/4,a[1]+v[1]/4],[0,0]);
    const poly=points.map(([u,v])=>[u,shape.edge==='break'&&v<center[1]?Math.max(2,v-gap*.75):v]);
    const xs=points.map(p=>p[0]).sort((a,b)=>a-b),ys=points.map(p=>p[1]).sort((a,b)=>a-b);
    return {poly,safe:{x:xs[1]+2,y:ys[1]+2,width:xs[2]-xs[1]-4,height:ys[2]-ys[1]-4}};
}
export function insidePanel(hit,x,y){
    if(!hit.poly){const f=hit.frame;return x>=f.x&&x<=f.x+f.width&&y>=f.y&&y<=f.y+f.height;}
    let side=0;
    return hit.poly.every(([a,b],i)=>{
        const [c,d]=hit.poly[(i+1)%hit.poly.length],cross=(c-a)*(y-b)-(d-b)*(x-a);
        if(Math.abs(cross)<.01)return true;
        if(!side)side=Math.sign(cross);
        return side===Math.sign(cross);
    });
}

