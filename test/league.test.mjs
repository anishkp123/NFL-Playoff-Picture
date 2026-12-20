import test from 'node:test';
import assert from 'node:assert/strict';
import {poolView,manage,rename} from '../league.mjs';
import {sample,points,bracket} from '../teams.mjs';

function fixture(){
 const owner={id:'a',name:'Owner'};
 const entry={seeds:sample.seeds,picks:{},score:[24,17]};
 for(let i=0;i<4;i++)for(const game of bracket(entry.seeds,entry.picks))if(game.round===i)entry.picks[game.id]=game.a;
 const player={id:'b',name:'Player',login:{username:'test',hash:'secret'},sessions:[{hash:'secret'}],entry};
 const p={members:[owner,player],owner:owner.id,results:sample,rules:points,invite:'original'};
 return {owner,player,p};
}
test('private review, eligibility, approval amount, lock and reversal',()=>{
 const {owner,player,p}=fixture();
 const act=(action,fields={})=>manage(p,owner,{action,id:player.id,...fields});
 assert.equal(poolView(p,player).me.status,'Pending');
 assert.equal(poolView(p,player).members,undefined);
 assert.equal(poolView(p,owner).rows.length,0);
 assert.throws(()=>manage(p,player,{action:'approve',id:'b',buyIn:0}));
 assert.throws(()=>manage(p,owner,{action:'remove',id:'a'}));
 assert.throws(()=>act('remove',{id:'outside'}));
 act('details',{name:'New name',notes:'Details',buyIn:2500,closed:true});
 assert.equal(p.name,'New name');
 assert.equal(p.closed,true);
 assert.throws(()=>act('approve',{buyIn:0}));
 act('approve',{buyIn:2500});
 const view=poolView(p,owner);
 assert.equal(view.members[1].amount,2500);
 assert.equal(view.rows[0].entry,null);
 assert.ok(!JSON.stringify(view).includes('secret'));
 p.lock='2020-01-01';
 assert.deepEqual(poolView(p,owner).rows[0].entry,player.entry);
 act('decline');
 assert.equal(poolView(p,owner).rows.length,0);
 assert.equal(poolView(p,player).me.status,'Declined');
 act('pending');
 assert.equal(poolView(p,player).me.status,'Pending');
 act('rotate');
 assert.notEqual(p.invite,'original');
});
test('removal revokes sessions and restoration preserves picks but requires approval',()=>{
 const {owner,player,p}=fixture();
 const picks=player.entry;
 assert.throws(()=>rename(p,player,'OWNER'));
 rename(p,player,'New Name');
 manage(p,owner,{action:'approve',id:'b',buyIn:0});
 manage(p,owner,{action:'remove',id:'b'});
 assert.equal(poolView(p,owner).count,1);
 assert.equal(poolView(p,owner).rows.length,0);
 assert.deepEqual(player.sessions,[]);
 assert.throws(()=>poolView(p,player));
 manage(p,owner,{action:'restore',id:'b'});
 assert.equal(poolView(p,owner).count,2);
 assert.equal(poolView(p,player).me.status,'Pending');
 assert.deepEqual(player.entry,picks);
});
