import {mainlandGarrisons} from "./campaign-rules.mjs?v=46";
// Returns null for absent/incompatible saves. Both cemetery and converted national hordes are valid origins.
export function restoreSave(world, text) {
  try {
    const saved=JSON.parse(text||"null"),s=saved?.state;
    if (!s || ![1,2,3,4,5,6].includes(s.version) || !world.regions[s.mage] || !Number.isInteger(s.turn) || s.turn<1) return null;
    if (!s.units || !s.owners || !s.graves || !s.intel || !s.conquered || !Array.isArray(s.history)) return null;
    if (Object.keys(s.owners).length!==Object.keys(world.regions).length || Object.keys(s.owners).some(id=>!world.regions[id])) return null;
    // Version 3 let units of one side stack; the two sides never shared a district.
    const sides=new Map();
    for (const [id,u] of Object.entries(s.units)) {
      const zombie=u.kind==="horde"||u.kind==="bridge",afloat=u.kind==="bridge"||u.kind==="navy";
      const origin=zombie ? world.regions[u.home] || (u.home.startsWith("fallen:") && world.countries[u.home.slice(7)]) : world.countries[u.home];
      const team=zombie?"zombie":"human";
      // Bridges and navies stand in sea zones; every other unit stands on land.
      if (id!==u.id || !(afloat?world.seas?.[u.at]:world.regions[u.at]) || !origin || (sides.has(u.at)&&sides.get(u.at)!==team)) return null;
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
    if (s.version===3) {
      // One unit per district again: spread extra stacked units to empty friendly neighbours, else drop them.
      const taken=new Set();
      for (const u of Object.values(s.units)) {
        if (!taken.has(u.at)) {taken.add(u.at);continue;}
        const horde=u.kind==="horde",friendly=n=>horde?s.owners[n]!=="human":s.owners[n]!==null&&s.owners[n]==="human"||!s.owners[n];
        const to=world.regions[u.at].land.find(n=>!taken.has(n)&&friendly(n));
        if (to) {u.at=to;taken.add(to);if(horde&&(!s.owners[to]||s.owners[to]==="human"))s.owners[to]=u.home;}
        else delete s.units[u.id];
      }
      s.version=4;
    }
    if (s.version===4) {
      // Sea lanes gave way to bridges laid by hordes.
      delete s.lanes;
      s.version=5;
    }
    // Version 6 is the 1939 map; an older world map fails the district check above.
    if (s.version===5) s.version=6;
    if (new Set(Object.values(s.units).map(u=>u.at)).size!==Object.keys(s.units).length) return null;
    s.ports??={};
    s.fallen??={};
    s.alerted??={};
    if(!s.ending)mainlandGarrisons(world,s);
    return saved;
  } catch { return null; }
}
