import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createCampaign,resolveTurn,occupantMap,spot} from "../campaign-rules.mjs";
import {reviewTurn,revealedHumans} from "../campaign-review.mjs";
const read=f=>JSON.parse(readFileSync(new URL(f,import.meta.url),"utf8"));
const w=read("../campaign-map.json");
const start=()=>createCampaign(w);
const assault=(s,help=false)=>{
  const id=occupantMap(s).PRT1.id;
  return {[id]:{type:"move",to:"PRT0"},...(help?{mage:{type:"support",unit:id,to:"PRT0"}}:{})};
};
const show=(s,d={},mage=null)=>{
  const r=resolveTurn(w,s,d,mage);
  return reviewTurn(w,s,r,d);
};
test("Review shows a genuine wait without inventing combat",()=>{
  const [row]=show(start());
  assert.equal(row.stamp,"변동 없음");
  assert.deepEqual(row.lines,[]);
});
test("A tied assault and a successful ritual have separate explanations in the same season",()=>{
  const s=start();
  const [a,b]=show(s,assault(s),"PRT2");
  assert.equal(a.stamp,"막힘");
  assert.equal(a.score,"1 : 1");
  assert.equal(a.lines[0].kind,"blocked");
  assert.ok(a.facts.includes("동률"));
  assert.equal(b.stamp,"무리 소환");
  assert.equal(b.lines[0].id,"mage");
  assert.match(b.facts.join(" "),/주술사 의식/);
});
test("The Lisbon assault shows a separate support, entry and retreat on the old map",()=>{
  const s=start(),d=assault(s,true),r=resolveTurn(w,s,d),before=structuredClone({s,d,r});
  const a=reviewTurn(w,s,r,d);
  assert.deepEqual(before,{s,d,r});
  assert.equal(a.length,1);
  const [g]=a;
  assert.equal(g.stamp,"점령");
  assert.equal(g.lines[1].supportFor,g.lines[0].id);
  assert.equal(g.score,"2 : 1");
  assert.deepEqual(g.lines.map(l=>[l.from,l.to,l.kind]),[["PRT1","PRT0","move"],["PRT1","PRT0","help"],["PRT0","PRT2","retreat"]]);
  assert.match(g.facts.join(" "),/리스본 → 에보라 퇴각/);
  const [trap]=show(r.state);
  assert.equal(trap.stamp,"주술사 체포");
  assert.equal(trap.lines[0].side,"human");
});
test("A retreat capture takes precedence over the winning battle score on older saves",()=>{
  const s=start();
  s.turn=2;s.mage="PRT2";
  const [a]=show(s,assault(s,true));
  assert.equal(a.title,"에보라 - 주술사 체포");
  assert.equal(a.score,"");
  assert.match(a.facts[0],/리스본 → 에보라 퇴각/);
  assert.match(a.facts[1],/점령 2 : 1/);
  assert.ok(a.lines.some(l=>l.kind==="retreat"&&l.to==="PRT2"));
});
test("A mage in the same district may support its defender without moving",()=>{
  const s=start(),h=occupantMap(s).PRT1;
  const [row]=show(s,{mage:{type:"support",unit:h.id,to:h.at}});
  assert.equal(row.stamp,"지원");
  assert.match(row.facts.join(" "),/주술사 지원/);
  assert.equal(row.lines[0].from,row.lines[0].to);
  assert.equal(row.lines[0].supportFor,undefined);
});
test("A full campaign review accounts for every order, broken crossing, cut and retreat without changing adjudication",()=>{
  let s=start(),lost=0,cuts=0,retreats=0;
  for(const turn of read("./porto.json")){
    const r=resolveTurn(w,s,turn.draft,turn.mageTo);
    const snapshot=JSON.stringify([s,turn.draft,r]);
    const groups=reviewTurn(w,s,r,turn.draft);
    assert.equal(JSON.stringify([s,turn.draft,r]),snapshot);
    assert.ok(groups.length&&groups.every(g=>g.title&&g.facts.length&&g.focus.every(at=>spot(w,at))));
    assert.ok(groups.every(g=>g.stamp==="변동 없음"||!g.facts.includes("양측이 위치를 지켰습니다")));
    const lines=groups.flatMap(g=>g.lines),shown=revealedHumans(w,s,r,groups);
    for(const row of shown.rows){
      assert.deepEqual(shown.orders[row.id],r.combat.orders[row.id]);
      if(!row.hold)assert.ok(row.index>=0&&groups[row.index].lines.some(l=>l.id===row.id));
      if(r.combat.cuts.includes(row.id))assert.match(row.text,/지원 차단/);
      if(r.combat.bounced.some(e=>e.id===row.id))assert.match(row.text,/막힘/);
    }
    for(const [id,o] of Object.entries(r.combat.orders)){
      if(o.type==="hold")continue;
      assert.ok(lines.some(l=>l.id===id&&l.from===s.units[id].at&&l.to===o.to));
    }
    for(const id of r.combat.cuts){
      assert.ok(lines.some(l=>l.id===id&&l.kind==="cut"));cuts++;
    }
    for(const e of r.events){
      if(e.type==="retreat"){
        assert.ok(lines.some(l=>l.kind==="retreat"&&l.from===e.from&&l.to===e.at));retreats++;
      }
      if(e.type==="stranded"){
        assert.ok(lines.some(l=>l.kind==="blocked"&&l.from===e.from&&l.to===e.at));lost++;
      }
      if(e.type==="won")assert.equal(groups[0].stamp,"세계 정복");
    }
    s=r.state;
  }
  assert.equal(s.ending,"won");
  assert.ok(lost&&cuts&&retreats);
});

function reveal(s,d={}){
  const result=resolveTurn(w,s,d);
  const groups=reviewTurn(w,s,result,d);
  return {...revealedHumans(w,s,result,groups),groups,next:result.state};
}
test("All passive orders are public in review, even when the defender retreats",()=>{
  const s=start(),d=assault(s,true),a=reveal(s,d);
  assert.equal(a.actions,0);
  assert.equal(a.rows.length,128);
  assert.ok(a.rows.every(x=>x.hold&&a.orders[x.id].type==="hold"));
  assert.equal(a.rows[0].at,"PRT0");
  assert.equal(a.rows[0].index,0);
  assert.equal(a.rows[0].text,"대기 / 퇴각 → 에보라");
  assert.equal(a.rows[1].index,-1);
  assert.ok(a.rows[0].affected);
  assert.equal(a.byId[occupantMap(s).PRT1.id],undefined);
});
test("The attacker on the next turn is the former Lisbon defender",()=>{
  const s=start(),a=reveal(s,assault(s,true)),b=reveal(a.next);
  assert.equal(b.actions,1);
  assert.equal(b.rows[0].id,a.rows[0].id);
  assert.equal(b.rows[0].at,"PRT2");
  assert.equal(b.rows[0].text,"공격 → 포르투");
  assert.equal(b.groups[b.rows[0].index].stamp,"주술사 체포");
  assert.equal(b.next.ending,"caught");
  assert.equal(a.rows[0].text,"대기 / 퇴각 → 에보라");
});
test("Active orders precede holds and focus the exact support on the hard Zaragoza opening",()=>{
  const s=createCampaign(w,"ESP5","hard"),a=reveal(s);
  assert.equal(a.actions,4);
  assert.equal(a.rows[4].text,"대기");
  for(const row of a.rows.slice(0,4)){
    assert.match(row.text,/수비 지원/);
    const g=a.groups[row.index];
    assert.ok(g.lines.some(l=>l.id===row.id&&l.kind==="help"&&l.side==="human"&&l.to===a.orders[row.id].to));
  }
});

test("Porto joins the Evora attack even when Porto is listed first",()=>{
  const s=resolveTurn(w,start(),{},"PRT2").state;
  const {PRT1:p,PRT2:e}=occupantMap(s);
  const orders={[p.id]:{type:"support",unit:e.id,to:"PRT0"},[e.id]:{type:"move",to:"PRT0"}};
  const group=show(s,orders).find(row=>row.at==="PRT0");
  const join=group.lines.find(l=>l.id===p.id);
  assert.equal(join.supportFor,e.id);
  assert.equal(join.to,"PRT0");
  assert.equal(group.score,"2 : 1");
  const defense=show(s,{[p.id]:{type:"support",unit:e.id,to:e.at}});
  const guard=defense.flatMap(g=>g.lines).find(l=>l.id===p.id);
  assert.equal(guard.kind,"help");
  assert.equal(guard.supportFor,undefined);
});
