import {HUMAN,createCampaign,isHorde,isZombie,isSea,spot,crossing,occupantMap,neighbours,sourceStyle,zombieHeld,validOrder,zombieOrders,humanOrders,humanFronts,COUNTERATTACK_AT,resolveTurn,mageReach,adjudicate,validMageSupport,campOf,seasonOf,seasonName} from "./campaign-rules.mjs?v=10";
import {restoreSave} from "./campaign-save.mjs?v=8";
import {CampaignView,pawnName,pawnMark} from "./campaign-view.mjs?v=10";

const response=await fetch(new URL("./campaign-map.json?v=6",import.meta.url));
if(!response.ok)throw Error("Map HTTP "+response.status);
const world=await response.json(),{regions,countries,seas}=world;
const $=id=>document.getElementById(id), key="zww.campaign.1";
const practice=new URLSearchParams(location.search).has("practice");
const storage=()=>practice?sessionStorage:localStorage;
// Korean particles follow the last syllable: 독일이 / 프랑스가, 포즈난을 / 파리를.
const batchim=w=>{const c=w.charCodeAt(w.length-1)-0xAC00;return c>=0&&c<11172&&c%28!==0;};
const josa=(w,a,b)=>w+(batchim(w)?a:b);
const campName=c=>world.camps[campOf(world,c)];
// "독일 · 추축국" or, for a colony, "영국령 인도 · 영국 식민지 · 연합국".
const polityLine=c=>countries[c].name+(countries[c].power?" · "+countries[countries[c].power].name+" 식민지":"")+" · "+campName(c);
const title=id=>regions[id]?.name||seas[id]?.name||(id?.startsWith("fallen:")?countries[id.slice(7)].name:id);
function load(){try{return restoreSave(world,storage().getItem(key));}catch{return null;}}
const loaded=load();
let state=loaded?.state||createCampaign(world),draft=loaded?.draft||{},mageTo=loaded?.mageTo||null;
let selection=null,panel=null,tab="forces",locked=false,saveFailed=false;
const restartDialog=$("restart-dialog");
let ours={},humans={},occupied={},fronts={},forecast=null,reach=new Set();
// Human orders read only the turn-start board, so adjudicating them against our draft forecasts the turn exactly.
function refresh(){
  ours=zombieOrders(world,state,draft);
  const mage=validMageSupport(world,state,draft.mage)?{mage:draft.mage}:{};
  forecast=state.ending?null:adjudicate(world,state,{...humans,...ours,...mage});
}
const issuedCount=()=>Object.keys(draft).filter(id=>id!=="mage").length;
function plan(){
  occupied=occupantMap(state);fronts=humanFronts(world,state);humans=humanOrders(world,state,fronts);
  for(const [id,order] of Object.entries(draft)){
    if(id==="mage"){if(!validMageSupport(world,state,order))delete draft.mage;continue;}
    if(!isHorde(state.units[id])||!validOrder(world,state,state.units[id],order))delete draft[id];
  }
  reach=mageReach(world,state);
  if(mageTo&&!reach.has(mageTo))mageTo=null;
  refresh();
}
plan();
const aim=u=>{const o=ours[u.id];return o?.type==="move"?o.to:u.at;};
// Drop on its own district: hold. On a district another horde is attacking: support that attack.
// On a neighbouring horde that stays: support its defence. Anywhere else next door: move or attack.
function commandFor(u,at){
  if(at===u.at)return {type:"hold"};
  const leader=Object.keys(draft).map(id=>state.units[id]).find(v=>v&&v.id!==u.id&&draft[v.id].type==="move"&&draft[v.id].to===at);
  const ally=occupied[at],options=[];
  if(leader)options.push({type:"support",unit:leader.id,to:at});
  if(isZombie(ally)&&ally.id!==u.id&&aim(ally)===at)options.push({type:"support",unit:ally.id,to:at});
  options.push({type:"move",to:at});
  return options.find(o=>validOrder(world,state,u,o))||null;
}
function commandName(order,u=null){
  if(order.type==="hold")return "수비";
  const target=occupied[order.to];
  if(order.type==="support")return state.units[order.unit]?.at!==order.to?"지원 공격":target?.kind==="bridge"?"다리 지원":"지원 수비";
  if(isSea(world,order.to))return target?"해군 공격 · 다리 놓기":"다리 놓기";
  const over=u&&crossing(world,u.at,order.to)?"다리 건너 ":"";
  return over+(isHorde(target)?"교대 이동":zombieHeld(state,order.to)?"이동":"공격");
}
function graveLine(){
  const all=Object.keys(state.graves),near=all.filter(at=>at===state.mage||reach.has(at));
  return "잠든 묘지 "+all.length+"곳 · 주술사가 닿는 곳 "+near.length;
}
// Dropping the mage: on itself, wait (a rite on a grave); on a district a horde attacks, back that attack;
// on a zombie unit the humans attack (or a bridge), back its defence; anywhere else in reach, move.
function mageCommand(at){
  if(at===state.mage)return {kind:"stay"};
  const leader=Object.keys(draft).map(id=>state.units[id]).find(v=>isHorde(v)&&draft[v.id].type==="move"&&draft[v.id].to===at);
  const support=unit=>{const o={type:"support",unit:unit.id,to:at};return validMageSupport(world,state,o)?{kind:"support",order:o}:null;};
  const attack=leader&&support(leader);if(attack)return attack;
  const ally=occupied[at],threatened=Object.values(humans).some(o=>o.type==="move"&&o.to===at);
  if(isZombie(ally)&&aim(ally)===at&&(threatened||ally.kind==="bridge")){const hold=support(ally);if(hold)return hold;}
  return reach.has(at)?{kind:"move"}:null;
}
const mageLabel=(c,at)=>!c?null:c.kind==="stay"?(state.graves[at]?"대기 · 의식":"대기"):c.kind==="support"?(state.units[c.order.unit].at===at?"수비 지원":"공격 지원")
  :occupied[at]&&!isZombie(occupied[at])?"이동 · 체포 위험":"이동";
function moveMage(at){
  const c=mageCommand(at);
  if(!c){note("주술사는 이어진 좀비 땅과 다리를 지나 그 너머 한 구역까지 이동하고, 닿는 곳의 무리를 지원합니다.");return;}
  delete draft.mage;mageTo=null;
  if(c.kind==="move")mageTo=at;else if(c.kind==="support")draft.mage=c.order;
  refresh();save();selection=null;panel=null;
  const fight=c.kind==="support"&&forecast.battles.find(b=>b.at===at);
  note(c.kind==="move"?"주술사 이동 → "+title(at)+(occupied[at]&&!isZombie(occupied[at])?" · 체포 위험":"")
    :c.kind==="support"?"주술사 "+mageLabel(c,at)+" → "+title(at)+(fight?" · 예상 "+fight.attack+" : "+fight.defense:"")
    :"주술사 대기 · "+title(at)+(state.graves[at]?" · 한 턴 뒤 무리가 깨어납니다":""));
  render();
}
const command={
  can:(kind,id)=>!locked&&!state.ending&&(kind==="mage"||isHorde(state.units[id])),
  target(kind,id,at){
    if(kind==="mage")return mageLabel(mageCommand(at),at);
    const u=state.units[id];
    if(at===u.at)return "수비";
    const order=commandFor(u,at);return order?commandName(order,u):null;
  },
  start(kind,id){
    selection=kind==="mage"?{type:"mage",id:state.mage}:{type:"unit",id};panel=null;render();
  },
  finish(kind,id,at){
    if(kind==="mage"){moveMage(at);return;}
    const u=state.units[id],order=commandFor(u,at);
    if(order)assign(u,order);else{note("이웃한 땅이나 해안의 바다 구역으로만 화살표를 그릴 수 있습니다. 바다 건너는 시체 다리로 이어진 곳만 갑니다.");selection=null;render();}
  },
  cancel(){selection=null;render();}
};
const view=new CampaignView(world,pick,command);
function save(){
  try{storage().setItem(key,JSON.stringify({state,draft,mageTo}));saveFailed=false;}
  catch{saveFailed=true;}
}
function note(message){$("field-note").textContent=message;}
function el(parent,tag,cls,text){
  const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;parent.append(n);return n;
}
function button(parent,text,action,cls="field-minor"){
  const b=el(parent,"button",cls,text);b.type="button";b.addEventListener("click",action);return b;
}
function glyph(parent,id,cls=""){
  const ns="http://www.w3.org/2000/svg",s=document.createElementNS(ns,"svg"),u=document.createElementNS(ns,"use");
  s.setAttribute("viewBox","-24 -24 48 48");s.setAttribute("aria-hidden","true");s.setAttribute("class",cls);u.setAttribute("href","#"+id);s.append(u);parent.prepend(s);
}
function details(parent,label,text){const d=el(parent,"details");el(d,"summary","",label);el(d,"p","",text);return d;}
function clear(){
  selection=null;panel=null;
  $("field-zoom").hidden=true;$("field-compass").setAttribute("aria-expanded","false");render();
}
function select(type,id,focus=false){
  selection={type,id};panel="info";
  const at=type==="mage"?state.mage:type==="unit"?state.units[id].at:id;
  if(focus)view.focus(at);render();
}
function menu(which=tab){selection=null;panel="menu";tab=which;render();}
function orderText(unit,order) {
  if(!order||order.type==="hold")return order?.auto?"수비 (기본)":"수비";
  if(order.type==="move"){
    const verb=({pursue:"단서 수색",retake:"탈환",march:"전선 이동",advance:"공격",cut:"다리 끊기",hunt:"다리 추적",war:"침공"})[order.intent]
      ||(isHorde(unit)?commandName(order,unit):"공격");
    return verb+" → "+title(order.to);
  }
  if(order.type==="support"){
    const ally=state.units[order.unit],kind=isHorde(unit)?commandName(order,unit):ally?.at===order.to?"지원 수비":"지원 공격";
    return kind+" → "+title(order.to)+(forecast?.cuts.includes(unit.id)?" · 끊김":"");
  }
  return "대기";
}
function assign(u,order){
  if(locked||state.ending)return;
  if(order&&!validOrder(world,state,u,order)){note("이 구역에는 그 명령을 내릴 수 없습니다.");return;}
  delete draft[u.id];if(order)draft[u.id]=order;
  // Supports follow the order they back: once that order points elsewhere they are withdrawn.
  let dropped=0;
  for(const [id,o] of Object.entries(draft))if(o.type==="support"&&o.unit===u.id){
    const now=order?.type==="move"?order.to:u.at;if(now!==o.to){delete draft[id];dropped++;}
  }
  refresh();save();
  const fight=forecast.battles.find(b=>b.at===(order?.type==="move"||order?.type==="support"?order.to:u.at));
  const odds=fight&&(isHorde(state.units[fight.attacker])?" · 예상 "+fight.attack+" : "+fight.defense+(fight.winner?" 점령":" 막힘"):" · 예상 수비 "+fight.defense+" : "+fight.attack+(fight.winner?" 함락":" 버팀"));
  note(title(u.at)+" · "+orderText(u,ours[u.id])+(odds||"")+(dropped?" · 지원 "+dropped+"개 해제":"")+"  |  무리 명령 "+issuedCount()+"/"+Object.keys(ours).length);
  selection=null;panel=null;render();
}
function pick(type,id){
  if(locked)return;
  if(type==="none"){clear();return;}
  if(type==="cluster"){select("tile",id,true);return;}
  if(type==="mage"){select("mage",state.mage);return;}
  const chosen=selection?.type==="unit"?state.units[selection.id]:null;
  const hit=type==="pawn"?state.units[id]:null,at=hit?.at||id;
  if(!spot(world,at))return;
  if(isHorde(hit)&&selection?.type==="mage"){select("unit",hit.id);return;}
  if(!state.ending&&selection?.type==="mage"){moveMage(at);return;}
  if(chosen&&!state.ending){
    if(at===chosen.at){select("unit",isHorde(hit)?hit.id:chosen.id);return;}
    const order=commandFor(chosen,at);
    if(order){assign(chosen,order);return;}
    if(isHorde(occupied[at])){select("unit",isHorde(hit)?hit.id:occupied[at].id);return;}
    note("밝은 테두리의 이웃 땅을 누르거나 말을 끌어 화살표를 그리세요.");return;
  }
  if(isHorde(hit))select("unit",hit.id);else select("tile",at);
}
function eventText(e){
  const place=e.at?title(e.at):"";
  switch(e.type){
    case "caught":return place+"에서 주술사가 체포되었습니다.";
    case "won":return "세계의 모든 대표 거점을 정복했습니다.";
    case "mage":return "주술사 이동 · "+place;
    case "ritual":return place+" · 의식 1/2";
    case "awake":return place+" 묘지에서 무리가 깨어나고 묘지가 사라졌습니다.";
    case "reinforce":return place+" 묘지에서 후속 무리가 깨어났습니다.";
    case "extinct":return place+" 출신 무리 해산";
    case "converted":return countries[e.country].name+"의 마지막 인간 부대 전멸 · 좀비 세력 편입";
    case "muster":return countries[e.country].name+" 좀비 무리 합류 · "+place;
    case "link":return e.sources.map(title).join(" · ")+" 묘지 연결";
    case "break":return place+"의 묘지 연결이 끊겼습니다.";
    case "conquered":return countries[e.country].name+" 정복";
    case "liberated":return countries[e.country].name+" · 인간이 대표 거점을 탈환";
    case "disband":return place+" · "+pawnName({kind:e.kind})+" 해산";
    case "advance":return place+" 함락 · "+e.attack+" 대 "+e.defense;
    case "invade":return josa(countries[e.attacker].name,"이","가")+" "+josa(place,"을","를")+" 쳐 "+countries[e.defender].name+" 부대를 몰아냈습니다 · "+e.attack+" 대 "+e.defense;
    case "repelled":return josa(countries[e.defender].name,"이","가")+" "+place+"에서 "+countries[e.attacker].name+"의 침공을 막았습니다 · "+e.defense+" 대 "+e.attack;
    case "blocked":return place+" 공격 막힘 · "+e.attack+" 대 "+e.defense;
    case "grave-made":return place+" 거점이 잠든 묘지가 되었습니다.";
    case "seat-restored":return place+" · 인간이 되찾아 다시 거점이 되었습니다.";
    case "space":return place+" · 묘지 위에 무리가 서 있어 깨어나지 못했습니다.";
    case "bridge":return place+"에 시체 다리를 놓았습니다.";
    case "bridge-lost":return place+"의 시체 다리가 끊겼습니다.";
    case "cross":return title(e.from)+" → "+place+" 다리 건너 상륙";
    case "stranded":return title(e.from)+" 무리 · 다리가 끊겨 "+place+"로 건너지 못했습니다.";
    case "retreat":return title(e.from)+" → "+place+" 퇴각";
    case "spread":return place+" 점령";
    case "alert":return countries[e.country].name+" · 반격 개시";
    default:return "양측이 위치를 지켰습니다.";
  }
}
// A sea zone: who stands there, the fight expected this turn and the coasts it reaches.
function renderSea(p,at,v){
  const z=seas[at];
  el(p,"p","field-topline","바다 구역 · 해안 "+z.coast.length+"곳");
  const header=el(p,"div","field-info-head");el(header,"h2","",z.name);
  button(header,"×",clear,"icon-button").setAttribute("aria-label","선택 닫기");
  const line=(text,cls="")=>el(p,"p","field-info-line "+cls,text);
  line(v?(v.kind==="bridge"?"시체 다리 · 좀비 무리는 이 다리를 건너 이어진 해안 어디로든 갑니다.":countries[v.home].name+" 해군 · "+orderText(v,humans[v.id])):"빈 바다 · 해안의 무리를 끌어 오면 다리가 됩니다.");
  const fight=forecast?.battles.find(b=>b.at===at);
  if(fight)line("이번 턴 예상 · 공격 "+fight.attack+" : 수비 "+fight.defense+" · "+(fight.winner?"함락":"버팀"),"field-order-name");
  line("이웃 바다 · "+z.sea.map(title).join(", "));
  const opts=el(p,"details","field-options");el(opts,"summary","","닿는 해안 "+z.coast.length);
  for(const id of z.coast){const b=button(opts,title(id),()=>select("tile",id,true),"field-row");el(b,"small","",countries[regions[id].country].name+(zombieHeld(state,id)?" · 좀비 땅":""));}
}
function renderInfo(){
  const p=$("field-info");p.replaceChildren();
  const sel=selection,u=sel.type==="unit"?state.units[sel.id]:null;
  const at=sel.type==="mage"?state.mage:u?.at||sel.id,v=occupied[at];
  if(isSea(world,at)){renderSea(p,at,v);return;}
  const r=regions[at],grave=state.graves[at];
  el(p,"p","field-topline",polityLine(r.country)+(countries[r.country].seat===at?" · ★ 대표 거점":"")+(r.coast.length?" · 해안":""));
  const header=el(p,"div","field-info-head");
  el(header,"h2","",sel.type==="mage"?"주술사 · "+r.name:u?title(u.home)+" 무리":r.name);
  button(header,"×",clear,"icon-button").setAttribute("aria-label","선택 닫기");
  const line=(text,cls="")=>el(p,"p","field-info-line "+cls,text);
  let actions;
  if(sel.type==="mage"){
    const m=draft.mage;
    line(mageTo?"이동 → "+title(mageTo):m?(state.units[m.unit]?.at===m.to?"수비 지원":"공격 지원")+" → "+title(m.to)+(forecast?.cuts.includes("mage")?" · 끊김":"")
      :grave?(occupied[at]?"묘지 위에 무리가 서 있어 깨어나지 못합니다.":"이번 턴을 머무르면 이 묘지에서 무리 하나가 깨어납니다."):"대기","field-order-name");
    line("주술사는 한 턴에 하나만 합니다 · 이동, 지원, 머무르기(묘지 의식). 공격하는 땅이나 위협받는 무리로 끌면 지원합니다.");
    actions=el(p,"div","field-actions");
    if(!state.ending&&(mageTo||m))button(actions,mageTo?"이동 취소":"지원 취소",()=>moveMage(at));
  }else if(u){
    line(r.name+" · "+orderText(u,ours[u.id]),"field-order-name");
    actions=el(p,"div","field-actions");
    if(!state.ending){
      button(actions,"수비",()=>assign(u,{type:"hold"}));
      if(draft[u.id])button(actions,"명령 취소",()=>assign(u,null));
    }
  }else{
    const owner=state.owners[at];
    line((owner===HUMAN?"인간 점령":owner?title(owner)+" 세력":"미점령지")+(v?" · "+(isHorde(v)?"좀비 무리":countries[v.home].name+" "+pawnName(v)):" · 주둔 없음"));
    const fight=forecast?.battles.find(b=>b.at===at);
    if(fight)line("이번 턴 예상 · 공격 "+fight.attack+" : 수비 "+fight.defense+" · "+(fight.winner?"함락":"막힘"),"field-order-name");
    if(countries[r.country].seat===at)line(zombieHeld(state,at)?"좀비가 차지한 거점 · 인간이 되찾으면 다시 거점이 됩니다.":"대표 거점 · 좀비가 차지하면 잠든 묘지가 됩니다.");
    if(v&&!isHorde(v)){
      const front=fronts[v.home];
      line(front?.active?"인간 대응 · 반격 중":"인간 대응 · 거점 방어 ("+(front?.tiles.length||0)+"/"+COUNTERATTACK_AT+"구역)");
      line("인간 명령 · "+orderText(v,humans[v.id]));
      if(v.kind==="search"&&state.intel[v.home]&&state.turn-state.intel[v.home].turn<=3)line("마지막 단서 · "+title(state.intel[v.home].at));
    }
    if(grave)line("잠든 묘지 · 주술사가 한 턴 머무르면 무리 하나가 깨어나고 묘지는 사라집니다.");
    actions=el(p,"div","field-actions");
    if(isHorde(v))button(actions,"무리 선택",()=>select("unit",v.id));
    if(state.mage===at)button(actions,"주술사 선택",()=>select("mage",at));
    if(view.camera.k<17)button(actions,"구역 확대",()=>{view.focus(at);render();});
  }
  if(sel.type==="tile"||state.ending)return;
  const opts=el(p,"details","field-options");
  if(u){
    el(opts,"summary","","이웃 구역");
    for(const id of neighbours(world,state,at)){
      const order=commandFor(u,id);if(!order)continue;
      const b=button(opts,title(id),()=>assign(u,order),"field-row");
      el(b,"small","",commandName(order,u)+(occupied[id]&&!isZombie(occupied[id])?" · "+pawnName(occupied[id]):state.graves[id]?" · 묘지":""));
    }
  }else{
    // Dormant graves first: they are where the mage is usually headed.
    const places=[...reach].sort((a,b)=>Number(Boolean(state.graves[b]))-Number(Boolean(state.graves[a]))||title(a).localeCompare(title(b),"ko"));
    el(opts,"summary","","갈 수 있는 구역 "+places.length);
    for(const id of places.slice(0,40)){
      const b=button(opts,title(id),()=>pick("tile",id),"field-row");
      el(b,"small","",occupied[id]&&!isHorde(occupied[id])?"인간 주둔 · 체포 위험":state.graves[id]?"잠든 묘지":zombieHeld(state,id)?"좀비 땅":"경계 너머");
    }
  }
}
function renderMenu(){
  for(const b of $("field-panel").querySelectorAll("[data-pane]"))b.setAttribute("aria-pressed",b.dataset.pane===tab);
  const p=$("field-content");p.replaceChildren();
  if(tab==="forces"){
    el(p,"p","field-order-name",graveLine());
    const bridges=Object.values(state.units).filter(u=>u.kind==="bridge");
    if(bridges.length)el(p,"p","","시체 다리 "+bridges.length+"개 · "+bridges.map(b=>title(b.at)).join(", "));
    const mage=button(p,"주술사",()=>select("mage",state.mage,true),"field-row");glyph(mage,"mark-mage","asset-mage");el(mage,"small","",title(state.mage));
    for(const u of Object.values(state.units).filter(isHorde)){
      const b=button(p,title(u.home)+" 무리",()=>select("unit",u.id,true),"field-row");glyph(b,"mark-"+pawnMark(u),"asset-"+sourceStyle(u.home));
      b.classList.toggle("is-planned",Boolean(draft[u.id]));b.dataset.unit=u.id;
      el(b,"small","",title(u.at)+" · "+(draft[u.id]?"✓ ":"")+orderText(u,ours[u.id]));
    }
    for(const [c,f] of Object.entries(state.fallen))if(!f.deployed)el(p,"p","",countries[c].name+" 무리 · 이어진 좀비 땅이 생기면 합류");
  }else if(tab==="log"){
    el(p,"p","field-order-name","정복 "+Object.keys(state.conquered).length+" / "+Object.keys(countries).length+" 국가·지역");
    if(!state.history.length)el(p,"p","","턴을 마치면 전투와 의식 결과가 기록됩니다.");
    for(const h of state.history){
      el(p,"div","field-log-turn",seasonName(h.turn)+" · "+h.turn+"턴");
      for(const e of h.events)button(p,eventText(e),()=>{if(e.at)select("tile",e.at,true);},"field-log-line");
    }
  }else{
    details(p,"1939년 가을","1939년 9월, 독일이 폴란드를 침공하며 전쟁이 시작되었습니다. 주술사는 중립국 포르투갈의 포르투에서 깨어납니다. 지도의 구역은 모두 도시이고, 나라는 1939년 국경을 따릅니다. ★은 나라의 대표 거점(수도)입니다. 한 턴은 한 계절입니다.");
    details(p,"한 턴의 행동","주술사는 한 턴에 하나만 합니다. 이어진 좀비 땅과 다리를 거쳐 그 너머 한 구역까지 이동하거나, 닿는 곳의 무리를 지원하거나, 머물러 묘지 의식을 합니다. 같은 턴에 모든 좀비 무리에 각각 명령 한 개를 내립니다. 말을 끌어 화살표를 그리거나, 말을 누른 뒤 땅을 누릅니다. 명령하지 않은 무리는 자기 땅을 수비합니다. 숫자 표시는 이번 턴의 예상 결과입니다.");
    details(p,"공격·수비·지원","한 구역에는 무리 하나만 섭니다. 말을 이웃 땅으로 끌면 이동·공격입니다. 다른 무리가 공격하는 땅으로 끌면 그 공격을 지원하고, 제자리를 지키는 이웃 무리 위로 끌면 그 수비를 지원합니다. 지원하는 무리는 움직이지 않습니다.");
    details(p,"판정","모든 명령은 동시에 처리됩니다. 무리 하나의 힘은 1이고 지원 하나마다 1이 더해집니다. 공격이 수비보다 크면 땅을 빼앗고, 같거나 작으면 막힙니다. 같은 곳에 들어가려는 힘이 같으면 모두 멈춥니다. 지원하는 부대가 다른 곳에서 공격받으면 지원이 끊깁니다. 지원받는 공격의 목표에서 오는 공격은 지원을 끊지 못합니다. 밀려난 부대는 빈 이웃 땅으로 퇴각하고, 갈 곳이 없으면 해산합니다.");
    details(p,"주술사의 지원","주술사를 다른 무리가 공격하는 땅으로 끌면 그 공격을, 인간이 공격해 오는 무리나 다리 위로 끌면 그 수비를 지원합니다. 힘은 다른 지원과 같은 1입니다. 주술사는 직접 공격하지 않습니다. 주술사가 선 구역이 공격받으면 지원이 끊깁니다. 지원한 턴에는 이동하지 않고 의식도 하지 않습니다.");
    details(p,"묘지와 거점","주술사가 잠든 묘지에서 다른 행동 없이 한 턴을 보내면 무리 하나가 깨어나고 그 묘지는 사라집니다. 묘지 위에 무리가 서 있으면 깨어나지 못합니다. 좀비가 나라의 대표 거점을 차지하면 그 거점은 잠든 묘지가 되고, 인간이 되찾으면 다시 거점이 됩니다. 그래서 거점을 새로 빼앗을 때마다 무리를 하나 더 얻을 수 있습니다. 포르투 묘지는 첫 무리를 이미 냈습니다.");
    details(p,"바다와 시체 다리","바다는 구역으로 나뉩니다. 해안의 무리를 이웃 바다 구역으로 끌면 무리 하나를 바쳐 시체 다리를 놓습니다. 다리는 움직이지도 공격하지도 않고 되돌릴 수도 없습니다. 다리가 해안에서 해안까지 이어지면, 무리는 그 위를 지나 한 턴에 건너편 해안까지 이동·공격합니다. 다리 끝의 빈 바다로 끌면 다리를 늘립니다. 주술사도 다리를 좀비 땅처럼 건너며, 열린 바다는 건너지 못합니다. 해안의 무리는 다리 위로 끌어 다리의 수비를 지원할 수 있습니다.");
    details(p,"다리 끊기와 해군","바다에 닿은 인간 부대는 다리를 공격해 끊을 수 있지만 바다로 나가지는 않습니다. 다리가 끊기면 그 턴에 그 다리를 지나던 이동은 실패합니다. 공격을 버티기만 하면 다리는 남습니다. 미국·영국·프랑스·일본·중국·러시아는 해군을 가지고 바다 구역을 오가며 다리를 쫓습니다. 해군이 있는 바다로 무리를 끌면 해군을 공격하고, 이기면 그 자리에 다리가 놓입니다.");
    details(p,"인간끼리의 전쟁","인간은 추축국(독일·이탈리아·일본), 연합국(영국·프랑스·폴란드·중화민국과 영연방), 소련, 중립국으로 나뉩니다. 추축국은 연합국을, 소련은 폴란드를 공격합니다. 공격하는 쪽은 이웃한 적 부대를 더 많은 지원으로 칠 수 있을 때 침공하고, 공격받는 쪽은 자기 땅에 들어온 적만 되칩니다. 같은 진영끼리만 지원하며, 좀비가 다가와 반격을 시작한 나라는 전쟁보다 좀비를 먼저 막습니다. 전쟁으로 마지막 부대를 잃은 나라도 좀비 세력으로 넘어옵니다.");
    details(p,"식민지","식민지는 본국과 같은 진영이지만 따로 정복하고 따로 좀비로 넘어옵니다. 영국령 인도를 정복해도 영국은 그대로 남습니다.");
    details(p,"인간 세력 전환","한 나라의 정규군·자경단·수색대가 모두 해산하면 그 나라 이름의 좀비 무리 한 개가 편입됩니다. 마지막 전투와 이어진 빈 좀비 땅에 합류하고, 자리가 없으면 생길 때까지 기다립니다. 한 나라는 한 번만 전환됩니다.");
    details(p,"인간 세력","처음에는 거점을 지키고, 위협받는 거점을 이웃 부대가 지원합니다. 자국과 바로 육로로 접한 땅까지 합쳐 좀비 점령지가 "+COUNTERATTACK_AT+"곳에 이르거나 자국 대표 거점이 함락되면 다음 턴부터 지원을 모아 반격합니다. 인간의 다음 명령은 지도에 화살표로 미리 보입니다. 정규군은 탈환에 나서고, 자경단은 움직이지 않고 지원하며, 수색대는 최근 3턴의 단서를 좇습니다.");
    details(p,"승리와 패배","대표 거점을 확보하고 그 나라 정규군이 모두 해산하면 국가를 정복합니다. 인간이 거점을 되찾으면 다시 탈환됩니다. 지도에 있는 국가·지역을 동시에 정복하면 승리합니다. 턴 판정 뒤 주술사가 인간과 같은 구역에 홀로 남으면 체포됩니다.");
    const a=el(p,"a","field-link","이베리아 판정 예시 ↗");a.href="?mode=examples";
  }
}
function render(){
  $("field-info").hidden=panel!=="info";$("field-panel").hidden=panel!=="menu";$("field-menu").setAttribute("aria-expanded",panel==="menu");
  $("field-location").textContent=countries[regions[state.mage].country].name+" · "+title(state.mage);
  const shown=seasonOf(state.ending?state.turn-1:state.turn);
  $("turn-year").textContent=shown.year+"년";$("turn-number").textContent=shown.season;
  const total=Object.keys(ours).length,issued=issuedCount();
  $("horde-count").textContent=total;$("issued-count").textContent=issued;
  const forceLabel="무리 명령 "+issued+"/"+total+" · 내 무리 열기";
  $("find-hordes").setAttribute("aria-label",forceLabel);$("find-hordes").title=forceLabel;
  $("find-mage").classList.toggle("is-planned",Boolean(mageTo||draft.mage));
  $("restart-game").hidden=Boolean(state.ending);$("restart-game").disabled=locked;
  $("end-turn").disabled=locked;
  $("end-turn").querySelector("span").textContent=state.ending?"다시하기":"턴 종료";
  $("end-turn").querySelector("use").setAttribute("href",state.ending?"#i-restart":"#i-next");
  if(panel==="info"&&selection)renderInfo();if(panel==="menu")renderMenu();
  view.setBoard(state,ours,humans,selection,mageTo,draft,forecast);
}
function endTurn(){
  if(locked)return;
  if(state.ending){restart();return;}
  const before=state,result=resolveTurn(world,before,draft,mageTo);
  state=result.state;draft={};mageTo=null;selection=null;panel=null;locked=true;
  plan();save();
  const ranking=["caught","won","converted","muster","liberated","conquered","alert","bridge-lost","stranded","awake","grave-made","cross","bridge","invade","advance","blocked","seat-restored","repelled","retreat","spread","mage","space","quiet"];
  const primary=ranking.map(t=>result.events.find(e=>e.type===t)).find(Boolean)||result.events[0];

  let report=eventText(primary);
  if(primary.type==="alert"){
    const names=result.events.filter(e=>e.type==="alert").map(e=>countries[e.country].name);
    report=names.slice(0,2).join("·")+(names.length>2?" 외 "+(names.length-2)+"개국":"")+" 반격 개시";
  }
  note(report+" · "+graveLine()+(saveFailed?" · 이 브라우저에서 저장할 수 없습니다.":""));
  render();view.animate(before,result,()=>{locked=false;if(state.ending){panel="menu";tab="log";}render();});
}
function restart(){
  if(restartDialog.open)restartDialog.close();
  view.stop();
  state=createCampaign(world);draft={};mageTo=null;tab="forces";locked=false;
  plan();save();clear();view.focus(state.mage);
  note("포르투에서 새 판을 시작합니다."+(saveFailed?" · 이 브라우저에서 저장할 수 없습니다.":""));
  $("find-mage").focus({preventScroll:true});
}
$("restart-game").addEventListener("click",()=>{if(!locked&&!restartDialog.open)restartDialog.showModal();});
$("restart-cancel").addEventListener("click",()=>restartDialog.close());
$("restart-confirm").addEventListener("click",restart);
$("end-turn").addEventListener("click",endTurn);
$("field-menu").addEventListener("click",()=>panel==="menu"?clear():menu());
$("find-mage").addEventListener("click",()=>{if(!locked)select("mage",state.mage,true);});
$("find-hordes").addEventListener("click",()=>menu("forces"));
$("show-report").addEventListener("click",()=>menu("log"));
$("field-panel").querySelector("[data-close]").addEventListener("click",clear);
for(const b of $("field-panel").querySelectorAll("[data-pane]"))b.addEventListener("click",()=>menu(b.dataset.pane));
$("field-compass").addEventListener("click",()=>{const group=$("field-zoom");group.hidden=!group.hidden;$("field-compass").setAttribute("aria-expanded",!group.hidden);});
for(const b of $("field-zoom").querySelectorAll("[data-camera]"))b.addEventListener("click",()=>{
  const action=b.dataset.camera;
  if(action==="world"){clear();view.all();}else if(action==="mage"){clear();view.focus(state.mage);}else view.zoom(action==="in"?1.55:1/1.55);
});
document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!restartDialog.open)clear();});
window.addEventListener("storage",e=>{
  if(practice||e.key!==key||!e.newValue)return;
  const other=load();if(!other)return;
  if(restartDialog.open)restartDialog.close();
  view.stop();state=other.state;draft=other.draft||{};mageTo=other.mageTo||null;selection=null;panel=null;
  locked=false;plan();render();note("다른 창에서 저장한 전역을 이어갑니다.");
});
render();if(loaded)view.focus(state.mage);
note(state.ending?(state.ending==="won"?"세계 정복":"주술사 체포"):loaded?"전역을 이어갑니다.":"무리를 끌어 이웃 땅에 화살표를 그리세요. 공격하는 땅으로 다른 무리를 끌면 지원합니다.");
