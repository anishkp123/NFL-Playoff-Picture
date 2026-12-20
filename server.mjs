import {locked,poolView,manage,rename} from './league.mjs';
import {account,credentials,allowAttempt,signIn,logout} from './accounts.mjs';

import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {conferences,teams,points,sample,bracket,score} from './teams.mjs';

const token=()=>randomBytes(24).toString('hex');
const dataDir=process.env.POOL_DATA_DIR||fileURLToPath(new URL('.',import.meta.url));
const dbPath=join(dataDir,'state.json');
let pools=[];
try {pools=JSON.parse(readFileSync(dbPath,'utf8'));} catch(e){if(e.code!=='ENOENT')throw e;}
function save(){
 const temp=join(dataDir,'state.tmp');
 writeFileSync(temp,JSON.stringify(pools),{mode:0o600});
 renameSync(temp,dbPath);
}
const exec=promisify(execFile);
async function feed(url){
 const {stdout}=await exec('curl',['-fsS','--max-time','15',url],{maxBuffer:4e6});
 return JSON.parse(stdout);
}
const espn='https://site.api.espn.com/apis';
const standingsCache=new Map();
const standingsPending=new Map();
function playoffPicture(standings,season,time){
  const seeds={};
  const clinched=[];
  for(const c of conferences){
   const entries=standings.children.find(group=>group.abbreviation===c)?.standings.entries||[];
   seeds[c]=Array(7).fill(null);
   const gamesPlayed=[];
   for(const e of entries){
    const stat=name=>e.stats.find(s=>s.name===name)?.value;
    const seed=stat('playoffSeed');
    const id=e.team.abbreviation;
    gamesPlayed.push(stat('wins')+stat('losses')+stat('ties'));
    if(Number.isInteger(seed)&&seed>=1&&seed<=7&&teams[id]?.conference===c){
     seeds[c][seed-1]=id;
    }
   }
   if(new Set(seeds[c]).size!==7||seeds[c].includes(null))return null;
   clinched.push(gamesPlayed.length===16&&gamesPlayed.every(n=>n>=17));
  }
 return {seeds,final:clinched.every(Boolean),label:'ESPN • '+season+' season',time};
}
function getStandings(season){
 if(standingsPending.has(season))return standingsPending.get(season);
 const saved=standingsCache.get(season);
 if(saved&&Date.now()-saved.time<300_000)return Promise.resolve(saved);
 const task=feed(espn+'/v2/sports/football/nfl/standings?season='+season).then(standings=>{
  if(standings.season?.year!==season)throw Error('ESPN returned standings for a different season.');
  const records={};
  for(const group of standings.children){
   for(const entry of group.standings.entries){
    const id=entry.team.abbreviation;
    const stat=name=>entry.stats.find(item=>item.name===name)?.value;
    const [wins,losses,ties]=['wins','losses','ties'].map(stat);
    if(Object.hasOwn(teams,id)&&[wins,losses,ties].every(Number.isInteger)){
     records[id]=[wins,losses,...(ties?[ties]:[])].join('-');
    }
   }
  }
  if(Object.keys(records).length!==Object.keys(teams).length)throw Error('Team records are incomplete.');
  const time=Date.now();
  const result={picture:playoffPicture(standings,season,time),records,time};
  standingsCache.set(season,result);
  return result;
 }).finally(()=>standingsPending.delete(season));
 standingsPending.set(season,task);
 return task;
}
const cache=new Map();
const pending=new Map();
function sync(season,force=false){
 if(pending.has(season))return pending.get(season);
 const cached=cache.get(season);
 if(cached&&!force&&Date.now()-cached.time<300_000)return Promise.resolve(cached);
 const task=(async()=>{
  const months=['01','02','03'].map(month=>espn+'/site/v2/sports/football/nfl/scoreboard?limit=100&dates='+(season+1)+month);
  const [{picture},...boards]=await Promise.all([getStandings(season),...months.map(feed)]);
  if(!picture)throw Error('ESPN has not published a complete playoff picture for this season.');
  const games=[];
  const seen=new Set();
  for(const event of boards.flatMap(b=>b.events)){
   const contest=event.competitions[0];
   const headline=contest.notes?.[0]?.headline||'';
   const round=['Wild Card','Divisional','Championship','Super Bowl'].findIndex(label=>headline.includes(label));
   if(seen.has(event.id)||event.season.type!==3||event.season.year!==season||!contest.status.type.completed||round<0)continue;
   const winner=contest.competitors.find(team=>team.winner)?.team.abbreviation;
   if(!teams[winner])continue;
   const game={round,winner};
   if(round===3){
    for(const team of contest.competitors){
     const conference=teams[team.team.abbreviation]?.conference;
     if(conference)game[conference.toLowerCase()]=Number(team.score);
    }
    if(!Number.isInteger(game.afc)||!Number.isInteger(game.nfc))continue;
   }
   seen.add(event.id);
   games.push(game);
  }
  const result={...picture,games,time:Date.now()};
  cache.set(season,result);
  return result;
 })().finally(()=>pending.delete(season));
 pending.set(season,task);
 return task;
}
async function dashboard(p,m){
 const records=await getStandings(p.season).catch(()=>standingsCache.get(p.season));
 return poolView(p,m,records);
}
function validEntry(b){
 const {seeds,picks,score:prediction}=b;
 if(!seeds||!picks||!Array.isArray(prediction)||prediction.length!==2||prediction.some(n=>!Number.isInteger(n)||n<0||n>99)||prediction[0]===prediction[1])return false;
 for(const c of conferences){
  const s=seeds[c];
  if(!Array.isArray(s)||s.length!==7||new Set(s).size!==7||s.some(id=>!Object.hasOwn(teams,id)||teams[id].conference!==c)||new Set(s.slice(0,4).map(id=>teams[id].division)).size!==4)return false;
 }
 const games=bracket(seeds,picks);
 if(games.some(g=>!g.winner))return false;
 return games.at(-1).winner===(prediction[0]>prediction[1]?games.at(-1).a:games.at(-1).b);
}
function reply(res,code,data){res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
async function body(req){
 let raw='';
 for await(const chunk of req){
  raw+=chunk;
  if(raw.length>16000)throw Error('Request is too large.');
 }
 try{
  const b=JSON.parse(raw||'{}');
  if(b&&typeof b==='object'&&!Array.isArray(b))return b;
 }catch{}
 throw Error('Invalid request body.');
}
const assets={'/':['index.html','text/html'],'/app.js':['app.js','text/javascript'],'/style.css':['style.css','text/css'],'/teams.mjs':['teams.mjs','text/javascript']};
export async function handle(req,res,view=dashboard){
 let path;
 try{path=new URL(req.url,'http://localhost').pathname;}
 catch{return reply(res,400,{error:'Invalid URL.'});}
 if(req.method==='GET'&&Object.hasOwn(assets,path)){
  const [file,type]=assets[path];
  res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache','Referrer-Policy':'strict-origin','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff'});
  return res.end(readFileSync(new URL(file,import.meta.url)));
 }
 try{
  const user=account(req,pools);
  let {pool:p,member:m}=user;
  const origin=process.env.PUBLIC_ORIGIN;
  if(req.method==='GET'&&path==='/api/account'){
   return reply(res,200,{method:'password',authenticated:Boolean(m?.login)});
  }
  if(req.method==='POST'){
   if(!origin||req.headers.origin!==origin||req.headers['content-type']?.split(';')[0]!=='application/json')
    return reply(res,403,{error:'Open the configured site to continue.'});
   if(path==='/api/logout'){
    if(m&&!m.login)return reply(res,409,{error:'Set a password before signing out.'});
    logout(res,user);
    save();
    return reply(res,200,{});
   }
   if(['/api/login','/api/create','/api/join','/api/claim'].includes(path)){
    if(!allowAttempt(req))return reply(res,429,{error:'Too many attempts. Try again in a minute.'});
    const b=await body(req);
    if(path==='/api/claim'){
     if(!m||m.login)return reply(res,403,{error:'Open your original entry first.'});
     const login=await credentials(pools,b,true);
     if(m.removed||m.login)return reply(res,409,{error:'Already linked. Sign in again.'});
     m.login=login;
     delete m.session;
     delete m.googleId;
     m.sessions=[];
    }else if(m){
     return reply(res,409,{error:'Already signed in. Reload to continue.'});
    }else if(path==='/api/login'){
     const match=await credentials(pools,b,false);
     if(!match)return reply(res,401,{error:'Incorrect username or password.'});
     m=match.member;
    }else{
     const name=typeof b.name==='string'?b.name.trim().slice(0,40):'';
     if(!name)return reply(res,400,{error:'Enter your display name.'});
     const join=path==='/api/join';
     if(join){
      p=pools.find(pool=>pool.invite===b.invite);
      if(!p||typeof b.invite!=='string'||!b.invite)return reply(res,403,{error:'This invite is invalid.'});
     }
     const login=await credentials(pools,b,true);
     m={id:token(),name,login,entry:null};
     if(join){
      if(p.invite!==b.invite)return reply(res,403,{error:'This invitation expired.'});
      if(p.closed)return reply(res,409,{error:'Registration is closed.'});
      if(locked(p))return reply(res,409,{error:'This pool has already locked.'});
      if(p.members.some(x=>x.name.toLowerCase()===name.toLowerCase()))return reply(res,409,{error:'That display name is already taken.'});
      p.members.push(m);
     }else{
      p={name:String(b.pool||'NFL Playoff Pics').trim().slice(0,60)||'NFL Playoff Pics',invite:token(),season:2026,lock:null,live:false,results:sample,rules:{...points},members:[m],owner:m.id};
      pools.push(p);
     }
    }
    signIn(res,m,b.remember);
    save();
    return reply(res,200,{ok:true});
   }
  }
  if(req.method==='GET'&&path==='/api/pool')return reply(res,200,p?await view(p,m):null);
  if(!p||!m.login)return reply(res,401,{error:'Join with an invitation or create your own pool.'});
  if(req.method==='POST'&&path==='/api/manage'){
   if(m.id!==p.owner)return reply(res,403,{error:'Only the commissioner can manage members.'});
   manage(p,m,await body(req));
   save();
   return reply(res,200,poolView(p,m,standingsCache.get(p.season)));
  }
  if(req.method==='POST'&&path==='/api/profile'){
   const b=await body(req);
   if(m.removed)return reply(res,403,{error:'Access revoked.'});
   rename(p,m,b.name);
   save();
   return reply(res,200,poolView(p,m,standingsCache.get(p.season)));
  }
  if(req.method==='POST'&&path==='/api/password'){
   if(!allowAttempt(req))return reply(res,429,{error:'Try again in a minute.'});
   const b=await body(req);
   const original=m.login;
   const username=original.username;
   const match=await credentials(pools,{username,password:b.current},false);
   if(match?.member!==m)return reply(res,403,{error:'Incorrect current password.'});
   const next=await credentials(pools,{username,password:b.password},true,m);
   if(m.removed||m.login!==original||account(req,pools).member!==m)return reply(res,409,{error:'Please log in again.'});
   m.login=next;
   m.sessions=[];
   signIn(res,m,false);
   save();
   return reply(res,200,{ok:true});
  }
  if(req.method==='POST'&&path==='/api/entry'){
   const b=await body(req);
   if(locked(p))return reply(res,409,{error:'Picks have locked.'});
   if(!validEntry(b))return reply(res,400,{error:'Complete all 14 seeds, pick one winner per division and per game, and enter a Super Bowl score that matches your winner.'});
   m.entry={seeds:b.seeds,picks:b.picks,score:b.score};
   save();
   return reply(res,200,await view(p,m));
  }
  if(req.method==='POST'&&path==='/api/settings'){
   if(m.id!==p.owner)return reply(res,403,{error:'Only the commissioner can change settings.'});
   const b=await body(req);
   const season=Number(b.season);
   if(!Number.isInteger(season)||season<2021||season>2099)throw Error('Enter a supported NFL season year.');
   if(b.lock&&!Number.isFinite(Date.parse(b.lock)))throw Error('Enter a valid lock time.');
   const rules=Object.fromEntries(Object.keys(points).map(k=>[k,Number(b.rules?.[k])]));
   if(Object.values(rules).some(n=>!Number.isInteger(n)||n<0||n>100))throw Error('Point values must be whole numbers from 0 to 100.');
   const results=b.live?await sync(season,true):sample;
   Object.assign(p,{season,lock:b.lock||null,rules,live:Boolean(b.live),results});
   save();
   return reply(res,200,await view(p,m));
  }
  return reply(res,404,{error:'Page not found.'});
 }catch(e){
  return reply(res,400,{error:e.message.startsWith('Command failed')?'The ESPN feed is temporarily unavailable. Your existing results are still saved.':e.message});
 }
}
async function refresh(){
 for(const p of pools.filter(pool=>pool.live)){
  const season=p.season;
  try{
   const results=await sync(season);
   if(p.live&&p.season===season){p.results=results;save();}
  }catch(e){console.error('Could not refresh ESPN season',season,e.message.split('\n')[0]);}
 }
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const origin=new URL(process.env.PUBLIC_ORIGIN);
 if(origin.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(origin.hostname))throw Error('Use HTTPS outside local development.');
 if(!pools.length)save();
 const server=createServer((req,res)=>handle(req,res));
 server.listen(Number(process.env.PORT||3000),process.env.BIND_ADDRESS||'127.0.0.1',refresh);
 setInterval(refresh,300_000).unref();
}
