(() => {
  'use strict';
  const E=window.LedgeScenarios,YEAR=2026;
  const panel=document.createElement('section');panel.id='scenariosView';panel.hidden=true;panel.className='scenariosView';
  document.querySelector('#nflView').append(panel);
  const nav=document.querySelector('.productNav'),tab=document.createElement('button');
  tab.className='productTab';tab.dataset.view='scenarios';tab.textContent='Playoff Scenarios';nav.append(tab);
  nav.addEventListener('click',e=>{const b=e.target.closest('[data-view]');if(!b)return;panel.hidden=b.dataset.view!=='scenarios';if(!panel.hidden){document.querySelector('#rankingsView').hidden=true;document.querySelector('#pickemView').hidden=true;if(!games.length)load();}});
  let games=[],overrides={},team='den',week=14,view='team',count=50000,worker,timer,results=null,baseline=null,loading=false,mode='live',updated='',saveTimer,target=1;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const name=t=>`${info[t].city} ${info[t].name}`,pct=p=>p==null?'—':`${(100*p).toFixed(1)}%`;
  const badge=t=>`<span class="scTeam"><img src="https://a.espncdn.com/i/teamlogos/nfl/500/${t}.png" alt="">${esc(name(t))}</span>`;
  const accountKey=()=>window.ledgeAccount?.session?.user?.id||'guest';
  const localKey=()=>`ledge-scenarios-${YEAR}-${accountKey()}`;
  function restore(){try{overrides=JSON.parse(localStorage.getItem(localKey())||'{}');}catch{overrides={};}}
  restore();
  async function restoreCloud() {
    if(mode!=='live')return;
    restore();const a=window.ledgeAccount;
    if(a?.session) {
      const {data,error}=await a.sb.from('playoff_scenarios').select('probabilities').eq('user_id',a.session.user.id).eq('season',YEAR).maybeSingle();
      if(error) status('Account settings could not load; your local settings are available.',true);
      else if(data) {overrides=data.probabilities||{};localStorage.setItem(localKey(),JSON.stringify(overrides));}
    }
    if(games.length){renderGames();calculate();}
  }
  window.addEventListener('ledge-account-ready',restoreCloud);
  if(window.ledgeAccount?.session)restoreCloud();
  function persist() {
    if(mode!=='live')return;
    localStorage.setItem(localKey(),JSON.stringify(overrides));
    clearTimeout(saveTimer);const a=window.ledgeAccount;
    if(!a?.session){saveStatus('Saved on this device · sign in to sync');return;}
    saveStatus('Saving to your account…');
    saveTimer=setTimeout(async()=>{
      if(window.ledgeAccount?.session?.user?.id!==a.session.user.id || mode!=='live')return;
      const {error}=await a.sb.from('playoff_scenarios').upsert({user_id:a.session.user.id,season:YEAR,probabilities:overrides,updated_at:new Date().toISOString()},{onConflict:'user_id,season'});
      saveStatus(error?'Cloud save failed · local copy retained':'Saved to your Ledge account');
    },600);
  }
  const norm=s=>({WAS:'wsh',WSH:'wsh',JAC:'jax',LA:'lar'}[s]||String(s).toLowerCase());
  async function fetchWeek(w) {
    const response=await fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?seasontype=2&week=${w}&dates=${YEAR}&limit=100&enableOdds=true&region=us&lang=en`,{cache:'no-store',signal:AbortSignal.timeout(20000)});
    if(!response.ok)throw Error(`Week ${w}: HTTP ${response.status}`);
    const j=await response.json();
    if(j.season?.year && j.season.year!==YEAR)throw Error('Provider returned the wrong season');
    return (j.events||[]).map(ev=>{
      const c=ev.competitions?.[0],h=c?.competitors?.find(x=>x.homeAway==='home'),a=c?.competitors?.find(x=>x.homeAway==='away');
      if(!h||!a)throw Error('Missing competitors');
      const odds=c.odds?.[0]||{},{homeML,awayML,p}=E.odds(odds);
      return {id:ev.id,week:w,date:ev.date,home:norm(h.team.abbreviation),away:norm(a.team.abbreviation),completed:!!ev.status?.type?.completed,homeScore:Number(h.score),awayScore:Number(a.score),status:ev.status?.type?.shortDetail||'',defaultP:p??.5,source:p===null?'Fallback · neutral 50/50':`${odds.provider?.name||'Sportsbook'} · margin removed`,homeML,awayML};
    });
  }
  async function load() {
    if(loading)return;loading=true;renderShell();status('Loading all 18 weeks, results and available moneylines…');
    try {
      const weeks=[];
      for(let w=1;w<=18;w+=6) weeks.push(...await Promise.all(Array.from({length:Math.min(6,19-w)},(_,i)=>fetchWeek(w+i))));
      const next=weeks.flat();E.validate(next);games=next;baseline=null;updated=new Date().toISOString();
      if(mode==='post13')games=games.map(g=>g.week>13?{...g,completed:false}:g);
      week=games.find(g=>!g.completed)?.week||18;
      for(const g of games)if(g.completed)delete overrides[g.id];
      if(mode==='live'){localStorage.setItem('ledge-scenarios-schedule',JSON.stringify({games,updated}));persist();}
      renderShell();renderGames();calculate();
    }catch(e){status(`Cannot produce a complete projection: ${e.message}. Refresh to retry.`,true);}
    finally{loading=false;}
  }
  function renderShell() {
    panel.innerHTML=`<div class="scHeading"><div><div class="eyebrow">ALL 32 TEAMS · ONE CONNECTED LEAGUE</div><h1>Playoff Scenarios</h1><p>Your probabilities. Every possible path.</p></div><button class="btn" data-action="refresh">↻ Refresh NFL data</button></div>
    <div class="scToolbar"><label>Snapshot<select id="scMode"><option value="live" ${mode==='live'?'selected':''}>Live 2026 season</option><option value="post13" ${mode==='post13'?'selected':''}>Post Week 13 research scenario</option></select></label><label>Simulation precision<select id="scCount">${[10000,50000,100000,250000].map(n=>`<option ${count===n?'selected':''} value="${n}">${n.toLocaleString()} seasons</option>`).join('')}</select></label><button class="btn" data-action="reset-all">Reset league</button><button class="btn" data-action="preset">Load DEN / KC / BUF test inputs</button></div>
    <p id="scStatus" role="status" aria-live="polite"></p><p class="scMuted" id="scSaved"></p>
    <details class="scMethod"><summary>Model, data coverage and tiebreaker limits</summary><p>Every remaining matchup is sampled once across both conferences. Completed games are fixed to their actual score, including ties. Future games are modeled as wins or losses; future ties are not assigned probability. Moneylines use normalized implied probabilities to remove the margin. Games without two valid moneylines use a labeled neutral 50/50 fallback, not a market forecast.</p><p>Record distributions, expected wins and winning out are exact under these independent game assumptions. Seeding uses complete outcome enumeration with at most 12 uncertain games; otherwise it uses Monte Carlo. Division and wild-card restart rules, common games, strength of victory and strength of schedule are applied to each outcome. Point-based tiebreakers and net touchdowns require future scores: unresolved cases are provisionally split at random and disclosed. They are not certified clinches. Sampling error does not include model or tiebreaker uncertainty.</p><p>Locks set a game's probability to 0 or 100%; they are hypothetical conditions. A simulated 100% is not proof of a clinch. Exact mode can certify a selected outcome only when no unresolved tiebreaker remains. <a href="https://www.nfl.com/standings/tie-breaking-procedures" target="_blank" rel="noopener">Official NFL rules</a> · <a href="https://www.espn.com/nfl/scoreboard" target="_blank" rel="noopener">ESPN data</a></p><p>${games.length?`${games.length} games · ${games.filter(g=>g.completed).length} completed · ${games.filter(g=>!g.completed&&g.source.startsWith('Fallback')).length} remaining games using fallback odds · fetched ${esc(new Date(updated).toLocaleString())}`:''}</p></details>
    <div class="scLayout"><aside class="scControls"><div class="scToolbar"><label>Team<select id="scTeam">${E.codes.slice().sort().map(t=>`<option value="${t}" ${team===t?'selected':''}>${esc(name(t))}</option>`).join('')}</select></label><label>View<select id="scView"><option value="team" ${view==='team'?'selected':''}>Team schedule</option><option value="week" ${view==='week'?'selected':''}>Weekly league schedule</option></select></label><label>Week<select id="scWeek">${Array.from({length:18},(_,i)=>`<option ${week===i+1?'selected':''}>${i+1}</option>`).join('')}</select></label><button class="btn" data-action="reset-team">Reset selected team</button></div><div id="scGames"></div></aside><div class="scResults"><div id="scSummary"></div><div id="scMatrix"></div><div id="scDivisions"></div><div id="scConditional"></div></div></div>`;
    panel.querySelector('#scTeam').onchange=e=>{team=e.target.value;renderGames();calculate();};
    panel.querySelector('#scView').onchange=e=>{view=e.target.value;renderGames();};
    panel.querySelector('#scWeek').onchange=e=>{week=+e.target.value;renderGames();};
    panel.querySelector('#scCount').onchange=e=>{count=+e.target.value;calculate();};
    panel.querySelector('#scMode').onchange=e=>{mode=e.target.value;overrides={};if(mode==='live')restore();load();};
    saveStatus(mode==='post13'?'Research sandbox · not saved to your live settings':window.ledgeAccount?.session?'Account sync enabled':'Guest · settings saved on this device');
  }
  function status(s,error=false){const x=panel.querySelector('#scStatus');if(x){x.textContent=s;x.className=error?'scError':'scMuted';}}
  function saveStatus(s){const x=panel.querySelector('#scSaved');if(x)x.textContent=s;}
  function renderGames() {
    const node=panel.querySelector('#scGames');if(!node)return;
    const visible=games.filter(g=>view==='team'?(g.home===team||g.away===team):g.week===week).sort((a,b)=>a.week-b.week||a.date.localeCompare(b.date));
    node.innerHTML=visible.map(g=>{
      const focus=view==='team'?team:g.home,p=E.probability(g,overrides),fp=focus===g.home?p:1-p,custom=Object.hasOwn(overrides,g.id);
      return `<article class="scGame" data-game="${g.id}" data-focus="${focus}"><div class="scGameMeta">Week ${g.week} · ${esc(g.status)} ${custom?'· CUSTOM':''}</div><div class="scMatch">${badge(g.away)}<b>@</b>${badge(g.home)}</div>${g.completed?`<strong>FINAL · ${g.awayScore}–${g.homeScore} · locked</strong>`:`<div class="scProbLabels"><span>${g.away.toUpperCase()} <b data-away>${pct(1-p)}</b></span><span>${g.home.toUpperCase()} <b data-home>${pct(p)}</b></span></div><label class="scSlider">${focus.toUpperCase()} win probability<input type="range" min="0" max="100" step="0.1" value="${fp*100}" aria-label="${esc(name(focus))} win probability" data-prob><input type="number" min="0" max="100" step="0.1" value="${+(fp*100).toFixed(1)}" aria-label="${esc(name(focus))} precise win percentage" data-prob></label><small>${esc(g.source)} · default ${g.home.toUpperCase()} ${pct(g.defaultP)}</small><div class="scGameActions"><button data-lock="0">Lock ${g.away.toUpperCase()} win</button><button data-lock="1">Lock ${g.home.toUpperCase()} win</button><button data-reset>Reset game</button></div>`}</article>`;
    }).join('');
  }
  panel.addEventListener('input',e=>{
    if(!e.target.matches('[data-prob]'))return;
    const card=e.target.closest('[data-game]'),g=games.find(g=>g.id===card.dataset.game);if(g.completed)return;
    if(e.target.value===''||!e.target.validity.valid)return;
    const v=Number(e.target.value)/100;overrides[g.id]=card.dataset.focus===g.home?v:1-v;
    card.querySelectorAll('[data-prob]').forEach(x=>{if(x!==e.target)x.value=e.target.value;});
    card.querySelector('[data-home]').textContent=pct(overrides[g.id]);card.querySelector('[data-away]').textContent=pct(1-overrides[g.id]);persist();calculate();
  });
  panel.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
    const card=b.closest('[data-game]');
    if(card){const g=games.find(g=>g.id===card.dataset.game);if(g.completed)return;if(b.hasAttribute('data-reset'))delete overrides[g.id];else if(b.hasAttribute('data-lock'))overrides[g.id]=+b.dataset.lock;else return;persist();renderGames();calculate();return;}
    const action=b.dataset.action;
    if(action==='refresh')load();
    if(action==='reset-all'){overrides={};persist();renderGames();calculate();}
    if(action==='reset-team'){games.filter(g=>g.home===team||g.away===team).forEach(g=>delete overrides[g.id]);persist();renderGames();calculate();}
    if(action==='preset')preset();
    const t=b.dataset.selectTeam;if(t){team=t;panel.querySelector('#scTeam').value=t;renderGames();calculate();}
  });
  function preset() {
    if(mode!=='post13'){status('Select the Post Week 13 research snapshot before loading the historical test inputs.',true);return;}
    const inputs={den:[['nyj',.94],['lv',.85],['buf',.58],['ne',.60],['lac',.78]],kc:[['cin',.50],['ne',.60],['sf',.45],['lac',.80],['lv',.85]],buf:[['gb',.55],['chi',.53],['den',.42],['mia',.95],['nyj',.94]]};
    const next={},missing=[];
    for(const [t,entries] of Object.entries(inputs))for(const [opp,p] of entries){const matches=games.filter(g=>g.week>13&&((g.home===t&&g.away===opp)||(g.away===t&&g.home===opp)));if(matches.length!==1){missing.push(`${t.toUpperCase()}–${opp.toUpperCase()}`);continue;}const g=matches[0];next[g.id]=g.home===t?p:1-p;}
    if(missing.length){status(`Test inputs do not match the imported schedule: ${missing.join(', ')}. No preset applied.`,true);return;}
    overrides=next;renderGames();calculate();
  }
  function calculate() {
    if(!games.length)return;worker?.terminate();clearTimeout(timer);results=null;status('Recalculating the entire league… Previous output is stale.');
    panel.querySelector('.scResults')?.classList.add('scStale');
    timer=setTimeout(()=>{
      worker=new Worker('scenarios-worker.js');
      worker.onerror=()=>status('Simulation worker failed. Refresh to retry.',true);
      worker.onmessage=({data})=>{
        if(data.type==='error'){status(data.message,true);return;}
        if(data.type==='preview'){results=data.custom;baseline=data.baseline;renderResults();status('Quick estimate: 2,000 seasons. Refining to your selected simulation count…');return;}
        if(data.type==='baseline'){status('Default projection complete; calculating your scenario…');return;}
        baseline=data.baseline;results=data.custom;panel.querySelector('.scResults').classList.remove('scStale');renderResults();
      };
      worker.postMessage({games,overrides,cachedBaseline:baseline?.requestedCount===count&&baseline?.selected===team?baseline:null,options:{count,team,seed:672319}});
    },180);
  }
  function renderResults() {
    const r=results,v=r.teams[team],rec=r.records[team],b=baseline.teams[team],delta=(v.playoff-b.playoff)*100;
    status(`${r.exact?'Enumerated':'Simulated'} ${r.count.toLocaleString()} league outcomes · ${mode==='post13'?'post Week 13 research':'live snapshot'} · ${pct(r.unresolved)} of outcomes reached unresolved scoring tiebreakers${r.exact?'':` · selected team sampling interval approximately ±${(v.margin*100).toFixed(2)} percentage points (95%)`}.`);
    panel.querySelector('#scSummary').innerHTML=`<section class="scCard"><h2>${badge(team)}</h2><p>${rec.current.w}–${rec.current.l}–${rec.current.t} entering this scenario · ${E.division[team]}</p><div class="scMetrics">${[['Playoffs',pct(v.playoff)],['Miss playoffs',pct(v.eliminated)],['Division',pct(v.division)],['No. 1 / bye',pct(v.bye)],['Expected wins',rec.expectedWins.toFixed(2)],['Win out',pct(rec.winOut)],['No. 1 given division',pct(v.byeGivenDivision)],['vs default playoffs',`${delta>=0?'+':''}${delta.toFixed(1)} pp`]].map(([label,value])=>`<div><strong>${value}</strong><small>${label}</small></div>`).join('')}</div><h3>Final record distribution · exact</h3>${rec.records.map(x=>`<div class="scDistribution"><span>${x.w}–${x.l}${x.t?'–'+x.t:''}</span><div><i style="width:${x.p*100}%;background:${info[team].color}"></i></div><b>${pct(x.p)}</b></div>`).join('')}<p class="scMuted">${r.exact&&r.unresolved<1e-12?(v.playoff>1-1e-10?'Playoff berth certified under these win/loss conditions.':v.playoff<1e-10?'Playoff elimination certified under these win/loss conditions.':'Multiple playoff paths remain.'):'Clinching explorer: lock results in the schedule to test a path. Simulation estimates cannot certify a clinch.'}</p></section>`;
    panel.querySelector('#scMatrix').innerHTML=['AFC','NFC'].map(conf=>`<section class="scCard"><h2>${conf} seeding matrix</h2><p class="scMuted">Select any team to explore it. Default includes labeled fallback games.</p><div class="scTableWrap"><table><thead><tr><th>Team</th><th>Playoffs</th><th>Default</th><th>Δ pp</th><th>Division</th>${[1,2,3,4,5,6,7].map(n=>`<th>Seed ${n}</th>`).join('')}<th>Out</th><th>E[W]</th><th>Win out</th></tr></thead><tbody>${E.codes.filter(t=>E.conference(t)===conf).sort((a,b)=>r.teams[b].playoff-r.teams[a].playoff).map(t=>{const x=r.teams[t],y=baseline.teams[t];return `<tr class="${t===team?'scSelected':''}"><th><button data-select-team="${t}">${badge(t)}</button></th><td>${pct(x.playoff)}</td><td>${pct(y.playoff)}</td><td>${((x.playoff-y.playoff)*100).toFixed(1)}</td><td>${pct(x.division)}</td>${x.seeds.slice(1).map(p=>`<td style="background:color-mix(in srgb, ${info[t].color} ${Math.round(p*80)}%, transparent)">${pct(p)}</td>`).join('')}<td>${pct(x.eliminated)}</td><td>${r.records[t].expectedWins.toFixed(2)}</td><td>${pct(r.records[t].winOut)}</td></tr>`;}).join('')}</tbody></table></div></section>`).join('');
    panel.querySelector('#scDivisions').innerHTML=`<section class="scCard"><h2>Division races</h2><div class="scDivisionGrid">${Object.entries(E.divisions).map(([d,ts])=>`<div><h3>${d}</h3>${ts.sort((a,b)=>r.teams[b].division-r.teams[a].division).map(t=>`<div class="scDistribution"><button data-select-team="${t}">${t.toUpperCase()}</button><div><i style="width:${r.teams[t].division*100}%;background:${info[t].color}"></i></div><b>${pct(r.teams[t].division)}</b></div>`).join('')}</div>`).join('')}</div></section>`;
    const conditional=games.filter(g=>!g.completed).map(g=>{const s=r.sensitivity[g.id];const hp=s.home.mass?s.home.playoff/s.home.mass:null,ap=s.away.mass?s.away.playoff/s.away.mass:null;return {g,s,hp,ap,impact:hp!==null&&ap!==null?Math.abs(hp-ap):0};}).sort((a,b)=>b.impact-a.impact);
    panel.querySelector('#scConditional').innerHTML=`<section class="scCard"><h2>Seed path explorer</h2><label>Target seed <select id="scTarget">${[1,2,3,4,5,6,7].map(n=>`<option value="${n}" ${target===n?'selected':''}>Seed ${n}</option>`).join('')}</select></label><div id="scPaths"></div></section><section class="scCard"><h2>What changes ${info[team].name}' playoff chances?</h2><p class="scMuted">Conditional estimates from the same league outcomes. Rare conditions have fewer samples; a locked or unsampled branch shows —. Change a lock to examine the other branch.</p><div class="scTableWrap"><table><thead><tr><th>Game</th><th>If away wins</th><th>If home wins</th><th>Swing</th><th>Branch samples*</th></tr></thead><tbody>${conditional.map(({g,s,hp,ap,impact})=>`<tr><th>W${g.week} ${g.away.toUpperCase()} @ ${g.home.toUpperCase()}</th><td>${pct(ap)}</td><td>${pct(hp)}</td><td>${(impact*100).toFixed(1)} pp</td><td>${r.exact?'weighted enumeration':`${Math.round(s.away.mass*r.count).toLocaleString()} / ${Math.round(s.home.mass*r.count).toLocaleString()}`}</td></tr>`).join('')}</tbody></table></div></section>`;
    panel.querySelector('#scTarget').onchange=e=>{target=+e.target.value;renderPaths();};renderPaths();
  }
  function renderPaths(){
    const r=results,paths=Object.entries(r.paths).sort((a,b)=>b[1].seeds[target]/b[1].mass-a[1].seeds[target]/a[1].mass);
    panel.querySelector('#scPaths').innerHTML=`<p class="scMuted">Results in order: ${r.teamGames.map(g=>`W${g.week} ${g.opponent.toUpperCase()}`).join(' · ')||'No games remaining'}. Choose a path to lock those results and explore the necessary help from other teams. Paths with no sampled successes are not proven impossible.</p><div class="scTableWrap"><table><thead><tr><th>Team results</th><th>Path probability</th><th>Seed ${target} given path</th><th>Evidence</th></tr></thead><tbody>${paths.slice(0,64).map(([p,x])=>`<tr><th><button data-path="${p}">${p.split('').join(' · ')||'Season complete'}</button></th><td>${pct(x.mass)}</td><td>${pct(x.seeds[target]/x.mass)}</td><td>${r.exact&&x.unresolved<1e-12&&x.seeds[target]/x.mass>1-1e-10?'Certified under model':r.exact?'Enumerated; other results matter':`${Math.round(x.mass*r.count)} sampled seasons`}</td></tr>`).join('')}</tbody></table></div>`;
    panel.querySelectorAll('[data-path]').forEach(b=>b.onclick=()=>{r.teamGames.forEach((x,i)=>{const g=games.find(g=>g.id===x.id),win=b.dataset.path[i]==='W';overrides[g.id]=+(g.home===team?win:!win);});persist();renderGames();calculate();});
  }
  setInterval(()=>{if(!panel.hidden&&mode==='live'&&!loading)load();},300000);
})();
