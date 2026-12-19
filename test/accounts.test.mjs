import test from 'node:test';
import assert from 'node:assert/strict';
import {account,accounts,register} from '../accounts.mjs';

function browser(pools){
 let cookie='';
 const res={setHeader(name,value){assert.equal(name,'Set-Cookie');cookie=value.split(';')[0];}};
 const user=()=>account({headers:{cookie}},pools);
 return {user,call:(path,b={})=>accounts('/api/'+path,b,user(),pools,res,()=>{},async id=>id),
  join:(p,name)=>register(user(),p,res,name),legacy:key=>cookie='pool_session='+key};
}
test('persistent cross-device login, logout and identity boundaries',async()=>{
 const p={members:[],invite:'one'},pools=[p];
 const a=browser(pools);
 assert.throws(()=>a.join(p,'A'));
 await a.call('google',{credential:'alice'});
 const m=a.join(p,'A');
 m.entry={score:[31,21]};
 const saved=JSON.parse(JSON.stringify(pools));
 const b=browser(saved);
 assert.equal((await b.call('google',{credential:'alice'})).returning,true);
 assert.deepEqual(b.user().member.entry,m.entry);
 const c=browser(saved);
 await c.call('google',{credential:'bob'});
 assert.equal(c.user().member,undefined);
 await b.call('logout');
 assert.equal(b.user().member,undefined);
 assert.equal(a.user().member.name,'A');
});
test('private one-time migration preserves the owner and invalidates the old cookie',async()=>{
 const key='a'.repeat(48);
 const m={id:'old',session:key,entry:{score:[21,7]}};
 const pools=[{members:[m],owner:m.id}];
 const old=browser(pools),fresh=browser(pools);
 old.legacy(key);
 const {code}=await old.call('transfer');
 await assert.rejects(fresh.call('claim',{code}));
 await fresh.call('google',{credential:'alice'});
 await assert.rejects(fresh.call('claim',{code:'invalid'}));
 await fresh.call('claim',{code});
 assert.equal(fresh.user().member.id,pools[0].owner);
 assert.deepEqual(fresh.user().member.entry.score,[21,7]);
 assert.equal(old.user().member,undefined);
 const other=browser(pools);
 await other.call('google',{credential:'bob'});
 await assert.rejects(other.call('claim',{code}));
});
