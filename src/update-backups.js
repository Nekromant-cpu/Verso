// Preserve the exact string from the previous build before startApp can
// validate, migrate, roll over a daily round or save anything. Store copies
// outside localStorage so a large collection doesn't use its quota twice.
const backupLimit=3;
function historyTransaction(prepare){
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open('motli-updates.'+key,1);
    let expired=false;
    let active;
    const timeout=setTimeout(()=>{
      expired=true;
      reject(Error(tr('storageError')));
      active?.abort();
    },8000);
    open.onupgradeneeded=()=>{
      open.result.createObjectStore('metadata');
      open.result.createObjectStore('backups',{autoIncrement:true});
    };
    open.onerror=()=>{clearTimeout(timeout);reject(open.error);};
    open.onsuccess=()=>{
      const db=open.result;
      if(expired){db.close();return;}
      const tx=db.transaction(['metadata','backups'],prepare?'readwrite':'readonly');
      active=tx;
      const copies=tx.objectStore('backups');
      const meta=tx.objectStore('metadata');
      let result;
      tx.oncomplete=()=>{clearTimeout(timeout);resolve(result);};
      tx.onabort=()=>{clearTimeout(timeout);reject(tx.error);};
      db.close();
      if(!prepare){
        const all=copies.getAll();
        all.onsuccess=()=>{result=all.result.reverse();};
        return;
      }
      // A single transaction serializes simultaneous starts in several tabs.
      // An aborted snapshot must not mark the new build as backed up.
      const current=meta.get('build');
      current.onsuccess=()=>{
        if(current.result===build)return;
        const raw=site.initialStudy;
        if(raw!=null){
          copies.add({raw,version,time:Date.now()});
          const ids=copies.getAllKeys();
          ids.onsuccess=()=>{
            for(const id of ids.result.slice(0,-backupLimit))copies.delete(id);
          };
        }
        meta.put(build,'build');
      };
    };
  });
}
async function prepareBackups(){
  try{
    await historyTransaction(true);
  }catch{
    const original=site.initialStudy;
    const warning=document.createElement('div');
    warning.className='backup-warning';
    warning.setAttribute('role','alert');
    site.refreshBackupWarning=()=>{
      warning.innerHTML=tr('autoFail')+' '+
        (original?button('save-original',tr('getPrevious'),'download','text'):tr('backupUnderShare'));
    };
    site.refreshBackupWarning();
    $('#warning').after(warning);
    actions['save-original']=()=>download(original,tr('fileBefore')+'.json','application/json');
  }
}
site.backups=()=>button('update-backups',tr('autoCopies'),'rotate','text backups-link');
actions['update-backups']=async()=>{
  modal(tr('autoCopies'),`<p>${tr('copyInfo',backupLimit)}</p>
    <div id="snapshots" aria-live="polite">${tr('loadingCopies')}</div>
    ${button('backup',tr('getCurrent'),'download','outline wide')}`);
  const list=$('#snapshots');
  try{
    const copies=await historyTransaction(false);
    if(!list.isConnected||!dialog.open)return;
    list.innerHTML=copies.map((copy,i)=>{
      const date=new Date(copy.time).toLocaleString(locale,{dateStyle:'medium',timeStyle:'short'});
      return `<section class="snapshot"><strong>${tr('before',esc(copy.version))}</strong>
        <small>${esc(date)}</small>
        <div class="row wrap">
          ${button('use-copy',tr('restore'),'rotate','text',`data-id="${i}"`)}
          ${button('save-copy',tr('download'),'download','text',`data-id="${i}"`)}
        </div></section>`;
    }).join('') || `<p>${tr('noCopies')}</p>`;
    list.addEventListener('click',event=>{
      const el=event.target.closest('button');
      if(!el)return;
      const copy=copies[el.dataset.id];
      if(el.dataset.action==='save-copy'){
        download(copy.raw,tr('fileBackup')+'-'+dayKey(copy.time)+'.json','application/json');
      }else{
        try{confirmRestore(readState(copy.raw));}
        catch{notify(tr('cannotRead'));}
      }
    });
  }catch{
    list.textContent=tr('unavailable');
  }
};
