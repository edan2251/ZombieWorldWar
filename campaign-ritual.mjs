// Cemeteries use the same start and end positions as the simultaneous combat verdict.
export const HUMAN = "human";

export function zombieHeld(state, at) {
  return Boolean(state.owners[at]) && state.owners[at] !== HUMAN;
}

export function raiseFromCemeteries(before, state, occupied, events) {
  let ritualAt = null;
  for (const at of Object.keys(state.graves)) {
    if (occupied[at]) continue;
    const kept = zombieHeld(before, at) && zombieHeld(state, at);
    const stayed = before.mage === at && state.mage === at;
    if (!kept && !stayed) continue;

    const id = "u" + state.nextUnit++;
    const unit = {id, kind: "horde", home: at, at};
    state.units[id] = occupied[at] = unit;
    state.owners[at] = at;
    state.graves[at].awakened = true;
    events.push({type: kept ? "reinforce" : "awake", at, id});
    if (!kept) ritualAt = at;
  }
  return ritualAt;
}
