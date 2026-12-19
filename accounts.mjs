import {createHash,randomBytes} from 'node:crypto';
const token=()=>randomBytes(24).toString('hex');
const digest=value=>createHash('sha256').update(value).digest('hex');
const day=86400000;
const pending=new Map(), transfers=new Map();
function remember(map,key,value){
 const now=Date.now();
 for(const [id,item] of map)if(item.expires<=now)map.delete(id);
 if(map.size>=5000)throw Error('Please try again later.');
 map.set(key,{...value,expires:now+600000});
}
function lookup(map,key){
 const item=map.get(key);
 if(item?.expires>Date.now())return item;
}
function cookie(res,value,seconds){
 res.setHeader('Set-Cookie','pool_session='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+seconds+(process.env.PUBLIC_ORIGIN?.startsWith('https:')?'; Secure':''));
}
function signedIn(res,m){
 const key=token();
 m.sessions=[...(m.sessions||[]).filter(x=>x.expires>Date.now()).slice(-9),
  {hash:digest(key),expires:Date.now()+30*day}];
 cookie(res,key,30*86400);
}
export function account(req,pools){
 const key=req.headers.cookie?.match(/(?:^|; )pool_session=([a-f0-9]{48})(?:;|$)/)?.[1];
 if(!key)return {};
 const hash=digest(key);
 for(const pool of pools){
  const member=pool.members.find(x=>x.session===key||x.sessions?.some(s=>s.hash===hash&&s.expires>Date.now()));
  if(member)return {key,pool,member,sub:member.googleId};
 }
 return {key,sub:lookup(pending,key)?.sub};
}
export function register(user,p,res,name){
 if(!user.sub||user.member||!lookup(pending,user.key))throw Error('Sign in with Google first.');
 if(p.members.some(m=>m.googleId===user.sub))throw Error('You already joined this pool. Sign in again.');
 const m={id:token(),name,googleId:user.sub,entry:null};
 p.members.push(m);
 pending.delete(user.key);
 signedIn(res,m);
 return m;
}
export async function accounts(path,b,user,pools,res,save,verify){
 const {member:m,key,sub}=user;
 if(path==='/api/logout'){
  if(m&&!sub)throw Error('Link this entry before signing out.');
  if(m){
   m.sessions=m.sessions.filter(s=>s.hash!==digest(key));
   save();
  }
  pending.delete(key);
  cookie(res,'',0);
  return {};
 }
 if(path==='/api/transfer'){
  if(!m||sub)throw Error('Open your original entry first.');
  const code=token();
  remember(transfers,code,{member:m});
  return {code};
 }
 if(path==='/api/claim'){
  const original=lookup(transfers,b.code)?.member;
  if(!original||original.googleId||!sub||m||!lookup(pending,key))throw Error('Invalid or expired transfer code.');
  const pool=pools.find(p=>p.members.includes(original));
  if(pool.members.some(x=>x.googleId===sub))throw Error('This Google account already belongs to the pool.');
  original.googleId=sub;
  delete original.session;
  transfers.delete(b.code);
  pending.delete(key);
  signedIn(res,original);
  save();
  return {};
 }
 if(path==='/api/google'){
  if(m)throw Error('You are already signed in.');
  const id=await verify(b.credential);
  if(typeof id!=='string'||!id)throw Error('Sign-in failed.');
  const pool=b.invite?pools.find(p=>p.invite===b.invite):pools.find(p=>p.members.some(x=>x.googleId===id));
  const existing=pool?.members.find(x=>x.googleId===id);
  pending.delete(key);
  if(existing){
   signedIn(res,existing);
   save();
   return {returning:true};
  }
  const tmp=token();
  remember(pending,tmp,{sub:id});
  cookie(res,tmp,600);
  return {returning:false};
 }
 throw Error('Unknown account action.');
}
