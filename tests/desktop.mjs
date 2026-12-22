import {mkdtempSync,readFileSync as read,writeFileSync as write,renameSync,rmSync,copyFileSync,chmodSync} from 'node:fs';
import {execFileSync as exec} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const tmp=mkdtempSync(join(tmpdir(),'verso-desktop-'));
const run=(file,args,opts={})=>exec(file,args,{stdio:['ignore','pipe','inherit'],...opts});
// wrestool may pad the exported ICO after the last image.
const icon=read('assets/Verso.ico');
const readIcon=path=>run('wrestool',['-x','-t','14',path]).subarray(0,icon.length);
const html=read('Verso.html');
const desktop=html.toString().match(/const desktopAssets=([\s\S]+?)(?=const installed=)/)[0];
const desktopFile=new Function(desktop+'\nreturn desktopFile;')();
const env={...process.env,XDG_DATA_HOME:join(tmp,'data'),PATH:tmp+':'+process.env.PATH};
delete env.DISPLAY;
delete env.WAYLAND_DISPLAY;
try{
  // Capture the exact path handed to the browser without opening a GUI.
  write(join(tmp,'xdg-open'),'#!/bin/sh\nprintf "%s" "$1"\n',{mode:0o755});
  const app=join(tmp,'Verso.AppImage');
  copyFileSync('Verso.AppImage',app);
  const local=run(app,[],{env,encoding:'utf8'});
  assert.equal(local,join(tmp,'data/verso/motli-de-fr-1.html'));
  assert.deepEqual(read(local),html);
  const moved=join(tmp,'Vokabeln für unterwegs.AppImage');
  renameSync(app,moved);
  assert.equal(run(moved,[],{env,encoding:'utf8'}),local);
  assert.deepEqual(read(local),html);
  console.log('Linux launcher opens the same collection after a move');
  const cases=[html,Buffer.concat([html,Buffer.alloc(4*1024*1024,32)])];
  for(const payload of cases){
    const linux=desktopFile('linux','demo',new Blob([payload]));
    write(app,Buffer.from(await linux.arrayBuffer()));
    chmodSync(app,0o755);
    const offset=run(app,['--appimage-offset'],{encoding:'utf8'}).trim();
    const extract=name=>run('unsquashfs',['-offset',offset,'-cat',app,name],{maxBuffer:10*1024*1024});
    assert.deepEqual(extract('Verso.html'),payload);
    assert.deepEqual(extract('.DirIcon'),read('assets/verso.png'));
    const path=run(app,[],{env,encoding:'utf8'});
    assert.equal(path,join(tmp,'data/verso/demo.html'));
    assert.deepEqual(read(path),payload);
    const exe=Buffer.from(await desktopFile('win','demo',new Blob([payload])).arrayBuffer());
    const length=exe.readUInt32LE(exe.length-56);
    assert.equal(length,payload.length);
    assert.deepEqual(exe.subarray(-64-length,-64),payload);
    assert.equal(exe.subarray(-52,-48).toString(),'demo');
    write(join(tmp,'Verso.exe'),exe);
    assert.deepEqual(readIcon(join(tmp,'Verso.exe')),icon);
  }
  assert.deepEqual(readIcon('Verso.exe'),icon);
  assert.deepEqual(read('Verso.exe').subarray(-html.length-64,-64),html);
  console.log('HTML and embedded icons verified for Windows and Linux including multi-block exports');
}finally{
  rmSync(tmp,{recursive:true,force:true});
}
