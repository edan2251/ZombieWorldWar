import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createCampaign,occupantMap,mageReach,resolveTurn,isZombie,isHorde,neighbours,validOrder,validMageSupport,adjacent,OPENINGS,humanOrders,adjudicate,zombieHeld} from '../campaign-rules.mjs';
export const w=JSON.parse(fs.readFileSync(new URL('../campaign-map.json',import.meta.url)));
export const move=to=>({type:'move',to}),help=(unit,to)=>({type:'support',unit,to});
export function muster(s,at,kind='horde'){
  assert.ok(!occupantMap(s)[at],at);
  const id='u'+s.nextUnit++;
  if(kind==='horde')s.owners[at]=s.origin;
  s.units[id]={id,home:s.origin,kind,at};
  return id;
}
// A controlled last front. Keep every surviving defender of this polity at its
// actual initial post, all 119 other capitals taken. Stage reserves around the
// last front. Only issue legal orders from this point onward, with live AI.
export function lastStand(home,difficulty){
  const s=createCampaign(w,'PRT1',difficulty);
  s.turn=90;
  const seat=w.countries[home].seat;
  for(const u of Object.values(s.units))if(u.home!==home)delete s.units[u.id];
  for(const id in s.owners)s.owners[id]=s.origin;
  s.owners[seat]='human';s.graves={};
  for(const country in w.countries)if(country!==home)s.conquered[country]=true;
  const targets=new Set([seat]);
  for(const u of Object.values(s.units))if(w.regions[u.at]){
    s.owners[u.at]='human';targets.add(u.at);
  }
  const local=new Set();
  for(const at of targets)for(const n of w.regions[at].land)if(!targets.has(n))local.add(n);
  if(!w.regions[seat].land.length){
    const za=w.regions[seat].coast[0];
    let z=za;
    if(!w.seas[z].coast.some(n=>n!==seat&&!targets.has(n))){
      muster(s,z,'bridge');
      z=w.seas[z].sea.find(a=>w.seas[a].coast.some(n=>n!==seat&&!targets.has(n)));
    }
    const from=home==='BWI'?'COL1':w.seas[z].coast.find(n=>n!==seat&&!targets.has(n));
    muster(s,z,'bridge');local.add(from);
  }
  for(const at of local)muster(s,at);
  const priorities=()=>Object.values(s.units).filter(x=>x.kind==='army').map(x=>x.at);
  s.mage=w.regions[priorities()[0]||seat].land.find(n=>local.has(n))||[...local][0];
  // The forward unit at SUN2 must vacate its province. Support from SUN3 to
  // avoid leaving the mage directly in the path of the counterattack.
  if(home==="SUN")s.mage="SUN3";
  assert.ok(s.mage,home);
  return s;
}
export function siege(s,home,log=false){
  const seat=w.countries[home].seat;
  for(let t=0;t<18;t++){
    const humans=Object.values(s.units).filter(u=>!isZombie(u)&&w.regions[u.at]);
    const hordes=Object.values(s.units).filter(isHorde);
    const here=occupantMap(s),d={},positions=new Map(hordes.map(u=>[u.id,neighbours(w,s,u.at)]));
    const armies=humans.filter(u=>u.kind==='army').map(u=>u.at);
    const goals=new Set([...(zombieHeld(s,seat)?[]:[seat]),...armies,...humans.map(u=>u.at)]);
    const pending=[];
    let walk=null;
    for(const at of goals){
      const group=hordes.filter(u=>!d[u.id]&&positions.get(u.id).includes(at));
      const actor=group.shift();if(!actor)continue;
      d[actor.id]=move(at);
      if(!here[at])continue;
      const sup=help(actor.id,at);
      for(const v of group)if(validOrder(w,s,v,sup))d[v.id]=sup;
      if(!d.mage&&validMageSupport(w,s,sup))d.mage=sup;
      else pending.push(actor.at);
    }
    if(!d.mage)walk=pending.find(at=>mageReach(w,s).has(at))||null;
    for(const [id,o] of Object.entries(d))assert.ok(id==='mage'?validMageSupport(w,s,o):validOrder(w,s,s.units[id],o));
    const res=resolveTurn(w,s,d,walk);
    if(log)console.log(t,home,s.mage,JSON.stringify(d),JSON.stringify(res.combat.moves),JSON.stringify(res.combat.battles));
    s=res.state;
    if(s.ending)break;
  }
  return s;
}
