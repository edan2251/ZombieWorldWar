import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {HUMAN,createCampaign,seasonOf,resolveTurn,occupantMap} from "../campaign-rules.mjs";
import {ambientAt,phaseOf,climateAt,decline,settlement} from "../campaign-seasons.mjs";

import {cameraPath} from "../campaign-view.mjs";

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

test("the four subdued board washes interpolate continuously, including summer to autumn",()=>{
  for(let phase=0;phase<4;phase++){
    const next=(phase+1)%4,a=ambientAt(phase,next,0),b=ambientAt(phase,next,1);
    assert.ok(a[3]>.03&&a[3]<.07);
    assert.deepEqual(ambientAt(phase,next,-1),a);
    assert.deepEqual(ambientAt(phase,next,2),b);
    assert.deepEqual(b,ambientAt(next,(next+1)%4,0));
    assert.deepEqual(ambientAt(phase,next,.5),a.map((x,i)=>(x+b[i])/2));
  }
});
test("a wheel zoom preserves the map point under the cursor at every sample",()=>{
  const a={x:4,y:12,k:40},b={x:6,y:11,k:80};
  const project=cameraPath(a,b,800,true);
  for(let i=0;i<=32;i++){
    const {x,y,k}=project(i/32);
    assert.ok(Math.abs((8-x)*k-160)<1e-6&&Math.abs((10-y)*k+80)<1e-6);
    assert.ok(k>=40&&k<=80);
  }
});
test("even very distant flights meet their exact destination without a final jump",()=>{
  const a={x:-8,y:-51,k:82};
  for(const b of [{x:124,y:35,k:82},{x:-112,y:44,k:29},{x:0,y:-19,k:2.4},a]){
    const project=cameraPath(a,b,650);
    for(const [t,goal] of [[0,a],[1,b]]){
      for(const key of ["x","y","k"])assert.ok(Math.abs(project(t)[key]-goal[key])<1e-6);
    }
    let previous=a;
    for(let i=1;i<=120;i++){
      const point=project(i/120);
      assert.ok(Math.abs(Math.log(point.k/previous.k))<.1);
      assert.ok(Math.hypot(point.x-previous.x,point.y-previous.y)*point.k<65);
      previous=point;
    }
    if(b.x>100)assert.ok(project(.5).k<10);
  }
});
