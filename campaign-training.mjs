import {isHorde,zombieHeld} from "./campaign-rules.mjs?v=46";

// Derive the next prompt from real orders. Undoing an order rewinds the lesson
// without a second turn counter or scripted combat results.
export function lessonStep(s,draft,mageTo,inReview,busy){
  if(busy)return {kind:"moving",title:s.turn===2?"무리가 깨어납니다":"리스본으로 전진"};
  if(inReview)return {kind:"check",title:s.turn===1?"에보라에서 소환":"리스본 협공 성공"};
  if(s.turn>2)return {kind:"done",title:"포르투갈 정복"};
  const end={kind:"advance",title:s.turn===1?"묘지로 이동 준비":"협공 준비 완료"};
  if(s.turn===1)return mageTo==="PRT2"?end:
    {kind:"mage",id:"mage",at:"PRT1",to:"PRT2",title:"주술사 → 에보라"};
  const group=at=>Object.values(s.units).find(u=>isHorde(u)&&u.at===at).id;
  const id=group("PRT2"),ally=group("PRT1");
  if(draft[id]?.type!=="move"||draft[id].to!=="PRT0")return {kind:"attack",id,at:"PRT2",to:"PRT0",title:"에보라 무리 → 리스본"};
  if(draft[ally]?.type!=="support"||draft[ally].unit!==id||draft[ally].to!=="PRT0")
    return {kind:"support",id:ally,at:"PRT1",to:"PRT0",title:"포르투 무리 → 리스본"};
  return end;
}

export function orderQueue(w,s,draft){
  const rank=u=>draft[u.id]?0:w.regions[u.at].land.some(n=>!zombieHeld(s,n))?3:
    s.graves[u.at]?.due<s.turn?2:1;
  return Object.values(s.units).filter(isHorde).sort((a,b)=>rank(b)-rank(a));
}
export function nextWaiting(w,s,draft,last){
  const free=orderQueue(w,s,draft).filter(u=>!draft[u.id]);
  if(!free.length)return null;
  return free[(free.findIndex(u=>u.id===last)+1)%free.length];
}

// A moving stylus shows the gesture on the exact board projection, including
// the offset of the shaman sharing a tile with a horde. No hit targets here.
export function drawLesson(view,svg){
  const step=view.lesson;
  if(!step?.to||view.anim||view.review||!view.units[step.id])return;
  const piece=view.units[step.id];
  piece.g.setAttribute("aria-current","step");
  piece.g.setAttribute("aria-describedby","drill-task");
  const src=view.anchor(step.at),dest=view.anchor(step.to);
  const x=src[0]+piece.offset[0],y=src[1]+piece.offset[1];
  const [X,Y]=dest,dx=X-x,dy=Y-y,len=Math.max(1,Math.hypot(dx,dy));
  const g=svg(view.signals,"g",{class:"gesture-guide","aria-hidden":"true","pointer-events":"none"});
  const r=Math.min(len*.30,Math.max(22,piece.scale*26));
  const target=Math.min(len*.29,Math.max(21,r-2));
  const ink=step.kind==="support"?"#dfd483":"#f2d49a";
  const segment=(d,width,colour=ink,extra={})=>{
    svg(g,"path",{d,fill:"none",stroke:"#11191a","stroke-width":width+3.4,"stroke-linecap":"round","stroke-linejoin":"round",...extra});
    return svg(g,"path",{d,fill:"none",stroke:colour,"stroke-width":width,"stroke-linecap":"round","stroke-linejoin":"round",...extra});
  };
  const ring=(a,b,s)=>"M"+(a-s)+" "+b+"a"+s+" "+s+" 0 1 0 "+2*s+" 0a"+s+" "+s+" 0 1 0 "+(-2*s)+" 0";
  segment(ring(x,y,r),2.3);
  segment(ring(X,Y,target),2.5,ink,{"stroke-dasharray":"8 6"});
  // Keep the name and the unassisted 1 : 1 badge clear of the gesture.
  const samples=Math.ceil(len/11);
  for(let i=0;i<=samples;i++)view.reserve(x+dx*i/samples,y+dy*i/samples,17,15);
  if(view.lifted)return;
  const t=Math.atan2(dy,dx);
  const normal=(u,v)=>[x+Math.cos(t)*u-Math.sin(t)*v,y+Math.sin(t)*u+Math.cos(t)*v].join(" ");
  const reach=len-target-2;
  if(len>r+target+14){
    const d="M"+normal(r+1,0)+"L"+normal(reach,0);
    segment(d,2.8,ink,step.kind==="support"?{"stroke-dasharray":"5 6"}:{});
    segment("M"+normal(reach-9,-6)+"L"+normal(reach,0)+"L"+normal(reach-9,6),2.9);
  }
  if(view.motion.matches||view.selection)return;
  const hand=svg(g,"g",{class:"guide-hand"});
  svg(hand,"path",{d:"M-3 14V2a3 3 0 0 1 6 0v8q4-2 6 1q4-1 6 2q5 0 5 5l-3 12H3L-8 17q-3-5 2-5Z",fill:"#e5d0a9",stroke:"#191a19","stroke-width":2.3,"stroke-linejoin":"round"});
  svg(hand,"path",{d:"M3 10v5m6-4v5m6-3v5M2 27h15",stroke:"#55402e","stroke-width":1.7,"stroke-linecap":"round"});
  svg(hand,"animateMotion",{path:"M"+x+" "+y+"L"+X+" "+Y,keyPoints:"0;0;1;1",keyTimes:"0;.18;.76;1",calcMode:"spline",keySplines:"0 0 1 1;.32 0 .45 1;0 0 1 1",dur:"2.05s",repeatCount:"indefinite"});
  svg(hand,"animate",{attributeName:"opacity",values:"0;1;1;0;0",keyTimes:"0;.1;.78;.91;1",dur:"2.05s",repeatCount:"indefinite"});
}
