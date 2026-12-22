import {mkdtempSync,readFileSync,rmSync,writeFileSync,mkdirSync,appendFileSync,existsSync} from 'node:fs';
import {spawn,execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const temp=mkdtempSync(join(tmpdir(),'verso-test-'));
const offline=process.argv.includes('--offline');
const profile=join(temp,'profile');
mkdirSync(profile);
writeFileSync(join(profile,'user.js'),[
  'user_pref("browser.dom.window.dump.enabled",true);',
  'user_pref("browser.shell.checkDefaultBrowser",false);',
  'user_pref("browser.startup.homepage_override.mstone","ignore");',
  'user_pref("dom.allow_scripts_to_close_windows",true);',
  'user_pref("browser.startup.page",0);'
].join('\n'));
function offlinePage(){
  const env={...process.env,HOME:temp,XDG_DATA_HOME:join(temp,'data'),PATH:temp+':'+process.env.PATH,DISPLAY:':fixture'};
  writeFileSync(join(temp,'xdg-open'),'#!/bin/sh\nprintf "%s" "$1"\n',{mode:0o755});
  for(const name of ['curl','zenity']){
    writeFileSync(join(temp,name),'#!/bin/sh\ntouch "$HOME/unwanted"\nexit 1\n',{mode:0o755});
  }
  const path=execFileSync(resolve('Mit-Stimmen/Verso.AppImage'),[],{env,encoding:'utf8',stdio:['ignore','pipe','inherit']});
  assert.equal(path,join(temp,'data/verso/motli-de-fr-1.html'));
  assert.ok(!existsSync(join(temp,'unwanted')),'Unexpected download attempt');
  const win=readFileSync('Mit-Stimmen/Verso.exe'),html=readFileSync(path);
  assert.equal(win.subarray(-64,-56).toString(),'VERSO001');
  assert.equal(win.readUInt32LE(win.length-56),html.length);
  assert.ok(win.subarray(-64-html.length,-64).equals(html),'Desktop HTML differs');
  console.log('Both desktop files contain the same HTML. Linux launched without a prompt or download.');
  appendFileSync(path,'<script>'+readFileSync('tests/offline.js','utf8')+'</script>');
  return path;
}

async function run(path,expected){
  const ff=spawn(process.env.FIREFOX||'firefox',['--headless','--no-remote','--profile',profile,pathToFileURL(path).href],{
    env:{...process.env,HOME:temp,XDG_CACHE_HOME:join(temp,'cache'),GSETTINGS_BACKEND:'memory',MOZ_CRASHREPORTER_DISABLE:'1',MOZ_NO_REMOTE:'1'},
    timeout:offline?60000:14000,killSignal:'SIGKILL'
  });
  let log='';
  for(const stream of [ff.stdout,ff.stderr])stream.on('data',data=>{
    log+=data.toString();
    if(offline && !ff.killed && /VERSO (OFFLINE|FAIL).*\n/.test(log))ff.kill();
  });
  await new Promise((resolve,reject)=>{ff.on('close',resolve);ff.on('error',reject);});
  const result=log.split('\n').filter(line=>line.includes('VERSO')).join('\n');
  console.log(result);
  if(!result.includes('VERSO '+expected))throw Error(log.slice(-1600));
}
try {
  if(offline)await run(offlinePage(),'OFFLINE');
  else {
    const test=readFileSync('tests/browser.js','utf8');
    const app=readFileSync('Verso.html','utf8');
    const path=join(temp,'Test.html');
    writeFileSync(path,app.replace('</body>',()=>'<script>'+test+'\nsetTimeout(()=>window.close(),4500);</script></body>'));
    await run(path,'SAVED');
    await delay(250);
    await run(path,'DONE');
  }
}finally{
  rmSync(temp,{recursive:true,force:true});
}
