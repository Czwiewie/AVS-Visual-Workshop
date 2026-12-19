import {screenInk} from './print.js';
import {trimShape} from './geometry.js';
import {paintMangaLetters,mangaMarginLetters} from '../manga-lettering.js';

function outline(ctx,poly){
    ctx.beginPath();ctx.moveTo(...poly[0]);
    for(let i=1;i<poly.length;i++)ctx.lineTo(...poly[i]);
    ctx.closePath();
}
function proof(host,ctx,image,art,ink) {
    const {x,y,width,height}=art;
    if(!ink){ctx.drawImage(image,x,y,width,height);return;}
    // putImageData ignores the canvas clip. Print into an isolated plate, then clip the plate.
    const canvas=host.document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(width));canvas.height=Math.max(1,Math.round(height));
    const plate=canvas.getContext('2d',{alpha:false});
    if(!plate)throw Error('无法创建印刷画布。');
    plate.fillStyle='#fff';plate.fillRect(0,0,canvas.width,canvas.height);
    plate.drawImage(image,0,0,canvas.width,canvas.height);
    const data=plate.getImageData(0,0,canvas.width,canvas.height);
    screenInk(data.data,data.width,data.height,Math.round(x),Math.round(y),ink==='native');
    plate.putImageData(data,0,0);
    ctx.drawImage(canvas,x,y,width,height);
    canvas.width=canvas.height=1;
}
const stages={setup:'铺垫',drive:'运动',contact:'接触',release:'余势',reaction:'反应',pause:'停顿',reveal:'揭示'};
function rough(ctx,frame,panel,n){
    const {x,y,width:w,height:h}=frame;
    const subject=panel.direction;
    const lines=[String(n).padStart(2,'0')+'   '+(panel.imageId?'未找到原图':stages[subject?.stage]||'分镜'),
        panel.beat,subject?.framing||panel.scene?.shot?.framing,
        panel.scene?.characters?.map(r=>r.label||r.archiveId).filter(Boolean).join('、'),
        panel.letters?.filter(l=>l.text).map(l=>l.text).join('　')||panel.scene?.sourceQuote].filter(Boolean);
    const size=Math.max(17,Math.min(36,Math.floor(w/8),Math.floor(h/5)));
    ctx.textBaseline='middle';ctx.textAlign='left';
    let v=y+size*.9;
    for(const [k,line] of lines.entries()){
        if(v+size*.75>y+h)break;
        const s=k===1?size:size*.79;
        ctx.font=(k===1?'700 ':'500 ')+s+'px sans-serif';
        ctx.fillStyle=k===0?'#a13d2b':k===1?'#161922':'#485260';
        const chars=Array.from(String(line).replace(/\s+/gu,' '));
        const len=Math.max(4,Math.floor((w-size)/s));
        ctx.fillText(chars.slice(0,len).join('')+(chars.length>len?'…':''),x+size*.5,v,w-size);
        v+=size*1.4;
    }
}
export function paintFrame(host,ctx,frame,shape,spec,panel,image,n,layout){
    const {poly,safe}=trimShape(shape,frame);
    const balloons=spec.letteringStyle==='manga';
    const letters=balloons?panel.letters:(panel.letters??[]).map(e=>({...e,style:'subtitle',flow:'horizontal'}));
    const box={...safe};
    if(shape.holdCorner){
        // The exit-side reaction covers the bottom corner. Reserve the opposite half for text.
        if(spec.readingDirection==='rtl')box.x+=safe.width*.54;
        box.width=safe.width*.46;
    }
    let rows=[],art=frame;
    ctx.save();
    try{
        outline(ctx,poly);ctx.clip();
        ctx.fillStyle=image?'white':n%2?'#f9f8f4':'#ecece9';ctx.fill();
        if(image){
            if(letters?.some(e=>e.text?.trim())){
                const options={...spec,plainSubtitle:!balloons,characters:panel.scene.characters};
                if(shape.holdCorner&&!letters.some(l=>l.position)){
                    // Reserve a real paper band above the inset. All text stays inside the wide edge.
                    const margin=mangaMarginLetters(ctx,safe,letters,options);
                    const h=safe.height-margin.height;
                    const scale=Math.min(safe.width/image.naturalWidth,h/image.naturalHeight);
                    const width=image.naturalWidth*scale,height=image.naturalHeight*scale;
                    art={x:safe.x+(safe.width-width)/2,y:safe.y+margin.height+(h-height)/2,width,height};
                    rows=margin.rows;
                }else{
                    const placed=layout(ctx,safe,image,letters,panel.letterAreas,options);
                    rows=placed.rows;art=placed.art;
                }
            }else{
                const factor=Math.min(frame.width/image.naturalWidth,frame.height/image.naturalHeight);
                const width=image.naturalWidth*factor,height=image.naturalHeight*factor;
                if(Math.min(width/frame.width,height/frame.height)<.91){
                    art={x:frame.x+(frame.width-width)/2,y:frame.y+(frame.height-height)/2,width,height};
                }else{
                    const scale=Math.max(frame.width/image.naturalWidth,frame.height/image.naturalHeight);
                    const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
                    art={x:frame.x+(frame.width-w)/2,y:frame.y+(frame.height-h)/2,width:w,height:h};
                }
            }
            proof(host,ctx,image,art,spec.ink&&panel.generation?.naiEdition?.ink?'native':spec.ink);
            paintMangaLetters(ctx,rows);
        }else rough(ctx,shape.holdCorner?box:safe,panel,n);
    }finally{ctx.restore();}
    if(shape.edge!=='open'){
        ctx.save();outline(ctx,poly);ctx.strokeStyle='#131414';ctx.lineJoin='round';ctx.lineWidth=shape.edge==='inset'?6:3.5;ctx.stroke();ctx.restore();
    }
    return {poly,frame,art,rows,panelId:panel.id};
}

