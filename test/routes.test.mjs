import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {sample,bracket} from '../teams.mjs';
test('pool invites, private entries, lock permissions and restart',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'nfl-test-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const origin='https://play.example.com';
 process.env.PUBLIC_ORIGIN=origin;
 process.env.POOL_DATA_DIR=dir;
 let {handle}=await import('../server.mjs');
 const view=async(p,m)=>({invite:p.owner===m.id?p.invite:null,entry:m.entry});
 function browser(){
  let cookie='';
  return async (route,data,status=200,site=origin)=>{
   const req={method:data?'POST':'GET',url:'/api/'+route,headers:{cookie,origin:site,'content-type':'application/json'},
    async *[Symbol.asyncIterator](){yield JSON.stringify(data);}};
   let result,code;
   const res={writeHead(n){code=n;},end(body){result=JSON.parse(body);},setHeader(k,v){cookie=v.split(';')[0];}};
   await handle(req,res,async token=>token,view);
   assert.equal(code,status,route+' '+JSON.stringify(result));
   return result;
  };
 }
 const a=browser(),b=browser();
 await a('create',{name:'A'},403);
 await a('google',{credential:'1'},403,'https://other.example');
 await a('google',{credential:'1'});
 const {invite}=await a('create',{name:'A'});
 assert.ok(invite);
 await b('google',{credential:'2',invite});
 await b('join',{invite:'bad',name:'B'},403);
 await b('join',{invite,name:'a'},409);
 assert.equal((await b('join',{invite,name:'B'})).invite,null);
 await b('settings',{},403);
 const entry={seeds:sample.seeds,picks:{},score:[24,17]};
 for(let i=0;i<4;i++)for(const game of bracket(entry.seeds,entry.picks))if(game.round===i)entry.picks[game.id]=game.a;
 await b('entry',entry);
 ({handle}=await import('../server.mjs?restart'));
 const laptop=browser();
 await laptop('google',{credential:'2'});
 assert.deepEqual((await laptop('pool')).entry,entry);
 const {points}=await import('../teams.mjs');
 await a('settings',{season:2026,lock:'2020-01-01T00:00:00Z',rules:points});
 await laptop('entry',entry,409);
 const late=browser();
 await late('google',{credential:'3',invite});
 await late('join',{invite,name:'Late'},409);
 await laptop('logout',{});
 assert.equal(await laptop('pool'),null);
 assert.deepEqual((await b('pool')).entry,entry);
});
