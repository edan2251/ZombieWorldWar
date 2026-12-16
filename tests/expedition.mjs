// Test player. Only public board state and orders shown in the open mode are used.
// Re-run: node tests/expedition.mjs 125 999 [grouped | rush | rush hard] [save]. No saved position is imported.
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {createCampaign,resolveTurn,neighbours,adjacent,occupantMap,isHorde,isZombie,zombieHeld,validOrder,mageReach,validMageSupport,humanOrders} from "../campaign-rules.mjs";

import {reserves} from "../campaign-intel.mjs";
const w=JSON.parse(readFileSync(new URL("../campaign-map.json",import.meta.url)));
const {regions:land,seas:sea,countries}=w;
const seats=new Set(Object.values(countries).map(c=>c.seat));
const want="02 03 23 04 05 09 10 15 21 27 33 34 41 42 44 48 50 51 60".split(" ").map(id=>"SEA"+id);
// The new coastline leaves Naples on the central Mediterranean. Send a
// second expedition either through the north or through the Atlantic.
want.push("SEA24",...(process.argv.includes("rush")?["SEA01","SEA00"]:["SEA06","SEA64","SEA11","SEA17","SEA45","SEA63","SEA54"]));
const grouped=process.argv.includes("grouped"),rush=process.argv.includes("rush"),hard=process.argv.includes("hard");
if((hard&&!rush)||(grouped&&rush))throw Error("Use rush hard, rush, grouped, or no option.");
const scenario=hard?"porto-hard":rush?"porto-rush":grouped?"porto-grouped":"porto";
const trace=[],limit=+process.argv[2]||100, verbose=+process.argv[3]||101;
let s=createCampaign(w,"PRT1",hard?"hard":"normal");
const digest=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const held=n=>zombieHeld(s,n);
const count=x=>Object.keys(x).length;
function plan(){
  const here=occupantMap(s),z=Object.values(s.units).filter(isHorde),draft={},taken={},pinned=new Set;
  const enemy=humanOrders(w,s),goal={},walk=mageReach(w,s),threat={};
  let mageTo=null;
  const open=u=>isHorde(u)&&!draft[u.id]&&!pinned.has(u.id);
  const move=(u,to)=>{assert(open(u)&&!taken[to]);draft[u.id]={type:"move",to}; taken[to]=u;};
  const help=(u,v,to)=>{assert(u==="mage"||open(u));draft[u==="mage"?u:u.id]={type:"support",unit:v.id,to};};
  const m=(from,to)=>move(here[from],to);
  const near=(u,n)=>adjacent(w,u.at).includes(n);
  const adjacentMage=n=>s.mage!==n&&adjacent(w,s.mage).includes(n);
  const next=Object.fromEntries(z.map(u=>[u.id,neighbours(w,s,u.at,"horde",here)]));
  const players=n=>z.filter(u=>open(u)&&next[u.id].includes(n));
  const direct=n=>z.filter(u=>open(u)&&near(u,n));
  const support=(id,n)=>Object.keys(enemy).filter(k=>enemy[k].type==="support"&&enemy[k].to===n&&enemy[k].unit===id).map(k=>s.units[k]);
  const force=(id,n)=>1+support(id,n).length;
  for(const [id,o] of Object.entries(enemy))if(o.type==="move")threat[o.to]=s.units[id];
  const target=n=>land[n]?!held(n):(n==='SEA03'||s.turn>13)&&here[n]?.kind!=="bridge";
  const rank=n=>sea[n]?60:seats.has(n)?100:here[n]?.kind==="army"?80:s.graves[n]?45:s.conquered[land[n].country]?12:25;
  for(const at of Object.keys(land).concat(want,rush&&!hard&&s.turn>=62?["SEA64","SEA11","SEA17","SEA12"]:[],held('MEX1')?['SEA16','SEA17','SEA57']:[]))if(target(at))goal[at]=rank(at);
  const mageSupport=(leader,n)=>{help("mage",leader,n);};
  if(rush){
    if(s.turn===1){m("PRT1","PRT0");mageSupport(here.PRT1,"PRT0");return {draft,mageTo};}
    if(s.turn===2){m("PRT0","PRT2");return {draft,mageTo:"PRT0"};}
    if(s.turn===3){m("PRT0","PRT1");help(here.PRT2,here.PRT0,"PRT1");return {draft,mageTo};}
  }
  if(s.turn===1)return {draft,mageTo:"PRT2"};
  if(s.turn===2){m("PRT2","PRT0");help(here.PRT1,here.PRT2,"PRT0");return {draft,mageTo};}
  if(s.turn===3){m("PRT1","ESP3");m("PRT2","ESP4");m("PRT0","PRT2");return {draft,mageTo:"ESP3"};}
  // Protect an established bridge or a threatened outpost with adjacent support.
  for(const [n,a] of Object.entries(threat).sort(([a],[b])=>Number(!!sea[b])-Number(!!sea[a]))){
    const v=here[n];
    if(!isZombie(v)||draft[v.id])continue;
    const need=force(a.id,n)-1;
    const opts=direct(n).filter(u=>!threat[u.at]);
    if(opts.length>=need){
      pinned.add(v.id);
      for(const u of opts.slice(0,need))help(u,v,n);
    }
  }
  const goals=Object.keys(goal).sort((a,b)=>goal[b]-goal[a]);
  const enemies=goals.filter(n=>here[n]||threat[n]);
  const waiting=[];
  function storm(n){
    if(taken[n])return;
    const v=here[n]||threat[n],o=enemy[v.id],req=o.type==="move"&&v.at===n?1:force(v.id,n);
    const all=players(n).sort((a,b)=>Number(near(a,n))-Number(near(b,n))||Number(!!threat[b.at])-Number(!!threat[a.at]));
    const lead=all[0];if(!lead)return;
    const helpers=all.filter(u=>u!==lead&&near(u,n)&&(!threat[u.at]||threat[u.at].at===n));
    const canMage=!draft.mage&&adjacentMage(n)&&(!threat[s.mage]||threat[s.mage].at===n);
    const needed=req-helpers.length;
    const cuts=[];
    for(const helper of support(v.id,n)){
      if(taken[helper.at]){cuts.push(null);continue;}
      const cutter=players(helper.at).find(u=>!all.includes(u)&&!cuts.some(c=>c?.u===u));
      if(cutter)cuts.push({u:cutter,to:helper.at});
    }
    if(needed>cuts.length+Number(canMage)){
      waiting.push({n,need:needed-cuts.length,lead});return;
    }
    move(lead,n);
    for(const u of helpers.slice(0,req))help(u,lead,n);
    for(const c of cuts.slice(0,needed>0?needed:0))if(c)move(c.u,c.to);
    if(needed>cuts.length)mageSupport(lead,n);
  }
  for(const n of enemies)storm(n);
  // Expand on several fronts. Bridges are built with rear reserves when possible.
  const roads=goals.filter(n=>!here[n]&&!threat[n]);
  const fronts=n=>land[n]?.land.filter(j=>goal[j]).length||0;
  const choices=u=>next[u.id].filter(n=>goal[n]&&!taken[n]&&!here[n]).length;
  for(const n of roads.sort((a,b)=>(goal[b]+fronts(b)*5)-(goal[a]+fronts(a)*5))){
    const u=players(n).sort((a,b)=>choices(a)-choices(b)||fronts(a.at)-fronts(b.at))[0];
    if(u)move(u,n);
  }
  // Move the mage toward a bottleneck or raise a remote horde in an empty grave.
  const safe=n=>!threat[n]&&(!here[n]||isZombie(here[n]))&&!land[n].land.some(j=>here[j]&&!isZombie(here[j])&&taken[j]&&!held(n));
  const possible=[...walk].filter(safe);
  const invites=possible.filter(n=>s.graves[n]&&!here[n]&&!taken[n]&&!held(n));
  const tough=waiting.filter(x=>x.need===1&&!taken[x.n]).map(({n})=>n);
  const magic=n=>Number(tough.some(t=>land[n].land.includes(t)||land[n].coast.includes(t)))*200+
    Number(invites.includes(n))*100+fronts(n)*5+Number(!!taken[n])*3+Number(held(n))*2;
  if(!draft.mage){
    const n=possible.sort((a,b)=>magic(b)-magic(a))[0];
    if(n&&(magic(n)>=100||!safe(s.mage)))mageTo=n;
  }
  // Shift reserves one legal step at a time, always issuing the leading order first.
  if(grouped&&s.turn>30){
    const group=reserves(w,s,draft,mageTo);
    return {draft:{...draft,...group},mageTo,group};
  }
  const dist={};
  const q=[];
  for(const n of goals)if(!taken[n]){
    if(land[n]){dist[n]=0;q.push(n);}
    else for(const j of sea[n].coast)if(!dist[j]){dist[j]=1;q.push(j);}
  }
  for(const at of q)for(const n of land[at].land)if(dist[n]===undefined){dist[n]=dist[at]+1;q.push(n);}
  for(const u of z.filter(open).sort((a,b)=>dist[a.at]-dist[b.at])){
    const n=next[u.id].filter(n=>land[n]&&held(n)&&!taken[n]&&n!==mageTo&&dist[n]<dist[u.at]&&(!here[n]||draft[here[n].id]?.type==="move")&&!threat[n])
      .sort((a,b)=>dist[a]-dist[b])[0];
    if(n)move(u,n);
  }
  return {draft,mageTo};
}
while(!s.ending&&s.turn<=limit){
  let {draft,mageTo,group={}}=plan();
  const here=occupantMap(s);
  for(const [id,o] of Object.entries(draft))assert(id==="mage"?validMageSupport(w,s,o):validOrder(w,s,s.units[id],o),JSON.stringify([id,o]));
  if(mageTo)assert(mageReach(w,s).has(mageTo));
  let r=resolveTurn(w,s,draft,mageTo);
  if(r.state.ending==="caught"){
    group={};delete draft.mage;
    for(const n of mageReach(w,s)){
      if(!held(n))continue;
      mageTo=n;r=resolveTurn(w,s,draft,n);
      if(r.state.ending!=="caught")break;
    }
  }
  const a=r.state,units=Object.values(a.units),c=count(a.conquered),h=units.filter(isHorde).length;
  const moves=Object.entries(draft).map(([id,o])=>(id==="mage"?"M":s.units[id].at)+(o.type==="support"?"+":">")+o.to);
  const births=r.events.filter(e=>e.type==="awake"),gain=r.events.filter(e=>e.type==="conquered").map(e=>e.country);
  const stats={c,h,issued:count(draft)+Number(!!mageTo),bridges:units.filter(u=>u.kind==="bridge").length,auto:births.filter(e=>e.automatic).length,mage:births.filter(e=>!e.automatic).length};
  trace.push({turn:s.turn,draft,mageTo,group:count(group),stats,hash:digest(a)});
  console.log(s.turn,JSON.stringify(stats),mageTo||s.mage,gain.join(" "),r.events.filter(e=>e.type==="bridge-lost").map(e=>"-"+e.at).join(" "));
  if(s.turn>=verbose)console.log(moves.join(" "));
  s=a;
}
const left=Object.keys(countries).filter(c=>!s.conquered[c]);
console.log("remaining",left.length,left.join(" "),"ending",s.ending);
if(s.turn>8&&left.length<25){
  const here=occupantMap(s);
  console.log("bridges",Object.values(s.units).filter(u=>u.kind==="bridge").map(u=>u.at).join(" "));
  for(const code of left.slice(0,18)){
    const places=Object.keys(land).filter(a=>land[a].country===code||here[a]?.home===code);
    const info=n=>n+(held(n)?"*":"")+(here[n]?":"+here[n].kind[0]:"")+(s.graves[n]?"g":"");
    console.log(code,places.map(a=>info(a)+"("+land[a].land.filter(n=>land[n].country!==code).map(info).join(",")+")").join(" "));
  }
}
if(process.argv.includes("save")){
  assert.equal(s.ending,"won");
  const {writeFileSync}=await import("node:fs");
  writeFileSync(new URL("./"+scenario+".json",import.meta.url),JSON.stringify(trace,null,1)+"\n");
}
