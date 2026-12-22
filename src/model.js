const DAY = 86400000;
const modes = {smart:'smart',order:'ordered',write:'write'};
const newId = () => 'm' + crypto.randomUUID();
const normalize = s => s.normalize('NFC').trim().toLowerCase().replace(/[.,!?;:…«»"“„”]/gu,'').replace(/[’‘`]/g,"'").replace(/\s+/g,' ').trim();
const dayKey = (time=Date.now()) => {
  const d = new Date(time);
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
};

function branch(folders, root) {
  const ids = new Set([root]);
  for (const id of ids) for (const f of folders) if (f.parent === id) ids.add(f.id);
  return ids;
}

function contents(s, scope) {
  if (scope === 'all') return s.cards;
  if (scope === 'stars') return s.cards.filter(c => c.star);
  if (scope === 'pick') {
    const ids = new Set(s.picked);
    return s.cards.filter(c => ids.has(c.id));
  }
  const ids = branch(s.folders,scope);
  return s.cards.filter(c => ids.has(c.folder));
}

function defaults(cards, folders, scope, uid) {
  return {version:1,uid,cards,folders,scope,mode:'smart',shuffled:false,auto:false,
    reverse:false,rate:0.92,voices:{fr:'',de:''},picked:[],days:{},round:null};
}

// Share a new collection containing only the chosen cards and required folders.
function shareCopy(s, scope, uid) {
  const cards = contents(s,scope).map(({id,folder,fr,de,exfr,exde})=>({id,folder,fr,de,exfr,exde}));
  const custom = ['stars','pick'].includes(scope);
  const needed = custom ? new Set(cards.map(c=>c.folder)) : branch(s.folders,scope==='all'?'':scope);
  if (custom) for (const id of needed) {
    const parent = s.folders.find(f=>f.id===id)?.parent;
    if (parent) needed.add(parent);
  }
  const folders = s.folders.filter(f=>needed.has(f.id)).map(f=>({...f,parent:needed.has(f.parent)?f.parent:''}));
  return defaults(cards, folders, custom?'all':scope, uid);
}

// Decks contain only learning material. Backups have a separate, full-state format.
function deckFile(copy,name){
  return {format:'verso',version:1,name,
    folders:copy.folders.map(({id,name,parent})=>({id,name,parent})),
    cards:copy.cards.map(({id,folder,fr,de,exfr,exde})=>({id,folder,fr,de,exfr,exde}))};
}

function readDeck(raw){
  const d=JSON.parse(raw);
  if(!['verso','motli'].includes(d.format)||d.version!==1||typeof d.name!=='string'||!d.name.trim()||d.name.length>80||!d.cards?.length)
    throw Error('Ungültiger Kartenstapel');
  const deck=deckFile(d,d.name);
  readState(JSON.stringify(defaults(deck.cards,deck.folders,'all','deck')));
  return deck;
}

function mergeDeck(s,deck){
  const roots=deck.folders.filter(f=>!f.parent);
  const single=roots.length===1 && !deck.cards.some(c=>!c.folder);
  const ids=new Map(deck.folders.map(f=>[f.id,newId()]));
  const root=single?ids.get(roots[0].id):newId();
  const folders=deck.folders.map(f=>({id:ids.get(f.id),name:f.name,
    parent:f.parent?ids.get(f.parent):(single?'':root)}));
  if(!single)folders.unshift({id:root,name:deck.name,parent:''});
  const cards=deck.cards.map(c=>({...c,id:newId(),folder:ids.get(c.folder)||root}));
  const next={...s,cards:s.cards.concat(cards),folders:s.folders.concat(folders),scope:root};
  next.round=makeRound(next);
  return next;
}

function shuffle(items) {
  for (let i=items.length-1;i>0;i--) {
    const j = Math.floor(Math.random()*(i+1));
    [items[i],items[j]]=[items[j],items[i]];
  }
  return items;
}

function makeRound(s, now=Date.now()) {
  let pool = contents(s,s.scope).slice();
  const adaptive = s.mode!=='order' && !s.shuffled && s.scope!=='pick';
  let extra = false;
  if (s.shuffled) shuffle(pool);
  else if (adaptive) {
    const due = pool.filter(c=>!c.due || c.due<=now);
    extra = !due.length && pool.length>0;
    if (due.length) pool=due;
    pool.sort((a,b)=>(a.due || Infinity)-(b.due || Infinity));
  }
  return {queue:pool.map(c=>c.id),index:0,answers:[],extra,day:dayKey(now)};
}

function rateCard(s, grade, now=Date.now()) {
  const r=s.round;
  const id=r.queue[r.index];
  const card=s.cards.find(c=>c.id===id);
  if (!card || r.answers[r.index]) return;
  const intervals = [0,1,3,7,14,30,60];
  const level = card.level || 0;
  card.level = grade===3 ? Math.min(level+1,intervals.length-1) : grade===2 ? Math.max(0,level-1) : 0;
  const delay = grade===3 ? DAY*intervals[card.level] : grade===2 ? DAY : 600000;
  card.due = now + delay;
  card.reviewed = now;
  const day = dayKey(now);
  s.days[day]=(s.days[day]||0)+1;
  r.answers[r.index]=grade;
  if (grade===1 && s.mode!=='order' && !r.queue.slice(r.index+1).includes(id)) {
    r.queue.splice(r.index+4,0,id);
    if (r.answers.length>r.index+4) r.answers.splice(r.index+4,0,null);
  }
  r.index++;
}

function readState(raw) {
  const s=JSON.parse(raw);
  const check=ok=>{if (!ok) throw Error('Ungültige Verso-Datei');};
  const isText=(v,n)=>typeof v==='string' && v.length<=n;
  const isId=v=>isText(v,80) && /^[a-z0-9_-]+$/i.test(v) && !['all','stars','pick'].includes(v);
  check(s.version===1 && isId(s.uid) && Array.isArray(s.folders) && Array.isArray(s.cards));
  const folderIds = new Set();
  for (const f of s.folders) {
    check(isId(f.id) && !folderIds.has(f.id) && isText(f.name,80) && f.name.trim());
    folderIds.add(f.id);
  }
  check(branch(s.folders,'').size===s.folders.length+1);
  const ids=new Set();
  for (const c of s.cards) {
    check(isId(c.id) && !ids.has(c.id) && (folderIds.has(c.folder)||c.folder===''));
    check(isText(c.fr,300) && isText(c.de,300) && c.fr.trim() && c.de.trim());
    check(isText(c.exfr,500) && isText(c.exde,500));
    check(c.due==null || (Number.isFinite(c.due) && Number.isInteger(c.level) && c.level>=0 && c.level<=6));
    ids.add(c.id);
  }
  check(['all','stars','pick'].includes(s.scope) || folderIds.has(s.scope));
  check(Array.isArray(s.picked) && s.picked.every(id=>ids.has(id)));
  check(Object.hasOwn(modes,s.mode) && typeof s.mode==='string');
  check(Number.isFinite(s.rate) && s.rate>=0.5 && s.rate<=1.5 && isText(s.voices.fr,500) && isText(s.voices.de,500));
  check(s.days && Object.entries(s.days).every(([d,n])=>/^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isInteger(n) && n>=0));
  const r=s.round;
  if (r) {
    check(Array.isArray(r.queue) && r.queue.every(id=>ids.has(id)) && Number.isInteger(r.index) && r.index>=0 && r.index<=r.queue.length);
    check(Array.isArray(r.answers) && r.answers.every(a=>a==null || [1,2,3].includes(a)));
  }
  return s;
}
