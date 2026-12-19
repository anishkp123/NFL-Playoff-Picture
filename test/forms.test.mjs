import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
const forms=app.slice(app.indexOf('const button='),app.indexOf('function seedTable'));
const html=Function('invite','data','esc',forms+';return data?loginForm(true):entryPage()');
test('sign-in, invite and upgrade forms offer an opt-in session and browser password autofill',()=>{
 for(const [invite,data,action] of [[null,null,'login'],['abc',null,'join'],[null,{me:{name:'Player'},name:'Pool'},'claim']]){
  const page=html(invite,data,x=>x);
  assert.ok(page.includes('data-action="'+action+'"'));
  assert.match(page,/type="checkbox" name="remember">/);
  assert.ok(page.includes(action==='login'?'current-password':'new-password'));
 }
});
