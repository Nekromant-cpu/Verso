import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mockD1,core,starter} from './sync-lib.mjs';
const {base64url,syncRandom,syncKeys,studyCopy,syncSnapshot,syncPayload,uploadBlocks,downloadBlocks}=core;
const origin='https://verso.test';
const large=length=>{
  const deck=studyCopy(starter());
  deck.cards=Array.from({length},(_,i)=>({...deck.cards[i%30],id:'v'+i}));
  return syncSnapshot({...deck,counts:{},v:1});
};
async function setup(){
  const {db,fetch}=mockD1();
  const keys=await syncKeys(base64url(syncRandom(32)));
  const ops=[];
  async function call(op,rev=0,data){
    const body=JSON.stringify({op,rev,data});
    const res=await fetch(new Request(origin+'/api/sync',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',
      Authorization:'Bearer '+keys.token,'Content-Length':String(body.length)},body}));
    ops.push(op);
    if(!res.ok)throw Error('http '+res.status);
    return res.json();
  }
  return {keys,ops,db,call};
}
const cache=(snapshot,index)=>({...index,base:studyCopy(snapshot),counts:snapshot.counts});
const ok=()=>{};
test('a large collection round trips and a single card change only transfers one block each way',async()=>{
  const {keys,ops,db,call}=await setup();
  const a=large(12000);
  const index=await uploadBlocks(call,keys,null,a,ok);
  assert.ok(index.bytes>700000&&index.parts.length>3);
  assert.equal(db.prepare('SELECT count(*) n FROM parts').get().n,index.parts.length);
  const fresh=await downloadBlocks(call,keys,null,await call('get'));
  assert.ok(JSON.stringify(fresh.snapshot)===JSON.stringify(a));
  const link=cache(a,index);
  const next=structuredClone(a);next.cards[100].star=true;
  ops.length=0;
  const second=await uploadBlocks(call,keys,link,next,ok);
  assert.equal(ops.filter(op=>op==='stage').length,1);
  const merged=await downloadBlocks(call,keys,link,await call('get'));
  assert.equal(ops.filter(op=>op==='part').length,1);
  assert.ok(merged.snapshot.cards[100].star);
  assert.equal(merged.index.bytes,second.bytes);
  assert.equal(db.prepare('SELECT count(*) n FROM parts').get().n,second.parts.length);
  await assert.rejects(uploadBlocks(call,keys,link,next,ok),/409/);
  const corrupt=await call('get'),head=JSON.parse(corrupt.data);
  head.tags.reverse();corrupt.data=JSON.stringify(head);
  await assert.rejects(downloadBlocks(call,keys,link,corrupt),/syncInvalid/);
  await call('delete',2);
  assert.equal(db.prepare('SELECT count(*) n FROM parts').get().n,0);
  db.close();
});
test('existing 1.4 vault can be read, interrupted uploads leave the previous version intact',async()=>{
  const {keys,db,call}=await setup(),snapshot=large(30);
  await call('create',0,await keys.seal(syncPayload(snapshot),1));
  const {snapshot:old,index}=await downloadBlocks(call,keys,null,await call('get'));
  assert.deepEqual(old,snapshot);
  const broken=async(op,...rest)=>{if(op==='publish')throw Error('offline');return call(op,...rest);};
  const link=cache(old,index);
  await assert.rejects(uploadBlocks(broken,keys,link,large(5000),ok),/offline/);
  assert.equal((await call('get')).rev,1);
  const done=await uploadBlocks(call,keys,link,large(5000),ok);
  assert.equal(done.rev,2);
  assert.equal(db.prepare('SELECT count(*) n FROM parts WHERE expires IS NOT NULL').get().n,0);
  await assert.rejects(call('put',2,await keys.seal(syncPayload(old),3)),/409/);
  db.close();
});
test('25 MB includes the encrypted index and base64 expansion, rejection occurs before network access',async()=>{
  const {keys,ops,db,call}=await setup();
  const deck=large(30000);
  for(const card of deck.cards)card.exfr='é'.repeat(300);
  await assert.rejects(uploadBlocks(call,keys,null,deck,ok),/syncLarge/);
  assert.equal(ops.length,0);
  for(const card of deck.cards)card.exfr='x'.repeat(450);
  // Calibrate the padding for a collection just below the decimal limit.
  const overhead=Buffer.byteLength(JSON.stringify(JSON.stringify(syncPayload(deck))));
  const width=450+Math.floor((18720000-overhead)/deck.cards.length);
  for(const card of deck.cards)card.exfr='x'.repeat(width);
  const index=await uploadBlocks(call,keys,null,deck,ok);
  assert.ok(index.bytes>24900000&&index.bytes<=25000000);
  const restored=await downloadBlocks(call,keys,null,await call('get'));
  assert.equal(restored.snapshot.cards.length,30000);
  assert.equal(restored.snapshot.cards[0].exfr.length,width);
  console.log('Verified',index.bytes,'bytes in',index.parts.length,'encrypted blocks');
  db.close();
});
