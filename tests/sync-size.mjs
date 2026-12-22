// Measure a real encrypted payload, not a count of the words on a card.
// Each collection has the 30 original examples, then realistic IDs and reviews.
import {core,starter as readStarter} from './sync-lib.mjs';
const {syncKeys,base64url,syncRandom,studyCopy,uploadBlocks,newId}=core;
const starter=readStarter();
for(const n of [30,500,1000,2000]){
  let total=0;
  for(let i=0;i<4;i++){
    const keys=await syncKeys(base64url(syncRandom(32)));
    const copy=studyCopy(starter);
    if(n>30)copy.cards=Array.from({length:n},(_,j)=>({...copy.cards[j%30],id:newId(),level:2,
      due:1800259200000,reviewed:1800000000000,...(j%5===0?{star:true}:{})}));
    const counts={};
    for(let d=0;d<2;d++)counts[newId()]=Object.fromEntries(Array.from({length:n>30?365:0},(_,t)=>
      [new Date(1767225600000+86400000*t).toISOString().slice(0,10),10]));
    const index=await uploadBlocks(async()=>({rev:1}),keys,null,{...copy,counts},()=>{});
    total+=index.bytes;
  }
  console.log(n,'cards per person | one',total/4,'bytes | four',total,'bytes, excluding database overhead');
}
