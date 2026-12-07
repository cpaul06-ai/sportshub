const assert=require('node:assert/strict');
const {test}=require('node:test');
const E=require('./scenarios-engine.js');
const game=(id,home,away,hs,as)=>({id,home,away,completed:true,homeScore:hs,awayScore:as});
test('moneylines remove margin and reject absent/invalid inputs',()=>{
 assert.equal(E.market(-110,-110),.5);assert.equal(E.market(null,120),null);assert.equal(E.market(0,100),null);
 assert.ok(Math.abs(E.market(-200,150)-.625)<1e-12);
});
test('modern ESPN moneyline payload is supported',()=>{
 assert.equal(E.odds({moneyline:{home:{close:{odds:'-200'}},away:{close:{odds:'+150'}}}}).p,.625);
});
test('one shared game produces complementary records and fixed finals',()=>{
 const gs=[game('old','den','kc',20,20),{id:'next',home:'den',away:'buf',defaultP:.58}];
 const r=E.exactRecords(gs);assert.equal(r.den.expectedWins,.58);assert.ok(Math.abs(r.buf.expectedWins-.42)<1e-12);
 assert.equal(r.den.current.t,1);assert.equal(E.probability(gs[0],{old:1}),.5);
 assert.equal(E.exactRecords(gs,{next:1}).buf.expectedWins,0);
});
test('division head to head precedes conference and strength',()=>{
 const s=E.standings([game('a','den','kc',21,17),game('b','buf','den',21,17),game('c','kc','buf',21,17)]);
 assert.equal(E.resolve(s,['den','kc'],'division',E.rng(),{teams:new Set()}),'den');
});
test('SOV counts opponent multiplicity using final league records',()=>{
 const s=E.standings([game('1','den','buf',20,10),game('2','kc','mia',20,10),game('3','buf','nyj',20,10)]);
 assert.equal(E.resolve(s,['den','kc'],'wildcard',E.rng(),{teams:new Set()}),'den');
});
test('completed ties count as half a win in standings',()=>{
 const s=E.standings([game('x','den','buf',17,17)]);assert.equal(s.den.t,1);assert.equal(s.buf.t,1);assert.equal(s.den.w,0);
});
test('three-club sweep and loser elimination',()=>{
 const s=E.standings([game('a','den','buf',20,10),game('b','den','bal',20,10),game('c','buf','bal',20,10)]);
 assert.equal(E.resolve(s,['den','buf','bal'],'wildcard',E.rng(),{teams:new Set()}),'den');
});
test('unresolved future scoring is explicitly tracked',()=>{
 const s=E.standings([{id:'1',home:'den',away:'nyj'},{id:'2',home:'kc',away:'mia'}],{'1':1,'2':1});
 const trace={teams:new Set()};E.resolve(s,['den','kc'],'wildcard',E.rng(),trace);assert.equal(trace.unresolved,true);
});
test('enumeration probabilities conserve 14 berths and eight division titles',()=>{
 const gs=[{id:'x',home:'den',away:'buf',defaultP:.58}];
 const r=E.simulate(gs,{}, {full:false});assert.equal(r.count,2);assert.equal(r.exact,true);
 assert.ok(Math.abs(Object.values(r.teams).reduce((n,t)=>n+t.playoff,0)-14)<1e-10);
 assert.ok(Math.abs(Object.values(r.teams).reduce((n,t)=>n+t.division,0)-8)<1e-10);
 for(const t of Object.values(r.teams))assert.ok(Math.abs(t.seeds.reduce((a,b)=>a+b)-1)<1e-10);
});
test('incomplete season and duplicate IDs cannot yield confident projections',()=>{
 assert.throws(()=>E.validate([]),/Incomplete/);assert.throws(()=>E.validate([game('x','den','buf',2,0),game('x','kc','nyj',2,0)],false),/Duplicate/);
});
