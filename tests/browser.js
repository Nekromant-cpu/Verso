// Runs in a temporary Firefox profile with a separate copy of the page.
(async()=>{
 const log=m=>dump('VERSO '+m+'\n');
 function ok(value,description){if(!value)throw Error(description); log('✓ '+description);}
 const click=(action,prefix='')=>{
   const el=$(prefix+'[data-action="'+action+'"]');
   if (!el)throw Error('Missing button '+action);
   el.click();
 };
 const form=fields=>{
   const f=$('dialog form');
   for(const [name,value] of Object.entries(fields))f.elements.namedItem(name).value=value;
   f.requestSubmit();
 };
 try{
   if(localStorage.getItem('saved')){
     ok(state.cards.at(-1).fr==='la bibliothèque'&&state.cards.at(-1).de==='die Bibliothek','Eigene Karte nach Neuladen');
     ok(state.auto && state.round.index===1 && state.round.answers[0]===3,'Fortschritt und Einstellung nach Neuladen');
     localStorage.removeItem('saved'); localStorage.removeItem(key);
     log('DONE');return;
   }
   ok($('.word').textContent.startsWith('Bonjour') && state.cards.length===30,'Lernansicht');
   click('flip');ok($('.word').textContent==='Guten Tag!','Umdrehen');
   click('again');ok(state.round.queue[4]==='c0'&&state.round.index===1,'Wiederholung');
   click('prev');click('flip');
   ok(document.querySelectorAll('button[data-action=flip]').length===1,'Nur eine Taste für die Vorderseite einer bewerteten Karte');
   click('next');
   click('star');ok(card().star,'Favorit');
   click('hint');ok($('.clue').textContent.includes('Salut'),'Tipp mit Beispiel');
   click('direction');ok($('.word').lang==='de','Richtung wechseln');click('direction');
   click('shuffle');ok(state.shuffled && new Set(state.round.queue).size===30,'Mischen');
   click('mode');$('[data-action="set-mode"][data-id="write"]').click();
   $('#typed').value=card().de;click('flip');
   ok($('.feedback.correct'),'Schreibübung');
   click('mode');$('[data-action="set-mode"][data-id="smart"]').click();
   click('library','nav ');click('smaller');
   ok($('.grid.zoom1'),'Herauszoomen');
   click('folder-new');form({name:'Prüfung',parent:'base'});
   const id=state.folders.at(-1).id;
   ok(contents(state,'base').length===30&&findFolder(id)?.parent==='base','Unterordner anlegen');
   click('bulk');form({folder:id,list:'le vent;der Wind\nle nuage\tdie Wolke'});
   ok(contents(state,id).length===2,'Liste einfügen');
   click('add');form({fr:'la bibliothèque',de:'die Bücherei',folder:id});
   const last=state.cards.at(-1);
   ok(last.fr==='la bibliothèque' && last.folder===id,'Neue Karte');
   $('[data-action="edit"][data-id="'+last.id+'"]').click();form({de:'die Bibliothek'});
   ok(last.de==='die Bibliothek','Karte bearbeiten');
   const search=$('#search');search.value='biblioth';search.dispatchEvent(new Event('input',{bubbles:true}));
   ok(document.querySelectorAll('.mini').length===1,'Suche');
   $('[data-pick]').click();search.value='';search.dispatchEvent(new Event('input',{bubbles:true}));
   $('[data-pick]').click();
   ok(selected.size===2,'Auswahl');
   click('share-pick');
   ok($('[data-section=shareCards]').open,'Auswahl direkt zum Teilen geöffnet');
   const blobs=[];
   const backup=URL.createObjectURL;
   URL.createObjectURL=blob=>{blobs.push(blob);return backup(blob);};
   HTMLAnchorElement.prototype.click=()=>{};
   $('#shareFormat').value='html';
   click('export');
   const copy=await blobs.at(-1).text();
   const doc=new DOMParser().parseFromString(copy,'text/html');
   const data=readState(doc.querySelector('#seed').textContent);
   ok(data.cards.length===2 && !copy.includes('die Wolke') && !data.round && data.uid!==state.uid,'Export grenzt die Auswahl ein und trennt den Lernstand');
   ok(doc.querySelector('#app').textContent===$('#app').textContent && !doc.querySelector('main').children.length,'Vollständiger Programmcode und leere Oberfläche in der Kopie');
   for(const format of ['win','linux']){
     click('share-pick');
     $('#shareFormat').value=format;
     click('export');
     const pkg=blobs.at(-1),prefix=unpackAsset(format).length;
     const index=format==='win'?pkg.size-64:prefix+96;
     const header=new DataView(await pkg.slice(index,index+64).arrayBuffer());
     const begin=format==='win'?prefix:index+64;
     const size=header.getUint32(8,true);
     const source=await pkg.slice(begin,begin+size).text();
     const exported=readState(new DOMParser().parseFromString(source,'text/html').querySelector('#seed').textContent);
     ok(exported.cards.length===2 && exported.cards.some(c=>c.fr===last.fr) && !exported.round && exported.uid!==state.uid,'Eigene Karten im Desktop-Export '+format);
   }
   const attack=JSON.parse(JSON.stringify(data));
   attack.cards[0].fr='</scr'+'ipt><img src=x onerror=alert(1)>';
   const safe=new DOMParser().parseFromString(htmlCopy(attack),'text/html');
   ok(!safe.querySelector('img')&&readState(safe.querySelector('#seed').textContent).cards[0].fr===attack.cards[0].fr,'Text bleibt Text im HTML-Export');
   // Simulate a blocked CDN and a later HTTP error in Firefox. No external
   // requests or synthesis run in this test of the download flow.
   click('settings');
   $('[data-section=speech] summary').click();
   const realFetch=window.fetch, requests=[];
   window.fetch=async url=>{
     requests.push(url);
     if(new URL(url).hostname==='unpkg.com')throw new TypeError('NetworkError');
     if(url.endsWith('.js'))return new Response('var createPiperPhonemize;'.padEnd(2000,' '));
     return new Response('unavailable',{status:503});
   };
   await installVoice('fr');
   ok(requests[0].includes('unpkg.com') && requests[1].includes('cdn.jsdelivr.net') &&
     (await voiceFile('phonemes')).byteLength===2000,'Ersatzquelle nach blockierter Anfrage');
   const failure=$('.download-error').textContent;
   ok(failure.includes(tr('fileStep',2,7)) && failure.includes('HTTP 503') && !failure.includes('Internetverbindung'),'Fehler benennt die Datei und den HTTP-Status');
   requests.length=0;
   await installVoice('fr');
   ok(requests.length>0&&requests.every(url=>url.endsWith('.wasm')),'Fortsetzen überspringt gespeicherte Dateien');
   window.fetch=realFetch;
   click('close');
   // Exercise binary packaging independently of any particular voice or network.
   for(const [i,name] of assetNames.entries()){
     const bytes=new Uint8Array(98305+i);
     for(let j=0;j<bytes.length;j++)bytes[j]=(j*7+i)%256;
     await voiceFile(name,bytes.buffer);
   }
   const withAssets=await bundleVoices(copy);
   const packed=new DOMParser().parseFromString(await withAssets.text(),'text/html');
   ok(packed.querySelectorAll('script[data-pack]').length===assetNames.length,'Alle binären Testdateien sind enthalten');
   for(const [i,name] of assetNames.entries()){
     const bytes=new Uint8Array(decodeFile(packed.querySelector('[data-pack="'+name+'"]').textContent));
     if(bytes.length!==98305+i || !bytes.every((b,j)=>b===(j*7+i)%256))throw Error(name);
   }
   ok(packed.querySelector('#app').textContent===doc.querySelector('#app').textContent,'Binärdaten stimmen nach Export und Einlesen byteweise überein');
   click('study');
   ok(state.scope==='pick'&&state.round.queue.length===2,'Manueller Lernstapel');
   click('share');$('[data-section=personal] summary').click();click('backup');const saved=blobs.at(-1);click('close');
   click('library','nav ');click('edit','.mini-top ');click('delete');click('confirm-delete');
   ok(state.cards.length===32,'Karte löschen');
   click('share');$('[data-section=personal] summary').click();await loadBackup(saved);
   await actions['confirm-restore']();
   ok(state.cards.length===33 && state.scope==='pick','Sicherung wiederherstellen');
   click('stats');ok($('.ring')&&$('.bars'),'Fortschrittsübersicht');
   click('learn','nav ');
   start('pick',last.id);
   // Inspect only the interface boundary. This does not claim that a device plays sound.
   const calls=[];
   const voices=[{lang:'de-DE',name:'remote',voiceURI:'r',localService:false},
      {lang:'de-DE',name:'DE',voiceURI:'g',localService:true},
      {lang:'fr-FR',name:'FR',voiceURI:'f',localService:true}];
   window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
   Object.defineProperty(synth,'getVoices',{value:()=>voices});
   Object.defineProperty(synth,'speak',{value:u=>{calls.push(u);u.onstart();u.onend();}});
   click('speak','.face ');
   ok(calls[0]?.text===last.fr && calls[0]?.lang==='fr-FR','Vorleseauftrag für die eigene französische Vorderseite');
   click('auto');click('flip');
   ok(calls[1]?.text===last.de && calls[1]?.voice.voiceURI==='g','Automatischer Vorleseauftrag für eigene deutsche Rückseite, nur lokal');
   click('known');
   ok(!dirty && readState(localStorage.getItem(key)).cards.length===33,'Speichern im Browser');
   localStorage.setItem('saved','1');
   log('SAVED');
 }catch(e){log('FAIL '+e+' '+e.stack);}
})();
