// 25 decimal MB including base64url, GCM overhead and the authenticated index.
// Only fresh random block names and ciphertext are visible to the Worker.
const syncBudget=25000000;
const chunkChars=190000;
function previousBlocks(connection){
  if(!connection?.parts)return [];
  const text=JSON.stringify(syncPayload({...connection.base,counts:connection.counts}));
  let offset=0;
  const blocks=connection.parts.map(({tag,n,bytes})=>({tag,bytes,text:text.slice(offset,offset+=n)}));
  if(offset!==text.length)throw Error('syncInvalid');
  return blocks;
}
function splitBlocks(text,previous){
  const blocks=[];
  let start=0;
  function fill(end){
    const size=end-start;
    const stride=Math.ceil(size/Math.ceil(size/chunkChars));
    while(start<end){
      const next=Math.min(end,start+stride);
      blocks.push({tag:base64url(syncRandom(16)),text:text.slice(start,next),fresh:true});
      start=next;
    }
  }
  // Match old ranges by content, so inserting or removing a card need not
  // shift every subsequent boundary. Never derive public IDs from card text.
  for(const block of previous){
    const offset=text.indexOf(block.text,start);
    if(offset<0)continue;
    fill(offset);
    blocks.push(block);
    start=offset+block.text.length;
  }
  fill(text.length);
  if(blocks.length>200)return splitBlocks(text,[]);
  return blocks;
}
async function parallelBlocks(items,work){
  let cursor=0,failure;
  async function process(){
    while(!failure&&cursor<items.length){
      const i=cursor++;
      try{await work(items[i],i);}catch(error){failure=error;}
    }
  }
  await Promise.all(Array.from({length:Math.min(3,items.length)},process));
  if(failure)throw failure;
}
async function uploadBlocks(call,keys,connection,next,check){
  const rev=connection?.rev||0;
  const text=JSON.stringify(syncPayload(next));
  if(text.length>syncBudget*0.75)throw Error('syncLarge');
  const blocks=splitBlocks(text,previousBlocks(connection));
  const tags=blocks.map(b=>b.tag);
  const head={v:2,tags,box:await keys.seal(tags,rev+1)};
  const parts=blocks.map(b=>({tag:b.tag,n:b.text.length,bytes:b.fresh?
    Math.ceil((syncEncoder.encode(JSON.stringify(b.text)).length+28)*4/3):b.bytes}));
  const bytes=parts.reduce((sum,b)=>sum+b.bytes,JSON.stringify(head).length);
  if(bytes>syncBudget)throw Error('syncLarge');
  check();
  await call('begin',rev);
  await parallelBlocks(blocks.filter(b=>b.fresh),async block=>{
    const box=await keys.seal(block.text,'block/'+block.tag);
    check();
    await call('stage',rev,{tag:block.tag,box});
  });
  check();
  const result=await call('publish',rev,head);
  if(result.rev!==rev+1)throw Error('syncInvalid');
  return {rev:result.rev,parts,bytes};
}
async function downloadBlocks(call,keys,connection,row){
  // Motli 1.4 vaults are readable without re-pairing. Upgrade lazily on edit.
  if(!row.data?.startsWith('{')){
    return {snapshot:syncSnapshot(await keys.open(row.data,row.rev)),index:{rev:row.rev,bytes:row.data.length}};
  }
  const head=JSON.parse(row.data);
  if(head.v!==2||!Array.isArray(head.tags)||!head.tags.length||head.tags.length>256||
    !head.tags.every(tag=>/^[a-zA-Z0-9_-]{22}$/.test(tag))||new Set(head.tags).size!==head.tags.length||
    !sameSync(await keys.open(head.box,row.rev),head.tags))throw Error('syncInvalid');
  const cached=new Map(previousBlocks(connection).map(b=>[b.tag,b]));
  const blocks=[];
  let bytes=row.data.length;
  await parallelBlocks(head.tags,async(tag,i)=>{
    const old=cached.get(tag);
    if(old){
      blocks[i]=old;
      bytes+=old.bytes;
    }else{
      const {data}=await call('part',row.rev,tag);
      bytes+=data.length;
      if(bytes>syncBudget)throw Error('syncLarge');
      const text=await keys.open(data,'block/'+tag);
      if(typeof text!=='string'||!text.length||text.length>chunkChars)throw Error('syncInvalid');
      blocks[i]={tag,text,bytes:data.length};
    }
  });
  if(bytes>syncBudget)throw Error('syncLarge');
  const parts=blocks.map(b=>({tag:b.tag,n:b.text.length,bytes:b.bytes}));
  const text=blocks.map(b=>b.text).join('');
  const snapshot=syncSnapshot(JSON.parse(text));
  if(JSON.stringify(syncPayload(snapshot))!==text)throw Error('syncInvalid');
  return {snapshot,index:{rev:row.rev,parts,bytes}};
}
