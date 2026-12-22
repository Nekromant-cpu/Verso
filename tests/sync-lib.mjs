import {readFileSync as read} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker from '../src/_worker.js';
const source=name=>read('src/'+name+'.js','utf8');
export const core=new Function(source('model')+'\n'+source('sync-core')+'\n'+source('blocks')+
  '\nreturn {defaults,dayKey,makeRound,newId,rateCard,base64url,syncRandom,syncKeys,syncSecret,studyCopy,syncSnapshot,syncPayload,mergeSync,applyStudy,syncRequest,uploadBlocks,downloadBlocks,splitBlocks};')();
export const starter=()=>JSON.parse(read('web/index.html','utf8').match(/id="seed">([^<]+)</)[1]);
export function mockD1(){
  const db=new DatabaseSync(':memory:');
  const binding={
    prepare(sql){
      let values=[];
      return {
        bind(...args){values=args;return this;},
        first(){return db.prepare(sql).get(...values);},
        run(){return {results:db.prepare(sql).all(...values)};}
      };
    },
    batch(rows){
      db.exec('BEGIN');
      try{const results=rows.map(row=>row.run()); db.exec('COMMIT');return results;}
      catch(error){db.exec('ROLLBACK');throw error;}
    }
  };
  return {db,fetch:request=>worker.fetch(request,{VERSO_DB:binding})};
}
