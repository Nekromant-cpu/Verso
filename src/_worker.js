// Cloudflare Pages advanced mode. Only /api/sync needs a Worker invocation.
// Neither the key from the recovery code nor the QR secret is sent to this API.
const maxData=700000; // Legacy Motli snapshots
const partLimit=850000,collectionLimit=25000000;
const tagOK=tag=>typeof tag==='string' && /^[a-zA-Z0-9_-]{22}$/.test(tag);
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const reply=(status,body={})=>Response.json(body,{status,headers});
const revision=n=>Number.isSafeInteger(n)&&n>0;
const blob=(data,max)=>typeof data==='string' && data.length>=40 && data.length<=max && /^[A-Za-z0-9_-]+$/.test(data);

async function setup(db){
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS vaults (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, data TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS tickets (id TEXT PRIMARY KEY, expires INTEGER NOT NULL, data TEXT NOT NULL)'),
    db.prepare('CREATE INDEX IF NOT EXISTS expiry ON tickets(expires)'),
    db.prepare('CREATE TABLE IF NOT EXISTS parts (id TEXT NOT NULL, tag TEXT NOT NULL, data TEXT NOT NULL, bytes INTEGER NOT NULL, expires INTEGER, PRIMARY KEY(id,tag))'),
    db.prepare('CREATE INDEX IF NOT EXISTS staging ON parts(expires) WHERE expires IS NOT NULL')
  ]);
}
async function handle(db,id,{op,rev,data}){
  const first=(sql,...args)=>db.prepare(sql).bind(...args).first();
  const stmt=(sql,...args)=>db.prepare(sql).bind(...args);
  if(op==='begin'){
    if(rev!==0&&!revision(rev))return reply(400);
    // Drop abandoned writes for this collection. The current head and all
    // committed parts are untouched even if another writer races this one.
    await stmt(`DELETE FROM parts WHERE id=? AND expires IS NOT NULL
      AND COALESCE((SELECT rev FROM vaults WHERE id=?),0)=?`,id,id,rev).run();
    return reply(200,{ready:true});
  }
  if(op==='part'){
    if(!tagOK(data))return reply(400);
    const row=await first('SELECT data FROM parts WHERE id=? AND tag=? AND expires IS NULL',id,data);
    return row?reply(200,row):reply(409);
  }
  if(op==='stage'){
    if((rev!==0&&!revision(rev))||!tagOK(data?.tag)||!blob(data?.box,partLimit))return reply(400);
    // Immutable encrypted blocks are invisible until the revision is committed.
    // Interrupted uploads expire. Only one extra collection can be staged per ID.
    await db.prepare('DELETE FROM parts WHERE rowid IN (SELECT rowid FROM parts WHERE expires<=unixepoch() LIMIT 8)').run();
    const row=await first(`INSERT OR IGNORE INTO parts(id,tag,data,bytes,expires)
      SELECT ?,?,?,?,unixepoch()+3600
      WHERE COALESCE((SELECT rev FROM vaults WHERE id=?),0)=?
      AND (SELECT COALESCE(SUM(bytes),0) FROM parts WHERE id=? AND expires IS NOT NULL)+?<=?
      RETURNING tag`,id,data.tag,data.box,data.box.length,id,rev,id,data.box.length,collectionLimit);
    if(row)return reply(200,{tag:row.tag});
    const current=await first('SELECT rev FROM vaults WHERE id=?',id);
    return reply((current?.rev||0)!==rev?409:503);
  }
  if(op==='publish'){
    if((rev!==0&&!revision(rev))||data?.v!==2||!Array.isArray(data.tags)||!data.tags.length||
      data.tags.length>256||!data.tags.every(tagOK)||new Set(data.tags).size!==data.tags.length||!blob(data.box,16000))return reply(400);
    const tags=JSON.stringify(data.tags),head=JSON.stringify({v:2,tags:data.tags,box:data.box});
    // Validate membership, swap the head, pin the new blocks and collect old
    // ones in a single D1 batch. A stale writer can never delete a newer head.
    const valid=`(SELECT count(*)=? AND COALESCE(sum(bytes),0)+?<=? FROM parts
      WHERE id=? AND tag IN (SELECT value FROM json_each(?)) AND (expires IS NULL OR expires>unixepoch()))`;
    const args=[data.tags.length,head.length,collectionLimit,id,tags];
    const write=rev===0?
      stmt(`INSERT OR IGNORE INTO vaults(id,rev,data) SELECT ?,1,? WHERE ${valid} RETURNING rev`,id,head,...args):
      stmt(`UPDATE vaults SET rev=rev+1,data=? WHERE id=? AND rev=? AND ${valid} RETURNING rev`,head,id,rev,...args);
    const owns='EXISTS(SELECT 1 FROM vaults WHERE id=? AND rev=? AND data=?)';
    const [result]=await db.batch([write,
      stmt(`UPDATE parts SET expires=NULL WHERE id=? AND expires IS NOT NULL AND tag IN (SELECT value FROM json_each(?)) AND ${owns}`,id,tags,id,rev+1,head),
      stmt(`DELETE FROM parts WHERE id=? AND tag NOT IN (SELECT value FROM json_each(?)) AND ${owns}`,id,tags,id,rev+1,head)
    ]);
    return result.results?.[0]?reply(200,result.results[0]):reply(409);
  }
  if(op==='get'){
    if(rev!==0&&!revision(rev))return reply(400);
    const row=await first('SELECT rev, CASE WHEN rev=? THEN NULL ELSE data END AS data FROM vaults WHERE id=?',rev,id);
    return row?reply(200,row):reply(404);
  }
  if(op==='create'||op==='put'){
    if(data?.length>maxData)return reply(413);
    if(!blob(data,maxData))return reply(400);
    if(op==='put'&&!revision(rev))return reply(400);
    const row=op==='create'
      ?await first('INSERT OR IGNORE INTO vaults (id,rev,data) VALUES (?,1,?) RETURNING rev',id,data)
      :await first("UPDATE vaults SET rev=rev+1,data=? WHERE id=? AND rev=? AND substr(data,1,1)<>'{' RETURNING rev",data,id,rev);
    return row?reply(200,row):reply(409);
  }
  if(op==='delete'){
    if(!revision(rev))return reply(400);
    const [result]=await db.batch([
      stmt('DELETE FROM vaults WHERE id=? AND rev=? RETURNING rev',id,rev),
      stmt('DELETE FROM parts WHERE id=? AND NOT EXISTS (SELECT 1 FROM vaults WHERE id=?)',id,id)
    ]);
    return result.results?.[0]?reply(200,result.results[0]):reply(409);
  }
  if(op==='offer'){
    if(!blob(data,128))return reply(400);
    // Expired tickets cannot be claimed even if cleanup hasn't run yet.
    await db.prepare('DELETE FROM tickets WHERE id IN (SELECT id FROM tickets WHERE expires<=unixepoch() LIMIT 50)').run();
    const row=await first('INSERT OR IGNORE INTO tickets (id,expires,data) VALUES (?,unixepoch()+300,?) RETURNING expires',id,data);
    return row?reply(200,row):reply(409);
  }
  if(op==='claim'){
    const row=await first('DELETE FROM tickets WHERE id=? AND expires>unixepoch() RETURNING data',id);
    return row?reply(200,row):reply(404);
  }
  return reply(400);
}
export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(url.pathname!=='/api/sync')return env.ASSETS.fetch(request);
    if(request.method!=='POST')return reply(405);
    const h=request.headers;
    if(h.get('Origin')!==url.origin || (h.has('Sec-Fetch-Site') && h.get('Sec-Fetch-Site')!=='same-origin'))return reply(403);
    if(h.get('Content-Type')!=='application/json')return reply(415);
    const token=h.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
    if(!token)return reply(401);
    if(!h.has('Content-Length') || Number(h.get('Content-Length'))>partLimit+256 || h.has('Content-Encoding'))return reply(413);
    let body;
    try{body=await request.json();}catch{return reply(400);}
    if(!body || typeof body.op!=='string')return reply(400);
    try{
      const type=['offer','claim'].includes(body.op)?'ticket':'vault';
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(type+':'+token));
      const id=btoa(String.fromCharCode(...new Uint8Array(digest)));
      const db=env.VERSO_DB||env.MOTLI_DB;
      try{return await handle(db,id,body);}
      catch(error){
        if(!/no such table: (vaults|tickets|parts)\b/.test(error.message))throw error;
        await setup(db);
        return await handle(db,id,body);
      }
    }catch{
      // A quota error must never be treated as an empty collection.
      return reply(503);
    }
  }
};
