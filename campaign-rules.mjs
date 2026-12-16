import {HUMAN, zombieHeld, raiseFromCemeteries} from "./campaign-ritual.mjs?v=47";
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
// Historical belligerents define who may share a defence. Nobody plans an invasion.
const side = (world, tag, c) => tag === c || tag === campOf(world, c);
export const attacks = (world, a, b) => a !== b && (world.wars || []).some(([x, y]) => side(world, x, a) && side(world, y, b));
export const atWar = (world, a, b) => attacks(world, a, b) || attacks(world, b, a);
// Same polity, or the same fighting camp. Neutrals stand only with themselves.
export const allied = (world, a, b) => a === b || (campOf(world, a) === campOf(world, b) && campOf(world, a) !== "neutral");
// Alliances remain historical context, never targets. Former enemies do not
// donate cross-border supports. Other neighbours can help against local infection.
export const hostile = (world, u, v) => isZombie(u) !== isZombie(v);
const cooperate = (world,a,b) => allied(world,a,b) || !atWar(world,a,b);
// Turns are seasons from the autumn of 1939.
export const SEASONS = ["가을", "겨울", "봄", "여름"];
// The first winter still belongs to 1939. Only the calendar advances in
// four-turn intervals. Rituals, alerts and orders continue to count turns.
export const TURNS_PER_SEASON = 4;
export const seasonIndex = turn => Math.floor((Math.max(1, turn) - 1) / TURNS_PER_SEASON);
export const seasonOf = turn => {
  const i = seasonIndex(turn);
  return {year: 1939 + Math.floor((i + 2) / 4), season: SEASONS[i % 4]};
};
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
export function bridgeChain(world, s, from, broken = new Set(), here=occupantMap(s)) {
  const bridged = z => here[z]?.kind === "bridge" && !broken.has(z);
  const chain = new Set((world.regions[from]?.coast || []).filter(bridged));
  for (const z of chain) for (const n of world.seas[z].sea) if (bridged(n)) chain.add(n);
  return chain;
}
// Where a unit may move. who: "horde" walks, lays a bridge in a coastal zone or crosses a bridge chain to
// any coast or open zone beside it; "human" walks and may strike a bridge in a coastal zone; "navy" sails.
export function neighbours(world, state, id, who = "horde", here=occupantMap(state)) {
  if (isSea(world, id)) return who === "navy" ? world.seas[id].sea : [];
  const region = world.regions[id];
  if (!region) return [];
  if (who === "navy") return [];
  if (who === "human") return region.land.concat((region.coast || []).filter(z => here[z]?.kind === "bridge"));
  const open = z => here[z]?.kind !== "bridge";
  const result = new Set(region.land.concat((region.coast || []).filter(open)));
  for (const z of bridgeChain(world, state, id,undefined,here)) {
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
  CHN: {army: [0, 4, 2]}, USA: {army: [0, 5], militia: [7]}, BWI: {army: [3], militia: [4]}, EGY: {army: [0, 1]}, RAJ: {army: [0], militia: [1]}
};
export const OPENINGS = [
  {id:"PRT1",theme:"항구",path:"에보라 의식 - 리스본 기습",rite:"PRT2",target:"PRT0"},
  {id:"ESP5",theme:"국경",path:"오비에도와 보르도 갈림길",rite:"ESP2",target:"ESP0"},
  {id:"SWE1",theme:"해협",path:"트론헤임 의식 - 오슬로 포위",rite:"NOR1",target:"NOR0"},
  {id:"CHN1",theme:"내륙",path:"쿤밍 의식 - 충칭 방어선",rite:"CHN3",target:"CHN0"},
  {id:"RHO1",theme:"교차로",path:"세 묘지로 이어진 길",rite:"MOZ1",target:"RHO0"},
  {id:"USA3",theme:"만 연안",path:"몬테레이 의식 - 덴버 진출",rite:"MEX1",target:"USA0"}
];
export const openingFor=id=>OPENINGS.find(o=>o.id===id)||OPENINGS[0];
export const strengthProfile=setting=>setting==="hard"?"hard":"normal";
export function createCampaign(world,origin="PRT1",difficulty="normal") {
  const start=openingFor(origin).id;
  const s = {version: 6, turn: 1, origin:start, difficulty:strengthProfile(difficulty), mage:start, owners: {}, units: {}, graves: {}, ports: {},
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
    // The board folds adjacent districts into one. Keep the scenario's original
    // order of battle and burial sites, independent of the number of drawn cells.
    if (c.stations) {
      for (const [kind,at] of c.stations) place(kind,country,at);
      for (const id of c.tombs) s.graves[id]={};
      continue;
    }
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
  // Only the chosen grave has awakened.
  if(!s.graves[start]||s.owners[start]||occupantMap(s)[start]) throw Error("Invalid cemetery: "+start);
  delete s.graves[start];
  place("horde", start, start);
  const zones = Object.fromEntries(Object.entries(world.seas || {}).map(([id, z]) => [z.name, id]));
  for (const [country, waters] of Object.entries(NAVIES)) for (const name of waters)
    if (world.countries[country] && zones[name]) place("navy", country, zones[name]);
  return s;
}
// Upgrade only stranded pre-change garrisons. Never displace the player, a
// foreign unit, or the mage. An army whose mainland has fallen has to evacuate
// under the normal no-retreat rule at resolution, never during a save read.
export function mainlandGarrisons(world,s,combat=null){
  const units=occupantMap(s);
  for(const [from,to,kind] of [["BWI0","BWI3","army"],["USA8","USA7","militia"]]){
    const u=units[from],r=world.regions[to];
    if(!u||u.kind!==kind||!r||u.home!==r.country||world.regions[from].land.length)continue;
    const choices=[to,...Object.keys(world.regions).filter(n=>n!==to&&world.regions[n].country===u.home&&world.regions[n].land.length)];
    const safe=choices.filter(n=>!zombieHeld(s,n)&&!units[n]);
    const post=safe.find(n=>n!==s.mage);
    if(post){
      u.at=post;s.owners[post]=HUMAN;
      if(combat)combat.moves.push({id:u.id,type:"retreat",from,to:post});
    }else if(combat&&!safe.length&&choices.every(n=>zombieHeld(s,n)||units[n]?.home===u.home)){
      combat.moves.push({id:u.id,type:"disband",from,to:null});
      delete s.units[u.id];
    }
  }
}

// Diplomacy orders: hold, move, or support an allied unit's hold or move into a place this unit touches directly.
// Bridges only hold. Militia never move.
export function validOrder(world, s, u, order, here) {
  if (!u || !order) return false;
  if (order.type === "hold") return true;
  if (u.kind === "bridge") return false;
  if (order.type === "move") return u.kind !== "militia" && neighbours(world, s, u.at, reachOf(u),here).includes(order.to);
  const ally = s.units[order.unit];
  return order.type === "support" && adjacent(world, u.at).includes(order.to) && Boolean(ally) && ally.id !== u.id
    && isZombie(ally) === isZombie(u) && (isZombie(u) || cooperate(world,u.home,ally.home))
    && (ally.at === order.to || (ally.kind !== "militia" && neighbours(world, s, ally.at, reachOf(ally),here).includes(order.to)));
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
  const result = {},here=occupantMap(s);
  for (const u of Object.values(s.units).filter(isHorde))
    result[u.id] = validOrder(world, s, u, draft[u.id],here) ? draft[u.id] : {...hold(), auto: true};
  return result;
}
// The mage walks freely through connected zombie land and bridges, and may stop on any district one step beyond.
export function mageReach(world, s, broken=new Set()) {
  const here = occupantMap(s), bridge = z => here[z]?.kind === "bridge" && !broken.has(z);
  const reach = new Set(), seen = new Set([s.mage]), queue = [s.mage];
  for (const at of queue) for (const n of adjacent(world, at)) {
    if (seen.has(n)) continue;
    if (isSea(world, n)) { if (bridge(n)) { seen.add(n); queue.push(n); } continue; }
    if (n !== s.mage) reach.add(n);
    if (zombieHeld(s, n)) { seen.add(n); queue.push(n); }
  }
  return reach;
}
// All orders use the same initial network minus bridges destroyed this season.
// New bridges cannot be traversed until next turn. A failed walk is not a wait.
export function mageStep(world,s,combat,to){
  if(!to||!mageReach(world,s).has(to))return {at:s.mage};
  const broken=new Set(combat.moves.filter(m=>s.units[m.id]?.kind==="bridge"&&m.type==="disband").map(m=>m.from));
  return broken.size&&!mageReach(world,s,broken).has(to)?{at:s.mage,blocked:to}:{at:to};
}
function distances(world, s, goals, limit) {
  const result = new Map(goals.map(id => [id, 0]));
  for (const [id, n] of result) if (n < limit) {
    for (const next of world.regions[id].land) if (!result.has(next)) result.set(next, n + 1);
  }
  return result;
}
export const COUNTERATTACK_AT = 5;
export const mobilization = s => s.difficulty==="hard"?3:COUNTERATTACK_AT;
export const lastStand = (world,s) => Object.keys(s.conquered).length*2 >= Object.keys(world.countries).length;
export const watchful = s => Object.values(s.owners).filter(owner=>owner&&owner!==HUMAN).length>=12;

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
    const seat=world.countries[country].seat;
    const distress=state.incidents?.[country];
    front.active = front.tiles.length >= mobilization(state) || Boolean(state.alerted?.[country])
      || zombieHeld(state,seat) || Boolean(distress && state.turn-distress.turn<=1 && front.tiles.some(at=>
        at===distress.at || world.regions[distress.at]?.land.includes(at)));
  }
  return fronts;
}

// Each commander plans from the turn-start board. Quiet fronts can hold and give defensive support.
export function humanOrders(world, s, fronts = humanFronts(world,s)) {
  const occupied = occupantMap(s), humans = Object.values(s.units).filter(u => !isZombie(u));
  const orders = {}, reserved = new Set(), teams = {};
  const held = id => s.owners[id] && s.owners[id] !== HUMAN;
  const zombieNear = id => world.regions[id].land.some(held);
  const danger = zombieNear, hard=s.difficulty==="hard", watch=watchful(s), closing=lastStand(world,s);
  // A visibly held position that tied twice in a row is not an assault
  // target this turn. Retask the attackers, including bridge strikers.
  const heldTwice=(s.history||[]).slice(0,2).map(h=>new Set(h.events.filter(e=>
    e.type==="blocked"&&e.outcome==="held"&&e.tied).map(e=>e.at)));
  const stalled=to=>heldTwice.length===2&&heldTwice.every(places=>places.has(to));
  cutBridges(world, s, fronts, humans, occupied, orders, reserved, stalled);
  for (const u of humans) if (u.kind !== "navy") (teams[u.home] ??= []).push(u);
  for (const [country, team] of Object.entries(teams)) {
    const response = fronts[country];
    if (!response || s.conquered?.[country]) continue;
    const seat = world.countries[country].seat, sight = s.intel[country], proposals = [];
    const ownLand = response.tiles.filter(at => world.regions[at].country === country);
    // After half the world falls, only a capital in direct contact can
    // authorize an early, supported local counterattack. No free units.
    const localSurge=closing && response.tiles.length>=3 && danger(seat);
    const goals = held(seat) ? [seat] : ownLand.length ? ownLand : response.tiles;
    const front = distances(world, s, goals, 2);
    for (const u of team) {
      if (u.kind === "militia") continue;
      const near = world.regions[u.at].land;
      const toward = field => near.filter(n => !occupied[n] && field.get(n) < field.get(u.at)
          && (held(n) || field.get(n)===1 && (world.regions[n].country===country || s.owners[n]!==HUMAN)))
        .sort((a,b) => field.get(a) - field.get(b))[0];
      if (u.kind === "search" && sight && (response.active || sight.source==="ritual") && s.turn - sight.turn <= 3 && world.regions[sight.at]) {
        const next = toward(distances(world,s,[sight.at],2));
        if (next) proposals.push({u, to: next, score: 85, help: [], intent: "pursue"});
      }
      if(!response.active&&!localSurge)continue;
      if(!hard && !held(seat) && response.tiles.length<COUNTERATTACK_AT &&
         world.regions[seat].land.filter(n=>isHorde(occupied[n])).length>=2 &&
         (u.at===seat || near.includes(seat)))continue;
      for (const to of near) {
        if (stalled(to)||!response.tiles.includes(to) || (occupied[to] && !isHorde(occupied[to]))) continue;
        const help = team.filter(v => v.id !== u.id && adjacent(world, v.at).includes(to));
        const own = world.regions[to].country === country, stronghold = world.countries[world.regions[to].country].seat === to;
        if (!own && !stronghold && !danger(seat)) continue;
        if (occupied[to] && !help.length) continue;
        if (!own && !stronghold && !near.some(n=>n===seat) && !world.regions[seat].land.includes(to))continue;
        if (u.at === seat && danger(seat) && !help.length) continue;
        if(localSurge&&!response.active&&(!help.length||!own))continue;
        const choke=hard && world.regions[to].land.some(n=>n===seat||world.regions[n].land.length>=6 && held(n));
        const score = (to === seat ? 120 : stronghold ? 70 : own ? 55 : 24) + (occupied[to] ? 8 : 0)
          + Math.min(help.length,2)*4 + (choke?15:0) + (hard && !occupied[to]?12:0);
        proposals.push({u, to, score, help, intent: stronghold ? "retake" : "advance"});
      }
      if (response.active && u.kind === "army" && front.get(u.at)===2 && u.at!==seat && !held(seat)) {
        const next = toward(front);
        if (next) proposals.push({u, to: next, score: held(seat) ? 65 : 29, help: [], intent: "march"});
      }
    }
    proposals.sort((a,b) => b.score-a.score || a.to.localeCompare(b.to) || a.u.id.localeCompare(b.u.id));
    for (const {u, to, help, intent} of proposals) {
      if (orders[u.id] || reserved.has(to)) continue;
      const available = help.filter(v => !orders[v.id]);
      if(hard)available.sort((a,b)=>Number(danger(a.at))-Number(danger(b.at))||Number(b.kind==="militia")-Number(a.kind==="militia"));
      if (!available.length && (isHorde(occupied[to]) || (!response.active && ["advance","retake"].includes(intent)))) continue;
      orders[u.id] = {...move(to), intent};
      reserved.add(to);
      for (const v of available.slice(0,2)) orders[v.id] = support(u.id, to);
      // Contest a plausible supporting flank with a spare unit. No player draft is visible.
      if((hard||localSurge) && available.length && (to===seat || isHorde(occupied[to]))){
        const flank=world.regions[to].land.find(n=>isHorde(occupied[n]) && !stalled(n) && !reserved.has(n)
          && team.some(v=>v.at!==seat && !orders[v.id] && v.kind!=="militia" && world.regions[v.at].land.includes(n)));
        if(flank){
          const spare=team.find(v=>v.at!==seat&&!orders[v.id]&&v.kind!=="militia"&&world.regions[v.at].land.includes(flank));
          orders[spare.id]={...move(flank),intent:"interdict"};reserved.add(flank);
        }
      }
    }
  }
  // Only directly adjacent defenders. No naval power projection or blanket support:
  // guard a site in contact with infection, or the first ring behind a threatened capital.
  for (const u of humans) if (!orders[u.id]) {
    const possible=(u.kind==="navy"?[]:world.regions[u.at].land).map(n=>occupied[n]).filter(v=>{
      if(!v||isZombie(v)||orders[v.id]?.type==="move"||!cooperate(world,u.home,v.home))return false;
      const home=world.countries[u.home],seat=world.countries[v.home].seat;
      if(u.home!==v.home && (s.conquered?.[u.home]||held(home.seat)))return false;
      if(zombieNear(v.at))return true;
      return (hard||watch) && u.home===v.home && v.at===seat && world.regions[v.at].land.some(zombieNear);
    });
    possible.sort((a,b)=>Number(world.countries[b.home].seat===b.at)-Number(world.countries[a.home].seat===a.at)
      || Number(u.home===b.home)-Number(u.home===a.home)||a.id.localeCompare(b.id));
    orders[u.id]=possible.length?support(possible[0].id,possible[0].at):hold();
  }
  return orders;
}

// Bridges come first. Navies always hunt them; land units strike a bridge once their country is mobilized or
// zombies hold part of their own shore on that bridge's zone. A strike goes ahead only with at least one
// supporter, subject to the same cooperation rule. A navy with no bridge beside it sails toward the nearest bridge within two zones.
function cutBridges(world, s, fronts, humans, occupied, orders, reserved, stalled) {
  const bridges = Object.values(s.units).filter(u => u.kind === "bridge").sort((a,b) => a.at.localeCompare(b.at));
  if (!bridges.length) return;
  const eligible = (u, z) => u.kind === "navy" || fronts[u.home]?.active
    || world.seas[z].coast.some(n => world.regions[n].country === u.home && zombieHeld(s, n));
  for (const b of bridges) {
    const near = humans.filter(u => !orders[u.id] && adjacent(world, u.at).includes(b.at) && eligible(u, b.at));
    const strikers = near.filter(u => u.kind !== "militia" && !stalled(b.at)).sort((a,c) => Number(c.kind === "navy") - Number(a.kind === "navy") || a.id.localeCompare(c.id, "en", {numeric: true}));
    if (!strikers.length || near.length < 2) continue;
    const lead = strikers.find(a=>near.some(v=>v.id!==a.id && cooperate(world,a.home,v.home)));if(!lead)continue;
    orders[lead.id] = {...move(b.at), intent: "cut"}; reserved.add(b.at);
    for (const v of near.filter(v => v.id !== lead.id && cooperate(world,lead.home,v.home)).slice(0, 2)) orders[v.id] = support(lead.id, b.at);
  }
  const targets = new Set(bridges.map(b => b.at));
  for (const u of humans) if (u.kind === "navy" && !orders[u.id]) {
    const dist = new Map([[u.at, 0]]), from = new Map();
    let goal = null;
    for (const [z, d] of dist) {
      if (targets.has(z)) { goal = z; break; }
      if (d < 2) for (const n of world.seas[z].sea) if (!dist.has(n)) { dist.set(n, d + 1); from.set(n, z); }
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
    const order = validOrder(world,s,u,submitted[u.id],here) ? submitted[u.id] : hold();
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
  // A successful attack on a bridge by a land unit still defends its own
  // position at strength one. It can be dislodged there in the same turn.
  const strike = id => !isZombie(s.units[id]) && s.units[id].kind !== "navy" && isSea(world, orders[id].to);
  const vacates = id => winners.has(id) && !strike(id);
  let revised = true;
  while (revised) {
    revised = false;
    for (const id of winners) {
      const u = s.units[id], defender = here[orders[id].to];
      if (!defender) continue;
      const d = orders[defender.id], opposed = d.type === "move" && d.to === u.at;
      if (!opposed && vacates(defender.id)) continue;
      const defense = d.type === "move" && !opposed ? 1 : strength[defender.id];
      if (!hostile(world, u, defender) || strength[id] <= defense) { winners.delete(id); revised = true; }
    }
  }
  const moves = [], dislodged = new Set(), routed = [];
  for (const id of winners) {
    const u = s.units[id], to = orders[id].to, defender = here[to];
    if (!strike(id)) moves.push({id, from:u.at, to, type:"move"});
    if (defender && !vacates(defender.id)) { dislodged.add(defender.id); routed.push({u:defender, attacker:u}); }
  }
  const filled = new Set(units.filter(u => !vacates(u.id) && !dislodged.has(u.id)).map(u => u.at));
  for (const m of moves) filled.add(m.to);
  const retreats = [], landings = new Map();
  for (const {u,attacker} of routed) {
    const lost=!isZombie(u)&&zombieHeld(s,world.countries[u.home].seat);
    const safe = n => u.kind === "navy" || (isHorde(u) ? s.owners[n] !== HUMAN :
      world.regions[n].country === u.home && (s.owners[n] === HUMAN || (!lost&&!s.owners[n])));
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
    if (occupant && !vacates(occupant.id)) {
      const order=orders[occupant.id];
      defense=order.type === "move" && order.to !== leader.at ? 1 : strength[occupant.id];
    }
    battles.push({at:to,attack:strength[leader.id],defense:Math.max(defense,second ? strength[second.id] : 0),
      entrants:attackers.map(u=>u.id),attacker:leader.id,winner:attackers.find(u => winners.has(u.id))?.id || null});
  }
  return {moves:[...moves,...retreats], battles, cuts, bounced, orders, strength};
}

function recordIntel(world,s,awakened) {
  for (const u of Object.values(s.units)) if (!isZombie(u)) {
    const near=adjacent(world,u.at);
    const trace=near.find(n=>awakened.has(n));
    if (trace)s.intel[u.home]={at:trace,turn:s.turn,source:"ritual"};
    else if (s.intel[u.home]?.turn!==s.turn && (u.at===s.mage || near.includes(s.mage))) s.intel[u.home]={at:s.mage,turn:s.turn,source:"sighting"};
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
      // The last unit can be a fleet. Only land can spawn a horde. Keep the seat fallback below.
      if (!world.regions[place]) continue;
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
function turnSeats(world,before,s,events) {
  for (const c of Object.values(world.countries)) {
    const at=c.seat;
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
  const step=mageStep(world,before,combat,mageTo);
  for (const m of combat.moves) {
    const u=s.units[m.id];
    if (m.type==="disband") {events.push({type:u.kind==="bridge"?"bridge-lost":"disband",at:m.from,id:m.id,home:u.home,kind:u.kind});delete s.units[m.id];continue;}
    u.at=m.to;
    if (m.type==="retreat") events.push({type:"retreat",from:m.from,at:m.to,id:m.id,home:u.home,kind:u.kind});
    // A horde entering a sea zone lays itself down as a bridge.
    if (isSea(world,m.to)) { if (isHorde(u)) {u.kind="bridge";events.push({type:"bridge",from:m.from,at:m.to,id:m.id});} continue; }
    if (!isZombie(u)) {
      const intent=combat.orders[u.id]?.intent;
      // Passing through an unclaimed approach or retreating does not annex it.
      if(zombieHeld(s,m.to) || (m.type!=="retreat" && !["march","pursue"].includes(intent)))s.owners[m.to]=HUMAN;
    }
    else if (!s.owners[m.to]||s.owners[m.to]===HUMAN) s.owners[m.to]=u.home;
    if (isHorde(u) && crossing(world,m.from,m.to)) events.push({type:"cross",from:m.from,at:m.to});
  }
  for (const m of combat.stranded) events.push({type:"stranded",from:m.from,at:m.to});
  if(step.blocked)events.push({type:"stranded",id:"mage",from:s.mage,at:step.blocked});
  else if(step.at!==s.mage){events.push({type:"mage",from:s.mage,at:step.at});s.mage=step.at;}
  // A legacy garrison may have had no legal post when the save was loaded.
  const resolved=combat.moves.length;
  mainlandGarrisons(world,s,combat);
  for(const m of combat.moves.slice(resolved)){
    const u=before.units[m.id];
    events.push({type:m.type,at:m.to||m.from,from:m.from,home:u.home,kind:u.kind,id:m.id});
  }
  const occupied=occupantMap(s),guard=occupied[s.mage];
  turnSeats(world,before,s,events);
  if (guard && !isZombie(guard)) {s.ending="caught";events.push({type:"caught",at:s.mage});}
  const awakened=raiseFromCemeteries(before,s,occupied,events,!s.ending && !mageSupport && !step.blocked);
  s.incidents={};
  const prior=occupantMap(before);
  for(const b of combat.battles){
    const v=prior[b.at];
    if(v && !isZombie(v) && b.entrants.some(id=>isHorde(before.units[id])) && world.regions[b.at])
      s.incidents[v.home]={at:b.at,turn:s.turn};
  }
  recordIntel(world,s,awakened);convertDefeated(world,before,s,combat,events);updateCountries(world,s,events);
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
  for (const id of combat.cuts) {
    const target = before.units[id];
    const at = id === "mage" ? before.mage : target.at;
    const order = id === "mage" ? mageSupport : combat.orders[id];
    events.push({type:"cut", at, to:order.to, ally:id==="mage" || isZombie(target)});
  }
  const changes=Object.keys(s.owners).filter(id=>s.owners[id]!==before.owners[id]);
  events.push(...frontReport(world,before,s,combat,changes));
  if (!events.length) events.push({type:"quiet",at:s.mage});
  s.history.unshift({turn:s.turn,events});s.history.length=Math.min(s.history.length,24);s.turn++;
  return {state:s,events,combat,changes};
}

// Record the outcome from the player's side, including a third party arriving
// on an empty tile. Keep short, stable facts for the journal after reload.
export function frontReport(world,before,after,combat,changes){
  const report=[],prior=occupantMap(before),arrivals=occupantMap(after);
  const recorded=new Set(),moving=new Set(combat.moves.filter(m=>m.type==="move").map(m=>m.id));
  const power=id=>combat.strength[id]||1;
  for(const b of combat.battles){
    const at=b.at,old=prior[at],land=Boolean(world.regions[at]);
    const home=old&&!moving.has(old.id)?old:null;
    const ours=b.entrants.filter(id=>isZombie(before.units[id]));
    const theirs=b.entrants.filter(id=>!isZombie(before.units[id]));
    const won=b.winner&&isZombie(before.units[b.winner]);
    const was=zombieHeld(before,at),now=zombieHeld(after,at);
    if(!ours.length&&!isZombie(old)&&!(was&&!now))continue;
    if(ours.length&&isZombie(old)&&moving.has(old.id)&&won&&!theirs.length){
      report.push({type:"march",at,from:before.units[b.winner].at});recorded.add(at);continue;
    }
    // The attack and defence numbers are in player/enemy order for both sides.
    const sidePower=(ids,friendly)=>{
      const guard=home&&isZombie(home)===friendly?(combat.orders[home.id].type==="move"&&
        combat.orders[home.id].to!==before.units[b.attacker].at?1:power(home.id)):0;
      return Math.max(guard,...ids.map(power));
    };
    const attack=sidePower(ours,true),defense=Math.max(sidePower(theirs,false),ours[1]?power(ours[1]):0);
    const ally=!!ours.length;
    const type=b.winner?"advance":"blocked";
    let outcome;
    if(!b.winner)outcome=ally?"blocked":"held";
    else if(land&&was&&!now)outcome="lost";
    else if(!won)outcome=ally?"repelled":"lost";
    else if(land&&was)outcome="held";
    else outcome="taken";
    report.push({type,at,ally:b.winner?!!won:ally,attack,defense,outcome,
      tied:!b.winner&&attack===defense,from:before.units[(ours[0]||b.attacker)].at});
    recorded.add(at);
  }
  for(const at of changes){
    if(recorded.has(at))continue;
    const entrant=arrivals[at];
    if(entrant&&!moving.has(entrant.id))continue;
    if(zombieHeld(before,at)&&!zombieHeld(after,at)){
      report.push({type:"loss",at,from:before.units[entrant?.id]?.at});
    }else if(!zombieHeld(before,at)&&zombieHeld(after,at)&&isHorde(entrant)&&before.units[entrant.id]){
      report.push({type:"spread",at,from:before.units[entrant.id].at});
    }
    recorded.add(at);
  }
  for(const m of combat.moves){
    if(m.type!=="move"||recorded.has(m.to))continue;
    if(isHorde(before.units[m.id])&&!crossing(world,m.from,m.to))report.push({type:"march",from:m.from,at:m.to});
    else if(!isZombie(before.units[m.id])&&(world.regions[m.to]||!report.length))report.push({type:"patrol",from:m.from,at:m.to});
  }
  return report;
}
