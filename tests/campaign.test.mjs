import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createCampaign,humanOrders,humanFronts,COUNTERATTACK_AT,zombieOrders,adjudicate,resolveTurn,isHorde,neighbours,validOrder,mageReach,laneKey} from "../campaign-rules.mjs";
import {restoreSave} from "../campaign-save.mjs";
const world=JSON.parse(readFileSync(new URL("../campaign-map.json",import.meta.url),"utf8"));

function fixture() {
  const countries={A:{name:"서국",seat:"C"},B:{name:"동국",seat:"E"}};
  const regions={};
  for(const id of ["W","N","C","E","S","R","X"]) regions[id]={name:id,country:["E","S","X"].includes(id)?"B":"A",land:[],sea:[]};
  for(const [a,b] of [["W","C"],["W","N"],["N","C"],["E","C"],["S","C"],["R","C"],["E","R"],["N","X"]]){
    regions[a].land.push(b);regions[b].land.push(a);
  }
  regions.X.sea.push("S");regions.S.sea.push("X");
  return {regions,countries};
}
function board(w,rows) {
  const s={version:4,turn:1,mage:"W",owners:Object.fromEntries(Object.keys(w.regions).map(id=>[id,null])),
    units:{},graves:{},ports:{},lanes:{},intel:{},conquered:{},fallen:{},history:[],nextUnit:100,ending:null};
  for(const [id,kind,home,at] of rows){s.units[id]={id,kind,home,at};s.owners[at]=kind==="horde"?home:"human";}
  return s;
}
const hold={type:"hold"},move=to=>({type:"move",to}),help=(unit,to)=>({type:"support",unit,to});
const hordeAt=(s,at)=>Object.values(s.units).find(u=>isHorde(u)&&u.at===at);
// Opening: the mage walks to the Évora grave and stays; then Évora attacks Lisbon with Porto's support.
function playLisbon(s=createCampaign(world)){
  const history=[];
  for(const [mage,orders] of [["PRT2",()=>({})],[null,()=>({})],[null,s=>{
    const e=hordeAt(s,"PRT2"),p=hordeAt(s,"PRT1");return {[e.id]:move("PRT0"),[p.id]:help(e.id,"PRT0")};
  }]]){const result=resolveTurn(world,s,orders(s),mage);history.push(result);s=result.state;}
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
for(const defenders of [0,1,2])test("supported advance 2 vs "+(1+defenders),()=>{
  const w=fixture(),rows=[["z","horde","W","W"],["a","horde","N","N"],["d","army","A","C"]];
  if(defenders>=1)rows.push(["e","army","B","E"]);if(defenders===2)rows.push(["s","militia","B","S"]);
  const f=adjudicate(w,board(w,rows),{z:move("C"),a:help("z","C"),e:help("d","C"),s:help("d","C")});
  assert.equal(f.battles[0].attack,2);assert.equal(f.battles[0].defense,1+defenders);
  assert.equal(f.battles[0].winner,defenders?null:"z");
  assert.ok(!f.moves.some(m=>m.id==="a"));
  if(!defenders)assert.ok(f.moves.some(m=>m.id==="d"&&m.type==="retreat"&&m.to==="R"));
});
test("two unsupported advances bounce; reciprocal moves bounce; rotations resolve",()=>{
  const w=fixture(),s=board(w,[["w","horde","W","W"],["n","horde","N","N"]]);
  const twin=adjudicate(w,s,{w:move("C"),n:move("C")});
  assert.equal(twin.moves.length,0);assert.deepEqual(twin.bounced.map(b=>b.id).sort(),["n","w"]);
  assert.equal(adjudicate(w,s,{w:move("N"),n:move("W")}).moves.length,0);
  s.units.c={id:"c",kind:"horde",home:"W",at:"C"};
  assert.equal(adjudicate(w,s,{w:move("N"),n:move("C"),c:move("W")}).moves.length,3);
});
test("an attack on a supporter cuts its support even if the attack fails",()=>{
  const w=fixture(),s=board(w,[["w","horde","W","W"],["n","horde","N","N"],["d","army","A","C"],["x","army","B","X"]]);
  const r=adjudicate(w,s,{w:move("C"),n:help("w","C"),x:move("N")});
  assert.deepEqual(r.cuts,["n"]);assert.equal(r.battles.find(b=>b.at==="C").attack,1);assert.equal(r.moves.length,0);
});
test("a defender attacking the supporter from the target district does not cut that support",()=>{
  const w=fixture(),s=board(w,[["w","horde","W","W"],["n","horde","N","N"],["d","army","A","C"]]);
  const r=adjudicate(w,s,{w:move("C"),n:help("w","C"),d:move("N")});
  assert.deepEqual(r.cuts,[]);
  assert.ok(r.moves.some(m=>m.id==="w"&&m.type==="move"&&m.to==="C"));
  assert.ok(r.moves.some(m=>m.id==="d"&&m.type!=="move"));
});
test("human 3 vs 2 retakes a stronghold with stationary militia support",()=>{
  const w=fixture(),s=board(w,[["d","horde","W","C"],["n","horde","N","N"],["army","army","B","E"],["s","militia","B","S"],["r","army","B","R"]]);
  const r=adjudicate(w,s,{army:move("C"),s:help("army","C"),r:help("army","C"),n:help("d","C")});
  assert.equal(r.battles[0].attack,3);assert.equal(r.battles[0].defense,2);assert.equal(r.battles[0].winner,"army");
  assert.ok(r.moves.some(m=>m.id==="d"&&m.to==="W"));assert.ok(!r.moves.some(m=>m.id==="s"));
});
test("one unit per district: a horde supports an ally instead of entering its district",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","W"],["n","horde","N","N"]]);
  const r=adjudicate(w,s,{n:move("W")});
  assert.equal(r.moves.length,0);
  assert.ok(validOrder(w,s,s.units.n,help("z","W")));
});
test("uncommanded hordes always defend their own district",()=>{
  const s=createCampaign(world),orders=zombieOrders(world,s);
  assert.ok(Object.values(orders).every(o=>o.type==="hold"));
});
test("the mage crosses connected zombie land and may stop one district beyond it",()=>{
  const w=fixture(),s=board(w,[]);s.mage="W";s.owners.W="W";s.owners.C="W";s.owners.R="W";
  const reach=mageReach(w,s);
  for(const at of ["N","C","E","S","R"])assert.ok(reach.has(at),at);
  assert.ok(!reach.has("X")&&!reach.has("W"));
  assert.equal(resolveTurn(w,s,{},"E").state.mage,"E");
  s.owners.C="human";assert.ok(!mageReach(w,s).has("E"));
});
test("hordes sail from the mage's district and the landing keeps the lane open while held",()=>{
  const w=fixture(),s=board(w,[["z","horde","X","X"],["y","horde","N","N"]]);s.mage="X";
  assert.ok(validOrder(w,s,s.units.z,move("S")));
  const landing=resolveTurn(w,s,{z:move("S")},"N");
  assert.equal(landing.state.units.z.at,"S");assert.equal(landing.state.lanes[laneKey("X","S")],"S");
  assert.ok(landing.events.some(e=>e.type==="beachhead"&&e.at==="S"));
  const later=landing.state;later.units.y.at="X";later.owners.X="X";
  assert.notEqual(later.mage,"X");assert.ok(neighbours(w,later,"X").includes("S"),"lane stays open without the mage");
  assert.ok(!neighbours(w,later,"X","human").includes("S"),"humans never sail");
  later.owners.S="human";delete later.units.z;
  assert.ok(!neighbours(w,later,"X").includes("S"),"losing the landing closes the lane");
  const away=board(w,[["z","horde","X","X"]]);away.mage="N";
  assert.ok(!validOrder(w,away,away.units.z,move("S")));
});
test("every third turn each empty zombie stronghold breeds one horde",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","W"]]);s.owners.C="W";s.mage="N";
  for(const turn of [1,2])assert.ok(!resolveTurn(w,{...structuredClone(s),turn}).events.some(e=>e.type==="breed"));
  const third=resolveTurn(w,{...structuredClone(s),turn:3});
  const bred=third.events.find(e=>e.type==="breed");
  assert.equal(bred.at,"C");assert.equal(third.state.units[bred.id].at,"C");assert.ok(!third.combat.orders[bred.id]);
  const blocked=structuredClone(s);blocked.turn=6;blocked.units.z.at="C";
  const full=resolveTurn(w,blocked,{z:hold});
  assert.ok(!full.events.some(e=>e.type==="breed"));assert.ok(full.events.some(e=>e.type==="breed-blocked"&&e.at==="C"));
});
test("Porto has no grave left; Évora wakes once, then a supported attack takes Lisbon and Portugal converts once",()=>{
  const fresh=createCampaign(world);assert.ok(!fresh.graves.PRT1);assert.ok(fresh.graves.PRT2);
  const [arrive,rite,assault]=playLisbon(fresh);
  assert.equal(arrive.state.mage,"PRT2");assert.ok(!arrive.events.some(e=>e.type==="awake"));
  assert.deepEqual(rite.events.filter(e=>e.type==="awake").map(e=>e.at),["PRT2"]);assert.ok(!rite.state.graves.PRT2);
  assert.ok(assault.events.some(e=>e.type==="advance"&&e.at==="PRT0"&&e.attack===2&&e.defense===1));
  const s=assault.state;
  assert.ok(s.conquered.PRT);assert.equal(assault.events.filter(e=>e.type==="converted").length,1);
  assert.ok(s.fallen.PRT.deployed);assert.equal(Object.values(s.units).filter(u=>u.home==="fallen:PRT").length,1);
  assert.ok(assault.events.some(e=>e.type==="breed-blocked"&&e.at==="PRT0"),"turn 3 breeds, but Lisbon is occupied");
  assert.equal(new Set(Object.values(s.units).map(u=>u.at)).size,Object.keys(s.units).length);
  const saved=restoreSave(world,JSON.stringify({state:s,draft:{},mageTo:null}));
  assert.deepEqual(saved.state,s);
  assert.ok(!resolveTurn(world,s).events.some(e=>e.type==="converted"&&e.country==="PRT"));
});
test("a Portuguese militia abroad prevents conversion, independently of national conquest",()=>{
  const s=createCampaign(world);s.units.abroad={id:"abroad",kind:"militia",home:"PRT",at:"ARG1"};s.owners.ARG1="human";
  const last=playLisbon(s).at(-1);assert.ok(last.state.conquered.PRT);assert.ok(!last.state.fallen.PRT);
});
test("humans retaking a stronghold liberate its country",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","C"],["army","army","B","E"],["mil","militia","B","S"]]);
  Object.keys(w.regions).forEach(id=>s.owners[id]="human");s.owners.C="W";s.conquered.A=true;s.alerted={B:true};s.mage="X";
  const r=resolveTurn(w,s,{z:hold});
  assert.ok(r.events.some(e=>e.type==="liberated"&&e.country==="A"));assert.ok(!r.state.units.z);
  assert.equal(r.state.owners.C,"human");assert.ok(!r.state.conquered.A);
});
test("a pending converted faction deploys to the first vacancy, once",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","C"]]);s.mage="N";s.fallen.A={field:"C",deployed:false};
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
test("human orders read only the turn-start board, so the preview the player sees is what happens",()=>{
  const s=createCampaign(world);for(const at of ["PRT1","PRT2","ESP1","ESP3","ESP4"])s.owners[at]="PRT1";
  const preview=humanOrders(world,s),u=hordeAt(s,"PRT1");
  const r=resolveTurn(world,s,{[u.id]:move("ESP1")});
  for(const [id,o] of Object.entries(preview))assert.deepEqual(r.combat.orders[id],o);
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
test("a mage must stay a whole turn; an empty grave then gives one horde and disappears",()=>{
  const w=fixture(),s=board(w,[]);s.graves={N:{}};s.owners.N="human";
  const arrival=resolveTurn(w,s,{},"N");assert.equal(arrival.state.owners.N,"human");
  const leaving=resolveTurn(w,arrival.state,{},"X");assert.equal(Object.keys(leaving.state.units).length,0);
  const waiting=resolveTurn(w,arrival.state);assert.equal(waiting.state.owners.N,"N");
  assert.equal(waiting.events.filter(e=>e.type==="awake"&&e.at==="N").length,1);assert.deepEqual(waiting.state.graves,{});
  const busy=board(w,[["z","horde","W","N"]]);busy.graves={N:{}};busy.mage="N";
  const r=resolveTurn(w,busy,{z:hold});
  assert.ok(r.events.some(e=>e.type==="space"&&e.at==="N"));assert.ok(r.state.graves.N);
});
test("older saves migrate: spent graves go, stacked units spread out, orders stay",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","C"],["n","horde","N","N"]]);
  s.version=1;s.graves={W:{active:true,lost:true},N:{active:true},X:{}};s.ritual={at:"W",nights:1};s.owners.W="W";
  const draft={z:hold,n:hold},saved=restoreSave(w,JSON.stringify({state:s,draft,mageTo:"C"}));
  assert.equal(saved.state.version,4);assert.ok(!("ritual" in saved.state));
  assert.deepEqual(saved.state.graves,{X:{}});assert.deepEqual(saved.draft,draft);assert.equal(saved.mageTo,"C");
  const stacked=board(w,[["z","horde","W","C"],["n","horde","N","C"]]);stacked.version=3;
  const spread=restoreSave(w,JSON.stringify({state:stacked})).state;
  assert.equal(new Set(Object.values(spread.units).map(u=>u.at)).size,2);
  const now=board(w,[["z","horde","W","C"],["n","horde","N","C"]]);
  assert.equal(restoreSave(w,JSON.stringify({state:now})),null);
});
test("the lighter world roster keeps all three human roles and only three units in Iberia",()=>{
  const state=createCampaign(world);
  const humans=Object.values(state.units).filter(u=>!isHorde(u));
  assert.deepEqual(["army","militia","search"].map(kind=>humans.filter(u=>u.kind===kind).length),[101,9,6]);
  assert.deepEqual(humans.filter(u=>u.home==="PRT"||u.home==="ESP").map(u=>u.at).sort(),["ESP0","ESP6","PRT0"]);
});
test("an idle opening stays quiet, and a five-district push wakes only the neighbouring country",()=>{
  let state=createCampaign(world);
  for(let turn=1;turn<=3;turn++){
    assert.ok(Object.values(humanOrders(world,state)).every(o=>o.type!=="move"));
    const result=resolveTurn(world,state);assert.ok(!result.events.some(e=>e.type==="alert"));state=result.state;
  }
  for(const at of ["PRT1","PRT2","ESP1","ESP3","ESP4"])state.owners[at]="PRT1";
  const orders=humanOrders(world,state);assert.equal(state.ending,null);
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
test("losing the home stronghold triggers a supported counterattack",()=>{
  const w=fixture(),s=board(w,[["soldier","army","A","W"],["guard","militia","A","N"],["z","horde","W","C"]]);
  const fronts=humanFronts(w,s),orders=humanOrders(w,s,fronts);
  assert.deepEqual(fronts.A,{tiles:["C"],active:true});
  assert.equal(orders.soldier.to,"C");assert.deepEqual(orders.guard,help("soldier","C"));
});
test("a mobilized country continues retaking land below five and stands down once its border is clear",()=>{
  const w=fixture(),s=board(w,[["soldier","army","B","R"],["guard","militia","B","S"]]);
  s.mage="X";s.owners.C="W";s.alerted={B:true};
  const fronts=humanFronts(w,s);assert.equal(fronts.B.active,true);assert.equal(fronts.B.tiles.length,1);
  const result=resolveTurn(w,s);
  assert.equal(result.state.owners.C,"human");assert.equal(result.state.alerted.B,undefined);
  assert.ok(Object.values(humanOrders(w,result.state)).every(o=>o.type!=="move"));
});
test("an older campaign keeps its unit placements and pending orders on load",()=>{
  const s=createCampaign(world);delete s.alerted;delete s.lanes;
  s.units.extra={id:"extra",kind:"militia",home:"ESP",at:"ESP7"};s.owners.ESP7="human";
  const z=Object.values(s.units).find(isHorde),draft={[z.id]:move("PRT2")};
  const saved=restoreSave(world,JSON.stringify({state:s,draft,mageTo:"ESP1"}));
  assert.deepEqual(saved.state.units,s.units);assert.deepEqual(saved.state.alerted,{});assert.deepEqual(saved.state.lanes,{});
  assert.deepEqual(saved.draft,draft);assert.equal(saved.mageTo,"ESP1");
});
