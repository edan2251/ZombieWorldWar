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
    after: ["서부 무리가 중앙을 점령", "서부 묘지 문양이 중앙 거점에 놓입니다. 북부 무리는 지원한 자리에 남고, 밀려난 인간 수비대는 비어 있던 동부로 퇴각합니다."]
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

const svgNS = "http://www.w3.org/2000/svg";
const colors = { zombie: "#27594b", human: "#994e37", retreat: "#56645a" };
const texture = { west: "west-ink", north: "north-ink", human: "human-ink" };
const terrainFill = { west: "#b2c9b1", north: "#c5d3b9", human: "#e7c6ad", quiet: "#eee9d6" };
const atlas = document.getElementById("atlas");
const defs = atlas.querySelector("defs");
const base = document.getElementById("base-layer");
const orders = document.getElementById("order-layer");
const units = document.getElementById("unit-layer");
const cellLayers = {};
const state = { example: "advance", phase: "before" };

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

function prepareMap() {
  for (const [name, color] of Object.entries(colors)) {
    const marker = make(defs, "marker", { id: "arrow-" + name, viewBox: "0 0 10 8", refX: 9, refY: 4, markerWidth: 4.5, markerHeight: 4.5, orient: "auto" });
    make(marker, "path", { d: "M0 0 10 4 0 8 2.5 4Z", fill: color });
    const diamond = make(defs, "marker", { id: "help-" + name, viewBox: "0 0 10 10", refX: 5, refY: 5, markerWidth: 3.5, markerHeight: 3.5, orient: "auto" });
    make(diamond, "path", { d: "M5 1 9 5 5 9 1 5Z", fill: "#f4eedc", stroke: color, "stroke-width": 1.8 });
  }
  make(base, "rect", { width: 820, height: 490, fill: "#e1e6d7" });
  make(base, "rect", { width: 820, height: 490, fill: "url(#sea-stipple)" });
  for (const id of ["ESP", "PRT", "FRA", "MAR", "DZA", "AND"]) {
    const d = coastlines[id].main + coastlines[id].rest;
    make(base, "path", { d, fill: "none", stroke: "#b1c0af", "stroke-width": 7, opacity: .46, "stroke-linejoin": "round" });
  }
  for (const id of ["FRA", "MAR", "DZA", "AND", "ESP", "PRT"]) {
    make(base, "path", { d: coastlines[id].main + coastlines[id].rest, fill: "#e9e5d5", stroke: "#a4ad9c", "stroke-width": .9 });
  }
  for (const id of ["PRT", "ESP"]) {
    const clip = make(defs, "clipPath", { id: "coast-" + id });
    make(clip, "path", { d: coastlines[id].main });
  }
  for (const [id, region] of Object.entries(regions)) {
    const layer = make(base, "g", { "clip-path": "url(#coast-" + region.country + ")" });
    const fill = make(layer, "polygon", { points: region.polygon });
    const grain = make(layer, "polygon", { points: region.polygon, stroke: "#92977f", "stroke-width": 1.1 });
    cellLayers[id] = { fill, grain };
  }
  make(base, "rect", { width: 820, height: 490, fill: "url(#field-grid)" });
  for (const id of ["ESP", "PRT"]) {
    make(base, "path", { d: coastlines[id].main, fill: "none", stroke: "#586952", "stroke-width": 1.65, "stroke-linejoin": "round" });
  }
  label(base, 64, 266, "Atlántico", "atlas-water-name");
  label(base, 677, 331, "Mediterráneo", "atlas-water-name");
  const portugal = label(base, 156, 252, "PORTUGAL", "atlas-country");
  portugal.setAttribute("transform", "rotate(-80 156 252)");
  label(base, 475, 101, "ESPAÑA", "atlas-country");
  label(base, 677, 43, "FRANCE", "atlas-country");
  for (const lon of [-10, -6, -2, 2, 6]) {
    const x = 403 + (lon + 3.3) * 43.7;
    make(base, "path", { d: "M" + x + " 0v5", stroke: "#748477" });
    label(base, x, 15, Math.abs(lon) + "°" + (lon < 0 ? "W" : "E"), "atlas-tick");
  }
  const compass = make(base, "g", { id: "map-compass", transform: "translate(65 69)" });
  label(compass, 0, -22, "N", "atlas-tick");
  make(compass, "circle", { r: 14, fill: "none", stroke: "#93a291", "stroke-width": .7 });
  make(compass, "path", { d: "M0-19 7 6 0 2 -7 6Z", fill: "#3c5849" });
  make(compass, "path", { d: "M0-15V1l5 3Z", fill: "#f7f2df" });
  make(compass, "path", { d: "M0 5v13M-19 0h8m22 0h8", stroke: "#6e7e6e", "stroke-width": 1 });
  const scale = make(base, "g", { transform: "translate(27 455)" });
  make(scale, "path", { d: "M0 0v5h50V0M25 3v2", fill: "none", stroke: "#617465", "stroke-width": 1.3 });
  label(scale, 25, 19, "100 km", "atlas-tick");
}

function sideOf(unit) {
  return unit === "human" || unit === "militia" ? "human" : "zombie";
}

function bezier(a, b, bend) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const control = [(a[0] + b[0]) / 2 - dy * bend, (a[1] + b[1]) / 2 + dx * bend];
  return t => [0, 1].map(i => (1 - t) ** 2 * a[i] + 2 * t * (1 - t) * control[i] + t * t * b[i]);
}

function route(start, end, type, side, bend = 0, finishGap = 25) {
  const curve = bezier(start, end, bend);
  const distance = Math.hypot(end[0] - start[0], end[1] - start[1]);
  const first = 22 / distance, last = 1 - finishGap / distance;
  // Sample the curve after trimming the ends to keep the marks outside the unit tokens.
  const points = Array.from({ length: 19 }, (_, i) => curve(first + (last - first) * i / 18).map(n => n.toFixed(1)).join(" "));
  const d = "M" + points.join(" L");
  make(orders, "path", { d, class: "order-shadow" });
  make(orders, "path", { d, class: "order-line " + type, stroke: colors[side], "marker-end": "url(#" + (type === "support" ? "help-" : "arrow-") + side + ")" });
  return curve;
}

function drawToken(id, region, actor) {
  const [x, y] = region.at;
  const g = make(units, "g", { transform: "translate(" + x + " " + y + ")" });
  if (actor) {
    const token = make(g, "g", { class: "asset-" + actor });
    make(token, "circle", { r: 21, class: "unit-halo" });
    const d = sideOf(actor) === "zombie" ? "M-15 15V-3a15 15 0 0 1 30 0v18ZM-17 16h34v4h-34Z" : "M0-18l16 6v13q-1 9-16 17Q-15 10-16 1v-13Z";
    make(token, "path", { d, class: "token-body" });
    make(token, "use", { href: "#sign-" + actor, class: "token-sign" });
  } else if (region.grave) {
    make(g, "path", { d: "M-8 7V-2a8 8 0 0 1 16 0V7ZM-10 10h20", fill: "#f4efdc", stroke: "#627a65", "stroke-width": 1.6 });
  } else {
    make(g, "circle", { r: 3.5, fill: "#f7f0dc", stroke: "#637664", "stroke-width": 1.3 });
  }
  label(g, 0, actor ? 37 : 26, region.label, "place-label");
  if (id === "north") {
    const mage = make(g, "g", { class: "asset-mage", transform: "translate(33 -17)" });
    make(mage, "path", { d: "M0-13 12 0 0 13-12 0Z", class: "token-body" });
    make(mage, "use", { href: "#sign-mage", class: "token-sign" });
    label(mage, 16, 4, "술사", "small-caption", "start");
  }
}

function renderMap(example, after, success) {
  orders.replaceChildren();
  units.replaceChildren();
  const actors = { ...example.actors };
  const movingActor = actors[example.mover];
  const attackSide = sideOf(movingActor);
  const territory = { west: "west", north: "north", southwest: "quiet", east: "quiet", south: "quiet", center: actors.center };
  for (const [id, actor] of Object.entries(actors)) territory[id] = sideOf(actor) === "human" ? "human" : actor;
  const target = regions.center.at;
  if (!after) {
    const attack = route(regions[example.mover].at, target, "move", attackSide, -.1);
    for (const id of example.attackHelp) route(regions[id].at, attack(.74), "support", attackSide, id === "southwest" ? -.18 : .03, 2);
    for (const id of example.defenseHelp) route(regions[id].at, target, "support", sideOf(actors[id]), -.12);
  } else if (success) {
    route(regions[example.mover].at, target, "move", attackSide, -.1);
    route(target, regions[example.retreat].at, "retreat", "retreat", .14);
    actors[example.retreat] = actors.center;
    delete actors[example.mover];
    actors.center = movingActor;
    territory.center = attackSide === "human" ? "human" : movingActor;
    territory[example.retreat] = sideOf(actors[example.retreat]) === "human" ? "human" : actors[example.retreat];
  }
  for (const [id, region] of Object.entries(regions)) {
    const owner = territory[id];
    cellLayers[id].fill.setAttribute("fill", terrainFill[owner]);
    cellLayers[id].grain.setAttribute("fill", texture[owner] ? "url(#" + texture[owner] + ")" : "none");
    drawToken(id, region, actors[id]);
  }
}

function setText(id, value) { document.getElementById(id).textContent = value; }

function render() {
  const ex = cases[state.example];
  const after = state.phase === "after";
  const a = 1 + ex.attackHelp.length, d = 1 + ex.defenseHelp.length;
  const attacking = sideOf(ex.actors[ex.mover]), defending = sideOf(ex.actors.center);
  const faction = { zombie: "좀비", human: "인간" };
  const [title, copy] = ex[state.phase];
  document.getElementById("attack-box").dataset.side = attacking;
  document.getElementById("defense-box").dataset.side = defending;
  setText("attacker", faction[attacking] + " 공격");
  setText("defender", faction[defending] + " 방어");
  setText("attack-num", a);
  setText("defense-num", d);
  setText("attack-math", "진입 1 + 지원 " + ex.attackHelp.length);
  setText("defense-math", ex.defenseHelp.length ? "수비 1 + 지원 " + ex.defenseHelp.length : "수비 1");
  setText("result-title", title);
  setText("result-body", copy);
  setText("case-meta", (after ? "판정 후" : "명령 배치") + " · 중앙 거점");
  setText("atlas-desc", title + ". " + copy);
  const list = document.getElementById("orders-list");
  list.replaceChildren();
  const addOrder = (side, description) => {
    const item = document.createElement("li");
    item.dataset.side = side;
    item.textContent = description;
    list.appendChild(item);
  };
  const places = ids => ids.map(id => regions[id].label.replace(" 구역", "")).join(" · ");
  addOrder(attacking, places([ex.mover]) + " → 중앙 진입");
  addOrder(attacking, places(ex.attackHelp) + " → 진입 지원");
  if (ex.defenseHelp.length) addOrder(defending, places(ex.defenseHelp) + " → 중앙 방어 지원");
  else addOrder(defending, "중앙 수비대 → 제자리 방어");
  for (const button of document.querySelectorAll("[data-case]")) button.setAttribute("aria-pressed", button.dataset.case === state.example);
  for (const button of document.querySelectorAll("[data-phase]")) button.setAttribute("aria-pressed", button.dataset.phase === state.phase);
  renderMap(ex, after, a > d);
}

prepareMap();
for (const button of document.querySelectorAll("[data-case]")) {
  button.addEventListener("click", () => { state.example = button.dataset.case; render(); });
}
for (const button of document.querySelectorAll("[data-phase]")) {
  button.addEventListener("click", () => { state.phase = button.dataset.phase; render(); });
}
const smallMap = window.matchMedia("(max-width: 510px)");
function fitMap() {
  atlas.setAttribute("viewBox", smallMap.matches ? "95 0 645 490" : "0 0 820 490");
  document.getElementById("map-compass").setAttribute("transform", smallMap.matches ? "translate(130 72)" : "translate(65 69)");
}
smallMap.addEventListener("change", fitMap);
fitMap();
render();
