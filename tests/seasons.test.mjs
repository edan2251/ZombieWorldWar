import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {HUMAN,createCampaign,seasonOf,resolveTurn,occupantMap} from "../campaign-rules.mjs";
import {phaseOf,climateAt,decline,settlement} from "../campaign-seasons.mjs";

const world=JSON.parse(readFileSync(new URL("../campaign-map.json",import.meta.url),"utf8"));
const quarters=pt=>[0,1,2,3].map(n=>climateAt(pt,n));

test("the ink calendar follows the campaign and stops on the last completed turn",()=>{
  for(let turn=1;turn<=120;turn++){
    assert.equal(["가을","겨울","봄","여름"][phaseOf({turn})],seasonOf(turn).season);
    for(const ending of ["won","caught"])assert.equal(phaseOf({turn:turn+1,ending}),phaseOf({turn}));
  }
});

test("Atlantic rain, northern snow and inland frost use actual map anchors",()=>{
  assert.deepEqual(quarters(world.regions.PRT1.at),["autumn","rain","spring","summer"]);
  assert.equal(quarters(world.regions.SWE1.at)[1],"snow");
  assert.equal(quarters([27,-1.28*44])[1],"frost");
  assert.equal(quarters([40,-1.28*53])[1],"snow");
  for(const r of Object.values(world.regions))assert.ok(quarters(r.at).every(Boolean));
});

test("southern seasons reverse and tropical or desert land has its own cycle",()=>{
  assert.deepEqual(quarters([151,34*1.28]),["spring","summer","autumn","rain"]);
  assert.deepEqual(quarters([-60,9*1.28]),["monsoon","monsoon","humid","humid"]);
  assert.deepEqual(quarters([14,-24*1.28]),["ochre","sand","sand","sirocco"]);
});

test("captured towns have no fire or smoke and are independent of the horde that came",()=>{
  for(const loss of [0,.3,.8,1]){
    const dark={ruined:true,dim:true,smoke:false,lamplight:0};
    assert.deepEqual(settlement("ESP5","PRT0",loss),dark);
    assert.deepEqual(settlement("PRT1","PRT0",loss),dark);
    assert.ok(settlement(HUMAN,"PRT0",loss).lamplight>0);
    assert.equal(settlement(null,"PRT0",loss).ruined,false);
  }
});
test("lamps and chimneys fade consistently without a new roll on redraw",()=>{
  let total=Infinity,smoke=Infinity;
  for(const stage of [0,.25,.5,.75,1]){
    const lights=Object.keys(world.regions).map(id=>settlement(HUMAN,id,stage));
    const lamps=lights.reduce((a,x)=>a+x.lamplight,0),fires=lights.filter(x=>x.smoke).length;
    assert.ok(fires<smoke&&lamps<total);
    assert.deepEqual(lights,Object.keys(world.regions).map(id=>settlement(HUMAN,id,stage)));
    total=lamps;smoke=fires;
  }
});
test("a full blackout and recovery only use visible land and country control",()=>{
  const s=createCampaign(world);
  const initial=decline(world,s);
  assert.ok(initial>0&&initial<.01);
  const changed={...s,turn:55,mage:"PRT2",difficulty:"hard",intel:{},history:[],units:{}};
  assert.equal(decline(world,changed),initial);
  for(const id in world.countries)s.conquered[id]=true;
  assert.ok(decline(world,s)>.68);
  for(const id in world.regions)s.owners[id]="ESP5";
  assert.equal(decline(world,s),1);
  for(const id in world.regions)s.owners[id]=HUMAN;
  s.conquered={};
  assert.equal(decline(world,s),0);
});
test("the two-turn Porto campaign darkens Lisbon without a new field in the save",()=>{
  const a=createCampaign(world),b=resolveTurn(world,a,{},"PRT2").state;
  const loc=occupantMap(b),p=loc.PRT1.id,e=loc.PRT2.id;
  const c=resolveTurn(world,b,{[e]:{type:"move",to:"PRT0"},[p]:{type:"support",unit:e,to:"PRT0"}}).state;
  assert.ok(c.conquered.PRT);
  const snap=JSON.stringify(c);
  assert.ok(decline(world,b)>decline(world,a)&&decline(world,c)>decline(world,b));
  assert.equal(settlement(c.owners.PRT0,"PRT0",decline(world,c)).ruined,true);
  assert.equal(phaseOf(c),0);
  assert.equal(JSON.stringify(c),snap);
  assert.deepEqual(Object.keys(b),Object.keys(c));
  for(const s of [a,b,c])assert.ok(!["weather","season","loss","decline","climate"].some(k=>k in s));
});

test("four turns per season, a new year in spring and no change on final review",()=>{
  for(const [first,year,season] of [[1,1939,"가을"],[5,1939,"겨울"],[9,1940,"봄"],[13,1940,"여름"],[17,1940,"가을"],[21,1940,"겨울"],[25,1941,"봄"]]){
    for(let turn=first;turn<first+4;turn++){
      assert.deepEqual(seasonOf(turn),{year,season});
      assert.equal(phaseOf({turn}),((first-1)/4)%4);
    }
    assert.equal(phaseOf({turn:first+4,ending:"won"}),phaseOf({turn:first}));
  }
});
