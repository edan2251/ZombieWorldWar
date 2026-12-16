// A read-only account of the adjudication. One entry per destination, with
// retreats attached to the fight that caused them. No forecasts, AI or dice.
import {isZombie,isHorde,spot,occupantMap,validMageSupport} from "./campaign-rules.mjs?v=47";

import {describeOrder} from "./campaign-intel.mjs?v=47";

// Only call after adjudication. The original unit is still on the paper map.
// A retreat/disband is a consequence of the order, never a new order.
export function revealedHumans(world,before,result,items){
  const {combat,events}=result,here=occupantMap(before);
  const moves=new Set(combat.bounced.map(m=>m.id)),cuts=new Set(combat.cuts);
  const routed=new Map(events.filter(e=>e.type==="retreat"||e.type==="disband").map(e=>[e.id,e]));
  const name=id=>spot(world,id)?.name||id;
  const rows=[],orders={},byId={};
  let actions=0;
  for(const [id,order] of Object.entries(combat.orders)){
    const unit=before.units[id];
    if(!unit||isZombie(unit))continue;
    orders[id]=order;
    const at=unit.at,hold=order.type==="hold";
    if(!hold)actions++;
    const outcome=routed.get(id),parts=[describeOrder(world,before,id,order,here)];
    if(cuts.has(id))parts.push("지원 차단");
    if(moves.has(id))parts.push("막힘");
    if(outcome)parts.push(outcome.type==="retreat"?"퇴각 → "+name(outcome.at):"해산");
    const index=items.findIndex(g=>hold?g.at===at:g.lines.some(l=>l.id===id&&l.kind!=="retreat"));
    const rec={id,at,hold,index,affected:!!outcome,text:parts.join(" / ")};
    byId[id]=rec;rows.push(rec);
  }
  rows.sort((a,b)=>Number(a.hold)-Number(b.hold)||Number(b.affected)-Number(a.affected));
  return {byId,orders,rows,actions};
}

export function reviewTurn(world,before,result,draft={}){
  const {events,combat}=result,here=occupantMap(before),groups=new Map();
  const name=at=>spot(world,at)?.name||at;
  const side=id=>id==="mage"?"mage":isZombie(before.units[id])?"zombie":"human";
  const group=at=>{
    if(!groups.has(at))groups.set(at,{at,rank:-1,lines:[],facts:[],tone:"plain",score:"",stamp:"",focus:[at]});
    return groups.get(at);
  };
  const mark=(g,rank,stamp,tone="plain")=>{
    if(rank>g.rank)Object.assign(g,{rank,stamp,tone});
  };
  const link=(g,id,from,to,kind,team=side(id),supportFor=null)=>{
    if((from===to&&id!=="mage")||!spot(world,from)||!spot(world,to))return;
    g.lines.push({id,from,to,kind,side:team,...(supportFor?{supportFor}:{})});
  };
  const cuts=new Set(combat.cuts),failed=new Set(combat.bounced.map(m=>m.id));
  const back=events.find(e=>e.type==="retreat"&&e.at===result.state.mage);
  const caught=events.find(e=>e.type==="caught");
  const trap=caught?group(back?.from||caught.at):null;
  const orders={...combat.orders,...(validMageSupport(world,before,draft.mage)?{mage:draft.mage}:{})};
  for(const [id,o] of Object.entries(orders)){
    if(o.type==="hold")continue;
    const from=id==="mage"?before.mage:before.units[id].at,g=group(o.to);
    const ours=side(id)!=="human";
    if(o.type==="support"){
      const aim=combat.orders[o.unit],unit=before.units[o.unit];
      const cut=cuts.has(id),miss=(aim?.type==="move"?aim.to:unit?.at)!==o.to;
      const cause=cut?"지원 차단":miss?"지원 무효":"지원";
      link(g,id,from,o.to,cut||miss?"cut":"help",side(id),aim?.type==="move"&&!cut&&!miss?o.unit:null);
      if(cut||miss)g.facts.push((id==="mage"?"주술사":(ours?"":"인간 / ")+name(from))+" "+cause);
      mark(g,cut||miss?68:ours?29:1,cause,cut||miss?(ours?"bad":"good"):"plain");
    }else{
      const miss=failed.has(id);
      link(g,id,from,o.to,miss?"blocked":"move");
      mark(g,miss?65:ours?38:8,miss?"막힘":ours?"이동":"인간 이동",miss?"bad":"plain");
    }
  }
  for(const e of events){
    if(e.type==="mage"){
      const g=trap||group(e.at);
      link(g,"mage",e.from,e.at,"move");mark(g,46,"주술사 이동");
    }
    if(e.type==="retreat"){
      const g=group(e.from);
      link(g,e.id,e.from,e.at,"retreat","retreat");
      g.facts.push((isZombie(before.units[e.id])?"무리":"인간")+" - "+name(e.from)+" → "+name(e.at)+" 퇴각");
      g.focus.push(e.at);mark(g,66,"퇴각");
    }
    if(e.type==="stranded"){
      const g=group(e.at),id=e.id||here[e.from]?.id;
      if(id&&!g.lines.some(l=>l.id===id))link(g,id,e.from,e.at,"blocked");
      g.facts.push(name(e.from)+" 출발 - 다리 붕괴");mark(g,90,"이동 실패","bad");
    }
    if(!e.at||!spot(world,e.at))continue;
    if(["advance","blocked"].includes(e.type)){
      const g=group(e.at);
      const held=e.outcome==="held",ok=held||e.type==="advance"&&e.ally;
      const label=held?"수비 성공":e.outcome==="repelled"?"진입 실패":e.outcome==="lost"?"상실":e.type==="blocked"?"막힘":"점령";
      if(e.defense>0||e.attack===0)g.score=e.attack+" : "+e.defense;
      mark(g,ok?78:83,label,ok?"good":"bad");
      if(e.tied)g.facts.push("동률");
    }
    switch(e.type){
      case "awake":{
        const g=group(e.at);
        g.facts.push(e.automatic?"잠들었던 무리가 일어남":"주술사 의식으로 무리 소환");
        mark(g,80,"무리 소환","grave");break;
      }
      case "space":group(e.at).facts.push("무리가 비키면 소환");mark(group(e.at),20,"소환 대기");break;
      case "muster":{
        const g=group(e.at);
        g.facts.push(world.countries[e.country].name+" 마지막 부대 전환 / 무리 +1");
        mark(g,37,"무리 합류","good");break;
      }
      case "grave-made":group(e.at).facts.push(result.state.graves[e.at]?.due>result.state.turn?"새 묘지 2턴":"거점 → 묘지");break;
      case "march":mark(group(e.at),39,"이동");break;
      case "bridge":mark(group(e.at),85,"다리 완성","good");break;
      case "bridge-lost":mark(group(e.at),91,"다리 파괴","bad");break;
      case "cross":mark(group(e.at),48,"상륙","good");break;
      case "spread":mark(group(e.at),50,"점령","good");break;
      case "disband":{
        const g=group(e.at),own=isHorde(before.units[e.id]);
        g.facts.push(e.kind==="army"?"퇴로 없어 정규군 해산":(own?"무리":"인간 부대")+" 해산");
        mark(g,53,"해산",own?"bad":"good");break;
      }
      case "conquered":
      case "liberated":{
        const win=e.type==="conquered",g=group(e.at);
        g.facts.push(world.countries[e.country].name+(win?" 정복":" 거점 탈환"));
        mark(g,win?87:92,win?"정복":"거점 상실",win?"good":"bad");break;
      }
      case "loss":mark(group(e.at),89,"상실","bad");break;
    }
  }
  if(trap){
    trap.focus.push(caught.at);
    if(back){
      const local=name(back.from)+" "+trap.stamp+(trap.score?" "+trap.score:"");
      trap.facts.unshift("인간 / "+name(back.from)+" → "+name(back.at)+" 퇴각",local);
      trap.score="";
    }
    else trap.facts.unshift(name(caught.at)+"에서 인간과 조우");
    mark(trap,120,"주술사 체포","bad");
  }
  if(result.state.ending==="won"){
    const last=events.filter(e=>e.type==="conquered").at(-1);
    mark(group(last?.at||result.state.mage),115,"세계 정복","good");
  }
  if(!groups.size)mark(group(before.mage),0,"변동 없음");
  for(const g of groups.values()){
    const helpers=g.lines.filter(l=>l.kind==="help");
    const heading=trap===g?caught.at:g.at;
    g.title=name(heading)+" - "+(g.stamp||"대기");
    for(const m of g.lines.filter(l=>l.kind==="move"||l.kind==="blocked"))g.facts.push((m.side==="mage"?"주술사 / ":m.side==="human"?"인간 / ":"")+name(m.from)+" → "+name(m.to)+(m.kind==="blocked"&&g.stamp!=="막힘"?" 막힘":""));
    for(const h of helpers)g.facts.push((h.side==="mage"?"주술사":(h.side==="human"?"인간 / ":"")+name(h.from))+" 지원");
    if(!g.facts.length)g.facts.push(g.stamp==="변동 없음"?"양측이 위치를 지켰습니다":g.stamp);
    g.facts=[...new Set(g.facts)];
    g.focus=[...new Set([...g.focus,...g.lines.flatMap(l=>[l.from,l.to])])];
  }
  return [...groups.values()].sort((a,b)=>b.rank-a.rank);
}
