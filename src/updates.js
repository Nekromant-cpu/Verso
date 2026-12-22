// Offer a ready-to-use offline build without interrupting an open study round.
const banner=document.createElement('div');
banner.id='motliUpdate';
banner.setAttribute('aria-live','polite');
$('header').after(banner);
let registration,waiting,postponed=false,checking=false,activating=false;
let lastCheck=Date.now(),activationTimeout;
function updateButton(){
  if(waiting)return button('apply-update',activating?tr('updating'):tr('apply'),'rotate','primary',activating?'disabled':'');
  if(!registration)return '';
  return button('check-update',checking?tr('checking'):tr('checkUpdate'),'rotate','text',checking?'disabled':'');
}
function updateControls(){
  banner.innerHTML=waiting&&!postponed?`<div class="update-bar">
    <strong>${tr('ready')}</strong>
    <div class="row wrap">${updateButton()}${button('later',tr('later'),'','quiet',activating?'disabled':'')}</div>
  </div>`:'';
  const controls=$('#updateControls');
  if(controls)controls.innerHTML=updateButton();
}
site.refreshUpdates=updateControls;
site.updates=()=>`<section class="app-version">
  <div class="row wrap"><strong>Verso ${esc(version)}</strong>${button('releases',tr('whatsNew'),'smart','text')}</div>
  <div id="updateControls">${updateButton()}</div>
  ${site.backups()}
</section>`;
actions.releases=()=>{
  modal(tr('whatsNew'),`<div class="release-list">${releases.map(({version,changes})=>
    `<section><h3>Verso ${esc(version)}</h3><ul>${changes.map(change=>`<li>${esc(change[locale])}</li>`).join('')}</ul></section>`
  ).join('')}</div>${button('settings',tr('backSettings'),'left','outline wide')}`);
};
actions.later=()=>{postponed=true;updateControls();};
function resetActivation(reason){
  clearTimeout(activationTimeout);
  activating=false;
  updateControls();
  notify(reason);
}
actions['apply-update']=async()=>{
  if(activating||!waiting)return;
  try{await site.flush();}catch{return notify(tr('backupFirst'));}
  if(dirty||blocked)return notify(tr('backupFirst'));
  if(Object.keys(loading).length)return notify(tr('waitVoice'));
  if($('#typed')?.value && !confirm(tr('restartWarn')))return;
  activating=true;
  updateControls();
  try{
    waiting.postMessage({type:'motli-activate'});
    activationTimeout=setTimeout(()=>resetActivation(tr('closeAll')),12000);
  }catch{resetActivation(tr('reopen'));}
};
function watchWorker(worker){
  if(!worker)return;
  const changed=()=>{
    if(worker.state==='installed' && registration.active && registration.active!==worker){
      if(waiting!==worker)postponed=false;
      waiting=worker;
      checking=false;
      updateControls();
    }else if(worker.state==='activated' && checking){
      checking=false;
      updateControls();
    }else if(worker.state==='redundant'){
      if(worker===waiting)waiting=null;
      if(checking)notify(tr('failedUpdate'));
      checking=false;
      if(!registration.active)failed();
      updateControls();
    }
  };
  worker.addEventListener('statechange',changed);
  changed();
}
async function checkUpdate(manual){
  if(!registration || waiting || checking || activating)return;
  if(!manual && (document.hidden || Date.now()-lastCheck<3600000))return;
  lastCheck=Date.now();
  checking=true;
  updateControls();
  const slow=manual && setTimeout(()=>{
    if(checking && !waiting)notify(tr('background'));
  },8000);
  let deadline;
  try{
    // A stalled browser check must not disable the manual button forever.
    // A worker that finishes later still triggers the updatefound listener.
    await Promise.race([registration.update(),new Promise((_,reject)=>{
      deadline=setTimeout(reject,30000);
    })]);
    if(manual && !waiting && !registration.installing && !registration.waiting)notify(tr('latest'));
  }catch{
    if(manual)notify(tr('checkFailed'));
  }finally{
    clearTimeout(deadline);
    clearTimeout(slow);
    checking=false;
    updateControls();
  }
}
actions['check-update']=()=>checkUpdate(true);
const failed=()=>offlineStatus('noOffline');
if(!('serviceWorker' in navigator)){failed();return;}
const service=navigator.serviceWorker;
service.addEventListener('controllerchange',()=>{
  if(activating && service.controller===waiting){
    clearTimeout(activationTimeout);
    location.reload();
  }
});
service.addEventListener('message',event=>{
  if(activating && event.source===waiting && event.data?.type==='motli-other-windows'){
    resetActivation(tr('otherTabs'));
  }
});
try{
  const existing=await service.getRegistration(site.url);
  registration=existing?.scope===site.url && existing.active?.scriptURL===new URL('sw.js',site.url).href
    ?existing:await service.register('./sw.js',{updateViaCache:'none'});
  const first=!registration.active;
  registration.addEventListener('updatefound',()=>watchWorker(registration.installing));
  watchWorker(registration.waiting);
  watchWorker(registration.installing);
  updateControls();
  document.addEventListener('visibilitychange',()=>checkUpdate(false));
  window.addEventListener('online',()=>{lastCheck=0;checkUpdate(false);});
  setInterval(()=>checkUpdate(false),3600000);
  await service.ready;
  offlineStatus('offline');
  if(first&&!dirty&&!dialog.open)notify(tr('nowOffline'));
}catch{failed();}
