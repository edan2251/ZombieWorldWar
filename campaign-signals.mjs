import {isZombie,occupantMap,mageStep,zombieHeld} from "./campaign-rules.mjs?v=46";

// The same list of adjudicated arrivals drives the ghost route and the warning.
// Include direct attacks, a stationary guard, and a mage walking into a retreat.
export function mageFate(state, combat, mageTo=null, supporting=false,world=null) {
  if (!combat || state.ending) return {};
  const step=world&&mageTo&&!supporting?mageStep(world,state,combat,mageTo):null;
  const at = step?.at||(supporting ? state.mage : mageTo || state.mage);
  const arrival = combat.moves.find(m=>m.to===at);
  const old = occupantMap(state)[at];
  const unit = arrival ? state.units[arrival.id] :
    old && !combat.moves.some(m=>m.id===old.id) ? old : null;
  if (unit && !isZombie(unit)) return {at, from:arrival?.from, danger:arrival?.type||"guard"};
  if(step?.blocked)return {at,blocked:step.blocked};
  const ritual = !supporting && Boolean(state.graves[at]);
  return {at, ritual:ritual && !unit, occupied:ritual && Boolean(unit)};
}

export function playerResult(before, result) {
  const {events, state}=result;
  // An enemy order can be cut even if nobody attacks its destination. Keep
  // that in the journal, but do not let it displace an actual battle or rite.
  const priority=["caught","won","conquered","liberated","awake","stranded","bridge-lost","loss","cut","advance","blocked","bridge","cross","mage","spread","space","march","alert","muster"];
  const own = events.filter(e=>e.type!=="cut"||e.ally||result.combat.battles.some(b=>b.at===e.to)).filter(e => !["conquered","liberated","muster"].includes(e.type)
    || Object.values(before.units).some(u=>isZombie(u) && (u.at===e.at||result.combat.orders[u.id]?.to===e.at))
    || (e.type==="conquered" && state.conquered[e.country]));
  return priority.map(t=>own.find(e=>e.type===t)).find(Boolean);
}

export function battleCaption(b, state, occupant, combat) {
  const offense = isZombie(state.units[b.attacker]);
  if (!offense && !isZombie(occupant)) {
    const challenger=Object.values(state.units).find(u=>isZombie(u) && combat?.orders[u.id]?.type==="move" && combat.orders[u.id].to===b.at);
    if(challenger)return {good:false,text:(combat.strength[challenger.id]||1)+" : "+b.attack+" 막힘"};
    if(zombieHeld(state,b.at)&&b.winner)return {good:false,text:"상실 위험"};
    if (b.at!==state.mage) return null;
  }
  if (offense && isZombie(occupant) && b.winner && !b.defense) return null;
  return {
    good:offense ? !!b.winner : !b.winner,
    text:offense ? b.attack+" : "+b.defense+(b.winner?" 점령":" 막힘")
      : "수비 "+b.defense+" : "+b.attack+(b.winner?" 함락":" 버팀")
  };
}
