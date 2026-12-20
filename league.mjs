import {randomBytes} from 'node:crypto';
import {score} from './teams.mjs';

export const locked=p=>Boolean(p.lock&&Date.now()>=Date.parse(p.lock));
function eligible(p,m){
 return !m.removed&&(m.id===p.owner||m.review==='approved');
}
function status(p,m){
 if(m.removed)return 'Removed';
 if(!m.entry)return 'No picks';
 if(eligible(p,m))return 'Approved';
 return m.review==='declined'?'Declined':'Pending';
}
export function poolView(p,m,records){
 if(m.removed)throw Error('You no longer have access to this pool.');
 const owner=m.id===p.owner;
 const active=p.members.filter(x=>!x.removed);
 const rows=active.filter(x=>x.entry&&eligible(p,x)).map(x=>({
  name:x.name,id:x.id,...score(x.entry,p.results,p.rules),
  entry:locked(p)||x.id===m.id?x.entry:null
 }));
 rows.sort((a,b)=>b.total-a.total||(a.error??Infinity)-(b.error??Infinity));
 return {
  name:p.name,closed:Boolean(p.closed),notes:p.notes||'',buyIn:p.buyIn||0,season:p.season,lock:p.lock,locked:locked(p),
  live:p.live,results:p.results,records:records?.records||{},picture:records?.picture||null,rows,rules:p.rules,
  count:active.length,me:{id:m.id,name:m.name,username:m.login?.username,owner,entry:m.entry,status:status(p,m)},
  invite:owner?p.invite:null,
  members:owner?p.members.map(x=>({id:x.id,name:x.name,username:x.login?.username,
   status:status(p,x),approvedAt:x.approvedAt,amount:x.approvedAmount})):undefined
 };
}
function requiredName(value,max){
 if(typeof value!=='string'||!value.trim()||value.trim().length>max)throw Error('Enter a name of up to '+max+' characters.');
 return value.trim();
}
export function rename(p,m,value){
 const name=requiredName(value,40);
 if(p.members.some(x=>x!==m&&x.name.toLowerCase()===name.toLowerCase()))throw Error('Display name already taken.');
 m.name=name;
}
export function manage(p,m,b){
 if(m.id!==p.owner)throw Error('Only the commissioner can manage the league.');
 if(b.action==='details'){
  const name=requiredName(b.name,60);
  if(typeof b.notes!=='string'||b.notes.length>800)throw Error('League notes must be at most 800 characters.');
  if(!Number.isSafeInteger(b.buyIn)||b.buyIn<0||b.buyIn>99999999)throw Error('Enter a valid buy-in amount.');
  Object.assign(p,{name,closed:b.closed===true,notes:b.notes.trim(),buyIn:b.buyIn});
  return;
 }
 if(b.action==='rotate'){
  p.invite=randomBytes(24).toString('hex');
  return;
 }
 const target=p.members.find(x=>x.id===b.id);
 if(!target||target===m)throw Error('Select another member of this league.');
 if(b.action==='remove'&&!target.removed){
  target.sessions=[];
  delete target.session;
  target.removed=true;
 }else if(b.action==='restore'&&target.removed){
  target.removed=false;
 }else if(!target.removed&&target.entry&&['approve','decline','pending'].includes(b.action)){
  if(b.action==='approve'){
   if(b.buyIn!==(p.buyIn||0))throw Error('The buy-in changed. Refresh before approving.');
   target.review='approved';
   target.approvedAmount=p.buyIn||0;
   target.approvedAt=Date.now();
   return;
  }
  target.review=b.action==='decline'?'declined':'pending';
 }else throw Error('This action is unavailable. Refresh your league.');
 if(b.action==='remove'||b.action==='restore')target.review='pending';
 delete target.approvedAt;
 delete target.approvedAmount;
}
