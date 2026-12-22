// Real browser storage, Worker handler, SQLite and Web Crypto. The second
// profile's video stream uses the first browser's generated QR image.
import {createServer} from 'node:http';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import {mockD1} from './sync-lib.mjs';
const store=mockD1(),messages=new Map();
// --poll leaves the receiving browser untouched for a real two-minute poll.
const poll=process.argv.includes('--poll');
const page=`<!DOCTYPE html><meta charset="utf-8"><iframe width="320" height="800"></iframe><script>
const send=async(k,body='')=>(await fetch('/test/'+k,{method:'POST',body})).text();
const wait=async k=>{
  for(let i=0;i<${poll?2000:500};i++){
    const r=await fetch('/test/'+k);
    if(r.ok)return await r.text();
    await new Promise(resolve=>setTimeout(resolve,80));
  }
  throw Error('wait '+k);
};
const side=location.search.slice(1);
const check=(ok,message)=>{if(!ok)throw Error(message);};
const f=document.querySelector('iframe');
const el=s=>f.contentDocument.querySelector(s);
const button=name=>el('[data-action="'+name+'"]');
const click=name=>{const b=button(name);check(b&&!b.disabled,'button '+name);b.click();};
const status=()=>el('dialog [data-sync-status]')?.textContent;
const until=async(test,m)=>{
  for(let i=0;i<320;i++){
    if(test())return;
    await new Promise(resolve=>setTimeout(resolve,35));
  }
  throw Error(m+' | '+status());
};
const fit=()=>check(el('dialog').scrollWidth<=el('dialog').clientWidth+1,'width '+el('#modalHeading').textContent);
const key='motli.v1.motli-de-fr-1';
const stored=name=>new Promise((yes,no)=>{const r=indexedDB.open('motli-updates.'+key);r.onsuccess=()=>{const db=r.result;const g=db.transaction('metadata').objectStore('metadata').get(name);g.onsuccess=()=>yes(g.result);g.onerror=no;db.close();};r.onerror=no;});
const read=async()=>JSON.parse(await stored('study'));
const openSync=()=>{click('settings');click('sync');fit();};
const submit=async()=>{
  click('sync-now');
  await until(()=>status()?.startsWith('Last sync'),'sync');
};
const addCard=name=>{
  click('add');
  el('#cardForm [name=fr]').value=name;
  el('#cardForm [name=de]').value=name;
  el('#cardForm').requestSubmit();
};
(async()=>{
  f.src='/motli/';
  await until(()=>el('.install-invite'),'start');
  click('close');
  check(f.contentDocument.title==='Verso','title');
  check(!await stored('sync'),'no default sync');
  await send('ready'+side);
  await wait('ready'+(side==='A'?'B':'A'));
  if(side==='A'){
    click('star');click('flip');click('known');
    openSync();click('sync-create');
    await until(()=>el('#syncSecret'),'create');
    fit();
    const recovery=el('#syncSecret').value;
    check(!JSON.stringify((await read())).includes(recovery.slice(3)),'no key in backup');
    click('sync');click('sync-qr');
    await until(()=>el('#pairQR'),'show QR');fit();
    const c=el('#pairQR'), pixels=c.getContext('2d').getImageData(0,0,c.width,c.height);
    const decoded=f.contentWindow.jsQR(pixels.data,c.width,c.height).data;
    check(decoded.startsWith('MOTLI-PAIR-1:')&&!decoded.includes(recovery.slice(3)),'QR secret separation');
    await send('qr',c.toDataURL());click('close');
    await wait('joined');
    addCard('offline-A');
    openSync();
    await send('down');click('sync-now');
    await until(()=>status()?.includes('unavailable'),'local mode after quota error');
    check((await read()).cards.length===31,'local edit survives quota');
    await send('up');
    f.contentWindow.dispatchEvent(new Event('online'));
    await until(()=>status()?.startsWith('Last sync'),'online retries');
    await send('written');
    await wait('merged');
    await submit();
    check((await read()).cards.length===32 && (await read()).cards.some(c=>c.fr==='offline-B'),'remote card');
    check((await read()).cards[1].level===1,'reverse rating');
    check(Object.values((await read()).days)[0]===2,'remote counter');
    await send('recovery',recovery);
    await wait('auto-upload');
    if(!${poll})f.contentWindow.dispatchEvent(new Event('online'));
    for(let i=0;i<${poll?330:30};i++){
      if((await read()).cards.some(c=>c.fr==='auto-card'))break;
      await new Promise(resolve=>setTimeout(resolve,450));
    }
    check((await read()).cards.some(c=>c.fr==='auto-card'),'automatic download');
    await send(${poll}?'idle-poll':'auto-download');
    await until(()=>!button('sync-now').disabled,'automatic sync finished');
    click('sync-erase');click('sync-delete');
    await until(()=>button('sync-create'),'delete');
    check(!await stored('sync')&&(await read()).cards.length===33,'cloud deletion keeps cards');
    await send('deleted');
  }else{
    const img=new Image();
    img.src=await wait('qr');await img.decode();
    const c=document.createElement('canvas');
    c.width=img.width;c.height=img.height;
    const draw=()=>c.getContext('2d').drawImage(img,0,0);draw();
    const timer=setInterval(draw,100);
    const stream=c.captureStream(10);
    f.contentWindow.navigator.mediaDevices.getUserMedia=async()=>stream;
    openSync();click('sync-join');fit();click('sync-scan');
    await until(()=>button('sync-claim'),'camera recognises code');
    clearInterval(timer);
    check(stream.getTracks()[0].readyState==='ended','camera stopped');
    check(!await stored('sync'),'consent before linking');
    click('sync-claim');
    await until(()=>button('sync-now')&&!button('sync-now').disabled,'join');
    check((await read()).cards[0].level===1&&(await read()).cards[0].star,'remote favorite and score');
    click('close');
    click('flip');click('known');
    addCard('offline-B');
    await send('joined');await wait('written');
    openSync();await submit();
    check((await read()).cards.length===32&&(await read()).cards.some(c=>c.fr==='offline-A'),'merge');
    await send('merged');
    const code=await wait('recovery');
    click('sync-stop');click('sync-disconnect');
    await until(()=>button('sync-create'),'disconnect');
    check(!await stored('sync')&&(await read()).cards.length===32,'disconnect preserves cards');
    click('sync-join');el('#syncInput').value=code;click('sync-use');
    await until(()=>button('sync-now')&&!button('sync-now').disabled,'recovery');
    check(Object.values((await read()).days)[0]===2 && (await read()).cards.length===32,'no duplicates');
    click('close');
    addCard('auto-card');
    click('settings');
    el('[data-section=speech] summary').click();
    // Saving a local preference while an upload is pending must not reset its timer.
    const rate=el('#rate');
    const edits=setInterval(()=>{
      rate.value=rate.value==='1'?'0.9':'1';
      rate.dispatchEvent(new Event('input',{bubbles:true}));
    },1500);
    try{await until(()=>status()?.startsWith('Last sync'),'new card uploads automatically');}
    finally{clearInterval(edits);}
    click('sync');
    await send('auto-upload');await wait('deleted');
    click('sync-now');await until(()=>status()?.includes('not found'),'missing copy');
    check((await read()).cards.length===33,'remote delete leaves local cards');
  }
  await send('ok'+side);
})().catch(err=>send('fail',side+' '+err.message+' '+err.stack));
</script>`;
let finish,requests=0;
const result=new Promise(resolve=>{finish=resolve;});
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://'+req.headers.host),path=url.pathname;
  let body='';for await(const chunk of req)body+=chunk;
  function send(code,value,type='text/plain'){res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store'});res.end(value);}
  if(path==='/')return send(200,page,'text/html');
  if(path==='/motli/api/sync'){
    if(!messages.has('readyA')||!messages.has('readyB'))finish(false);
    requests++;
    if(['offline-A','offline-B','auto-card','Grundwortschatz'].some(text=>body.includes(text)))finish(false);
    if(messages.has('down')&&!messages.has('up'))return send(503,'{}','application/json');
    const reply=await store.fetch(new Request(url.origin+'/api/sync',{method:req.method,headers:req.headers,body}));
    return send(reply.status,await reply.text(),'application/json');
  }
  if(path.startsWith('/test/')){
    const name=path.slice(6);
    if(req.method==='POST'){
      messages.set(name,body);
      console.log(name);
      if(name==='fail'){console.error(body.slice(0,500));finish(false);}
      if(messages.has('okA')&&messages.has('okB'))finish(true);
      return send(200,'');
    }
    return send(messages.has(name)?200:404,messages.get(name)||'');
  }
  const file=path.slice(7)||'index.html';
  if(!path.startsWith('/motli/')||!['index.html','manifest.webmanifest','sw.js','verso-180.png','verso-192.png','verso-512.png'].includes(file))return send(404,'');
  send(200,readFileSync(join('web',file)),{html:'text/html; charset=utf-8',js:'text/javascript',webmanifest:'application/manifest+json',png:'image/png'}[file.split('.').pop()]);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const windows=process.platform==='win32';
const profiles=['A','B'].map(side=>{
  const profile=mkdtempSync(join(tmpdir(),'motli-sync-test-'));
  const firefox=side===(process.argv[2]==='reverse'?'B':'A');
  const url='http://127.0.0.1:'+server.address().port+'/?'+side;
  const executable=firefox?(process.env.FIREFOX||(windows?'C:/Program Files/Mozilla Firefox/firefox.exe':'firefox')):
    (process.env.CHROME||(windows?'C:/Program Files/Google/Chrome/Application/chrome.exe':'google-chrome'));
  const args=firefox?['--headless','--no-remote','--profile',profile,url]:['--headless','--no-first-run','--disable-extensions','--disable-background-networking','--disable-sync','--user-data-dir='+profile,url];
  const child=spawn(executable,args,{windowsHide:true,stdio:'ignore'});
  child.on('error',()=>finish(false));
  return {profile,child};
});
const timeout=setTimeout(()=>finish(false),poll?195000:55000);
const ok=await result;
clearTimeout(timeout);
console.log('requests',requests);
await Promise.all(profiles.map(async({profile,child})=>{
  if(child.pid && child.exitCode===null){
    const closed=new Promise(resolve=>child.once('close',resolve));
    child.kill();await closed;
  }
  try{rmSync(profile,{recursive:true,maxRetries:5,retryDelay:200});}catch{console.warn('Test profile still in use');}
}));
server.close();server.closeAllConnections();
store.db.close();
process.exitCode=ok?0:1;
