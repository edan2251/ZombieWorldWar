import {HUMAN, zombieHeld, raiseFromCemeteries} from "./campaign-ritual.mjs?v=2";
export {HUMAN, zombieHeld};
export const isHorde = unit => unit?.kind === "horde";
export const occupantMap = state => Object.fromEntries(Object.values(state.units).map(unit => [unit.at, unit]));
const hold = () => ({type: "hold"});
const move = to => ({type: "move", to});
const support = to => ({type: "support", to});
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
  const sails = who === "mage" ? region.sea : region.sea.filter(n => state.ports[id] || state.ports[n]);
  return region.land.concat(sails);
}
export function createCampaign(world) {
  const s = {version: 2, turn: 1, mage: "PRT1", owners: {}, units: {}, graves: {}, ports: {},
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
  s.graves.PRT1.awakened = true;
  place("horde", "PRT1", "PRT1");
  s.ports.PRT1 = true;
  return s;
}
// One unit adds 1 to exactly one place: its own district (hold), a neighbouring district it enters (move),
// or a neighbouring district held by an allied unit (support). Allied land without a unit is entered, not supported.
export function validOrder(world, s, u, order) {
  if (!u || !order) return false;
  if (order.type === "hold") return true;
  if (!neighbours(world, s, u.at).includes(order.to)) return false;
  const there = Object.values(s.units).find(v => v.at === order.to);
  const ally = Boolean(there) && isHorde(there) === isHorde(u);
  if (order.type === "move") return u.kind !== "militia" && !ally;
  return order.type === "support" && ally;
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
  const occupied = occupantMap(s), humans = Object.values(s.units).filter(u => !isHorde(u));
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
        if (occupied[to] && !help.length) continue;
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
      if (isHorde(occupied[to]) && !available.length) continue;
      orders[u.id] = {...move(to), intent};
      reserved.add(to);
      for (const v of available.slice(0,2)) orders[v.id] = {...move(to), intent: "assist"};
    }
  }
  // A supporter leaves its own district at 0, so only units off a stronghold lend strength to a threatened one.
  const seats = new Set(Object.values(world.countries).map(c => c.seat));
  for (const u of humans) if (!orders[u.id]) {
    const possible = seats.has(u.at) ? [] : neighbours(world,s,u.at).map(n => occupied[n]).filter(v =>
      v && !isHorde(v) && seats.has(v.at) && orders[v.id]?.type !== "move" && danger(v.at));
    possible.sort((a,b) => a.id.localeCompare(b.id));
    orders[u.id] = possible.length ? support(possible[0].at) : hold();
  }
  return orders;
}

// Every order is counted where its arrow points; the side with more strength takes the district.
// A tie keeps the side already there; on unclaimed land a tie stops both sides.
// When a side wins with several arrows, the first-ordered of them enters and the rest stay where they are.
export function adjudicate(world, s, submitted) {
  const units = Object.values(s.units), here = occupantMap(s), orders = {}, power = {}, movers = {};
  const rank = new Map(Object.keys(submitted).map((id, i) => [id, i]));
  const first = (a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity) || a.id.localeCompare(b.id, "en", {numeric: true});
  const holder = at => here[at] ? side(here[at]) : s.owners[at] === HUMAN ? "human" : s.owners[at] ? "zombie" : null;
  for (const u of units) {
    const o = validOrder(world, s, u, submitted[u.id]) ? submitted[u.id] : hold();
    const at = o.type === "hold" ? u.at : o.to;
    orders[u.id] = o;
    (power[at] ??= {zombie: 0, human: 0})[side(u)]++;
    if (o.type === "move") (movers[at] ??= []).push(u);
  }
  const result = {}, entering = {}, standoffs = new Set();
  for (const [at, p] of Object.entries(power)) {
    const d = holder(at), other = d === "zombie" ? "human" : "zombie";
    const team = d ? (p[other] > p[d] ? other : d) : p.zombie > p.human ? "zombie" : p.human > p.zombie ? "human" : null;
    result[at] = team;
    if (!team) { standoffs.add(at); continue; }
    const lead = (movers[at] || []).filter(u => side(u) === team).sort(first)[0];
    if (lead) entering[at] = lead;
  }
  // Two enemy columns that would pass each other on one border collide instead; the larger total goes through.
  for (const [b, u] of Object.entries(entering)) {
    const a = u.at, v = entering[a];
    if (!v || v.at !== b || side(v) === side(u) || a > b) continue;
    const pu = power[b][side(u)], pv = power[a][side(v)];
    if (pu >= pv) { delete entering[a]; result[a] = holder(a); }
    if (pv >= pu) { delete entering[b]; result[b] = holder(b); }
  }
  const moves = [], dislodged = [], moved = new Set(Object.values(entering).map(u => u.id));
  for (const [to, u] of Object.entries(entering)) moves.push({id: u.id, from: u.at, to, type: "move"});
  for (const u of units) if (!moved.has(u.id) && result[u.at] && result[u.at] !== side(u)) dislodged.push(u);
  const lost = new Set(dislodged.map(u => u.id));
  const filled = new Set(units.filter(u => !moved.has(u.id) && !lost.has(u.id)).map(u => u.at));
  for (const m of moves) filled.add(m.to);
  const retreats = [], landings = new Map();
  for (const u of dislodged) {
    const attacker = entering[u.at];
    const safe = n => isHorde(u) ? s.owners[n] !== HUMAN : world.regions[n].country === u.home && (!s.owners[n] || s.owners[n] === HUMAN);
    const choices = neighbours(world,s,u.at).filter(n => !filled.has(n) && !standoffs.has(n) && n !== attacker?.at && safe(n));
    const score = n => Number(n === u.home || n === world.countries[u.home]?.seat)*3 + Number(Boolean(s.owners[n]));
    choices.sort((a,b) => score(b)-score(a) || a.localeCompare(b));
    const to = u.kind === "militia" ? null : choices[0] || null;
    if (to) landings.set(to, (landings.get(to)||0)+1);
    retreats.push({id:u.id, from:u.at, to, type:"retreat"});
  }
  for (const r of retreats) if (!r.to || landings.get(r.to)>1) { r.type = "disband"; r.to = null; }
  const battles = [], bounced = [], assists = [];
  for (const [at, list] of Object.entries(movers)) {
    const p = power[at], d = holder(at);
    const attackers = d ? list.filter(u => side(u) !== d) : list.filter(u => side(u) === "zombie").length ? list.filter(u => side(u) === "zombie") : list;
    const team = attackers.length ? side(attackers[0]) : null, rival = team === "zombie" ? "human" : "zombie";
    if (team && (d || p[rival])) battles.push({at, attack: p[team], defense: p[rival], attacker: attackers.sort(first)[0].id, winner: entering[at] && side(entering[at]) === team ? entering[at].id : null});
    for (const u of list) if (!moved.has(u.id)) (result[at] === side(u) ? assists : bounced).push({id: u.id, from: u.at, to: at});
  }
  return {moves:[...moves,...retreats], battles, orders, bounced, assists};
}

export function graveLinks(world,s) {
  const groups=[],seen=new Set();
  const live=id => Boolean(s.graves[id]?.awakened);
  const held=id => zombieHeld(s,id);
  for (const id of Object.keys(s.graves)) {
    if (seen.has(id) || !live(id) || !held(id)) continue;
    const area = new Set([id]), roots=[];
    for (const at of area) {
      seen.add(at);
      if (live(at)) roots.push(at);
      for (const n of world.regions[at].land) if (held(n)) area.add(n);
    }
    if (roots.length>=2) groups.push(roots.sort());
  }
  return groups;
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
  const occupied=occupantMap(s);
  for (const [country,force] of Object.entries(s.fallen)) {
    if (force.deployed) continue;
    const held=id=>s.owners[id] && s.owners[id]!==HUMAN;
    const near=new Set([force.field]), seat=world.countries[country].seat;
    let at=null;
    for (const place of near) {
      if (held(place)&&!occupied[place]) {at=place;break;}
      for (const n of neighbours(world,s,place)) if (held(n)) near.add(n);
    }
    if (!at && held(seat) && !occupied[seat]) at=seat;
    if (!at) continue;
    const id="u"+s.nextUnit++, horde={id,kind:"horde",home:"fallen:"+country,at};
    s.units[id]=horde;occupied[at]=horde;force.deployed=true;
    events.push({type:"muster",country,at,id});
  }
}
export function resolveTurn(world,before,draft={},mageTo=null) {
  if (before.ending) return {state:before,events:[],combat:{moves:[],battles:[],orders:{},bounced:[],assists:[]},changes:[]};
  const s=structuredClone(before), events=[];
  const priorFronts=humanFronts(world,before);
  const combat=adjudicate(world,before,{...humanOrders(world,before,priorFronts),...zombieOrders(world,before,draft)});
  for (const m of combat.moves) {
    const u=s.units[m.id];
    if (m.type==="disband") {events.push({type:"disband",at:m.from,id:m.id,kind:u.kind});delete s.units[m.id];continue;}
    u.at=m.to;
    if (!isHorde(u)) s.owners[m.to]=HUMAN;
    else if (!s.owners[m.to]||s.owners[m.to]===HUMAN) s.owners[m.to]=u.home;
    if (m.type==="retreat") events.push({type:"retreat",from:m.from,at:m.to});
  }
  if (mageReach(world,before).has(mageTo)) {
    events.push({type:"mage",from:s.mage,at:mageTo});s.mage=mageTo;
  }
  if (world.regions[s.mage].sea.length) s.ports[s.mage]=true;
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
  const oldGroups=graveLinks(world,before), nextGroups=graveLinks(world,s);
  const linked=(groups,a,b)=>groups.some(list=>list.includes(a)&&list.includes(b));
  for (const group of nextGroups) if (group.some((a,i)=>group.slice(i+1).some(b=>!linked(oldGroups,a,b)))) events.push({type:"link",at:group[0],sources:group});
  for (const group of oldGroups) if (group.some((a,i)=>group.slice(i+1).some(b=>!linked(nextGroups,a,b)))) events.push({type:"break",at:group[0]});
  if (!s.ending && Object.keys(s.conquered).length===Object.keys(world.countries).length) {s.ending="won";events.push({type:"won",at:s.mage});}
  const prior=occupantMap(before);
  for (const battle of combat.battles) if (isHorde(before.units[battle.attacker])||isHorde(prior[battle.at])) {
    events.push({type:battle.winner?"advance":"blocked",at:battle.at,attack:battle.attack,defense:battle.defense});
  }
  const changes=Object.keys(s.owners).filter(id=>s.owners[id]!==before.owners[id]);
  for (const m of combat.moves) if (m.type==="move" && isHorde(before.units[m.id]) && changes.includes(m.to) && !events.some(e=>e.at===m.to)) events.push({type:"spread",at:m.to});
  if (!events.length) events.push({type:"quiet",at:s.mage});
  s.history.unshift({turn:s.turn,events});s.history.length=Math.min(s.history.length,24);s.turn++;
  return {state:s,events,combat,changes};
}
