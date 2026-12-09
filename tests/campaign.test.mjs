import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createCampaign,humanOrders,humanFronts,COUNTERATTACK_AT,zombieOrders,adjudicate,resolveTurn,isHorde,neighbours} from "../campaign-rules.mjs";
import {restoreSave} from "../campaign-save.mjs";
const world=JSON.parse(readFileSync(new URL("../campaign-map.json",import.meta.url),"utf8"));

function fixture() {
  const countries={A:{name:"서국",seat:"C"},B:{name:"동국",seat:"E"}};
  const regions={};
  for(const id of ["W","N","C","E","S","R","X"]) regions[id]={name:id,country:["E","S","X"].includes(id)?"B":"A",land:[],sea:[]};
  for(const [a,b] of [["W","C"],["W","N"],["N","C"],["E","C"],["S","C"],["R","C"],["E","R"],["N","X"]]){
    regions[a].land.push(b);regions[b].land.push(a);
  }
  return {regions,countries};
}
function board(w,rows) {
  const s={version:2,turn:1,mage:"W",owners:Object.fromEntries(Object.keys(w.regions).map(id=>[id,null])),
    units:{},graves:{W:{},N:{}},ports:{},intel:{},conquered:{},fallen:{},history:[],nextUnit:100,ending:null};
  for(const [id,kind,home,at] of rows){s.units[id]={id,kind,home,at};s.owners[at]=kind==="horde"?home:"human";}
  return s;
}
const hold={type:"hold"},move=to=>({type:"move",to}),help=(unit,to)=>({type:"support",unit,to});
function playLisbon(s=createCampaign(world)){
  const plan=[
    ["ESP1",{PRT1:move("PRT2")}],
    ["ESP2",{PRT2:move("PRT0"),PRT1:help("PRT2","PRT0")}],
    [null,{PRT0:hold,PRT2:move("ESP4"),PRT1:move("ESP3")}],
    ["ESP1",{PRT0:hold,PRT2:hold,PRT1:hold}]
  ];
  const history=[];
  for(const [mage,commands] of plan){
    const draft={},at=tile=>Object.values(s.units).find(u=>isHorde(u)&&u.at===tile).id;
    for(const [from,o] of Object.entries(commands))
      draft[at(from)]=o.type==="support"?help(at(o.unit),o.to):o;
    const result=resolveTurn(world,s,draft,mage);history.push(result);s=result.state;
  }
  return history;
}
test("the world graph reaches every district and every border has a reverse edge",()=>{
  assert.equal(Object.keys(world.regions).length,296);assert.equal(Object.keys(world.countries).length,175);
  const all=new Set(["PRT1"]);
  for(const id of all)for(const type of ["land","sea"])for(const n of world.regions[id][type]){
    assert.ok(world.regions[n][type].includes(id));assert.ok(n!==id);all.add(n);
  }
  assert.equal(all.size,Object.keys(world.regions).length);
  for(const r of Object.values(world.regions))assert.ok(!r.land.some(n=>r.sea.includes(n)));
});
for(const defenders of [0,1,2])test("joint advance 2 vs "+(1+defenders),()=>{
  const w=fixture(),rows=[["z","horde","W","W"],["a","horde","N","N"],["d","army","A","C"]];
  if(defenders>=1)rows.push(["e","army","B","E"]);if(defenders===2)rows.push(["s","militia","B","S"]);
  const f=adjudicate(w,board(w,rows),{z:move("C"),a:help("z","C"),e:help("d","C"),s:help("d","C")});
  assert.equal(f.battles[0].attack,2);assert.equal(f.battles[0].defense,1+defenders);
  assert.equal(f.battles[0].winner,defenders?null:"z");
  assert.ok(!f.moves.some(m=>m.id==="a"));
  if(!defenders)assert.ok(f.moves.some(m=>m.id==="d"&&m.type==="retreat"&&m.to==="R"));
});
test("two independent advances do not add up; reciprocal moves bounce; rotations resolve simultaneously",()=>{
  const w=fixture(),s=board(w,[["w","horde","W","W"],["n","horde","N","N"]]);
  assert.equal(adjudicate(w,s,{w:move("C"),n:move("C")}).moves.length,0);
  assert.equal(adjudicate(w,s,{w:move("N"),n:move("W")}).moves.length,0);
  s.units.c={id:"c",kind:"horde",home:"W",at:"C"};
  assert.equal(adjudicate(w,s,{w:move("N"),n:move("C"),c:move("W")}).moves.length,3);
});
test("an attack on a supporter cuts its contribution even if the attack is stopped",()=>{
  const w=fixture(),s=board(w,[["w","horde","W","W"],["n","horde","N","N"],["d","army","A","C"],["x","army","B","X"]]);
  const r=adjudicate(w,s,{w:move("C"),n:help("w","C"),x:move("N")});
  assert.deepEqual(r.cuts,["n"]);assert.equal(r.battles.find(b=>b.at==="C").attack,1);assert.equal(r.moves.length,0);
});
test("human 3 vs 2 retakes a stronghold with stationary militia support",()=>{
  const w=fixture(),s=board(w,[["d","horde","W","C"],["n","horde","N","N"],["army","army","B","E"],["s","militia","B","S"],["r","army","B","R"]]);
  const r=adjudicate(w,s,{army:move("C"),s:help("army","C"),r:help("army","C"),n:help("d","C")});
  assert.equal(r.battles[0].attack,3);assert.equal(r.battles[0].defense,2);assert.equal(r.battles[0].winner,"army");
  assert.ok(r.moves.some(m=>m.id==="d"&&m.to==="W"));assert.ok(!r.moves.some(m=>m.id==="s"));
});
test("Porto reinforces after departure, a second-turn supported attack takes Lisbon, and Portugal converts once",()=>{
  const [first,second,third,fourth]=playLisbon(),s=fourth.state;
  assert.deepEqual(first.events.filter(e=>e.type==="reinforce").map(e=>e.at),["PRT1"]);
  assert.deepEqual(Object.values(first.state.units).filter(isHorde).map(u=>u.home),["PRT1","PRT1"]);
  assert.ok(!first.events.some(e=>e.at==="PRT2"&&e.type==="reinforce"));
  assert.ok(!first.events.some(e=>e.type==="link"));
  assert.ok(second.events.some(e=>e.type==="link"&&e.sources.includes("PRT1")&&e.sources.includes("PRT2")));
  assert.ok(second.state.conquered.PRT);
  assert.ok(second.events.some(e=>e.type==="advance"&&e.at==="PRT0"&&e.attack===2&&e.defense===1));
  assert.ok(!second.events.some(e=>e.type==="awake"&&e.at==="ESP2"));
  assert.ok(third.events.some(e=>e.type==="awake"&&e.at==="ESP2"));
  assert.equal(second.events.filter(e=>e.type==="converted").length,1);
  assert.equal(second.state.fallen.PRT.deployed,false);
  assert.ok(s.fallen.PRT.deployed);assert.equal(s.ending,null);
  assert.equal(Object.values(s.units).filter(u=>u.home==="fallen:PRT").length,1);
  const saved=restoreSave(world,JSON.stringify({state:s,draft:{},mageTo:null}));
  assert.deepEqual(saved.state,s);
  assert.ok(!resolveTurn(world,s).events.some(e=>e.type==="converted"&&e.country==="PRT"));
});
test("a Portuguese militia abroad prevents conversion, independently of national conquest",()=>{
  const s=createCampaign(world);s.units.abroad={id:"abroad",kind:"militia",home:"PRT",at:"ARG1"};s.owners.ARG1="human";
  const last=playLisbon(s).at(-1);assert.ok(last.state.conquered.PRT);assert.ok(!last.state.fallen.PRT);
});
test("humans retaking grave land stop reinforcements even when its original horde disbands",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","C"],["army","army","B","E"],["mil","militia","B","S"]]);
  Object.keys(w.regions).forEach(id=>s.owners[id]="human");s.owners.C="W";s.conquered.A=true;s.graves={C:{}};s.alerted={B:true};
  const r=resolveTurn(w,s,{z:hold});
  assert.ok(r.events.some(e=>e.type==="liberated"&&e.country==="A"));assert.ok(!r.state.units.z);
  assert.equal(r.state.owners.C,"human");assert.ok(!r.state.conquered.A);
  assert.ok(!r.events.some(e=>e.type==="reinforce"));
  const again=resolveTurn(w,r.state);assert.ok(!Object.values(again.state.units).some(isHorde));
});
test("a pending converted faction deploys to the first vacancy, once",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","C"]]);s.mage="N";s.graves={};s.fallen.A={field:"C",deployed:false};
  const first=resolveTurn(w,s,{z:hold},null);assert.equal(first.state.fallen.A.deployed,false);
  const next=resolveTurn(w,first.state,{z:move("W")},null);assert.ok(next.state.fallen.A.deployed);
  assert.equal(Object.values(next.state.units).filter(u=>u.home==="fallen:A").length,1);
  const again=resolveTurn(w,next.state,{},null);assert.equal(again.events.filter(e=>e.type==="muster").length,0);
});
test("scouts follow fresh reports rather than hidden player coordinates",()=>{
  const w=fixture(),s=board(w,[["search","search","B","E"]]);s.intel.B={at:"N",turn:1,source:"sighting"};
  s.owners.N="N";s.alerted={B:true};
  const old=humanOrders(w,s);assert.equal(old.search.to,"C");
  s.mage="S";assert.deepEqual(humanOrders(w,s),old);
  s.turn=6;assert.equal(humanOrders(w,s).search.type,"hold");
});
test("the mage opens voyages while automatic spread is restricted to empty unclaimed land",()=>{
  const s=createCampaign(world),u=Object.values(s.units).find(isHorde);
  assert.ok(neighbours(world,s,"PRT1","mage").includes("IRL1"));assert.ok(!neighbours(world,s,"PRT0").includes("USA1"));
  assert.ok(world.regions[u.at].land.includes(zombieOrders(world,s)[u.id].to));
  const r=resolveTurn(world,s,{[u.id]:hold},"IRL1");assert.equal(r.state.mage,"IRL1");assert.ok(r.state.ports.IRL1);
});
test("capture and world conquest are terminal and cannot resolve twice",()=>{
  const s=createCampaign(world);const loss=resolveTurn(world,s,{},"PRT0");assert.equal(loss.state.ending,"caught");
  assert.equal(resolveTurn(world,loss.state,{},null).state,loss.state);
  const w=fixture(),final=board(w,[["z","horde","W","C"]]);final.owners.E="W";final.mage="N";
  const win=resolveTurn(w,final,{z:hold},null);assert.equal(win.state.ending,"won");
});
test("the same turn is deterministic and the source board is immutable",()=>{
  const s=createCampaign(world),original=JSON.stringify(s);
  const a=resolveTurn(world,s,{},"ESP1"),b=resolveTurn(world,s,{},"ESP1");
  assert.deepEqual(a.state,b.state);assert.equal(JSON.stringify(s),original);
  assert.equal(new Set(Object.values(a.state.units).map(u=>u.at)).size,Object.keys(a.state.units).length);
});

test("each horde keeps its own order while the mage moves; a newly recruited horde acts next turn",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","W"],["n","horde","W","N"]]);
  const r=resolveTurn(w,s,{z:move("C"),n:move("X")},"N");
  assert.equal(r.state.mage,"N");assert.equal(r.state.units.z.at,"C");assert.equal(r.state.units.n.at,"X");
  const reinforcements=r.events.filter(e=>e.type==="reinforce");
  assert.deepEqual(reinforcements.map(e=>e.at).sort(),["N","W"]);
  for(const e of reinforcements){assert.equal(r.state.units[e.id].at,e.at);assert.ok(!r.combat.orders[e.id]);}
  const stay=Object.fromEntries(Object.values(r.state.units).filter(isHorde).map(u=>[u.id,hold]));
  assert.ok(!resolveTurn(w,r.state,stay).events.some(e=>e.type==="reinforce"||e.type==="awake"));
});
test("a mage must stay a whole turn; arrival and departure alone never wake a dormant grave",()=>{
  const w=fixture(),s=board(w,[]);s.graves={N:{}};s.owners.N="human";
  const arrival=resolveTurn(w,s,{},"N");assert.equal(arrival.state.owners.N,"human");
  const leaving=resolveTurn(w,arrival.state,{},"X");assert.equal(Object.keys(leaving.state.units).length,0);
  const waiting=resolveTurn(w,arrival.state);assert.equal(waiting.state.owners.N,"N");
  assert.equal(waiting.events.filter(e=>e.type==="awake"&&e.at==="N").length,1);
  assert.equal(Object.values(waiting.state.units).filter(isHorde).length,1);
});
test("a captured cemetery only produces after another full turn, even without its mage or first horde",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","W"]]);s.graves={N:{}};s.mage="S";
  const capture=resolveTurn(w,s,{z:move("N")});
  assert.equal(capture.state.owners.N,"W");
  assert.ok(!capture.events.some(e=>e.type==="reinforce"));
  const leaving=resolveTurn(w,capture.state,{z:move("X")});
  assert.equal(leaving.events.filter(e=>e.type==="reinforce"&&e.at==="N").length,1);
  assert.ok(leaving.state.units.z);assert.equal(leaving.state.owners.N,"N");
  const vacant=structuredClone(leaving.state);
  for(const [id,u] of Object.entries(vacant.units))if(isHorde(u))delete vacant.units[id];
  const recovery=resolveTurn(w,vacant);assert.equal(Object.values(recovery.state.units).filter(isHorde).length,1);
});
test("a retreat into an owned cemetery fills the space before it can produce",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","C"],["army","army","B","E"],["mil","militia","B","S"]]);
  s.graves={W:{}};s.mage="X";s.alerted={B:true};s.owners.W="W";s.owners.N="human";s.owners.R="human";
  const result=resolveTurn(w,s,{z:hold});
  assert.ok(result.combat.moves.some(m=>m.id==="z"&&m.type==="retreat"&&m.to==="W"));
  assert.equal(Object.values(result.state.units).filter(u=>u.at==="W").length,1);
  assert.ok(!result.events.some(e=>e.type==="reinforce"&&e.at==="W"));
});
test("version-one spent grave, incomplete rite, mage move and independent draft orders migrate in place",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","C"],["n","horde","N","N"]]);
  s.version=1;s.graves={W:{active:true,lost:true},N:{active:true}};s.ritual={at:"W",nights:1};s.owners.W="W";
  const draft={z:hold,n:hold},saved=restoreSave(w,JSON.stringify({state:s,draft,mageTo:"C"}));
  assert.equal(saved.state.version,2);assert.ok(!("ritual" in saved.state));
  assert.deepEqual(saved.state.graves,{W:{awakened:true},N:{awakened:true}});assert.deepEqual(saved.draft,draft);assert.equal(saved.mageTo,"C");
  assert.ok(resolveTurn(w,saved.state,saved.draft,saved.mageTo).events.some(e=>e.type==="reinforce"&&e.at==="W"));
});

test("the lighter world roster keeps all three human roles and only three units in Iberia",()=>{
  const state=createCampaign(world);
  const humans=Object.values(state.units).filter(u=>!isHorde(u));
  assert.deepEqual(["army","militia","search"].map(kind=>humans.filter(u=>u.kind===kind).length),[101,9,6]);
  assert.deepEqual(humans.filter(u=>u.home==="PRT"||u.home==="ESP").map(u=>u.at).sort(),["ESP0","ESP6","PRT0"]);
});
test("the uncommanded Porto opening gains surrounding land before the first national counterattack",()=>{
  let state=createCampaign(world);
  for(let turn=1;turn<=3;turn++){
    assert.ok(Object.values(humanOrders(world,state)).every(o=>o.type!=="move"));
    const result=resolveTurn(world,state);
    if(turn<3)assert.ok(!result.events.some(e=>e.type==="alert"));
    else assert.ok(result.events.some(e=>e.type==="alert"&&e.country==="ESP"));
    state=result.state;
  }
  const owned=Object.values(state.owners).filter(owner=>owner&&owner!=="human").length;
  assert.ok(owned>=COUNTERATTACK_AT);assert.equal(state.ending,null);
  const orders=humanOrders(world,state);
  assert.ok(Object.values(state.units).some(u=>u.home==="ESP"&&orders[u.id].type==="move"));
  assert.ok(Object.values(state.units).filter(u=>u.home==="USA").every(u=>orders[u.id].type!=="move"));
});
test("fronts count distinct onshore districts; an early sighting or overseas incident cannot trigger pursuit",()=>{
  const state=createCampaign(world);
  for(const at of ["PRT1","PRT2","ESP1","ESP3"])state.owners[at]="PRT1";
  state.intel.ESP={at:"ESP2",turn:1,source:"sighting"};
  const front=humanFronts(world,state);
  assert.equal(front.ESP.tiles.length,COUNTERATTACK_AT-1);assert.equal(front.ESP.active,false);
  assert.equal(front.IRL,undefined);
  const search=Object.values(state.units).find(u=>u.home==="ESP"&&u.kind==="search");
  assert.notEqual(humanOrders(world,state,front)[search.id].type,"move");
  state.owners.ESP2="ESP2";
  assert.equal(humanFronts(world,state).ESP.active,true);
});
test("losing the home stronghold triggers a response even with one occupied district",()=>{
  const w=fixture(),s=board(w,[["soldier","army","A","W"],["guard","militia","A","N"],["z","horde","W","C"]]);
  const fronts=humanFronts(w,s),orders=humanOrders(w,s,fronts);
  assert.deepEqual(fronts.A,{tiles:["C"],active:true});
  assert.equal(orders.soldier.to,"C");assert.deepEqual(orders.guard,help("soldier","C"));
});
test("a mobilized country continues retaking land below five and stands down once its border is clear",()=>{
  const w=fixture(),s=board(w,[["soldier","army","B","E"],["guard","militia","B","S"]]);
  s.graves={};s.mage="X";s.owners.C="W";s.alerted={B:true};
  const fronts=humanFronts(w,s);assert.equal(fronts.B.active,true);assert.equal(fronts.B.tiles.length,1);
  const result=resolveTurn(w,s);
  assert.equal(result.state.owners.C,"human");assert.equal(result.state.alerted.B,undefined);
  assert.ok(Object.values(humanOrders(w,result.state)).every(o=>o.type!=="move"));
});
test("an older campaign keeps its unit placements and pending orders on load",()=>{
  const s=createCampaign(world);delete s.alerted;
  s.units.extra={id:"extra",kind:"militia",home:"ESP",at:"ESP7"};s.owners.ESP7="human";
  const z=Object.values(s.units).find(isHorde),draft={[z.id]:move("PRT2")};
  const saved=restoreSave(world,JSON.stringify({state:s,draft,mageTo:"ESP1"}));
  assert.deepEqual(saved.state.units,s.units);assert.deepEqual(saved.state.alerted,{});
  assert.deepEqual(saved.draft,draft);assert.equal(saved.mageTo,"ESP1");
});
