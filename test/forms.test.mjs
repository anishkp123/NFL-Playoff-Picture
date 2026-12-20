import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const forms=app.slice(app.indexOf('const button='),app.indexOf('function seedTable'));
const html=Function('invite','data','esc','login',forms+';if(login)signingUp=false;return data?loginForm(true):entryPage()');
test('sign-up, login, invitation and upgrade forms',()=>{
 for(const [invite,data,action] of [[null,null,'create'],[null,null,'login'],['abc',null,'join'],[null,{me:{name:'Player'},name:'Pool'},'claim']]){
  const page=html(invite,data,x=>x,action==='login');
  assert.ok(page.includes('data-action="'+action+'"'));
  assert.match(page,/type="checkbox" name="remember">/);
  assert.match(page,/type="checkbox" id="show-password"/);
  assert.match(page,/type="password"/);
  if(!data)assert.match(page,/>Sign up<.*>Log in</);
  if(action==='login'){
   assert.match(page,/current-password/);
   assert.doesNotMatch(page,/pattern=|Display name|Pool name/);
  }else{
   assert.match(page,/new-password/);
   const rule=new RegExp('^'+page.match(/pattern="([^"]+)"/)[1]+'$','v');
   assert.ok(rule.test('sample1!'));
   for(const bad of ['abcde1!','abcdefgh1','abcdefgh!','abcdef1 '])assert.ok(!rule.test(bad));
  }
 }
});
test('checkbox reveals and masks the password',()=>{
 let toggle;
 const input={type:'password'};
 const doc={addEventListener:(_,handler)=>toggle=handler,querySelector:()=>input};
 Function('document',app.slice(app.indexOf("document.addEventListener('change'"),app.indexOf("document.addEventListener('input'")))(doc);
 for(const checked of [true,false]){
  toggle({target:{id:'show-password',checked}});
  assert.equal(input.type,checked?'text':'password');
 }
});

test('account menu and commissioner controls render only for intended roles',async()=>{
 const {poolView}=await import('../league.mjs');
 const {sample,points}=await import('../teams.mjs');
 const owner={name:'Host',id:'a',login:{username:'host'}};
 const member={name:'<Player>',id:'b',entry:{},login:{username:'player'}};
 const pool={name:'Friends',members:[owner,member],owner:'a',notes:'<script>',buyIn:1000,invite:'invite',rules:points,season:2026,results:sample};
 const sections=app.slice(app.indexOf('function invitePanel'),app.indexOf('function render()'));
 const ui=Function('data','location','esc','button','rulesLabels',sections+
  ';return {menu:accountMenu(),profile:profile(),info:leagueInfo(),admin:data.me.owner?settings():null}');
 const render=m=>ui(poolView(pool,m),{origin:'https://example.com'},v=>String(v).replaceAll('<','&lt;'),v=>v,[]);
 const admin=render(owner);
 assert.match(admin.admin,/Confirm payment & approve/);
 assert.match(admin.admin,/data-manage="remove" data-id="b"/);
 assert.doesNotMatch(admin.admin,/data-manage="remove" data-id="a"|<script>|<Player>/);
 assert.match(admin.menu,/League settings/);
 const player=render(member);
 assert.match(player.info,/awaiting commissioner approval/);
 assert.match(player.menu,/Account settings/);
 assert.match(player.menu,/Sign out/);
 assert.doesNotMatch(player.menu,/League settings/);
 assert.match(player.profile,/Change password/);
});
