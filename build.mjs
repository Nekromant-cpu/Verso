import {readFileSync as read, writeFileSync, chmodSync, mkdirSync,createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const file = name=>read(name,'utf8');
const data = name=>read('assets/'+name).toString('base64');
const model=file('src/model.js');
const defaults=new Function(model+'\nreturn defaults;')();
const groups=JSON.parse(file('src/cards.json'));
const folders=[{id:'base',parent:'',name:'Grundwortschatz'}];
const cards=[];
for (const [name,rows] of Object.entries(groups)) {
  const id='f'+folders.length;
  folders.push({id,parent:'base',name});
  for (const [fr,de,exfr,exde] of rows) cards.push({id:'c'+cards.length,fr,de,exfr,exde,folder:id});
}
const seed=defaults(cards,folders,'base','motli-de-fr-1');
const logo=file('assets/verso.svg').trim().replace('width="256" height="256"', 'width="44" height="44" aria-hidden="true"');
const desktop=file('src/desktop.js')
  .replace('@@WIN@@',()=>data('windows-launcher.bin'))
  .replace('@@LINUX@@',()=>data('linux-launcher.bin'))
  .replace('@@PNG@@',()=>data('verso.png'));
const translations=Object.fromEntries(['en','fr','de'].map(code=>[code,JSON.parse(file('src/locales/'+code+'.json'))]));
const messages=JSON.stringify(translations).replaceAll('<','\\u003c');
const js=['model','i18n','icons','desktop','piper','speech','app'].map(n=>n==='desktop'?desktop:file('src/'+n+'.js')).join('\n')
  .replace('@@MESSAGES@@',()=>messages)
  .replace('@@LOGO@@',()=>logo);
new Function(js);
const html=file('src/template.html')
  .replace('@@ICON@@',()=>data('verso.svg'))
  .replace('@@LICENSE@@',()=>file('assets/AdwaitaSans-LICENSE.txt')+'\nVerso • GPL-3.0-only • https://github.com/Nekromant-cpu/Verso\n'+file('LICENSE'))
  .replace('@@STYLE@@',()=>file('src/style.css'))
  .replace('@@FONT@@',()=>data('AdwaitaSans.woff2'))
  .replace('@@PARIS@@',()=>data('paris.webp'))
  .replace('@@SEED@@',()=>JSON.stringify(seed).replaceAll('<','\\u003c'))
  .replace('@@SCRIPT@@',()=>js);
if (html.includes('@@')) throw Error('Unresolved placeholder');
// The web build always starts from the source deck, never an exported collection.
function writeWeb(){
  const dir='web';
  mkdirSync(dir,{recursive:true});
  const hash=createHash('sha256');
  function emit(name,bytes){
    writeFileSync(join(dir,name),bytes);
    hash.update(name).update(bytes);
  }
  const policy=html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/)[1];
  const webPolicy=policy.replace('worker-src blob:',"worker-src 'self' blob:; manifest-src 'self'")
    .replace('connect-src blob:',"connect-src 'self' blob:")
    .replace('img-src data:',"img-src 'self' data:");
  const head=`<link data-web rel="manifest" href="./manifest.webmanifest">
<link data-web rel="apple-touch-icon" sizes="180x180" href="./verso-180.png">
<meta data-web name="apple-mobile-web-app-title" content="Verso">
<meta data-web name="description" content="${translations.en.description}">
<style data-web>${file('src/web.css')}</style>`;
  const start=file('src/web.js')
    .replace('/* install-guides */',()=>file('src/install.js'))
    .replace('/* indexed-storage */',()=>file('src/indexed.js'))
    .replace('/* web-sync */',()=>['sync-core','blocks','sync'].map(n=>file('src/'+n+'.js')).join('\n'))
    .replace('/* update-backups */',()=>file('src/update-backups.js'))
    .replace('/* web-updates */',()=>file('src/updates.js'))
    .replace('@@RELEASES@@',()=>JSON.stringify(JSON.parse(file('src/releases.json'))).replaceAll('<','\\u003c'))
    .replace('@@DESKTOP_POLICY@@',()=>JSON.stringify(policy));
  new Function(start);
  const qr='/* '+file('assets/qrcode-LICENSE.txt')+'\n*/\n'+file('assets/qrcode.js')+'\n;\n'+file('assets/jsQR.js')+
    '\n/* jsQR 1.4.0\n'+file('assets/jsQR-LICENSE.txt')+'\n*/';
  if(/<\/script/i.test(qr))throw Error('Unsafe QR script');
  const page=html.replace(policy,()=>webPolicy)
    .replace('</head>',()=>head+'\n</head>')
    .replace('</body>',()=>'<script data-web>\n'+qr+'\n</script>\n<script data-web>\n'+start+'\n</script>\n</body>');
  // Both the page and the worker identify the same build, even for a patch
  // that changes only an icon or the offline logic.
  hash.update('index.html').update(page);
  emit('manifest.webmanifest',read('src/manifest.webmanifest'));
  for(const size of [180,192,512])emit('verso-'+size+'.png',read('assets/verso-'+size+'.png'));
  emit('_headers',read('src/_headers'));
  emit('_worker.js',read('src/_worker.js'));
  emit('_routes.json',read('src/_routes.json'));
  const worker=file('src/sw.js');
  const version=hash.update(worker).digest('hex').slice(0,16);
  writeFileSync(join(dir,'index.html'),page.replace('@@BUILD@@',version));
  writeFileSync(join(dir,'sw.js'),worker.replace('@@VERSION@@',version));
  console.log('web/ • '+cards.length+' Karten • '+version);
}
const desktopFile=new Function(desktop+'\nreturn desktopFile;')();
async function writeDesktopFiles(folder,content){
  for(const [platform,name] of [['win','Verso.exe'],['linux','Verso.AppImage']]){
    const blob=desktopFile(platform,seed.uid,content);
    await pipeline(blob.stream(),createWriteStream(join(folder,name)));
  }
  chmodSync(join(folder,'Verso.AppImage'),0o755);
}
if(process.argv[2]==='--web')writeWeb();
else{
  writeFileSync('Verso.html',html);
  await writeDesktopFiles('.',html);
  console.log('Verso.html • '+cards.length+' Karten • '+(Buffer.byteLength(html)/1e6).toFixed(2)+' MB');
}

// Use the browser's packer and checks with a local directory of Piper assets.
if(process.argv[2]==='--voices'){
  const dir=process.argv[3];
  if(!dir)throw Error('Pfad zum Piper-Ordner fehlt.');
  const {assetNames,embedded,checkAsset,bundleVoices}=new Function('document','tr',file('src/piper.js')+
    '\nreturn {assetNames,embedded,checkAsset,bundleVoices};')({querySelectorAll:()=>[]},id=>translations.de[id]);
  for(const name of assetNames){
    const data=read(join(dir,name));
    checkAsset(name,data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength));
    embedded.set(name,data.toString('base64'));
  }
  const offline=await bundleVoices(html);
  mkdirSync('Mit-Stimmen',{recursive:true});
  await writeDesktopFiles('Mit-Stimmen',offline);
  console.log('Mit-Stimmen • '+(offline.size/1e6).toFixed(1)+' MB pro Datei');
}
