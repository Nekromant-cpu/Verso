import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=file=>readFileSync('src/'+file,'utf8');
const codes=['en','fr','de'];
const texts=Object.fromEntries(codes.map(code=>[code,JSON.parse(read('locales/'+code+'.json'))]));
const run=new Function('localStorage',read('i18n.js').replace('@@MESSAGES@@',()=>JSON.stringify(texts))+
  '\nreturn {tr,folderName,locale,languages};');
const slots=text=>(text.match(/\{\d+\}/g)||[]).sort();

test('UI text and release notes are complete in each language',()=>{
  const releases=JSON.parse(read('releases.json'));
  assert.equal(releases[0].version,JSON.parse(readFileSync('package.json','utf8')).version);
  for(const code of codes){
    const labels=texts[code];
    assert.deepEqual(Object.keys(labels).sort(),Object.keys(texts.en).sort());
    for(const [key,value] of Object.entries(labels)){
      assert.ok(value.trim(),code+' '+key);
      assert.deepEqual(slots(value),slots(texts.en[key]),code+' '+key);
    }
    for(const release of releases){
      for(const change of release.changes)assert.ok(change[code]?.trim(),release.version+' '+code);
    }
  }
  for(const file of ['app','i18n','web','install','updates','update-backups','speech','piper','sync']){
    for(const [,key] of read(file+'.js').matchAll(/\btr\('([^']+)'/g)){
      assert.ok(Object.hasOwn(texts.en,key),file+' '+key);
    }
  }
});

test('English is the default even if the preference is invalid or unavailable',()=>{
  for(const code of [null,'','es','constructor','__proto__'])assert.equal(run({getItem:()=>code}).locale,'en');
  assert.equal(run({getItem(){throw Error();}}).locale,'en');
});
test('Switching languages translates only the original starter folders',()=>{
  for(const code of codes){
    const {folderName,tr,languages}=run({getItem:()=>code});
    assert.equal(folderName({id:'base',name:'Grundwortschatz'}),texts[code].base);
    assert.equal(folderName({id:'base',name:'My cards'}),'My cards');
    assert.equal(folderName({id:'custom',name:'Grundwortschatz'}),'Grundwortschatz');
    assert.equal(languages.fr,texts[code].french);
    assert.ok(tr('yourInput','{0} $&').includes('{0} $&'));
  }
});
