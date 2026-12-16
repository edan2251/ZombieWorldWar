import {isZombie,isHorde,zombieHeld,validMageSupport,validOrder,zombieOrders,humanOrders,humanFronts,adjudicate,occupantMap} from "./campaign-rules.mjs?v=46";

export const OPEN="shown";
export const BLIND="hidden";
export const saveKey="zww.drill.1";
export const dispatchKey="zww.dispatch.1";
export const atlasKey="zww.atlas.1";
export const reviewKey="zww.review.1";
export const wakeKey="zww.wake.1";
export const tideKey="zww.tide.1";
export const inkKey="zww.ink.1";
export const darkKey="zww.dusk.1";
export const legacyKey="zww.lantern.1";
export const publicKey="zww.campaign.1";
export const modeName=mode=>mode===BLIND?"인간 명령 숨김":"인간 명령 항상 표시";
export const savedMode=game=>game?.orderVisibility===BLIND?BLIND:OPEN;

// No private orders or derived forecasts exist at all during blind planning.
// Both modes call resolveTurn(world,state,draft,mageTo) with the same public inputs.
export function visiblePlan(world,state,draft,mode){
  const ours=zombieOrders(world,state,draft);
  if(mode!==OPEN||state.ending)return {ours,humans:{},fronts:{},forecast:null};
  const fronts=humanFronts(world,state),humans=humanOrders(world,state,fronts);
  const mage=validMageSupport(world,state,draft.mage)?{mage:draft.mage}:{};
  const forecast=adjudicate(world,state,{...humans,...ours,...mage});
  return {ours,humans,fronts,forecast};
}

// A static friendly unit is a defence target whether anyone is attacking it or not.
// Marching to the same location remains an explicit option in the mage's list.
export function mageOrder(world,state,draft,ours,reach,at,here=occupantMap(state)){
  if(at===state.mage)return {kind:"stay"};
  const leader=Object.keys(draft).map(id=>state.units[id]).find(v=>isHorde(v)&&draft[v.id].type==="move"&&draft[v.id].to===at);
  const support=unit=>{
    const order={type:"support",unit:unit.id,to:at};
    return validMageSupport(world,state,order)?{kind:"support",order}:null;
  };
  const attack=leader&&support(leader);
  if(attack)return attack;
  const ally=here[at];
  if(isZombie(ally)&&ours[ally.id]?.type!=="move"){
    const guard=support(ally);if(guard)return guard;
  }
  return reach.has(at)?{kind:"move"}:null;
}

export function describeOrder(world,state,id,o,here=occupantMap(state)){
  if(!o)return "";
  if(o.type==="hold")return "대기";
  const target=world.regions[o.to]?.name||world.seas[o.to]?.name;
  const action=o.type==="support"?(state.units[o.unit]?.at===o.to?"수비 지원":"공격 지원"):
    ["war","cut","retake","advance","interdict"].includes(o.intent)||here[o.to]?"공격":"이동";
  return action+" → "+target;
}

// A failed attack and its surviving supporters may be drafted together.
// Never replay mage actions, sea sacrifices, moved units or obsolete support.
export function repeatable(world,before,state,draft){
  const out={};
  if(state.ending)return out;
  const here=occupantMap(state);
  const same=id=>isHorde(state.units[id])&&state.units[id].at===before.units[id]?.at;
  for(const [id,o] of Object.entries(draft)){
    if(!same(id)||!world.regions[o.to]||!validOrder(world,state,state.units[id],o))continue;
    if(o.type==="move"&&!isZombie(here[o.to]))out[id]={type:"move",to:o.to};
  }
  for(const [id,o] of Object.entries(draft)){
    if(!same(id)||o.type!=="support"||out[o.unit]?.to!==o.to)continue;
    if(validOrder(world,state,state.units[id],o))out[id]={type:"support",unit:o.unit,to:o.to};
  }
  return Object.keys(out).length>1?out:{};
}

// A player can renew defence of the same army or bridge. Never infer a need
// for defence from an unseen order. An explicit action always wins.
export function standingGuard(world,before,state,prior,draft={}){
  const out={};
  if(state.ending)return out;
  const blocked=new Set(Object.values(draft).map(o=>o.unit));
  for(const [id,o] of Object.entries(prior)){
    const u=state.units[id],v=state.units[o.unit];
    if(o.type!=="support"||!isHorde(u)||!isZombie(v)||before.units[id]?.at!==u.at)continue;
    if(v.at!==o.to||before.units[v.id]?.at!==o.to||draft[id]||blocked.has(id)||draft[v.id]?.type==="move")continue;
    if(validOrder(world,state,u,o))out[id]={type:"support",unit:v.id,to:v.at};
  }
  return out;
}

// One opt-in step along held roads. A public distance field runs inland
// from the land frontier. No attack, bridge, mage action or hidden intel.
export function reserves(world,state,draft,mageTo){
  const out={};
  if(state.ending)return out;
  const here=occupantMap(state),dist={},queue=[],z=Object.values(state.units).filter(isHorde);
  const avoid=new Set([state.mage,mageTo]),busy=new Set(Object.keys(draft));
  for(const o of Object.values(draft)){
    if(o.unit)busy.add(o.unit);
    if(o.to)avoid.add(o.to);
  }
  for(const [at,r] of Object.entries(world.regions)){
    if(!zombieHeld(state,at))continue;
    if(r.land.some(n=>!zombieHeld(state,n))){dist[at]=1;queue.push(at);}

  }
  for(const at of queue)for(const n of world.regions[at].land){
    if(dist[n]||!zombieHeld(state,n))continue;
    dist[n]=dist[at]+1;queue.push(n);
  }
  for(const u of z.filter(u=>dist[u.at]>1&&!busy.has(u.id)&&!avoid.has(u.at)).sort((a,b)=>dist[a.at]-dist[b.at])){
    const next=world.regions[u.at].land.filter(n=>{
      if(avoid.has(n)||dist[n]!==dist[u.at]-1||state.graves[n])return false;
      const v=here[n];
      return !v||isHorde(v)&&(out[v.id]||draft[v.id])?.type==="move";
    });
    next.sort((a,b)=>Number(!!here[a])-Number(!!here[b]));
    if(next.length){out[u.id]={type:"move",to:next[0]};avoid.add(next[0]);}
  }
  return out;
}
