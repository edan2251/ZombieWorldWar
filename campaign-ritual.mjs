// A grave is consumed once. The capture season is turn zero. A mage can
// prime a full grave immediately, but a second unit can never stack there.
export const HUMAN = "human";

export function zombieHeld(state, at) {
  return Boolean(state.owners[at]) && state.owners[at] !== HUMAN;
}

export function raiseFromCemeteries(before, state, occupied, events, canInvoke=true) {
  const awakened = new Set();
  for (const [at,grave] of Object.entries(state.graves)) {
    const invoke = canInvoke && state.mage === at;
    if (!zombieHeld(state,at)) {
      delete grave.due;
      if (!invoke || occupied[at]) continue;
    } else if (!zombieHeld(before,at)) {
      grave.due = state.turn + 2;
    } else if (!Number.isInteger(grave.due)) {
      // An older save loaded with this grave held. Count two more turn ends.
      grave.due = state.turn + 1;
    }
    const ready = grave.due <= state.turn;
    if (!ready && !invoke) continue;
    if (occupied[at]) {
      if (invoke) grave.due = Math.min(state.turn,grave.due);
      if (!before.graves[at] || before.graves[at].due == null || before.graves[at].due >= state.turn)
        events.push({type:"space",at});
      continue;
    }
    const id = "u" + state.nextUnit++;
    state.units[id] = occupied[at] = {id, kind: "horde", home: at, at};
    if (!zombieHeld(state, at)) state.owners[at] = at;
    delete state.graves[at];
    events.push({type: "awake", at, id, automatic:!invoke});
    awakened.add(at);
  }
  return awakened;
}
