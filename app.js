import {teams,conferences,rounds,bracket} from './teams.mjs';

const app=document.querySelector('#app');
const nav=document.querySelector('#nav');
const identity=document.querySelector('#identity');
const invite=new URLSearchParams(location.search).get('invite');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const badge=(team)=>team?'<img class="logo" alt="" loading="lazy" src="https://a.espncdn.com/i/teamlogos/nfl/500/'+team.toLowerCase()+'.png">':'';
const date=value=>new Date(value).toLocaleString([], {dateStyle:'medium',timeStyle:'short'});
const rulesLabels=['Playoff team','Division winner bonus','Exact seed bonus',...rounds.map(round=>round+' winner')];
const blank=()=>({seeds:{AFC:Array(7).fill(''),NFC:Array(7).fill('')},picks:{},score:['','']});
let auth,data,draft, page='overview',detail=null,toastTimer;
const activeSeed={AFC:0,NFC:0};
const themeButton=document.querySelector('#theme');
function setTheme(theme){
 document.documentElement.dataset.theme=theme;
 themeButton.textContent=theme==='dark'?'Light mode':'Dark mode';
}
setTheme(localStorage.getItem('theme')||(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'));
themeButton.addEventListener('click',()=>{
 const theme=document.documentElement.dataset.theme==='dark'?'light':'dark';
 localStorage.setItem('theme',theme);
 setTheme(theme);
});
const record=(id)=>id?'<span class="record" data-record="'+id+'">'+(data.records?.[id]?' · '+esc(data.records[id]):'')+'</span>':'';

async function api(path,body){
 const r=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);
 const json=await r.json();
 if(!r.ok)throw Error(json.error);
 return json;
}
function toast(message){
 const box=document.querySelector('#toast');
 box.textContent=message;
 box.classList.add('visible');
 clearTimeout(toastTimer);
 toastTimer=setTimeout(()=>box.classList.remove('visible'),6500);
}
const button=(label,attrs='')=>'<button class="primary" '+attrs+'>'+label+'</button>';
function entryPage(){
 if(data)return '<section class="panel entry"><h2>Already signed in</h2><div><a href="/">Return to my pool</a><p>Sign out to open a different invitation.</p></div></section>';
 let form;
 if(!auth.client||!auth.origin)form='<p>Google sign-in has not been configured.</p>';
 else if(location.origin!==auth.origin){
  const url=new URL('/',auth.origin);
  if(invite)url.searchParams.set('invite',invite);
  form='<a class="secondary" href="'+esc(url.href)+'">Continue to '+esc(url.host)+'</a>';
 }else if(!auth.authenticated){
  form='<div><h2>'+(invite?'Join the pool':'Sign in')+'</h2><p>Use the same Google account on any device to return to your picks. Only your display name appears in the pool.</p><div id="google-login"></div></div>';
 }else{
  form='<div><form id="entry-form"><h2>'+(invite?'Join the pool':'Create a pool')+'</h2><label>Display name<input name="name" required maxlength="40" placeholder="Your name"></label>'+
   (invite?'':'<label>Pool name<input name="pool" maxlength="60" placeholder="NFL Playoff Pics"></label>')+
   '<div class="actions">'+button(invite?'Join pool':'Create pool')+'</div></form>'+
   '<details><summary>Already have picks on the old site?</summary><form id="claim"><label>Transfer code<input required name="code" autocomplete="off"></label>'+button('Link my picks')+'</form></details></div>';
 }
 return  '<section class="panel entry"><div><h1 style="font:700 35px/1.05 var(--display);margin:0">How to play</h1>'+
 '<ol style="padding-left:1.3em;line-height:1.55;display:grid;gap:12px">'+
 '<li>In each conference, rank the four division winners as seeds 1–4 and three wild cards as seeds 5–7.</li>'+
 '<li>Pick the winner of each game through the Super Bowl. The bracket updates after each round.</li>'+
 '<li>Predict each team’s Super Bowl score for the tiebreaker, then select <strong>Save picks</strong> before the pool locks.</li>'+
 '</ol></div>'+form+'</section>';
}
function googleLogin(){
 const box=document.querySelector('#google-login');
 if(!box)return;
 const script=document.createElement('script');
 script.src='https://accounts.google.com/gsi/client';
 script.onerror=()=>box.textContent='Google sign-in could not load. Refresh to try again.';
 script.onload=()=>{
  google.accounts.id.initialize({client_id:auth.client,auto_select:false,callback:async ({credential})=>{
   try{
    const result=await api('google',{credential,invite});
    if(result.returning)location.replace('/');
    else location.reload();
   }catch(error){toast(error.message);}
  }});
  google.accounts.id.renderButton(box,{theme:'outline',size:'large'});
 };
 document.head.append(script);
}
function transferPage(){
 app.innerHTML='<section class="panel entry"><div><h2>Keep your picks</h2><p>Signed in as '+esc(data.me.name)+' in '+esc(data.name)+'. Get a private transfer code here, then sign in with Google on <a target="_blank" rel="noreferrer" href="'+esc(auth.origin)+'">the new site</a>. Choose “Already have picks on the old site?” and paste the code. Do this before creating or joining a pool.</p></div><div><button class="primary" id="transfer">Get transfer code</button><p>Valid for 10 minutes. Never share this code.</p><input readonly aria-label="Private transfer code" id="code" hidden></div></section>';
}
function seedTable(c,seeds){
 return '<div class="panel conference"><div class="panel-head"><span class="conf '+c.toLowerCase()+'">'+c+'</span><h3>'+ (c==='AFC'?'American':'National')+' Conference</h3></div>'+
 seeds.map((id,i)=>'<div class="team-row"><span class="seed">'+(i+1)+'</span>'+badge(id)+'<strong>'+esc(teams[id]?.name||'TBD')+record(id)+'</strong><span class="tag">'+(i===0?'BYE':i<4?'DIVISION':'WILD CARD')+'</span></div>').join('')+'</div>';
}
const medal=['♛','🥈','🥉'];
function rankOf(row){
 return data.rows.findIndex(other=>other.total===row.total&&other.error===row.error)+1;
}
function playerName(row){
 return '<button type="button" class="player-name" data-detail="'+row.id+'">'+esc(row.name)+(row.id===data.me.id?' <small>(you)</small>':'')+'</button>';
}
function podium(){
 const leaders=data.rows.filter(row=>rankOf(row)<=3);
 if(!leaders.length)return '';
 return '<section class="podium" aria-label="Top players">'+leaders.map(row=>{
  const rank=rankOf(row);
  return '<article class="panel podium-card place-'+rank+'"><span class="medal" aria-hidden="true">'+medal[rank-1]+'</span><span class="placement">'+['First','Second','Third'][rank-1]+' place</span>'+playerName(row)+'<strong>'+row.total+' <small>pts</small></strong></article>';
 }).join('')+'</section>';
}
function rankings(full=false){
 return '<section class="panel rankings"><div class="panel-head"><div><div class="eyebrow">POOL STANDINGS</div><h2>'+(full?'All entries':'Leaderboard')+'</h2>'+(!data.live?'<p>Scores are based on sample results.</p>':'')+'</div>'+(full?'':'<button class="text" data-page="leaderboard">View all →</button>')+'</div>'+
 (data.rows.length?'<div class="table-scroll"><table><thead><tr><th>Rank</th><th>Player</th><th>'+(data.results.final?'Seeding':'Projected seeding')+'</th><th>Bracket</th><th>Total</th>'+(full?'<th>Score error</th>':'')+'</tr></thead><tbody>'+
 (full?data.rows:data.rows.slice(0,5)).map(row=>{
  const rank=rankOf(row);
  return '<tr><td><span class="rank">'+rank+'</span></td><td><span class="avatar">'+esc(row.name.slice(0,2).toUpperCase())+'</span>'+playerName(row)+'</td><td>'+row.seedPoints+'</td><td>'+row.bracketPoints+'</td><td><strong class="accent">'+row.total+'</strong></td>'+(full?'<td>'+(row.error??'—')+'</td>':'')+'</tr>';
 }).join('')+'</tbody></table></div>':'<p class="empty">The leaderboard starts when the first entry is submitted.</p>')+'</section>';
}
function savedPicks(){
 const entry=data.me.entry;
 if(!entry)return '<section class="panel picks-empty"><h2>Your picks</h2><p>'+(data.locked?'The pool locked before you submitted an entry.':'You haven’t submitted picks yet.')+'</p>'+
  (data.locked?'':button('Make my picks','data-page="picks"'))+'</section>';
 const final=bracket(entry.seeds,entry.picks).at(-1);
 return '<section class="section"><div class="section-head"><h2>Your picks</h2>'+(!data.locked?button('Edit picks','data-page="picks"'):'')+'</div>'+
  '<div class="two">'+conferences.map(c=>seedTable(c,entry.seeds[c])).join('')+'</div>'+
  '<details class="panel disclosure"><summary>My bracket and Super Bowl prediction</summary><p>'+esc(teams[final.a]?.name)+' '+entry.score[0]+' · '+esc(teams[final.b]?.name)+' '+entry.score[1]+'</p>'+matchups(entry,true)+'</details></section>';
}
function overview(){
 return '<section class="summary"><div><small>YOUR POOL</small><strong>'+esc(data.name)+'</strong></div><div><small>POOL MEMBERS</small><strong>'+data.count+'</strong></div><div><small>ENTRY STATUS</small><strong>'+(data.locked?'Locked':data.me.entry?'Submitted':'Open')+'</strong></div><div><small>PICKS LOCK</small><strong>'+(data.lock?esc(date(data.lock)):'To be set')+'</strong></div></section>'+
 (data.me.owner?'<div class="actions"><a class="secondary" href="#invite-panel">Invite friends</a></div>':'')+
 savedPicks()+
 currentPicture()+
 (data.me.owner?invitePanel():'')+rankings();
}
function currentPicture(){
 const picture=data.picture;
 return '<details class="panel disclosure" id="current-picture"><summary>'+(picture?.final?'Final playoff seeds':'Current playoff picture')+
  (picture?' <span class="source">'+esc(picture.label)+'</span>':'')+'</summary>'+
  (picture?'<p>ESPN standings checked '+esc(date(picture.time))+'. '+(picture.final?'':'Seeds are projected until the regular season ends.')+'</p><div class="two">'+conferences.map(c=>seedTable(c,picture.seeds[c])).join('')+'</div>'+resultsPanel():'<p>ESPN playoff seeding is currently unavailable.</p>')+'</details>';
}
function resultsPanel(){
 const games=data.results.games;
 if(!games.length)return '';
 return '<section class="panel"><div class="panel-head"><h2>Completed playoff results</h2></div>'+rounds.map((round,i)=>{
  const winners=games.filter(g=>g.round===i);
  return winners.length?'<div class="team-row"><strong>'+round+'</strong><span>'+winners.map(g=>esc(g.winner)+(i===3?' · AFC '+g.afc+' / NFC '+g.nfc:'')).join(', ')+'</span></div>':'';
 }).join('')+'</section>';
}
function pickSeeds(){
 return '<div class="two">'+conferences.map(c=>{
  const slots=draft.seeds[c];
  const i=activeSeed[c];
  const selected=slots[i];
  const divisions=new Set(slots.slice(0,4).filter((id,j)=>id&&j!==i).map(id=>teams[id].division));
  const eligible=(id,t)=>!slots.some((pick,j)=>pick===id&&j!==i)&&(i>=4||!divisions.has(t.division));
  return '<section class="panel conference"><div class="panel-head"><span class="conf '+c.toLowerCase()+'">'+c+'</span><h3>Predicted seeds</h3></div>'+
   '<div class="seed-slots" aria-label="'+c+' seeds">'+slots.map((id,j)=>'<button type="button" data-slot="'+c+':'+j+'" aria-pressed="'+(i===j)+'" aria-label="'+c+' seed '+(j+1)+(id?', '+teams[id].name:'')+'"><small>'+(j+1)+'</small>'+badge(id)+'<span>'+(id||'—')+'</span></button>').join('')+'</div>'+
   '<div class="picker-head"><strong>Seed '+(i+1)+' · '+(i===0?'First-round bye':i<4?'Division winner':'Wild card')+'</strong>'+
   (selected?'<button type="button" class="text" data-clear="'+c+'">Clear pick</button>':'')+'</div>'+
   '<div class="division-grid">'+['East','North','South','West'].map(division=>
    '<section class="division"><h4>'+c+' '+division+'</h4><div class="team-grid">'+
    Object.entries(teams).filter(([,t])=>t.conference===c&&t.division===division).map(([id,t])=>
     '<button type="button" class="team-tile" data-team="'+c+':'+id+'" aria-pressed="false" '+(eligible(id,t)?'':'disabled')+'>'+badge(id)+'<strong>'+id+record(id)+'</strong><small>'+esc(t.name)+'</small></button>'
    ).join('')+'</div></section>'
   ).join('')+'</div><div class="picker-actions"><button type="button" class="primary" data-place="'+c+'" disabled>Place team</button></div></section>';
 }).join('')+'</div>';
}
function matchups(entry,readonly){
 const games=bracket(entry.seeds,entry.picks);
 return '<div class="rounds">'+rounds.map((label,r)=>'<section class="round"><h3>'+label+'</h3>'+games.filter(g=>g.round===r).map(g=>'<div class="match"><small>'+g.conference+'</small>'+
 [g.a,g.b].map(team=>'<button type="button" '+(readonly||!g.a||!g.b?'disabled':'')+' class="match-team '+(team&&g.winner===team?'selected':'')+'" '+(team?'data-game="'+g.id+':'+team+'"':'')+'>'+badge(team)+'<span>'+esc(teams[team]?.name||'TBD')+record(team)+'</span>'+(team&&g.winner===team?'<span class="check">✓</span>':'')+'</button>').join('')+'</div>').join('')+'</section>').join('')+'</div>';
}
function pickView(){
 const row=detail?data.rows.find(r=>r.id===detail&&r.entry):null;
 const readonly=Boolean(row)||data.locked;
 const entry=row?.entry||(readonly?data.me.entry:draft);
 if(readonly&&!row&&!data.me.entry)return '<h1>My picks</h1><p>Entries closed before you submitted picks.</p>';
 const sb=bracket(entry.seeds,entry.picks).at(-1);
 return '<button type="button" class="text" data-page="'+(row?'leaderboard':'overview')+'">← '+(row?'Leaderboard':'Overview')+'</button><div class="page-head"><div class="eyebrow">POSTSEASON PREDICTION</div><h1>'+esc(row?row.name+'’s picks':'My picks')+'</h1><p>'+(readonly?'Submitted playoff prediction.':'Choose one winner from every division for seeds 1–4, then three wild cards per conference. Select a team and press Enter, double-click it, or use Place team.')+'</p></div>'+
 (readonly?'<div class="two">'+conferences.map(c=>seedTable(c,entry.seeds[c])).join('')+'</div>':pickSeeds())+
 '<section class="section"><div class="section-head"><div><div class="eyebrow">PLAYOFF BRACKET</div><h2>Pick the winners</h2></div>'+(!readonly&&data.picture?'<button class="text" data-fill>Fill seeds from current picture</button>':'')+'</div><p>The No. 1 seed plays the lowest remaining seed in the divisional round.</p>'+matchups(entry,readonly)+'</section>'+
 '<form id="score-form" class="panel score"><div><div class="eyebrow">TIEBREAKER</div><h2>Super Bowl score</h2><p>Closest combined error across both scores wins a points tie.</p></div>'+
 ['AFC','NFC'].map((c,i)=>'<label>'+esc(teams[i?sb.b:sb.a]?.name||c)+'<input name="score'+i+'" type="number" min="0" max="99" required value="'+esc(entry.score[i])+'" '+(readonly?'disabled':'')+'></label>').join('')+
 (readonly?'':button('Save picks'))+'</form>';
}
function invitePanel(){
 const url=new URL('/',location.origin);
 url.searchParams.set('invite',data.invite);
 return '<section class="panel invite" id="invite-panel"><h2>Invite friends</h2><p>Share this link before the picks lock. To test as a second player, open it in a separate browser profile.</p>'+
 '<div class="invite-actions"><label><span class="sr">Private invite link</span><input id="invite-link" type="url" readonly value="'+esc(url.href)+'"></label><button type="button" class="secondary" data-copy>Copy invite link</button></div></section>';
}
function settings(){
 const local=data.lock?new Date(Date.parse(data.lock)-new Date(data.lock).getTimezoneOffset()*60000).toISOString().slice(0,16):'';
 return '<div class="page-head"><div class="eyebrow">COMMISSIONER</div><h1>Pool settings</h1><p>Manage your invitation, lock time, scoring, and results source.</p></div>'+
 invitePanel()+
 '<form class="panel settings" id="settings-form"><div class="two"><label>NFL season<input name="season" type="number" min="2021" max="2099" required value="'+data.season+'"></label><label>Single entry lock (your local time)<input name="lock" type="datetime-local" value="'+local+'"></label></div>'+
 '<label class="toggle"><input name="live" type="checkbox" '+(data.live?'checked':'')+'> Automatically refresh ESPN results</label><p>'+(data.results.time?'Last successful sync '+esc(date(data.results.time)):'Pool scoring uses sample data. The playoff picture and team records still update from ESPN.')+'</p>'+
 '<h2>Scoring</h2><div class="rules">'+Object.keys(data.rules).map((key,i)=>'<label>'+rulesLabels[i]+'<input type="number" name="'+key+'" min="0" max="100" required value="'+data.rules[key]+'"></label>').join('')+'</div>'+button('Save settings')+'</form>';
}
function render(){
 if(data&&!auth.authenticated)return transferPage();
 nav.innerHTML=data?[['overview','Overview'],['leaderboard','Leaderboard'],...(data.me.owner?[['settings','Settings']]:[])].map(([key,label])=>'<button data-page="'+key+'" class="'+(page===key?'active':'')+'">'+label+'</button>').join(''):'';
 identity.innerHTML=data?'<span class="avatar">'+esc(data.me.name.slice(0,2).toUpperCase())+'</span> <span>'+esc(data.me.name)+'</span>':'<span class="private"><b></b> Invite only</span>';
 if(auth.authenticated)nav.innerHTML+='<button id="logout">Sign out</button>';
 if(!data||(invite&&page==='join'))app.innerHTML=entryPage();
 else if(page==='overview')app.innerHTML=overview();
 else if(page==='picks')app.innerHTML=pickView();
 else if(page==='settings')app.innerHTML=settings();
 else app.innerHTML='<div class="page-head"><div class="eyebrow">'+esc(data.name)+'</div><h1>Leaderboard</h1><p>'+(data.locked?'Select a player’s name to see their picks.':'Other players’ picks are revealed at the lock.')+'</p></div>'+podium()+rankings(true);
}
function prune(){
 for(const game of bracket(draft.seeds,draft.picks))if(!game.winner)delete draft.picks[game.id];
}
function placeTeam(tile){
 if(!tile||tile.disabled||data.locked)return;
 const [c,team]=tile.dataset.team.split(':');
 const slots=draft.seeds[c];
 const current=activeSeed[c];
 slots[current]=team;
 const next=slots.findIndex((pick,i)=>!pick&&i>current);
 const earlier=slots.indexOf('');
 activeSeed[c]=next>=0?next:earlier>=0?earlier:current;
 prune();
 render();
 document.querySelector('[data-slot="'+c+':'+activeSeed[c]+'"]')?.focus({preventScroll:true});
}
document.addEventListener('dblclick',e=>placeTeam(e.target.closest('[data-team]')));
document.addEventListener('keydown',e=>{
 const tile=e.target.closest('[data-team]');
 if(e.key==='Enter'&&tile){
  e.preventDefault();
  if(!e.repeat)placeTeam(tile);
 }
});
document.addEventListener('click',async e=>{
 const el=e.target.closest('button');
 if(!el)return;
 if(el.id==='logout'||el.id==='transfer'){
  try{
   if(el.id==='logout'){await api('logout',{});location.reload();return;}
   const {code}=await api('transfer',{});
   const input=document.querySelector('#code');
   input.hidden=false;
   input.value=code;
   input.select();
  }catch(error){toast(error.message);}
  return;
 }
 if(el.dataset.page){page=el.dataset.page;detail=null;render();window.scrollTo(0,0);}
 if(el.dataset.detail){
  const row=data.rows.find(row=>row.id===el.dataset.detail);
  if(!row?.entry){toast('This entry will be visible after the lock.');return;}
  detail=row.id;page='picks';render();window.scrollTo(0,0);
 }
 if(el.dataset.game){const [id,team]=el.dataset.game.split(':');draft.picks[id]=team;prune();render();document.querySelector('[data-game="'+id+':'+team+'"]')?.focus();}
 if(el.hasAttribute('data-fill')){draft.seeds=structuredClone(data.picture.seeds);prune();render();}
 if(el.dataset.slot){
  const [c,i]=el.dataset.slot.split(':');
  activeSeed[c]=Number(i);
  render();
  document.querySelector('[data-slot="'+el.dataset.slot+'"]').focus({preventScroll:true});
 }
 if(el.dataset.team&&!el.disabled){
  const picker=el.closest('.conference');
  picker.querySelector('[data-team][aria-pressed="true"]')?.setAttribute('aria-pressed','false');
  el.setAttribute('aria-pressed','true');
  const confirm=picker.querySelector('[data-place]');
  confirm.disabled=false;
  confirm.textContent='Place '+el.dataset.team.split(':')[1];
 }
 if(el.dataset.place)placeTeam(el.closest('.conference').querySelector('[data-team][aria-pressed="true"]'));
 if(el.dataset.clear){
  const c=el.dataset.clear;
  draft.seeds[c][activeSeed[c]]='';
  prune();
  render();
  document.querySelector('[data-slot="'+c+':'+activeSeed[c]+'"]')?.focus({preventScroll:true});
 }
 if(el.hasAttribute('data-copy')){
  const input=document.querySelector('#invite-link');
  input.focus();
  input.select();
  try{
   await navigator.clipboard.writeText(input.value);
   toast('Invite link copied.');
  }catch{
   const copied=document.execCommand('copy');
   toast(copied?'Invite link copied.':'Link selected. Use your browser’s Copy command.');
  }
 }
});
document.addEventListener('focusin',e=>{
 if(e.target.id==='invite-link')e.target.select();
});
document.addEventListener('input',e=>{
 if(e.target.name==='score0'||e.target.name==='score1')draft.score[Number(e.target.name.at(-1))]=e.target.value;
});
document.addEventListener('submit',async e=>{
 e.preventDefault();
 const form=e.target;
 const values=Object.fromEntries(new FormData(form));
 if(e.submitter)e.submitter.disabled=true;
 try{
  if(form.id==='claim'){
   await api('claim',{code:values.code.trim()});
   location.replace('/');
   return;
  }
  if(form.id==='entry-form'){
   data=await api(invite?'join':'create',{...values,invite});
   draft=data.me.entry?structuredClone(data.me.entry):blank();
   history.replaceState(null,'','/');
   page='overview';
  }
  if(form.id==='score-form'){
   data=await api('entry',{...draft,score:draft.score.map(Number)});
   toast('Your picks are saved.');
  }
  if(form.id==='settings-form'){
   data=await api('settings',{season:values.season,lock:values.lock?new Date(values.lock).toISOString():null,live:Boolean(values.live),rules:Object.fromEntries(Object.keys(data.rules).map(key=>[key,values[key]]))});
   toast('Pool settings saved.');
  }
  render();
 }catch(err){toast(err.message);if(e.submitter)e.submitter.disabled=false;}
});
try{
 auth=await api('account');
 data=await api('pool');
 draft=data?.me.entry?structuredClone(data.me.entry):blank();
 if(invite)page='join';
 render();
 googleLogin();
}catch(e){app.textContent=e.message;}
setInterval(async()=>{
 if(!data||!auth.authenticated)return;
 try{
  const fresh=await api('pool');
  if(!fresh||fresh.me.id!==data.me.id){location.reload();return;}
  const changed=JSON.stringify(fresh)!==JSON.stringify(data);
  const lockChanged=fresh.locked!==data.locked;
  const recordsChanged=JSON.stringify(fresh.records)!==JSON.stringify(data.records);
  data=fresh;
  if(changed&&(['overview','leaderboard'].includes(page)||(page==='picks'&&lockChanged))){
   const openDetails=[...app.querySelectorAll('details')].map(item=>item.open);
   render();
   app.querySelectorAll('details').forEach((item,i)=>{item.open=Boolean(openDetails[i]);});
  }
  else if(recordsChanged)document.querySelectorAll('[data-record]').forEach(node=>{
   const value=data.records?.[node.dataset.record];
   node.textContent=value?' · '+value:'';
  });
 }catch{}
},30000);
