import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createCampaign,humanOrders,humanFronts,COUNTERATTACK_AT,zombieOrders,adjudicate,resolveTurn,isHorde,neighbours,validOrder,mageReach,NAVIES,atWar,attacks,campOf,seasonName} from "../campaign-rules.mjs";
import {restoreSave} from "../campaign-save.mjs";
const world=JSON.parse(readFileSync(new URL("../campaign-map.json",import.meta.url),"utf8"));

function fixture() {
  const countries={A:{name:"서국",seat:"C"},B:{name:"동국",seat:"E"}};
  const regions={};
  for(const id of ["W","N","C","E","S","R","X"]) regions[id]={name:id,country:["E","S","X"].includes(id)?"B":"A",land:[],sea:[],coast:[]};
  for(const [a,b] of [["W","C"],["W","N"],["N","C"],["E","C"],["S","C"],["R","C"],["E","R"],["N","X"]]){
    regions[a].land.push(b);regions[b].land.push(a);
  }
  // Sea: X faces SA; S and E face SB; SC is open water beside SA.
  const seas={SA:{name:"서해",coast:["X"],sea:["SB","SC"]},SB:{name:"남해",coast:["S","E"],sea:["SA"]},SC:{name:"외해",coast:[],sea:["SA"]}};
  regions.X.coast=["SA"];regions.S.coast=["SB"];regions.E.coast=["SB"];
  return {regions,countries,seas};
}
function board(w,rows) {
  const s={version:5,turn:1,mage:"W",owners:Object.fromEntries(Object.keys(w.regions).map(id=>[id,null])),
    units:{},graves:{},ports:{},intel:{},conquered:{},fallen:{},history:[],nextUnit:100,ending:null};
  for(const [id,kind,home,at] of rows){s.units[id]={id,kind,home,at};if(w.regions[at])s.owners[at]=kind==="horde"||kind==="bridge"?home:"human";}
  return s;
}
const hold={type:"hold"},move=to=>({type:"move",to}),help=(unit,to)=>({type:"support",unit,to});
const hordeAt=(s,at)=>Object.values(s.units).find(u=>isHorde(u)&&u.at===at);
// Opening: the mage wakes Évora on arrival and waits without a second birth; then Évora attacks Lisbon with Porto's support.
function playLisbon(s=createCampaign(world)){
  const history=[];
  for(const [mage,orders] of [["PRT2",()=>({})],[null,()=>({})],[null,s=>{
    const e=hordeAt(s,"PRT2"),p=hordeAt(s,"PRT1");return {[e.id]:move("PRT0"),[p.id]:help(e.id,"PRT0")};
  }]]){const result=resolveTurn(world,s,orders(s),mage);history.push(result);s=result.state;}
  return history;
}

test("the world graph reaches every district by land and sea zones, and every link has a reverse edge",()=>{
  assert.equal(Object.keys(world.regions).length,289);assert.equal(Object.keys(world.countries).length,120);
  assert.equal(Object.keys(world.seas).length,65);
  const all=new Set(["PRT1"]),at=id=>world.regions[id]||world.seas[id];
  for(const id of all)for(const n of [...(at(id).land||[]),...at(id).coast,...at(id).sea]){
    const back=at(n);assert.ok([...(back.land||[]),...back.coast,...back.sea].includes(id),id+"→"+n);assert.ok(n!==id);all.add(n);
  }
  assert.equal(all.size,Object.keys(world.regions).length+Object.keys(world.seas).length);
  assert.ok(Object.values(world.regions).every(r=>!r.sea.length),"no district-to-district sea lanes remain");
  assert.ok(world.regions.ITA2.land.includes("ITA3"),"straits are walked");
  assert.deepEqual(world.regions.ESP0.coast,[]);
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
test("a horde laid in a coastal sea zone becomes a bridge, and bridges extend into open water",()=>{
  const w=fixture(),s=board(w,[["z","horde","X","X"],["y","horde","N","N"]]);s.mage="N";
  assert.ok(validOrder(w,s,s.units.z,move("SA")));assert.ok(!validOrder(w,s,s.units.y,move("SA")));
  const laid=resolveTurn(w,s,{z:move("SA")});
  assert.equal(laid.state.units.z.kind,"bridge");assert.equal(laid.state.units.z.at,"SA");
  assert.ok(laid.events.some(e=>e.type==="bridge"&&e.at==="SA"));
  const next=laid.state;next.units.y.at="X";next.owners.X="X";
  assert.ok(!validOrder(w,next,next.units.z,move("SC")),"a bridge never moves");
  assert.ok(validOrder(w,next,next.units.y,move("SB")),"cross the bridge and extend it");
  assert.ok(validOrder(w,next,next.units.y,move("SC")));
  assert.ok(!validOrder(w,next,next.units.y,move("S")),"no chain reaches S yet");
});
test("a horde crosses a bridge chain to the far coast in one move",()=>{
  const w=fixture(),s=board(w,[["y","horde","X","X"],["a","bridge","X","SA"],["b","bridge","X","SB"]]);s.mage="N";
  assert.ok(validOrder(w,s,s.units.y,move("S")));
  const r=resolveTurn(w,s,{y:move("S")});
  assert.equal(r.state.units.y.at,"S");assert.equal(r.state.owners.S,"X");assert.ok(r.events.some(e=>e.type==="cross"&&e.at==="S"));
  assert.ok(neighbours(w,s,"X","human").every(n=>!["SA","SB","SC"].includes(n)||s.units.a.at===n),"humans only strike bridges");
});
test("supported coastal units break a bridge without going to sea, stranding a crossing that turn",()=>{
  const w=fixture(),s=board(w,[["y","horde","X","X"],["a","bridge","X","SA"],["b","bridge","X","SB"],["army","army","B","S"],["mil","militia","B","E"]]);
  s.mage="N";
  assert.equal(humanOrders(w,s).army.type,"hold","a quiet country leaves a bridge off its untouched shore alone");
  s.alerted={B:true};
  const orders=humanOrders(w,s);
  assert.deepEqual(orders.army,{type:"move",to:"SB",intent:"cut"});assert.deepEqual(orders.mil,help("army","SB"));
  const r=resolveTurn(w,s,{y:move("S")});
  assert.ok(!r.state.units.b);assert.equal(r.state.units.army.at,"S");assert.ok(r.events.some(e=>e.type==="bridge-lost"&&e.at==="SB"));
  assert.equal(r.state.units.y.at,"X");assert.ok(r.events.some(e=>e.type==="stranded"&&e.at==="S"));
  assert.ok(r.combat.stranded.some(m=>m.id==="y"));
});
test("a lone attacker cannot break a bridge, and a navy hunts the nearest bridge",()=>{
  const w=fixture(),s=board(w,[["b","bridge","X","SB"],["army","army","B","S"],["navy","navy","B","SC"]]);s.mage="N";
  const orders=humanOrders(w,s);
  assert.equal(orders.army.type,"hold");assert.deepEqual(orders.navy,{type:"move",to:"SA",intent:"hunt"});
  const r=adjudicate(w,s,{army:move("SB")});assert.equal(r.battles[0].winner,null);
});
test("the mage walks across bridges but never stands at sea or crosses open water",()=>{
  const w=fixture(),s=board(w,[["a","bridge","X","SA"],["b","bridge","X","SB"]]);s.mage="X";s.owners.X="X";
  const reach=mageReach(w,s);
  assert.ok(reach.has("S")&&reach.has("E"));assert.ok(!reach.has("SA")&&!reach.has("SC"));
  delete s.units.b;assert.ok(!mageReach(w,s).has("S"));
});
test("a stronghold taken by zombies becomes a grave, and turns back into a stronghold when humans retake it",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","W"]]);s.mage="N";s.owners.N="W";
  const taken=resolveTurn(w,s,{z:move("C")});
  assert.ok(taken.state.graves.C);assert.ok(taken.events.some(e=>e.type==="grave-made"&&e.at==="C"));
  const blocked=resolveTurn(w,{...taken.state,mage:"C"},{z:hold});
  assert.ok(blocked.events.some(e=>e.type==="space"&&e.at==="C"),"a horde standing on the grave keeps it asleep");
  const rite=structuredClone(taken.state);rite.mage="C";
  const woke=resolveTurn(w,rite,{z:move("N")});
  assert.ok(woke.events.some(e=>e.type==="awake"&&e.at==="C"));assert.ok(!woke.state.graves.C);
  assert.ok(!resolveTurn(w,woke.state,{}).state.graves.C,"a used grave stays gone while zombies hold the stronghold");
  const back=board(w,[["army","army","B","E"],["mil","militia","B","R"]]);back.owners.C="W";back.graves.C={};back.alerted={B:true};back.mage="X";
  const retaken=resolveTurn(w,back);
  assert.equal(retaken.state.owners.C,"human");assert.ok(!retaken.state.graves.C);assert.ok(retaken.events.some(e=>e.type==="seat-restored"));
});
test("the mage supports an attack or a hold like any supporter, never moving or performing a rite that turn",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","W"],["d","army","A","C"]]);s.mage="N";s.owners.N="W";s.graves.N={};
  const backed=resolveTurn(w,s,{z:move("C"),mage:help("z","C")},"X");
  assert.ok(backed.events.some(e=>e.type==="advance"&&e.at==="C"&&e.attack===2));
  assert.equal(backed.state.mage,"N","a supporting mage stays");assert.ok(backed.state.graves.N,"and performs no rite");
  assert.equal(adjudicate(w,s,{z:move("C"),mage:{type:"move",to:"C"}}).battles[0].attack,1,"the mage never attacks");
  const far=structuredClone(s);far.mage="X";far.owners.X="W";
  assert.equal(adjudicate(w,far,{z:move("C"),mage:help("z","C")}).battles[0].attack,1,"only into places the mage touches");
  const cut=board(w,[["z","horde","W","W"],["d","army","A","C"],["x","army","B","X"]]);cut.mage="N";cut.owners.N="W";
  const r=adjudicate(w,cut,{z:move("C"),mage:help("z","C"),x:move("N")});
  assert.ok(r.cuts.includes("mage"));assert.equal(r.battles.find(b=>b.at==="C").attack,1);
});
test("Porto has no grave left; Évora wakes once, then a supported attack takes Lisbon and Portugal converts once",()=>{
  const fresh=createCampaign(world);assert.ok(!fresh.graves.PRT1);assert.ok(fresh.graves.PRT2);
  const [arrive,rite,assault]=playLisbon(fresh);
  assert.equal(arrive.state.mage,"PRT2");assert.ok(!rite.events.some(e=>e.type==="awake"));
  assert.deepEqual(arrive.events.filter(e=>e.type==="awake").map(e=>e.at),["PRT2"]);assert.ok(!rite.state.graves.PRT2);
  assert.ok(assault.events.some(e=>e.type==="advance"&&e.at==="PRT0"&&e.attack===2&&e.defense===1));
  const s=assault.state;
  assert.ok(s.conquered.PRT);assert.equal(assault.events.filter(e=>e.type==="converted"&&e.country==="PRT").length,1);
  assert.ok(s.fallen.PRT.deployed);assert.equal(Object.values(s.units).filter(u=>u.home==="fallen:PRT").length,1);
  assert.ok(s.graves.PRT0,"Lisbon, taken by zombies, becomes a grave");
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
  const s=createCampaign(world);for(const at of ["PRT1","PRT2","ESP2","ESP3","ESP4"])s.owners[at]="PRT1";
  const preview=humanOrders(world,s),u=hordeAt(s,"PRT1");
  const r=resolveTurn(world,s,{[u.id]:move("ESP2")});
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
  const a=resolveTurn(world,s,{},"ESP2"),b=resolveTurn(world,s,{},"ESP2");
  assert.deepEqual(a.state,b.state);assert.equal(JSON.stringify(s),original);
  assert.equal(new Set(Object.values(a.state.units).map(u=>u.at)).size,Object.keys(a.state.units).length);
});
test("the mage wakes an empty grave on arrival and leaving or staying gives no second horde",()=>{
  const w=fixture(),s=board(w,[]);s.graves={N:{}};s.owners.N="human";
  const arrival=resolveTurn(w,s,{},"N");assert.equal(arrival.state.owners.N,"N");
  const leaving=resolveTurn(w,arrival.state,{},"X");assert.equal(Object.keys(leaving.state.units).length,1);
  const waiting=resolveTurn(w,arrival.state);assert.equal(waiting.state.owners.N,"N");
  assert.equal(arrival.events.filter(e=>e.type==="awake"&&e.at==="N").length,1);assert.ok(!waiting.events.some(e=>e.type==="awake"));assert.deepEqual(waiting.state.graves,{});
  const busy=board(w,[["z","horde","W","N"]]);busy.graves={N:{}};busy.mage="N";
  const r=resolveTurn(w,busy,{z:hold});
  assert.ok(r.events.some(e=>e.type==="space"&&e.at==="N"));assert.ok(r.state.graves.N);
});
test("older saves migrate: spent graves go, stacked units spread out, orders stay",()=>{
  const w=fixture(),s=board(w,[["z","horde","W","C"],["n","horde","N","N"]]);
  s.version=1;s.graves={W:{active:true,lost:true},N:{active:true},X:{}};s.ritual={at:"W",nights:1};s.owners.W="W";
  const draft={z:hold,n:hold},saved=restoreSave(w,JSON.stringify({state:s,draft,mageTo:"C"}));
  assert.equal(saved.state.version,6);assert.ok(!("ritual" in saved.state));
  assert.deepEqual(saved.state.graves,{X:{}});assert.deepEqual(saved.draft,draft);assert.equal(saved.mageTo,"C");
  const stacked=board(w,[["z","horde","W","C"],["n","horde","N","C"]]);stacked.version=3;
  const spread=restoreSave(w,JSON.stringify({state:stacked})).state;
  assert.equal(new Set(Object.values(spread.units).map(u=>u.at)).size,2);
  const now=board(w,[["z","horde","W","C"],["n","horde","N","C"]]);
  assert.equal(restoreSave(w,JSON.stringify({state:now})),null);
});
test("the lighter world roster keeps all three human roles, navies for sea powers and only three units in Iberia",()=>{
  const state=createCampaign(world);
  const humans=Object.values(state.units).filter(u=>!isHorde(u));
  assert.deepEqual(["army","militia","search","navy"].map(kind=>humans.filter(u=>u.kind===kind).length),[97,14,7,10]);
  assert.deepEqual([...new Set(humans.filter(u=>u.kind==="navy").map(u=>u.home))].sort(),Object.keys(NAVIES).sort());
  assert.ok(humans.filter(u=>u.kind==="navy").every(u=>world.seas[u.at]));
  assert.deepEqual(humans.filter(u=>u.home==="PRT"||u.home==="ESP").map(u=>u.at).sort(),["ESP0","ESP6","PRT0"]);
});
test("an idle opening stays quiet toward zombies, and a five-district push wakes only the neighbouring country",()=>{
  let state=createCampaign(world);
  for(let turn=1;turn<=3;turn++){
    const orders=humanOrders(world,state);
    assert.ok(Object.values(orders).every(o=>o.type==="hold"),"quiet fronts maintain their garrisons");
    const result=resolveTurn(world,state);assert.ok(!result.events.some(e=>e.type==="alert"));state=result.state;
  }
  for(const at of ["PRT1","PRT2","ESP2","ESP3","ESP4"])state.owners[at]="PRT1";
  const orders=humanOrders(world,state);assert.equal(state.ending,null);
  assert.ok(Object.values(state.units).some(u=>u.home==="ESP"&&orders[u.id].type==="move"));
  assert.ok(Object.values(state.units).filter(u=>u.home==="USA").every(u=>orders[u.id].type!=="move"));
});
test("1939 historical camps persist without human invasions",()=>{
  assert.equal(campOf(world,"RAJ"),"allies");assert.equal(campOf(world,"MAN"),"axis");assert.equal(campOf(world,"PRT"),"neutral");
  assert.ok(attacks(world,"DEU","POL")&&!attacks(world,"POL","DEU")&&atWar(world,"POL","DEU"));
  assert.ok(attacks(world,"SUN","POL")&&!atWar(world,"SUN","FRA")&&!atWar(world,"USA","DEU")&&!atWar(world,"DEU","ITA"));
  const first=resolveTurn(world,createCampaign(world));
  assert.ok(!first.events.some(e=>e.type==="invade"||e.type==="repelled"));
  assert.deepEqual(first.state.owners,createCampaign(world).owners);
  assert.deepEqual([1,5,9,17].map(seasonName),["1939년 가을","1939년 겨울","1940년 봄","1940년 가을"]);
});
test("human factions never dislodge one another even on a historical war boundary",()=>{
  const w={...fixture(),wars:[["axis","allies"]]};w.countries.A.camp="axis";w.countries.B.camp="allies";
  const s=board(w,[["a","army","A","N"],["b","army","A","W"],["d","army","B","C"]]);
  const r=adjudicate(w,s,{a:move("C"),b:help("a","C")});
  assert.equal(r.moves.length,0);
  assert.equal(validOrder(w,s,s.units.a,help("d","C")),false,"historical enemies cannot share a guard");
  const cut=board(w,[["a","army","A","N"],["b","army","A","W"],["d","army","B","C"],["e","army","B","E"]]);
  assert.ok(adjudicate(w,cut,{a:move("C"),b:help("a","C"),e:move("C")}).cuts.length===0,"a move from the target does not cut");
  const peace={...w,wars:[]};
  assert.equal(adjudicate(peace,s,{a:move("C"),b:help("a","C")}).moves.length,0,"allies of convenience bounce");
});
test("fronts count distinct onshore districts; an early sighting or overseas incident cannot trigger pursuit",()=>{
  const state=createCampaign(world);
  for(const at of ["PRT1","PRT2","ESP2","ESP3"])state.owners[at]="PRT1";
  state.intel.ESP={at:"ESP2",turn:1,source:"sighting"};
  const front=humanFronts(world,state);
  assert.equal(front.ESP.tiles.length,COUNTERATTACK_AT-1);assert.equal(front.ESP.active,false);
  assert.equal(front.IRL,undefined);
  const search=Object.values(state.units).find(u=>u.home==="ESP"&&u.kind==="search");
  assert.notEqual(humanOrders(world,state,front)[search.id].type,"move");
  state.owners.ESP4="ESP2";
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
  const s=createCampaign(world);delete s.alerted;s.version=4;s.lanes={};
  s.units.extra={id:"extra",kind:"militia",home:"ESP",at:"ESP7"};s.owners.ESP7="human";
  const z=Object.values(s.units).find(isHorde),draft={[z.id]:move("PRT2")};
  const saved=restoreSave(world,JSON.stringify({state:s,draft,mageTo:"ESP2"}));
  assert.deepEqual(saved.state.units,s.units);assert.deepEqual(saved.state.alerted,{});assert.ok(!("lanes" in saved.state));assert.equal(saved.state.version,6);
  assert.deepEqual(saved.draft,draft);assert.equal(saved.mageTo,"ESP2");
});

for(const supported of [true,false])test("Winning a bridge strike never vacates the coast, siege support "+supported,()=>{
  const w=fixture(),s=board(w,[["army","army","B","S"],["mil","militia","B","E"],["z","horde","W","C"],["b","bridge","X","SB"]]);
  s.mage="C";
  const result=adjudicate(w,s,{army:move("SB"),mil:help("army","SB"),z:move("S"),...(supported?{mage:help("z","S")}:{})});
  assert.ok(result.moves.some(m=>m.id==="b"&&m.type==="disband"));
  const land=result.battles.find(b=>b.at==="S");
  assert.equal(land.defense,1);
  assert.equal(land.winner,supported?"z":null);
  assert.equal(result.moves.some(m=>m.id==="army"&&m.type==="disband"),supported);
  assert.equal(result.moves.some(m=>m.id==="z"&&m.to==="S"),supported);
  assert.ok(!result.moves.some(m=>m.id==="army"&&m.to==="SB"));
});
