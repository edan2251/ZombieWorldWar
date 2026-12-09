// An awakened cemetery is spent permanently, including after its horde is lost.
export function canBegin(state, at) {
  return Boolean(state.graves[at] && !state.graves[at].active);
}

export function performRitual(state, occupied, events) {
  const at = state.mage;
  if (!canBegin(state, at)) {
    state.ritual = null;
    return null;
  }
  const nights = state.ritual?.at === at ? Math.min(2, state.ritual.nights + 1) : 1;
  state.ritual = {at, nights};
  if (nights === 1 || occupied[at]) {
    events.push({type: nights === 1 ? "ritual" : "space", at});
    return null;
  }
  const id = "u" + state.nextUnit++;
  state.units[id] = {id, at, kind: "horde", home: at};
  state.owners[at] = at;
  state.graves[at].active = true;
  state.ritual = null;
  events.push({type: "awake", at, id});
  return at;
}
