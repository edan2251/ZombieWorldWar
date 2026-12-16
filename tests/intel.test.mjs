import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createCampaign,occupantMap,humanOrders,resolveTurn,mageReach,isZombie,HUMAN} from "../campaign-rules.mjs";
import {restoreSave} from "../campaign-save.mjs";
import {mageFate} from "../campaign-signals.mjs";
import {OPEN,BLIND,savedMode,visiblePlan,mageOrder,modeName,describeOrder} from "../campaign-intel.mjs";
import {borderNetwork} from "../ink-atlas.mjs";
import {soil} from "../campaign-view.mjs";
const world=JSON.parse(readFileSync(new URL("../campaign-map.json",import.meta.url),"utf8"));
const move=to=>({type:"move",to}),support=(unit,to)=>({type:"support",unit,to});
function assault(s){
  const h=occupantMap(s).PRT1.id;
  return {[h]:move("PRT0"),mage:support(h,"PRT0")};
}
function compare(s,draft={},mageTo=null){
  const copy=structuredClone({s,draft});
  const show=visiblePlan(world,s,draft,OPEN);
  const a=resolveTurn(world,s,draft,mageTo);
  const hide=visiblePlan(world,s,draft,BLIND);
  const b=resolveTurn(world,s,draft,mageTo);
  assert.deepEqual({s,draft},copy);
  assert.deepEqual(hide,{ours:show.ours,humans:{},fronts:{},forecast:null});
  assert.deepEqual(mageFate(s,hide.forecast,mageTo,!!draft.mage),{});
  assert.deepEqual(show.humans,humanOrders(world,s));
  assert.deepEqual(show.forecast.moves,a.combat.moves);
  assert.deepEqual(a,b);
  return {show,hide,after:a.state};
}

test("First turn has every human order even with no draft, including after undo",()=>{
  const s=createCampaign(world), h=occupantMap(s).PRT1.id;
  const all=Object.values(s.units).filter(u=>!isZombie(u));
  const first=visiblePlan(world,s,{},OPEN).humans;
  assert.equal(Object.keys(first).length,all.length);
  assert.equal(all.length,128);
  for(const u of all)assert.ok(describeOrder(world,s,u.id,first[u.id]));
  const counts={hold:0,move:0,support:0};
  for(const o of Object.values(first))counts[o.type]++;
  assert.deepEqual(counts,{move:0,support:0,hold:128});
  for(const d of [{[h]:move("PRT0")},assault(s),{[h]:move("ESP3")},{}]){
    assert.deepEqual(compare(s,d).show.humans,first);
  }
});
test("No opening choice, invalid choice or terminal state shows pending orders",()=>{
  const s=createCampaign(world);
  for(const mode of [undefined,null,"unexpected",BLIND]){
    const view=visiblePlan(world,s,{},mode);
    assert.deepEqual(view.humans,{});assert.equal(view.forecast,null);
  }
  s.ending="caught";
  for(const mode of [OPEN,BLIND])assert.equal(visiblePlan(world,s,{},mode).forecast,null);
});
test("Entering the actual target or source of the Evora counterattack is private",()=>{
  const s=createCampaign(world),{after}=compare(s,assault(s));
  const troops=occupantMap(after),enemy=troops.PRT2.id,us=troops.PRT0.id;
  for(const to of ["PRT1","PRT2"]){
    const {show,hide}=compare(after,{[us]:move(to)});
    assert.equal(show.humans[enemy].to,"PRT1");
    assert.equal(hide.humans[enemy],undefined);
    assert.equal(hide.ours[us].to,to);
  }
});
test("Lisbon retreat and mage capture have identical results, no blind warning",()=>{
  const after=createCampaign(world);after.mage="PRT2";after.turn=2; // legacy arrival before the first rite
  const d=assault(after);
  const {show,after:final}=compare(after,d);
  assert.deepEqual(mageFate(after,show.forecast,null,true),{danger:"retreat",from:"PRT0",at:"PRT2"});
  assert.equal(final.ending,"caught");
  assert.ok(final.history[0].events.some(e=>e.type==="retreat"&&e.at==="PRT2"));
});
test("Mage support and defence choices depend only on public positions and our order",()=>{
  const s=compare(createCampaign(world),{},"PRT2").after;
  const h=occupantMap(s).PRT1.id;
  for(const d of [{},{[h]:move("PRT0")}]){
    const at=d[h]?.to||"PRT1";
    for(const mode of [OPEN,BLIND]){
      const {ours}=visiblePlan(world,s,d,mode);
      assert.deepEqual(mageOrder(world,s,d,ours,mageReach(world,s),at),{kind:"support",order:support(h,at)});
    }
  }
});
test("Only an explicit hidden game suppresses a resumed game's plan",()=>{
  const state=createCampaign(world),draft=assault(state);
  for(const val of [undefined,"bad",OPEN,BLIND]){
    const save=restoreSave(world,JSON.stringify({state,draft,orderVisibility:val}));
    assert.deepEqual(save.draft,draft);
    assert.equal(savedMode(save),val===BLIND?BLIND:OPEN);
    assert.equal(modeName(savedMode(save)),val===BLIND?"인간 명령 숨김":"인간 명령 항상 표시");
  }
});
test("Shared segments have one direction-independent stroke, including closing edges",()=>{
  const a={d:"M0,0L1,0L1,1L0,1Z"},b={d:"M1,0L2,0L2,1L1,1Z"};
  for(const areas of [{a,b},{b,a},{a,b:{d:"M1,0L1,1L2,1L2,0Z"}}]){
    const {inside,coast}=borderNetwork(areas);
    assert.deepEqual(inside,["M1,0L1,1"]);assert.equal(coast.length,6);
  }
  for(const [group,n] of [[world.regions,728],[world.seas,528]]){
    const {inside,coast}=borderNetwork(group);
    assert.equal(inside.length,n);
    assert.equal(new Set([...inside,...coast]).size,inside.length+coast.length);
    assert.deepEqual(new Set(borderNetwork(Object.values(group).reverse()).inside),new Set(inside));
  }
});
test("One occupation paint across every regional and fallen origin",()=>{
  const owners=Object.keys(world.regions).concat(Object.keys(world.countries).map(c=>"fallen:"+c));
  assert.deepEqual(new Set(owners.map(soil)),new Set(["#626335"]));
  assert.equal(new Set([soil(null),soil(HUMAN),soil("PRT1")]).size,3);
});
