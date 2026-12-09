import {HUMAN,createCampaign,isHorde,occupantMap,neighbours,sourceStyle,zombieHeld,validOrder,zombieOrders,humanOrders,humanFronts,COUNTERATTACK_AT,resolveTurn} from "./campaign-rules.mjs?v=3";
import {restoreSave} from "./campaign-save.mjs?v=3";
import {CampaignView,pawnName,pawnMark} from "./campaign-view.mjs?v=3";

const response=await fetch(new URL("./campaign-map.json?v=2",import.meta.url));
if(!response.ok)throw Error("Map HTTP "+response.status);
const world=await response.json(),{regions,countries}=world;
const $=id=>document.getElementById(id), key="zww.campaign.1";
const practice=new URLSearchParams(location.search).has("practice");
const storage=()=>practice?sessionStorage:localStorage;
const title=id=>regions[id]?.name||(id?.startsWith("fallen:")?countries[id.slice(7)].name:id);
function load(){try{return restoreSave(world,storage().getItem(key));}catch{return null;}}
const loaded=load();
let state=loaded?.state||createCampaign(world),draft=loaded?.draft||{},mageTo=loaded?.mageTo||null;
let selection=null,panel=null,tab="forces",supportMode=false,locked=false,saveFailed=false;
const restartDialog=$("restart-dialog");
let ours={},humans={},occupied={},fronts={};
function plan(){
  occupied=occupantMap(state);fronts=humanFronts(world,state);humans=humanOrders(world,state,fronts);
  for(const [id,order] of Object.entries(draft))if(!isHorde(state.units[id])||!validOrder(world,state,state.units[id],order))delete draft[id];
  if(mageTo&&!neighbours(world,state,state.mage,"mage").includes(mageTo))mageTo=null;
  ours=zombieOrders(world,state,draft);
}
plan();
const view=new CampaignView(world,pick);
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
  selection=null;panel=null;supportMode=false;
  $("field-zoom").hidden=true;$("field-compass").setAttribute("aria-expanded","false");render();
}
function select(type,id,focus=false){
  selection={type,id};panel="info";supportMode=false;
  const at=type==="mage"?state.mage:type==="unit"?state.units[id].at:id;
  if(focus)view.focus(at);render();
}
function menu(which=tab){selection=null;supportMode=false;panel="menu";tab=which;render();}
function orderText(unit,order) {
  if(!order||order.type==="hold")return order?.auto?"자동 대기":"대기";
  if(order.type==="move"){
    const verb=order.auto?"자동 확산":({pursue:"단서 수색",retake:"탈환",march:"전선 이동"})[order.intent]||"진입";
    return verb+" → "+title(order.to);
  }
  const ally=state.units[order.unit],cmd=ours[order.unit];
  const misses=isHorde(unit)&&ally&&(cmd?.type==="move"?cmd.to:ally.at)!==order.to;
  return (ally?.at===order.to?"방어 지원 · ":"진입 지원 · ")+title(order.to)+(misses?" · 대상 명령 확인":"");
}
function assign(u,order){
  if(locked||state.ending)return;
  if(order&&!validOrder(world,state,u,order)){note("이 구역에는 그 명령을 내릴 수 없습니다.");return;}
  if(order)draft[u.id]=order;else delete draft[u.id];
  ours=zombieOrders(world,state,draft);save();
  note(title(u.at)+" · "+orderText(u,ours[u.id])+"  |  무리 명령 "+Object.keys(draft).length+"/"+Object.keys(ours).length);
  selection=null;panel=null;supportMode=false;render();
}
function aid(u,id){
  const ally=state.units[id];if(!isHorde(ally)||u.id===id){note("지원할 다른 무리나 그 무리의 진입 화살표를 누르세요.");return;}
  const cmd=ours[id],to=cmd?.type==="move"?cmd.to:ally.at;
  if(!neighbours(world,state,u.at).includes(to)){note(title(to)+"에 닿는 이웃 무리만 지원할 수 있습니다.");return;}
  assign(u,{type:"support",unit:id,to});
}
function pick(type,id){
  if(locked)return;
  if(type==="none"){clear();return;}
  if(type==="cluster"){select("tile",id,true);return;}
  if(type==="mage"){select("mage",state.mage);return;}
  const chosen=selection?.type==="unit"?state.units[selection.id]:null;
  if(type==="arrow"){if(chosen&&!state.ending)aid(chosen,id);else select("unit",id);return;}
  const hit=type==="pawn"?state.units[id]:null,at=hit?.at||id;
  if(!regions[at])return;
  if(isHorde(hit)&&selection?.type==="mage"){select("unit",hit.id);return;}
  if(!state.ending&&selection?.type==="mage"){
    if(at!==state.mage&&!neighbours(world,state,state.mage,"mage").includes(at)){note("주술사는 연결된 이웃 구역 한 곳으로 이동합니다.");return;}
    mageTo=at===state.mage?null:at;save();selection=null;panel=null;
    note(mageTo?"주술사 이동 → "+title(at)+(occupied[at]&&!isHorde(occupied[at])?" · 체포 위험":""):"주술사 대기 · "+title(at));render();return;
  }
  if(chosen&&!state.ending){
    if(supportMode){aid(chosen,hit?.id||occupied[at]?.id);return;}
    if(isHorde(hit)){select("unit",hit.id);return;}
    if(at===chosen.at){select("unit",chosen.id);return;}
    if(neighbours(world,state,chosen.at).includes(at)){assign(chosen,{type:"move",to:at});return;}
    note("밝은 테두리의 이웃 땅이나 지원할 진입 화살표를 누르세요.");return;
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
    case "space":return place+" · 의식 완료, 무리가 나올 빈자리 필요";
    case "awake":return place+" 묘지 점령 · 첫 무리 기상";
    case "reinforce":return place+" 묘지에서 후속 무리가 깨어났습니다.";
    case "extinct":return place+" 출신 무리 해산";
    case "converted":return countries[e.country].name+"의 마지막 인간 부대 해산 · 좀비 세력 편입";
    case "muster":return countries[e.country].name+" 좀비 무리 합류 · "+place;
    case "link":return e.sources.map(title).join(" · ")+" 묘지 연결";
    case "break":return place+"의 묘지 연결이 끊겼습니다.";
    case "conquered":return countries[e.country].name+" 정복";
    case "liberated":return countries[e.country].name+" · 인간이 대표 거점을 탈환";
    case "disband":return place+" · "+pawnName({kind:e.kind})+" 해산";
    case "advance":return place+" 진입 · "+e.attack+" 대 "+e.defense;
    case "blocked":return place+" 진입 저지 · "+e.attack+" 대 "+e.defense;
    case "retreat":return title(e.from)+" → "+place+" 퇴각";
    case "spread":return place+" 점령";
    case "alert":return countries[e.country].name+" · 반격 개시";
    default:return "양측이 위치를 지켰습니다.";
  }
}
function renderInfo(){
  const p=$("field-info");p.replaceChildren();
  const sel=selection,u=sel.type==="unit"?state.units[sel.id]:null;
  const at=sel.type==="mage"?state.mage:u?.at||sel.id,r=regions[at],v=occupied[at],grave=state.graves[at];
  el(p,"p","field-topline",countries[r.country].name+(countries[r.country].seat===at?" · 대표 거점":"")+(r.sea.length?" · 항구":""));
  const header=el(p,"div","field-info-head");
  el(header,"h2","",sel.type==="mage"?"주술사 · "+r.name:u?title(u.home)+" 무리":r.name);
  button(header,"×",clear,"icon-button").setAttribute("aria-label","선택 닫기");
  const line=(text,cls="")=>el(p,"p","field-info-line "+cls,text);
  let actions;
  if(sel.type==="mage"){
    line(mageTo?"이동 → "+title(mageTo):grave&&!zombieHeld(state,at)?"한 턴 머무르면 이 묘지를 깨웁니다.":"이동할 이웃 구역을 누르세요.","field-order-name");
    actions=el(p,"div","field-actions");
    if(!state.ending)button(actions,mageTo?"이동 취소":"이곳에 대기",()=>pick("tile",at));
  }else if(u){
    line(r.name+" · "+orderText(u,ours[u.id]),"field-order-name");actions=el(p,"div","field-actions");
    if(!state.ending){
      button(actions,"대기",()=>assign(u,{type:"hold"}));
      button(actions,"지원",()=>{supportMode=!supportMode;render();note(supportMode?"지원할 무리 또는 진입 화살표를 누르세요.":"이동할 이웃 구역을 누르세요.");},supportMode?"field-minor picked":"field-minor");
      if(draft[u.id])button(actions,"자동 확산",()=>assign(u,null));
    }
  }else{
    const owner=state.owners[at];line((owner===HUMAN?"인간 점령":owner?title(owner)+" 세력":"미점령지")+(v?" · "+(isHorde(v)?title(v.home)+" 무리":countries[v.home].name+" "+pawnName(v)):" · 주둔 없음"));
    if(v&&!isHorde(v)){
      const front=fronts[v.home];
      line(front?.active?"인간 대응 · 반격 중":"인간 대응 · 거점 방어 ("+(front?.tiles.length||0)+"/"+COUNTERATTACK_AT+"구역)");
      line("인간 명령 · "+orderText(v,humans[v.id]));
      if(v.kind==="search"&&state.intel[v.home]&&state.turn-state.intel[v.home].turn<=3)line("마지막 단서 · "+title(state.intel[v.home].at));
    }
    if(grave)line(zombieHeld(state,at)?"점령한 묘지 · 턴 끝에 비면 무리 1개 증원":"잠든 묘지 · 주술사가 한 턴 머무르면 기상");
    actions=el(p,"div","field-actions");
    if(isHorde(v))button(actions,"무리 선택",()=>select("unit",v.id));
    if(state.mage===at)button(actions,"주술사 선택",()=>select("mage",at));
    if(view.camera.k<17)button(actions,"구역 확대",()=>{view.focus(at);render();});
  }
  if(sel.type==="tile"||state.ending)return;
  const opts=el(p,"details","field-options");el(opts,"summary","",supportMode?"지원 가능한 무리":"이웃 구역");
  if(supportMode&&u){
    opts.open=true;let count=0;
    for(const ally of Object.values(state.units).filter(isHorde)){
      const cmd=ours[ally.id],target=cmd?.type==="move"?cmd.to:ally.at;
      if(ally.id!==u.id&&neighbours(world,state,u.at).includes(target)){button(opts,title(ally.home)+" 무리 · "+title(target),()=>aid(u,ally.id),"field-row");count++;}
    }
    if(!count)el(opts,"p","field-info-line","현재 지원할 이웃 명령이 없습니다.");
  }else for(const id of neighbours(world,state,at,sel.type==="mage"?"mage":"unit")){
    const b=button(opts,title(id),()=>pick("tile",id),"field-row");
    el(b,"small","",r.sea.includes(id)?"항로":occupied[id]&&!isHorde(occupied[id])?"인간 주둔":state.graves[id]?"묘지":"육로");
  }
}
function renderMenu(){
  for(const b of $("field-panel").querySelectorAll("[data-pane]"))b.setAttribute("aria-pressed",b.dataset.pane===tab);
  const p=$("field-content");p.replaceChildren();
  if(tab==="forces"){
    const mage=button(p,"주술사",()=>select("mage",state.mage,true),"field-row");glyph(mage,"mark-mage","asset-mage");el(mage,"small","",title(state.mage));
    for(const u of Object.values(state.units).filter(isHorde)){
      const b=button(p,title(u.home)+" 무리",()=>select("unit",u.id,true),"field-row");glyph(b,"mark-"+pawnMark(u),"asset-"+sourceStyle(u.home));
      b.classList.toggle("is-planned",Boolean(draft[u.id]));b.dataset.unit=u.id;
      el(b,"small","",title(u.at)+" · "+(draft[u.id]?"✓ ":"")+orderText(u,ours[u.id]));
    }
    for(const [c,f] of Object.entries(state.fallen))if(!f.deployed)el(p,"p","",countries[c].name+" 무리 · 빈 점령지 배치 대기");
  }else if(tab==="log"){
    el(p,"p","field-order-name","정복 "+Object.keys(state.conquered).length+" / "+Object.keys(countries).length+" 국가·지역");
    if(!state.history.length)el(p,"p","","턴을 마치면 전투와 의식 결과가 기록됩니다.");
    for(const h of state.history){
      el(p,"div","field-log-turn","TURN "+String(h.turn).padStart(2,"0"));
      for(const e of h.events)button(p,eventText(e),()=>{if(e.at)select("tile",e.at,true);},"field-log-line");
    }
  }else{
    details(p,"한 턴의 행동","주술사는 이웃 한 곳으로 이동하거나 머무릅니다. 같은 턴에 모든 좀비 무리에 각각 명령 한 개를 내릴 수 있습니다. 체크 표시는 직접 지정한 명령입니다. 턴 종료 전까지 각 명령을 고칠 수 있습니다.");
    details(p,"묘지와 증원","주술사가 잠든 묘지에서 이동하지 않고 한 턴을 보내면 땅을 점령하고 무리 하나가 깨어납니다. 좀비가 턴 시작부터 끝까지 지킨 묘지는 전투 후 비어 있으면 무리 하나를 냅니다. 출발한 무리는 계속 전진하고, 묘지는 후속 무리를 보냅니다. 인간이 탈환하면 증원이 멈춥니다. 주술사가 방문한 항구의 항로는 무리도 이용할 수 있습니다.");
    details(p,"인간 세력 전환","한 나라의 정규군·자경단·수색대가 모두 해산하면 그 나라 이름의 좀비 무리 한 개가 편입됩니다. 마지막 전투에서 연결된 빈 좀비 점령지에 배치됩니다. 자리가 없으면 내 무리에서 대기합니다. 한 나라는 한 번만 전환됩니다.");
    details(p,"진입과 지원","말을 누르고 이웃 땅을 누르면 진입합니다. 다른 무리의 진입 화살표를 누르면 지원합니다. 방어 지원은 지원 버튼으로 대기 중인 무리를 선택하세요. 명령을 비운 무리는 비어 있는 미점령 육지 이웃으로 한 칸 확산합니다.");
    details(p,"판정과 퇴각","기본 전력은 1이며 유효한 지원마다 1을 더합니다. 최강 공격이 동점이면 모두 멈추고 수비와 동점이면 수비가 남습니다. 적이 지원부대에 진입을 시도하면 지원이 끊깁니다. 밀려난 무리는 비어 있는 안전한 이웃으로 퇴각하고 갈 곳이 없으면 해산합니다.");
    details(p,"인간 세력","처음에는 거점을 지키고 이웃 수비를 돕습니다. 자국과 바로 육로로 접한 땅까지 합쳐 좀비 점령지가 "+COUNTERATTACK_AT+"곳에 이르거나 자국 대표 거점이 함락되면 다음 턴부터 반격합니다. 주변 점령지를 모두 되찾으면 경계를 풉니다. 정규군은 탈환에 나서고, 자경단은 그 자리에서 지원하며, 수색대는 최근 3턴의 단서를 좇습니다.");
    details(p,"승리와 패배","대표 거점을 확보하고 그 나라 정규군이 모두 해산하면 국가를 정복합니다. 인간이 거점을 되찾으면 다시 탈환됩니다. 지도에 있는 국가·지역을 동시에 정복하면 승리합니다. 턴 판정 뒤 주술사가 인간과 같은 구역에 홀로 남으면 체포됩니다.");
    const a=el(p,"a","field-link","이베리아 판정 예시 ↗");a.href="?mode=examples";
  }
}
function render(){
  $("field-info").hidden=panel!=="info";$("field-panel").hidden=panel!=="menu";$("field-menu").setAttribute("aria-expanded",panel==="menu");
  $("field-location").textContent=countries[regions[state.mage].country].name+" · "+title(state.mage);
  $("turn-number").textContent=String(state.ending?state.turn-1:state.turn).padStart(2,"0");
  const total=Object.keys(ours).length,issued=Object.keys(draft).length;
  $("horde-count").textContent=total;$("issued-count").textContent=issued;
  const forceLabel="무리 명령 "+issued+"/"+total+" · 내 무리 열기";
  $("find-hordes").setAttribute("aria-label",forceLabel);$("find-hordes").title=forceLabel;
  $("find-mage").classList.toggle("is-planned",Boolean(mageTo));
  $("restart-game").hidden=Boolean(state.ending);$("restart-game").disabled=locked;
  $("end-turn").disabled=locked;
  $("end-turn").querySelector("span").textContent=state.ending?"다시하기":"턴 종료";
  $("end-turn").querySelector("use").setAttribute("href",state.ending?"#i-restart":"#i-next");
  if(panel==="info"&&selection)renderInfo();if(panel==="menu")renderMenu();
  view.setBoard(state,ours,humans,selection,mageTo,draft);
}
function endTurn(){
  if(locked)return;
  if(state.ending){restart();return;}
  const before=state,result=resolveTurn(world,before,draft,mageTo);
  state=result.state;draft={};mageTo=null;selection=null;panel=null;supportMode=false;locked=true;
  plan();save();
  const ranking=["caught","won","converted","muster","liberated","conquered","alert","link","awake","break","blocked","advance","reinforce","spread","mage","quiet"];
  const primary=ranking.map(t=>result.events.find(e=>e.type===t)).find(Boolean)||result.events[0];
  const reinforcements=result.events.filter(e=>e.type==="reinforce").length;
  let report=eventText(primary);
  if(primary.type==="reinforce"&&reinforcements>1)report="묘지 "+reinforcements+"곳에서 후속 무리 기상";
  if(primary.type==="alert"){
    const names=result.events.filter(e=>e.type==="alert").map(e=>countries[e.country].name);
    report=names.slice(0,2).join("·")+(names.length>2?" 외 "+(names.length-2)+"개국":"")+" 반격 개시";
  }
  note(report+(reinforcements&&primary.type!=="reinforce"?" · 묘지 증원 +"+reinforcements:"")+(saveFailed?" · 이 브라우저에서 저장할 수 없습니다.":""));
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
note(state.ending?(state.ending==="won"?"세계 정복":"주술사 체포"):loaded?"전역을 이어갑니다.":"주술사 말을 눌러 다음 묘지로 이동하세요.");
