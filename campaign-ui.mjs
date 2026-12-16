import {lessonStep,orderQueue,nextWaiting} from "./campaign-training.mjs?v=47";
import {fieldGuide,rulesFor} from "./campaign-guide.mjs?v=47";
import {HUMAN,createCampaign,isHorde,isZombie,isSea,spot,crossing,occupantMap,neighbours,sourceStyle,zombieHeld,validOrder,mobilization,watchful,openingFor,strengthProfile,resolveTurn,mageReach,validMageSupport,campOf,seasonIndex,seasonOf,seasonName} from "./campaign-rules.mjs?v=47";
import {reviewTurn,revealedHumans} from "./campaign-review.mjs?v=47";
import {setupAtlas} from "./campaign-setup.mjs?v=48";
import {restoreSave} from "./campaign-save.mjs?v=47";
import {CampaignView,pawnName,pawnMark} from "./campaign-view.mjs?v=48";

import {OPEN,BLIND,saveKey,dispatchKey,atlasKey,reviewKey,wakeKey,tideKey,inkKey,darkKey,legacyKey,publicKey,savedMode,visiblePlan,mageOrder,describeOrder,modeName,repeatable,standingGuard,reserves} from "./campaign-intel.mjs?v=47";
import {mageFate,playerResult,battleCaption} from "./campaign-signals.mjs?v=47";
const response=await fetch(new URL("./campaign-map.json?v=47",import.meta.url));
if(!response.ok)throw Error("Map HTTP "+response.status);
const world=await response.json(),{regions,countries,seas}=world;
const $=id=>document.getElementById(id), key=saveKey;
const practice=new URLSearchParams(location.search).has("practice");
const storage=()=>practice?sessionStorage:localStorage;
// Korean particles follow the last syllable: 독일이 / 프랑스가, 포즈난을 / 파리를.
const batchim=w=>{const c=w.charCodeAt(w.length-1)-0xAC00;return c>=0&&c<11172&&c%28!==0;};
const josa=(w,a,b)=>w+(batchim(w)?a:b);
const campName=c=>world.camps[campOf(world,c)];
// "독일 - 추축국" or, for a colony, "영국령 인도 - 영국 식민지 - 연합국".
const polityLine=c=>countries[c].name+(countries[c].power?" - "+countries[countries[c].power].name+" 식민지":"")+" - "+campName(c);
const title=id=>regions[id]?.name||seas[id]?.name||(id?.startsWith("fallen:")?countries[id.slice(7)].name:id);
function load(){
  try{
    const store=storage();
    const game=restoreSave(world,store.getItem(key))||restoreSave(world,store.getItem(dispatchKey))||restoreSave(world,store.getItem(atlasKey))||restoreSave(world,store.getItem(reviewKey))||restoreSave(world,store.getItem(wakeKey))||restoreSave(world,store.getItem(tideKey))||restoreSave(world,store.getItem(inkKey))||restoreSave(world,store.getItem(darkKey))||restoreSave(world,store.getItem(legacyKey))||restoreSave(world,store.getItem(publicKey));
    if(game){game.state.origin=openingFor(game.state.origin).id;game.state.difficulty=strengthProfile(game.state.difficulty);}
    return game;
  }catch{return null;}
}
const loaded=load();
let mode=loaded?savedMode(loaded):null;
let state=loaded?.state||createCampaign(world),draft=loaded?.draft||{},mageTo=loaded?.mageTo||null;
let review=null,selection=null,panel=null,tab="forces",locked=false,saveFailed=false;
const restartDialog=$("restart-dialog");
let ours={},humans={},occupied={},fronts={},forecast=null,reach=new Set();
function refresh(){
  ({ours,humans,fronts,forecast}=visiblePlan(world,state,draft,mode));
}
const issuedCount=()=>Object.keys(draft).filter(id=>id!=="mage").length;
function plan(){
  occupied=occupantMap(state);
  for(const [id,order] of Object.entries(draft)){
    if(id==="mage"){if(!validMageSupport(world,state,order))delete draft.mage;continue;}
    if(!isHorde(state.units[id])||!validOrder(world,state,state.units[id],order,occupied))delete draft[id];
  }
  reach=mageReach(world,state);
  if(mageTo&&!reach.has(mageTo))mageTo=null;
  refresh();
}
plan();
let guards=standingGuard(world,state,state,loaded?.guards||{});
let undoStack=[],flashTimer,momentTimer,replay=repeatable(world,state,state,loaded?.repeat||{});
function remember(){
  undoStack.push(structuredClone({draft,mageTo}));
  if(undoStack.length>40)undoStack.shift();
}
function resetMoment(){
  clearTimeout(momentTimer);
  view.trails=[];view.moment=null;
  clearTimeout(flashTimer);$("field-flash").hidden=true;$("field-flash").textContent="";
}
function undo(){
  if(review||locked||state.ending||!undoStack.length)return;
  resetMoment();
  ({draft,mageTo}=undoStack.pop());plan();save();clear();note("명령을 되돌렸습니다.");
}
function flash(text,ms=2050){
  const n=$("field-flash");
  clearTimeout(flashTimer);n.hidden=true;
  if(!text||!$("field-danger").hidden||state.ending)return;
  n.textContent=text;n.hidden=false;flashTimer=setTimeout(()=>{n.hidden=true;},ms);
}
function feedback(top){
  if(state.ending)return;
  const joined=view.trails?.length>0;
  if(state.turn<=9){
    const latest=state.history[0]?.events||[];
    const first=match=>latest.some(match)&&!state.history.slice(1).some(h=>h.events.some(match));
    if(first(e=>e.type==="blocked"&&e.ally&&e.tied)&&!latest.some(e=>e.type==="stranded")&&Object.values(state.units).some(isHorde)){
      flash("동률 - 다른 말로 같은 목표를 지정하면 지원",3200);
    }
  }
  if(!top||top.type==="awake"||top.type==="muster")return;
  const phrases={
    conquered:joined?"전선 연결":"정복",advance:top.ally?(joined?"전선 연결":"점령"):"빼앗김",
    cut:top.ally?"지원 끊김":"지원 차단",blocked:top.ally?"막힘":"수비 성공",
    bridge:"다리 완성", "bridge-lost":"다리 파괴", stranded:"다리 붕괴 - 이동 실패",loss:"영토 상실", spread:"점령",cross:"상륙"
  };
  const phrase=top.outcome==="held"?"수비 성공":top.outcome==="repelled"?"진입 실패":phrases[top.type];
  const mark=top.type==="stranded"?top.from:top.at,where=mark&&spot(world,mark);
  if(phrase&&where&&view.camera.k>=view.detailLimit&&view.visible(view.point(where.at),-20)){
    view.moment={at:mark,text:phrase,kind:["stranded","loss"].includes(top.type)||["blocked","advance"].includes(top.type)&&(top.type==="blocked")===top.ally?"danger":"ritual"};
    view.draw();
    momentTimer=setTimeout(()=>{view.moment=null;view.trails=[];if(!locked)view.draw();},2500);
  }
  if(top.type==="alert"&&mode===BLIND)return;
  if(top.type==="conquered"&&!view.moment)flash(countries[top.country].name+" 정복 - "+Object.keys(state.conquered).length+" / "+Object.keys(countries).length,2800);
  else if(top.type==="cut"&&!view.moment)flash(title(top.at)+" → "+title(top.to)+(top.ally?" 지원 끊김":" 지원 차단"));
  else if(top.type==="alert"||top.type==="liberated"||(!view.moment&&phrase))flash(eventText(top));
}
function dangerLine(fate){
  if(!fate.danger)return "";
  const where=title(fate.at);
  return fate.danger==="retreat"?title(fate.from)+" → "+where+" 퇴각 - 주술사 체포":
    where+" - "+(fate.danger==="guard"?"적 주둔":"적 진입")+" - 주술사 체포";
}
function changeNotice(){
  const fate=mageFate(state,forecast,mageTo,!!draft.mage,world);
  const msg=review||locked?"":dangerLine(fate);
  $("field-danger").hidden=!msg||locked;
  $("risk-focus").querySelector("span").textContent=msg;
  $("risk-undo").hidden=!undoStack.length;
  $("undo-order").hidden=!!msg||locked||!undoStack.length;
  $("end-turn").classList.toggle("risky",!!msg);
  if(msg){
    $("field-note").textContent=msg;
    $("end-turn").setAttribute("aria-description",msg);
    $("field-flash").hidden=true;
  }else $("end-turn").removeAttribute("aria-description");
  const ending=$("field-ending");
  ending.hidden=!state.ending||locked||!!panel;
  if(!state.ending){
    ending.querySelector("strong").textContent="";ending.querySelector("span").textContent="";
  }else{
    const won=state.ending==="won",ret=state.history[0]?.events.find(e=>e.type==="retreat"&&e.at===state.mage);
    ending.querySelector("strong").textContent=won?"세계 정복!":"주술사 체포";
    ending.querySelector("span").textContent=won?Object.keys(state.conquered).length+" / "+Object.keys(countries).length+" - 모든 전선을 잇다":(ret?title(ret.from)+" → "+title(ret.at)+" 퇴각":title(state.mage)+" - 인간 부대와 조우");
  }
}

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
  return options.find(o=>validOrder(world,state,u,o,occupied))||null;
}
function commandName(order,u=null){
  if(order.type==="hold")return "수비";
  const target=occupied[order.to];
  if(order.type==="support")return state.units[order.unit]?.at!==order.to?"지원 공격":target?.kind==="bridge"?"다리 지원":"지원 수비";
  if(isSea(world,order.to))return target?"해군 공격 후 다리 놓기":"다리 놓기";
  const over=u&&crossing(world,u.at,order.to)?"다리 건너 ":"";
  return over+(isHorde(target)?"교대 이동":zombieHeld(state,order.to)?"이동":target?"공격":"점령");
}
function graveTiming(at){
  if(!zombieHeld(state,at))return "점령 2턴 뒤 소환 / 주술사는 즉시";
  const remaining=Math.max(0,(state.graves[at].due??state.turn+1)-state.turn+1);
  return remaining?"자동 소환까지 "+remaining+"턴":"자리 비우면 즉시 소환";
}
function graveLine(){
  const all=Object.keys(state.graves),near=all.filter(at=>at===state.mage||reach.has(at));
  return "잠든 묘지 "+all.length+"곳 - 주술사가 닿는 곳 "+near.length;
}
// Support eligibility depends only on the player's positions and orders.
function distantSupport(kind,id,at){
  const actor=kind==="mage"?state.mage:state.units[id]?.at;
  if(!actor||actor===at||!regions[actor])return false;
  const partner=Object.entries(draft).some(([key,o])=>key!==id&&o.type==="move"&&o.to===at);
  return partner&&!regions[actor].land.includes(at)&&!regions[actor].coast.includes(at);
}
const mageCommand=at=>mageOrder(world,state,draft,ours,reach,at,occupied);
const mageLabel=(c,at)=>!c?null:c.kind==="stay"?(state.graves[at]?"대기 / 의식":"대기"):c.kind==="support"?(state.units[c.order.unit].at===at?"수비 지원":"공격 지원")
  :occupied[at]&&!isZombie(occupied[at])?"이동 - 적 주둔":"이동";
function moveMage(at,walk=false){
  const c=walk&&reach.has(at)?{kind:"move"}:mageCommand(at);
  if(!c&&distantSupport("mage","mage",at)){flash("목표와 인접해야 지원 가능");return;}
  if(!c){note("주술사는 이어진 좀비 땅과 다리를 지나 그 너머 한 구역까지 이동하고, 닿는 곳의 무리를 지원합니다.");return;}
  remember();resetMoment();delete draft.mage;mageTo=null;
  if(c.kind==="move")mageTo=at;else if(c.kind==="support")draft.mage=c.order;
  refresh();save();selection=null;panel=null;
  const fight=c.kind==="support"&&forecast?.battles.find(b=>b.at===at);
  note(c.kind==="move"?"주술사 이동 → "+title(at)+(occupied[at]&&!isZombie(occupied[at])?" - 적 주둔":"")
    :c.kind==="support"?"주술사 "+mageLabel(c,at)+" → "+title(at)+(fight?" / 예상 "+fight.attack+" : "+fight.defense:"")
    :"주술사 대기 - "+title(at)+(state.graves[at]?" - 빈 묘지에서 즉시 소환":""));
  render();
  if(c.kind==="move"&&distantSupport("mage","mage",at))flash("이동 예약 - 지원은 인접한 곳만");
}
const command={
  distant:distantSupport,
  can:(kind,id)=>(!lesson||view.lesson?.id===id)&&!review&&!locked&&!state.ending&&(kind==="mage"||isHorde(state.units[id])),
  target(kind,id,at){
    if(lesson&&(view.lesson?.id!==id||view.lesson.to!==at))return null;
    if(kind==="mage")return mageLabel(mageCommand(at),at);
    const u=state.units[id];
    if(at===u.at)return "수비";
    const order=commandFor(u,at);return order?commandName(order,u):null;
  },
  start(kind,id){
    closeCompass();resetMoment();selection=kind==="mage"?{type:"mage",id:state.mage}:{type:"unit",id};panel=null;render();
  },
  finish(kind,id,at){
    if(lesson&&(view.lesson?.id!==id||view.lesson.to!==at))return;
    if(kind==="mage"){moveMage(at);return;}
    const u=state.units[id],order=commandFor(u,at);
    if(order)assign(u,order);else{note("이웃한 땅이나 해안의 바다 구역으로만 화살표를 그릴 수 있습니다. 바다 건너는 시체 다리로 이어진 곳만 갑니다.");selection=null;render();}
  },
  cancel(){selection=null;render();if(lesson)promptAgain();}
};
const view=new CampaignView(world,pick,command);
const picker=setupAtlas(world);
view.humanLabel=id=>review?review.human.byId[id]?.text:describeOrder(world,state,id,humans[id],occupied);
// Practice borrows the real board, order validation and turn resolution. Nothing
// in the suspended game is shared with the exercise or written back on exit.
let lesson=null,lastFree=null,freeOnly=false;
function enterLesson(){
  if(locked||review)return;
  if(!lesson)lesson={state,draft,mageTo,guards,replay,undoStack,mode,tab,saveFailed,lastFree,freeOnly,
    note:$("field-note").textContent,camera:view.framing(),limit:view.detailLimit,setup:restartDialog.open};
  if(restartDialog.open)restartDialog.close();
  view.resetInput();view.haltCamera();closeCompass();resetMoment();
  mode=OPEN;state=createCampaign(world,"PRT1","normal");draft={};mageTo=null;review=null;view.review=null;
  undoStack=[];guards={};replay={};selection=null;panel=null;saveFailed=false;
  plan();render();view.home();
  $("war-map").focus({preventScroll:true});
}
function leaveLesson(){
  if(!lesson)return;
  view.stop();view.resetInput();view.haltCamera();
  if($("review-index").open)$("review-index").close();
  const returning=lesson;lesson=null;review=null;view.review=null;
  ({state,draft,mageTo,guards,replay,undoStack,mode,tab,saveFailed,lastFree,freeOnly}=returning);
  resetMoment();panel=null;selection=null;closeCompass();locked=false;
  view.detailLimit=returning.limit;
  plan();render();view.travel(returning.camera,"restore");note(returning.note);
  if(returning.setup){restartDialog.showModal();$("learn-start").focus({preventScroll:true});}
  else $("war-map").focus({preventScroll:true});
}
function exercise(){
  const step=view.lesson=lesson?lessonStep(state,draft,mageTo,!!review,locked):null;
  $("drill-head").hidden=!step;
  $("drill-complete").hidden=step?.kind!=="done";
  if(!step){delete $("campaign").dataset.lesson;return;}
  $("campaign").dataset.lesson=step.kind;
  const captions={mage:"1턴 / 끌어서 이동",attack:"2턴 / 공격",support:"2턴 / 지원 +1",moving:"전황 변경",done:"연습 완료"};
  $("drill-step").textContent=captions[step.kind]||state.turn+"턴 / "+(step.kind==="advance"?"턴 진행":"결과 확인");
  $("drill-task").textContent=step.kind==="check"?review.current.title:step.title;
  const hint=step.kind==="attack"?"적은 공격 출발지로 못 갑니다":
    step.kind==="support"?"포르투를 지키며 지원하세요":
    step.kind==="advance"&&state.turn===2?"포르투 봉쇄 / 에보라에서 공격":
    step.kind==="check"&&state.turn===2&&review.current.at==="PRT0"?"퇴로 없음 → 정규군 해산":
    step.kind==="check"&&state.turn===2&&review.current.at==="PRT2"?"마지막 부대가 무리로 합류":
    step.kind==="check"&&state.turn===1?"주술사가 도착해 즉시 소환":
    step.kind==="done"?"공격은 전진, 지원은 제자리":"";
  $("drill-hint").hidden=!hint;$("drill-hint").textContent=hint;
  $("end-turn").disabled=step.kind!=="advance";
  $("drill-return").textContent=lesson.setup?"시작 화면":"내 판으로";
  $("drill-exit").disabled=false;
}
function promptAgain(){
  if(!view.motion.matches)$("drill-banner").animate?.([{opacity:.55},{opacity:1}],{duration:280});
  if(view.lesson)note(view.lesson.title);
}
function pickLesson(type,id){
  const step=view.lesson;
  if(!step?.to)return;
  const mage=step.kind==="mage";
  const source=(mage&&type==="mage")||(!mage&&type==="pawn"&&id===step.id);
  const dest=type==="tile"?id:type==="pawn"?state.units[id]?.at:null;
  if(source){
    selection=selection?null:{type:mage?"mage":"unit",id:mage?state.mage:id};
    render();
    if(selection){
      const target=occupied[step.to];
      (target?view.units[target.id]?.g:$("war-sites").querySelector('[data-tile="'+step.to+'"]'))?.focus({preventScroll:true});
    }
  }else if(selection&&dest===step.to)command.finish(mage?"mage":"unit",step.id,step.to);
  else{selection=null;render();promptAgain();}
}
function focusFree(){
  if(lesson||locked||review||state.ending||restartDialog.open)return;
  const free=nextWaiting(world,state,draft,lastFree);
  if(!free)return;
  lastFree=free.id;
  select("unit",free.id,true);
  $("field-info").querySelector("summary")?.focus({preventScroll:true});
}
function save(){
  if(lesson)return;
  try{storage().setItem(key,JSON.stringify({state,draft,mageTo,orderVisibility:mode,...(review?{review:{turn:state.turn,index:review.index,...(review.subject?{subject:review.subject}:{})}}:{}),...(Object.keys(guards).length?{guards}:{}),...(Object.keys(replay).length?{repeat:replay}:{})}));saveFailed=false;}
  catch{saveFailed=true;}
}
function note(message){$("field-note").textContent=message;if(message.includes("없습니다")||message.includes("이웃 땅을")||message.startsWith("주술사는")||message.startsWith("이웃한"))flash("밝은 구역을 골라 주세요");}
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
function closeCompass(){
  $("field-zoom").hidden=true;$("field-compass").setAttribute("aria-expanded","false");
}
function clear(){
  selection=null;panel=null;closeCompass();render();
}
function select(type,id,focus=false){
  if(lesson||locked||review)return;
  closeCompass();resetMoment();
  if(state.ending&&type!=="tile")return;
  selection={type,id};panel="info";
  const at=type==="mage"?state.mage:type==="unit"?state.units[id].at:id;
  if(focus)view.focus(at);render();$("field-info").scrollTop=0;
}
function menu(which=tab){
  if(locked)return;
  if(review){openReviewIndex();return;}
  if(lesson)return;
  closeCompass();selection=null;panel="menu";tab=which;render();$("field-panel").scrollTop=0;
  if(tab==="guide")$("field-panel").querySelector('[data-pane="guide"]').focus({preventScroll:true});
}
function orderText(unit,order) {
  if(!order||order.type==="hold")return order?.auto?"수비 (기본)":"수비";
  if(order.type==="move"){
    const verb=({pursue:"단서 수색",retake:"탈환",march:"전선 이동",advance:"공격",cut:"다리 끊기",hunt:"다리 추적",war:"침공"})[order.intent]
      ||(isHorde(unit)?commandName(order,unit):"공격");
    return verb+" → "+title(order.to);
  }
  if(order.type==="support"){
    const ally=state.units[order.unit],kind=isHorde(unit)?commandName(order,unit):ally?.at===order.to?"지원 수비":"지원 공격";
    return kind+" → "+title(order.to)+(forecast?.cuts.includes(unit.id)?" - 끊김":"");
  }
  return "대기";
}
function assign(u,order){
  if(locked||state.ending)return;
  if(order&&!validOrder(world,state,u,order)){note("이 구역에는 그 명령을 내릴 수 없습니다.");return;}
  remember();resetMoment();delete draft[u.id];if(order)draft[u.id]=order;
  // Supports follow the order they back: once that order points elsewhere they are withdrawn.
  let dropped=0;
  for(const [id,o] of Object.entries(draft))if(o.type==="support"&&o.unit===u.id){
    const now=order?.type==="move"?order.to:u.at;if(now!==o.to){delete draft[id];dropped++;}
  }
  refresh();save();
  const fight=forecast?.battles.find(b=>b.at===(order?.type==="move"||order?.type==="support"?order.to:u.at));
  const label=fight&&battleCaption(fight,state,occupied[fight.at],forecast);
  const odds=label?" / 예상 "+label.text:"";
  note(title(u.at)+" - "+orderText(u,ours[u.id])+(odds||"")+(dropped?" - 지원 "+dropped+"개 해제":"")+"  |  무리 명령 "+issuedCount()+"/"+Object.keys(ours).length);
  selection=null;panel=null;render();
  if(dropped)flash("지원 "+dropped+"개 해제");
  else if(order?.type==="move"&&distantSupport("unit",u.id,order.to))flash("이동 예약 - 지원은 인접한 곳만");
  else if(order?.type==="move"&&isSea(world,order.to))flash("다리로 전환 - 되돌릴 수 없음");
}
function pick(type,id){
  if(locked)return;
  if(review){inspectReview(type,id);return;}
  if(lesson){pickLesson(type,id);return;}
  if(type==="none"){clear();return;}
  if(type==="cluster"){select("tile",id,true);return;}
  if(type==="mage"){select("mage",state.mage);return;}
  const chosen=selection?.type==="unit"?state.units[selection.id]:null;
  const hit=type==="pawn"?state.units[id]:null,at=hit?.at||id;
  if(!spot(world,at))return;
  if(isHorde(hit)&&selection?.type==="mage"&&(at===state.mage||!mageCommand(at))){select("unit",hit.id);return;}
  if(!state.ending&&selection?.type==="mage"){moveMage(at);return;}
  if(chosen&&!state.ending){
    if(at===chosen.at){select("unit",isHorde(hit)?hit.id:chosen.id);return;}
    const order=commandFor(chosen,at);
    if(order){assign(chosen,order);return;}
    if(isHorde(occupied[at])){select("unit",isHorde(hit)?hit.id:occupied[at].id);return;}
    if(distantSupport("unit",chosen.id,at)){flash("목표와 인접해야 지원 가능");return;}
    note("밝은 테두리의 이웃 땅을 누르거나 말을 끌어 화살표를 그리세요.");return;
  }
  if(isHorde(hit))select("unit",hit.id);else select("tile",at);
}
function eventText(e){
  const place=e.at?title(e.at):"";
  switch(e.type){
    case "caught":return place+"에서 주술사가 체포되었습니다.";
    case "won":return "세계의 모든 대표 거점을 정복했습니다.";
    case "mage":return "주술사 이동 - "+place;
    case "ritual":return place+" - 의식 1/2";
    case "awake":return place+" 묘지에서 무리가 깨어나고 묘지가 사라졌습니다.";
    case "reinforce":return place+" 묘지에서 후속 무리가 깨어났습니다.";
    case "extinct":return place+" 출신 무리 해산";
    case "converted":return countries[e.country].name+"의 마지막 인간 부대 전멸 - 좀비 세력 편입";
    case "muster":return countries[e.country].name+" 마지막 부대 전환 / "+place+" 무리 +1";
    case "link":return e.sources.map(title).join(" / ")+" 묘지 연결";
    case "break":return place+"의 묘지 연결이 끊겼습니다.";
    case "conquered":return countries[e.country].name+" 정복";
    case "liberated":return countries[e.country].name+" - 인간이 대표 거점을 탈환";
    case "disband":return place+" - "+(countries[e.home]?countries[e.home].name+" ":"")+pawnName({kind:e.kind})+" 해산";
    case "loss":return place+" 상실";
    case "patrol":return title(e.from)+" → "+place+" 인간 이동";
    case "march":return title(e.from)+" → "+place+" 이동";
    case "cut":return place+(e.ally?" 아군 지원 끊김":" 적 지원 차단")+" → "+title(e.to);
    case "advance":if(e.outcome==="held")return place+" 수비 성공";
      if(e.outcome==="repelled")return place+" 진입 실패 - "+e.attack+" 대 "+e.defense;
      if(e.defense===0&&e.ally)return place+" 점령";
      return place+(e.ally===true?" 점령":e.ally===false?" 상실":" 함락")+" - "+e.attack+" 대 "+e.defense;
    case "invade":return josa(countries[e.attacker].name,"이","가")+" "+josa(place,"을","를")+" 쳐 "+countries[e.defender].name+" 부대를 몰아냈습니다 - "+e.attack+" 대 "+e.defense;
    case "repelled":return josa(countries[e.defender].name,"이","가")+" "+place+"에서 "+countries[e.attacker].name+"의 침공을 막았습니다 - "+e.defense+" 대 "+e.attack;
    case "blocked":return place+(e.ally===false?" 수비 성공 - ":" 공격 막힘 - ")+e.attack+" 대 "+e.defense+(e.tied?" 동률":"");
    case "grave-made":return place+" 거점 → 묘지 / 두 턴 유지 또는 주술사 의식";
    case "seat-restored":return place+" - 인간이 되찾아 다시 거점이 되었습니다.";
    case "space":return place+" - 소환 준비 완료 - 무리가 비키면 깨어납니다.";
    case "bridge":return place+"에 시체 다리를 놓았습니다.";
    case "bridge-lost":return place+"의 시체 다리가 끊겼습니다.";
    case "cross":return title(e.from)+" → "+place+" 다리 건너 상륙";
    case "stranded":return title(e.from)+(e.id==="mage"?" 주술사":" 무리")+" → "+place+" - 다리 붕괴 - 이동 실패";
    case "retreat":return title(e.from)+" → "+place+" 퇴각";
    case "spread":return place+" 점령";
    case "alert":return countries[e.country].name+" - 반격 개시";
    case "quiet":return "양측이 위치를 지켰습니다.";
    default:return place+" - 전황 변동";
  }
}
// A sea zone: who stands there, the fight expected this turn and the coasts it reaches.
function renderSea(p,at,v){
  const z=seas[at];
  el(p,"p","field-topline","바다 구역 - 해안 "+z.coast.length+"곳");
  const header=el(p,"div","field-info-head");el(header,"h2","",z.name);
  button(header,"×",clear,"icon-button").setAttribute("aria-label","선택 닫기");
  const line=(text,cls="")=>el(p,"p","field-info-line "+cls,text);
  line(v?(v.kind==="bridge"?"시체 다리 - 좀비 무리는 이 다리를 건너 이어진 해안 어디로든 갑니다.":countries[v.home].name+" "+pawnName(v)+(humans[v.id]?" - "+describeOrder(world,state,v.id,humans[v.id]):"")):"빈 바다 - 해안의 무리를 끌어 오면 다리가 됩니다.");
  const fight=forecast?.battles.find(b=>b.at===at);
  if(fight)line("이번 턴 예상 - 공격 "+fight.attack+" : 수비 "+fight.defense+" - "+(fight.winner?"함락":"버팀"),"field-order-name");
  line("이웃 바다 - "+z.sea.map(title).join(", "));
  localOrders(p,at);
  const opts=el(p,"details","field-options");el(opts,"summary","","닿는 해안 "+z.coast.length);
  for(const id of z.coast){const b=button(opts,title(id),()=>select("tile",id,true),"field-row");el(b,"small","",countries[regions[id].country].name+(zombieHeld(state,id)?" - 좀비 땅":""));}
}
// When the front is far from the reserve, start from the destination.
// Offer the same order as dragging the unit there. Never replace a draft
// or tell the player that an amphibious move counts as direct support.
function localOrders(p,at){
  if(locked||state.ending||Object.keys(ours).length<4)return;
  const pledged=new Set(Object.values(draft).map(o=>o.unit));
  const leader=Object.values(draft).some(o=>o.type==="move"&&o.to===at);
  const options=[];
  for(const id of Object.keys(ours)){
    const u=state.units[id];
    if(draft[id]||pledged.has(id)||u.at===at)continue;
    const order=commandFor(u,at);
    if(!order||leader&&order.type!=="support")continue;
    options.push({u,order,over:crossing(world,u.at,at)});
  }
  if(options.length){
    const list=el(p,"details","field-options nearby");
    el(list,"summary","",(leader?"지원 가능한 무리 ":"명령 가능한 무리 ")+options.length);
    for(const {u,order,over} of options.sort((a,b)=>Number(a.over)-Number(b.over))){
      const b=button(list,title(u.at),()=>{
        assign(u,order);
        select("tile",at);
        const next=$("field-info").querySelector(".nearby");
        if(next){next.open=true;next.querySelector("summary").focus({preventScroll:true});}
      },"field-row");
      b.dataset.from=u.id;
      el(b,"small","",commandName(order,u)+(order.type==="support"?" +1":""));
    }
  }
  if(regions[at]?.coast.length&&!zombieHeld(state,at)){
    const list=el(p,"details","field-options sea-access");
    el(list,"summary","","바닷길 "+regions[at].coast.length);
    for(const n of regions[at].coast){
      const b=button(list,title(n),()=>select("tile",n,true),"field-row");
      el(b,"small","",occupied[n]?.kind==="bridge"?"다리":occupied[n]?"해군":"빈 바다");
    }
  }
}
function renderInfo(){
  const p=$("field-info");p.replaceChildren();p.classList.toggle("compact",selection.type!=="tile");
  const sel=selection,u=sel.type==="unit"?state.units[sel.id]:null;
  const at=sel.type==="mage"?state.mage:u?.at||sel.id,v=occupied[at];

  if(isSea(world,at)){renderSea(p,at,v);return;}
  const r=regions[at],grave=state.graves[at];
  el(p,"p","field-topline",polityLine(r.country)+(countries[r.country].seat===at?" - ★ 대표 거점":"")+(r.coast.length?" - 해안":""));
  const header=el(p,"div","field-info-head");
  el(header,"h2","",sel.type==="mage"?(view.width<360?"주술사":"주술사 / "+r.name):u?title(u.home)+" 무리":r.name);
  button(header,"×",clear,"icon-button").setAttribute("aria-label","선택 닫기");
  const line=(text,cls="")=>el(p,"p","field-info-line "+cls,text);
  let actions;
  if(sel.type==="mage"){
    const m=draft.mage;
    line(mageTo?"이동 → "+title(mageTo):m?(state.units[m.unit]?.at===m.to?"수비 지원":"공격 지원")+" → "+title(m.to)+(forecast?.cuts.includes("mage")?" - 끊김":"")
      :grave?(occupied[at]?"무리를 옮겨 묘지 비우기":"대기 / 의식"):"대기","field-order-name");

    actions=el(p,"div","field-actions");
    if(!state.ending&&(mageTo||m))button(actions,mageTo?"이동 취소":"지원 취소",()=>moveMage(at));
  }else if(u){
    line(r.name+" - "+orderText(u,ours[u.id]),"field-order-name");
    actions=el(p,"div","field-actions");
    if(!state.ending){
      button(actions,"수비",()=>assign(u,{type:"hold"}));
      if(draft[u.id])button(actions,"명령 취소",()=>assign(u,null));
    }
  }else{
    const owner=state.owners[at];
    line((owner===HUMAN?"인간 점령":owner?title(owner)+" 세력":"미점령지")+(v?" - "+(isHorde(v)?"좀비 무리":countries[v.home].name+" "+pawnName(v)):" - 주둔 없음"));
    const fight=forecast?.battles.find(b=>b.at===at);
    if(fight)line(battleCaption(fight,state,v,forecast)?.text||(isHorde(v)?"교대 이동":fight.attack+" : "+fight.defense),"field-order-name");
    if(countries[r.country].seat===at&&!grave)line("거점 점령 → 묘지 / 2턴 뒤 소환","grave-time");
    if(v?.kind==="army")line("퇴로를 막고 협공하면 해산","rout-tip");
    if(v&&humans[v.id]){
      const front=fronts[v.home];
      if(front?.active)line("현지 반격");else if(watchful(state))line("경계 중");
      line(describeOrder(world,state,v.id,humans[v.id]),"field-order-name");
      if(v.kind==="search"&&state.intel[v.home]&&state.turn-state.intel[v.home].turn<=3)line("마지막 단서 - "+title(state.intel[v.home].at));
    }

    actions=el(p,"div","field-actions");
    if(!state.ending&&isHorde(v))button(actions,"무리 선택",()=>select("unit",v.id));
    if(!state.ending&&state.mage===at)button(actions,"주술사 선택",()=>select("mage",at));
    if(view.camera.k<view.detailLimit)button(actions,"구역 확대",()=>{view.focus(at);render();});
  }
  if(grave&&sel.type==="tile")line("묘지 - "+graveTiming(at),"grave-time");
  else if(grave)el(p.querySelector(".field-order-name"),"span","grave-time"," - "+graveTiming(at));
  if(sel.type==="tile"){localOrders(p,at);return;}
  if(state.ending)return;
  const opts=el(p,"details","field-options");
  // On compact screens the order list also houses cancel/hold so the board stays tappable.
  const fold=matchMedia("(max-width:690px) and (min-height:541px)").matches;
  if(u){
    el(opts,"summary","","이웃 구역");
    for(const id of new Set([...neighbours(world,state,at),...r.coast])){
      const order=commandFor(u,id);if(!order)continue;
      const b=button(opts,title(id),()=>assign(u,order),"field-row");b.dataset.destination=id;
      el(b,"small","",commandName(order,u)+(order.type==="support"?" +1":distantSupport("unit",u.id,id)?" - 지원 불가":"")+(occupied[id]&&!isZombie(occupied[id])?" - "+pawnName(occupied[id]):state.graves[id]?" - 묘지":""));
    }
  }else{
    // Dormant graves first: they are where the mage is usually headed.
    const places=[...new Set([...reach,...Object.values(draft).filter(o=>o.type==="move"&&mageCommand(o.to)).map(o=>o.to),...Object.values(state.units).filter(u=>u.kind==="bridge"&&mageCommand(u.at)).map(u=>u.at)])].sort((a,b)=>Number(Boolean(state.graves[b]))-Number(Boolean(state.graves[a]))||title(a).localeCompare(title(b),"ko"));
    el(opts,"summary","",(view.width<360?"목적지 ":"갈 수 있는 구역 ")+places.length);
    for(const id of places){
      const b=button(opts,title(id),()=>pick("tile",id),"field-row");
      const choice=mageCommand(id);b.dataset.destination=id;b.dataset.action=choice.kind;
      el(b,"small","",mageLabel(choice,id)+(choice?.kind==="support"?" +1":distantSupport("mage","mage",id)?" - 지원 불가":"")+(state.graves[id]?" - 묘지":""));
      if(reach.has(id)&&choice?.kind==="support"){
        const walk=button(opts,title(id),()=>moveMage(id,true),"field-row");walk.dataset.destination=id;walk.dataset.action="move";
        el(walk,"small","","이동");
      }
    }
  }
  if(fold&&actions.childElementCount)opts.querySelector("summary").after(actions);
}
function bulkButton(p,id,label,orders){
  const count=Object.keys(orders).length;
  if(!count)return;
  const b=button(p,label,()=>{
    if(state.ending||locked)return;
    remember();resetMoment();
    Object.assign(draft,orders);plan();save();clear();
    const msg=label+" - "+count+"개 예약";
    note(msg);flash(msg+" - 되돌리기 가능");
  },"field-row bulk-orders");
  b.id=id;b.dataset.count=count;el(b,"small","",count+"개 예약");
}
function goalsList(p){
  const left=Object.keys(countries).filter(c=>!state.conquered[c]);
  if(!left.length)return;
  const list=el(p,"details","objectives");
  el(list,"summary","","남은 목표 "+left.length+"곳");
  const forces=Object.values(state.units);
  for(const code of left.sort((a,b)=>countries[a].name.localeCompare(countries[b].name,"ko"))){
    const seat=countries[code].seat;
    const targets=zombieHeld(state,seat)?forces.filter(u=>u.home===code&&u.kind==="army").map(u=>u.at):[seat];
    for(const at of targets){
      const b=button(list,countries[code].name,()=>select("tile",at,true),"field-row");
      b.dataset.goal=at;
      el(b,"small","",(at===seat?"★ ":"남은 정규군 - ")+title(at));
    }
  }
}
function renderMenu(){
  for(const b of $("field-panel").querySelectorAll("[data-pane]"))b.setAttribute("aria-pressed",b.dataset.pane===tab);
  const p=$("field-content");p.replaceChildren();
  if(tab==="forces"){
    if(mode){
      const bar=el(p,"div","field-match");
      el(bar,"span","field-order-name",(state.difficulty==="hard"?"강한 대응":"기본")+" / "+modeName(mode));
      button(bar,"새 판",chooseMode,"field-minor new-match").setAttribute("aria-haspopup","dialog");
    }
    el(p,"p","",graveLine());
    const count=Object.keys(replay).length;
    if(count&&!issuedCount()&&!locked&&!state.ending){
      const b=button(p,"이전 무리 명령 "+count+"개 재예약",()=>{
        if(locked||state.ending||issuedCount())return;
        remember();resetMoment();draft={...structuredClone(replay),...draft};plan();save();clear();
        const msg="무리 명령 "+count+"개 재예약";
        note(msg);flash(msg);
      },"field-row");
      b.id="repeat-orders";
    }
    if(!locked&&!state.ending){
      bulkButton(p,"repeat-guard","수비 지원 유지",standingGuard(world,state,state,guards,draft));
      if(Object.keys(ours).length>=4)bulkButton(p,"move-reserves","후방 한 칸 전진",reserves(world,state,draft,mageTo));
    }
    const bridges=Object.values(state.units).filter(u=>u.kind==="bridge");
    if(bridges.length){
      const routes=el(p,"details");el(routes,"summary","","시체 다리 "+bridges.length+"개");
      for(const u of bridges)button(routes,title(u.at),()=>select("tile",u.at,true),"field-row");
    }
    const mage=button(p,"주술사",()=>select("mage",state.mage,true),"field-row");glyph(mage,"ink-mage","asset-mage");el(mage,"small","",title(state.mage));
    const queue=orderQueue(world,state,draft);
    const many=queue.length>=4&&!state.ending;
    if(many){
      const nav=el(p,"div","queue-tools");
      const count=queue.filter(u=>!draft[u.id]).length;
      const toggle=button(nav,"미명령만 "+count,()=>{freeOnly=!freeOnly;renderMenu();$("only-free").focus({preventScroll:true});},"field-minor");
      toggle.id="only-free";toggle.setAttribute("aria-pressed",String(freeOnly));
      button(nav,"다음 무리  ›",focusFree,"field-minor").disabled=!count;
      if(freeOnly&&!count)el(p,"p","queue-end","모든 무리에 명령을 내렸습니다.");
    }
    for(const u of queue){
      if(many&&freeOnly&&draft[u.id])continue;
      const b=button(p,title(u.home)+" 무리",()=>select("unit",u.id,true),"field-row");glyph(b,"ink-"+pawnMark(u),"asset-"+sourceStyle(u.home));
      b.classList.toggle("is-planned",Boolean(draft[u.id]));b.dataset.unit=u.id;
      el(b,"small","",title(u.at)+" - "+(draft[u.id]?"✓ ":"")+(state.graves[u.at]?.due<state.turn&&!draft[u.id]?"소환 준비":orderText(u,ours[u.id])));
    }
    for(const [c,f] of Object.entries(state.fallen))if(!f.deployed)el(p,"p","",countries[c].name+" 무리 - 이어진 좀비 땅이 생기면 합류");
  }else if(tab==="log"){
    el(p,"p","field-order-name","정복 "+Object.keys(state.conquered).length+" / "+Object.keys(countries).length+" 국가와 지역");
    goalsList(p);
    if(mode===OPEN&&Object.keys(humans).length){
      const intel=el(p,"details","enemy-list");
      el(intel,"summary","","인간 명령 / "+Object.keys(humans).length);
      for(const [id,o] of Object.entries(humans)){
        const u=state.units[id];
        const jump=button(intel,title(u.at)+" "+pawnName(u),()=>select("tile",u.at,true),"field-row");
        el(jump,"small","",describeOrder(world,state,id,o));
      }
    }
    if(!state.history.length)el(p,"p","","첫 턴 종료 후 기록됩니다.");
    for(const h of state.history){
      el(p,"div","field-log-turn",seasonName(h.turn)+" - "+h.turn+"턴");
      for(const e of h.events.filter(e=>mode!==BLIND||e.type!=="alert"))button(p,eventText(e),()=>{if(e.at)select("tile",e.at,true);},"field-log-line");
    }
  }else{
    fieldGuide(p,rulesFor(mobilization(state)),(state.difficulty==="hard"?"강한 대응":"기본")+" / "+modeName(mode),enterLesson);
  }
}
function render(){
  $("campaign").dataset.phase=review?"results":locked?"update":state.ending?"end":"orders";
  $("campaign").classList.toggle("reviewing",!!review);
  const tally=$("human-count");
  tally.hidden=!review;
  tally.textContent=!review?"":review.human.actions?"인간 행동 "+review.human.actions:review.human.rows.length?"인간 전원 대기":"인간 없음";
  if(!review){
    $("review-count").textContent=$("review-head").textContent=$("review-detail").textContent="";
    $("review-current").removeAttribute("aria-label");
    $("review-current").removeAttribute("data-tone");
    $("review-title").textContent="턴 결과";
    $("review-items").replaceChildren();
  }
  $("campaign").classList.toggle("game-over",!!state.ending&&!locked);
  $("review-bar").hidden=!review;
  $("field-dock").hidden=!!review||locked;
  $("turn-passage").hidden=!locked;
  $("campaign").setAttribute("aria-busy",String(locked));
  $("war-map").inert=locked;
  $("field-menu").disabled=$("show-report").disabled=$("field-compass").disabled=locked;
  for(const id of ["field-menu","show-report"]){
    const control=$(id);
    control.title=review?(id==="field-menu"?"결과 목록":tally.textContent+" - 인간 명령 보기"):id==="field-menu"?"전선 메뉴":"전황 기록";
    control.setAttribute("aria-label",control.title);
    control.setAttribute("aria-controls",review?"review-index":"field-panel");
  }
  const reading=panel==="menu"&&tab==="guide";
  $("field-panel").classList.toggle("is-guide",reading);
  $("field-panel").setAttribute("aria-label",reading?"규칙":"전선 메뉴");
  $("guide-shade").hidden=!reading;
  if(!reading&&$("guide-focus").open)$("guide-focus").close();
  if(panel!=="info")$("field-info").replaceChildren();
  if(panel!=="menu")$("field-content").replaceChildren();
  $("field-info").hidden=panel!=="info";$("field-panel").hidden=panel!=="menu";$("field-menu").setAttribute("aria-expanded",panel==="menu");
  $("field-location").textContent=countries[regions[state.mage].country].name+" - "+title(state.mage);
  const showing=Math.max(1,state.turn-(locked||state.ending?1:0));
  const shown=seasonOf(showing);
  $("turn-count").textContent=showing+"턴";
  $("find-mage").hidden=locked||!!state.ending||!!review;$("find-hordes").hidden=!!state.ending;
  $("turn-year").textContent=shown.year;$("turn-number").textContent=shown.season;
  $("season-seal").dataset.season=String(seasonIndex(showing)%4);
  const total=Object.keys(ours).length,issued=issuedCount();
  $("horde-count").textContent=total;$("issued-count").textContent=issued;
  const forceLabel="무리 명령 "+issued+"/"+total+" - 내 무리 열기";
  $("find-hordes").setAttribute("aria-label",forceLabel);$("find-hordes").title=forceLabel;
  const magePlan=mageTo?"이동":draft.mage?"지원":state.graves[state.mage]&&!occupied[state.mage]?"의식":"대기";
  $("find-mage").classList.toggle("is-planned",Boolean(mageTo||draft.mage));
  $("find-mage").setAttribute("aria-label","주술사 선택 - "+magePlan);
  $("find-mage").title="주술사 / "+magePlan+" (M)";
  $("find-hordes").classList.toggle("all-planned",issued===total&&total>0);
  $("restart-game").hidden=false;$("restart-game").disabled=locked;
  $("end-turn").disabled=locked||!!review||!mode;
  $("apply-turn").disabled=!review||locked;
  $("apply-turn").title=review?.result.state.ending?"확인하고 최종 결과 보기":"확인하고 다음 턴 명령 입력";
  $("end-turn").title=state.ending?"새 판":"턴 진행";
  $("end-turn").querySelector("span").textContent=state.ending?"새 판":"턴 진행";
  $("end-turn").querySelector("use").setAttribute("href",state.ending?"#i-restart":"#i-next");
  changeNotice();
  $("campaign").classList.toggle("at-risk",!$("field-danger").hidden);
  if(panel==="info"&&selection)renderInfo();if(panel==="menu")renderMenu();
  const waiting=Math.max(0,total-issued);
  $("next-free").hidden=!!lesson||locked||!!review||!!state.ending||total<4||waiting===0;
  $("next-free").setAttribute("aria-label","다음 미명령 무리 / "+waiting+"개 남음");
  $("next-free").title="다음 미명령 무리 (N) / "+waiting+"개 남음";
  exercise();
  view.guideUnits=total>=4&&!lesson&&!review&&!locked&&!state.ending;
  if(review)view.setBoard(state,{},review.human.orders,null,null,{},null);
  else if(locked)view.setBoard(state,{},{},null,null,{},null);
  else view.setBoard(state,ours,humans,selection,mageTo,draft,forecast);
}
function reviewingStep(index,subject=null){
  if(!review)return;
  // A manual selection expresses a new focus. Never snap back from it.
  if(review.automatic)review.automatic=null;
  const rows=review.items;
  review.index=(index%rows.length+rows.length)%rows.length;
  const selected=typeof subject==="string"&&Object.hasOwn(review.human.byId,subject)?review.human.byId[subject]:null;
  review.subject=selected?.id||null;
  const own=selected&&selected.index<0,base=rows[review.index];
  const row=review.current=own?{at:selected.at,stamp:"대기",score:"",rank:1,title:title(selected.at)+" - 인간 대기",tone:"human",focus:[selected.at],facts:[pawnName(state.units[selected.id])+" - 제자리 수비"]}:base;
  const facts=selected&&!own?[title(selected.at)+" - "+selected.text,...row.facts]:row.facts;
  $("review-count").textContent=state.turn+"턴 결과   "+(own?"인간 명령":(review.index+1)+" / "+rows.length);
  $("review-head").textContent=row.title+(row.score?"   "+row.score:"");
  $("review-detail").textContent=facts.slice(0,selected?1:2).join(" / ");
  $("review-current").setAttribute("aria-label",row.title+" "+row.score+" - "+facts.join(" / ")+" / 전체 결과 보기");
  $("review-current").dataset.tone=row.tone;
  for(const side of ["prev","next"])$("review-"+side).disabled=rows.length===1&&!selected;
  const browsing=view.review===review;
  view.haltCamera();view.inkEpoch=0;
  view.review=review;
  view.frameReview(row);
  note($("review-count").textContent+" - "+row.title+" "+row.score+" - "+facts.join(" / "));
  save();render();view.revealResult();
  if(browsing&&!view.motion.matches)$("review-current").animate?.([{opacity:.55},{opacity:1}],{duration:152});
}
function openReviewIndex(people=false){
  if(!review)return;
  closeCompass();
  const p=$("review-items");p.replaceChildren();
  const {human}=review,held=human.rows.length-human.actions;
  $("show-battles").setAttribute("aria-pressed",String(!people));
  $("show-humans").setAttribute("aria-pressed",String(people));
  $("review-title").textContent=state.turn+"턴 - "+(people?"인간 행동 "+human.actions+" - 대기 "+held:"결과 "+review.items.length+"곳");
  $("review-legend").hidden=people;
  if(people){
    if(!human.rows.length)el(p,"p","empty-orders","남은 인간 부대가 없습니다.");
    for(const a of human.rows){
      const unit=state.units[a.id];
      const b=button(p,"",()=>{
        $("review-index").close();inspectReview("pawn",a.id);
        $("review-current").focus({preventScroll:true});
      },"review-entry person-order");
      b.setAttribute("aria-current",String(review.subject===a.id));
      b.dataset.actor=a.id;b.dataset.kind=human.orders[a.id].type;
      el(b,"b","",title(a.at)+" - "+pawnName(unit));
      el(b,"small","",a.text);
    }
  }else review.items.forEach((row,i)=>{
    const b=button(p,"",()=>{
      $("review-index").close();reviewingStep(i);$("review-current").focus({preventScroll:true});
    },"review-entry");
    b.dataset.tone=row.tone;
    b.setAttribute("aria-current",String(i===review.index));
    el(b,"b","",row.title+(row.score?"   "+row.score:""));
    el(b,"small","",row.facts.join(" / "));
  });
  p.scrollTop=0;
  if(!$("review-index").open)$("review-index").showModal();
  p.querySelector('[aria-current="true"]')?.scrollIntoView({block:"nearest"});
}
function inspectReview(type,id){
  if(type==="result"){reviewingStep(+id);return;}
  const at=type==="mage"?state.mage:type==="pawn"?state.units[id]?.at:id;
  if(!at)return;
  const member=type==="mage"?"mage":type==="pawn"?id:null;
  const person=member&&review.human.byId[member];
  if(person){
    reviewingStep(person.index<0?review.index:person.index,person.id);return;
  }
  let i=member?review.items.findIndex(g=>g.lines.some(l=>l.id===member)):-1;
  if(i<0)i=review.items.findIndex(g=>g.at===at);
  if(i<0)i=review.items.findIndex(g=>g.focus.includes(at));
  if(i>=0)reviewingStep(i);
  else if(type==="cluster"||view.overview)view.focus(at);
}
function startReview(position=0,subject=null){
  if(locked||state.ending||review||!mode)return;
  closeCompass();resetMoment();view.resetInput();
  view.haltCamera();
  const previous=view.framing();
  const result=resolveTurn(world,state,draft,mageTo);
  const items=reviewTurn(world,state,result,draft);
  review={result,items,index:0,human:revealedHumans(world,state,result,items)};
  selection=null;panel=null;undoStack=[];
  reviewingStep(position,subject);
  if(!position&&!review.subject)review.automatic={previous,next:view.destination()};
  if(saveFailed)flash("저장 불가 - 이 창에서만 진행");
  $("review-bar").focus({preventScroll:true});
}
function resumeReview(saved){
  if(!state.ending&&saved?.review?.turn===state.turn&&Number.isInteger(saved.review.index)){
    startReview(saved.review.index,saved.review.subject);return true;
  }
  return false;
}
function endTurn(){
  if(lesson&&view.lesson?.kind!=="advance")return;
  if(locked||review||!mode)return;
  if(state.ending){chooseMode();return;}
  startReview();
}
function applyTurn(){
  if(!review||locked||restartDialog.open||$("review-index").open)return;
  const before=state,{result,automatic}=review;
  locked=true;
  // A quick confirm can interrupt the automatic first close-up. Continue
  // from the visible projection, never jump ahead to its planned endpoint.
  if(automatic&&view.flight?.end===automatic.next)automatic.next=view.framing();
  view.haltCamera();view.inkEpoch=0;
  const traces=view.traces();
  const next=result.state.turn,change=seasonIndex(before.turn)!==seasonIndex(next);
  $("passage-from").textContent=change?seasonName(before.turn):before.turn+"턴";
  $("passage-to").textContent=result.state.ending?"최종 전황":change?seasonName(next):next+"턴";
  review=null;view.review=null;
  view.resetInput();closeCompass();resetMoment();
  guards=standingGuard(world,before,result.state,draft);
  replay=repeatable(world,before,result.state,draft);
  view.joined(before,result);
  state=result.state;draft={};mageTo=null;selection=null;panel=null;undoStack=[];
  plan();save();
  const top=playerResult(before,result);
  note(top&&!(mode===BLIND&&top.type==="alert")?eventText(top):"다음 턴");
  view.weather.begin(before,state);
  render();
  view.animate(before,result,()=>{
    if(automatic&&!state.ending)view.returnFromReview(automatic);
    locked=false;render();
    if(lesson&&state.turn>2)view.home();
    if(state.ending==="caught")view.focus(state.mage);
    if(!lesson)feedback(top);
    if(saveFailed)flash("저장 불가 - 이 창에서만 진행");
    if(lesson&&state.turn>2)$("drill-return").focus({preventScroll:true});
    else if(state.ending)$("retry").focus({preventScroll:true});
    else $("war-map").focus({preventScroll:true});
  },traces);
}
function chooseMode(){
  if(lesson||locked||restartDialog.open)return;
  $("learn-start").hidden=!!mode;
  closeCompass();
  $("restart-title").textContent=mode?"다시 시작":"좀비세계정복";
  $("restart-description").textContent=(!mode||state.ending)?"시작할 묘지를 고르세요":"새로 시작하면 현재 판을 덮어씁니다.";
  $("restart-cancel").hidden=!mode;
  $("restart-confirm").textContent=mode?"다시 시작":"시작";
  const option=mode===BLIND?$("mode-hidden"):$("mode-shown");
  option.checked=true;
  picker.choose(state.origin);
  $(state.difficulty==="hard"?"level-hard":"level-normal").checked=true;
  restartDialog.showModal();
  option.focus({preventScroll:true});
}
function restart(same=false){
  const replacing=!!mode;
  lastFree=null;freeOnly=false;
  if(locked||same&&!state.ending||!same&&!restartDialog.open)return;
  const origin=same?state.origin:picker.current(),level=same?state.difficulty:$("level-hard").checked?"hard":"normal";
  if(!same)mode=$("mode-hidden").checked?BLIND:OPEN;
  if(restartDialog.open)restartDialog.close();
  view.stop();view.resetInput();review=null;view.review=null;$("review-items").replaceChildren();
  resetMoment();undoStack=[];replay={};guards={};state=createCampaign(world,origin,level);draft={};mageTo=null;tab="forces";locked=false;
  plan();save();clear();view.home();
  note(title(state.origin)+"에서 새 판을 시작합니다."+(saveFailed?" - 이 브라우저에서 저장할 수 없습니다.":""));
  if(replacing)flash(title(state.origin)+" - 1턴 시작",1400);
  $("find-mage").focus({preventScroll:true});
}
$("learn-start").addEventListener("click",enterLesson);
$("drill-exit").addEventListener("click",leaveLesson);
$("drill-return").addEventListener("click",leaveLesson);
$("drill-retry").addEventListener("click",enterLesson);
$("next-free").addEventListener("click",focusFree);
document.addEventListener("keydown",e=>{
  if(!lesson||locked||review||e.repeat||e.defaultPrevented||!$("war-map").contains(e.target))return;
  if(e.key==="Enter"||e.key===" "){
    ignoreEcho(e);
    const step=view.lesson;
    if(step.id){
      if(selection)pickLesson("tile",step.to);else pickLesson(step.id==="mage"?"mage":"pawn",step.id);
      if(view.lesson.kind==="advance")$("end-turn").focus({preventScroll:true});
      else if(!selection)$("war-map").focus({preventScroll:true});
    }
  }
},true);
$("restart-game").addEventListener("click",()=>{if(!locked&&!restartDialog.open)chooseMode();});
restartDialog.addEventListener("cancel",e=>{if(!mode)e.preventDefault();});
$("restart-cancel").addEventListener("click",()=>{if(mode)restartDialog.close();});
$("restart-confirm").addEventListener("click",()=>restart());
$("retry").addEventListener("click",()=>restart(true));
$("review-current").addEventListener("click",()=>openReviewIndex());
$("show-battles").addEventListener("click",()=>openReviewIndex());
$("show-humans").addEventListener("click",()=>openReviewIndex(true));
$("review-close").addEventListener("click",()=>$("review-index").close());
$("review-index").addEventListener("close",()=>$("review-items").replaceChildren());
$("review-prev").addEventListener("click",()=>{if(review)reviewingStep(review.index-1);});
$("review-next").addEventListener("click",()=>{if(review)reviewingStep(review.index+1);});
// Double taps can land on the map or another control after the first
// button disappears. Guard that point only. A fresh press elsewhere works.
let activation=null;
const repeatedTap=e=>activation&&e.isTrusted&&performance.now()-activation.time<300&&
  Math.hypot(e.clientX-activation.x,e.clientY-activation.y)<(activation.turn?8:23);
function ignoreEcho(e){e.preventDefault();e.stopImmediatePropagation();}
document.addEventListener("pointerdown",e=>{
  if(repeatedTap(e))ignoreEcho(e);
  else activation=null;
},true);
document.addEventListener("click",e=>{
  if(!e.detail)return;
  if(repeatedTap(e)){ignoreEcho(e);return;}
  if(e.target.closest("#apply-turn,#end-turn,#retry,#restart-confirm"))activation={time:performance.now(),x:e.clientX,y:e.clientY,turn:!!e.target.closest("#end-turn,#apply-turn")};
},true);
document.addEventListener("keydown",e=>{
  if(e.repeat&&(e.key==="Enter"||e.key===" "))ignoreEcho(e);
},true);
$("apply-turn").addEventListener("click",applyTurn);
$("end-turn").addEventListener("click",endTurn);
$("field-menu").addEventListener("click",()=>panel==="menu"?clear():menu());
$("find-mage").addEventListener("click",()=>{if(!locked)select("mage",state.mage,true);});
$("find-hordes").addEventListener("click",()=>menu("forces"));
$("show-report").addEventListener("click",()=>review?openReviewIndex(true):menu("log"));
const closeBook=()=>{clear();$("field-menu").focus({preventScroll:true});};
$("field-panel").querySelector("[data-close]").addEventListener("click",closeBook);
$("guide-shade").addEventListener("click",closeBook);
$("guide-focus").addEventListener("close",()=>$("guide-focus").replaceChildren());
for(const b of $("field-panel").querySelectorAll("[data-pane]"))b.addEventListener("click",()=>menu(b.dataset.pane));
$("field-compass").addEventListener("click",()=>{const group=$("field-zoom");group.hidden=!group.hidden;$("field-compass").setAttribute("aria-expanded",!group.hidden);});
$("weather-motion").addEventListener("click",()=>view.weather.toggleMotion());
for(const b of $("field-zoom").querySelectorAll("[data-camera]"))b.addEventListener("click",()=>{
  const action=b.dataset.camera;
  if(action==="world"){clear();view.all();}else if(action==="mage"){clear();view.focus(state.mage);}else view.zoom(action==="in"?1.55:1/1.55);
});
$("undo-order").addEventListener("click",undo);
$("risk-undo").addEventListener("click",undo);
$("risk-focus").addEventListener("click",()=>{clear();view.focus(view.fate?.at||mageTo||state.mage);});
document.addEventListener("keydown",e=>{
  if($("guide-focus").open)return;
  if(lesson&&!$("review-index").open&&!e.defaultPrevented){
    if(e.key==="Escape"){e.preventDefault();leaveLesson();return;}
    if(!review){if(e.key.toLowerCase()==="z")undo();return;}
  }
  if(panel==="menu"&&tab==="guide"){
    if(e.key==="Escape"){e.preventDefault();closeBook();}
    if(e.key==="Tab"){
      const controls=Array.from($("field-panel").querySelectorAll("button:not(:disabled),summary,a[href]")).filter(el=>el.getClientRects().length);
      const first=controls[0],last=controls.at(-1);
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
      if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
    }
    return;
  }
  if(restartDialog.open||$("review-index").open||e.defaultPrevented||locked||e.altKey||e.metaKey||e.ctrlKey)return;
  if(review){
    if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();reviewingStep(review.index+(e.key==="ArrowLeft"?-1:1));}
    else if(e.key==="Escape"){closeCompass();$("review-current").focus();}
    return;
  }
  if(e.key==="Escape"){clear();$("war-map").focus({preventScroll:true});return;}
  if(state.ending)return;
  switch(e.key.toLowerCase()){
    case "z":undo();break;
    case "m":select("mage",state.mage,true);$("field-info").querySelector("summary")?.focus();break;
    case "n":focusFree();break;
    case "h":menu("forces");$("field-content").querySelector("[data-unit],.field-row")?.focus();break;
  }
});
window.addEventListener("storage",e=>{
  if(practice||e.key!==key||!e.newValue)return;
  const other=load();if(!other)return;
  if(lesson)leaveLesson();
  if(restartDialog.open)restartDialog.close();
  if($("review-index").open)$("review-index").close();
  view.stop();view.resetInput();review=null;view.review=null;resetMoment();undoStack=[];mode=savedMode(other);state=other.state;guards=standingGuard(world,state,state,other.guards||{});replay=repeatable(world,state,state,other.repeat||{});draft=other.draft||{};mageTo=other.mageTo||null;selection=null;panel=null;
  locked=false;plan();render();if(resumeReview(other))return;note("다른 창에서 저장한 전역을 이어갑니다.");
});
render();if(!loaded){view.home(true);chooseMode();}else if(state.turn>1)view.focus(state.mage,true);else view.home(true);
if(!resumeReview(loaded)&&mode&&$("field-danger").hidden)note(state.ending?(state.ending==="won"?"세계 정복":"주술사 체포"):"전역을 이어갑니다.");
