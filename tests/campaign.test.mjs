import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createCampaign,humanOrders,humanFronts,COUNTERATTACK_AT,zombieOrders,adjudicate,resolveTurn,isHorde,neighbours,validOrder,mageReach} from "../campaign-rules.mjs";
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
  const s={version:3,turn:1,mage:"W",owners:Object.fromEntries(Object.keys(w.regions).map(id=>[id,null])),
    units:{},graves:{},ports:{},intel:{},conquered:{},fallen:{},history:[],nextUnit:100,ending:null};
  for(const [id,kind,home,at] of rows){s.units[id]={id,kind,home,at};s.owners[at]=kind==="horde"?home:"human";}
  return s;
}
const hold={type:"hold"},move=to=>({type:"move",to});
const dead=(r,id)=>r.moves.some(m=>m.id===id&&m.type==="disband");
const moved=(r,id,to)=>r.moves.some(m=>m.id===id&&m.type==="move"&&m.to===to);
const hordesAt=(s,at)=>Object.values(s.units).filter(u=>isHorde(u)&&u.at===at);
// Opening: the mage walks to the Évora grave and stays, then both hordes attack Lisbon 2 vs 1.
function playLisbon(s=createCampaign(world)){
  const plan=[
    ["PRT2",{}],
    [null,{}],
    [null,{PRT1:move("PRT0"),PRT2:move("PRT0")}],
  ];
  const history=[];
  for(const [mage,commands] of plan){
    const draft={};
    for(const [from,o] of Object.entries(commands))for(const u of hordesAt(s,from))draft[u.id]=o;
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

test("2 vs 1: the defender dies and the winners keep one survivor, the first-ordered",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","W"],["a","horde","N","N"],["d","army","A","C"]]);
  const r=adjudicate(w,s,{z:move("C"),a:move("C")});
  assert.deepEqual(r.battles[0],{at:"C",attack:2,defense:1,attacker:"z",winner:"z",survivors:1});
  assert.ok(dead(r,"d")&&dead(r,"a")&&moved(r,"z","C"));
  assert.ok(!r.moves.some(m=>m.type==="retreat"));
});
for(const defenders of [2,3])test("2 vs "+defenders+": attackers die and the defence loses as many",()=>{
  const w=fixture(),rows=[["z","horde","W","W"],["a","horde","N","N"],["d","army","A","C"],["e","army","B","E"]];
  if(defenders===3)rows.push(["r","army","B","R"]);
  const r=adjudicate(w,board(w,rows),{z:move("C"),a:move("C"),e:move("C"),r:move("C")});
  assert.equal(r.battles[0].attack,2);assert.equal(r.battles[0].defense,defenders);assert.equal(r.battles[0].winner,null);
  assert.ok(dead(r,"z")&&dead(r,"a"));
  const survivors=defenders===2?1:1;
  assert.equal(r.moves.filter(m=>m.type==="disband"&&!["z","a"].includes(m.id)).length,defenders-survivors);
  assert.equal(r.battles[0].survivors,survivors,"a tie keeps one defender");
});
test("on equal totals the defender keeps one survivor and the land",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","W"],["d","army","A","C"],["d2","army","A","C"],["n","horde","N","N"]]);s.mage="X";
  const r=adjudicate(w,s,{z:move("C"),n:move("C")});
  assert.ok(dead(r,"z")&&dead(r,"n"));assert.equal(r.moves.filter(m=>m.type==="disband").length,3);
  assert.equal(r.battles[0].survivors,1);assert.equal(r.battles[0].winner,null);
  const empty=adjudicate(w,board(w,[["z","horde","W","W"],["e","army","B","E"]]),{z:move("C"),e:move("C")});
  assert.ok(dead(empty,"z")&&dead(empty,"e"),"unclaimed land has no defender");
});
test("hordes stack: a moved-in horde adds its strength to the district it joins",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","C"],["n","horde","N","N"],["army","army","B","E"],["r","army","B","R"]]);
  assert.ok(validOrder(w,s,s.units.n,move("C")));
  const r=adjudicate(w,s,{n:move("C"),army:move("C"),r:move("C")});
  assert.equal(r.battles[0].defense,2);assert.equal(r.battles[0].attack,2);
  assert.ok(["army","r"].every(id=>dead(r,id)));assert.equal(r.moves.filter(m=>m.type==="disband").length,3);
  const quiet=resolveTurn(w,board(w,[["z","horde","W","W"],["n","horde","N","N"]]),{n:move("W")});
  assert.equal(hordesAt(quiet.state,"W").length,2);
});
test("a district left empty is lost to any attack, and its departed horde fights where it went",()=>{
  const w=fixture(),s=board(w,[["d","horde","W","C"],["army","army","B","E"],["mil","militia","B","S"]]);
  const r=adjudicate(w,s,{d:move("S"),army:move("C")});
  assert.ok(moved(r,"army","C"));assert.ok(dead(r,"d")&&!dead(r,"mil"),"1 vs 1 keeps the defending militia");
  assert.ok(!validOrder(w,s,s.units.mil,move("C")),"militia never move");
});
test("columns crossing one border collide there and subtract",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","W"],["n","horde","N","N"],["d","army","A","C"]]);
  const swap=adjudicate(w,s,{z:move("C"),d:move("W")});
  assert.ok(dead(swap,"z")&&dead(swap,"d"));assert.ok(!swap.moves.some(m=>m.type==="move"));
  const through=adjudicate(w,s,{z:move("C"),n:move("C"),d:move("W")});
  assert.ok(dead(through,"d"));assert.ok(moved(through,"n","C"));assert.ok(dead(through,"z"));
});
test("uncommanded hordes always defend their own district",()=>{
  const s=createCampaign(world),orders=zombieOrders(world,s);
  assert.ok(Object.values(orders).every(o=>o.type==="hold"));
  const quiet=resolveTurn(world,s,{},null);
  assert.deepEqual(hordesAt(quiet.state,"PRT1").length,1);
});
test("the mage crosses connected zombie land and may stop one district beyond it",()=>{
  const w=fixture(),s=board(w,[]);s.mage="W";s.owners.W="W";s.owners.C="W";s.owners.R="W";
  const reach=mageReach(w,s);
  for(const at of ["N","C","E","S","R"])assert.ok(reach.has(at),at);
  assert.ok(!reach.has("X")&&!reach.has("W"));
  assert.equal(resolveTurn(w,s,{},"E").state.mage,"E");
  s.owners.C="human";assert.ok(!mageReach(w,s).has("E"));
});
test("hordes sail only from the district where the mage starts the turn",()=>{
  const s=createCampaign(world),u=Object.values(s.units).find(isHorde);
  assert.ok(validOrder(world,s,u,move("IRL1")));
  assert.ok(!neighbours(world,s,"PRT0").includes("IRL1")||!world.regions.PRT0.sea.length);
  const r=resolveTurn(world,s,{[u.id]:move("IRL1")},"IRL1");
  assert.equal(r.state.units[u.id].at,"IRL1");assert.equal(r.state.mage,"IRL1");
  const away=structuredClone(s);away.mage="PRT2";
  assert.ok(!validOrder(world,away,u,move("IRL1")));
  assert.ok(neighbours(world,s,"PRT1","mage").includes("IRL1"));
});

test("Porto has no grave left; Évora wakes once, then Lisbon falls 2 vs 1 and Portugal converts once",()=>{
  const fresh=createCampaign(world);assert.ok(!fresh.graves.PRT1);assert.ok(fresh.graves.PRT2);
  const [arrive,rite,assault]=playLisbon(fresh);
  assert.equal(arrive.state.mage,"PRT2");assert.ok(!arrive.events.some(e=>e.type==="awake"||e.type==="reinforce"));
  assert.deepEqual(rite.events.filter(e=>e.type==="awake").map(e=>e.at),["PRT2"]);
  assert.ok(!rite.state.graves.PRT2);
  assert.equal(Object.values(rite.state.units).filter(isHorde).length,2);
  assert.ok(assault.events.some(e=>e.type==="advance"&&e.at==="PRT0"&&e.attack===2&&e.defense===1&&e.survivors===1));
  const s=assault.state;
  assert.ok(s.conquered.PRT);assert.equal(s.owners.PRT0,"PRT1");
  assert.equal(assault.events.filter(e=>e.type==="converted").length,1);
  assert.ok(s.fallen.PRT.deployed);assert.equal(Object.values(s.units).filter(u=>u.home==="fallen:PRT").length,1);
  assert.ok(!assault.events.some(e=>e.type==="awake"||e.type==="reinforce"));
  const saved=restoreSave(world,JSON.stringify({state:s,draft:{},mageTo:null}));
  assert.deepEqual(saved.state,s);
  assert.ok(!resolveTurn(world,s).events.some(e=>e.type==="converted"&&e.country==="PRT"));
});
test("a Portuguese militia abroad prevents conversion, independently of national conquest",()=>{
  const s=createCampaign(world);s.units.abroad={id:"abroad",kind:"militia",home:"PRT",at:"ARG1"};s.owners.ARG1="human";
  const last=playLisbon(s).at(-1);assert.ok(last.state.conquered.PRT);assert.ok(!last.state.fallen.PRT);
});
test("humans retake a stronghold 2 vs 1 and the liberated country is no longer conquered",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","C"],["army","army","B","E"],["r","army","B","R"],["mil","militia","B","S"]]);
  Object.keys(w.regions).forEach(id=>s.owners[id]="human");s.owners.C="W";s.conquered.A=true;s.alerted={B:true};s.mage="X";
  const r=resolveTurn(w,s,{z:hold});
  assert.ok(r.events.some(e=>e.type==="liberated"&&e.country==="A"));assert.ok(!r.state.units.z);
  assert.equal(r.state.owners.C,"human");assert.ok(!r.state.conquered.A);
  assert.equal(Object.values(r.state.units).filter(u=>u.at==="C").length,1);
});
test("a converted faction joins on its connected zombie land at once, stacking if needed, only once",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","C"]]);s.mage="N";s.fallen.A={field:"C",deployed:false};
  const first=resolveTurn(w,s,{z:hold},null);assert.ok(first.state.fallen.A.deployed);
  assert.equal(hordesAt(first.state,"C").length,2);
  const again=resolveTurn(w,first.state,{},null);assert.equal(again.events.filter(e=>e.type==="muster").length,0);
  const none=board(w,[]);none.mage="N";none.fallen.A={field:"C",deployed:false};
  assert.equal(resolveTurn(w,none,{},null).state.fallen.A.deployed,false);
});
test("scouts follow fresh reports rather than hidden player coordinates",()=>{
  const w=fixture(),s=board(w,[["search","search","B","E"]]);s.intel.B={at:"N",turn:1,source:"sighting"};
  s.owners.N="N";s.alerted={B:true};
  const old=humanOrders(w,s);assert.equal(old.search.to,"C");
  s.mage="S";assert.deepEqual(humanOrders(w,s),old);
  s.turn=6;assert.equal(humanOrders(w,s).search.type,"hold");
});
test("capture and world conquest are terminal and cannot resolve twice",()=>{
  const s=createCampaign(world);const loss=resolveTurn(world,s,{},"PRT0");assert.equal(loss.state.ending,"caught");
  assert.equal(resolveTurn(world,loss.state,{},null).state,loss.state);
  const w=fixture(),final=board(w,[["z","horde","W","C"]]);final.owners.E="W";final.mage="N";
  const win=resolveTurn(w,final,{z:hold},null);assert.equal(win.state.ending,"won");
});
test("the same turn is deterministic, the source board is immutable and no district mixes sides",()=>{
  const s=createCampaign(world),original=JSON.stringify(s),u=Object.values(s.units).find(isHorde);
  const a=resolveTurn(world,s,{[u.id]:move("PRT0")},"ESP1"),b=resolveTurn(world,s,{[u.id]:move("PRT0")},"ESP1");
  assert.deepEqual(a.state,b.state);assert.equal(JSON.stringify(s),original);
  const sides={};
  for(const v of Object.values(a.state.units)){const t=isHorde(v)?"z":"h";assert.ok(!sides[v.at]||sides[v.at]===t);sides[v.at]=t;}
});
test("each horde keeps its own order while the mage moves; a newly woken horde acts next turn",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","W"],["n","horde","W","N"]]);s.graves={C:{}};s.mage="C";
  const r=resolveTurn(w,s,{z:move("C"),n:move("X")},"C");
  assert.equal(r.state.units.z.at,"C");assert.equal(r.state.units.n.at,"X");
  const woke=r.events.find(e=>e.type==="awake");
  assert.equal(woke.at,"C");assert.ok(!r.combat.orders[woke.id]);assert.equal(hordesAt(r.state,"C").length,2);
  assert.ok(!r.state.graves.C);
});
test("a mage must stay a whole turn; the grave then gives one horde and disappears",()=>{
  const w=fixture(),s=board(w,[]);s.graves={N:{}};s.owners.N="human";
  const arrival=resolveTurn(w,s,{},"N");assert.equal(arrival.state.owners.N,"human");
  const leaving=resolveTurn(w,arrival.state,{},"X");assert.equal(Object.keys(leaving.state.units).length,0);
  const waiting=resolveTurn(w,arrival.state);assert.equal(waiting.state.owners.N,"N");
  assert.equal(waiting.events.filter(e=>e.type==="awake"&&e.at==="N").length,1);
  assert.deepEqual(waiting.state.graves,{});
  const later=resolveTurn(w,waiting.state);
  assert.equal(Object.values(later.state.units).filter(isHorde).length,1);
});
test("older saves drop graves that already gave a horde and keep orders",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","C"],["n","horde","N","N"]]);
  s.version=1;s.graves={W:{active:true,lost:true},N:{active:true},X:{}};s.ritual={at:"W",nights:1};s.owners.W="W";
  const draft={z:hold,n:hold},saved=restoreSave(w,JSON.stringify({state:s,draft,mageTo:"C"}));
  assert.equal(saved.state.version,3);assert.ok(!("ritual" in saved.state));
  assert.deepEqual(saved.state.graves,{X:{}});assert.deepEqual(saved.draft,draft);assert.equal(saved.mageTo,"C");
  const two=board(w,[["z","horde","W","C"],["n","horde","N","C"]]);two.version=2;two.graves={W:{awakened:true},X:{}};
  assert.deepEqual(restoreSave(w,JSON.stringify({state:two})).state.graves,{X:{}});
  const mixed=board(w,[["z","horde","W","C"],["d","army","A","C"]]);
  assert.equal(restoreSave(w,JSON.stringify({state:mixed})),null);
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
  const order=humanOrders(world,state,front)[search.id];
  assert.notEqual(order.intent,"pursue");
  assert.ok(order.type==="hold"||(order.to==="ESP0"&&order.intent==="reinforce"),"a quiet scout at most steps into its threatened capital");
  state.owners.ESP2="ESP2";
  assert.equal(humanFronts(world,state).ESP.active,true);
});
test("losing the home stronghold triggers a response, but a lone army will not attack 1 vs 1",()=>{
  const w=fixture(),s=board(w,[["soldier","army","A","W"],["guard","militia","A","N"],["z","horde","W","C"]]);
  const fronts=humanFronts(w,s),orders=humanOrders(w,s,fronts);
  assert.deepEqual(fronts.A,{tiles:["C"],active:true});
  assert.equal(orders.soldier.type,"hold");assert.deepEqual(orders.guard,hold);
  s.units.second={id:"second",kind:"army",home:"A",at:"N"};delete s.units.guard;
  const pair=humanOrders(w,s);assert.deepEqual([pair.soldier.to,pair.second.to],["C","C"]);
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
  const s=createCampaign(world);delete s.alerted;
  s.units.extra={id:"extra",kind:"militia",home:"ESP",at:"ESP7"};s.owners.ESP7="human";
  const z=Object.values(s.units).find(isHorde),draft={[z.id]:move("PRT2")};
  const saved=restoreSave(world,JSON.stringify({state:s,draft,mageTo:"ESP1"}));
  assert.deepEqual(saved.state.units,s.units);assert.deepEqual(saved.state.alerted,{});
  assert.deepEqual(saved.draft,draft);assert.equal(saved.mageTo,"ESP1");
});
