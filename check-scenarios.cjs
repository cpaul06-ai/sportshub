/* Read-only live integration check. Run: node check-scenarios.cjs */
const E=require('./scenarios-engine.js');
const norm=s=>({WAS:'wsh',JAC:'jax',LA:'lar'}[s]||s.toLowerCase());
(async()=>{
 const games=[];
 for(let w=1;w<=18;w++){
  const j=await (await fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?seasontype=2&week=${w}&dates=2026&limit=100&enableOdds=true`)).json();
  for(const ev of j.events||[]){const c=ev.competitions[0],h=c.competitors.find(x=>x.homeAway==='home'),a=c.competitors.find(x=>x.homeAway==='away'),o=c.odds?.[0];games.push({id:ev.id,week:w,home:norm(h.team.abbreviation),away:norm(a.team.abbreviation),homeScore:+h.score,awayScore:+a.score,completed:!!ev.status.type.completed,defaultP:E.odds(o).p??.5});}
 }
 E.validate(games);
 const historical=games.map(g=>g.week>13?{...g,completed:false}:g),s=E.standings(historical);
 console.log('Post Week 13 records:',Object.fromEntries(['den','kc','buf'].map(t=>[t,{w:s[t].w,l:s[t].l,t:s[t].t}])));
 const inputs={den:[['nyj',.94],['lv',.85],['buf',.58],['ne',.60],['lac',.78]],kc:[['cin',.5],['ne',.6],['sf',.45],['lac',.8],['lv',.85]],buf:[['gb',.55],['chi',.53],['den',.42],['mia',.95],['nyj',.94]]},overrides={};
 for(const [t,es]of Object.entries(inputs))for(const [opp,p]of es){const gs=historical.filter(g=>g.week>13&&((g.home===t&&g.away===opp)||(g.away===t&&g.home===opp)));if(gs.length!==1)throw Error('Preset mismatch '+t+' '+opp);const g=gs[0];overrides[g.id]=g.home===t?p:1-p;}
 const start=Date.now(),r=E.simulate(historical,overrides,{count:100000});
 console.log(JSON.stringify({games:games.length,milliseconds:Date.now()-start,count:r.count,unresolved:r.unresolved,teams:Object.fromEntries(['den','kc','buf'].map(t=>[t,{division:r.teams[t].division,bye:r.teams[t].bye,expectedWins:r.records[t].expectedWins,winOut:r.records[t].winOut}]))},null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
