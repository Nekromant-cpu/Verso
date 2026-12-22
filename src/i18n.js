// Interface language is a preference of this browser, independent of study data.
const messages=@@MESSAGES@@;
const uiLanguages={en:'English',fr:'Français',de:'Deutsch'};
const localeKey='motli.uiLanguage.v1';
let locale='en';
try{
  const savedLanguage=localStorage.getItem(localeKey);
  if(Object.hasOwn(uiLanguages,savedLanguage))locale=savedLanguage;
}catch{ /* English also works without storage. */ }

function tr(id,...values){
  const text=messages[locale][id]??messages.en[id];
  return text.replace(/\{(\d+)\}/g,(_,i)=>values[i]);
}
const languages={get fr(){return tr('french');},get de(){return tr('german');}};

function applyLanguage(){
  document.documentElement.lang=locale;
  document.title=tr('title');
  const description=$('meta[name=description]');
  if(description)description.content=tr('description');
}
function languagePicker(){
  return `<label class="language-picker">${tr('language')}
    <select id="uiLanguage">${Object.entries(uiLanguages).map(([code,name])=>
      `<option value="${code}" lang="${code}" ${code===locale?'selected':''}>${name}</option>`).join('')}
    </select></label>`;
}
function switchLanguage(code){
  if(!Object.hasOwn(uiLanguages,code)||locale===code)return;
  const guide=$('#installPlatform')?.value;
  const invite=!!$('.install-invite');
  if($('#typed'))answer=$('#typed').value;
  locale=code;
  applyLanguage();
  $('#toast').hidden=true;
  if(dirty)showSaveWarning();
  render();
  site.refreshLanguage?.();
  if(invite)site.invite();
  else if(guide)actions.install(guide);
  else settings($('dialog details[open]')?.dataset.section||'');
  $('#uiLanguage')?.focus({preventScroll:true});
  try{localStorage.setItem(localeKey,locale);}
  catch{notify(tr('langError'));}
}

// Only display translated names for unchanged folders from the starter deck.
const starterFolders={base:'base',f1:'greetings',f2:'cafe',f3:'travel'};
function folderName(folder){
  if(!folder)return;
  const id=starterFolders[folder.id];
  return id && folder.name===messages.de[id]?tr(id):folder.name;
}
