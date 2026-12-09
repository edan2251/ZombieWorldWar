import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createCampaign,humanOrders,zombieOrders,adjudicate,resolveTurn,isHorde,neighbours} from "../campaign-rules.mjs";
import {performRitual,canBegin} from "../campaign-ritual.mjs";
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
  const s={version:1,turn:1,mage:"W",ritual:null,owners:Object.fromEntries(Object.keys(w.regions).map(id=>[id,null])),
    units:{},graves:{W:{active:true},N:{active:true}},ports:{},intel:{},conquered:{},fallen:{},history:[],nextUnit:100,ending:null};
  for(const [id,kind,home,at] of rows){s.units[id]={id,kind,home,at};s.owners[at]=kind==="horde"?home:"human";}
  return s;
}
const hold={type:"hold"},move=to=>({type:"move",to}),help=(unit,to)=>({type:"support",unit,to});
function playLisbon(s=createCampaign(world)){
  const turns=[
    ["ESP1",{PRT1:["move","PRT2"]}],["ESP2",{PRT1:["hold"]}],[null,{PRT1:["hold"]}],
    ["ESP1",{PRT1:["hold"],ESP2:["move","ESP3"]}],["PRT1",{PRT1:["hold"],ESP2:["move","PRT1"]}],
    [null,{PRT1:["move","PRT0"],ESP2:["help","PRT0","PRT1"]}]
  ];
  const history=[];
  for(const [mage,commands] of turns){
    const draft={},id=home=>Object.values(s.units).find(u=>u.home===home).id;
    for(const [home,[kind,to,ally]] of Object.entries(commands)) draft[id(home)]=kind==="help"?help(id(ally),to):kind==="move"?move(to):hold;
    const result=resolveTurn(world,s,draft,mage,performRitual);history.push(result);s=result.state;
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
test("the opening supports a six-turn conquest and one named Portuguese horde",()=>{
  const turns=playLisbon(),six=turns.at(-1),s=six.state;
  assert.equal(turns[1].state.ritual.nights,1);assert.ok(turns[2].events.some(e=>e.type==="awake"));
  assert.equal(s.ending,null);assert.ok(s.conquered.PRT);assert.ok(s.fallen.PRT.deployed);
  assert.equal(Object.values(s.units).filter(u=>u.home==="fallen:PRT").length,1);
  assert.equal(six.events.filter(e=>e.type==="converted").length,1);
  assert.ok(six.events.some(e=>e.type==="muster"&&e.at==="PRT2"));
  const saved=restoreSave(world,JSON.stringify({state:s,draft:{},mageTo:null}));
  assert.ok(saved);assert.deepEqual(saved.state,s);
  const next=resolveTurn(world,s,{},null,performRitual);assert.ok(!next.events.some(e=>e.type==="converted"&&e.country==="PRT"));
});
test("a Portuguese militia abroad prevents conversion, independently of national conquest",()=>{
  const s=createCampaign(world);s.units.abroad={id:"abroad",kind:"militia",home:"PRT",at:"ARG1"};s.owners.ARG1="human";
  const last=playLisbon(s).at(-1);assert.ok(last.state.conquered.PRT);assert.ok(!last.state.fallen.PRT);
});
test("the last unit really dies, its cemetery never raises again, and AI can liberate occupied countries",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","C"],["army","army","B","E"],["mil","militia","B","S"]]);
  Object.keys(w.regions).forEach(id=>s.owners[id]="human");s.owners.C="W";s.conquered.A=true;
  const r=resolveTurn(w,s,{z:hold},null,performRitual);
  assert.ok(r.events.some(e=>e.type==="liberated"&&e.country==="A"));assert.ok(!r.state.units.z);
  assert.ok(r.state.graves.W.lost);assert.equal(canBegin(r.state,"W"),false);assert.ok(!r.state.conquered.A);
  const again=resolveTurn(w,r.state,{},null,performRitual);assert.ok(!Object.values(again.state.units).some(u=>u.home==="W"));
});
test("a pending converted faction deploys to the first vacancy, once",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","C"]]);s.mage="N";s.fallen.A={field:"C",deployed:false};
  const first=resolveTurn(w,s,{z:hold},null,performRitual);assert.equal(first.state.fallen.A.deployed,false);
  const next=resolveTurn(w,first.state,{z:move("W")},null,performRitual);assert.ok(next.state.fallen.A.deployed);
  assert.equal(Object.values(next.state.units).filter(u=>u.home==="fallen:A").length,1);
  const again=resolveTurn(w,next.state,{},null,performRitual);assert.equal(again.events.filter(e=>e.type==="muster").length,0);
});
test("scouts follow fresh reports rather than hidden player coordinates",()=>{
  const w=fixture(),s=board(w,[["search","search","B","E"]]);s.intel.B={at:"N",turn:1,source:"sighting"};
  const old=humanOrders(w,s);assert.equal(old.search.to,"C");
  s.mage="S";assert.deepEqual(humanOrders(w,s),old);
  s.turn=6;assert.equal(humanOrders(w,s).search.type,"hold");
});
test("the mage opens voyages while automatic spread is restricted to empty unclaimed land",()=>{
  const s=createCampaign(world),u=Object.values(s.units).find(isHorde);
  assert.ok(neighbours(world,s,"PRT1","mage").includes("IRL1"));assert.ok(!neighbours(world,s,"PRT0").includes("USA1"));
  assert.ok(world.regions[u.at].land.includes(zombieOrders(world,s)[u.id].to));
  const r=resolveTurn(world,s,{[u.id]:hold},"IRL1",performRitual);assert.equal(r.state.mage,"IRL1");assert.ok(r.state.ports.IRL1);
});
test("capture and world conquest are terminal and cannot resolve twice",()=>{
  const s=createCampaign(world);const loss=resolveTurn(world,s,{},"PRT0",performRitual);assert.equal(loss.state.ending,"caught");
  assert.equal(resolveTurn(world,loss.state,{},null,performRitual).state,loss.state);
  const w=fixture(),final=board(w,[["z","horde","W","C"]]);final.owners.E="W";final.mage="N";
  const win=resolveTurn(w,final,{z:hold},null,performRitual);assert.equal(win.state.ending,"won");
});
test("the same turn is deterministic and the source board is immutable",()=>{
  const s=createCampaign(world),original=JSON.stringify(s);
  const a=resolveTurn(world,s,{},"ESP1",performRitual),b=resolveTurn(world,s,{},"ESP1",performRitual);
  assert.deepEqual(a.state,b.state);assert.equal(JSON.stringify(s),original);
  assert.equal(new Set(Object.values(a.state.units).map(u=>u.at)).size,Object.keys(a.state.units).length);
});
