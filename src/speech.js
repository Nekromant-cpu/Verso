// Use only voices provided locally. The same path handles user entries, examples and the starter deck.
const synth=window.speechSynthesis;
let speechToken=0, voiceTimer, utterance, output, context;
const preferredVoice=l=>state.voices[l] || (embedded.has(l)?'piper':'');
function localVoices(l) {
  const preferred=l==='fr'?'fr-fr':'de-de';
  const score=v=>(v.lang.toLowerCase().replace('_','-')===preferred?10:0)
    +(/natural|enhanced|premium|neural/i.test(v.name)?4:0)+Number(v.default);
  return (synth?.getVoices()||[]).filter(v=>v.localService&&v.lang.toLowerCase().split(/[-_]/)[0]===l)
    .sort((a,b)=>score(b)-score(a));
}
function initVoices(){
  synth?.getVoices();
  synth?.addEventListener('voiceschanged',voiceControls);
  checkPackages();
}
function voiceControls(){
  const target=$('#voices');
  if(!target)return;
  target.innerHTML=Object.entries(languages).map(([l,name])=>{
    const voices=localVoices(l);
    const chosen=preferredVoice(l);
    const enabled=installed.has(l);
    const downloadLabel=voiceErrors[l]?tr('resume'):tr('getVoice',installed.size?64:93);
    const list=voices.map(v=>`<option value="${esc(v.voiceURI)}" ${v.voiceURI===chosen?'selected':''}>${esc(v.name)}</option>`).join('');
    return `<div class="voice"><label for="voice-${l}">${flag(l)}${name}</label>
    ${voices.length||enabled?`<div class="row"><select id="voice-${l}" data-voice="${l}">${list}${enabled?option('piper','Piper · '+packages[l].name,chosen):''}</select>
    ${ib('sample','volume',tr(l==='fr'?'sampleFr':'sampleDe'),'outline',`data-id="${l}"`)}</div>`:`<small>${tr('noVoice')}</small>`}
    ${!enabled?button('install-voice',loading[l]||downloadLabel,'download','text',`data-id="${l}" ${loading[l]?'disabled':''}`):''}
    ${voiceErrors[l]?`<p class="download-error" role="alert">${esc(voiceErrors[l])}</p>`: ''}
    </div>`;
  }).join('')+(installed.size===2
    ?`<p class="note">${tr('voiceTest')}</p>`
    :`<p class="note">${tr('voiceInfo')}</p>`);
}
function stopSpeaking(){
  speechToken++;clearTimeout(voiceTimer);
  if(utterance){utterance=null;synth?.cancel();}
  if(output){output.stop();output=null;}
  $('.playing')?.classList.remove('playing');
}
function speechFail(l,token){
  if(token!==speechToken)return;
  stopSpeaking();
  if(!dialog.open)settings();
  notify(tr('noSpeech',languages[l]));
}
// Cache only in memory. An automatic flip can reuse a calculation already in progress.
const recentAudio=new Map(),pendingAudio=new Map();
let audioBytes=0,prepareTimer;
function piperAudio(text,l,rate){
  const key=JSON.stringify([l,rate,text]);
  if(pendingAudio.has(key))return pendingAudio.get(key);
  if(recentAudio.has(key)){
    const audio=recentAudio.get(key);
    recentAudio.delete(key);recentAudio.set(key,audio);
    return Promise.resolve(audio);
  }
  const job=renderSpeech(text,l,rate).then(audio=>{
    recentAudio.set(key,audio);audioBytes+=audio.pcm.byteLength;
    while(audioBytes>8*1024*1024 || recentAudio.size>64){
      const oldest=recentAudio.keys().next().value;
      audioBytes-=recentAudio.get(oldest).pcm.byteLength;
      recentAudio.delete(oldest);
    }
    return audio;
  }).finally(()=>pendingAudio.delete(key));
  pendingAudio.set(key,job);
  return job;
}
function prepareAnswer(){
  clearTimeout(prepareTimer);
  if(!state.auto || back || !installed.has(backLang()))return;
  prepareTimer=setTimeout(()=>{
    const l=backLang();
    if(view!=='learn'||back||!state.auto||!card()||document.hidden||dialog.open||pendingAudio.size)return;
    if(preferredVoice(l)==='piper'||!localVoices(l).length){
      piperAudio(card()[l],l,state.rate).catch(()=>{}); // On-demand playback retries and reports errors.
    }
  },400);
}
async function speak(text,l){
  stopSpeaking();
  const token=speechToken;
  $('.speaker')?.classList.add('playing');
  const done=()=>{if(token===speechToken){clearTimeout(voiceTimer);utterance=null;output=null;$('.playing')?.classList.remove('playing');}};
  const voices=localVoices(l);
  const preferred=preferredVoice(l);
  const voice=voices.find(v=>v.voiceURI===preferred)||voices[0];
  if(installed.has(l)&&(!voice||preferred==='piper')){
    try{
      context??=new AudioContext();
      await context.resume();
      const {pcm,hz}=await piperAudio(text,l,state.rate);
      if(token!==speechToken)return;
      const buffer=context.createBuffer(1,pcm.length,hz);
      buffer.copyToChannel(pcm,0);
      output=context.createBufferSource();
      output.buffer=buffer;
      output.connect(context.destination);
      output.onended=done;
      output.start();
    }catch(error){
      if(token!==speechToken)return;
      console.warn(error);
      stopSpeaking();
      if(!dialog.open)settings();
      voiceErrors[l]=tr('playbackFailed')+' '+error.message;
      voiceControls();
    }
    return;
  }
  if(!voice){
    voiceTimer=setTimeout(()=>{
      if(localVoices(l).length || installed.has(l))speak(text,l);
      else speechFail(l,token);
    },500);
    return;
  }
  try{
    utterance=new SpeechSynthesisUtterance(text);
    utterance.voice=voice;
    utterance.lang=voice.lang;
    utterance.rate=state.rate;
    utterance.onend=done;
    utterance.onerror=()=>speechFail(l,token);
    utterance.onstart=()=>{if(token===speechToken)clearTimeout(voiceTimer);};
    voiceTimer=setTimeout(()=>speechFail(l,token),7000);
    synth.speak(utterance);
  }catch{speechFail(l,token);}
}
