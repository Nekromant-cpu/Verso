// An opt-in connection is deliberately separate from shared decks and backups.
site.syncActive=()=>!!link;
const endpoint=new URL('api/sync',site.url);
const syncSaveDelay=6500,syncPollDelay=120000;
let link=null,syncError='',working=false,dirtySync=false;
let lastCheckSync=0,syncTimer,syncDue=0;
try{
  const saved=JSON.parse(site.initialSync||'null');
  delete site.initialSync;
  if(saved){
    syncSecret(saved.secret);
    if(!saved.base||!saved.device||!saved.own||!Number.isSafeInteger(saved.rev))throw Error();
    link=saved;
    dirtySync=!sameSync(studyCopy(state),link.base);
  }
}catch{syncError='syncLocal';}
function statusText(){
  if(working)return tr('syncBusy');
  if(syncError)return tr(syncError);
  if(!link)return tr('syncOff');
  if(dirtySync)return tr('syncPending');
  return tr('syncLast',new Date(link.time).toLocaleString(locale,{dateStyle:'short',timeStyle:'short'}));
}
function refreshSync(){
  for(const node of document.querySelectorAll('[data-sync-status]'))node.textContent=statusText();
  const usage=$('[data-sync-usage]');
  if(usage&&link)usage.textContent=tr('syncUsage',((link.bytes||0)/1e6).toLocaleString(locale,{maximumFractionDigits:2}));
  for(const node of document.querySelectorAll('.sync-page [data-sync-task]'))node.disabled=working;
}
function ensureSync(){
  if(blocked||dirty||!crypto.subtle||!window.isSecureContext)throw Error('syncLocal');
}
async function updateLink(next,replacement){
  ensureSync();
  const old=link,original=state;
  const stored=persistStudy(replacement?JSON.stringify(replacement):undefined,next);
  link=next;
  if(replacement){
    const previous=card();
    if($('#typed'))answer=$('#typed').value;
    state=replacement;
    if(!sameSync(previous,card()))resetSides();
    if(!['all','pick','stars'].includes(folder)&&!findFolder(folder))folder=state.scope;
    for(const id of selected)if(!findCard(id))selected.delete(id);
    render();
  }
  dirtySync=!!link&&!sameSync(studyCopy(state),link.base);
  try{await stored;}catch(error){
    link=old;
    if(replacement&&state===replacement&&!writing){state=original;resetSides();render();}
    throw error;
  }
}
function checkpoint(connection,remote,index){
  return {secret:connection.secret,device:connection.device,...index,base:studyCopy(remote),
    counts:remote.counts,own:remote.counts[connection.device]||{},time:Date.now()};
}
function editing(){
  return dialog.open && !dialog.querySelector('.sync-page,.settings');
}
async function pullIntoApp(connection,remote,index){
  if(editing())throw Error('syncPending');
  const local=studyCopy(state);
  const {next,duplicates}=mergeSync(connection,local,remote);
  const changed=!sameSync(local,studyCopy(next));
  await updateLink(checkpoint(connection,remote,index),changed?applyStudy(state,next):null);
  if(duplicates)notify(tr('syncCopies',duplicates));
}
const api=keys=>(op,rev,data)=>syncRequest(endpoint,keys,op,rev,data);
async function synchronize(){
  if(!link)return;
  const secret=link.secret;
  const keys=await syncKeys(secret),call=api(keys);
  const check=()=>{
    ensureSync();
    if(link?.secret!==secret)throw Error('otherTabs');
  };
  for(let tries=0;tries<3;tries++){
    try{
      check();
      const row=await call('get',link.counts?link.rev:0);
      check();
      if(row.rev<link.rev)throw Error('syncInvalid');
      if(row.rev!==link.rev||!link.counts){
        const {snapshot,index}=await downloadBlocks(call,keys,link,row);
        check();
        await pullIntoApp(link,snapshot,index);
      }
      if(!dirtySync){
        if(!row.data)link.time=Date.now();
        return;
      }
      const remote={...link.base,counts:link.counts};
      const {next}=mergeSync(link,studyCopy(state),remote);
      // A restored backup may predate counters already applied elsewhere.
      if(!sameSync(next.days,state.days))await updateLink(link,applyStudy(state,next));
      const index=await uploadBlocks(call,keys,link,next,check);
      check();
      await updateLink(checkpoint(link,next,index));
      return;
    }catch(error){
      if(error.message!=='syncConflict')throw error;
    }
  }
  throw Error('syncConflict');
}
async function createSync(){
  const connection={secret:base64url(syncRandom(32)),device:newId()};
  const keys=await syncKeys(connection.secret);
  const local=studyCopy(state);
  const initial={...local,counts:{[connection.device]:local.days}};
  if(link)throw Error('otherTabs');
  const index=await uploadBlocks(api(keys),keys,null,initial,ensureSync);
  try{await updateLink(checkpoint(connection,initial,index));}
  catch(error){
    await syncRequest(endpoint,keys,'delete',1).catch(()=>{});
    throw error;
  }
}
async function joinSync(secret){
  const keys=await syncKeys(secret);
  const row=await syncRequest(endpoint,keys,'get');
  const {snapshot:remote,index}=await downloadBlocks(api(keys),keys,null,row);
  if(link)throw Error('otherTabs');
  const base=studyCopy(readState($('#seed').textContent));
  const localCards=bySyncId(state.cards),localFolders=bySyncId(state.folders);
  base.cards=base.cards.filter(c=>localCards.has(c.id));
  base.folders=base.folders.filter(f=>localFolders.has(f.id));
  base.days=remote.days;
  await pullIntoApp({secret,device:newId(),base,own:{}},remote,index);
  if(dirtySync)await synchronize();
}
async function syncTask(job,done){
  if(working)return;
  cancelSyncTimer();
  working=true;
  const page=dialog.querySelector('.sync-page');
  const wasConnected=!!link;
  syncError='';
  refreshSync();
  try{
    const run=async()=>{await site.flush();ensureSync();return job();};
    const result=navigator.locks?await navigator.locks.request(syncSlot,run):await run();
    if(done&&page?.isConnected&&dialog.open)done(result);
  }catch(error){
    syncError=navigator.onLine===false?'syncOffline':
      ['syncExpired','syncMissing','syncLarge','syncInvalid','syncLocal','syncConflict','syncPending','otherTabs'].includes(error.message)?error.message:'syncUnavailable';
    if(!!link!==wasConnected && page?.isConnected)actions.sync();
  }finally{
    working=false;
    lastCheckSync=Date.now();
    // An edit can arrive while a different revision is being uploaded.
    // A failed attempt falls back to the regular poll, without a tight retry loop.
    if(syncError==='syncPending')queueSync(5000);
    else if(dirtySync&&!syncError)queueSync();
    else if(!document.hidden)queueSync(syncPollDelay);
    refreshSync();
  }
}
function cancelSyncTimer(){
  clearTimeout(syncTimer);
  syncDue=0;
}
function queueSync(delay=syncSaveDelay){
  if(!link||navigator.onLine===false)return;
  // Keep the earliest deadline. Another save must not postpone an upload.
  const due=Date.now()+delay;
  if(syncDue&&syncDue<=due)return;
  cancelSyncTimer();
  syncDue=due;
  syncTimer=setTimeout(()=>{
    syncDue=0;
    if(!link||navigator.onLine===false||document.hidden&&!dirtySync)return;
    if(working||editing()){queueSync(5000);return;}
    syncTask(synchronize);
  },delay);
}
site.onSaved=()=>{
  if(!link)return;
  dirtySync=!sameSync(link.base,studyCopy(state));
  if(dirtySync)queueSync(Date.now()-lastCheckSync>30000?100:syncSaveDelay);
  refreshSync();
};
window.addEventListener('online',()=>queueSync(250));
window.addEventListener('offline',()=>{
  cancelSyncTimer();
  if(link){syncError='syncOffline';refreshSync();}
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)site.stopScan?.();
  if(dirtySync||!document.hidden&&(!syncDue||Date.now()-lastCheckSync>15000))queueSync(100);
});
if(link)queueSync(600);

const syncStatus=()=>`<small data-sync-status role="status">${esc(statusText())}</small>`;
site.sync=()=>`<section class="app-version sync-card">
  <div class="row wrap">${button('sync',tr('syncTitle'),'rotate','text')}${syncStatus()}</div>
</section>`;
const taskButton=(action,label,style='primary')=>button(action,tr(label),'',style+' wide','data-sync-task');
const syncBack=()=>button('sync',tr('syncBack'),'left','quiet wide');
function syncPage(title,body){
  modal(tr(title),`<div class="sync-page">${body}${syncStatus()}</div>`);
  refreshSync();
}
actions.sync=()=>{
  syncError=link?syncError:'';
  syncPage('syncTitle',`<p>${tr('syncInfo')}</p>`+(link?`
    <div class="sync-size" data-sync-usage></div>
    ${taskButton('sync-now','syncNow')}
    ${taskButton('sync-qr','syncQR','outline')}
    ${taskButton('sync-secret','syncRecovery','outline')}
    <p class="note">${tr('syncAuto')}</p>
    <hr>
    ${taskButton('sync-stop','syncStop','quiet')}
    ${taskButton('sync-erase','syncErase','quiet danger')}`:`
    ${taskButton('sync-create','syncCreate')}
    ${taskButton('sync-join','syncJoin','outline')}
    <p class="note">${tr('syncHint')}</p>
    ${button('backup',tr('getBackup'),'download','text')}`)+
    button('settings',tr('backSettings'),'left','quiet wide'));
};
actions['sync-create']=()=>syncTask(createSync,actions['sync-secret']);
actions['sync-now']=()=>syncTask(synchronize);
actions['sync-secret']=()=>{
  if(!link)return;
  syncPage('syncRecovery',`<p>${tr('syncKeep')}</p>
    <textarea id="syncSecret" readonly rows="3" spellcheck="false" aria-label="${tr('syncRecovery')}"></textarea>
    ${button('sync-copy',tr('syncCopy'),'cards','primary wide')}
    ${syncBack()}`);
  $('#syncSecret').value='M1-'+link.secret;
};
actions['sync-copy']=async()=>{
  const field=$('#syncSecret');
  try{await navigator.clipboard.writeText(field.value);notify(tr('syncCopied'));}
  catch{field.focus();field.select();}
};
actions['sync-join']=()=>{
  syncPage('syncJoin',`<p>${tr('syncTrust')}</p>
    ${button('sync-scan',tr('syncScan'),'','primary wide')}
    <hr>
    <label>${tr('syncRecovery')}
      <input id="syncInput" type="password" maxlength="60" autocomplete="off" spellcheck="false" placeholder="M1-…">
    </label>
    ${taskButton('sync-use','syncMerge','outline')}${syncBack()}`);
};
actions['sync-use']=()=>syncTask(async()=>{
  const code=$('#syncInput').value.trim();
  if(!code.startsWith('M1-'))throw Error('syncInvalid');
  await joinSync(syncSecret(code.slice(3)));
},actions.sync);
actions['sync-stop']=()=>syncPage('syncStop',`<p>${tr('syncStopInfo')}</p>
  ${taskButton('sync-disconnect','syncStop')}${syncBack()}`);
actions['sync-disconnect']=()=>syncTask(()=>updateLink(null),actions.sync);
actions['sync-erase']=()=>syncPage('syncErase',`<p>${tr('syncEraseInfo')}</p>
  ${taskButton('sync-delete','syncErase','outline danger')}${syncBack()}`);
actions['sync-delete']=()=>syncTask(async()=>{
  const keys=await syncKeys(link.secret);
  ensureSync();
  await syncRequest(endpoint,keys,'delete',link.rev);
  await updateLink(null);
},actions.sync);

// Encode a single-use ticket, never the permanent recovery code or a URL.
// Nothing passes through a third-party scanner, image server or browser history.
const qrPrefix='MOTLI-PAIR-1:';
let closeQR,stopVideo,ticket;
site.stopScan=()=>{
  clearTimeout(closeQR);
  ticket=null;
  stopVideo?.();
  stopVideo=null;
};
actions['sync-qr']=()=>syncTask(async()=>{
  await synchronize();
  const secret=base64url(syncRandom(32));
  const keys=await syncKeys(secret,'ticket');
  const data=await keys.seal(link.secret,1);
  await syncRequest(endpoint,keys,'offer',0,data);
  return secret;
},secret=>{
  syncPage('syncQR',`<canvas id="pairQR" aria-label="${tr('syncQR')}"></canvas>
    <p>${tr('syncQRInfo')}</p>${syncBack()}`);
  const qr=qrcode(0,'M');
  qr.addData(qrPrefix+secret);qr.make();
  const canvas=$('#pairQR'),n=qr.getModuleCount();
  canvas.width=canvas.height=(n+8)*8;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='black';
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))ctx.fillRect((x+4)*8,(y+4)*8,8,8);
  closeQR=setTimeout(()=>{if(canvas.isConnected){actions.sync();notify(tr('syncExpired'));}},300000);
});
actions['sync-scan']=async()=>{
  syncPage('syncScan',`<video id="syncCamera" muted playsinline></video>
    <p>${tr('syncAim')}</p>${button('sync-join',tr('cancel'),'','outline wide')}`);
  const video=$('#syncCamera'),canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  let stream,timer,stopped=false;
  const stop=()=>{
    stopped=true;
    clearTimeout(timer);
    stream?.getTracks().forEach(track=>track.stop());
    video.srcObject=null;
  };
  site.stopScan=stop;
  function failed(){
    if(stopped)return;
    actions['sync-join']();
    syncError='syncNoCamera';refreshSync();
  }
  function frame(){
    if(stopped)return;
    if(!video.isConnected||!dialog.open||document.hidden){stop();return;}
    try{
      if(video.readyState>=2 && video.videoWidth){
        const scale=Math.min(1,800/Math.max(video.videoWidth,video.videoHeight));
        const w=canvas.width=Math.round(video.videoWidth*scale),h=canvas.height=Math.round(video.videoHeight*scale);
        ctx.drawImage(video,0,0,w,h);
        const code=jsQR(ctx.getImageData(0,0,w,h).data,w,h,{inversionAttempts:'dontInvert'})?.data;
        if(code?.startsWith(qrPrefix)){
          const secret=syncSecret(code.slice(qrPrefix.length));
          syncPage('syncJoin',`<p>${tr('syncTrust')}</p>
            ${taskButton('sync-claim','syncMerge')}${syncBack()}`);
          ticket=secret;
          return;
        }
      }
      timer=setTimeout(frame,200);
    }catch{failed();}
  }
  try{
    stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
    if(stopped){stop();return;}
    video.srcObject=stream;
    video.muted=true;
    await video.play();
    frame();
  }catch{failed();}
};
actions['sync-claim']=()=>syncTask(async()=>{
  const keys=await syncKeys(ticket,'ticket');
  const row=await syncRequest(endpoint,keys,'claim');
  await joinSync(syncSecret(await keys.open(row.data,1)));
},actions.sync);
