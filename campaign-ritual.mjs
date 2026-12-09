// A sleeping grave wakes once: the mage spends a whole turn there, one horde rises and the grave is gone.
export const HUMAN = "human";

export function zombieHeld(state, at) {
  return Boolean(state.owners[at]) && state.owners[at] !== HUMAN;
}

export function raiseFromCemeteries(before, state, occupied, events) {
  let ritualAt = null;
  for (const at of Object.keys(state.graves)) {
    if (occupied[at] && occupied[at].kind !== "horde") continue;
    if (before.mage !== at || state.mage !== at) continue;
    const id = "u" + state.nextUnit++;
    state.units[id] = {id, kind: "horde", home: at, at};
    occupied[at] ??= state.units[id];
    if (!zombieHeld(state, at)) state.owners[at] = at;
    delete state.graves[at];
    events.push({type: "awake", at, id});
    ritualAt = at;
  }
  return ritualAt;
}
