const codes=Uint32Array.from({length:256},(_,n)=>{
    for(let j=0;j<8;j++)n=(n>>>1)^((n&1)?0xedb88320:0);
    return n>>>0;
});
export async function checksum(blob){
    let crc=0xffffffff;
    for(let i=0;i<blob.size;i+=1048576){
        const buf=new Uint8Array(await blob.slice(i,i+1048576).arrayBuffer());
        for(let j=0;j<buf.length;j++)crc=codes[(crc^buf[j])&255]^(crc>>>8);
    }
    return (crc^0xffffffff)>>>0;
}
const bytes=(...values)=>{
    const data=new Uint8Array(values.reduce((a,v)=>a+(Array.isArray(v)?4:2),0));
    const view=new DataView(data.buffer);
    let i=0;
    for(const v of values){
        if(Array.isArray(v)){view.setUint32(i,v[0],true);i+=4;}
        else{view.setUint16(i,v,true);i+=2;}
    }
    return data;
};
// Single-volume ZIP, UTF-8 names, STORE method. Reuse original image Blobs
// directly. CRC is computed in chunks. No network or downloaded dependencies.
export async function pack(files){
    const blocks=[],index=[];
    let offset=0,central=0;
    for(const [filename,file,crc] of files){
        const name=new TextEncoder().encode(filename);
        if(!/^[a-zA-Z0-9_.-]+$/.test(filename)||file.size+offset>0x7fffffff)throw Error('单卷文件过大或名称无效。');
        const code=crc??await checksum(file);
        const info=[20,2048,0,0,33,[code],[file.size],[file.size],name.length,0];
        const header=bytes([0x04034b50],...info);
        const entry=bytes([0x02014b50],20,...info,0,0,0,[0],[offset]);
        blocks.push(header,name,file);index.push(entry,name);
        central+=entry.length+name.length;
        offset+=header.length+name.length+file.size;
    }
    const n=files.length;
    return new Blob([...blocks,...index,bytes([0x06054b50],0,0,n,n,[central],[offset],0)],{type:'application/zip'});
}
