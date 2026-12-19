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
