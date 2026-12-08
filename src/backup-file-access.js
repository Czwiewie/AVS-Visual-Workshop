export const SERVER_BACKUP_LIMIT=64*1024*1024;
const CATALOG_KEY='avs-backup-locations-v1';
const PREFIX='AVS-Backup-';
const cleanName=value=>{
    const name=String(value??'');
    if(!/^AVS-Backup-[A-Za-z0-9._-]+\.json$/.test(name)||name.length>180)throw Error('备份文件名无效。');
    return name;
};
export function sameHostBackupPath(value,origin){
    let url;try{url=new URL(String(value),origin);}catch{throw Error('备份文件地址无效。');}
    if(url.origin!==origin||url.username||url.password||url.search||url.hash||!/^\/user\/files\/AVS-Backup-[A-Za-z0-9._-]+\.json$/.test(url.pathname))throw Error('这里只读取当前酒馆服务器中的AVS备份文件。');
    cleanName(url.pathname.split('/').at(-1));return url.pathname;
}
const base64=bytes=>{let text='';for(let i=0;i<bytes.length;i+=32768)text+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(text);};

export function createBackupFileAccess(host,{getRequestHeaders,fetcher=host.fetch?.bind(host),now=()=>Date.now(),uniqueId=()=>host.crypto?.randomUUID?.()??Math.random().toString(36).slice(2)}={}){
    let directory,disposed=false;const requests=new Set();
    const origin=()=>{const value=host.location?.origin;if(!value||!/^https?:\/\//.test(value))throw Error('当前页面没有可使用的酒馆服务器地址。');return value;};
    const headers=()=>{if(typeof getRequestHeaders!=='function')throw Error('当前宿主没有确认可用的文件接口，请使用本机文件下载。');return {...getRequestHeaders(),'Content-Type':'application/json'};};
    const capabilities=()=>({directory:typeof host.showDirectoryPicker==='function',server:typeof getRequestHeaders==='function'&&typeof fetcher==='function'&&/^https?:\/\//.test(host.location?.origin??''),directoryName:directory?.name??'',serverOrigin:host.location?.origin??''});
    function catalog(){try{const raw=JSON.parse(host.localStorage?.getItem(CATALOG_KEY)||'null');if(raw?.version===1&&Array.isArray(raw.files))return raw.files.filter(row=>typeof row?.path==='string').slice(-100);}catch{}return [];}
    function remember(row){const rows=catalog().filter(item=>item.path!==row.path);rows.push(row);try{host.localStorage?.setItem(CATALOG_KEY,JSON.stringify({version:1,files:rows.slice(-100)}));}catch{throw Error('服务器文件状态还没能记在本机，请保留文件地址：'+row.path);}}
    const hash=async blob=>{
        if(!host.crypto?.subtle)throw Error('当前页面不能核对备份文件指纹，请使用本机文件下载。');
        const result=await host.crypto.subtle.digest('SHA-256',await blob.arrayBuffer());return Array.from(new Uint8Array(result),value=>value.toString(16).padStart(2,'0')).join('');
    };
    async function request(path,options={}){
        if(disposed)throw Error('备份文件窗口已关闭。');
        const controller=new AbortController();requests.add(controller);const timer=host.setTimeout?.(()=>controller.abort(),120000);
        try{return await fetcher(new URL(path,origin()).href,{...options,credentials:'same-origin',redirect:'error',signal:controller.signal});}
        catch(error){throw Object.assign(Error(controller.signal.aborted?'文件操作已停止或超时，请检查服务器文件状态后再操作。':'暂时无法连接当前酒馆服务器，请使用本机下载。'),{fileSubmissionUnknown:options.method==='POST'&&path==='/api/files/upload',cause:error});}
        finally{if(timer!=null)host.clearTimeout?.(timer);requests.delete(controller);}
    }
    async function chooseDirectory(){
        if(!capabilities().directory)throw Error('这个浏览器不能直接选择目录，请使用本机文件下载。');
        try{directory=await host.showDirectoryPicker({id:'avs-backups',mode:'readwrite'});return {name:directory.name};}
        catch(error){if(error?.name==='AbortError')return null;throw Error('备份目录没有打开，请重新选择或使用本机下载。');}
    }
    async function ensureDirectoryPermission(){
        if(!directory)throw Error('请先选择备份目录。');
        if(directory.queryPermission&&await directory.queryPermission({mode:'readwrite'})!=='granted'&&(!directory.requestPermission||await directory.requestPermission({mode:'readwrite'})!=='granted'))throw Error('没有获得目录写入权限，请使用本机下载。');
    }
    const newName=()=>cleanName(PREFIX+new Date(now()).toISOString().replace(/[:]/g,'-')+'-'+String(uniqueId()).replace(/[^A-Za-z0-9_-]/g,'').slice(0,40)+'.json');
    async function saveDirectory(blob,{name=newName()}={}){
        if(disposed)throw Error('备份文件窗口已关闭。');await ensureDirectoryPermission();cleanName(name);
        try{await directory.getFileHandle(name,{create:false});throw Object.assign(Error('目录中已有同名备份，请重新保存为新文件。'),{existingBackup:true});}catch(error){if(error.existingBackup)throw error;if(error.name!=='NotFoundError')throw Error('无法检查备份目录，请重新选择。');}
        let writer;try{const handle=await directory.getFileHandle(name,{create:true});writer=await handle.createWritable();await writer.write(blob);await writer.close();return {name,bytes:blob.size,directoryName:directory.name};}
        catch(error){try{await writer?.abort?.();}catch{}throw Error('备份文件没有完整写入，请保留当前页面并使用本机下载。');}
    }
    async function listDirectory(){if(!directory)throw Error('请先选择备份目录。');const files=[];for await(const [name,handle]of directory.entries()){if(handle.kind==='file'&&/^AVS-Backup-[A-Za-z0-9._-]+\.json$/.test(name)){const file=await handle.getFile();files.push({name,bytes:file.size,date:file.lastModified});if(files.length>=2000)break;}}return files.sort((a,b)=>b.date-a.date);}
    async function readDirectory(name){if(!directory)throw Error('请先选择备份目录。');cleanName(name);const file=await (await directory.getFileHandle(name,{create:false})).getFile();return file;}
    async function saveServer(blob,{confirmed=false,kind='workshop',scope=''}={}){
        if(confirmed!==true)throw Error('先确认上传到当前酒馆服务器，才会发送备份。');
        if(!(blob instanceof Blob)||!blob.size||blob.size>SERVER_BACKUP_LIMIT)throw Error('服务器备份只支持64 MiB以内的文件；更大的备份请下载到本机或保存到所选目录。');
        const requestHeaders=headers(),name=newName(),path='/user/files/'+name,sha256=await hash(blob);
        const verification=await request('/api/files/verify',{method:'POST',headers:requestHeaders,body:JSON.stringify({urls:[path.slice(1)]})});
        if(!verification.ok)throw Error('当前宿主的文件接口没有通过检查（HTTP '+verification.status+'），本轮未上传。请使用本机文件。');
        const verified=await verification.json();if(verified[path.slice(1)]===true)throw Error('服务器中已有同名备份，本轮未覆盖。请重新保存新文件。');
        if(verified[path.slice(1)]!==false)throw Error('宿主没有返回有效的文件检查结果，本轮未上传。');
        const row={name,path,kind,scope,bytes:blob.size,sha256,date:now(),state:'unknown'};remember(row);
        let response;try{response=await request('/api/files/upload',{method:'POST',headers:requestHeaders,body:JSON.stringify({name,data:base64(new Uint8Array(await blob.arrayBuffer()))})});}
        catch(error){throw Object.assign(Error('上传结果还没有确认。请在服务器备份列表读取这份文件核对，不要立即重复上传。'+error.message),{fileSubmissionUnknown:true,path,cause:error});}
        if(!response.ok)throw Object.assign(Error('服务器没有确认备份保存成功（HTTP '+response.status+'）。请先读取文件核对，再决定是否重新上传。'),{fileSubmissionUnknown:true,path});
        const value=await response.json();if(sameHostBackupPath(value.path,origin())!==path)throw Object.assign(Error('服务器返回了另一份文件地址，请保留当前备份并核对。'),{fileSubmissionUnknown:true,path});
        remember({...row,state:'saved'});return {...row,state:'saved'};
    }
    async function readServer(value){
        const path=sameHostBackupPath(value,origin()),row=catalog().find(item=>item.path===path);
        const response=await request(path,{method:'GET',headers:{Accept:'application/json'}});if(!response.ok)throw Error('服务器备份没有读到（HTTP '+response.status+'）。本机资料没有改动。');
        const size=Number(response.headers?.get?.('content-length'));if(size>SERVER_BACKUP_LIMIT)throw Error('服务器文件超过64 MiB，请用本机文件读取。');
        let blob;
        if(response.body?.getReader){
            const reader=response.body.getReader(),chunks=[];let total=0;
            try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>SERVER_BACKUP_LIMIT){await reader.cancel();throw Error('服务器文件超过64 MiB。');}chunks.push(value);}}
            finally{reader.releaseLock();}
            blob=new Blob(chunks,{type:response.headers?.get?.('content-type')||'application/json'});
        }else blob=await response.blob();
        if(blob.size>SERVER_BACKUP_LIMIT)throw Error('服务器文件超过64 MiB。');
        if(row?.sha256&&await hash(blob)!==row.sha256)throw Error('服务器文件内容与上传时不同，已停止导入。请保留本机原备份核对。');
        if(row)remember({...row,state:'saved'});return blob;
    }
    return {capabilities,catalog,chooseDirectory,ensureDirectoryPermission,saveDirectory,listDirectory,readDirectory,saveServer,readServer,
        dispose(){disposed=true;for(const controller of requests)controller.abort();requests.clear();directory=undefined;}};
}
