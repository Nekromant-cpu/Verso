// Run explicitly after a production deployment. Only uses freshly generated
// test keys and synthetic data. Never reads the browser or a user's vault.
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
if(process.argv[2]!=='--confirm-live')throw Error('Use --confirm-live for an ephemeral test on the public deployment.');
const origin='https://verso-cards.pages.dev';
const client=(url,options)=>fetch(url,{...options,headers:{...options.headers,Origin:origin},signal:options.signal});
const {base64url,syncRandom,syncKeys,syncRequest,uploadBlocks,downloadBlocks}=new Function('fetch',['model','sync-core','blocks'].map(file=>read('src/'+file+'.js','utf8')).join('\n')+
  '\nreturn {base64url,syncRandom,syncKeys,syncRequest,uploadBlocks,downloadBlocks};')(client);
const secret=()=>base64url(syncRandom(32));
const root=secret();
const keys=await syncKeys(root);
const ticket=await syncKeys(secret(),'ticket');
const ask=(k,op,rev,data)=>syncRequest(origin+'/api/sync',k,op,rev,data);
const sample={v:1,cards:[],folders:[],counts:{}};
let created=false;
try{
  const result=await ask(keys,'create',0,await keys.seal(sample,1));
  created=true;
  assert.equal(result.rev,1);
  console.log('Created fresh test collection.');
  await ask(ticket,'offer',0,await ticket.seal(root,1));
  const offer=await ask(ticket,'claim');
  const second=await syncKeys(await ticket.open(offer.data,1));
  await assert.rejects(ask(ticket,'claim'),/syncExpired/);
  const a=await ask(second,'get');
  assert.deepEqual(await second.open(a.data,a.rev),sample);
  console.log('One-time ticket redeemed. Second claim rejected. Decryption OK.');
  const next=await second.seal({...sample,probe:'synthetic test'},2);
  assert.equal((await ask(second,'put',1,next)).rev,2);
  await assert.rejects(ask(keys,'put',1,next),/syncConflict/);
  const b=await ask(keys,'get',1);
  assert.equal((await keys.open(b.data,b.rev)).probe,'synthetic test');
  assert.equal((await ask(keys,'get',2)).data,null);
  console.log('Second device write, first device read, stale update rejected, revision check OK.');
  const call=k=>(op,rev,data)=>ask(k,op,rev,data);
  const dataset={...sample,cards:Array.from({length:4000},(_,i)=>({id:'c'+i,folder:'',fr:'test '+i,de:'Test '+i,exfr:'x'.repeat(60),exde:'y'.repeat(60)}))};
  const index=await uploadBlocks(call(keys),keys,{rev:2},dataset,()=>{});
  assert.ok(index.bytes>700000);
  const remote=await downloadBlocks(call(second),second,null,await ask(second,'get'));
  assert.equal(remote.snapshot.cards.length,4000);
  const link={...index,base:remote.snapshot,counts:{}};
  dataset.cards[45].star=true;
  const changed=await uploadBlocks(call(second),second,link,dataset,()=>{});
  assert.equal(changed.parts.filter(item=>!index.parts.some(prev=>prev.tag===item.tag)).length,1);
  const readBack=await downloadBlocks(call(keys),keys,link,await ask(keys,'get'));
  assert.ok(readBack.snapshot.cards[45].star);
  console.log('Legacy conversion, encrypted bytes',index.bytes,'parts',index.parts.length,'single-block change verified.');
}finally{
  if(created){
    const row=await ask(keys,'get');
    await ask(keys,'delete',row.rev);
    await assert.rejects(ask(keys,'get'),/syncMissing/);
    console.log('Test collection removed and absence verified.');
  }
}
