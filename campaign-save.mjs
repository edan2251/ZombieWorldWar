// Returns null for absent/incompatible saves. Both cemetery and converted national hordes are valid origins.
export function restoreSave(world, text) {
  try {
    const saved=JSON.parse(text||"null"),s=saved?.state;
    if (!s || ![1,2].includes(s.version) || !world.regions[s.mage] || !Number.isInteger(s.turn) || s.turn<1) return null;
    if (!s.units || !s.owners || !s.graves || !s.ports || !s.intel || !s.conquered || !Array.isArray(s.history)) return null;
    if (Object.keys(s.owners).length!==Object.keys(world.regions).length || Object.keys(s.owners).some(id=>!world.regions[id])) return null;
    const occupied=new Set();
    for (const [id,u] of Object.entries(s.units)) {
      const origin=u.kind==="horde" ? world.regions[u.home] || (u.home.startsWith("fallen:") && world.countries[u.home.slice(7)]) : world.countries[u.home];
      if (id!==u.id || !world.regions[u.at] || !origin || occupied.has(u.at)) return null;
      occupied.add(u.at);
    }
    if (s.version===1) {
      // Old saves marked a grave as spent when its first horde disbanded.
      // Occupation now determines production, so old grave flags and ritual counters can go.
      s.graves=Object.fromEntries(Object.entries(s.graves).map(([at,grave])=>[at,grave?.active?{awakened:true}:{}]));
      delete s.ritual;
      s.version=2;
    }
    s.fallen??={};
    s.alerted??={};
    return saved;
  } catch { return null; }
}
