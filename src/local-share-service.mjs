import {createServer} from 'node:http';
import {createHash,randomUUID,timingSafeEqual} from 'node:crypto';
import {readFile,writeFile,rename,unlink} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {inflateSync} from 'node:zlib';
import {inspectLocalSharePng,localShareAttachmentName,LOCAL_SHARE_LIMITS} from './local-share-attachments.js';

const TEXT_LIMIT=48*1024;
const POST_LIMIT=TEXT_LIMIT+Math.ceil(LOCAL_SHARE_LIMITS.total/3)*4+LOCAL_SHARE_LIMITS.count*4;
const CATALOGUE_LIMIT=64*1024*1024;
const fail=(status,message)=>Object.assign(Error(message),{status});
const headerEqual=(left,right)=>{
    const a=Buffer.from(left),b=Buffer.from(right);
    return a.length===b.length&&timingSafeEqual(a,b);
};

async function body(req,limit=TEXT_LIMIT){
    if(req.headers['content-type']?.split(';')[0]!=='application/json')throw fail(415,'仅接受 JSON。');
    if(Number(req.headers['content-length'])>limit)throw fail(413,'内容过大。');
    const chunks=[];
    let size=0;
    for await(const chunk of req.iterator({destroyOnReturn:false})){
        size+=chunk.length;
        if(size>limit){
            req.resume();
            throw fail(413,'内容过大。');
        }
        chunks.push(chunk);
    }
    try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}
    catch{throw fail(400,'JSON 格式无效。');}
}

function verifiedAttachment(raw){
    if(!raw||raw.mime!=='image/png'||typeof raw.data!=='string'||!raw.data.length
        ||raw.data.length>Math.ceil(LOCAL_SHARE_LIMITS.bytes/3)*4||typeof raw.sha256!=='string'||!/^[0-9a-f]{64}$/.test(raw.sha256))
        throw fail(400,'例图须为有效 PNG，每张最多 2 MiB，并提供 SHA-256。');
    const image=Buffer.from(raw.data,'base64');
    if(image.length>LOCAL_SHARE_LIMITS.bytes||image.toString('base64')!==raw.data)
        throw fail(400,'例图字节或编码无效。');
    if(createHash('sha256').update(image).digest('hex')!==raw.sha256)throw fail(400,'例图 SHA-256 不一致。');
    let info,name;
    try{
        name=localShareAttachmentName(raw.name);
        info=inspectLocalSharePng(image);
    }catch(error){throw fail(400,error.message);}
    if(raw.width!==info.width||raw.height!==info.height)throw fail(400,'例图尺寸与实际 PNG 不符。');
    const compressed=Buffer.concat(info.compressed),length=info.rowBytes*info.height;
    try{
        const {buffer:raster,engine}=inflateSync(compressed,{maxOutputLength:length,info:true});
        if(raster.length!==length||engine.bytesWritten!==compressed.length)throw Error();
        for(let row=0;row<raster.length;row+=info.rowBytes)if(raster[row]>4)throw Error();
    }catch{throw fail(400,'例图像素无法完整解码。');}
    return {name,mime:'image/png',sha256:raw.sha256,data:raw.data,bytes:image.length,width:info.width,height:info.height};
}

function attachments(raw){
    if(!Array.isArray(raw)||raw.length>LOCAL_SHARE_LIMITS.count)throw fail(400,'每帖最多 6 张例图。');
    const images=[],seen=new Set();
    let bytes=0;
    for(const item of raw){
        const image=verifiedAttachment(item);
        if(seen.has(image.sha256))throw fail(400,'同一帖子不能重复加入相同例图。');
        bytes+=image.bytes;
        if(bytes>LOCAL_SHARE_LIMITS.total)throw fail(413,'一帖例图总量不能超过 8 MiB。');
        seen.add(image.sha256);images.push(image);
    }
    return images;
}

function payload(raw){
    if(!raw||typeof raw.title!=='string'||typeof raw.text!=='string'||!raw.title.trim()||!raw.text.trim()
        ||raw.title.length>120||raw.text.length>8000||typeof raw.spoiler!=='boolean'
        ||!Array.isArray(raw.tags)||raw.tags.length>12||raw.tags.some(tag=>typeof tag!=='string'||tag.length>32))
        throw fail(400,'请填写标题、正文及有效标签。');
    const input={title:raw.title.trim(),text:raw.text.trim(),spoiler:raw.spoiler,
        tags:[...new Set(raw.tags.map(tag=>tag.trim()).filter(Boolean))]};
    if(Object.hasOwn(raw,'versionNote')){
        if(typeof raw.versionNote!=='string'||raw.versionNote.length>LOCAL_SHARE_LIMITS.note)
            throw fail(400,'版本说明最多 500 字符。');
        input.versionNote=raw.versionNote.trim();
    }
    if(Object.hasOwn(raw,'attachments'))input.attachments=attachments(raw.attachments);
    return input;
}

function postVisible(params,account){
    const normalized=key=>(params.get(key)??'').slice(0,500).toLocaleLowerCase();
    const separate=key=>new Set(normalized(key).split(/[,，、]/).map(item=>item.trim()).filter(Boolean));
    const query=normalized('q').trim(),authors=separate('blockedAuthors'),tags=separate('blockedTags');
    return row=>(!row.spoiler||params.get('spoilers')==='1')
        &&(params.get('favorites')!=='1'||row.favorites.includes(account.id))
        &&!authors.has(row.author.toLocaleLowerCase())&&!row.tags.some(tag=>tags.has(tag.toLocaleLowerCase()))
        &&(!query||[row.title,row.author,...row.tags].join(' ').toLocaleLowerCase().includes(query));
}

function projectPost(row,account,includeBytes=false){
    const {id,author,title,text,tags,spoiler,revision,updatedAt}=row;
    const images=(row.attachments??[]).map(({name,mime,sha256,bytes,width,height,data})=>
        ({name,mime,sha256,bytes,width,height,...(includeBytes&&{data})}));
    return {id,author,title,text,tags,spoiler,revision,updatedAt,versionNote:row.versionNote??'',
        attachments:images,canEdit:author===account.id,favorite:row.favorites.includes(account.id)};
}

function catalogueLimit(rows){
    const bytes=rows.reduce((total,row)=>total+(row.attachments??[]).reduce((sum,image)=>sum+image.bytes,0),0);
    if(bytes>CATALOGUE_LIMIT)throw fail(409,'本机目录例图总量不能超过 64 MiB。请先从已有帖子移除不再使用的例图。');
}

function mustEdit(row,account,match){
    if(!row)throw fail(404,'未找到条目。');
    if(row.author!==account.id)throw fail(403,'只有发布者可以修改或删除。');
    if(match!=='"'+row.revision+'"')throw fail(412,'版本已变化，请重新读取后操作。');
}

export async function startLocalShare({origins,accounts,file,port=39387}){
    if(!Array.isArray(origins)||!origins.length||origins.some(origin=>{
        try{const url=new URL(origin);return url.origin!==origin||!['http:','https:'].includes(url.protocol);}
        catch{return true;}
    }))throw Error('请填写酒馆页面的精确来源地址。');
    if(!Array.isArray(accounts)||accounts.length<1||accounts.length>40
        ||accounts.some(row=>typeof row?.id!=='string'||!/^[\w-]{1,40}$/.test(row.id)||typeof row.token!=='string'||row.token.length<32||row.token.length>200||!/^[\x21-\x7e]+$/.test(row.token))
        ||new Set(accounts.map(row=>row.id)).size!==accounts.length||new Set(accounts.map(row=>row.token)).size!==accounts.length)
        throw Error('账号编号和至少 32 字符的各自口令必须唯一。');
    const allowed=new Set(origins);
    const lock=file+'.lock';
    await writeFile(lock,String(process.pid),{flag:'wx',mode:0o600});
    let rows=[];
    try{
        try{
            const saved=JSON.parse(await readFile(file,'utf8'));
            if(!Array.isArray(saved))throw Error('格式无效');
            rows=saved.map(row=>Object.hasOwn(row,'attachments')?{...row,attachments:attachments(row.attachments)}:row);
            catalogueLimit(rows);
        }
        catch(error){if(error.code!=='ENOENT')throw error;}
    }catch(error){await unlink(lock);throw error;}
    let chain=Promise.resolve();
    function transaction(change){
        const next=chain.then(async()=>{
            const draft=structuredClone(rows),result=change(draft),temp=file+'.'+randomUUID()+'.tmp';
            catalogueLimit(draft);
            try{await writeFile(temp,JSON.stringify(draft),{mode:0o600,flag:'wx'});await rename(temp,file);}
            finally{await unlink(temp).catch(()=>{});}
            rows=draft;
            return result;
        });
        chain=next.catch(()=>{});
        return next;
    }
    const server=createServer(async(req,res)=>{
        const respond=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
        try{
            if(req.headers.host!=='127.0.0.1:'+server.address().port)throw fail(403,'服务只接受本机地址。');
            const origin=req.headers.origin;
            if(origin&&!allowed.has(origin))throw fail(403,'来源不在允许名单内。');
            if(origin){res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');}
            if(req.method==='OPTIONS'){
                if(!origin)throw fail(403,'缺少浏览器来源。');
                res.writeHead(204,{'Access-Control-Allow-Methods':'GET, POST, PATCH, DELETE, PUT','Access-Control-Allow-Headers':'Authorization, Content-Type, If-Match'});res.end();return;
            }
            const token=req.headers.authorization?.match(/^Bearer ([\x21-\x7e]{32,200})$/)?.[1];
            const account=token&&accounts.find(row=>headerEqual(token,row.token));
            if(!account)throw fail(401,'请使用本地服务口令。');
            const url=new URL(req.url,'http://127.0.0.1');
            if(url.pathname==='/v1/posts'&&req.method==='GET'){
                const offset=Number(url.searchParams.get('offset')??0);
                if(!Number.isSafeInteger(offset)||offset<0||offset>1000)throw fail(400,'页码无效。');
                const page=rows.filter(postVisible(url.searchParams,account));
                respond(200,{version:1,actor:account.id,rows:page.slice(offset,offset+20).map(row=>projectPost(row,account)),next:page.length>offset+20?offset+20:null});return;
            }
            if(url.pathname==='/v1/posts'&&req.method==='POST'){
                const input=payload(await body(req,POST_LIMIT));
                const row=await transaction(draft=>{
                    if(draft.length>=1000)throw fail(409,'本机目录已满。');
                    const item={...input,id:randomUUID(),author:account.id,revision:1,updatedAt:Date.now(),favorites:[]};
                    draft.unshift(item);return item;
                });
                respond(201,projectPost(row,account));return;
            }
            const match=/^\/v1\/posts\/([0-9a-f-]{36})(\/favorite)?$/.exec(url.pathname);
            if(!match)throw fail(404,'未找到条目。');
            const [,id,favorite]=match;
            const method=req.method;
            if(!favorite&&method==='GET'){
                const row=rows.find(item=>item.id===id);
                if(!row||!postVisible(url.searchParams,account)(row))throw fail(404,'未找到可读取的条目。');
                respond(200,projectPost(row,account,true));return;
            }
            if(favorite?method!=='PUT':!['PATCH','DELETE'].includes(method))throw fail(405,'方法不可用。');
            if(!favorite)mustEdit(rows.find(item=>item.id===id),account,req.headers['if-match']);
            const input=method==='DELETE'?null:favorite?await body(req):payload(await body(req,POST_LIMIT));
            const result=await transaction(draft=>{
                const index=draft.findIndex(row=>row.id===id);
                if(index<0)throw fail(404,'未找到条目。');
                const row=draft[index];
                if(favorite){
                    if(typeof input?.favorite!=='boolean')throw fail(400,'收藏状态无效。');
                    row.favorites=row.favorites.filter(id=>id!==account.id);
                    if(input.favorite)row.favorites.push(account.id);
                    return projectPost(row,account);
                }
                mustEdit(row,account,req.headers['if-match']);
                if(method==='DELETE'){draft.splice(index,1);return {id,deleted:true};}
                Object.assign(row,input,{revision:row.revision+1,updatedAt:Date.now()});
                return projectPost(row,account);
            });
            respond(200,result);
        }catch(error){
            if(!res.headersSent)respond(error.status??500,{error:error.status?error.message:'本机共享读写失败。'});
        }
    });
    server.requestTimeout=15000;
    try{await new Promise((ok,no)=>{server.once('error',no);server.listen(port,'127.0.0.1',ok);});}
    catch(error){await unlink(lock);throw error;}
    let closing;
    return {url:'http://127.0.0.1:'+server.address().port,close:()=>closing??=new Promise((ok,no)=>server.close(error=>error?no(error):ok())).then(()=>chain).finally(()=>unlink(lock))};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
    if(!process.argv[2])throw Error('用法: node src/local-share-service.mjs /path/to/local-config.json');
    const config=JSON.parse(await readFile(process.argv[2],'utf8'));
    if(typeof config.file!=='string'||!config.file||resolve(config.file)===resolve(process.argv[2]))throw Error('请为目录数据指定独立文件。');
    const service=await startLocalShare(config);
    console.log(service.url);
    for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>void service.close());
}
