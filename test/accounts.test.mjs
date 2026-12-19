import test from 'node:test';
import assert from 'node:assert/strict';
import {account,credentials,signIn,logout,allowAttempt} from '../accounts.mjs';

test('password hashes, session lifetimes and revocation',async()=>{
 process.env.PUBLIC_ORIGIN='https://192.0.2.1';
 const b={username:'Player1',password:'a sample passphrase for tests'};
 await assert.rejects(credentials([],{...b,password:'short'},true));
 const m={login:await credentials([],b,true)};
 const pools=[{members:[m]}];
 assert.ok(!JSON.stringify(pools).includes(b.password));
 assert.equal(await credentials(pools,{...b,password:'incorrect'},false),null);
 assert.equal((await credentials(pools,{...b,username:'PLAYER1'},false)).member,m);
 await assert.rejects(credentials(pools,b,true));
 let cookie;
 const res={setHeader(k,v){cookie=v;}};
 const request=()=>({headers:{cookie:cookie.split(';')[0]}});
 signIn(res,m,true);
 assert.match(cookie,/HttpOnly; SameSite=Lax; Secure; Max-Age=2592000/);
 const first=request();
 assert.ok(!JSON.stringify(m).includes(cookie.split(';')[0].split('=')[1]));
 signIn(res,m,false);
 assert.doesNotMatch(cookie,/Max-Age|Expires/);
 const second=request();
 assert.ok(m.sessions[1].expires<=Date.now()+12*3600000);
 logout(res,account(first,pools));
 assert.match(cookie,/Max-Age=0/);
 assert.equal(account(first,pools).member,undefined);
 assert.equal(account(second,pools).member,m);
 m.sessions[0].expires=Date.now()-1;
 assert.equal(account(second,pools).member,undefined);
});
test('limit repeated attempts from the same client',()=>{
 const req={headers:{'x-forwarded-for':'192.0.2.9'}};
 for(let i=0;i<20;i++)assert.ok(allowAttempt(req));
 assert.equal(allowAttempt(req),false);
});
