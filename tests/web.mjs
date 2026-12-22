import {createServer} from 'node:http';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
const base=process.argv[3] || 'web';
const previous=process.argv[4];
let legacy=!!previous, revision=0;
const release=JSON.parse(readFileSync('src/releases.json','utf8'))[0].version;
const firefox=process.argv[2]==='firefox';
const profile=mkdtempSync(join(tmpdir(),'motli-webtest-'));
const allowed=['index.html','manifest.webmanifest','motli-180.png','motli-192.png','motli-512.png','verso-180.png','verso-192.png','verso-512.png','sw.js'];
const test=`<!doctype html><meta charset="UTF-8"><iframe width=390 height=844></iframe><script>
const send=(name,msg='')=>fetch('/'+name,{method:'POST',body:msg});
const check=(condition,message)=>{if(!condition)throw Error(message)};
(async()=>{
  const f=document.querySelector('iframe');
  const until=async(test,message,attempts=240)=>{
    for(let i=0;i<attempts;i++){
      if(test())return;
      await new Promise(resolve=>setTimeout(resolve,25));
    }
    throw Error('Timeout '+message+' '+get('#toast')?.textContent+' '+get('#updateControls')?.textContent+' '+get('[data-offline]')?.textContent);
  };
  const open=async path=>{
    await new Promise(resolve=>{f.onload=resolve;f.src=path});
    if(path.startsWith('/motli/'))await until(()=>get('.word'),'boot');
  };
  const get=sel=>f.contentDocument.querySelector(sel);
  const click=name=>get('[data-action="'+name+'"]').click();
  const expand=section=>{
    const details=get('[data-section="'+section+'"]');
    if(!details.open)details.querySelector('summary').click();
    check(details.open,'expand '+section);
  };
  const key='motli.v1.motli-de-fr-1';
  const stored=(clear=false)=>new Promise((yes,no)=>{const r=indexedDB.open('motli-updates.'+key);r.onsuccess=()=>{const db=r.result;const tx=db.transaction('metadata','readwrite');const meta=tx.objectStore('metadata');const g=meta.get('study');if(clear)meta.delete('study');tx.oncomplete=()=>yes(g.result);tx.onabort=no;db.close();};r.onerror=no;});
  const chooseLanguage=async code=>{
    const picker=get('#uiLanguage');
    const data=(await stored());
    picker.value=code;
    picker.dispatchEvent(new f.contentWindow.Event('change',{bubbles:true}));
    check(get('html').lang===code && get('#uiLanguage').value===code,'UI language '+code);
    check((await stored())===data,'language must not change study data');
    check(!get('body').innerText.includes('undefined'),'no missing text');
  };
  const copies=async()=>{
    click('settings');expand('appUpdates');click('update-backups');
    await until(()=>get('#snapshots section, #snapshots p'),'backups');
    return f.contentDocument.querySelectorAll('.snapshot').length;
  };
  if(${legacy}){
    await open('/motli/');
    await f.contentWindow.navigator.serviceWorker.ready;
    // Observe activation from the test window that stays alive after closing the old app.
    const sw=await navigator.serviceWorker.getRegistration('/motli/');
    await until(()=>f.contentWindow.navigator.serviceWorker.controller,'legacy worker control');
    if(get('dialog[open]'))click('close');
    click('flip');click('known');click('star');
    // Older releases stored study state in localStorage. Verso 2 uses IndexedDB.
    const original=localStorage.getItem(key)??await stored();
    check(JSON.parse(original).cards[0].level===1,'old rating');
    await send('switch');
    await sw.update();
    await until(()=>sw.waiting && sw.waiting.state==='installed','new worker downloaded');
    const next=sw.waiting;
    await open('/blank');
    await until(()=>next.state==='activated','auto activation');
    await open('/motli/');
    check((await stored())===original,'existing state preserved');
    check(get('html').lang==='en' && get('nav button').innerText==='Study','English on upgrade');
    check(await copies()===1,'previous build backed up');
    click('use-copy');click('confirm-restore');await until(()=>!get('dialog[open]'),'restore committed');
    check((await stored())===original,'previous backup restored exactly');
    await send('log','upgraded old app and restored original data');
    check(!localStorage.getItem(key),'migrated localStorage removed');await stored(true);
    localStorage.removeItem('motli.installAsked.v1');
  }
  await open('/motli/?src=private#personal');
  await f.contentDocument.fonts.ready;
  check(get('.word'),'word');
  await send('log','word shown');
  await f.contentWindow.navigator.serviceWorker.ready;
  await until(()=>f.contentWindow.navigator.serviceWorker.controller?.state==='activated','first app fully controlled');
  // Give Chrome a moment to finish the initial navigation before the test
  // rapidly replaces this frame several times and cuts the server connection.
  await new Promise(resolve=>setTimeout(resolve,800));
  await send('log','worker ready');
  const checkWidth=async screen=>{
    const over=[];
    for(const n of [320,360,375,390,400,401,412,430,540,768,1024,1366]){
      f.width=n;
      const doc=f.contentDocument.documentElement;
      const d=get('dialog[open]');
      if(screen==='update banner')check(get('#motliUpdate button').getBoundingClientRect().height>0,'visible update button at '+n);
      if(doc.scrollWidth>doc.clientWidth || (d && d.scrollWidth>d.clientWidth+1))over.push([n,doc.scrollWidth,doc.clientWidth,d?.scrollWidth,d?.clientWidth]);
    }
    await send('log',screen+' overflows '+JSON.stringify(over));
    check(!over.length,screen+' overflow');
    f.width=390;
  };
  check(get('dialog[open] .install-invite'),'first visit offers installation');
  check(get('html').lang==='en' && get('#uiLanguage').value==='en' && get('#modalHeading').innerText==='Install Verso?','English default');
  check(get('.title-btn span').textContent==='Core vocabulary','translated starter deck');
  await checkWidth('invite');
  await chooseLanguage('fr');
  check(get('#modalHeading').textContent==='Installer Verso ?','French invitation');
  await checkWidth('invitation FR');
  get('.install-invite [data-action=close]').click();
  check(!get('dialog[open]'),'continue in browser');
  await open('/motli/');
  check(!get('dialog[open]'),'no repeat after declining');
  check(get('html').lang==='fr' && get('nav button').innerText==='Étudier','French preference on reload');
  localStorage.removeItem('motli.installAsked.v1');
  await open('/motli/');
  get('.install-invite [data-action=install]').click();
  let platform=get('#installPlatform');
  check(platform && get('.install-guide li'),'guide shown');
  const detected=platform.value;
  const chooseGuide=id=>{
    platform.value=id;
    platform.dispatchEvent(new f.contentWindow.Event('change',{bubbles:true}));
  };
  chooseGuide('ios');
  check(get('.install-guide li').innerText.includes('Ouvre Verso'),'French install guide');
  await chooseLanguage('de');
  check(get('#installPlatform').value==='ios' && get('.install-guide li').innerText.includes('Öffne Verso'),'preserve selected guide');
  await chooseLanguage('en');platform=get('#installPlatform');
  check(get('.install-guide li').innerText.includes('Open Verso'),'English install guide');
  for(const id of ['ios','android','androidFirefox','edge','windowsFirefox','linux','linuxFirefox']){
    chooseGuide(id);
    check(get('.install-guide ol').children.length>=3,'steps for '+id);
    await checkWidth(id);
  }
  chooseGuide(detected);
  let installs=0;
  const prompt=new f.contentWindow.Event('beforeinstallprompt',{cancelable:true});
  prompt.prompt=async()=>{installs++;return {outcome:'dismissed'};};
  f.contentWindow.dispatchEvent(prompt);
  const native=get('[data-action=native-install]');
  check(!native.hidden && installs===0,'native prompt waits for user action');
  native.click();await new Promise(resolve=>setTimeout(resolve,0));
  check(installs===1 && native.hidden,'one-shot prompt, called '+installs+' times, hidden '+native.hidden);
  get('.install-guide [data-action=close]').click();
  await checkWidth('learn');
  click('settings');await checkWidth('settings');
  expand('appUpdates');
  check(get('.app-version strong').textContent==='Verso ${release}','release');
  click('releases');await checkWidth('notes');
  check(get('.release-list li'),'release notes');
  get('dialog').close();
  for(const [code,heading,settings,deck,backLabel,progress] of [
    ['fr','Étudier','Paramètres','Vocabulaire de base','Retourner la carte','Progrès'],
    ['de','Lernen','Einstellungen','Grundwortschatz','Karte umdrehen','Fortschritt'],
    ['en','Study','Settings','Core vocabulary','Flip card','Progress']
  ]){
    click('settings');await chooseLanguage(code);
    check(get('#modalHeading').innerText===settings && get('nav button').textContent===heading,'settings '+code);
    check(get('.title-btn span').innerText===deck && get('.card').getAttribute('aria-label')===backLabel,'labels '+code);
    check(get('.settings [data-sync-status]').getBoundingClientRect().height>0,'sync status visible '+code);
    await checkWidth('settings '+code);
    for(const section of ['speech','shortcuts','about','appUpdates']){
      expand(section);
      await checkWidth(section+' '+code);
    }
    click('releases');check(get('.release-list li').innerText.length>12,'release text '+code);
    get('dialog').close();
    check(get('.word').lang==='fr'&&get('.word').textContent.startsWith('Bonjour'),'card stays French');
    click('flip');check(get('.word').lang==='de'&&get('.word').textContent==='Guten Tag!','card stays German');
    await checkWidth('grades '+code);click('flip');
    click('library');await checkWidth('library '+code);
    get('[data-pick]').click();await checkWidth('selection '+code);
    click('stats');check(get('main h1').innerText===progress,'stats '+code);
    await checkWidth('stats '+code);click('learn');
    click('share');await checkWidth('share '+code);
    for(const section of ['shareCards','personal','shareApp']){
      expand(section);
      await checkWidth(section+' '+code);
    }
    get('dialog').close();
    click('add');await checkWidth('editor '+code);get('dialog').close();
  }
  click('mode');get('[data-action=set-mode][data-id=write]').click();
  get('#typed').value='Keep this answer';
  click('settings');await chooseLanguage('fr');
  check(get('#typed').value==='Keep this answer','keep typed answer');
  await chooseLanguage('en');get('dialog').close();
  click('mode');get('[data-action=set-mode][data-id=smart]').click();
  await send('log','English, French and German UI, study data and input OK');
  check(await copies()===Number(${legacy}),'no duplicate or empty backup');
  get('dialog').close();
  click('add');await checkWidth('new');get('dialog').close();
  click('flip');check(get('.card.back'),'answer visible');await checkWidth('grades');click('known');
  const saved=(await stored());
  check(JSON.parse(saved).cards[0].level===1,'level');
  click('library'); await checkWidth('library'); click('stats'); await checkWidth('stats'); click('learn');
  click('share'); await checkWidth('share');
  expand('shareApp');
  check(get('#webUrl').value===location.origin+'/motli/','link must omit private query and fragment');
  expand('shareCards');
  check(get('#shareFormat').value==='verso'&&get('#voiceOption').hidden,'mobile sharing by default');
  click('close');click('settings');expand('appUpdates');
  get('.settings [data-action=install]').click();await checkWidth('install');get('dialog').close();
  const copy=f.contentWindow.htmlCopy(JSON.parse(saved));
  check(!copy.includes('manifest.webmanifest') && !copy.includes('serviceWorker.register') && copy.includes('worker-src blob:'),'share shell');
  await send('offline');
  await open('/motli/?offline');
  click('settings');await chooseLanguage('de');get('dialog').close();
  check(!get('dialog[open]'),'invitation stays dismissed offline');
  check(get('.word'),'cached page at root');
  check(get('[role=progressbar]').getAttribute('aria-valuenow')==='2','progress preserved');
  await open('/motli/index.html');
  check(get('.word'),'cached page at index');
  check(get('html').lang==='de','German persists offline');
  click('settings');await chooseLanguage('en');get('dialog').close();
  click('share');
  expand('personal');
  const data=new DataTransfer();
  data.items.add(new File([saved],'Verso.json',{type:'application/json'}));
  get('#file').files=data.files;
  get('#file').dispatchEvent(new f.contentWindow.Event('change',{bubbles:true}));
  for(let i=0;i<60&&!get('[data-action=confirm-restore]');i++)await new Promise(r=>setTimeout(r,25));
  click('confirm-restore');await until(()=>!get('dialog[open]'),'restore committed');
  check(get('[role=progressbar]').getAttribute('aria-valuenow')==='2','restore');
  click('flip');click('known');
  check(JSON.parse((await stored())).cards[1].level===1,'rating offline');
  click('share');
  const win=f.contentWindow;
  const payload=win.deckFile(win.shareCopy(JSON.parse(saved),'f1','test'),'Test');
  const deck=new DataTransfer();
  deck.items.add(new File([JSON.stringify(payload)],'Test.motli'));
  get('#deckFile').files=deck.files;
  get('#deckFile').dispatchEvent(new win.Event('change',{bubbles:true}));
  for(let i=0;i<60&&!get('#addDeck');i++)await new Promise(r=>setTimeout(r,25));
  get('#addDeck').click();await until(()=>!get('dialog[open]'),'deck committed');
  const updated=JSON.parse((await stored()));
  check(updated.cards.length===40 && updated.cards[1].level===1,'offline deck merge');
  check(updated.round.queue.length===10 && !updated.cards[30].level,'learn imported cards');
  const snapshot=(await stored());
  await send('update');
  click('settings');expand('appUpdates');
  await until(()=>get('#updateControls button:enabled'),'check button');
  if(get('[data-action=check-update]'))click('check-update');
  await until(()=>get('#motliUpdate [data-action=apply-update]'),'update downloaded',520);
  get('dialog').close();
  await checkWidth('update banner');
  click('later');
  check(!get('#motliUpdate button'),'postponed');
  click('settings');expand('appUpdates');
  const other=document.createElement('iframe');
  await new Promise(resolve=>{other.onload=resolve;other.src='/motli/';document.body.append(other)});
  await until(()=>other.contentDocument.querySelector('.word'),'second window');
  click('apply-update');
  await until(()=>get('#toast')?.textContent.includes('other Verso'),'protect another open tab');
  other.remove();
  await new Promise(r=>setTimeout(r,150));
  const apply=async()=>{
    const old=f.contentDocument;
    click('apply-update');
    await until(()=>f.contentDocument!==old && get('.word'),'activate and restart');
  };
  await apply();
  check((await stored())===snapshot,'import and progress retained');
  check(!get('#motliUpdate button'),'no spurious update');
  click('star');
  const changed=(await stored());
  check(changed!==snapshot,'changed after update');
  await open('/motli/');
  check(await copies()===1+Number(${legacy}),'only one copy per update');
  await checkWidth('snapshots');
  let downloaded;
  f.contentWindow.download=raw=>{downloaded=raw;};
  click('save-copy');
  check(downloaded===snapshot,'download contains the previous state');
  click('use-copy');click('close');
  check((await stored())===changed,'cancel preserves newer work');
  await copies();click('use-copy');click('confirm-restore');await until(()=>!get('dialog[open]'),'restore committed');
  check((await stored())===snapshot,'pre-update state restored exactly');
  await send('log','update button, postpone, second window, backup, cancel and restore OK');
  for(let i=0;i<3;i++){
    const reg=await f.contentWindow.navigator.serviceWorker.ready;
    await send('update');
    await reg.update();
    await until(()=>get('#motliUpdate button'),'automatic notification');
    await apply();
  }
  check(await copies()===3,'retain three most recent backups');
  click('settings');expand('appUpdates');
  await until(()=>get('[data-action=check-update]:enabled'),'check for current release');
  click('check-update');
  await until(()=>get('#toast')?.textContent.includes('up to date'),'current version feedback');
  // Store a real backup too large for localStorage, then navigate and reload.
  if(get('dialog[open]'))click('close');
  const big=JSON.parse(await stored());
  big.cards=Array.from({length:12000},(_,i)=>({...big.cards[i%30],id:'v'+i,exde:'x'.repeat(440)}));
  big.round=null;big.scope='all';big.picked=[];
  click('share');
  expand('personal');
  const largeFile=new DataTransfer();
  largeFile.items.add(new File([JSON.stringify(big)],'large.json',{type:'application/json'}));
  get('#file').files=largeFile.files;
  get('#file').dispatchEvent(new f.contentWindow.Event('change',{bubbles:true}));
  await until(()=>get('[data-action=confirm-restore]'),'large import');
  click('confirm-restore');await until(()=>!get('dialog[open]'),'large write');
  const before=await stored();
  check(before.length>6000000 && !localStorage.getItem(key),'large IndexedDB record');
  await open('/motli/');
  click('library');
  check(f.contentDocument.querySelectorAll('.mini').length===120,'paged collection');
  click('more-cards');
  check(f.contentDocument.querySelectorAll('.mini').length===240,'load next cards');
  check((await stored())===before,'large data after restart');
  await send('log','12,000 cards restored from IndexedDB after restart');
  await open('/no-history');
  await until(()=>get('.word'),'boot without indexedDB');
  check(get('.backup-warning') && get('[data-action=save-original]'),'backup warning with alternative download');
  downloaded=null;
  f.contentWindow.download=raw=>{downloaded=raw;};
  click('save-original');
  check(downloaded===before && (await stored())===before,'fallback download and existing state');
  await send('ok','Done');
})().catch(err=>send('fail',err.message+' '+err.stack));
</script>`;
let offline=false,done;
const result=new Promise(r=>{done=r});
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  const finish=(code,data,type='text/plain')=>{res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store'});res.end(data)};
  if(req.method==='POST'){
    let msg='';for await(const chunk of req)msg+=chunk;
    console.log(path,msg);
    if(path==='/offline')offline=true;
    if(path==='/switch')legacy=false;
    if(path==='/update'){offline=false;revision++;}
    finish(200,'done');
    if(path==='/ok'||path==='/fail')done(path==='/ok');
    return;
  }
  if(path==='/')return finish(200,test,'text/html');
  if(path==='/no-history'){
    const page=readFileSync(join(base,'index.html'),'utf8');
    return finish(200,page.replace('const open=indexedDB.open(', 'const open=unavailableDatabase.open('),'text/html; charset=utf-8');
  }
  if(path==='/blank')return finish(200,'<p>Closed</p>','text/html');
  if(!path.startsWith('/motli/'))return finish(404,'');
  if(offline){console.log('blocked '+path);return finish(503,'offline')}
  const name=path.slice(7)||'index.html';
  console.log('GET',name);
  if(!allowed.includes(name))return finish(404,'');
  let bytes=readFileSync(join(legacy?previous:base,name));
  // Change only the local test server's build id to exercise real waiting workers.
  if(revision && (name==='sw.js'||name==='index.html')){
    bytes=bytes.toString().replace(/(const (?:build=|version = prefix \+ )')[a-f0-9]{16}'/,(_,start)=>start+'test-'+revision+"'");
  }
  finish(200,bytes,{html:'text/html; charset=utf-8',js:'text/javascript',webmanifest:'application/manifest+json',png:'image/png'}[name.split('.').pop()]);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url='http://127.0.0.1:'+server.address().port+'/';
const windows=process.platform==='win32';
const executable=firefox?(process.env.FIREFOX||(windows?'C:/Program Files/Mozilla Firefox/firefox.exe':'firefox')):
  (process.env.CHROME||(windows?'C:/Program Files/Google/Chrome/Application/chrome.exe':'google-chrome'));
const args=firefox?['--headless','--no-remote','--profile',profile,url]:['--headless','--no-first-run','--disable-extensions','--disable-background-networking','--disable-sync','--user-data-dir='+profile,url];
const p=spawn(executable,args,{windowsHide:true,stdio:['ignore','ignore','pipe']});
let log='';
p.stderr.on('data',data=>{log+=data});
p.on('exit',code=>{console.log('exit',code);done(false)});
p.on('error',err=>{console.log(err);done(false)});
const timer=setTimeout(()=>done(false),50000);
const ok=await result;
clearTimeout(timer);
if(!ok) console.log(log.slice(-1000));
if(p.pid && p.exitCode===null){
  const closed=new Promise(resolve=>p.once('close',resolve));
  p.kill();
  await closed;
}
server.close();
server.closeAllConnections();
try{rmSync(profile,{recursive:true,maxRetries:5,retryDelay:200});}catch{console.warn('Testprofil noch in Verwendung',profile);}
process.exitCode=ok?0:1;
