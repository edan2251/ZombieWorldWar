"use strict";

// Locations are artwork coordinates. Each activity is a fixed illustration, not a game turn.
const regions = {
  west:  { at: [193, 210], label: "서부 묘지", country: "PRT", grave: "west",
    polygon: "-15,-15 835,-15 835,280 260,272 226,280 200,265 179,277 150,267 -15,284" },
  southwest: { at: [192, 339], label: "남서 묘지", country: "PRT", grave: "dormant",
    polygon: "-15,284 150,267 179,277 200,265 226,280 260,272 835,280 835,505 -15,505" },
  north: { at: [332, 101], label: "북부 묘지", country: "ESP", grave: "north",
    polygon: "-15,-15 835,-15 835,35 561,70 512,126 473,141 449,168 398,173 370,149 341,161 297,151 266,172 227,166 196,189 -15,164" },
  center: { at: [371, 249], label: "중앙 거점", country: "ESP",
    polygon: "-15,164 196,189 227,166 266,172 297,151 341,161 370,149 398,173 449,168 451,201 477,236 465,262 489,295 472,315 438,329 417,318 385,335 350,321 315,325 284,306 251,316 218,300 -15,355" },
  east: { at: [544, 196], label: "동부 구역", country: "ESP",
    polygon: "449,168 473,141 512,126 561,70 835,35 835,505 585,505 529,390 491,369 469,345 438,329 472,315 489,295 465,262 477,236 451,201" },
  south: { at: [408, 373], label: "남부 구역", country: "ESP",
    polygon: "-15,355 218,300 251,316 284,306 315,325 350,321 385,335 417,318 438,329 469,345 491,369 529,390 585,505 -15,505" }
};

const cases = {
  advance: {
    mover: "west", attackHelp: ["north"], defenseHelp: [], retreat: "east",
    actors: { west: "west", north: "north", center: "human" },
    before: ["중앙으로 모인 두 명령", "서부 무리는 중앙에 진입하고 북부 무리는 그 이동을 지원합니다. 중앙의 인간 수비대는 단독으로 방어합니다."],
    after: ["서부 무리가 중앙을 점령", "서부 무리가 중앙으로 들어오면 두 묘지의 흔적이 이어집니다. 북부 무리는 묘지에 남고 인간 수비대는 동부로 퇴각합니다."]
  },
  draw: {
    mover: "west", attackHelp: ["north"], defenseHelp: ["east"],
    actors: { west: "west", north: "north", center: "human", east: "human" },
    before: ["서로 맞선 두 지원", "북부는 서부 무리의 진입을, 동부 인간 부대는 중앙 수비대의 방어를 지원합니다."],
    after: ["동점, 인간이 중앙을 방어", "양쪽 전력이 2로 같습니다. 서부 무리는 출발지에 남고 중앙은 인간이 지킵니다. 어느 쪽도 퇴각하지 않습니다."]
  },
  repel: {
    mover: "west", attackHelp: ["north"], defenseHelp: ["east", "south"],
    actors: { west: "west", north: "north", center: "human", east: "human", south: "human" },
    before: ["중앙 수비에 붙은 두 지원", "동부와 남부 인간 부대가 모두 중앙의 방어를 지원합니다. 두 묘지가 함께 건 공격의 전력은 2입니다."],
    after: ["인간 방어 성공, 서부는 유지", "중앙 수비대가 전력 3으로 공격을 막았습니다. 인간의 명령은 중앙 방어였으므로 서부 묘지와 북부 묘지는 좀비 세력에 남습니다."]
  },
  retake: {
    mover: "east", attackHelp: ["south", "southwest"], defenseHelp: ["north"], retreat: "west",
    actors: { north: "north", center: "west", east: "human", south: "human", southwest: "militia" },
    before: ["인간이 다시 노리는 거점", "이미 좀비가 정복한 나라입니다. 동부에서 인간 부대가 진입하고 남부 부대와 남서 자경단이 지원합니다. 북부 묘지는 중앙의 방어를 지원합니다."],
    after: ["인간이 대표 거점을 탈환", "동부 인간 부대가 중앙에 들어갑니다. 밀려난 서부 무리는 자기 묘지로 퇴각하고 북부 무리는 제자리에 남습니다. 국가 소유권은 인간으로 돌아갑니다."]
  }
};

function make(parent, name, attributes = {}, value = "") {
  const element = document.createElementNS(svgNS, name);
  for (const [key, attr] of Object.entries(attributes)) element.setAttribute(key, String(attr));
  if (value) element.textContent = value;
  parent.appendChild(element);
  return element;
}

function label(parent, x, y, value, css, anchor = "middle") {
  return make(parent, "text", { x, y, class: css, "text-anchor": anchor }, value);
}

function sideOf(unit) {
  return unit === "human" || unit === "militia" ? "human" : "zombie";
}

function bezier(a, b, bend) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const control = [(a[0] + b[0]) / 2 - dy * bend, (a[1] + b[1]) / 2 + dx * bend];
  return t => [0, 1].map(i => (1 - t) ** 2 * a[i] + 2 * t * (1 - t) * control[i] + t * t * b[i]);
}

const caseLabels = {
  advance: ["합동 진입", "좀비 점령"], draw: ["동점 방어", "동점 방어"],
  repel: ["방어 우세", "인간 방어"], retake: ["인간 탈환", "인간 탈환"]
};
const names = {west: "서부 묘지", north: "북부 묘지", human: "인간", quiet: "미점령"};
const unitNames = {west: "서부 무리", north: "북부 무리", human: "인간 군대", militia: "인간 자경단"};
const colors = {zombie: "var(--zombie)", human: "var(--human)", retreat: "var(--retreat)"};
const svgNS = "http://www.w3.org/2000/svg";
const $ = id => document.getElementById(id);
const atlas = $("atlas"), world = $("world"), orders = $("order-layer"), units = $("unit-layer");
const defs = atlas.querySelector("defs");
const waveDefs = make(defs, "defs");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const resolutionTime = 1150;
const state = {example: "advance", phase: "before", overlay: null, region: null};
const camera = {width: 0, height: 0, base: 1, zoom: 1, x: 400, y: 240};
const cells = {}, markers = {};
const mapNames = [];
let board, scene, frame = 0;

// Each pair of plates meets on the same district boundary. The inner halves are
// exposed only when the corresponding cemetery and the central stronghold are held.
const graveRoads = {
  west: {
    home: {
      bank: "M158 211l13-9 9 1 9-11 9 7 9-3 8 9 9 1 7 9 17 6-1 6-14-2-11 4-14-4-9 3-15-7-11 4-14-5 12-5z",
      seam: "M157 215l17-7 9 3 10-5 12 9 10-2 12 9 9-3 10 6",
      twigs: "M184 210l-3-12-6-3m29 19 3-10 5-3m13 20-11 7-5 9m-11-11-9-8-10 2",
      prints: [[174,213,-18],[204,219,24],[217,219,14],[234,226,22]]
    },
    inward: {
      bank: "M240 222l15 1 9 9 14-1 10 9 18-5 9 6 14-3 12 7 10-3 23 5 6 7-19 3-12-4-9 3-14-8-13 2-10-6-17 4-13-10-12 1-10-9-12-3z",
      seam: "M246 225l11 3 9 8 12-2 10 10 18-6 9 6 14-3 12 8 10-3 20 3",
      twigs: "M266 236l-8 8 1 8-5 3m34-12-2-11-9-7m30 12 6-10 8-1m8 15-4 11 4 6m12-9 7 10 9 3",
      prints: [[258,232,22],[279,239,6],[296,245,-21],[320,248,13],[345,254,-12],[362,251,8]]
    }
  },
  north: {
    home: {
      bank: "M310 92l8-3 2-9 9 10 11 1-3 8 7 7-7 10 4 6-7 11 8 6-1 7 11 9-3 7-10-9-5-9-10-5 2-10-6-11 4-10-5-10z",
      seam: "M320 86l9 10-2 8 4 7-6 9 7 8-4 8 12 7-2 5 12 9",
      twigs: "M327 105l-11 1-7 7m16 7-11-2-5-6m23 16 9-5 1-6m-3 26-11 5-7-2",
      prints: [[326,100,64],[325,113,119],[328,131,78],[339,148,51]]
    },
    inward: {
      bank: "M346 153l9 7-3 12 10 10-5 10 7 8-4 9 12 10-4 12 10 15-6 6-13-20 3-11-11-9 4-11-8-10 4-9-9-8z",
      seam: "M350 157l.5 5-3.5 10 10 9-4 10 7 9-4 10 12 10-4 12 7 17",
      twigs: "M348 172l-9 1-4 8m22 1 10-4 3-6m-10 29 11 3 6-5m-10 22-7-1-8 6m12 8 9 2 8-3",
      prints: [[353,168,101],[352,186,72],[357,197,53],[362,215,73],[368,231,106],[369,241,65]]
    }
  }
};
const settlements = {
  southwest: [[184,305,"hamlet",.65]],
  center: [[303,204,"chapel",.81],[409,278,"hamlet",.68]],
  east: [[498,226,"hamlet",.76]],
  south: [[348,380,"chapel",.68]]
};

function drawGraveRoad(parent, plate) {
  make(parent, "path", {d: plate.bank, class: "trail-bank"});
  make(parent, "path", {d: plate.twigs, class: "trail-twigs"});
  make(parent, "path", {d: plate.seam, class: "trail-rim", pathLength: 1});
  make(parent, "path", {d: plate.seam, class: "trail-cut", pathLength: 1});
  for (const [x, y, angle] of plate.prints)
    make(parent, "use", {href: "#tread", transform: "translate(" + x + " " + y + ") rotate(" + angle + ")", class: "track-print"});
}

function groundLayer(id, owners) {
  const r = regions[id], owner = owners[id];
  const layer = make(cells[id].paint, "g", {class: "landscape-region", "data-owner": owner});
  make(layer, "polygon", {points: r.polygon, class: "region-fill"});
  make(layer, "use", {href: "#rivers", class: "river"});
  for (const [x, y, type, scale] of settlements[id] || []) {
    make(layer, "use", {href: "#" + type, transform: "translate(" + x + " " + y + ") scale(" + scale + ")", class: "settlement"});
  }
  if (id === "center" || id === "southwest") {
    const tower = id === "center";
    make(layer, "use", {href: tower ? "#site-tower" : "#site-barricade", class: "garrison-site",
      transform: tower ? "translate(405 224) scale(.84)" : "translate(209 313) scale(.73)"});
  }
  if (graveRoads[id] && owner === id) drawGraveRoad(make(layer, "g", {class: "source-trail"}), graveRoads[id].home);
  if (id === "center" && (owner === "west" || owner === "north")) {
    for (const [source, road] of Object.entries(graveRoads)) {
      if (owners[source] === source) drawGraveRoad(make(layer, "g", {class: "grave-link", "data-source": source}), road.inward);
    }
  }
  return layer;
}

function prepareMap() {
  for (const [side, color] of Object.entries(colors)) {
    const arrow = make(defs, "marker", {id: "arrow-" + side, viewBox: "0 0 12 12", refX: 10, refY: 6,
      markerWidth: 14, markerHeight: 14, markerUnits: "userSpaceOnUse", orient: "auto"});
    const retreat = side === "retreat";
    make(arrow, "path", {d: retreat ? "M2 1.5 10 6l-8 4.5" : "M1 1 11 6 1 11l2.5-5Z",
      fill: retreat ? "none" : color, stroke: color, "stroke-width": 1.5});
    const diamond = make(defs, "marker", {id: "help-" + side, viewBox: "0 0 10 10", refX: 5, refY: 5,
      markerWidth: 10, markerHeight: 10, markerUnits: "userSpaceOnUse", orient: "auto"});
    make(diamond, "path", {d: "m5 1 4 4-4 4-4-4z", fill: "var(--mark-shadow)", stroke: color, "stroke-width": 1.7});
  }
  for (const d of Object.values(surroundingLand)) make(world, "path", {d, class: "context-land"});
  make(defs, "path", {id: "rivers", d: iberianRivers.join(" ")});
  for (const [id, coast] of Object.entries(coastlines)) {
    make(world, "path", {d: coast.main + coast.rest, class: "coastal-shelf"});
    make(world, "path", {d: coast.main + coast.rest, class: "island"});
    const clip = make(defs, "clipPath", {id: "coast-" + id});
    make(clip, "path", {id: "outline-" + id, d: coast.main});
  }
  for (const [id, r] of Object.entries(regions)) {
    const cell = make(world, "g", {class: "region-cell", "clip-path": "url(#coast-" + r.country + ")", "data-pick": id});
    const district = make(defs, "clipPath", {id: "district-" + id});
    const footprint = make(district, "polygon", {points: r.polygon});
    const paint = make(cell, "g", {class: "district-paint", "clip-path": "url(#district-" + id + ")", "aria-hidden": "true"});
    make(cell, "polygon", {points: r.polygon, class: "region-line"});
    make(cell, "polygon", {points: r.polygon, class: "pick-light"});
    cells[id] = {cell, paint, footprint, coast: $("outline-" + r.country)};
    const mark = make(units, "g", {class: "map-unit", role: "button", tabindex: 0, "data-pick": id,
      "aria-controls": "region-panel", "aria-expanded": "false"});
    const hint = make(mark, "title");
    make(mark, "rect", {x: -26, y: -27, width: 52, height: 65, class: "hit"});
    const bracket = make(mark, "path", {d: "M-24-13v-9h9m30 0h9v9m0 26v9h-9m-30 0h-9v-9", class: "brackets"});
    const site = r.grave ? make(mark, "use", {href: r.grave === "dormant" ? "#mark-dormant" : "#site-" + r.grave,
      class: "grave-site" + (r.grave === "dormant" ? " sleeping" : "")}) : null;
    const outpost = !r.grave && id !== "center" ? make(mark, "use", {href: "#mark-outpost", class: "asset-outpost"}) : null;
    const mage = id === "north" ? make(mark, "use", {href: "#mark-mage", class: "asset-mage"}) : null;
    const name = label(mark, 0, 41, r.label, "unit-name");
    markers[id] = {mark, hint, bracket, site, outpost, mage, name};
  }
  for (const coast of Object.values(coastlines)) make(world, "path", {d: coast.main + coast.rest, class: "coast-edge"});
  const places = [
    [35, 255, "Atlântico", "water"], [666, 332, "Mediterráneo", "water"],
    [164, 265, "PORTUGAL", "land", -76], [472, 100, "ESPAÑA", "land"],
    [619, 22, "FRANCE", "neighbor"], [285, 535, "MAROC", "neighbor"], [658, 489, "ALGÉRIE", "neighbor"]
  ];
  for (const [x, y, text, type, angle = 0] of places)
    mapNames.push({x, y, angle, node: label($("map-names"), 0, 0, text, "map-name " + type)});
}

function tokenScale() { return camera.width < 640 ? 1.04 : 1.38; }
function homeCenter() { return {x: camera.width < 640 ? 368 : 407, y: 238}; }
function toScreen([x, y]) {
  const scale = camera.base * camera.zoom;
  return [(x - camera.x) * scale + camera.width / 2, (y - camera.y) * scale + camera.height * .48];
}
function pixelPoint(event) {
  const bounds = atlas.getBoundingClientRect();
  return [event.clientX - bounds.left, event.clientY - bounds.top];
}
function clamp(value, lo, hi) { return Math.min(Math.max(lo, value), hi); }
function limitCamera() {
  camera.x = clamp(camera.x, 90, 710);
  camera.y = clamp(camera.y, 0, 465);
}

function readBoard(phase = state.phase) {
  const ex = cases[state.example], actors = {...ex.actors}, owners = {};
  for (const id of Object.keys(regions)) {
    const actor = actors[id];
    owners[id] = actor ? (sideOf(actor) === "human" ? "human" : actor) : (id === "west" || id === "north" ? id : "quiet");
  }
  const a = 1 + ex.attackHelp.length, d = 1 + ex.defenseHelp.length;
  const after = phase === "after", entering = actors[ex.mover], defending = actors.center;
  const captured = after && a > d;
  if (captured) {
    actors[ex.retreat] = defending;
    actors.center = entering;
    delete actors[ex.mover];
    owners.center = sideOf(entering) === "human" ? "human" : entering;
    owners[ex.retreat] = sideOf(defending) === "human" ? "human" : defending;
  }
  return {ex, actors, owners, a, d, after, entering, defending, captured};
}

function orderAt(id) {
  const {ex, after, captured} = board;
  if (id === "center") return after ? caseLabels[state.example][1] : "중앙 방어";
  if (id === ex.mover) return after ? (captured ? "중앙 진입 완료" : "진입 저지 · 제자리") : "중앙 진입";
  if (ex.attackHelp.includes(id)) return after ? "진입 지원 · 제자리" : "중앙 진입 지원";
  if (ex.defenseHelp.includes(id)) return after ? "방어 지원 · 제자리" : "중앙 방어 지원";
  if (captured && id === ex.retreat) return "중앙에서 퇴각";
  return "대기";
}

function eased(t, start, end) {
  const n = clamp((t - start) / (end - start), 0, 1);
  return n * n * (3 - 2 * n);
}

function makePieces(before, after) {
  const layer = $("piece-layer");
  layer.replaceChildren();
  return Object.entries(before.actors).map(([from, actor]) => {
    const retreating = after.captured && from === "center";
    let to = from;
    if (retreating) to = after.ex.retreat;
    else if (after.captured && from === after.ex.mover) to = "center";
    const node = make(layer, "g", {class: "map-piece asset-" + actor, "data-pick": from});
    make(node, "rect", {x: -21, y: -22, width: 42, height: 42, class: "hit"});
    make(node, "use", {href: "#mark-" + actor});
    return {from, to, node, path: bezier(regions[from].at, regions[to].at, retreating ? .15 : -.105),
      start: retreating ? .12 : 0, end: retreating ? .80 : .69};
  });
}

// Find the first crossing on the very same curve and clock used to slide this piece.
function ownershipWave(id, piece, base, cover) {
  const {footprint, coast} = cells[id];
  let lo = piece.start, hi = piece.end;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    const [x, y] = piece.path(eased(mid, piece.start, piece.end));
    const point = new DOMPoint(x, y);
    if (footprint.isPointInFill(point) && coast.isPointInFill(point)) hi = mid;
    else lo = mid;
  }
  const [x, y] = piece.path(eased(hi, piece.start, piece.end));
  const from = regions[piece.from].at, to = regions[id].at;
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0]), co = Math.cos(angle), si = Math.sin(angle);
  const a = footprint.getBBox(), b = coast.getBBox();
  const left = Math.max(a.x, b.x) - 2, top = Math.max(a.y, b.y) - 2;
  const right = Math.min(a.x + a.width, b.x + b.width) + 2, bottom = Math.min(a.y + a.height, b.y + b.height) + 2;
  const box = {x: left, y: top, width: right - left, height: bottom - top};
  const crossScale = .82, feather = 28;
  let reach = 0;
  for (const dx of [left - x, right - x]) for (const dy of [top - y, bottom - y]) {
    reach = Math.max(reach, Math.hypot(dx * co + dy * si, (dy * co - dx * si) / crossScale));
  }
  const gradient = make(waveDefs, "radialGradient", {id: "ink-" + id, gradientUnits: "userSpaceOnUse", cx: 0, cy: 0, r: 1,
    gradientTransform: "translate(" + x + " " + y + ") rotate(" + angle * 180 / Math.PI + ") scale(1 " + crossScale + ")"});
  const core = make(gradient, "stop", {offset: 0, "stop-color": "white"});
  make(gradient, "stop", {offset: 1, "stop-color": "white", "stop-opacity": 0});
  const mask = make(waveDefs, "mask", {id: "occupation-" + id, maskUnits: "userSpaceOnUse", maskContentUnits: "userSpaceOnUse", ...box});
  make(mask, "rect", {...box, fill: "url(#ink-" + id + ")"});
  return {base, cover, gradient, core, mask: "url(#occupation-" + id + ")", start: hi, reach: reach + feather, feather};
}

function prepareScene() {
  const before = readBoard("before"), after = readBoard("after"), pieces = makePieces(before, after);
  waveDefs.replaceChildren();
  const waves = [];
  for (const id of Object.keys(regions)) {
    cells[id].paint.replaceChildren();
    const base = groundLayer(id, before.owners);
    if (before.owners[id] !== after.owners[id]) {
      const entering = pieces.find(piece => piece.to === id && piece.from !== id);
      waves.push(ownershipWave(id, entering, base, groundLayer(id, after.owners)));
    }
  }
  return {example: state.example, before, after, pieces, waves, t: 0};
}

function paintPieces() {
  const size = tokenScale();
  for (const piece of scene.pieces) {
    const step = eased(scene.t, piece.start, piece.end);
    const [x, y] = toScreen(piece.path(step));
    const lift = piece.from === piece.to ? 0 : 3 * Math.sin(Math.PI * step);
    piece.node.setAttribute("transform", "translate(" + x + " " + (y - lift) + ") scale(" + size + ")");
  }
}

function paintMoment() {
  const t = scene.t;
  for (const wave of scene.waves) {
    const spread = eased(t, wave.start, 1);
    wave.base.style.display = spread === 1 ? "none" : "";
    wave.cover.style.display = spread === 0 ? "none" : "";
    if (spread > 0 && spread < 1) {
      const radius = Math.max(.01, wave.reach * spread);
      wave.gradient.setAttribute("r", radius);
      wave.core.setAttribute("offset", Math.max(0, 1 - wave.feather / radius));
      wave.cover.setAttribute("mask", wave.mask);
    } else wave.cover.removeAttribute("mask");
  }
  for (const [id, m] of Object.entries(markers)) {
    if (m.outpost) {
      const emptyBefore = Number(!scene.before.actors[id]), emptyAfter = Number(!scene.after.actors[id]);
      m.outpost.setAttribute("opacity", emptyBefore + (emptyAfter - emptyBefore) * eased(t, .20, .72));
    }
  }
  paintPieces();
}

function playTo(target, animate) {
  cancelAnimationFrame(frame);
  frame = 0;
  const start = scene.t;
  if (!animate || reducedMotion.matches || document.hidden || !scene.after.captured || start === target) {
    scene.t = target; paintMoment(); return;
  }
  const duration = Math.abs(target - start) * resolutionTime, began = performance.now();
  function tick(now) {
    const elapsed = clamp((now - began) / duration, 0, 1);
    scene.t = elapsed === 1 ? target : start + (target - start) * elapsed;
    paintMoment();
    frame = elapsed < 1 ? requestAnimationFrame(tick) : 0;
  }
  frame = requestAnimationFrame(tick);
}

function updateMarkers() {
  for (const piece of scene.pieces) piece.node.dataset.pick = board.after ? piece.to : piece.from;
  for (const [id, r] of Object.entries(regions)) {
    const actor = board.actors[id], {mark, hint} = markers[id];
    mark.classList.toggle("target", id === "center");
    mark.classList.toggle("vacant", !actor);
    hint.textContent = r.label + " · " + (unitNames[actor] || "주둔 없음") + (id === "north" ? " · 술사" : "");
    mark.setAttribute("aria-label", hint.textContent + " · 구역 정보");
  }
}

function plotRoute(start, end, type, side, bend = 0, endGap = 24) {
  const line = bezier(start, end, bend);
  const length = Math.max(1, Math.hypot(end[0] - start[0], end[1] - start[1]));
  const from = Math.min(.26, 24 * tokenScale() / length), to = 1 - Math.min(.36, endGap * tokenScale() / length);
  const p = line(from), q = line(to), mid = line((from + to) / 2);
  const control = mid.map((v, i) => 2 * v - (p[i] + q[i]) / 2);
  const d = "M" + p.join(" ") + "Q" + control.join(" ") + " " + q.join(" ");
  make(orders, "path", {d, class: "order-underlay"});
  const path = make(orders, "path", {d, class: "order-path " + type, stroke: colors[side]});
  if (type === "blocked") {
    const angle = Math.atan2(q[1] - control[1], q[0] - control[0]) * 180 / Math.PI;
    make(orders, "path", {d: "M0-6V6m-5-10v8", transform: "translate(" + q.join(" ") + ") rotate(" + angle + ")",
      class: "route-stop", stroke: colors[side]});
  } else {
    path.setAttribute("marker-end", "url(#" + (type === "support" ? "help-" : "arrow-") + side + ")");
  }
  return line;
}

function drawOrders() {
  orders.replaceChildren();
  const {ex, after, captured, entering, defending} = board;
  const where = id => toScreen(regions[id].at);
  const target = where("center"), attacking = sideOf(entering);
  const route = plotRoute(where(ex.mover), target, after && !captured ? "blocked" : "move", attacking, -.105, 29);
  if (!after) {
    ex.attackHelp.forEach((id, i) => {
      const t = ex.attackHelp.length > 1 ? [.42, .66][i] : .71;
      plotRoute(where(id), route(t), "support", attacking, id === "southwest" ? .40 : .04, 0);
    });
    for (const id of ex.defenseHelp) plotRoute(where(id), target, "support", sideOf(defending), -.10, 30);
  } else if (captured) {
    plotRoute(target, where(ex.retreat), "retreat", "retreat", .15);
  }
}

function paintCamera() {
  const scale = camera.base * camera.zoom, [left, top] = toScreen([0, 0]);
  world.setAttribute("transform", "translate(" + left + " " + top + ") scale(" + scale + ")");
  for (const {x, y, node, angle} of mapNames)
    node.setAttribute("transform", "translate(" + toScreen([x, y]).join(" ") + ") rotate(" + angle + ")");
  for (const [id, r] of Object.entries(regions)) {
    const m = markers[id];
    m.mark.setAttribute("transform", "translate(" + toScreen(r.at).join(" ") + ")");
    m.bracket.setAttribute("transform", "scale(" + tokenScale() + ")");
    const small = camera.width < 640;
    if (m.site) m.site.setAttribute("transform", small ? "translate(-27 5) scale(.78)" : "translate(-37 6) scale(.98)");
    if (m.outpost) m.outpost.setAttribute("transform", "scale(" + tokenScale() + ")");
    if (m.mage) m.mage.setAttribute("transform", small ? "translate(28 -23) scale(.65)" : "translate(38 -27) scale(.80)");
    const offset = small ? 36 : 44;
    m.name.setAttribute("y", id === "north" ? -offset : offset);
  }
  paintPieces();
  drawOrders();
  $("zoom-in").disabled = camera.zoom >= 3.2;
  $("zoom-out").disabled = camera.zoom <= .75;
  if (state.region) positionRegion();
}

function fitView(measure = false) {
  if (measure) {
    const wasHome = camera.zoom === 1 && (!camera.width || (camera.x === homeCenter().x && camera.y === homeCenter().y));
    const rect = atlas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    camera.width = rect.width; camera.height = rect.height;
    const small = rect.width < 640, short = rect.height < 460;
    camera.base = small
      ? Math.min((rect.width - 76) / 352, (rect.height - (short ? 76 : 156)) / 318)
      : Math.min((rect.width - 112) / 560, (rect.height - (short ? 72 : 100)) / 435);
    camera.base = Math.max(.25, camera.base);
    atlas.setAttribute("viewBox", "0 0 " + rect.width + " " + rect.height);
    if (wasHome) Object.assign(camera, homeCenter());
  } else {
    Object.assign(camera, homeCenter(), {zoom: 1});
  }
  paintCamera();
}
function zoomFrom(factor, from, to = from) {
  const old = camera.base * camera.zoom, zoom = clamp(camera.zoom * factor, .75, 3.2), next = camera.base * zoom;
  const origin = [camera.width / 2, camera.height * .48];
  camera.x += (from[0] - origin[0]) / old - (to[0] - origin[0]) / next;
  camera.y += (from[1] - origin[1]) / old - (to[1] - origin[1]) / next;
  camera.zoom = zoom;
  limitCamera(); paintCamera();
}
function zoomMiddle(factor) { zoomFrom(factor, [camera.width / 2, camera.height * .48]); }

function prepareChoices() {
  for (const [id, ex] of Object.entries(cases)) {
    const button = document.createElement("button");
    button.type = "button"; button.className = "case-choice"; button.dataset.case = id;
    button.innerHTML = '<svg class="icon check" aria-hidden="true"><use href="#i-check"/></svg><b></b><span class="case-score"></span>';
    button.querySelector("b").textContent = caseLabels[id][0];
    button.querySelector(".case-score").textContent = (1 + ex.attackHelp.length) + " : " + (1 + ex.defenseHelp.length);
    button.addEventListener("click", () => {
      state.example = id; state.phase = "before";
      closeOverlay(true); render(true);
    });
    $("case-list").appendChild(button);
  }
}

function positionRegion() {
  const panel = $("region-panel"), gap = 12;
  const w = panel.offsetWidth, h = panel.offsetHeight;
  const [x, y] = toScreen(regions[state.region].at);
  const leftSpace = x - 32 - gap, rightSpace = camera.width - x - 32 - gap;
  const ceiling = Math.max(gap, $("menu-toggle").getBoundingClientRect().bottom + 8);
  const floor = $("command").getBoundingClientRect().top - gap;
  let left = x + 36, top = y - 25;
  if (rightSpace < w && leftSpace >= w) left = x - w - 36;
  else if (rightSpace < w) {
    left = x - w / 2;
    top = y - h - 32 >= ceiling ? y - h - 32 : y + 48;
  }
  panel.style.left = clamp(left, gap, camera.width - w - gap) + "px";
  panel.style.top = clamp(top, Math.min(ceiling, Math.max(gap, floor - h)), Math.max(gap, floor - h)) + "px";
}

function showRegion() {
  const id = state.region, {actors, owners, ex, after} = board, actor = actors[id];
  $("region-title").textContent = regions[id].label;
  $("region-owner").textContent = names[owners[id]];
  $("region-owner").dataset.side = owners[id] === "quiet" ? "" : sideOf(owners[id]);
  $("region-unit").textContent = [unitNames[actor], id === "north" ? "술사" : ""].filter(Boolean).join(" · ") || "없음";
  $("order-caption").textContent = after ? "결과" : "명령";
  $("region-order").textContent = orderAt(id);
  const detail = id === "center" ? ex[state.phase][1] : (id === "southwest" && !actor ? "도착 턴부터 두 턴 머물면 무리가 깨어납니다." : "");
  $("region-detail").textContent = detail;
  $("region-detail").hidden = !detail;
  positionRegion();
}

function overlay(type, id = null) {
  state.overlay = type;
  state.region = type === "region" ? id : null;
  $("menu-panel").hidden = type !== "menu";
  $("tools-panel").hidden = type !== "tools";
  $("region-panel").hidden = type !== "region";
  for (const key of ["menu", "tools"]) {
    const toggle = $(key + "-toggle"), open = type === key;
    toggle.setAttribute("aria-expanded", open);
    toggle.setAttribute("aria-label", (key === "menu" ? "전선 메뉴" : "지도 도구") + (open ? " 닫기" : " 열기"));
  }
  for (const [key, m] of Object.entries(markers)) {
    const selected = key === state.region;
    m.mark.classList.toggle("is-selected", selected);
    m.mark.setAttribute("aria-expanded", selected);
    cells[key].cell.classList.toggle("is-selected", selected);
  }
  if (state.region) showRegion();
}
function closeOverlay(restore = false) {
  if (!state.overlay) return;
  const trigger = state.region ? markers[state.region].mark : $(state.overlay + "-toggle");
  overlay(null);
  if (restore) trigger.focus({preventScroll: true});
}
function toggleRegion(id, keyboard = false) {
  if (state.region === id) { closeOverlay(keyboard); return; }
  overlay("region", id);
  if (keyboard) $("region-panel").querySelector("button").focus({preventScroll: true});
}
function setTab(name, focus = false) {
  for (const key of ["cases", "guide"]) {
    const active = name === key, tab = $("tab-" + key);
    tab.setAttribute("aria-selected", active);
    tab.tabIndex = active ? 0 : -1;
    $(key === "cases" ? "case-panel" : "guide-panel").hidden = !active;
    if (active && focus) tab.focus();
  }
}

function render(announce = false, animate = false) {
  if (scene?.example !== state.example) scene = prepareScene();
  board = state.phase === "after" ? scene.after : scene.before;
  const {a, d, after, entering, defending} = board;
  const phase = after ? "판정 결과" : "명령 배치";
  const [name, outcome] = caseLabels[state.example];
  $("case-name").textContent = name;
  $("phase-label").textContent = phase;
  $("target-state").textContent = after ? outcome : "중앙 거점";
  $("action-text").textContent = after ? "명령 보기" : "판정 보기";
  $("action-icon").setAttribute("href", after ? "#i-back" : "#i-next");
  $("command").dataset.phase = state.phase;
  $("command").style.setProperty("--result-color", colors[sideOf(board.actors.center)]);
  for (const [which, actor, strength] of [["attack", entering, a], ["defense", defending, d]]) {
    const box = $(which + "-box"), side = sideOf(actor);
    box.dataset.side = side;
    $(which + "-mark").setAttribute("href", "#hud-" + side);
    const caption = (side === "zombie" ? "좀비 " : "인간 ") + (which === "attack" ? "공격" : "방어");
    $(which + "-label").textContent = caption;
    const info = caption + " " + strength;
    box.title = info; box.setAttribute("aria-label", info); box.setAttribute("role", "img");
    $(which + "-num").textContent = strength;
  }
  $("map-desc").textContent = name + ". " + board.ex[state.phase].join(". ");
  if (announce) $("announcement").textContent = name + ". " + phase + ". 공격 " + a + ", 방어 " + d + ". " + (after ? outcome : "중앙 거점");
  for (const button of document.querySelectorAll("[data-case]")) button.setAttribute("aria-pressed", button.dataset.case === state.example);
  updateMarkers();
  playTo(after ? 1 : 0, animate);
  if (camera.width) paintCamera();
  if (state.region) showRegion();
}

prepareMap();
prepareChoices();
render();
fitView(true);
new ResizeObserver(() => fitView(true)).observe(atlas);

for (const key of ["menu", "tools"]) {
  $(key + "-toggle").addEventListener("click", e => {
    if (state.overlay === key) { closeOverlay(); return; }
    overlay(key);
    if (e.detail === 0) {
      const first = key === "menu" ? $("menu-panel").querySelector('[aria-selected="true"]') : $("zoom-in");
      (first.disabled ? $("fit") : first).focus({preventScroll: true});
    }
  });
}
for (const dismiss of document.querySelectorAll("[data-dismiss]")) dismiss.addEventListener("click", () => closeOverlay(true));
for (const key of ["cases", "guide"]) {
  const tab = $("tab-" + key);
  tab.addEventListener("click", () => setTab(key));
  tab.addEventListener("keydown", e => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    setTab(e.key === "Home" ? "cases" : e.key === "End" ? "guide" : (key === "cases" ? "guide" : "cases"), true);
  });
}
$("phase-action").addEventListener("click", () => {
  if (state.overlay !== "region") closeOverlay();
  state.phase = state.phase === "before" ? "after" : "before"; render(true, true);
});
reducedMotion.addEventListener("change", () => { if (reducedMotion.matches && frame) playTo(board.after ? 1 : 0, false); });
document.addEventListener("visibilitychange", () => { if (document.hidden && frame) playTo(board.after ? 1 : 0, false); });
$("zoom-in").addEventListener("click", () => zoomMiddle(1.25));
$("zoom-out").addEventListener("click", () => zoomMiddle(.8));
$("fit").addEventListener("click", () => { fitView(); closeOverlay(true); });
document.addEventListener("keydown", e => { if (e.key === "Escape") closeOverlay(true); });

atlas.addEventListener("keydown", e => {
  const id = e.target.closest("[data-pick]")?.dataset.pick;
  if (id && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toggleRegion(id, true); return; }
  const directions = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
  if (directions[e.key]) {
    e.preventDefault();
    const [dx, dy] = directions[e.key], step = 64 / (camera.base * camera.zoom);
    camera.x += dx * step; camera.y += dy * step;
    limitCamera(); paintCamera();
  } else if (["+", "=", "-", "Home"].includes(e.key)) {
    e.preventDefault();
    if (e.key === "Home") fitView();
    else zoomMiddle(e.key === "-" ? .8 : 1.25);
  }
});

let hot = null;
function highlight(id) {
  if (hot === id) return;
  if (hot) cells[hot].cell.classList.remove("is-hot");
  hot = id || null;
  if (hot) cells[hot].cell.classList.add("is-hot");
}
atlas.addEventListener("pointerover", e => {
  if (e.pointerType === "mouse" && !e.buttons) highlight(e.target.closest("[data-pick]")?.dataset.pick);
});
atlas.addEventListener("pointerleave", () => highlight(null));
atlas.addEventListener("wheel", e => {
  e.preventDefault();
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? camera.height : 1;
  zoomFrom(Math.exp(-clamp(e.deltaY * unit, -450, 450) * .0023), pixelPoint(e));
}, {passive: false});

const pointers = new Map();
let dragged = false, blockClick = false;
function twoFingers() {
  const [a, b] = [...pointers.values()].map(p => p.current);
  return {middle: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], distance: Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]))};
}
function startDrag() {
  if (dragged) return;
  dragged = true; blockClick = true;
  closeOverlay(); highlight(null); atlas.classList.add("dragging");
  for (const id of pointers.keys()) atlas.setPointerCapture(id);
}
atlas.addEventListener("pointerdown", e => {
  if (e.button !== 0 || pointers.size >= 2) return;
  if (!pointers.size) { dragged = false; blockClick = false; }
  const point = pixelPoint(e);
  pointers.set(e.pointerId, {start: point, current: point});
  if (pointers.size === 2) startDrag();
});
atlas.addEventListener("pointermove", e => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const point = pixelPoint(e), last = p.current;
  const two = pointers.size === 2, from = two ? twoFingers() : null;
  p.current = point;
  if (two) {
    const to = twoFingers();
    zoomFrom(to.distance / from.distance, from.middle, to.middle);
  } else {
    if (!dragged && Math.hypot(point[0] - p.start[0], point[1] - p.start[1]) < 5) return;
    const prev = dragged ? last : p.start;
    startDrag(); zoomFrom(1, prev, point);
  }
});
function endPointer(e) {
  pointers.delete(e.pointerId);
  if (!pointers.size) atlas.classList.remove("dragging");
}
document.addEventListener("pointerup", endPointer);
document.addEventListener("pointercancel", endPointer);
atlas.addEventListener("click", e => {
  if (blockClick) { blockClick = false; return; }
  const id = e.target.closest("[data-pick]")?.dataset.pick;
  if (id) toggleRegion(id);
  else closeOverlay();
});
