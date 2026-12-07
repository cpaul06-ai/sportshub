/* Shared by the browser worker and Node tests. No DOM, network, or account state. */
(function (root) {
  'use strict';
  const divisions = {
    'AFC East': ['buf','mia','ne','nyj'], 'AFC North': ['bal','cin','cle','pit'],
    'AFC South': ['hou','ind','jax','ten'], 'AFC West': ['den','kc','lv','lac'],
    'NFC East': ['dal','nyg','phi','wsh'], 'NFC North': ['chi','det','gb','min'],
    'NFC South': ['atl','car','no','tb'], 'NFC West': ['ari','lar','sf','sea']
  };
  const codes = Object.values(divisions).flat();
  const division = Object.fromEntries(Object.entries(divisions).flatMap(([d,ts])=>ts.map(t=>[t,d])));
  const conference = t => division[t].slice(0,3);
  function rng(seed=672319) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t=Math.imul(seed ^ seed>>>15,1|seed); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
  function market(home,away) {
    const implied = v => v == null || !Number.isFinite(+v) || Math.abs(+v)<100 ? null : +v>0 ? 100/(+v+100) : -v/(-v+100);
    const h=implied(home),a=implied(away);
    return h===null || a===null ? null : h/(h+a);
  }
  function odds(o={}) {
    const read=side=>o[side+'TeamOdds']?.moneyLine??o.moneyline?.[side]?.close?.odds??o.moneyline?.[side]?.current?.odds??o.moneyline?.[side]?.open?.odds;
    return {homeML:read('home'),awayML:read('away'),p:market(read('home'),read('away'))};
  }
  function probability(g,overrides={}) {
    if(g.completed) return g.homeScore===g.awayScore ? .5 : +(g.homeScore>g.awayScore);
    const p=overrides[g.id] ?? g.defaultP ?? .5;
    if(!Number.isFinite(p)||p<0||p>1) throw Error('Invalid probability for '+g.id);
    return p;
  }
  function validate(games,full=true) {
    const ids=new Set(),count=Object.fromEntries(codes.map(t=>[t,0]));
    for(const g of games) {
      if(ids.has(g.id)||!division[g.home]||!division[g.away]||g.home===g.away) throw Error('Duplicate or invalid matchup '+g.id);
      ids.add(g.id); count[g.home]++;count[g.away]++;
      if(g.completed && (!Number.isFinite(g.homeScore)||!Number.isFinite(g.awayScore))) throw Error('Missing final score '+g.id);
      probability(g);
    }
    if(full && (games.length!==272||codes.some(t=>count[t]!==17))) throw Error('Incomplete season: need 272 games and 17 per team. Projections are paused until the schedule is complete.');
    return count;
  }
  function standings(games, outcomes={}) {
    const s=Object.fromEntries(codes.map(t=>[t,{w:0,l:0,t:0,pf:0,pa:0,td:0,tdKnown:true,scoresKnown:true,g:[]} ]));
    for(const g of games) {
      const result=g.completed ? (g.homeScore===g.awayScore ? .5 : +(g.homeScore>g.awayScore)) : outcomes[g.id];
      if(result===undefined) continue;
      for(const [team,opp,r,home] of [[g.home,g.away,result,true],[g.away,g.home,1-result,false]]) {
        const a=s[team]; a[r===1?'w':r===0?'l':'t']++;
        const pf=g.completed?(home?g.homeScore:g.awayScore):null,pa=g.completed?(home?g.awayScore:g.homeScore):null;
        const td=home?g.homeTD:g.awayTD,otd=home?g.awayTD:g.homeTD;
        a.scoresKnown &&= pf!==null; a.tdKnown &&= g.completed && Number.isFinite(td) && Number.isFinite(otd);
        a.pf+=pf||0; a.pa+=pa||0; a.td+=(td||0)-(otd||0);
        a.g.push({opp,r,pf,pa});
      }
    }
    return s;
  }
  const pct = a => (a.w+a.t/2)/(a.w+a.l+a.t||1);
  const gpct = gs => gs.length ? gs.reduce((v,g)=>v+g.r,0)/gs.length : null;
  function strength(s,t,victories) {
    let wins=0,total=0;
    for(const g of s[t].g) if(!victories||g.r===1) { const o=s[g.opp];wins+=o.w+o.t/2;total+=o.w+o.l+o.t; }
    return total?wins/total:0;
  }
  function common(s,ts) {
    let set=new Set(s[ts[0]].g.map(g=>g.opp));
    for(const t of ts.slice(1)) { const other=new Set(s[t].g.map(g=>g.opp));set=new Set([...set].filter(x=>other.has(x))); }
    return Object.fromEntries(ts.map(t=>[t,s[t].g.filter(g=>set.has(g.opp))]));
  }
  function best(ts,fn) {
    const vals=ts.map(fn); if(vals.some(x=>x===null||!Number.isFinite(x))) return ts;
    const max=Math.max(...vals);return ts.filter((t,i)=>Math.abs(vals[i]-max)<1e-10);
  }
  function combinedRank(s,t,conf) {
    const pool=codes.filter(x=>!conf||conference(x)===conference(t));
    if(pool.some(x=>!s[x].scoresKnown)) return null;
    return -(2+pool.filter(x=>s[x].pf>s[t].pf).length+pool.filter(x=>s[x].pa<s[t].pa).length);
  }
  // NFL restart rules apply after elimination. Wild-card division order is frozen
  // once per season outcome; the next club becomes eligible when its leader advances.
  function resolve(s,teams,mode,random,trace) {
    if(teams.length===1) return teams[0];
    let ts=teams;
    const c=common(s,ts), same=mode==='division';
    let h2h;
    if(same||ts.length===2) {
      h2h=t=>gpct(s[t].g.filter(g=>ts.includes(g.opp)));
    } else {
      const sweep=ts.filter(t=>ts.filter(x=>x!==t).every(o=>{const gs=s[t].g.filter(g=>g.opp===o);return gs.length&&gs.every(g=>g.r===1);}));
      if(sweep.length===1) return sweep[0];
      const swept=ts.filter(t=>ts.filter(x=>x!==t).every(o=>{const gs=s[t].g.filter(g=>g.opp===o);return gs.length&&gs.every(g=>g.r===0);}));
      if(swept.length && swept.length<ts.length) return resolve(s,ts.filter(t=>!swept.includes(t)),mode,random,trace);
      h2h=()=>null;
    }
    const conf=t=>gpct(s[t].g.filter(g=>conference(g.opp)===conference(t)));
    const commonPct=t=>!same&&ts.some(x=>c[x].length<4)?null:gpct(c[t]);
    const steps=[h2h,...(same?[t=>gpct(s[t].g.filter(g=>division[g.opp]===division[t])),commonPct,conf]:[conf,commonPct]),
      t=>strength(s,t,true),t=>strength(s,t,false),t=>combinedRank(s,t,true),t=>combinedRank(s,t,false),
      t=> {const gs=same?c[t]:s[t].g.filter(g=>conference(g.opp)===conference(t));return gs.some(g=>g.pf===null)?null:gs.reduce((v,g)=>v+g.pf-g.pa,0);},
      t=>s[t].scoresKnown?s[t].pf-s[t].pa:null,t=>s[t].tdKnown?s[t].td:null];
    for(let i=0;i<steps.length;i++) {
      // Unknown future points cannot be skipped in favor of a later criterion.
      if(i>=steps.length-5 && ts.some(t=>steps[i](t)===null)) {
        trace.unresolved=true;ts.forEach(t=>trace.teams.add(t));return ts[Math.floor(random()*ts.length)];
      }
      const next=best(ts,steps[i]);
      if(next.length===1) return next[0];
      if(next.length<ts.length) return resolve(s,next,mode,random,trace);
    }
    return ts[Math.floor(random()*ts.length)];
  }
  function rank(s,ts,mode,random,trace) {
    const remaining=[...ts],order=[];
    while(remaining.length) {
      const tied=best(remaining,t=>pct(s[t]));
      const t=resolve(s,tied,mode,random,trace);order.push(t);remaining.splice(remaining.indexOf(t),1);
    }
    return order;
  }
  function seeds(s,random=rng()) {
    const trace={unresolved:false,teams:new Set()},order={};
    for(const [d,ts] of Object.entries(divisions)) order[d]=rank(s,ts,'division',random,trace);
    const result={};
    for(const conf of ['AFC','NFC']) {
      const ds=Object.keys(divisions).filter(d=>d.startsWith(conf));
      const champions=ds.map(d=>order[d][0]);
      const seeded=rank(s,champions,'wildcard',random,trace),queues=ds.map(d=>order[d].slice(1));
      for(let i=0;i<3;i++) {
        const eligible=queues.filter(q=>q.length).map(q=>q[0]);
        const t=resolve(s,best(eligible,t=>pct(s[t])),'wildcard',random,trace);
        seeded.push(t);queues.find(q=>q[0]===t).shift();
      }
      seeded.forEach((t,i)=>result[t]=i+1);
    }
    return {seeds:result,trace};
  }
  function exactRecords(games,overrides={}) {
    const s=standings(games),out={};
    for(const t of codes) {
      let dist={[s[t].w]:1},winOut=1;
      for(const g of games.filter(g=>!g.completed&&(g.home===t||g.away===t))) {
        const p=g.home===t?probability(g,overrides):1-probability(g,overrides),next={};winOut*=p;
        for(const [w,m] of Object.entries(dist)) {next[w]=(next[w]||0)+m*(1-p);next[+w+1]=(next[+w+1]||0)+m*p;}dist=next;
      }
      const total=games.filter(g=>g.home===t||g.away===t).length;
      out[t]={current:s[t],records:Object.entries(dist).filter(([,p])=>p>0).map(([w,p])=>({w:+w,l:total-Number(w)-s[t].t,t:s[t].t,p})),expectedWins:Object.entries(dist).reduce((v,[w,p])=>v+Number(w)*p,0),winOut};
    }
    return out;
  }
  function simulate(games,overrides={},options={}) {
    validate(games,options.full!==false);
    const uncertain=games.filter(g=>!g.completed&&probability(g,overrides)>0&&probability(g,overrides)<1);
    const exact=uncertain.length<= (options.exactLimit??12),n=exact?2**uncertain.length:options.count||50000,random=rng(options.seed||672319);
    const totals=Object.fromEntries(codes.map(t=>[t,{seeds:Array(8).fill(0),uncertain:0}]));
    const selected=options.team||'den',sensitivity={},paths={};
    const teamGames=games.filter(g=>!g.completed&&(g.home===selected||g.away===selected));
    for(const g of games.filter(g=>!g.completed)) sensitivity[g.id]={home:{mass:0,playoff:0,division:0,bye:0,seeds:Array(8).fill(0)},away:{mass:0,playoff:0,division:0,bye:0,seeds:Array(8).fill(0)}};
    let unresolved=0;
    for(let i=0;i<n;i++) {
      const outcomes={};let weight=exact?1:1/n,k=0;
      for(const g of games) if(!g.completed) {
        const p=probability(g,overrides);let win;
        if(p===0||p===1) win=p;
        else if(exact) {win=(i>>>k++)&1;weight*=win?p:1-p;}
        else win=+(random()<p);
        outcomes[g.id]=win;
      }
      const result=seeds(standings(games,outcomes),random);
      if(result.trace.unresolved) unresolved+=weight;
      for(const t of codes) {totals[t].seeds[result.seeds[t]||0]+=weight;if(result.trace.unresolved)totals[t].uncertain+=weight;}
      const seed=result.seeds[selected]||0;
      for(const [id,v] of Object.entries(sensitivity)) { const b=outcomes[id]?v.home:v.away;b.mass+=weight;b.playoff+=weight*+(seed>0);b.division+=weight*+(seed>0&&seed<=4);b.bye+=weight*+(seed===1);b.seeds[seed]+=weight; }
      const path=teamGames.map(g=>(g.home===selected?outcomes[g.id]:1-outcomes[g.id])?'W':'L').join('');
      paths[path] ||= {mass:0,seeds:Array(8).fill(0),unresolved:0};paths[path].mass+=weight;paths[path].seeds[seed]+=weight;if(result.trace.unresolved)paths[path].unresolved+=weight;
    }
    for(const t of codes) {
      const v=totals[t];v.playoff=1-v.seeds[0];v.eliminated=v.seeds[0];v.division=v.seeds.slice(1,5).reduce((a,b)=>a+b,0);v.bye=v.seeds[1];v.byeGivenDivision=v.division?v.bye/v.division:null;
      v.margin=exact?0:1.96*Math.sqrt(v.playoff*(1-v.playoff)/n);
    }
    return {teams:totals,records:exactRecords(games,overrides),sensitivity,paths,teamGames:teamGames.map(g=>({id:g.id,week:g.week,opponent:g.home===selected?g.away:g.home})),count:n,exact,unresolved,selected};
  }
  const api={codes,divisions,division,conference,rng,market,odds,probability,validate,standings,seeds,resolve,exactRecords,simulate};
  if(typeof module!=='undefined') module.exports=api;else root.LedgeScenarios=api;
})(typeof self!=='undefined'?self:globalThis);
