import {mkdtempSync,readFileSync as read,writeFileSync as write,rmSync,statSync,existsSync} from 'node:fs';
import {execFileSync as exec} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';

const tmp=mkdtempSync(join(tmpdir(),'verso-offline-test-'));
const env={...process.env,PATH:tmp+':'+process.env.PATH,XDG_DATA_HOME:tmp,DISPLAY:':fixture',TESTDIR:tmp};
const cache=join(tmp,'verso/piper-v1');
const launch=(vars,args=[])=>exec(resolve('Verso.AppImage'),args,{env:{...env,...vars},encoding:'utf8',stdio:['ignore','pipe','inherit']}).trim();
const tool=(name,text)=>write(join(tmp,name),'#!/bin/sh\nset -eu\n'+text,{mode:0o755});
try{
  tool('xdg-open','printf "%s" "$1"');
  tool('zenity',`case "$1" in
    --question) exit "$CHOICE" ;;
    --progress) cat > "$TESTDIR/progress" ;;
    --warning) echo "$@" > "$TESTDIR/warning";;
    *) exit 2 ;;
  esac`);
  // Fixtures model file layout and transaction sizes only, never actual speech.
  tool('curl',`for url in "$@"; do :; done
    echo "$url" >> "$TESTDIR/log"
    case "$url" in
    *piper_phonemize.js) echo 'var createPiperPhonemize'; head -c 100000 /dev/zero ;;
    *piper_phonemize.wasm) [ "$FAIL" != yes ] || exit 6; printf '\\000asm'; head -c 600000 /dev/zero ;;
    *piper_phonemize.data) head -c 17000000 /dev/zero ;;
    *ort.wasm.min.js) head -c 20000 /dev/zero ;;
    *ort-wasm-simd.wasm) printf '\\000asm'; head -c 5000000 /dev/zero ;;
    *.json) printf '{'; head -c 4000 /dev/zero ;;
    *.onnx*) head -c 63201294 /dev/zero ;;
    *) exit 1 ;;
    esac`);
  const page=launch({CHOICE:'1'});
  assert(!existsSync(join(tmp,'log')));
  assert.deepEqual(read(page),read('Verso.html'));
  console.log('No request without consent');
  launch({CHOICE:'0',FAIL:'yes'},['--voices']);
  assert.match(read(join(tmp,'warning'),'utf8'),/Datei 2 von 9.*Code 6/s);
  assert(existsSync(join(cache,'phonemes')));
  assert(!existsSync(join(cache,'wasm')));
  assert.deepEqual(read(page),read('Verso.html'));
  console.log('Failed request keeps partial download and launches original app');
  launch({CHOICE:'0',FAIL:'no'});
  const calls=read(join(tmp,'log'),'utf8');
  assert.equal(calls.match(/piper_phonemize.js/g).length,1);
  assert.equal(statSync(join(cache,'fr')).size,63201294);
  assert(statSync(page).size>196000000);
  const output=read(page);
  assert.equal(output.subarray(0,output.indexOf('<script id="app">')).toString('latin1').split('type="application/octet-stream" data-pack="').length-1,9);
  assert(output.includes(read('Verso.html').subarray(-1000)));
  const index=output.indexOf('data-pack="phonemes">')+'data-pack="phonemes">'.length;
  const bytes=Buffer.from(output.subarray(index,output.indexOf('</script>',index)).toString(),'base64');
  assert.deepEqual(bytes,read(join(cache,'phonemes')));
  console.log('Automatic resume and insertion of all 9 binary fixtures verified');
  launch({CHOICE:'1',FAIL:'yes'});
  assert.equal(read(join(tmp,'log'),'utf8'),calls);
  console.log('Restart with completed setup needs no downloads');
}finally{rmSync(tmp,{recursive:true,force:true});}
