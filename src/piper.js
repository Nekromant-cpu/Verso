const installed=new Set(), loading={};
const packages={
  fr:{name:'Siwis',path:'fr/fr_FR/siwis/medium/fr_FR-siwis-medium.onnx'},
  de:{name:'Thorsten',path:'de/de_DE/thorsten/medium/de_DE-thorsten-medium.onnx'}
};
// Download only static resources when someone explicitly requests a language.
// Synthesis runs in a worker. No URL or network request depends on a card's text.
const wasmURL='https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize';
const ortURL='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.18.0/dist/';
const baseAssets={
  phonemes:wasmURL+'.js', wasm:wasmURL+'.wasm', dictionary:wasmURL+'.data',
  ort:ortURL+'ort.wasm.min.js', engine:ortURL+'ort-wasm-simd.wasm'
};
const assetNames=[...Object.keys(baseAssets),'fr','frConfig','de','deConfig'];
const embedded=new Map();
for(const node of document.querySelectorAll('script[data-pack]')){
  embedded.set(node.dataset.pack,node.textContent);
  node.remove();
}
if(assetNames.every(name=>embedded.has(name))){
  installed.add('fr');installed.add('de');
}
// Chunk the binary data to keep peak memory down on older computers.
function decodeFile(content){
  const bytes=new Uint8Array(content.length/4*3-(content.endsWith('==')?2:content.endsWith('=')?1:0));
  for(let offset=0;offset<content.length;offset+=65536){
    const chunk=atob(content.slice(offset,offset+65536));
    for(let i=0;i<chunk.length;i++)bytes[offset/4*3+i]=chunk.charCodeAt(i);
  }
  return bytes.buffer;
}
async function bundleVoices(html){
  const marker='<!--verso-native-->';
  const slot=html.indexOf(marker);
  if(slot<0||slot>=html.indexOf('</head>'))throw Error(tr('fileIncomplete'));
  const start=slot+marker.length;
  const parts=[html.slice(0,start)];
  for(const name of assetNames){
    parts.push('<script type="application/octet-stream" data-pack="'+name+'">');
    if(embedded.has(name))parts.push(embedded.get(name));
    else {
      const bytes=new Uint8Array(await voiceFile(name));
      if(!bytes.length)throw Error(tr('packIncomplete'));
      for(let pos=0;pos<bytes.length;pos+=24576){
        parts.push(btoa(String.fromCharCode(...bytes.subarray(pos,pos+24576))));
        if(pos%3145728===0)await new Promise(r=>setTimeout(r,0));
      }
    }
    parts.push('</scr'+'ipt>\n');
  }
  parts.push(html.slice(start));
  return new Blob(parts,{type:'text/html;charset=utf-8'});
}
let dbPromise;
function openVoiceDB(){
  return dbPromise??=new Promise((resolve,reject)=>{
    const req=indexedDB.open('motli-voices-v1',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('files');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
}
async function voiceFile(name,data){
  if(!data&&embedded.has(name))return decodeFile(embedded.get(name));
  const db=await openVoiceDB();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('files',data?'readwrite':'readonly');
    const store=tx.objectStore('files');
    const req=data?store.put(data,name):store.get(name);
    tx.oncomplete=()=>resolve(req.result);
    tx.onabort=()=>reject(tx.error);
  });
}
async function checkPackages(){
  if(embedded.size)return;
  try{
    const db=await openVoiceDB();
    const req=db.transaction('files').objectStore('files').getAllKeys();
    req.onsuccess=()=>{
      const keys=req.result;
      if(Object.keys(baseAssets).every(k=>keys.includes(k))){
        for(const l of Object.keys(packages))if(keys.includes(l+'Ready'))installed.add(l);
        voiceControls();
      }
    };
  }catch{ /* The browser may have disabled IndexedDB for local files. */ }
}
const voiceErrors={};
const sourcesFor=(name,url)=>{
  if(name.endsWith('Config'))return [url.replace('/resolve/','/raw/'),url];
  if(Object.hasOwn(packages,name))return [url+'?download=true',url];
  const unpkg=url.replace('https://cdn.jsdelivr.net/npm/','https://unpkg.com/');
  if(url.startsWith(ortURL))return [url.replace(ortURL,'https://cdnjs.cloudflare.com/ajax/libs/onnxruntime-web/1.18.0/'),unpkg,url];
  return [unpkg,url];
};
function checkAsset(name,data){
  if(!(data instanceof ArrayBuffer))throw Error(tr('missingFile'));
  const bytes=new Uint8Array(data);
  const text=()=>new TextDecoder().decode(bytes);
  const broken=()=>{throw Error(tr('broken'));};
  if(bytes.length<1000 || /^\s*<(!doctype|html|head|body)/i.test(new TextDecoder().decode(bytes.subarray(0,100))))broken();
  if(name==='phonemes' && !text().includes('createPiperPhonemize'))broken();
  if(name==='ort' && !text().includes('InferenceSession'))broken();
  if((name==='wasm'||name==='engine') && !WebAssembly.validate(bytes))broken();
  if(name==='dictionary' && bytes.length<17000000)broken();
  if(name.endsWith('Config')){
    const config=JSON.parse(text());
    if(!config?.audio?.sample_rate||!config.espeak?.voice?.startsWith(name.slice(0,2))||!config.inference)broken();
  }
  // Both medium models in rhasspy/piper-voices v1.0.0 have this exact size.
  if(Object.hasOwn(packages,name) && bytes.length!==63201294)broken();
}
async function fetchAsset(url,onProgress){
  const controller=new AbortController();
  let deadline;
  const refresh=()=>{
    clearTimeout(deadline);
    deadline=setTimeout(()=>controller.abort(),30000);
  };
  refresh();
  try{
    const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
    if(!response.ok)throw Error('HTTP '+response.status);
    if(!response.body)return await response.arrayBuffer();
    const reader=response.body.getReader();
    const parts=[];
    let size=0,display=0;
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      refresh();
      size+=value.byteLength;
      if(size>70000000){await reader.cancel();throw Error(tr('tooBig'));}
      parts.push(value);
      if(size-display>=2000000){display=size;onProgress(Math.floor(size/1000000));}
    }
    return await new Blob(parts).arrayBuffer();
  }catch(err){
    if(controller.signal.aborted)throw Error(tr('noData'));
    throw err;
  }finally{clearTimeout(deadline);}
}
async function downloadAsset(name,url,step,show){
  const attempts=[];
  for(const candidate of sourcesFor(name,url)){
    const host=new URL(candidate).host;
    const message=step+' · '+host;
    show(message);
    try{
      const data=await fetchAsset(candidate,mb=>show(message+' · '+tr('sizeMb',mb)));
      checkAsset(name,data);
      return data;
    }catch(error){
      const reason=error.name==='TypeError'?tr('requestFailed'):error.message;
      attempts.push(host+' – '+reason);
    }
  }
  const help=location.protocol!=='file:'?tr('retry'):/^Win/.test(navigator.platform)
    ? tr('downloadWin')
    : tr('bundled');
  throw Error(tr('loadFailed',step,new URL(url).pathname.split('/').pop())+'\n'+attempts.join('\n')+'\n\n'+help);
}
async function installVoice(l,progress){
  if(installed.has(l))return true;
  if(loading[l])return false;
  delete voiceErrors[l];
  const path='https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/'+packages[l].path;
  const assets=Object.entries({...baseAssets,[l+'Config']:path+'.json',[l]:path});
  const show=status=>{loading[l]=status;voiceControls();progress?.(languages[l]+' · '+status);};
  let stage='storage';
  try{
    show(tr('checkingStorage'));
    await openVoiceDB();
    for(const [i,[name,url]] of assets.entries()){
      stage='storage';
      const cached=await voiceFile(name);
      if(cached){
        try{checkAsset(name,cached);continue;}catch{/* Replace an incomplete or invalid cached file. */}
      }
      stage='download';
      const data=await downloadAsset(name,url,tr('fileStep',i+1,assets.length),show);
      stage='storage';
      await voiceFile(name,data);
    }
    stage='test';show(tr('testing'));
    const result=await renderSpeech(l==='de'?'Guten Morgen':'Bonsoir',l,1);
    if(!result.pcm.length)throw Error(tr('noAudio'));
    stage='storage';
    await voiceFile(l+'Ready',true);
    installed.add(l);
    if(!progress){
      state.voices[l]='piper';save();
      notify(tr('voiceReady',languages[l]));
    }
    return true;
  }catch(err){
    console.warn(err);
    if(stage==='test')delete workerJobs[l];
    const reason=stage==='download'?err.message:
      stage==='storage'?tr('noStorage')+' ('+err.name+')':
      tr('startFailed')+' '+err.message;
    voiceErrors[l]=reason;
    if(progress && $('#exportError'))$('#exportError').textContent=languages[l]+' · '+reason;
    if(!dialog.open)notify(languages[l]+' · '+reason);
    return false;
  }finally{delete loading[l];voiceControls();}
}

function synthesisWorker(){
  let session,config,phonemeData,phonemeWasm,dictionaryURL;
  const toURL=(bytes,type)=>URL.createObjectURL(new Blob([bytes],{type}));
  async function setup(files){
    const read=data=>new TextDecoder().decode(data);
    const code=read(files.phonemes).replace(/\bexport\s+(?:default\s+createPiperPhonemize|\{\s*createPiperPhonemize\s*\})\s*;?/g,'');
    const phonemeURL=toURL([code,'\nself.makePhones=createPiperPhonemize;'].join(''),'text/javascript');
    const runtimeURL=toURL(files.ort,'text/javascript');
    importScripts(phonemeURL,runtimeURL);
    URL.revokeObjectURL(phonemeURL);URL.revokeObjectURL(runtimeURL);
    phonemeWasm=files.wasm;phonemeData=files.dictionary;
    dictionaryURL=toURL(phonemeData,'application/octet-stream');
    config=JSON.parse(read(files.config));
    const binary=toURL(files.engine,'application/wasm');
    ort.env.wasm.numThreads=1;
    ort.env.wasm.simd=true;
    ort.env.wasm.wasmPaths={'ort-wasm-simd.wasm':binary};
    session=await ort.InferenceSession.create(new Uint8Array(files.model),{executionProviders:['wasm']});
    URL.revokeObjectURL(binary);
  }
  async function generate({text,rate}){
    const ids=[];
    const mod=await self.makePhones({
      wasmBinary:phonemeWasm,
      locateFile:path=>path.endsWith('.data')?dictionaryURL:path,
      getPreloadedPackage:()=>phonemeData.slice(0),
      print:line=>{
        if(line.trim().startsWith('{'))ids.push(...JSON.parse(line).phoneme_ids);
      },
      printErr:line=>console.warn(line)
    });
    mod.callMain(['-l',config.espeak.voice,'--input',JSON.stringify([{text}]),'--espeak_data','/espeak-ng-data']);
    if(!ids.length)throw Error('NO_PHONEMES');
    const cfg=config.inference;
    const feeds={
      input:new ort.Tensor('int64',BigInt64Array.from(ids,BigInt),[1,ids.length]),
      input_lengths:new ort.Tensor('int64',BigInt64Array.of(BigInt(ids.length)),[1]),
      scales:new ort.Tensor('float32',Float32Array.of(cfg.noise_scale,cfg.length_scale/rate,cfg.noise_w),[3])
    };
    const result=await session.run(feeds);
    const pcm=result.output.data.slice();
    self.postMessage({pcm,hz:config.audio.sample_rate},[pcm.buffer]);
  }
  let pending=Promise.resolve();
  self.onmessage=({data})=>{
    pending=pending.then(async()=>{
      if(data.files)await setup(data.files);
      await generate(data);
    }).catch(error=>self.postMessage({error:String(error)}));
  };
}
const workerJobs={};
async function createVoiceWorker(l){
  const files={};
  for(const name of Object.keys(baseAssets))files[name]=await voiceFile(name);
  files.config=await voiceFile(l+'Config');
  files.model=await voiceFile(l);
  const src=URL.createObjectURL(new Blob(['('+synthesisWorker.toString()+')()'],{type:'text/javascript'}));
  const worker=new Worker(src);
  URL.revokeObjectURL(src);
  const jobs=[];
  function fail(error){
    worker.terminate();delete workerJobs[l];
    for(const job of jobs.splice(0)){clearTimeout(job.timer);job.reject(error);}
  }
  worker.onerror=event=>fail(Error(event.message));
  worker.onmessage=({data})=>{
    if(data.error)return fail(Error(data.error==='Error: NO_PHONEMES'?tr('phonemesFailed'):data.error));
    const job=jobs.shift();clearTimeout(job.timer);job.resolve(data);
  };
  return (text,rate)=>new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>fail(Error(tr('speechTimeout'))),60000);
    jobs.push({resolve,reject,timer});
    if(files.model){
      worker.postMessage({files,text,rate},Object.values(files));
      for(const name of Object.keys(files))delete files[name];
    }else worker.postMessage({text,rate});
  });
}
async function renderSpeech(text,l,rate){
  const render=await (workerJobs[l]??=createVoiceWorker(l));
  return render(text,rate);
}
