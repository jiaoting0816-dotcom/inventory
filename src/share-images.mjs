// Share only image chunks that are needed to render pixels, leaving source metadata behind.
export function shareImage(bytes, type) {
 const out=[];
 const tag=(i,n)=>String.fromCharCode(...bytes.subarray(i,i+n));
 const slice=(a,b)=>out.push(bytes.subarray(a,b));
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 let length=0;
 if(type==='image/png'&&bytes[0]===137&&tag(1,3)==='PNG'){
  slice(0,8);
  for(let i=8;i+12<=bytes.length;){
   const end=i+12+view.getUint32(i),kind=tag(i+4,4);
   if(end>bytes.length)return null;
   if(['IHDR','PLTE','tRNS','IDAT','IEND'].includes(kind))slice(i,end);
   i=end;
   if(kind==='IEND'){length=i;break}
  }
 }else if(type==='image/webp'&&tag(0,4)==='RIFF'&&tag(8,4)==='WEBP'){
  let pixels=false;
  for(let i=12;i+8<=bytes.length;){
   const size=view.getUint32(i+4,true),end=i+8+size+(size%2),kind=tag(i,4);
   if(end>bytes.length)return null;
   if(kind==='ANIM'||kind==='ANMF')return null;
   if(['VP8X','ALPH','VP8 ','VP8L'].includes(kind)){
    if(kind==='VP8X'){
     if(size!==10)return null;
     const chunk=bytes.slice(i,end);
     chunk[8]&=~(0x20|0x08|0x04);out.push(chunk);
    }else slice(i,end);
    if(['VP8 ','VP8L'].includes(kind))pixels=true;
   }
   i=end;
  }
  if(!pixels)return null;
  const head=bytes.slice(0,12),size=4+out.reduce((n,x)=>n+x.length,0);
  new DataView(head.buffer).setUint32(4,size,true);out.unshift(head);length=size+8;
 }else if(type==='image/jpeg'&&bytes[0]===255&&bytes[1]===216){
  slice(0,2);let entropy=false;
  for(let i=2;i<bytes.length;){
   const start=i;
   if(entropy){
    while(i<bytes.length&&bytes[i]!==255)i++;
    if(i+1>=bytes.length)return null;
    if(bytes[i+1]===0||bytes[i+1]>=208&&bytes[i+1]<=215){slice(start,i+2);i+=2;continue}
    slice(start,i);entropy=false;
   }
   if(bytes[i++]!==255)return null;
   while(bytes[i]===255)i++;
   const marker=bytes[i++];
   if(marker===217){out.push(Uint8Array.of(255,217));length=i;break}
   if(i+2>bytes.length)return null;
   const size=view.getUint16(i),end=i+size;
   if(size<2||end>bytes.length)return null;
   if(!(marker>=224&&marker<=239)&&marker!==254)slice(i-2,end);
   if(marker===218)entropy=true;
   i=end;
  }
 }
 if(!length)return null;
 const clean=new Uint8Array(out.reduce((n,x)=>n+x.length,0));let offset=0;
 for(const chunk of out){clean.set(chunk,offset);offset+=chunk.length}
 return clean;
}
