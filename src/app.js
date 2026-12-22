const $ = selector => document.querySelector(selector);
const esc = value => String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const main=$('main'), dialog=$('dialog');
// Web-specific controls are registered only in the hosted version.
const site={};
const initial=readState($('#seed').textContent);
const key='motli.v1.'+initial.uid+(location.protocol==='file:'?location.pathname:'');
let state=initial, blocked=false, dirty=false;
let view='learn', back=false, hint=false, answer='', zoom=2, folder='', query='', selected=new Set();
let timer, restore, currentEdit='';
function startApp(){
  applyLanguage();
  try {
    const saved=site.persist?site.initialStudy:localStorage.getItem(key);
    if(saved) state=readState(saved);
  } catch {
    blocked=true;
  }
  if(!state.round || state.round.day!==dayKey()) state.round=makeRound(state);
  folder=state.scope;
  save();render();initVoices();
}
const findCard=id=>state.cards.find(c=>c.id===id);
const findFolder=id=>state.folders.find(f=>f.id===id);
const scopeName=id=>folderName(findFolder(id)) ?? ({all:tr('all'),pick:tr('picked'),stars:tr('stars')})[id] ?? tr('all');
const card=()=>findCard(state.round.queue[state.round.index]);
const frontLang=()=>state.reverse?'de':'fr';
const backLang=()=>state.reverse?'fr':'de';
const lang=()=>back?backLang():frontLang();
const button=(action,label,symbol='',style='',attrs='')=>`<button type="button" class="${style}" data-action="${action}" ${attrs}>${symbol?icon(symbol):''}${label}</button>`;
const ib=(action,symbol,label,style='',attrs='')=>button(action,'',symbol,'icon '+style,`title="${esc(label)}" aria-label="${esc(label)}" ${attrs}`);
const flag=l=>`<i class="flag ${l}" aria-hidden="true"></i>`;
const option=(id,name,sel)=>`<option value="${id}" ${sel===id?'selected':''}>${esc(name)}</option>`;
const countLabel=n=>n===1?tr('oneCard'):tr('cards',n);

function storeStudy(next){
  const raw=JSON.stringify(next);
  if(site.persist)return site.persist(raw);
  localStorage.setItem(key,raw);
}
function save(){
  try {
    if(blocked) throw Error();
    storeStudy(state);
    dirty=false;
  } catch { dirty=true; }
  $('#warning').hidden=!dirty;
  if(dirty) showSaveWarning();
  else site.onSaved?.();
}
function showSaveWarning(){
  $('#warning').innerHTML=tr('saveProblem')+' '+button('backup',tr('getBackup'),'','text');
}
window.addEventListener('beforeunload',event=>{if(dirty||site.pending?.()){event.preventDefault();event.returnValue=true;}});
function notify(message){
  clearTimeout(timer);
  const el=$('#toast');
  (dialog.open?dialog:document.body).append(el);
  el.textContent=message;
  el.hidden=false;
  timer=setTimeout(()=>el.hidden=true,4200);
}
function closeDialog(){
  site.stopScan?.();
  dialog.querySelector('.sync-page')?.remove();
  stopSpeaking();
  if($('#toast')) document.body.append($('#toast'));
  dialog.close();
}
function modal(title,content){
  site.stopScan?.();
  if($('#toast')) document.body.append($('#toast'));
  dialog.innerHTML=`<div class="modal-head"><h2 id="modalHeading">${title}</h2>${ib('close','close',tr('close'))}</div>${content}`;
  if(!dialog.open) dialog.showModal();
  dialog.scrollTop=0;
  dialog.querySelector('[autofocus]')?.focus();
}
function renderHeader(){
  const tabs=[['learn',tr('learn'),'book'],['library',tr('library'),'cards'],['stats',tr('progress'),'chart']];
  $('header').innerHTML=`<div class="top">
  ${button('learn',logo+'Verso','','brand',`aria-label="${tr('home')}"`)}
  <nav>${tabs.map(([id,text,sym])=>button(id,text,sym,view===id?'active':'',view===id?'aria-current="page"':'')).join('')}</nav>
  <div class="actions">${button('share',`<span>${tr('share')}</span>`,'share','outline',`aria-label="${tr('shareLabel')}" title="${tr('shareLabel')}"`)}
  ${button('add',`<span>${tr('newCard')}</span>`,'plus','primary',`aria-label="${tr('newCard')}"`)}
  ${ib('settings','gear',tr('settings'))}</div></div>`;
}
function render(){
  renderHeader();
  if(view==='learn') renderLearn();
  if(view==='library') renderLibrary();
  if(view==='stats') renderStats();
}
function go(next){
  closeDialog();
  if(next==='library' && view!=='library'){
    folder=state.scope;query='';selected.clear();
  }
  view=next;
  render();
  window.scrollTo(0,0);
}
function resetSides(){stopSpeaking();back=false;hint=false;answer='';}
function start(scope=state.scope,first=''){
  state.scope=scope;
  state.round=makeRound(state);
  if(first) {
    const q=state.round.queue;
    if(!q.includes(first)) q.unshift(first);
    else state.round.queue=q.slice(q.indexOf(first)).concat(q.slice(0,q.indexOf(first)));
  }
  resetSides();save();go('learn');
}
function navigate(step){
  const r=state.round;
  if(r.index+step<0 || r.index+step>r.queue.length) return;
  r.index+=step;
  resetSides();save();renderLearn();
}
function flip(){
  if(!card())return;
  stopSpeaking();
  if(!back) answer=$('#typed')?.value.trim()||'';
  back=!back;hint=false;
  renderLearn(true);
  if(back && state.auto) speak(card()[lang()],lang());
}
function grade(n){
  if(!back||!card())return;
  if(state.round.answers[state.round.index])return navigate(1);
  rateCard(state,n);
  resetSides();save();renderLearn();
}
const modeIcons={smart:'smart',order:'layers',write:'edit'};
function renderLearn(animate=false){
  const r=state.round, c=card(), length=r.queue.length;
  const mode=tr(state.shuffled&&state.mode!=='write'?'random':modes[state.mode]);
  const modeLabel=tr('studyMode')+' · '+mode;
  const heading=`<div class="learn-head">
    <h1>${button('choose',`<span>${esc(scopeName(state.scope))}</span>${icon('down',21)}`,'','title-btn',`title="${tr('chooseDeck')}"`)}</h1>
    <div class="tools">${button('mode',`<span>${mode}</span>${icon('down',16)}`,modeIcons[state.mode],'outline mode',`aria-label="${modeLabel}" title="${modeLabel}"`)}
    ${ib('shuffle','shuffle',state.shuffled?tr('unshuffle'):tr('shuffle'),'outline '+(state.shuffled?'enabled':''),`aria-pressed="${state.shuffled}"`)}</div></div>`;
  if(!c) {
    const rated=r.answers.filter(Boolean).length;
    const correct=r.answers.filter(n=>n===3).length;
    main.innerHTML=`<section class="study">${heading}<div class="empty finish"><div class="medal">${icon(length?'check':'cards',40)}</div>
      <h2>${length?tr('endTitle'):tr('noCards')}</h2><p>${length?tr('summary',rated,correct,length-rated):tr('emptyHelp')}</p>
      <div class="row wrap">${length?button('prev',tr('back'),'left','outline')+button('restart',tr('restart'),'rotate','primary'):button('choose',tr('pickDeck'),'folder','outline')+button('add',tr('newCard'),'plus','primary')}</div></div></section>`;
    return;
  }
  const pos=r.index+1, current=lang(), example=c['ex'+current], writing=state.mode==='write';
  const grading=back&&!r.answers[r.index];
  const word=c[current].replace(/ ([!?:;])/g,' $1');
  const size=word.length>110?'huge':word.length>54?'long':word.length>23?'sentence':word.length>13?'phrase':'';
  const typedCorrect=normalize(answer)===normalize(c[backLang()]);
  const help=c[backLang()].replace(/(\p{L})\p{L}*/gu,w=>w[0]+'·'.repeat(w.length-1));
  main.innerHTML=`<section class="study">
    ${heading}
    <div class="progress-row"><div class="track" role="progressbar" aria-label="${tr('position')}" aria-valuenow="${pos}" aria-valuemin="1" aria-valuemax="${length}"><div style="width:${100*pos/length}%"></div></div><span>${pos} <em>/ ${length}</em></span></div>
    <div class="stack">
    <article class="card ${animate?'turn':''} ${back?'back':''} ${writing?'writing':''}" data-action="flip" aria-label="${tr('flip')}">
      <div class="card-top"><span class="badge">${flag(current)}${languages[current]}</span>
        <div class="row">${ib('edit','edit',tr('editCard'))}${ib('star','star',c.star?tr('unstar'):tr('star'),c.star?'starred':'',`aria-pressed="${!!c.star}"`)}</div></div>
      <div class="face">
        <h2 class="word ${size}" lang="${current}" aria-live="polite">${esc(word)}</h2>
        ${ib('speak','volume',tr(current==='fr'?'readFr':'readDe'),'speaker')}
        ${back && writing && answer?`<div class="feedback ${typedCorrect?'correct':''}">${typedCorrect?tr('correct'):tr('yourInput',esc(answer))}</div>`:''}
        ${back && example?`<button class="example" data-action="example" lang="${current}">${esc(example)} ${icon('volume',17)}</button>`:''}
        ${writing && !back?`<input id="typed" autocomplete="off" maxlength="300" spellcheck="false" aria-label="${tr('answer')}" placeholder="${tr(backLang()==='fr'?'typeFr':'typeDe')}" value="${esc(answer)}">`:''}
        ${!back && hint?`<div class="clue"><b>${esc(help)}</b>${example?`<button class="example" lang="${current}" data-action="example">${esc(example)} ${icon('volume',16)}</button>`:''}</div>`:''}
      </div>
    </article></div>
    <div class="card-controls">
      ${ib('prev','left',tr('previous'),'circle',r.index===0?'disabled':'')}
      ${!grading?button('flip',back?tr('front'):writing?tr('check'):tr('flip'),'rotate','primary turn-btn'):
        `<div class="grades">${button('again',tr('again'),'rotate','again')}${button('unsure',tr('unsure'),'','unsure')}${button('known',tr('known'),'check','known')}</div>`}
      ${ib('next','right',pos===length?tr('end'):tr('next'),'circle')}
    </div>
    <div class="learn-options">
      ${button('auto',`<span class="switch ${state.auto?'on':''}"></span>${icon('volume',18)}<span>${tr('speakBack')}</span>`,'','quiet auto',`role="switch" aria-checked="${state.auto}" aria-label="${tr('autoBack')}" title="${tr('autoBack')}"`)}
      ${button('direction',`${flag(frontLang())}${frontLang().toUpperCase()} ${icon('swap',17)} ${flag(backLang())}${backLang().toUpperCase()}`,'','quiet direction',`title="${tr('direction')}" aria-label="${tr('direction')} · ${languages[frontLang()]} → ${languages[backLang()]}"`)}
      ${!back?button('hint',hint?tr('hideHint'):tr('hint'),'hint','quiet') : grading?button('flip',tr('front'),'rotate','quiet'):''}
    </div>
    ${r.extra?`<p class="extra">${tr('extra')}</p>`:''}
    </section>`;
  if(writing && !back) $('#typed').focus({preventScroll:true});
  prepareAnswer();
}

function folderList(parent='',indent=0,result=[]) {
  for(const f of state.folders.filter(item=>item.parent===parent)){
    result.push({...f,name:folderName(f),indent});
    folderList(f.id,indent+1,result);
  }
  return result;
}
function folderOptions(chosen,excluded=new Set()){
  return option('',tr('unfiled'),chosen)+folderList().filter(f=>!excluded.has(f.id)).map(f=>option(f.id,'　'.repeat(f.indent)+f.name,chosen)).join('');
}
function scopes(extra=false){
  return [{id:'all',name:tr('all'),indent:0},{id:'stars',name:tr('stars'),indent:0},...(state.picked.length&&extra?[{id:'pick',name:tr('picked'),indent:0}]:[]),...folderList()];
}
function folderMenu(current,choose){
  return scopes(true).map(f=>{
    const sym=f.id==='stars'?'star':f.id==='all'?'layers':f.id==='pick'?'check':'folder';
    const meta=findFolder(f.id);
    return `<div class="folder-line ${current===f.id?'active':''}" style="--level:${Math.min(4,f.indent)}">
      ${button(choose?'start-scope':'filter',`<span>${esc(f.name)}</span><small>${contents(state,f.id).length}</small>`,sym,'',`data-id="${f.id}"`)}
      ${!choose&&meta?ib('folder-edit','dots',tr('editFolder'),'',`data-id="${f.id}"`):''}
      </div>`;
  }).join('');
}
function chooseScope(){
  modal(tr('chooseDeck'),`<div class="list">${folderMenu(state.scope,true)}</div><hr>${button('library',tr('manage'),'grid','outline wide')}`);
}
function chooseMode(){
  const labels={smart:tr('smartHelp'),order:tr('orderHelp'),write:tr('writingHelp')};
  modal(tr('studyMode'),`<div class="list">${Object.entries(modes).map(([m,title])=>button('set-mode',`<span><b>${tr(title)}</b><small>${labels[m]}</small></span>${state.mode===m?icon('check'):''}`,modeIcons[m],'choice '+(state.mode===m?'active':''),`data-id="${m}" aria-pressed="${state.mode===m}"`)).join('')}</div>
    <p class="note">${tr('intervals')}</p>`);
}
function renderLibrary(){
  main.innerHTML=`<section class="library">
    <div class="page-head"><h1>${tr('library')}</h1><div class="row">${button('folder-new',tr('newFolder'),'plus','outline')}${button('bulk',tr('paste'),'layers','outline')}</div></div>
    <div class="workspace">
      <aside><h2 class="aside-heading">${tr('folderList')}</h2>${folderMenu(folder,false)}</aside>
      <div class="collection">
      <div class="filter-head">
        ${button('folders',`<span>${esc(scopeName(folder))}</span>${icon('down',16)}`,'folder','outline fold-mobile')}
        <label class="search">${icon('search',19)}<input type="search" id="search" placeholder="${tr('search')}" aria-label="${tr('search')}" value="${esc(query)}"></label>
        <div class="zoom">${ib('smaller','minus',tr('smaller'),'',zoom===0?'disabled':'')}${icon('grid',17)}${ib('bigger','plus',tr('bigger'),'',zoom===3?'disabled':'')}</div>
      </div>
      <div id="selection"></div>
      <div id="cards"></div>
      </div>
    </div>
    </section>`;
  renderGrid();
}
const filtered=()=>{
  const pool=contents(state,folder),needle=normalize(query);
  return needle?pool.filter(c=>normalize(c.fr+' '+c.de).includes(needle)):pool;
};
let gridLimit=120,lastFilter='';
function renderGrid(){
  const filter=JSON.stringify([folder,query]);
  if(filter!==lastFilter){gridLimit=120;lastFilter=filter;}
  const rows=filtered(), n=selected.size;
  const all=rows.length&&rows.every(c=>selected.has(c.id));
  $('#selection').innerHTML=`<label class="inline"><input id="selectAll" type="checkbox" ${all?'checked':''} ${!rows.length?'disabled':''}> ${n?tr('selected',n):countLabel(rows.length)}</label>
    <div class="row">${n?ib('clear','close',tr('unselect'))+ib('move','folder',tr('move'))+ib('share-pick','share',tr('shareSelection')):''}
    ${button('study',n?tr('studySelected'):tr('learn'),'play','primary compact',n||rows.length?'':'disabled')}</div>`;
  $('#cards').className='grid zoom'+zoom;
  $('#cards').innerHTML=rows.slice(0,gridLimit).map(c=>`<div class="mini ${selected.has(c.id)?'picked':''}">
    <div class="mini-top">
      <input type="checkbox" aria-label="${tr('selectCard',esc(c.fr))}" value="${c.id}" data-pick ${selected.has(c.id)?'checked':''}>
      <small>${esc(folderName(findFolder(c.folder))||tr('unfiled'))}</small>
      ${ib('star','star',c.star?tr('unstar'):tr('star'),c.star?'starred':'',`data-id="${c.id}"`)}
      ${ib('edit','edit',tr('editCard'),'',`data-id="${c.id}"`)}
    </div>
    <button class="mini-main" data-action="single" data-id="${c.id}" title="${tr('startHere')}"><strong lang="fr">${esc(c.fr)}</strong><span lang="de">${esc(c.de)}</span></button>
    <div class="mini-bottom">${button('play-fr',flag('fr'),'volume','',`data-id="${c.id}" aria-label="${tr('readFr')}"`)}${button('play-de',flag('de'),'volume','',`data-id="${c.id}" aria-label="${tr('readDe')}"`)}</div>
    </div>`).join('') || `<div class="empty"><h2>${query?tr('noResults'):tr('empty')}</h2>${query?button('clear-search',tr('clearSearch'),'close','outline'):button('add',tr('newCard'),'plus','primary')}</div>`;
  if(rows.length>gridLimit)$('#cards').insertAdjacentHTML('beforeend',button('more-cards',tr('loadMore'),'down','outline wide more-cards'));
}
function currentFolder(){
  const f=view==='library'?folder:state.scope;
  return findFolder(f)?f:'';
}
function cardForm(id){
  const c=findCard(id);
  currentEdit=c?.id||'';
  const fields=(['fr','de']).map(l=>`<label><span>${flag(l)}${languages[l]}</span>
    <input name="${l}" lang="${l}" placeholder="${l==='fr'?tr('frPlaceholder'):tr('dePlaceholder')}" value="${esc(c?.[l])}" maxlength="300" required ${l==='fr'?'autofocus':''}></label>`).join('');
  modal(c?tr('editCard'):tr('newCard'),`<form id="cardForm">
    ${fields}
    <label>${tr('folder')}<select name="folder">${folderOptions(c?.folder??currentFolder())}</select></label>
    <details ${c?.exfr||c?.exde?'open':''}><summary>${tr('examples')}</summary>
      <label>${tr('frSentence')}<input lang="fr" name="exfr" maxlength="500" value="${esc(c?.exfr)}"></label>
      <label>${tr('deSentence')}<input lang="de" name="exde" maxlength="500" value="${esc(c?.exde)}"></label>
    </details>
    <div class="form-actions">${c?ib('delete','trash',tr('deleteCard'),'danger'):''}${button('close',tr('cancel'),'','quiet')}<button class="primary" type="submit">${tr('save')}</button></div>
    </form>`);
}
function folderForm(id){
  const f=findFolder(id);
  currentEdit=f?.id||'';
  modal(f?tr('editFolder'):tr('newFolder'),`<form id="folderForm">
    <label>${tr('name')}<input name="name" maxlength="80" placeholder="${tr('folderPlaceholder')}" required autofocus value="${esc(folderName(f))}"></label>
    <label>${tr('parent')}<select name="parent">${folderOptions(f?.parent??currentFolder(),f?branch(state.folders,f.id):new Set())}</select></label>
    <div class="form-actions">${f?ib('folder-delete','trash',tr('removeFolder'),'danger'):''}${button('close',tr('cancel'),'','quiet')}<button class="primary" type="submit">${tr('save')}</button></div>
  </form>`);
}
function removeFolder(){
  const f=findFolder(currentEdit);
  for(const sub of state.folders) if(sub.parent===f.id)sub.parent=f.parent;
  for(const c of state.cards) if(c.folder===f.id)c.folder=f.parent;
  state.folders=state.folders.filter(item=>item.id!==f.id);
  if(folder===f.id) folder=f.parent||'all';
  if(state.scope===f.id) state.scope=f.parent||'all';
  modified(tr('removed'));
}
function removeCard(){
  state.cards=state.cards.filter(c=>c.id!==currentEdit);
  state.picked=state.picked.filter(id=>id!==currentEdit);
  selected.delete(currentEdit);
  modified(tr('deleted'));
}
function modified(message,first){
  closeDialog();
  resetSides();
  const previous=first??state.round.queue[state.round.index];
  state.round=makeRound(state);
  const index=state.round.queue.indexOf(previous);
  if(index>=0){
    const q=state.round.queue;
    state.round.queue=q.slice(index).concat(q.slice(0,index));
  }
  save();render();notify(message);
}
function bulkForm(){
  modal(tr('paste'),`<form id="bulkForm"><p>${tr('bulkHelp')}</p>
    <label>${tr('cardsTitle')}<textarea rows="7" autofocus required name="list" placeholder="le soleil ; die Sonne&#10;la lune ; der Mond"></textarea></label>
    <label>${tr('folder')}<select name="folder">${folderOptions(currentFolder())}</select></label>
    <div class="form-actions">${button('close',tr('cancel'),'','quiet')}<button class="primary" type="submit">${tr('addCards')}</button></div></form>`);
}
function moveForm(){
  modal(tr('move'),`<form id="moveForm"><label>${tr('destination',countLabel(selected.size))}<select name="folder">${folderOptions(currentFolder())}</select></label>
    <div class="form-actions">${button('close',tr('cancel'),'','quiet')}<button class="primary" type="submit">${tr('moveHere')}</button></div></form>`);
}
dialog.addEventListener('submit',e=>{
  e.preventDefault();
  const data=Object.fromEntries(new FormData(e.target));
  for (const k in data) data[k]=data[k].trim();
  if(e.target.id==='folderForm'){
    if(!data.name)return notify(tr('enterName'));
    if(currentEdit){
      const current=findFolder(currentEdit);
      if(data.name===folderName(current))data.name=current.name;
      Object.assign(current,data);
    }
    else state.folders.push({id:newId(),...data});
    modified(tr('folderSaved'));
  }
  if(e.target.id==='cardForm'){
    if(!data.de || !data.fr)return notify(tr('fillBoth'));
    const c=findCard(currentEdit);
    if(c){
      if(data.fr!==c.fr || data.de!==c.de) {delete c.level;delete c.due;delete c.reviewed;}
      Object.assign(c,data);
    }else{
      currentEdit=newId();
      state.cards.push({id:currentEdit,...data});
    }
    if(view==='library'){query='';folder=data.folder||'all';}
    if(view==='learn' && !contents(state,state.scope).some(c=>c.id===currentEdit))state.scope=data.folder||'all';
    modified(tr('saved'),currentEdit);
  }
  if(e.target.id==='bulkForm'){
    const cards=[];
    for(const [index,line] of data.list.split(/\r?\n/).entries()){
      if(!line.trim())continue;
      const pair=line.split(line.includes('\t')?'\t':';').map(t=>t.trim());
      if(pair.length!==2||pair.some(v=>!v||v.length>300))return notify(tr('lineError',index+1));
      cards.push({fr:pair[0],de:pair[1],folder:data.folder,id:newId(),exfr:'',exde:''});
    }
    if(!cards.length)return notify(tr('pasteEmpty'));
    state.cards.push(...cards);folder=data.folder||'all';query='';
    modified(tr('added',countLabel(cards.length)));
  }
  if(e.target.id==='moveForm'){
    for(const c of state.cards)if(selected.has(c.id))c.folder=data.folder;
    selected.clear();folder=data.folder||'all';query='';
    modified(tr('cardsMoved'));
  }
});

function renderStats(){
  const cards=state.cards;
  const safe=cards.filter(c=>c.level>=3).length;
  const learning=cards.filter(c=>c.due&&c.level<3).length;
  const due=cards.filter(c=>!c.due||c.due<=Date.now()).length;
  const percent=cards.length?Math.round(safe/cards.length*100):0;
  const week=Array.from({length:7},(_,i)=>{
    const d=new Date();d.setDate(d.getDate()-6+i);
    return [d.toLocaleDateString(locale,{weekday:'short'}),state.days[dayKey(d)]||0];
  });
  const max=Math.max(1,...week.map(([,n])=>n));
  main.innerHTML=`<section class="stats">
    <div class="page-head"><h1>${tr('progress')}</h1>${button('study-all',due?tr('studyNow'):tr('keepGoing'),'play','primary')}</div>
    <div class="overview">
      <div class="panel"><h2>${tr('yourCards')}</h2><div class="numbers">
        <div class="ring" style="--percent:${percent}%"><b>${percent}%<small>${tr('mastered')}</small></b></div>
        <div class="legend">${[[tr('masteredLabel'),safe],[tr('learning'),learning],[tr('new'),cards.length-learning-safe]].map(([label,n])=>`<div>${label}<b>${n}</b></div>`).join('')}</div>
      </div><p class="note">${tr('dueInfo',due,cards.length)}</p></div>
      <div class="panel"><h2>${tr('week')}</h2><div class="bars">${week.map(([label,n])=>`<div><b>${n}</b><div style="height:${Math.max(3,95*n/max)}px"></div>${label}</div>`).join('')}</div>
      <p class="note">${tr('ratings')}</p></div>
    </div>
    <div class="panel"><h2>${tr('byFolder')}</h2>
      ${folderList().map(f=>{ const pool=contents(state,f.id), done=pool.filter(c=>c.level>=3).length;
        return `<button data-id="${f.id}" data-action="start-scope" class="progress-item" style="--level:${Math.min(4,f.indent)}">${icon('folder')}<span>${esc(f.name)}</span><div class="track"><div style="width:${100*done/(pool.length||1)}%"></div></div><small>${done} / ${pool.length} ${tr('mastered')}</small>${icon('right',17)}</button>`;
      }).join('')||`<p class="note">${tr('noFolders')}</p>`}
    </div></section>`;
}

// Capture the untouched shell before rendering. Exports never contain the open form or screen.
const template=document.documentElement.cloneNode(true);
function htmlCopy(snapshot){
  template.querySelector('#seed').textContent=JSON.stringify(snapshot).replaceAll('<','\\u003c');
  return '<!DOCTYPE html>\n'+template.outerHTML;
}
function download(content,filename,type){
  const el=document.createElement('a');
  const url=URL.createObjectURL(content instanceof Blob?content:new Blob([content],{type}));
  el.href=url;el.download=filename;
  document.body.append(el);el.click();el.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function shareDialog(pick=false){
  const choose=pick?'selection':view==='library'?folder:state.scope;
  const platform=site.url?'verso':/^Win/.test(navigator.platform)?'win':/^Linux x86_64$/.test(navigator.platform)?'linux':'html';
  const cards=`<p>${tr('shareHelp')}</p>
    <select id="shareScope" aria-label="${tr('shareScope')}">
      ${selected.size?option('selection',tr('selection')+' · '+countLabel(selected.size),choose):''}
      ${scopes(true).map(f=>option(f.id,'　'.repeat(f.indent)+f.name+' · '+countLabel(contents(state,f.id).length),choose)).join('')}
    </select>
    <label>${tr('format')}
      <select id="shareFormat" aria-describedby="formatInfo">
        ${option('verso',tr('versoFile'),platform)}
        ${option('win',tr('windowsFile'),platform)}
        ${option('linux',tr('linuxFile'),platform)}
        ${option('html',tr('htmlFile'),platform)}
      </select>
    </label>
    <p class="note" id="formatInfo"></p>
    <div id="voiceOption"><label class="inline"><input type="checkbox" id="includeVoices" aria-describedby="bundleNote" ${embedded.has('fr')&&embedded.has('de')?'checked':''}>${tr('includeVoices')}</label>
    <p id="bundleNote" class="note">${installed.size===2?tr('bothVoices'):tr('voiceSources')} ${tr('sizeInfo')}</p></div>
    ${button('export',tr('export'),'download','primary wide')}
    <p id="exportError" role="alert" class="download-error"></p>`;
  const backups=`<p>${tr('backupHelp')}</p>
    <div class="row wrap">${button('backup',tr('backup'),'download','outline')}${button('restore',tr('openBackup'),'folder','outline')}</div>
    <input type="file" id="file" hidden accept=".json,application/json">
    ${site.backups?.()||''}`;
  modal(tr('shareHeading'),`<div class="share-body">
    ${disclosure('shareCards','cards',cards,pick?'shareCards':'')}
    ${button('import-deck',tr('openDeck'),'folder','wide')}
    <input type="file" id="deckFile" hidden>
    ${disclosure('personal','download',backups)}
    ${!pick && site.share?disclosure('shareApp','share',site.share()):''}
    </div>`);
  formatHint();
}
function formatHint(){
  $('#voiceOption').hidden=$('#shareFormat').value==='verso';
  $('#formatInfo').textContent={
    verso:tr('versoHelp'),
    win:tr('windowsHelp'),
    linux:tr('linuxHelp'),
    html:tr('htmlHelp')
  }[$('#shareFormat').value];
}
async function exportCards(){
  const target=$('#shareScope').value;
  const format=$('#shareFormat').value;
  const ext={win:'exe',linux:'AppImage',html:'html'}[format];
  const source=target==='selection'?{...state,picked:[...selected]}:state;
  const copy=shareCopy(source,target==='selection'?'pick':target,newId());
  if(!copy.cards.length)return notify(tr('chooseOne'));
  if(format==='verso'){
    const name=target==='selection'?tr('selection'):scopeName(target);
    download(JSON.stringify(deckFile(copy,name)),tr('fileCards')+'.verso','application/octet-stream');
  }else if($('#includeVoices').checked){
    const btn=$('[data-action="export"]');
    const previous=btn.innerHTML;
    $('#exportError').textContent='';
    const active=()=>dialog.open&&btn.isConnected;
    const progress=status=>{btn.textContent=status;};
    btn.disabled=true;
    try{
      for(const l of Object.keys(packages)){
        if(!active() || !await installVoice(l,progress))return;
        copy.voices[l]='piper';
      }
      if(!active())return;
      progress(tr('creating'));
      const file=await bundleVoices(htmlCopy(copy));
      if(!active())return;
      download(desktopFile(format,copy.uid,file),tr('fileVoices')+'.'+ext);
    }catch(error){
      console.warn(error);
      notify(tr('exportError'));
      return;
    }finally{btn.innerHTML=previous;btn.disabled=false;}
  }else download(desktopFile(format,copy.uid,htmlCopy(copy)),tr('fileCards')+'.'+ext);
  closeDialog();notify(tr('exported',countLabel(copy.cards.length)));
}
async function loadDeck(input){
  const file=input.files[0];
  if(!file)return;
  input.value='';
  try{
    const deck=readDeck(await file.text());
    if(!input.isConnected || !dialog.open)return;
    modal(tr('addDeck'),`<p>${tr('importInfo',esc(deck.name),countLabel(deck.cards.length))}</p>
      <div class="form-actions">${button('close',tr('cancel'),'','quiet')}<button type="button" class="primary" id="addDeck">${tr('add')}</button></div>`);
    $('#addDeck').onclick=async()=>{
      const merged=mergeDeck(state,deck);
      try{
        if(blocked)throw Error();
        await storeStudy(merged);
      }catch{return notify(tr('importError'));}
      state=merged;
      selected.clear();query='';folder=state.scope;
      resetSides();save();go('learn');notify(tr('deckAdded'));
    };
  }catch{notify(tr('badDeck'));}
}
async function loadBackup(file){
  if(!file)return;
  try{
    const data=readState(await file.text());
    if(!dialog.open || !$('#file'))return;
    confirmRestore(data);
  }catch{notify(tr('badBackup'));}
}
function confirmRestore(data){
  restore=data;
  modal(tr('restoreTitle'),`<p>${tr('restoreInfo',countLabel(restore.cards.length),restore.folders.length===1?tr('oneFolder'):tr('folders',restore.folders.length))}</p>
    ${button('backup',tr('saveFirst'),'download','outline wide')}
    ${site.syncActive?.()?'<p>'+tr('syncRestore')+'</p>':''}
    <div class="form-actions">${button('close',tr('cancel'),'','quiet')}${button('confirm-restore',tr('restore'),'','primary')}</div>`);
}
function disclosure(section,symbol,content,expanded){
  return `<details class="disclosure" name="sections" data-section="${section}" ${section===expanded?'open':''}>
    <summary>${icon(symbol,19)}${tr(section)}${icon('down',17)}</summary>
    ${content}
  </details>`;
}
// Speech failures call settings() directly so the voice controls are in view.
function settings(expanded='speech'){
  const voice=`<p>${tr('onDevice')}</p>
    <div id="voices"></div>
    <label class="tempo">${tr('speed')} <output id="tempo">${state.rate.toLocaleString(locale)} ×</output><input type="range" min="0.5" max="1.5" step="0.02" value="${state.rate}" id="rate"></label>`;
  const shortcuts=`<div class="shortcuts"><span>${tr('turn')}</span><kbd>${tr('space')}</kbd><span>${tr('speak')}</span><kbd>V</kbd><span>${tr('browse')}</span><kbd>← →</kbd><span>${tr('gradeKeys')}</span><kbd>1 / 2 / 3</kbd></div>`;
  const about=`<p><a href="https://github.com/Nekromant-cpu/Verso" target="_blank" rel="noreferrer">Verso · GitHub</a> · <a href="https://github.com/Nekromant-cpu/Verso/blob/main/LICENSE" target="_blank" rel="noreferrer">GPL-3.0</a></p>
    <h3>${tr('credits')}</h3>
    <p>${tr('creditText')} <a href="https://huggingface.co/rhasspy/piper-voices/tree/v1.0.0" target="_blank" rel="noreferrer">${tr('piper')}</a></p>
    <p><a href="https://www.npmjs.com/package/@diffusionstudio/piper-wasm" target="_blank" rel="noreferrer">${tr('phoneme')}</a> · <a href="https://github.com/microsoft/onnxruntime/tree/v1.18.0" target="_blank" rel="noreferrer">ONNX Runtime Web</a></p>`;
  modal(tr('settings'),`<div class="settings">
    ${languagePicker()}
    ${site.sync?.()||''}
    ${disclosure('speech','volume',voice,expanded)}
    ${disclosure('shortcuts','keyboard',shortcuts,expanded)}
    ${site.install?disclosure('appUpdates','download',site.install()+(site.updates?.()||''),expanded):''}
    ${disclosure('about','info',about,expanded)}
    <p class="note">${site.url?tr('deviceOnly'):tr('sameBrowser')} ${tr('shareBackup')}</p>
    </div>`);
  voiceControls();
}
function star(id){
  const c=findCard(id)||card();
  c.star=!c.star;
  save();
  if(view==='learn'){
    if($('#typed'))answer=$('#typed').value;
    renderLearn();
  } else renderLibrary();
}
function study(first=''){
  if(selected.size&&!first){state.picked=[...selected];start('pick');}
  else if(query.trim()) {state.picked=filtered().map(c=>c.id);start('pick',first);}
  else start(folder,first);
}
const actions={
  'more-cards':()=>{gridLimit+=120;renderGrid();},
  learn:()=>go('learn'),library:()=>go('library'),stats:()=>go('stats'),
  add:()=>cardForm(),edit:id=>cardForm(id||card().id),
  delete:()=>modal(tr('confirmDelete'),`<p>${tr('deleteInfo',esc(findCard(currentEdit).fr))}</p><div class="form-actions">${button('close',tr('cancel'),'','quiet')}${button('confirm-delete',tr('delete'),'trash','danger outline')}</div>`),
  'confirm-delete':removeCard,
  'folder-edit':folderForm,'folder-new':()=>folderForm(),
  'folder-delete':()=>modal(tr('confirmFolder'),`<p>${tr('folderInfo')}</p><div class="form-actions">${button('close',tr('cancel'),'','quiet')}${button('confirm-folder',tr('remove'),'trash','danger outline')}</div>`),
  'confirm-folder':removeFolder,
  folders:()=>modal(tr('folderList'),folderMenu(folder,false)),
  close:closeDialog,choose:chooseScope,mode:chooseMode,
  'set-mode':id=>{state.mode=id;state.shuffled=false;start();},
  'start-scope':id=>start(id),
  filter:id=>{closeDialog();folder=id;query='';selected.clear();renderLibrary();},
  shuffle:()=>{state.shuffled=!state.shuffled;start();notify(state.shuffled?tr('shuffled'):tr('shuffleOff'));},
  smaller:()=>{zoom=Math.max(0,zoom-1);renderLibrary();},
  bigger:()=>{zoom=Math.min(3,zoom+1);renderLibrary();},
  clear:()=>{selected.clear();renderGrid();},
  'clear-search':()=>{query='';renderLibrary();},
  move:moveForm,bulk:bulkForm,
  next:()=>navigate(1),prev:()=>navigate(-1),flip,
  again:()=>grade(1),unsure:()=>grade(2),known:()=>grade(3),
  hint:()=>{if($('#typed'))answer=$('#typed').value;hint=!hint;renderLearn();},
  auto:()=>{state.auto=!state.auto;save();if($('#typed'))answer=$('#typed').value;renderLearn();},
  direction:()=>{state.reverse=!state.reverse;resetSides();save();renderLearn();},
  star,study:()=>study(),single:id=>study(id),
  restart:()=>start(),'study-all':()=>{state.shuffled=false;state.mode='smart';start('all');},
  speak:()=>speak(card()[lang()],lang()),example:()=>speak(card()['ex'+lang()],lang()),
  'play-fr':id=>speak(findCard(id).fr,'fr'),'play-de':id=>speak(findCard(id).de,'de'),
  'sample':id=>speak(id==='fr'?'Bonjour, comment allez-vous ?':'Wie geht es dir heute?',id),
  settings:()=>settings(''),share:()=>shareDialog(),'share-pick':()=>shareDialog(true),
  export:exportCards,backup:()=>{download(JSON.stringify(state),tr('fileBackup')+'-'+dayKey()+'.json','application/json');},
  restore:()=>$('#file').click(),
  'import-deck':()=>$('#deckFile').click(),
  'confirm-restore':async()=>{
    restore.uid=initial.uid;
    if(!restore.round || restore.round.day!==dayKey())restore.round=makeRound(restore);
    try{await storeStudy(restore);}
    catch{return notify(tr('restoreFail'));}
    blocked=false;state=restore;
    selected.clear();query='';folder=state.scope;
    resetSides();save();go('learn');notify(tr('restored'));
  },
  'install-voice':id=>installVoice(id)
};
document.addEventListener('click',event=>{
  if(event.target===dialog){
    const r=dialog.getBoundingClientRect();
    if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closeDialog();
    return;
  }
  if(event.target.closest('input,textarea,select'))return;
  const el=event.target.closest('[data-action]');
  if(!el||el.disabled)return;
  if(el.tagName==='ARTICLE' && window.getSelection()?.toString())return;
  actions[el.dataset.action]?.(el.dataset.id);
});
dialog.addEventListener('cancel',e=>{e.preventDefault();closeDialog();});
document.addEventListener('input',e=>{
  const t=e.target;
  if(t.id==='search'){ query=t.value;renderGrid(); }
  if(t.id==='rate'){state.rate=Number(t.value);$('#tempo').textContent=state.rate.toLocaleString(locale)+' ×';save();}
});
document.addEventListener('change',e=>{
  const t=e.target;
  if(t.id==='uiLanguage')return switchLanguage(t.value);
  if(t.hasAttribute('data-pick')){
    if(t.checked)selected.add(t.value);else selected.delete(t.value);
    renderGrid();
  }
  if(t.id==='selectAll'){
    for(const c of filtered())if(t.checked)selected.add(c.id);else selected.delete(c.id);
    renderGrid();
  }
  if(t.id==='file')loadBackup(t.files[0]);
  if(t.id==='deckFile')loadDeck(t);
  if(t.id==='shareFormat')formatHint();
  if(t.dataset.voice){state.voices[t.dataset.voice]=t.value;save();}
});
document.addEventListener('keydown',e=>{
  if(!state.round||dialog.open||view!=='learn'||e.metaKey||e.ctrlKey||e.altKey||e.isComposing)return;
  if(e.target.matches('input,textarea,select')){
    if(e.target.id==='typed'&&e.key==='Enter'){e.preventDefault();flip();}
    return;
  }
  if(e.key===' '&&e.target.matches('button:focus-visible'))return;
  if(e.key==='ArrowLeft'){e.preventDefault();navigate(-1);return;}
  if(!card())return;
  const action={' ':'flip',ArrowRight:'next',v:'speak',V:'speak','1':'again','2':'unsure','3':'known'}[e.key];
  if(action){e.preventDefault();if(!e.repeat)actions[action]();}
});
// The web app first preserves the unmodified data from the previous build.
if(!document.querySelector('link[data-web]'))startApp();
