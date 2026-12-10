import {HUMAN, zombieHeld, raiseFromCemeteries} from "./campaign-ritual.mjs?v=5";
export {HUMAN, zombieHeld};
export const isHorde = unit => unit?.kind === "horde";
// Bridges are hordes laid across a sea zone: zombie units that only hold.
export const isZombie = unit => unit?.kind === "horde" || unit?.kind === "bridge";
export const isSea = (world, id) => Boolean(world.seas?.[id]);
export const spot = (world, id) => world.regions[id] || world.seas?.[id];
// One unit stands in a district or sea zone.
export const occupantMap = state => Object.fromEntries(Object.values(state.units).map(unit => [unit.at, unit]));
const hold = () => ({type: "hold"});
const move = to => ({type: "move", to});
const support = (unit, to) => ({type: "support", unit, to});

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
// 1939 camps. Colonies take their power's camp. Wars list camps or single polities fighting from the start.
export const campOf = (world, country) => world.countries[country]?.camp || "neutral";
// Each war is listed attacker first: the attacker opens offensives, the defender only retakes its own land.
const side = (world, tag, c) => tag === c || tag === campOf(world, c);
export const attacks = (world, a, b) => a !== b && (world.wars || []).some(([x, y]) => side(world, x, a) && side(world, y, b));
export const atWar = (world, a, b) => attacks(world, a, b) || attacks(world, b, a);
// Same polity, or the same fighting camp. Neutrals stand only with themselves.
export const allied = (world, a, b) => a === b || (campOf(world, a) === campOf(world, b) && campOf(world, a) !== "neutral");
// Zombies fight every human; humans fight humans only when their polities are at war.
export const hostile = (world, u, v) => isZombie(u) !== isZombie(v) || (!isZombie(u) && atWar(world, u.home, v.home));
// Turns are seasons from the autumn of 1939.
export const SEASONS = ["가을", "겨울", "봄", "여름"];
export const seasonOf = turn => ({year: 1939 + Math.floor((turn + 1) / 4), season: SEASONS[(turn - 1) % 4]});
export const seasonName = turn => { const {year, season} = seasonOf(turn); return year + "년 " + season; };
// Direct contact: a district touches its land neighbours and the sea zones on its coast;
// a sea zone touches the zones next to it and the districts on its coast.
export function adjacent(world, id) {
  const r = world.regions[id];
  if (r) return r.land.concat(r.coast || []);
  const z = world.seas?.[id];
  return z ? z.sea.concat(z.coast) : [];
}
// Sea zones reachable from a district along unbroken bridges.
export function bridgeChain(world, s, from, broken = new Set()) {
  const here = occupantMap(s), bridged = z => here[z]?.kind === "bridge" && !broken.has(z);
  const chain = new Set((world.regions[from]?.coast || []).filter(bridged));
  for (const z of chain) for (const n of world.seas[z].sea) if (bridged(n)) chain.add(n);
  return chain;
}
// Where a unit may move. who: "horde" walks, lays a bridge in a coastal zone or crosses a bridge chain to
// any coast or open zone beside it; "human" walks and may strike a bridge in a coastal zone; "navy" sails.
export function neighbours(world, state, id, who = "horde") {
  if (isSea(world, id)) return who === "navy" ? world.seas[id].sea : [];
  const region = world.regions[id];
  if (!region) return [];
  if (who === "navy") return [];
  if (who === "human") return region.land.concat((region.coast || []).filter(z => occupantMap(state)[z]?.kind === "bridge"));
  const here = occupantMap(state), open = z => here[z]?.kind !== "bridge";
  const result = new Set(region.land.concat((region.coast || []).filter(open)));
  for (const z of bridgeChain(world, state, id)) {
    for (const n of world.seas[z].coast) if (n !== id) result.add(n);
    for (const n of world.seas[z].sea) if (open(n)) result.add(n);
  }
  return [...result];
}
// A crossing is a move that is not into a district's own land neighbour or coastal zone.
export const crossing = (world, from, to) => !adjacent(world, from).includes(to);
const reachOf = u => isZombie(u) ? "horde" : u.kind === "navy" ? "navy" : "human";
// Fleets of 1939: Britain largest, then the United States and Japan, France and Italy; Germany sends a U-boat.
export const NAVIES = {GBR: ["북해", "지중해 동부", "켈트해"], USA: ["북대서양 서부", "하와이 앞바다"], JPN: ["북태평양 서부", "동중국해"],
  FRA: ["지중해 서부"], ITA: ["지중해 중부"], DEU: ["발트해"]};
// Great powers and fronts of September 1939 stand in force, by district number; other polities follow the default.
export const GARRISONS = {
  DEU: {army: [0, 6, 7, 9, 2], militia: [1]}, POL: {army: [0, 2, 1], militia: [4]}, FRA: {army: [0, 5, 4], militia: [3]},
  GBR: {army: [0], militia: [2]}, SUN: {army: [0, 1, 10, 13, 8], search: [12]}, ITA: {army: [0, 1], militia: [3]},
  LBY: {army: [0, 1]}, JPN: {army: [0], militia: [1]}, MAN: {army: [0, 1]}, JOC: {army: [0, 3]}, COR: {army: [0]},
  CHN: {army: [0, 4, 2]}, USA: {army: [0, 5], militia: [8]}, EGY: {army: [0, 1]}, RAJ: {army: [0], militia: [1]}
};
export function createCampaign(world) {
  const s = {version: 6, turn: 1, mage: "PRT1", owners: {}, units: {}, graves: {}, ports: {},
    intel: {}, alerted: {}, conquered: {}, fallen: {}, nextUnit: 1, history: [], ending: null};
  const districts = {};
  for (const [id, r] of Object.entries(world.regions)) {
    s.owners[id] = null;
    (districts[r.country] ??= []).push(id);
  }
  function place(kind, home, at) {
    const id = "u" + s.nextUnit++;
    s.units[id] = {id, kind, home, at};
    if (world.regions[at]) s.owners[at] = kind === "horde" ? home : HUMAN;
  }
  for (const [country, c] of Object.entries(world.countries)) {
    const ids = districts[country], seat = c.seat, degree = world.regions[seat].land.length, seed = hash(country);
    s.owners[seat] = HUMAN;
    const garrison = GARRISONS[country];
    if (garrison) { for (const [kind, list] of Object.entries(garrison)) for (const i of list) place(kind, country, ids[i]); }
    else {
      if (ids.length > 1 || (degree >= 4 && seed % 3 !== 0)) place("army", country, seat);
      if (ids.length >= 6) place("search", country, country === "ESP" ? "ESP6" : ids.at(-2));
      else if (ids.length >= 4) place("militia", country, ids.at(-1));
    }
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
  const zones = Object.fromEntries(Object.entries(world.seas || {}).map(([id, z]) => [z.name, id]));
  for (const [country, waters] of Object.entries(NAVIES)) for (const name of waters)
    if (world.countries[country] && zones[name]) place("navy", country, zones[name]);
  return s;
}
// Diplomacy orders: hold, move, or support an allied unit's hold or move into a place this unit touches directly.
// Bridges only hold. Militia never move.
export function validOrder(world, s, u, order) {
  if (!u || !order) return false;
  if (order.type === "hold") return true;
  if (u.kind === "bridge") return false;
  if (order.type === "move") return u.kind !== "militia" && neighbours(world, s, u.at, reachOf(u)).includes(order.to);
  const ally = s.units[order.unit];
  return order.type === "support" && adjacent(world, u.at).includes(order.to) && Boolean(ally) && ally.id !== u.id
    && isZombie(ally) === isZombie(u) && !hostile(world, u, ally)
    && (ally.at === order.to || (ally.kind !== "militia" && neighbours(world, s, ally.at, reachOf(ally)).includes(order.to)));
}
// The mage supports one zombie unit's hold or move into its own district or a place it touches.
// It never attacks; while it supports it neither moves nor performs a rite.
export function validMageSupport(world, s, order) {
  if (order?.type !== "support") return false;
  const ally = s.units[order.unit];
  if (!isZombie(ally) || (order.to !== s.mage && !adjacent(world, s.mage).includes(order.to))) return false;
  return ally.at === order.to || (isHorde(ally) && neighbours(world, s, ally.at).includes(order.to));
}
// Hordes without a valid order defend their own district.
export function zombieOrders(world, s, draft = {}) {
  const result = {};
  for (const u of Object.values(s.units).filter(isHorde))
    result[u.id] = validOrder(world, s, u, draft[u.id]) ? draft[u.id] : {...hold(), auto: true};
  return result;
}
// The mage walks freely through connected zombie land and bridges, and may stop on any district one step beyond.
export function mageReach(world, s) {
  const here = occupantMap(s), bridge = z => here[z]?.kind === "bridge";
  const reach = new Set(), seen = new Set([s.mage]), queue = [s.mage];
  for (const at of queue) for (const n of adjacent(world, at)) {
    if (seen.has(n)) continue;
    if (isSea(world, n)) { if (bridge(n)) { seen.add(n); queue.push(n); } continue; }
    if (n !== s.mage) reach.add(n);
    if (zombieHeld(s, n)) { seen.add(n); queue.push(n); }
  }
  return reach;
}
function distances(world, s, goals, limit) {
  const result = new Map(goals.map(id => [id, 0]));
  for (const [id, n] of result) if (n < limit) {
    for (const next of world.regions[id].land) if (!result.has(next)) result.set(next, n + 1);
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
  const occupied = occupantMap(s), humans = Object.values(s.units).filter(u => !isZombie(u));
  const orders = {}, reserved = new Set(), teams = {};
  const held = id => s.owners[id] && s.owners[id] !== HUMAN;
  const zombieNear = id => world.regions[id].land.some(held);
  const enemyNear = u => world.regions[u.at].land.some(n => occupied[n] && !isZombie(occupied[n]) && atWar(world, u.home, occupied[n].home));
  const danger = id => zombieNear(id) || Boolean(occupied[id] && !isZombie(occupied[id]) && enemyNear(occupied[id]));
  cutBridges(world, s, fronts, humans, occupied, orders, reserved);
  for (const u of humans) if (u.kind !== "navy") (teams[u.home] ??= []).push(u);
  for (const [country, team] of Object.entries(teams)) {
    const response = fronts[country];
    if (!response?.active) continue;
    const seat = world.countries[country].seat, sight = s.intel[country], proposals = [];
    const ownLand = response.tiles.filter(at => world.regions[at].country === country);
    const goals = held(seat) ? [seat] : ownLand.length ? ownLand : response.tiles;
    const front = distances(world, s, goals, 4);
    for (const u of team) {
      if (u.kind === "militia") continue;
      const near = world.regions[u.at].land;
      const toward = field => near.filter(n => !occupied[n] && field.get(n) < field.get(u.at))
        .sort((a,b) => field.get(a) - field.get(b))[0];
      if (u.kind === "search" && sight && s.turn - sight.turn <= 3) {
        const next = toward(distances(world, s, [sight.at], 4));
        if (next) proposals.push({u, to: next, score: 85, help: [], intent: "pursue"});
      }
      for (const to of near) {
        if (!response.tiles.includes(to) || (occupied[to] && !isHorde(occupied[to]))) continue;
        const help = team.filter(v => v.id !== u.id && adjacent(world, v.at).includes(to));
        const own = world.regions[to].country === country, stronghold = world.countries[world.regions[to].country].seat === to;
        if (!own && !stronghold && !danger(seat)) continue;
        if (occupied[to] && !help.length) continue;
        if (u.at === seat && danger(seat) && !help.length) continue;
        const score = (to === seat ? 100 : stronghold ? 70 : own ? 55 : 24) + (occupied[to] ? 8 : 0) + Math.min(help.length,2)*4;
        proposals.push({u, to, score, help, intent: stronghold ? "retake" : "advance"});
      }
      if (u.kind === "army" && front.get(u.at) > 1 && (u.at !== seat || !danger(seat))) {
        const next = toward(front);
        if (next) proposals.push({u, to: next, score: held(seat) ? 65 : 29, help: [], intent: "march"});
      }
    }
    proposals.sort((a,b) => b.score-a.score || a.to.localeCompare(b.to) || a.u.id.localeCompare(b.u.id));
    for (const {u, to, help, intent} of proposals) {
      if (orders[u.id] || reserved.has(to)) continue;
      const available = help.filter(v => !orders[v.id]);
      if (isHorde(occupied[to]) && !available.length) continue;
      orders[u.id] = {...move(to), intent};
      reserved.add(to);
      for (const v of available.slice(0,2)) orders[v.id] = support(u.id, to);
    }
  }
  humanWar(world, s, fronts, teams, humans, occupied, orders, reserved);
  // Idle units back a threatened neighbour that is standing still, strongholds first. Against zombies any
  // polity not at war with it helps; against an enemy army only its own camp does.
  for (const u of humans) if (!orders[u.id]) {
    const possible = (u.kind === "navy" ? [] : world.regions[u.at].land).map(n => occupied[n]).filter(v =>
      v && !isZombie(v) && orders[v.id]?.type !== "move" && !atWar(world, u.home, v.home)
      && (zombieNear(v.at) || (allied(world, u.home, v.home) && enemyNear(v))));
    possible.sort((a,b) => Number(world.countries[b.home].seat === b.at) - Number(world.countries[a.home].seat === a.at) || a.id.localeCompare(b.id));
    orders[u.id] = possible.length ? support(possible[0].id, possible[0].at) : hold();
  }
  return orders;
}

// War between humans. A polity not busy with zombies sends its armies against enemy units next door, but only
// when its own camp brings more strength than the enemy's neighbours could give the defender. The attacking side of a
// war opens offensives anywhere; the defending side only strikes enemy units standing on its own land. A capital with an
// enemy or zombie beside it keeps its garrison.
function humanWar(world, s, fronts, teams, humans, occupied, orders, reserved) {
  const held = id => s.owners[id] && s.owners[id] !== HUMAN;
  for (const [country, team] of Object.entries(teams)) {
    if (fronts[country]?.active) continue;
    const seat = world.countries[country].seat;
    for (const u of team) {
      if (orders[u.id] || u.kind !== "army") continue;
      const near = world.regions[u.at].land;
      if (u.at === seat && near.some(n => held(n) || (occupied[n] && !isZombie(occupied[n]) && atWar(world, country, occupied[n].home)))) continue;
      const targets = near.map(n => occupied[n]).filter(v => v && !isZombie(v) && atWar(world, country, v.home) && !reserved.has(v.at)
          && (attacks(world, country, v.home) || world.regions[v.at].country === country))
        .sort((a, b) => Number(world.countries[b.home].seat === b.at) - Number(world.countries[a.home].seat === a.at) || a.at.localeCompare(b.at));
      for (const v of targets) {
        const helpers = humans.filter(w => w.id !== u.id && !orders[w.id] && w.kind !== "navy" && allied(world, country, w.home)
          && adjacent(world, w.at).includes(v.at)).slice(0, 2);
        const guards = humans.filter(w => w.id !== v.id && w.kind !== "navy" && allied(world, v.home, w.home)
          && adjacent(world, w.at).includes(v.at)).length;
        if (1 + helpers.length <= 1 + guards) continue;
        orders[u.id] = {...move(v.at), intent: "war"}; reserved.add(v.at);
        for (const w of helpers) orders[w.id] = support(u.id, v.at);
        break;
      }
    }
  }
}

// Bridges come first. Navies always hunt them; land units strike a bridge once their country is mobilized or
// zombies hold part of their own shore on that bridge's zone. A strike goes ahead only with at least one
// supporter, from any nation. A navy with no bridge beside it sails toward the nearest bridge within three zones.
function cutBridges(world, s, fronts, humans, occupied, orders, reserved) {
  const bridges = Object.values(s.units).filter(u => u.kind === "bridge").sort((a,b) => a.at.localeCompare(b.at));
  if (!bridges.length) return;
  const eligible = (u, z) => u.kind === "navy" || fronts[u.home]?.active
    || world.seas[z].coast.some(n => world.regions[n].country === u.home && zombieHeld(s, n));
  for (const b of bridges) {
    const near = humans.filter(u => !orders[u.id] && adjacent(world, u.at).includes(b.at) && eligible(u, b.at));
    const strikers = near.filter(u => u.kind !== "militia").sort((a,c) => Number(c.kind === "navy") - Number(a.kind === "navy") || a.id.localeCompare(c.id, "en", {numeric: true}));
    if (!strikers.length || near.length < 2) continue;
    const lead = strikers[0];
    orders[lead.id] = {...move(b.at), intent: "cut"}; reserved.add(b.at);
    for (const v of near.filter(v => v.id !== lead.id).slice(0, 2)) orders[v.id] = support(lead.id, b.at);
  }
  const targets = new Set(bridges.map(b => b.at));
  for (const u of humans) if (u.kind === "navy" && !orders[u.id]) {
    const dist = new Map([[u.at, 0]]), from = new Map();
    let goal = null;
    for (const [z, d] of dist) {
      if (targets.has(z)) { goal = z; break; }
      if (d < 3) for (const n of world.seas[z].sea) if (!dist.has(n)) { dist.set(n, d + 1); from.set(n, z); }
    }
    if (!goal || dist.get(goal) < 2) continue;
    let step = goal;
    while (from.get(step) !== u.at) step = from.get(step);
    if (!occupied[step] && !reserved.has(step)) { orders[u.id] = {...move(step), intent: "hunt"}; reserved.add(step); }
  }
}

// Diplomacy adjudication against one turn-start snapshot. A unit has strength 1 plus each valid support.
// An enemy move into a supporter cuts its support, except a move from the district the support is aimed at.
// The unique strongest entrant takes a district if it beats the defence; ties stop everyone; same-side units never dislodge each other.
// A dislodged unit retreats to a safe empty neighbour or disbands.
// A crossing whose every bridge path loses a bridge this turn stays at home; judging repeats until settled.
export function adjudicate(world, s, submitted) {
  const orders = {...submitted}, stranded = [];
  for (;;) {
    const result = judge(world, s, orders);
    const broken = new Set(result.moves.filter(m => s.units[m.id].kind === "bridge").map(m => m.from));
    let changed = false;
    if (broken.size) for (const [id, o] of Object.entries(result.orders)) {
      const u = s.units[id];
      if (o.type !== "move" || !isHorde(u) || !crossing(world, u.at, o.to)) continue;
      const chain = bridgeChain(world, s, u.at, broken);
      const ok = [...chain].some(z => world.seas[z].coast.includes(o.to) || world.seas[z].sea.includes(o.to));
      if (!ok) { orders[id] = hold(); stranded.push({id, from: u.at, to: o.to}); changed = true; }
    }
    if (!changed) return {...result, stranded, bounced: result.bounced.concat(stranded)};
  }
}
function judge(world, s, submitted) {
  const units = Object.values(s.units), here = occupantMap(s), orders = {}, strength = {}, incoming = {};
  const disputed = new Set(), cuts = [];
  for (const u of units) {
    const order = validOrder(world,s,u,submitted[u.id]) ? submitted[u.id] : hold();
    orders[u.id] = order; strength[u.id] = 1;
    if (order.type === "move") (incoming[order.to] ??= []).push(u);
  }
  for (const u of units) {
    const o = orders[u.id];
    if (o.type !== "support") continue;
    if ((incoming[u.at] || []).some(v => hostile(world, v, u) && v.at !== o.to)) { cuts.push(u.id); continue; }
    const ally = s.units[o.unit], aim = orders[ally.id];
    if ((aim.type === "move" ? aim.to : ally.at) === o.to) strength[ally.id]++;
  }
  const mage = submitted.mage;
  if (validMageSupport(world, s, mage)) {
    if ((incoming[s.mage] || []).some(v => !isZombie(v) && v.at !== mage.to)) cuts.push("mage");
    else {
      const ally = s.units[mage.unit], aim = orders[ally.id];
      if ((aim.type === "move" ? aim.to : ally.at) === mage.to) strength[ally.id]++;
    }
  }
  const winners = new Set();
  for (const [to, attackers] of Object.entries(incoming)) {
    attackers.sort((a,b) => strength[b.id] - strength[a.id] || a.id.localeCompare(b.id, "en", {numeric: true}));
    if (attackers.length === 1 || strength[attackers[0].id] > strength[attackers[1].id]) winners.add(attackers[0].id);
    else disputed.add(to);
  }
  let revised = true;
  while (revised) {
    revised = false;
    for (const id of winners) {
      const u = s.units[id], defender = here[orders[id].to];
      if (!defender) continue;
      const d = orders[defender.id], opposed = d.type === "move" && d.to === u.at;
      if (!opposed && winners.has(defender.id)) continue;
      const defense = d.type === "move" && !opposed ? 1 : strength[defender.id];
      if (!hostile(world, u, defender) || strength[id] <= defense) { winners.delete(id); revised = true; }
    }
  }
  const moves = [], dislodged = new Set(), routed = [];
  // A land unit striking a bridge destroys it without going to sea.
  const strike = id => !isZombie(s.units[id]) && s.units[id].kind !== "navy" && isSea(world, orders[id].to);
  for (const id of winners) {
    const u = s.units[id], to = orders[id].to, defender = here[to];
    if (!strike(id)) moves.push({id, from:u.at, to, type:"move"});
    if (defender && !winners.has(defender.id)) { dislodged.add(defender.id); routed.push({u:defender, attacker:u}); }
  }
  const filled = new Set(units.filter(u => (!winners.has(u.id) || strike(u.id)) && !dislodged.has(u.id)).map(u => u.at));
  for (const m of moves) filled.add(m.to);
  const retreats = [], landings = new Map();
  for (const {u,attacker} of routed) {
    const safe = n => u.kind === "navy" || (isHorde(u) ? s.owners[n] !== HUMAN : world.regions[n].country === u.home && (!s.owners[n] || s.owners[n] === HUMAN));
    const ways = u.kind === "navy" ? world.seas[u.at].sea : world.regions[u.at]?.land || [];
    const choices = ways.filter(n => !filled.has(n) && !disputed.has(n) && n !== attacker.at && safe(n));
    const rank = n => Number(n === u.home || n === world.countries[u.home]?.seat)*3 + Number(Boolean(s.owners[n]));
    choices.sort((a,b) => rank(b)-rank(a) || a.localeCompare(b));
    const to = u.kind === "militia" || u.kind === "bridge" ? null : choices[0] || null;
    if (to) landings.set(to, (landings.get(to)||0)+1);
    retreats.push({id:u.id, from:u.at, to, type:"retreat"});
  }
  for (const r of retreats) if (!r.to || landings.get(r.to)>1) { r.type = "disband"; r.to = null; }
  const battles = [], bounced = [];
  for (const [to,attackers] of Object.entries(incoming)) {
    const occupant = here[to], leader = attackers[0], second = attackers[1];
    for (const u of attackers) if (!winners.has(u.id)) bounced.push({id:u.id, from:u.at, to});
    if (!occupant && !second) continue;
    let defense = 0;
    if (occupant && !winners.has(occupant.id)) {
      const order=orders[occupant.id];
      defense=order.type === "move" && order.to !== leader.at ? 1 : strength[occupant.id];
    }
    battles.push({at:to,attack:strength[leader.id],defense:Math.max(defense,second ? strength[second.id] : 0),
      attacker:leader.id,winner:attackers.find(u => winners.has(u.id))?.id || null});
  }
  return {moves:[...moves,...retreats], battles, cuts, bounced, orders, strength};
}

function recordIntel(world,s,awakened) {
  for (const u of Object.values(s.units)) if (!isZombie(u)) {
    const near=adjacent(world,u.at);
    if (u.at===s.mage || near.includes(s.mage)) s.intel[u.home]={at:s.mage,turn:s.turn,source:"sighting"};
    else if (awakened && s.intel[u.home]?.turn!==s.turn && (near.includes(awakened)||world.regions[awakened]?.country===u.home)) {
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
  const survivors = new Set(Object.values(s.units).filter(u=>!isZombie(u)).map(u=>u.home));
  for (const m of combat.moves) if (m.type==="disband") {
    const u=before.units[m.id];
    if (!isZombie(u) && !survivors.has(u.home) && !s.fallen[u.home]) {
      s.fallen[u.home]={field:m.from,deployed:false};
      events.push({type:"converted",country:u.home,at:m.from});
    }
  }
  const occupied=occupantMap(s);
  for (const [country,force] of Object.entries(s.fallen)) {
    if (force.deployed) continue;
    const held=id=>s.owners[id] && s.owners[id]!==HUMAN;
    const near=new Set([force.field]), seat=world.countries[country].seat;
    let at=null;
    for (const place of near) {
      if (held(place)&&!occupied[place]) {at=place;break;}
      for (const n of world.regions[place].land) if (held(n)) near.add(n);
    }
    if (!at && held(seat) && !occupied[seat]) at=seat;
    if (!at) continue;
    const id="u"+s.nextUnit++, horde={id,kind:"horde",home:"fallen:"+country,at};
    s.units[id]=horde;occupied[at]=horde;force.deployed=true;
    events.push({type:"muster",country,at,id});
  }
}
// A stronghold zombies take becomes a sleeping grave; humans retaking it make it a stronghold again.
function turnSeats(world,before,s,events,awakened) {
  for (const c of Object.values(world.countries)) {
    const at=c.seat;
    if (at===awakened) continue;
    if (zombieHeld(s,at) && !zombieHeld(before,at) && !s.graves[at]) {s.graves[at]={};events.push({type:"grave-made",at});}
    else if (s.owners[at]===HUMAN && before.owners[at]!==HUMAN && s.graves[at]) {delete s.graves[at];events.push({type:"seat-restored",at});}
  }
}
export function resolveTurn(world,before,draft={},mageTo=null) {
  if (before.ending) return {state:before,events:[],combat:{moves:[],battles:[],cuts:[],bounced:[],stranded:[],orders:{}},changes:[]};
  const s=structuredClone(before), events=[];
  const priorFronts=humanFronts(world,before);
  // One mage action a turn: a valid support keeps the mage in place and forgoes the rite.
  const mageSupport=validMageSupport(world,before,draft.mage)?draft.mage:null;
  if (mageSupport) mageTo=null;
  const combat=adjudicate(world,before,{...humanOrders(world,before,priorFronts),...zombieOrders(world,before,draft),...(mageSupport?{mage:mageSupport}:{})});
  for (const m of combat.moves) {
    const u=s.units[m.id];
    if (m.type==="disband") {events.push({type:u.kind==="bridge"?"bridge-lost":"disband",at:m.from,id:m.id,kind:u.kind});delete s.units[m.id];continue;}
    u.at=m.to;
    if (m.type==="retreat") events.push({type:"retreat",from:m.from,at:m.to});
    // A horde entering a sea zone lays itself down as a bridge.
    if (isSea(world,m.to)) { if (isHorde(u)) {u.kind="bridge";events.push({type:"bridge",from:m.from,at:m.to,id:m.id});} continue; }
    if (!isZombie(u)) s.owners[m.to]=HUMAN;
    else if (!s.owners[m.to]||s.owners[m.to]===HUMAN) s.owners[m.to]=u.home;
    if (isHorde(u) && crossing(world,m.from,m.to)) events.push({type:"cross",from:m.from,at:m.to});
  }
  for (const m of combat.stranded) events.push({type:"stranded",from:m.from,at:m.to});
  if (mageReach(world,before).has(mageTo)) {
    events.push({type:"mage",from:s.mage,at:mageTo});s.mage=mageTo;
  }
  const occupied=occupantMap(s),guard=occupied[s.mage];
  let awakened=null;
  if (guard && !isZombie(guard)) {s.ending="caught";events.push({type:"caught",at:s.mage});}
  else if (!mageSupport) awakened=raiseFromCemeteries(before,s,occupied,events);
  recordIntel(world,s,awakened);convertDefeated(world,before,s,combat,events);updateCountries(world,s,events);
  turnSeats(world,before,s,events,awakened);
  // Once mobilized, a country stands down only when its own land and land borders are clear.
  const nextFronts = humanFronts(world,s);
  const survivingCountries = new Set(Object.values(s.units).filter(u => !isZombie(u)).map(u => u.home));
  s.alerted = {};
  for (const [country, front] of Object.entries(nextFronts)) {
    if (!survivingCountries.has(country) || !(front.active || priorFronts[country]?.active)) continue;
    s.alerted[country] = true;
    if (!priorFronts[country]?.active) events.push({type:"alert",country,at:world.countries[country].seat});
  }
  if (!s.ending && Object.keys(s.conquered).length===Object.keys(world.countries).length) {s.ending="won";events.push({type:"won",at:s.mage});}
  const prior=occupantMap(before);
  for (const battle of combat.battles) {
    const attacker=before.units[battle.attacker],defender=prior[battle.at];
    if (isZombie(attacker)||isZombie(defender)) events.push({type:battle.winner?"advance":"blocked",at:battle.at,attack:battle.attack,defense:battle.defense});
    else if (defender && atWar(world,attacker.home,defender.home)) events.push({type:battle.winner?"invade":"repelled",at:battle.at,attacker:attacker.home,defender:defender.home,attack:battle.attack,defense:battle.defense});
  }
  const changes=Object.keys(s.owners).filter(id=>s.owners[id]!==before.owners[id]);
  for (const m of combat.moves) if (m.type==="move" && isHorde(before.units[m.id]) && changes.includes(m.to) && !events.some(e=>e.at===m.to)) events.push({type:"spread",at:m.to});
  if (!events.length) events.push({type:"quiet",at:s.mage});
  s.history.unshift({turn:s.turn,events});s.history.length=Math.min(s.history.length,24);s.turn++;
  return {state:s,events,combat,changes};
}
