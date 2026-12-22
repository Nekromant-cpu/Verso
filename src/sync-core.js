// Shared by the hosted app and the protocol tests. Secrets are 256 random bits.
// Only a purpose-specific bearer token and authenticated ciphertext cross the network.
const syncEncoder=new TextEncoder();
const syncRandom=n=>crypto.getRandomValues(new Uint8Array(n));
function base64url(bytes){
  let raw='';
  for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(raw).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}
function bytesOf(text){
  return Uint8Array.from(atob(text.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
}
function syncSecret(text){
  if(typeof text!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(text)||base64url(bytesOf(text))!==text)throw Error('syncInvalid');
  return text;
}
async function syncKeys(secret,kind='vault'){
  const material=await crypto.subtle.importKey('raw',bytesOf(syncSecret(secret)),'HKDF',false,['deriveKey','deriveBits']);
  const context='motli/v1/'+kind+'/';
  const params=use=>({name:'HKDF',hash:'SHA-256',salt:syncEncoder.encode('motli-sync-v1'),info:syncEncoder.encode(context+use)});
  const token=base64url(new Uint8Array(await crypto.subtle.deriveBits(params('auth'),material,256)));
  const key=await crypto.subtle.deriveKey(params('data'),material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const aes=(iv,rev)=>({name:'AES-GCM',iv,additionalData:syncEncoder.encode(context+rev),tagLength:128});
  return {
    token,
    async seal(value,rev){
      const plain=syncEncoder.encode(JSON.stringify(value));
      const iv=syncRandom(12);
      const box=new Uint8Array(12+plain.length+16);
      box.set(iv);
      box.set(new Uint8Array(await crypto.subtle.encrypt(aes(iv,rev),key,plain)),12);
      if(box.length>637500)throw Error('syncLarge');
      return base64url(box);
    },
    async open(data,rev){
      try{
        const box=bytesOf(data);
        const plain=await crypto.subtle.decrypt(aes(box.slice(0,12),rev),key,box.slice(12));
        return JSON.parse(new TextDecoder().decode(plain));
      }catch{throw Error('syncInvalid');}
    }
  };
}
async function syncRequest(endpoint,keys,op,rev=0,data){
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),15000);
  try{
    const response=await fetch(endpoint,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
      referrerPolicy:'no-referrer',signal:controller.signal,
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+keys.token},
      body:JSON.stringify({op,rev,data})});
    if(!response.headers.get('Content-Type')?.startsWith('application/json'))throw Error('syncUnavailable');
    if(response.status===409)throw Error('syncConflict');
    if(response.status===404)throw Error(op==='claim'?'syncExpired':'syncMissing');
    if(response.status===413)throw Error('syncLarge');
    if(!response.ok)throw Error('syncUnavailable');
    const result=await response.json();
    if(op==='begin'?result.ready!==true:op==='stage'?result.tag!==data.tag:op==='part'||op==='claim'?typeof result.data!=='string':op==='offer'?!Number.isSafeInteger(result.expires):
      !Number.isSafeInteger(result.rev)||result.rev<1)throw Error('syncInvalid');
    return result;
  }finally{clearTimeout(timeout);}
}

// Project only learning content. Never serialize user settings, current round or keys.
function studyCopy(s){
  const folders=s.folders.map(({id,name,parent})=>({id,name,parent}));
  const cards=s.cards.map(({id,folder,fr,de,exfr,exde,star,due,level,reviewed})=>{
    const c={id,folder,fr,de,exfr,exde};
    if(star)c.star=true;
    if(due!=null){
      c.due=due;c.level=level;
      if(Number.isSafeInteger(reviewed))c.reviewed=reviewed;
    }
    return c;
  });
  return {folders,cards,days:{...s.days}};
}
function syncSnapshot({v,folders,cards,counts}){
  if(v!==1||!counts||Array.isArray(counts)||typeof counts!=='object')throw Error('syncInvalid');
  const days={};
  for(const [device,history] of Object.entries(counts)){
    if(!/^m[\da-f-]{36}$/.test(device)||!history||Array.isArray(history)||typeof history!=='object')throw Error('syncInvalid');
    for(const [d,n] of Object.entries(history)){
      if(!/^\d{4}-\d\d-\d\d$/.test(d)||!Number.isSafeInteger(n)||n<0||!Number.isSafeInteger((days[d]||0)+n))throw Error('syncInvalid');
      days[d]=(days[d]||0)+n;
    }
  }
  const clean=studyCopy(readState(JSON.stringify({...defaults(cards,folders,'all','sync'),days})));
  return {...clean,counts};
}
const sameSync=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const bySyncId=items=>new Map(items.map(item=>[item.id,item]));
function mergeItems(base,local,remote,combine){
  const old=bySyncId(base),mine=bySyncId(local),theirs=bySyncId(remote);
  const items=[];
  for(const id of new Set([...theirs.keys(),...mine.keys()])){
    const b=old.get(id),l=mine.get(id),r=theirs.get(id);
    // A deletion beats an unchanged item. A concurrent edit keeps the item.
    const chosen=sameSync(l,b)?r:sameSync(r,b)||sameSync(l,r)?l:!r||!l?l||r:combine(b,l,r);
    if(chosen)items.push(chosen);
  }
  return items;
}
function mergeSync({base,device,own},local,remote){
  const pick=(b,l,r)=>l===b?r:l;
  const folders=mergeItems(base.folders,local.folders,remote.folders,(b,l,r)=>({
    id:l.id,name:pick(b?.name,l.name,r.name),parent:pick(b?.parent,l.parent,r.parent)
  })).map(f=>({...f}));
  const index=bySyncId(folders);
  // Two independent moves must not create a parent cycle or orphan.
  for(const f of folders){
    const seen=new Set([f.id]);
    for(let id=f.parent;id;id=index.get(id).parent){
      if(!index.has(id)||seen.has(id)){f.parent='';break;}
      seen.add(id);
    }
  }
  const copies=[];
  const fields=['fr','de','exfr','exde'];
  const progress=c=>[c?.level,c?.due,c?.reviewed];
  const cards=mergeItems(base.cards,local.cards,remote.cards,(b,l,r)=>{
    if(fields.some(k=>l[k]!==r[k]&&l[k]!==b?.[k]&&r[k]!==b?.[k])){
      // Keep both versions on a real text conflict, including on an HTTP retry.
      if(!remote.cards.some(c=>c.id!==l.id && fields.every(k=>c[k]===l[k])&&c.folder===l.folder))
        copies.push({...l,id:newId()});
      return r;
    }
    const mineChanged=!sameSync(progress(l),progress(b));
    const theirsChanged=!sameSync(progress(r),progress(b));
    const latest=mineChanged&&(!theirsChanged||(l.reviewed||0)>(r.reviewed||0))?l:r;
    const c={...latest,star:pick(!!b?.star,!!l.star,!!r.star),folder:pick(b?.folder,l.folder,r.folder)};
    for(const k of fields)c[k]=pick(b?.[k],l[k],r[k]);
    if(c.fr!==latest.fr||c.de!==latest.de){
      delete c.due;delete c.level;delete c.reviewed;
    }
    return c;
  });
  cards.push(...copies);
  const fixed=cards.map(c=>index.has(c.folder)?c:{...c,folder:''});
  // Each browser owns a monotonic daily counter. Retrying an acknowledged
  // write after a lost response must never add the same answers a second time.
  const history={...remote.counts[device]};
  for(const [day,total] of Object.entries(local.days)){
    const delta=total-(base.days[day]||0);
    if(delta>0)history[day]=Math.max(history[day]||0,(own[day]||0)+delta);
  }
  const counts={...remote.counts};
  if(Object.keys(history).length)counts[device]=history;
  const next=syncSnapshot({v:1,cards:fixed,folders,counts});
  return {next,duplicates:copies.length};
}
function syncPayload({folders,cards,counts}){
  return {v:1,folders,cards,counts};
}
function applyStudy(s,study){
  const result={...s,...studyCopy(study)};
  const exists=new Set(result.cards.map(c=>c.id));
  result.picked=s.picked.filter(id=>exists.has(id));
  if(!['pick','all','stars'].includes(s.scope)&&!result.folders.some(f=>f.id===s.scope))result.scope='all';
  const current=s.round;
  if(!current||result.scope!==s.scope||!current.index&&!current.answers.length){
    result.round=makeRound(result);
  }else{
    const queue=[],answers=[];
    let index=0;
    for(const [i,id] of current.queue.entries()){
      if(!exists.has(id))continue;
      if(i<current.index)index++;
      if(i<current.answers.length)answers[queue.length]=current.answers[i];
      queue.push(id);
    }
    result.round=queue.length?{...current,queue,answers,index}:makeRound(result);
  }
  return readState(JSON.stringify(result));
}
