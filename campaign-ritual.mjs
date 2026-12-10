// A sleeping grave wakes once: the mage spends a whole turn there, one horde rises and the grave is gone.
// Strongholds taken by zombies become graves too (see turnSeats in campaign-rules.mjs).
// One unit stands in a district, so the grave must be empty when the rite completes.
export const HUMAN = "human";

export function zombieHeld(state, at) {
  return Boolean(state.owners[at]) && state.owners[at] !== HUMAN;
}

export function raiseFromCemeteries(before, state, occupied, events) {
  let ritualAt = null;
  for (const at of Object.keys(state.graves)) {
    if (before.mage !== at || state.mage !== at) continue;
    if (occupied[at]) { events.push({type: "space", at}); continue; }
    const id = "u" + state.nextUnit++;
    state.units[id] = occupied[at] = {id, kind: "horde", home: at, at};
    if (!zombieHeld(state, at)) state.owners[at] = at;
    delete state.graves[at];
    events.push({type: "awake", at, id});
    ritualAt = at;
  }
  return ritualAt;
}
