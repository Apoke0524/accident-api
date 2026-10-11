import {deflateSync} from 'node:zlib';
// Trusted, bundled static TrueType only. Retain original glyph IDs so composite
// references and the precompiled Unicode map stay valid; omit unused outlines.
export function subsetReportFont(raw:Uint8Array,glyphIds:number[]){
 const view=new DataView(raw.buffer,raw.byteOffset,raw.byteLength),tables=new Map<string,Uint8Array>();
 for(let i=0;i<view.getUint16(4);i++){const at=12+i*16,tag=String.fromCharCode(...raw.subarray(at,at+4)),offset=view.getUint32(at+8),size=view.getUint32(at+12);tables.set(tag,raw.subarray(offset,offset+size));}
 const dv=(tag:string)=>{const b=tables.get(tag)!;return new DataView(b.buffer,b.byteOffset,b.byteLength);};
 const count=dv('maxp').getUint16(4),long=dv('head').getInt16(50)===1,loca=dv('loca'),glyf=tables.get('glyf')!,keep=new Set([0,...glyphIds]);
 const offset=(i:number)=>long?loca.getUint32(i*4):loca.getUint16(i*2)*2;
 for(const id of keep){if(id<0||id>=count)throw Error('Invalid bundled glyph');const from=offset(id),to=offset(id+1);if(to===from)continue;
  const glyph=new DataView(glyf.buffer,glyf.byteOffset+from,to-from);if(glyph.getInt16(0)>=0)continue;
  let at=10,flags=32;
  while(flags&32){flags=glyph.getUint16(at);keep.add(glyph.getUint16(at+2));at+=4+(flags&1?4:2)+(flags&8?2:flags&64?4:flags&128?8:0);}
 }
 const locations=new Uint8Array((count+1)*4),locationsView=new DataView(locations.buffer),outlines:Uint8Array[]=[];let outlineSize=0;
 for(let i=0;i<count;i++){locationsView.setUint32(i*4,outlineSize);if(keep.has(i)){const glyph=glyf.subarray(offset(i),offset(i+1)),padded=new Uint8Array((glyph.length+3)&~3);padded.set(glyph);outlines.push(padded);outlineSize+=padded.length;}}locationsView.setUint32(count*4,outlineSize);
 const joined=new Uint8Array(outlineSize);let at=0;for(const outline of outlines){joined.set(outline,at);at+=outline.length;}
 const head=tables.get('head')!.slice();new DataView(head.buffer).setInt16(50,1);head.fill(0,8,12);
 const post=new Uint8Array(32);new DataView(post.buffer).setUint32(0,0x00030000);
 const selected=new Map<string,Uint8Array>();for(const tag of ['head','hhea','hmtx','maxp','OS/2','cmap','name','cvt ','prep','fpgm','gasp'])if(tables.has(tag))selected.set(tag,tag==='head'?head:tables.get(tag)!);
 selected.set('post',post);selected.set('loca',locations);selected.set('glyf',joined);
 const entries=[...selected].sort(([a],[b])=>a.localeCompare(b)),n=entries.length,headerSize=12+n*16,size=entries.reduce((sum,[,b])=>sum+((b.length+3)&~3),headerSize),output=new Uint8Array(size),out=new DataView(output.buffer);
 const checksum=(b:Uint8Array)=>{let sum=0;for(let i=0;i<b.length;i+=4)sum=(sum+((b[i]||0)*16777216+(b[i+1]||0)*65536+(b[i+2]||0)*256+(b[i+3]||0)))>>>0;return sum;};
 out.setUint32(0,0x00010000);out.setUint16(4,n);const power=Math.floor(Math.log2(n));out.setUint16(6,16*2**power);out.setUint16(8,power);out.setUint16(10,n*16-16*2**power);
 let pointer=headerSize,headOffset=0;entries.forEach(([tag,b],i)=>{const row=12+i*16;for(let c=0;c<4;c++)output[row+c]=tag.charCodeAt(c);out.setUint32(row+4,checksum(b));out.setUint32(row+8,pointer);out.setUint32(row+12,b.length);output.set(b,pointer);if(tag==='head')headOffset=pointer;pointer+=(b.length+3)&~3;});
 out.setUint32(headOffset+8,(0xb1b0afba-checksum(output))>>>0);
 return {length:output.length,bytes:new Uint8Array(deflateSync(output))};
}
