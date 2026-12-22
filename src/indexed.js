// Existing update backups and active data share a database and a single
// revision counter. Only UI preferences still use localStorage on the web.
const syncSlot='motli.sync.v1';
let studyDB,studySeq=0,writing=0,persisted='',pending=Promise.resolve();
const dbName='motli-updates.'+key;
function openStudy(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(dbName,1);
    req.onupgradeneeded=()=>{
      req.result.createObjectStore('metadata');
      req.result.createObjectStore('backups',{autoIncrement:true});
    };
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>resolve(req.result);
  });
}
async function initializeStorage(){
  try{
    studyDB=await openStudy();
    studyDB.onversionchange=()=>studyDB.close();
    const [seq,raw,connection]=await new Promise((resolve,reject)=>{
      const tx=studyDB.transaction('metadata','readwrite'),meta=tx.objectStore('metadata');
      const seq=meta.get('seq'),study=meta.get('study'),sync=meta.get('sync');
      let migrated;
      sync.onsuccess=()=>{
        if(seq.result!==undefined)return;
        try{
          const previous=localStorage.getItem(key),link=localStorage.getItem(syncSlot);
          if(previous)readState(previous);
          if(link)JSON.parse(link);
          if(previous)meta.put(previous,'study');
          if(link)meta.put(link,'sync');
          meta.put(1,'seq');
          migrated=[1,previous,link];
        }catch{tx.abort();}
      };
      tx.oncomplete=()=>{
        if(migrated){
          // Remove the old secret only after the new transaction committed.
          try{
            if(localStorage.getItem(key)===migrated[1])localStorage.removeItem(key);
            if(localStorage.getItem(syncSlot)===migrated[2])localStorage.removeItem(syncSlot);
          }catch{}
        }
        resolve(migrated||[seq.result,study.result,sync.result]);
      };
      tx.onabort=()=>reject(tx.error);
    });
    studySeq=seq;
    persisted=raw||'';
    site.initialStudy=raw;
    site.initialSync=connection;
  }catch{
    blocked=true;
    try{site.initialStudy=localStorage.getItem(key);}catch{}
  }
}
function persistStudy(raw,connection){
  if(blocked||!studyDB)throw Error('syncLocal');
  if(connection===undefined&&raw===persisted&&!writing)return Promise.resolve();
  const tx=studyDB.transaction('metadata','readwrite');
  const meta=tx.objectStore('metadata');
  const seq=meta.get('seq');
  const savedLink=connection===undefined?undefined:connection===null?null:JSON.stringify(connection);
  writing++;
  let stale=false;
  pending=new Promise((resolve,reject)=>{
    seq.onsuccess=()=>{
      if(seq.result!==studySeq||blocked){stale=true;tx.abort();return;}
      if(raw!==undefined)meta.put(raw,'study');
      if(savedLink===null)meta.delete('sync');
      else if(savedLink!==undefined)meta.put(savedLink,'sync');
      meta.put(studySeq+1,'seq');
    };
    tx.oncomplete=()=>{
      writing--;
      studySeq++;
      if(raw!==undefined)persisted=raw;
      resolve();
    };
    tx.onabort=()=>{
      writing--;
      if(stale)blocked=true;
      dirty=true;
      $('#warning').hidden=false;
      showSaveWarning();
      if(stale)$('#warning').prepend(tr('otherTabs')+' ');
      reject(Error(stale?'otherTabs':'syncLocal'));
    };
  });
  // Synchronous UI events use the save warning. Explicit operations await
  // the same promise before reporting success or contacting Cloudflare.
  pending.catch(()=>{});
  return pending;
}
site.persist=raw=>persistStudy(raw);
site.flush=()=>pending;
site.pending=()=>writing>0;
await initializeStorage();
