import {createHash,randomBytes,scrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';

const derive=promisify(scrypt);
const token=()=>randomBytes(24).toString('hex');
const digest=value=>createHash('sha256').update(value).digest('hex');
const options={N:32768,r:8,p:3,maxmem:64*1024*1024};
const attempts=new Map();
let busy=0;
export function allowAttempt(req){
 const address=req.headers['x-forwarded-for']||req.socket?.remoteAddress||'local';
 const now=Date.now();
 for(const [ip,record] of attempts)if(record.until<=now)attempts.delete(ip);
 if(!attempts.has(address))attempts.set(address,{count:0,until:now+60000});
 return ++attempts.get(address).count<=20;
}
export function account(req,pools){
 const key=req.headers.cookie?.match(/(?:^|; *)pool_session=([a-f0-9]{48})(?:;|$)/)?.[1];
 if(!key)return {};
 const hash=digest(key);
 for(const pool of pools){
  const member=pool.members.find(x=>(!x.login&&x.session===key)||x.sessions?.some(s=>s.hash===hash&&s.expires>Date.now()));
  if(member&&!member.removed)return {key,pool,member};
 }
 return {};
}
function cookie(res,key,seconds){
 const secure=process.env.PUBLIC_ORIGIN?.startsWith('https:')?'; Secure':'';
 const age=seconds===undefined?'':'; Max-Age='+seconds;
 res.setHeader('Set-Cookie','pool_session='+key+'; Path=/; HttpOnly; SameSite=Lax'+secure+age);
}
export function signIn(res,m,remember){
 const key=token();
 const seconds=remember===true?30*86400:12*3600;
 m.sessions=[...(m.sessions||[]).filter(x=>x.expires>Date.now()).slice(-9),
  {hash:digest(key),expires:Date.now()+seconds*1000}];
 cookie(res,key,remember===true?seconds:undefined);
}
export function logout(res,{member,key}){
 if(member?.login)member.sessions=member.sessions.filter(s=>s.hash!==digest(key));
 cookie(res,'',0);
}
function find(pools,name){
 for(const pool of pools){
  const member=pool.members.find(x=>x.login?.username===name);
  if(member)return {pool,member};
 }
}
export async function credentials(pools,b,creating,replacing=null){
 const username=typeof b.username==='string'?b.username.trim().toLowerCase():'';
 if(!/^[a-z0-9_.-]{3,32}$/.test(username))throw Error('Use 3–32 letters, digits, dots, hyphens or underscores for your username.');
 if(typeof b.password!=='string'||b.password.length>128||!b.password.length)throw Error('Enter a password of up to 128 characters.');
 if(creating&&([...b.password].length<8||!/[0-9]/.test(b.password)||!/[\p{P}\p{S}]/u.test(b.password)))
  throw Error('Use at least 8 characters, including a number and a special character.');
 if(busy>=3)throw Error('Sign-in is busy. Please try again shortly.');
 const existing=find(pools,username);
 const salt=creating?token():existing?.member.login.salt||token();
 busy++;
 try{
  const hash=await derive(b.password,salt,64,options);
  if(creating){
   const taken=find(pools,username);
   if(taken&&taken.member!==replacing)throw Error('Username already in use. Choose another or sign in.');
   return {username,salt,hash:hash.toString('hex')};
  }
  if(!existing||existing.member.removed||!timingSafeEqual(hash,Buffer.from(existing.member.login.hash,'hex')))return null;
  return existing;
 }finally{busy--;}
}
