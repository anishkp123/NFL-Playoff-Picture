const divisions = {
 AFC: {East:'BUF Buffalo Bills|MIA Miami Dolphins|NE New England Patriots|NYJ New York Jets',North:'BAL Baltimore Ravens|CIN Cincinnati Bengals|CLE Cleveland Browns|PIT Pittsburgh Steelers',South:'HOU Houston Texans|IND Indianapolis Colts|JAX Jacksonville Jaguars|TEN Tennessee Titans',West:'DEN Denver Broncos|KC Kansas City Chiefs|LV Las Vegas Raiders|LAC Los Angeles Chargers'},
 NFC: {East:'DAL Dallas Cowboys|NYG New York Giants|PHI Philadelphia Eagles|WSH Washington Commanders',North:'CHI Chicago Bears|DET Detroit Lions|GB Green Bay Packers|MIN Minnesota Vikings',South:'ATL Atlanta Falcons|CAR Carolina Panthers|NO New Orleans Saints|TB Tampa Bay Buccaneers',West:'ARI Arizona Cardinals|LAR Los Angeles Rams|SF San Francisco 49ers|SEA Seattle Seahawks'}
};
export const conferences = Object.keys(divisions);
export const teams = Object.fromEntries(Object.entries(divisions).flatMap(([conference, groups])=>Object.entries(groups).flatMap(([division,list])=>list.split('|').map(item=>{
 const id=item.split(' ')[0];
 return [id,{name:item.slice(id.length+1),conference,division}];
}))));
export const rounds=['Wild card','Divisional','Conference championship','Super Bowl'];
export const points={qualified:2,division:2,seed:3,round0:4,round1:6,round2:8,round3:12};
export const sample={seeds:{AFC:['DEN','NE','JAX','PIT','HOU','BUF','LAC'],NFC:['SEA','CHI','PHI','CAR','LAR','SF','GB']},games:[],final:false,label:'Sample playoff picture'};
export function bracket(seeds,picks={}){
 const games=[];
 const game=(id,round,a,b,conference)=>{
  const winner=a&&b&&[a,b].includes(picks[id])?picks[id]:null;
  games.push({id,round,a,b,conference,winner});
  return winner;
 };
 const champions=conferences.map(c=>{
  const s=seeds[c]||[];
  const wild=[[1,6],[2,5],[3,4]].map(([a,b],i)=>game(c+'w'+i,0,s[a],s[b],c));
  const ready=wild.every(Boolean);
  if(ready)wild.sort((a,b)=>s.indexOf(a)-s.indexOf(b));
  const first=game(c+'d0',1,s[0],ready?wild[2]:null,c);
  const second=game(c+'d1',1,ready?wild[0]:null,ready?wild[1]:null,c);
  return game(c+'c',2,first,second,c);
 });
 game('sb',3,...champions,'NFL');
 return games;
}
export function score(entry,results,rules){
 let seedPoints=0, bracketPoints=0, error=null;
 for(const c of conferences) {
  const actual=results.seeds[c]||[];
  entry.seeds[c].forEach((team,i)=>{
   if(!team||!actual.includes(team))return;
   seedPoints+=rules.qualified;
   if(i<4&&actual.indexOf(team)<4)seedPoints+=rules.division;
   if(actual[i]===team)seedPoints+=rules.seed;
  });
 }
 for(const g of bracket(entry.seeds,entry.picks)){
  if(g.winner&&results.games.some(r=>r.round===g.round&&r.winner===g.winner))bracketPoints+=rules['round'+g.round];
 }
 const final=results.games.find(g=>g.round===3);
 if(final&&entry.score.every(Number.isInteger))
  error=Math.abs(entry.score[0]-final.afc)+Math.abs(entry.score[1]-final.nfc);
 return {seedPoints,bracketPoints,total:seedPoints+bracketPoints,error};
}
