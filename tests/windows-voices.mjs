// Run the Windows launcher logic against the actual nine packaged assets on Linux.
import {mkdtempSync,readFileSync as read,writeFileSync as write,rmSync,symlinkSync} from 'node:fs';
import {execFileSync as exec} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';

const tmp=mkdtempSync(join(tmpdir(),'verso-win-test-'));
try{
  const bin=join(tmp,'test');
  exec('gcc',['-O2','-Wall','-Werror','-fshort-wchar','-ffunction-sections','-Wl,--gc-sections',
    'tests/windows-voices.c','-lcrypto','-o',bin],{stdio:'inherit'});
  symlinkSync(resolve('Verso.exe'),join(tmp,'small.exe'));
  symlinkSync(resolve('Verso.html'),join(tmp,'small.html'));
  symlinkSync(resolve('Mit-Stimmen/Verso.exe'),join(tmp,'full.exe'));
  const win=read('Mit-Stimmen/Verso.exe');
  const html=win.subarray(-64-win.readUInt32LE(win.length-56),-64);
  write(join(tmp,'full.html'),html);
  let pos=0;
  for(const name of ['phonemes','wasm','dictionary','ort','engine','fr','frConfig','de','deConfig']){
    const tag='data-pack="'+name+'">';
    const start=html.indexOf(tag,pos);
    assert.ok(start>=0);
    pos=html.indexOf('</script>',start);
    assert.ok(pos>start);
    write(join(tmp,name),html.toString('ascii',start+tag.length,pos),'base64');
  }
  exec(bin,[],{cwd:tmp,stdio:'inherit'});
}finally{
  rmSync(tmp,{recursive:true,force:true});
}
