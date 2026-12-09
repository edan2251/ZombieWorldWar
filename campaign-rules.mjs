import {HUMAN, zombieHeld, raiseFromCemeteries} from "./campaign-ritual.mjs?v=3";
export {HUMAN, zombieHeld};
export const isHorde = unit => unit?.kind === "horde";
// Several units of one side may share a district; this map keeps one representative per district.
export const occupantMap = state => Object.fromEntries(Object.values(state.units).map(unit => [unit.at, unit]));
export const stackMap = state => {
  const stacks = {};
  for (const u of Object.values(state.units)) (stacks[u.at] ??= []).push(u);
  return stacks;
};
const hold = () => ({type: "hold"});
const move = to => ({type: "move", to});
const side = u => isHorde(u) ? "zombie" : "human";

function hash(text) {
  let n = 2166136261;
  for (const c of text) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
  return n >>> 0;
}
export function sourceStyle(id) {
  if (id.startsWith("fallen:")) return "fallen";
  if (id === "PRT1") return "west";
  if (id === "ESP2") return "north";
  return hash(id) % 2 ? "north" : "west";
}
export function neighbours(world, state, id, who = "unit") {
  const region = world.regions[id];
  if (!region) return [];
  // Hordes cross a sea lane only from the district where the mage starts the turn.
  return who === "mage" || state.mage === id ? region.land.concat(region.sea) : region.land;
}
export function createCampaign(world) {
  const s = {version: 3, turn: 1, mage: "PRT1", owners: {}, units: {}, graves: {}, ports: {},
    intel: {}, alerted: {}, conquered: {}, fallen: {}, nextUnit: 1, history: [], ending: null};
  const districts = {};
  for (const [id, r] of Object.entries(world.regions)) {
    s.owners[id] = null;
    (districts[r.country] ??= []).push(id);
  }
  function place(kind, home, at) {
    const id = "u" + s.nextUnit++;
    s.units[id] = {id, kind, home, at};
    s.owners[at] = kind === "horde" ? home : HUMAN;
  }
  for (const [country, c] of Object.entries(world.countries)) {
    const ids = districts[country], seat = c.seat, degree = world.regions[seat].land.length, seed = hash(country);
    s.owners[seat] = HUMAN;
    if (ids.length > 1 || (degree >= 4 && seed % 3 !== 0)) place("army", country, seat);
    if (ids.length >= 6) place("search", country, country === "ESP" ? "ESP6" : ids.at(-2));
    else if (ids.length >= 4) place("militia", country, ids.at(-1));
    if (ids.length > 1 || seed % 3 === 0 || degree < 2) {
      const grave = country === "PRT" ? "PRT1" : country === "ESP" ? "ESP2" : ids[ids.length > 1 ? 1 : 0];
      s.graves[grave] = {};
      if (ids.length >= 6) s.graves[ids[3]] = {};
    }
  }
  delete s.graves.ESP3;
  s.graves.PRT2 = {};
  s.graves.ESP5 = {};
  // Porto's grave has already given its horde.
  delete s.graves.PRT1;
  place("horde", "PRT1", "PRT1");
  return s;
}
// A unit either holds its district or moves into a neighbouring one; units of one side may stack.
export function validOrder(world, s, u, order) {
  if (!u || !order) return false;
  if (order.type === "hold") return true;
  return order.type === "move" && u.kind !== "militia" && neighbours(world, s, u.at).includes(order.to);
}
// Hordes without a valid order defend their own district.
export function zombieOrders(world, s, draft = {}) {
  const result = {};
  for (const u of Object.values(s.units).filter(isHorde))
    result[u.id] = validOrder(world, s, u, draft[u.id]) ? draft[u.id] : {...hold(), auto: true};
  return result;
}
// The mage walks freely through connected zombie land and may stop one step beyond it.
export function mageReach(world, s) {
  const reach = new Set(), seen = new Set([s.mage]), queue = [s.mage];
  for (const at of queue) for (const n of neighbours(world, s, at, "mage")) {
    if (n !== s.mage) reach.add(n);
    if (!seen.has(n) && zombieHeld(s, n)) { seen.add(n); queue.push(n); }
  }
  return reach;
}
function distances(world, s, goals, limit) {
  const result = new Map(goals.map(id => [id, 0]));
  for (const [id, n] of result) if (n < limit) {
    for (const next of neighbours(world, s, id)) if (!result.has(next)) result.set(next, n + 1);
  }
  return result;
}
export const COUNTERATTACK_AT = 5;

// Each occupied district counts once per country that contains it or touches it by land.
export function humanFronts(world, state) {
  const fronts = {};
  for (const [at, region] of Object.entries(world.regions)) {
    if (!zombieHeld(state, at)) continue;
    const affected = new Set([region.country, ...region.land.map(id => world.regions[id].country)]);
    for (const country of affected) {
      const front = fronts[country] ??= {tiles: [], active: false};
      front.tiles.push(at);
    }
  }
  for (const [country, front] of Object.entries(fronts)) {
    front.active = front.tiles.length >= COUNTERATTACK_AT || Boolean(state.alerted?.[country])
      || zombieHeld(state, world.countries[country].seat);
  }
  return fronts;
}

// Each commander plans from the turn-start board. Quiet fronts can hold and give defensive support.
export function humanOrders(world, s, fronts = humanFronts(world,s)) {
  const occupied = occupantMap(s), stacks = stackMap(s), humans = Object.values(s.units).filter(u => !isHorde(u));
  const hordesAt = at => (stacks[at] || []).filter(isHorde).length;
  const orders = {}, reserved = new Set(), teams = {};
  const hostile = id => s.owners[id] && s.owners[id] !== HUMAN;
  const danger = id => neighbours(world, s, id).some(hostile);
  for (const u of humans) (teams[u.home] ??= []).push(u);
  for (const [country, team] of Object.entries(teams)) {
    const response = fronts[country];
    if (!response?.active) continue;
    const seat = world.countries[country].seat, sight = s.intel[country], proposals = [];
    const ownLand = response.tiles.filter(at => world.regions[at].country === country);
    const goals = hostile(seat) ? [seat] : ownLand.length ? ownLand : response.tiles;
    const front = distances(world, s, goals, 4);
    for (const u of team) {
      if (u.kind === "militia") continue;
      const near = neighbours(world, s, u.at);
      const toward = field => near.filter(n => !occupied[n] && field.get(n) < field.get(u.at))
        .sort((a,b) => field.get(a) - field.get(b))[0];
      if (u.kind === "search" && sight && s.turn - sight.turn <= 3) {
        const next = toward(distances(world, s, [sight.at], 4));
        if (next) proposals.push({u, to: next, score: 85, help: [], intent: "pursue"});
      }
      for (const to of near) {
        if (!response.tiles.includes(to) || (occupied[to] && !isHorde(occupied[to]))) continue;
        const help = team.filter(v => v.id !== u.id && v.kind !== "militia" && neighbours(world, s, v.at).includes(to));
        const own = world.regions[to].country === country, stronghold = world.countries[world.regions[to].country].seat === to;
        if (!own && !stronghold && !danger(seat)) continue;
        if (hordesAt(to) && help.length + 1 <= hordesAt(to)) continue;
        if (u.at === seat && danger(seat) && !help.length) continue;
        const score = (to === seat ? 100 : stronghold ? 70 : own ? 55 : 24) + (occupied[to] ? 8 : 0) + Math.min(help.length,2)*4;
        proposals.push({u, to, score, help, intent: stronghold ? "retake" : "advance"});
      }
      if (u.kind === "army" && front.get(u.at) > 1 && (u.at !== seat || !danger(seat))) {
        const next = toward(front);
        if (next) proposals.push({u, to: next, score: hostile(seat) ? 65 : 29, help: [], intent: "march"});
      }
    }
    proposals.sort((a,b) => b.score-a.score || a.to.localeCompare(b.to) || a.u.id.localeCompare(b.u.id));
    for (const {u, to, help, intent} of proposals) {
      if (orders[u.id] || reserved.has(to)) continue;
      const available = help.filter(v => !orders[v.id]);
      if (hordesAt(to) && available.length + 1 <= hordesAt(to)) continue;
      orders[u.id] = {...move(to), intent};
      reserved.add(to);
      // Losses are subtracted, so commit enough units to outnumber the hordes standing there.
      for (const v of available.slice(0, Math.max(1, hordesAt(to)))) orders[v.id] = {...move(to), intent: "assist"};
    }
  }
  // Mobile units beside their own threatened stronghold step into it and stack its defence.
  for (const u of humans) if (!orders[u.id]) {
    const seat = world.countries[u.home].seat, garrison = (stacks[seat] || []).some(v => !isHorde(v) && orders[v.id]?.type !== "move");
    const reinforce = u.kind !== "militia" && u.at !== seat && garrison && danger(seat) && neighbours(world,s,u.at).includes(seat);
    orders[u.id] = reinforce ? {...move(seat), intent: "reinforce"} : hold();
  }
  return orders;
}

// Every unit fights where its arrow points (its own district when holding). In each district the two sides'
// totals are subtracted: the smaller side dies to the last unit and the larger loses as many as it killed.
// Survivors end in that district; on equal totals the defender keeps one unit (empty unclaimed land: both die).
// Columns that would pass each other on one border meet there first, by the same subtraction.
export function adjudicate(world, s, submitted) {
  const units = Object.values(s.units), orders = {}, rank = new Map(Object.keys(submitted).map((id, i) => [id, i]));
  const first = (a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity) || a.id.localeCompare(b.id, "en", {numeric: true});
  const start = {};
  for (const u of units) start[u.at] ??= side(u);
  const holder = at => start[at] || (s.owners[at] === HUMAN ? "human" : s.owners[at] ? "zombie" : null);
  const fighters = {}, dead = new Set(), deaths = {};
  for (const u of units) {
    const o = validOrder(world, s, u, submitted[u.id]) ? submitted[u.id] : hold();
    orders[u.id] = o;
    const at = o.type === "move" ? o.to : u.at;
    ((fighters[at] ??= {zombie: [], human: []})[side(u)]).push(u);
  }
  // Holders stand in front of the units arriving to join them; the latest orders are lost first.
  const line = list => list.sort((a, b) => Number(orders[a.id].type === "move") - Number(orders[b.id].type === "move") || first(a, b));
  const kill = (list, n, at) => { for (const u of list.slice(list.length - n)) { dead.add(u.id); deaths[u.id] = at; } return list.slice(0, list.length - n); };
  const battles = [];
  for (const [a, f] of Object.entries(fighters)) for (const team of ["zombie", "human"]) {
    const out = line(f[team].filter(u => u.at !== a));
    for (const b of new Set(out.map(u => u.at))) {
      if (a > b) continue;
      const go = out.filter(u => u.at === b), back = (fighters[b]?.[team === "zombie" ? "human" : "zombie"] || []).filter(u => u.at === a);
      if (!go.length || !back.length) continue;
      const n = Math.min(go.length, back.length);
      const keep = new Set([...kill(line(go), n, a), ...kill(line(back), n, b)].map(u => u.id));
      for (const list of [f[team], fighters[b][team === "zombie" ? "human" : "zombie"]])
        list.splice(0, list.length, ...list.filter(u => !dead.has(u.id) || keep.has(u.id)));
      battles.push({at: a, from: b, attack: go.length, defense: back.length, attacker: go[0].id, winner: null, clash: true});
    }
  }
  const moves = [];
  for (const [at, f] of Object.entries(fighters)) {
    const z = line(f.zombie), h = line(f.human), d = holder(at);
    let left = {zombie: z, human: h};
    if (z.length && h.length) {
      const n = Math.min(z.length, h.length);
      // On a tie the side already holding the district keeps one survivor.
      const keep = z.length === h.length && d ? d : null;
      left = {zombie: kill(z, n - Number(keep === "zombie"), at), human: kill(h, n - Number(keep === "human"), at)};
      const team = d === "human" ? "zombie" : d === "zombie" ? "human" : "zombie", rival = team === "zombie" ? "human" : "zombie";
      const winner = left[team].find(u => u.at !== at);
      battles.push({at, attack: f[team].length, defense: f[rival].length, attacker: (f[team][0] || f[rival][0]).id,
        winner: winner && left[team].length ? winner.id : null, survivors: left.zombie.length + left.human.length});
    }
    for (const u of [...left.zombie, ...left.human]) if (u.at !== at) moves.push({id: u.id, from: u.at, to: at, type: "move"});
  }
  for (const u of units) if (dead.has(u.id)) moves.push({id: u.id, from: u.at, to: null, toward: deaths[u.id] === u.at ? null : deaths[u.id], type: "disband"});
  return {moves, battles, orders};
}

function recordIntel(world,s,awakened) {
  for (const u of Object.values(s.units)) if (!isHorde(u)) {
    const near=neighbours(world,s,u.at);
    if (u.at===s.mage || near.includes(s.mage)) s.intel[u.home]={at:s.mage,turn:s.turn,source:"sighting"};
    else if (awakened && s.intel[u.home]?.turn!==s.turn && (near.includes(awakened)||world.regions[awakened].country===u.home)) {
      s.intel[u.home]={at:awakened,turn:s.turn,source:"ritual"};
    }
  }
}
export function updateCountries(world,s,events) {
  const armies=new Set(Object.values(s.units).filter(u=>u.kind==="army").map(u=>u.home));
  for (const [id,c] of Object.entries(world.countries)) {
    const owner=s.owners[c.seat];
    if (s.conquered[id] && owner===HUMAN) {delete s.conquered[id];events.push({type:"liberated",country:id,at:c.seat});}
    else if (!s.conquered[id] && owner && owner!==HUMAN && !armies.has(id)) {s.conquered[id]=true;events.push({type:"conquered",country:id,at:c.seat});}
  }
}
// Political occupation and the destruction of a country's last human unit are separate events.
function convertDefeated(world, before, s, combat, events) {
  const survivors = new Set(Object.values(s.units).filter(u=>!isHorde(u)).map(u=>u.home));
  for (const m of combat.moves) if (m.type==="disband") {
    const u=before.units[m.id];
    if (!isHorde(u) && !survivors.has(u.home) && !s.fallen[u.home]) {
      s.fallen[u.home]={field:m.from,deployed:false};
      events.push({type:"converted",country:u.home,at:m.from});
    }
  }
  for (const [country,force] of Object.entries(s.fallen)) {
    if (force.deployed) continue;
    const held=id=>s.owners[id] && s.owners[id]!==HUMAN;
    const near=new Set([force.field]), seat=world.countries[country].seat;
    let at=null;
    for (const place of near) {
      if (held(place)) {at=place;break;}
      for (const n of neighbours(world,s,place)) if (held(n)) near.add(n);
    }
    if (!at && held(seat)) at=seat;
    if (!at) continue;
    const id="u"+s.nextUnit++, horde={id,kind:"horde",home:"fallen:"+country,at};
    s.units[id]=horde;force.deployed=true;
    events.push({type:"muster",country,at,id});
  }
}
export function resolveTurn(world,before,draft={},mageTo=null) {
  if (before.ending) return {state:before,events:[],combat:{moves:[],battles:[],orders:{}},changes:[]};
  const s=structuredClone(before), events=[];
  const priorFronts=humanFronts(world,before);
  const combat=adjudicate(world,before,{...humanOrders(world,before,priorFronts),...zombieOrders(world,before,draft)});
  for (const m of combat.moves) {
    const u=s.units[m.id];
    if (m.type==="disband") {delete s.units[m.id];continue;}
    u.at=m.to;
    if (!isHorde(u)) s.owners[m.to]=HUMAN;
    else if (!s.owners[m.to]||s.owners[m.to]===HUMAN) s.owners[m.to]=u.home;
  }
  if (mageReach(world,before).has(mageTo)) {
    events.push({type:"mage",from:s.mage,at:mageTo});s.mage=mageTo;
  }
  const occupied=occupantMap(s),guard=occupied[s.mage];
  let awakened=null;
  if (guard && !isHorde(guard)) {s.ending="caught";events.push({type:"caught",at:s.mage});}
  else awakened=raiseFromCemeteries(before,s,occupied,events);
  recordIntel(world,s,awakened);convertDefeated(world,before,s,combat,events);updateCountries(world,s,events);
  // Once mobilized, a country stands down only when its own land and land borders are clear.
  const nextFronts = humanFronts(world,s);
  const survivingCountries = new Set(Object.values(s.units).filter(u => !isHorde(u)).map(u => u.home));
  s.alerted = {};
  for (const [country, front] of Object.entries(nextFronts)) {
    if (!survivingCountries.has(country) || !(front.active || priorFronts[country]?.active)) continue;
    s.alerted[country] = true;
    if (!priorFronts[country]?.active) events.push({type:"alert",country,at:world.countries[country].seat});
  }
  if (!s.ending && Object.keys(s.conquered).length===Object.keys(world.countries).length) {s.ending="won";events.push({type:"won",at:s.mage});}
  for (const battle of combat.battles) {
    const zombieAttack=isHorde(before.units[battle.attacker]);
    events.push({type:battle.clash?"clash":battle.winner?"advance":"blocked",at:battle.at,attack:battle.attack,defense:battle.defense,
      zombie:zombieAttack,survivors:battle.survivors??Math.abs(battle.attack-battle.defense)});
  }
  const fallen=combat.moves.filter(m=>m.type==="disband"),lost=fallen.filter(m=>isHorde(before.units[m.id])).length;
  if (fallen.length) events.push({type:"casualties",at:fallen[0].toward||fallen[0].from,hordes:lost,humans:fallen.length-lost});
  const changes=Object.keys(s.owners).filter(id=>s.owners[id]!==before.owners[id]);
  for (const m of combat.moves) if (m.type==="move" && isHorde(before.units[m.id]) && changes.includes(m.to) && !events.some(e=>e.at===m.to)) events.push({type:"spread",at:m.to});
  if (!events.length) events.push({type:"quiet",at:s.mage});
  s.history.unshift({turn:s.turn,events});s.history.length=Math.min(s.history.length,24);s.turn++;
  return {state:s,events,combat,changes};
}
