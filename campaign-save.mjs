// Returns null for absent/incompatible saves. Both cemetery and converted national hordes are valid origins.
export function restoreSave(world, text) {
  try {
    const saved=JSON.parse(text||"null"),s=saved?.state;
    if (!s || ![1,2,3].includes(s.version) || !world.regions[s.mage] || !Number.isInteger(s.turn) || s.turn<1) return null;
    if (!s.units || !s.owners || !s.graves || !s.intel || !s.conquered || !Array.isArray(s.history)) return null;
    if (Object.keys(s.owners).length!==Object.keys(world.regions).length || Object.keys(s.owners).some(id=>!world.regions[id])) return null;
    // Units of one side may stack; the two sides never share a district.
    const sides=new Map();
    for (const [id,u] of Object.entries(s.units)) {
      const origin=u.kind==="horde" ? world.regions[u.home] || (u.home.startsWith("fallen:") && world.countries[u.home.slice(7)]) : world.countries[u.home];
      const team=u.kind==="horde"?"zombie":"human";
      if (id!==u.id || !world.regions[u.at] || !origin || (sides.has(u.at)&&sides.get(u.at)!==team)) return null;
      sides.set(u.at,team);
    }
    if (s.version===1) {
      // Old saves marked a grave as spent when its first horde disbanded.
      s.graves=Object.fromEntries(Object.entries(s.graves).map(([at,grave])=>[at,grave?.active?{awakened:true}:{}]));
      delete s.ritual;
      s.version=2;
    }
    if (s.version===2) {
      // Graves now wake once and disappear, so a grave that already gave a horde is gone.
      s.graves=Object.fromEntries(Object.entries(s.graves).filter(([,grave])=>!grave?.awakened).map(([at])=>[at,{}]));
      s.version=3;
    }
    s.ports??={};
    s.fallen??={};
    s.alerted??={};
    return saved;
  } catch { return null; }
}
