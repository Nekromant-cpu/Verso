// Both launchers are compiled from the sources in native/. The only
// variable part of a desktop export is the ordinary standalone HTML.
const desktopAssets={win:'@@WIN@@',linux:'@@LINUX@@',icon:'@@PNG@@'};
const unpackAsset=name=>Uint8Array.from(atob(desktopAssets[name]),c=>c.charCodeAt(0));
function desktopFile(platform,uid,content){
  const html=content instanceof Blob?content:new Blob([content],{type:'text/html;charset=utf-8'});
  if(platform==='html')return html;
  if(!/^[a-zA-Z0-9_-]{1,51}$/.test(uid)||html.size>536870912)throw Error('Ungültiges Desktop-Paket');
  const enc=new TextEncoder();
  const header=new Uint8Array(64);
  header.set(enc.encode('VERSO001'));
  new DataView(header.buffer).setUint32(8,html.size,true);
  header.set(enc.encode(uid),12);
  if(platform==='win')return new Blob([unpackAsset('win'),html,header],{type:'application/vnd.microsoft.portable-executable'});
  if(platform!=='linux')throw Error('Unbekanntes Format');
  const icon=unpackAsset('icon');
  const entries=[
    ['verso.info',header],
    ['Verso.html',html],
    ['verso.desktop',enc.encode('[Desktop Entry]\nType=Application\nName=Verso\nIcon=verso\nExec=AppRun\nCategories=Education;Languages;\nTerminal=false\n')],
    ['AppRun',enc.encode('#!/bin/sh\nexec xdg-open "$(dirname "$0")/Verso.html"\n')],
    ['verso.png',icon],
    ['.DirIcon',icon]
  ];
  return new Blob([unpackAsset('linux'),...appDir(entries)],{type:'application/vnd.appimage'});
}

// A single-directory SquashFS 4.0 image with uncompressed files and no
// fragments. The fixed layout keeps AppImage export entirely browser-local.
function appDir(entries){
  const block=1048576;
  const stamp=1704067200;
  function fields(capacity){
    const view=new DataView(new ArrayBuffer(capacity));
    let offset=0;
    return {
      get size(){return offset;},
      u16(...values){for(const v of values){view.setUint16(offset,v,true);offset+=2;}},
      u32(...values){for(const v of values){view.setUint32(offset,v,true);offset+=4;}},
      u64(...values){for(const v of values)this.u32(v,v===-1?-1:0);},
      bytes(data){new Uint8Array(view.buffer,offset,data.length).set(data);offset+=data.length;},
      data(){return new Uint8Array(view.buffer,0,offset);},
      metadata(){const head=fields(2);head.u16(0x8000|offset);return [head.data(),this.data()];}
    };
  }
  const header=fields(96),inodes=fields(8192),directory=fields(8192);
  const files=[];
  let position=96;
  const nodes=entries.map(([name,data],i)=>{
    const start=position;
    const length=data.size??data.length;
    const off=inodes.size,number=i+1;
    inodes.u16(2,name==='AppRun'?0o755:0o644,0,0);
    inodes.u32(stamp,number,start,0xffffffff,0,length);
    for(let n=0;n<length;n+=block)inodes.u32(0x1000000 | Math.min(length-n,block));
    position+=length;files.push(data);
    return {name,off,number};
  });
  directory.u32(nodes.length-1,0,1);
  nodes.sort((a,b)=>a.name<b.name?-1:1);
  for(const node of nodes){
    const bytes=new TextEncoder().encode(node.name);
    directory.u16(node.off,node.number-1,2,bytes.length-1);
    directory.bytes(bytes);
  }
  const root=inodes.size;
  inodes.u16(1,0o755,0,0);
  inodes.u32(stamp,nodes.length+1,0,2);
  inodes.u16(directory.size+3,0);
  inodes.u32(nodes.length+2);
  const dirStart=position+2+inodes.size;
  const idsStart=dirStart+2+directory.size;
  const ids=fields(4),index=fields(8);
  ids.u32(0);index.u64(idsStart);
  header.u32(0x73717368,nodes.length+1,stamp,block,0);
  header.u16(1,20,0x213,1,4,0);
  header.u64(root,idsStart+14,idsStart+6,-1,position,dirStart,idsStart,-1);
  return [header.data(),...files,...inodes.metadata(),...directory.metadata(),...ids.metadata(),index.data()];
}
