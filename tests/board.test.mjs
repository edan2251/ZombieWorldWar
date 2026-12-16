import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {borderNetwork} from "../ink-atlas.mjs";
import {OPENINGS,adjacent,createCampaign,neighbours,occupantMap,resolveTurn,validOrder} from "../campaign-rules.mjs";
import {restoreSave} from "../campaign-save.mjs";
import {saveKey} from "../campaign-intel.mjs";
const read=f=>JSON.parse(readFileSync(new URL(f,import.meta.url)));
const map=read("../campaign-map.json"),raw=read("../tools/world-base.json");
const {regions,seas,straits}=map;
const rings=r=>r.d.split("M").slice(1).map(d=>d.slice(0,-1).split("L"));
const pair=(a,b)=>[a,b].sort().join("/");
const shared=new Map(),edges=new Map();
for(const [id,r] of Object.entries(regions))for(const ring of rings(r)){
  let prev=ring.at(-1);
  for(const p of ring){
    const edge=pair(prev,p);
    if(!edges.has(edge))edges.set(edge,[]);
    edges.get(edge).push(id);
    prev=p;
  }
}
for(const [e,ids] of edges)if(ids.length===2){
  const [a,b]=e.split("/").map(p=>p.split(",").map(Number));
  const k=pair(...ids);
  shared.set(k,(shared.get(k)||0)+Math.hypot(a[0]-b[0],a[1]-b[1]));
}
function inside(r){
  const [x,y]=r.at;
  let contained=false;
  for(const path of rings(r)){
    let [a,b]=path.at(-1).split(",").map(Number);
    for(const q of path){
      const [c,d]=q.split(",").map(Number);
      if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)contained=!contained;
      [a,b]=[c,d];
    }
  }
  return contained;
}
test("Every counter has a single footprint and sits on its own tile, including ships",()=>{
  const many=Object.keys(regions).filter(id=>rings(regions[id]).length>1);
  assert.deepEqual(many,["ZAF1"]); // inner ring is the enclave of Maseru
  assert.ok(!inside({...regions.ZAF1,at:regions.HCT1.at}));
  for(const [id,r] of Object.entries({...regions,...seas})){
    assert.ok(inside(r),id);
    if(seas[id])assert.ok(Object.values(regions).every(a=>!inside({...a,at:r.at})),id);
  }
  assert.ok(Object.values(regions).flatMap(r=>rings(r).flat()).length<2400);
});
test("Every ordinary walk has an actual shared edge and every strait is marked",()=>{
  const crossings=new Set(straits.map(s=>pair(s.a,s.b)));
  const total=new Set(Object.entries(regions).flatMap(([k,r])=>r.land.map(n=>pair(n,k))));
  assert.equal(crossings.size,11);
  assert.equal(shared.size+crossings.size,total.size);
  for(const [k,len] of shared){assert.ok(len>=.5,k+" "+len);assert.ok(!crossings.has(k)&&total.has(k),k);}
  assert.ok([...edges.values()].every(ids=>ids.length===1||ids.length===2));
  for(const {a,b,ends} of straits){
    assert.ok(total.has(pair(a,b))&&!shared.has(pair(a,b)));
    assert.ok(ends.length===2&&ends.flat().every(Number.isFinite));
  }
});
test("International and internal seams partition the visible borders without duplicates",()=>{
  const {countries,districts,inside}=borderNetwork(regions);
  assert.ok(countries.length&&districts.length);
  assert.deepEqual(new Set([...countries,...districts]),new Set(inside));
  for(const [k,ids] of edges)if(ids.length===2){
    const expected=regions[ids[0]].country===regions[ids[1]].country?districts:countries;
    assert.ok(expected.includes("M"+k.replace("/","L")));
  }
});
test("All six starts keep their garrisons, tombs and seats. Old saves remain independent",()=>{
  assert.notEqual(saveKey,"zww.nightfall.1");
  assert.deepEqual(Object.keys(raw.countries),Object.keys(map.countries));
  for(const {id} of OPENINGS){
    const a=createCampaign(raw,id),b=createCampaign(map,id);
    assert.deepEqual(Object.keys(a.graves).sort(),Object.keys(b.graves).sort());
    assert.equal(Object.keys(b.units).length,Object.keys(occupantMap(b)).length);
    for(const [key,u] of Object.entries(a.units))assert.deepEqual(b.units[key],{...u,at:u.at==="DEU9"?"DEU8":u.at});
    assert.equal(restoreSave(map,JSON.stringify({state:a})),null);
    assert.equal(restoreSave(map,JSON.stringify({state:b})).state.origin,id);
  }
});
test("A fused northern coast is exactly one move from Porto and a single grave",()=>{
  assert.ok(!regions.ESP1);
  const s=createCampaign(map),h=occupantMap(s).PRT1;
  assert.equal(neighbours(map,s,"PRT1").filter(k=>k==="ESP2").length,1);
  assert.ok(!validOrder(map,s,h,{type:"move",to:"ESP1"}));
  assert.ok(!adjacent(map,"PRT1").includes("ESP0"));
  assert.deepEqual(regions.ESP2.coast,["SEA02","SEA03"]);
  const after=resolveTurn(map,s,{},"ESP2");
  assert.equal(after.state.mage,"ESP2");
  assert.equal(occupantMap(after.state).ESP2.kind,"horde");
  assert.ok(!after.state.graves.ESP2);
});
