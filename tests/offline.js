// Run only in a fresh Firefox profile with the packed desktop HTML.
(async()=>{
  const log=msg=>dump('VERSO '+msg+'\n');
  const check=(ok,message)=>{if(!ok)throw Error(message);};
  const click=action=>$('[data-action="'+action+'"]').click();
  try{
    log('Prüfe eingebettete Stimmen');
    check(state.cards.length===30 && assetNames.length===embedded.size,'Starterkarten oder Dateien fehlen');
    check(['fr','de'].every(l=>installed.has(l)&&preferredVoice(l)==='piper'),'Standardstimmen fehlen');
    window.fetch=()=>{throw Error('Unerwarteter Download');};
    // Keep the actual Piper workers and Web Audio buffers. Send audio to an
    // offline destination so this test does not require a physical sound card.
    context=new OfflineAudioContext(1,22050*4,22050);
    context.resume=async()=>{};
    const starts=[];
    const originalStart=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(...args){
      starts.push(this.buffer);
      return originalStart.apply(this,args);
    };
    async function play(action,language,text){
      const count=starts.length;
      click(action);
      check(lang()===language && card()[lang()]===text,'Falsche Kartenseite');
      for(let i=0;i<400 && starts.length===count && !voiceErrors[language];i++){
        await new Promise(resolve=>setTimeout(resolve,50));
      }
      check(starts.length===count+1,voiceErrors[language]||'Keine Ausgabe für '+language);
      const audio=starts.at(-1),pcm=audio.getChannelData(0);
      const peak=pcm.reduce((n,x)=>Math.max(n,Math.abs(x)),0);
      check(audio.sampleRate===22050 && pcm.length>2000 && peak>0.001 && Number.isFinite(peak),'Leere Audiodaten');
      log((action==='flip'?'Automatisch':'Lautsprecher')+' · '+text+' · '+pcm.length+' Samples, '+audio.sampleRate+' Hz, Peak '+peak.toFixed(3));
    }
    const fr='la bibliothèque municipale',de='die Stadtbibliothek';
    click('add');
    const form=$('dialog form');
    form.elements.fr.value=fr;
    form.elements.de.value=de;
    form.requestSubmit();
    check(state.cards.length===31,'Eigene Karte fehlt');
    start('all',state.cards.at(-1).id);
    if(!state.auto)click('auto');
    await play('speak','fr',fr);
    await play('flip','de',de);
    click('direction');
    await play('speak','de',de);
    await play('flip','fr',fr);
    stopSpeaking();
    log('Prüfe Export');
    click('share');
    $('[data-section=shareCards] summary').click();
    $('#shareFormat').value='win';
    check($('#includeVoices').checked,'Offline-Stimmen nicht vorausgewählt');
    let file;
    download=blob=>{file=blob;};
    await exportCards();
    check(file && file.size>208000000 && file.size<210000000,'Exportgröße');
    const header=new DataView(await file.slice(-64).arrayBuffer());
    const html=file.slice(-64-header.getUint32(8,true),-64);
    const head=await html.slice(0,2000).text(),tail=await html.slice(-200000).text();
    check(head.includes('<!--verso-native--><script type="application/octet-stream" data-pack="phonemes">') &&
      tail.includes(fr) && tail.includes(de),'Stimmen oder eigene Karte im Export fehlen');
    log('OFFLINE');
  }catch(e){log('FAIL '+e+' '+e.stack);}
})();
