import {HUMAN,isHorde,neighbours,occupantMap,sourceStyle,graveLinks,zombieHeld} from "./campaign-rules.mjs?v=2";

const ns="http://www.w3.org/2000/svg";
function svg(parent,tag,attributes={},text="") {
  const node=document.createElementNS(ns,tag);
  for(const [k,v] of Object.entries(attributes)) node.setAttribute(k,v);
  if(text)node.textContent=text;
  parent.append(node);return node;
}
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function ease(t){const n=clamp(t,0,1);return n*n*(3-2*n);}
function curve(a,b,t) {
  const dx=b[0]-a[0],dy=b[1]-a[1],bend=-.20*t*(1-t);
  return [a[0]+t*dx-dy*bend,a[1]+t*dy+dx*bend];
}
const tones={zombie:"#bfd498",human:"#acc9d4",retreat:"#d2b8c0",mage:"#dbb5d2"};
const ground={west:"#555e43",north:"#465b49",fallen:"#555748"};
const soil=owner=>owner===HUMAN?"#414e56":owner?ground[sourceStyle(owner)]:"#39352e";
export const pawnName=u=>({army:"정규군",militia:"자경단",search:"수색대",horde:"좀비 무리"})[u.kind];
export const pawnMark=u=>isHorde(u)?sourceStyle(u.home):u.kind==="army"?"human":u.kind;
const oceans=[[-12,38,"Atlântico"],[4,38,"Mediterrâneo"],[-36,32,"Atlantic Ocean"],[75,-24,"Indian Ocean"],[-135,-12,"Pacific Ocean"],[148,30,"Pacific Ocean"]];

// Trace one connected set of paths between held cemeteries, pruning branches that reach no grave.
function cemeteryTrails(world, state) {
  const edges=[];
  for(const [root,...otherGraves] of graveLinks(world,state)){
    const parent=new Map([[root,null]]);
    for(const at of parent.keys()){
      for(const next of world.regions[at].land)
        if(!parent.has(next)&&zombieHeld(state,next))parent.set(next,at);
    }
    const connected=new Set([root]);
    for(let at of otherGraves)while(!connected.has(at)){
      const next=parent.get(at);
      edges.push([at,next]);connected.add(at);at=next;
    }
  }
  return edges;
}

export class CampaignView {
  constructor(world,onPick) {
    this.world=world;this.onPick=onPick;this.root=document.getElementById("war-map");this.paths={};
    for(const k of ["defs","ground","rivers","waves","borders","fronts","passages","names","orders","sites","pawns"])this[k]=document.getElementById("war-"+k);
    this.land=document.getElementById("war-world");
    this.camera={x:-5.6,y:-51.9,k:1};this.width=0;this.height=0;
    this.motion=matchMedia("(prefers-reduced-motion: reduce)");
    for(const [side,color] of Object.entries(tones)){
      for(const help of [false,true]){
        const marker=svg(this.defs,"marker",{id:(help?"gem-":"tip-")+side,viewBox:"0 0 10 10",refX:help?5:8,refY:5,
          markerWidth:help?8:10,markerHeight:help?8:10,markerUnits:"userSpaceOnUse",orient:"auto"});
        svg(marker,"path",help?{d:"m5 1 4 4-4 4-4-4z",fill:"#292933",stroke:color}:{d:"m1 1 8 4-8 4 2-4z",fill:color});
      }
    }
    this.inks=svg(this.defs,"g");
    this.districtCounts={};
    for(const [id,r] of Object.entries(world.regions)){
      this.districtCounts[r.country]=(this.districtCounts[r.country]||0)+1;
      const p=svg(this.ground,"path",{d:r.d,"fill-rule":"evenodd",class:"field-land","data-tile":id});
      svg(p,"title",{},r.name+" · "+world.countries[r.country].name);this.paths[id]=p;
    }
    svg(this.rivers,"path",{d:world.rivers.join("")});
    svg(this.borders,"path",{d:Object.values(world.countries).map(c=>c.outline).join("")});
    this.bindInput();
    new ResizeObserver(()=>this.resize()).observe(this.root);
    this.motion.addEventListener("change",()=>{if(this.motion.matches)this.stop();});
    document.addEventListener("visibilitychange",()=>{if(document.hidden)this.stop();});
  }
  get small(){return this.width<650;}
  localZoom(){return clamp(Math.min(this.width/(this.small?8.8:16.4),this.height/(this.small?13.7:12.3)),24,108);}
  minZoom(){return Math.min(this.width/366,this.height/187);}
  resize(){
    const {width,height}=this.root.getBoundingClientRect();
    if(!width||!height)return;
    const first=!this.width,wasWorld=!first&&this.camera.k<=this.minZoom()*1.02;
    this.width=width;this.height=height;
    if(first){this.camera.k=this.localZoom();if(this.small)this.camera.x=-7.1;}
    else if(wasWorld)this.camera.k=this.minZoom();
    this.root.setAttribute("viewBox","0 0 "+width+" "+height);
    if(this.state)this.draw();
  }
  point([x,y]){return [(x-this.camera.x)*this.camera.k+this.width*.5,(y-this.camera.y)*this.camera.k+this.height*.47];}
  visible([x,y],pad=55){return x>-pad&&x<this.width+pad&&y>-pad&&y<this.height+pad;}
  focus(id){
    const region=this.world.regions[id];if(!region)return;
    [this.camera.x,this.camera.y]=region.at;this.camera.k=this.localZoom();this.draw();
  }
  all(){Object.assign(this.camera,{x:0,y:-19,k:this.minZoom()});this.draw();}
  zoom(factor,from=[this.width/2,this.height*.47],to=from){
    const c=this.camera,old=c.k,next=clamp(old*factor,this.minZoom(),Math.max(200,this.localZoom()*3.6));
    c.x=clamp(c.x+(from[0]-this.width*.5)/old-(to[0]-this.width*.5)/next,-180,180);
    c.y=clamp(c.y+(from[1]-this.height*.47)/old-(to[1]-this.height*.47)/next,-106,72);c.k=next;
    if(!this.pending)this.pending=requestAnimationFrame(()=>{this.pending=0;this.draw();});
  }
  setBoard(s,ours,humans,selection,mageTo,draft){
    if(this.state!==s)this.trails=cemeteryTrails(this.world,s);
    this.draft=draft;this.state=s;this.ours=ours;this.humans=humans;this.selection=selection;this.mageTo=mageTo;
    if(!this.width)this.resize();else this.draw();
  }
  terrain(){
    const s=this.anim?.before||this.state,sel=this.selection,overview=this.camera.k<7;
    const selected=sel?.type==="unit"?s.units[sel.id]?.at:sel?.type==="mage"?s.mage:sel?.id;
    const valid=sel?.type==="mage"?neighbours(this.world,s,s.mage,"mage"):sel?.type==="unit"&&selected?neighbours(this.world,s,selected):[];
    this.root.classList.toggle("overview",overview);
    this.root.classList.toggle("regional",!overview&&this.camera.k<26);
    this.root.classList.toggle("show-rivers",this.camera.k>=32);
    for(const [id,p] of Object.entries(this.paths)){
      const r=this.world.regions[id];
      const owner=overview?(s.conquered[r.country]?s.owners[this.world.countries[r.country].seat]:HUMAN):s.owners[id];
      p.style.setProperty("--soil",soil(owner));p.classList.toggle("available",valid.includes(id));p.classList.toggle("chosen",id===selected);
    }
  }
  draw(){
    if(!this.state||!this.width)return;
    this.land.setAttribute("transform","translate("+this.point([0,0]).join(" ")+") scale("+this.camera.k+")");this.terrain();
    for(const g of [this.names,this.passages,this.sites,this.orders,this.pawns,this.fronts])g.replaceChildren();
    this.towns={};this.units={};this.drawTrails();this.drawOrders();this.drawPlaces();this.drawPieces();
    if(this.anim)this.paint(this.anim.t);
  }
  drawTrails(){
    if(this.camera.k<7)return;
    for(const [id,next] of this.trails){
      const a=this.world.regions[id].at,b=this.world.regions[next].at;
      if(Math.abs(a[0]-b[0])>180||(!this.visible(this.point(a))&&!this.visible(this.point(b))))continue;
      const d="M"+a.join(" ")+"Q"+curve(a,b,.5).join(" ")+" "+b.join(" ");
      const g=svg(this.fronts,"g");
      if(this.anim&&[id,next].some(at=>this.anim.before.owners[at]!==this.state.owners[at]))g.setAttribute("class","fresh-track");
      svg(g,"path",{d,class:"field-trail-under"});svg(g,"path",{d,class:"field-trail"});
    }
  }
  arrow(a,b,side,kind,id=null,auto=false){
    const len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len<7)return;
    const left=Math.min(.24,18/len),right=1-Math.min(.22,(kind==="help"?5:19)/len);
    const p=curve(a,b,left),q=curve(a,b,right),mid=curve(a,b,(left+right)/2);
    const ctrl=mid.map((n,i)=>2*n-(p[i]+q[i])/2);
    const d="M"+p.join(" ")+"Q"+ctrl.join(" ")+" "+q.join(" ");
    const line=svg(this.orders,"path",{d,class:"field-order "+kind+(side==="human"?" hostile":"")+(auto?" auto":"")});
    line.style.setProperty("--tone",tones[side]);
    if(kind==="blocked"){
      const angle=180*Math.atan2(q[1]-ctrl[1],q[0]-ctrl[0])/Math.PI;
      svg(this.orders,"path",{d:"M0-5v10m-4-9v8",transform:"translate("+q.join(" ")+") rotate("+angle+")",fill:"none",stroke:tones[side],"stroke-width":2});
    }else line.setAttribute("marker-end","url(#"+(kind==="help"?"gem-":"tip-")+side+")");
    if(id&&side==="zombie"){const hit=svg(this.orders,"path",{d,class:"order-hit","data-arrow":id});svg(hit,"title",{},"이 진입을 지원");}
  }
  route(from,to,side,kind,id=null,auto=false,supportFrom=null){
    const a=this.world.regions[from].at,b=this.world.regions[to].at;
    const wrap=(x,origin)=>Math.abs(x-origin)>180?x+Math.sign(origin-x)*360:x;
    const end=[wrap(b[0],a[0]),b[1]];
    const target=supportFrom?curve([wrap(this.world.regions[supportFrom].at[0],end[0]),this.world.regions[supportFrom].at[1]],end,.67):end;
    for(const dx of (end[0]!==b[0]?[0,b[0]-end[0]]:[0])){
      const p=this.point([a[0]+dx,a[1]]),q=this.point([target[0]+dx,target[1]]);
      if(this.visible(p)||this.visible(q))this.arrow(p,q,side,kind,id,auto);
    }
  }
  drawOrders(){
    const s=this.state;
    if(this.anim){
      for(const m of this.anim.combat.moves)if(m.to)this.route(m.from,m.to,m.type==="retreat"?"retreat":isHorde(this.anim.before.units[m.id])?"zombie":"human",m.type);
      for(const b of this.anim.combat.battles)if(!b.winner){const u=this.anim.before.units[b.attacker];this.route(u.at,b.at,isHorde(u)?"zombie":"human","blocked");}
      return;
    }
    const all={...this.humans,...this.ours};
    for(const [id,o] of Object.entries(all)){
      const u=s.units[id];if(!u||o.type==="hold"||(!isHorde(u)&&this.camera.k<12))continue;
      const inspected=this.selection?.type==="tile"&&[u.at,o.to].includes(this.selection.id);
      if(this.camera.k<7)continue;
      if(!isHorde(u)&&!inspected&&!zombieHeld(s,o.to))continue;
      if(o.auto&&this.camera.k<17&&this.selection?.id!==id)continue;
      const helper=o.type==="support",from=helper&&all[o.unit]?.type==="move"?s.units[o.unit].at:null;
      this.route(u.at,o.to,isHorde(u)?"zombie":"human",helper?"help":"move",helper?null:id,o.auto,from);
    }
    if(this.mageTo)this.route(s.mage,this.mageTo,"mage","move");
    const sel=this.selection,at=sel?.type==="mage"?s.mage:sel?.type==="unit"?s.units[sel.id]?.at:sel?.id;
    if(!at)return;
    for(const n of this.world.regions[at].sea){
      const a=this.world.regions[at].at,b=this.world.regions[n].at;
      if(Math.abs(a[0]-b[0])>180)continue;
      svg(this.passages,"path",{d:"M"+this.point(a).join(" ")+"L"+this.point(b).join(" "),class:"field-passage"+(s.ports[n]||s.ports[at]?" open":"")});
    }
  }
  drawPlaces(){
    const s=this.state,k=this.camera.k,occupied=occupantMap(s),labels=[];
    for(const [id,r] of Object.entries(this.world.regions)){
      const p=this.point(r.at);if(!this.visible(p,35))continue;
      const seat=this.world.countries[r.country].seat===id,grave=s.graves[id],active=Boolean(grave)&&zombieHeld(s,id);
      if(k<17){
        const size=this.districtCounts[r.country];
        if(seat||active){
          if(k>=2.2||size>=3||active){
            const held=zombieHeld(s,id),radius=active?3.4:(k<4?1.9:2.7);
            svg(this.sites,"path",{d:"M0 "+(-radius)+" "+radius+" 0 0 "+radius+" "+(-radius)+" 0Z",
              transform:"translate("+p.join(" ")+")",class:"field-capital "+(held?"undead":"human")});
          }
          if(seat&&(k>=5||size>=3||active))labels.push({p:[p[0],p[1]+13],name:this.world.countries[r.country].name,country:true,rank:size+(active?10:0)});
        }
        continue;
      }
      const group=svg(this.sites,"g",{transform:"translate("+p.join(" ")+")",class:"site-mark","data-tile":id,role:"button",tabindex:0,"aria-label":r.name+" 구역"});
      svg(group,"rect",{x:-15,y:-16,width:30,height:31,class:"hit"});
      const busy=occupied[id]||s.mage===id,scale=this.small?.72:.88;
      if(grave)svg(group,"use",{href:active?"#site-"+sourceStyle(id):"#mark-dormant",transform:"translate("+(busy?-24:-8)+" 2) scale("+scale+")"});
      if(seat||(!grave&&k>=26)){
        const town=svg(group,"g",{class:"field-town",transform:"translate("+(busy?21:grave?15:0)+" -5) scale("+scale+")"});
        svg(town,"use",{href:seat?"#site-tower":"#hamlet",class:seat?"garrison-site":""});this.towns[id]=town;this.town(town,s.owners[id]);
      }
      if(r.sea.length && (k>=32||this.selection?.type==="mage")){
        const anchor=svg(group,"svg",{x:-7,y:busy?20:8,width:12,height:12,viewBox:"0 0 24 24",class:"icon"});
        svg(anchor,"use",{href:"#w-port",color:s.ports[id]?"#cecfb0":"#a0a7aa"});
      }
      labels.push({p:[p[0],p[1]+(busy?36:r.sea.length?28:21)],name:r.name,rank:s.mage===id?10:isHorde(occupied[id])?8:grave?6:seat?4:2});
    }
    const used=[];
    for(const row of labels.sort((a,b)=>b.rank-a.rank)){
      const [x,y]=row.p,pad=Math.max(24,row.name.length*5.5);
      if(used.some(q=>Math.abs(q.x-x)<q.pad+pad&&Math.abs(q.y-y)<17))continue;
      used.push({x,y,pad});svg(this.names,"text",{x,y,class:row.country?"field-country":"field-name"},row.name);
    }
    for(const [x,y,name] of oceans){const p=this.point([x,-y*1.28]);if(this.visible(p)&&k>=5&&(k<24?name.includes("Ocean"):!name.includes("Ocean")))svg(this.names,"text",{x:p[0],y:p[1],class:"field-ocean"},name);}
  }
  town(node,owner){node.classList.toggle("human",owner===HUMAN);node.classList.toggle("undead",Boolean(owner)&&owner!==HUMAN);}
  drawPieces(){
    const s=this.state,units={...this.anim?.before.units,...s.units},occupied=occupantMap(s);
    const make=(id,at,mark,side,label,offset)=>{
      const pos=this.point(this.world.regions[at].at),entry=this.anim?.routes[id];
      if(!this.visible(pos,70)&&(!entry||!this.visible(this.point(entry.a),70)))return;
      const small=this.camera.k<17;if(small&&side==="human")return;
      const scale=small?.60:this.small?.85:1.06, mage=id==="mage";
      const g=svg(this.pawns,"g",{class:"field-piece asset-"+(side==="human"?"human":mark),role:"button",tabindex:0,"aria-label":label,
        [mage?"data-mage":"data-pawn"]:id,transform:"translate("+(pos[0]+offset[0])+" "+(pos[1]+offset[1])+") scale("+scale+")"});
      g.classList.toggle("selected",mage?this.selection?.type==="mage":this.selection?.type==="unit"&&this.selection.id===id);
      svg(g,"title",{},label);svg(g,"rect",{x:-22,y:-25,width:44,height:47,class:"hit"});
      svg(g,"path",{d:"M-21-12v-8h7m29 0h7v8M22 10v9h-7m-29 0h-7v-9",class:"piece-frame"});
      svg(g,"use",{href:"#mark-"+mark,class:"piece-graphic"});
      if(!this.anim&&(mage?this.mageTo:this.draft[id])){
        const badge=svg(g,"g",{class:"field-order-check",transform:"translate(14 -15)","aria-hidden":"true"});
        svg(badge,"rect",{x:-5.5,y:-5.5,width:11,height:11,rx:1});
        svg(badge,"path",{d:"m-3 0 2 2 4-4"});
      }
      this.units[id]={g,offset,scale};
    };
    if(this.camera.k<7){
      const groups=new Map();
      for(const u of Object.values(s.units).filter(isHorde)){
        const country=this.world.regions[u.at].country;
        if(!groups.has(country))groups.set(country,{at:u.at,count:0});
        groups.get(country).count++;
      }
      const marks=[];
      for(const [country,{at,count}] of groups){
        const [x,anchor]=this.point(this.world.regions[at].at);
        if(!this.visible([x,anchor]))continue;
        let y=anchor;
        while(marks.some(p=>Math.abs(p.x-x)<25&&Math.abs(p.y-y)<15))y+=15;
        marks.push({x,y});
        const name=this.world.countries[country].name+" · 좀비 "+count+"무리 · 확대";
        const g=svg(this.pawns,"g",{"data-cluster":at,class:"field-cluster",role:"button",tabindex:0,"aria-label":name,transform:"translate("+x+" "+y+")"});
        svg(g,"title",{},name);svg(g,"rect",{x:-11,y:-7,width:count<10?23:29,height:14});
        svg(g,"use",{href:"#hud-zombie",transform:"translate(-4 0) scale(.33)"});
        svg(g,"text",{x:3,y:3.5},String(count));
      }
    }else for(const u of Object.values(units))make(u.id,u.at,pawnMark(u),isHorde(u)?"zombie":"human",this.world.regions[u.at].name+" "+pawnName(u),[0,0]);
    make("mage",s.mage,"mage","mage","주술사 · "+this.world.regions[s.mage].name,this.camera.k<7?[8,-13]:occupied[s.mage]?[this.small?22:27,-18]:[0,0]);
  }
  animate(before,result,finish){
    this.stop();
    if(this.motion.matches||document.hidden){finish();return;}
    const routes={},entering={},overlays=[];
    const trip=(from,to,kind)=>{
      const a=this.world.regions[from].at.slice(),b=this.world.regions[to].at;
      if(Math.abs(a[0]-b[0])>180)a[0]+=Math.sign(b[0]-a[0])*360;
      return {a,b,kind};
    };
    for(const m of result.combat.moves){routes[m.id]=trip(m.from,m.to||m.from,m.type);if(m.to)entering[m.to]=routes[m.id];}
    if(before.mage!==result.state.mage)routes.mage=trip(before.mage,result.state.mage,"move");
    for(const id of result.changes){
      const path=this.paths[id],r=this.world.regions[id],route=entering[id],box=path.getBBox();
      if(!this.visible(this.point(r.at),160))continue;
      let lo=0,hi=1;
      if(route)for(let i=0;i<14;i++){const mid=(lo+hi)/2,at=curve(route.a,route.b,ease(mid));if(path.isPointInFill(new DOMPoint(...at)))hi=mid;else lo=mid;}
      const seed=route?curve(route.a,route.b,ease(hi)):r.at,start=route?hi*.66:.30;
      const far=Math.max(...[box.x,box.x+box.width].flatMap(x=>[box.y,box.y+box.height].map(y=>Math.hypot(x-seed[0],y-seed[1]))))+.1;
      const gradient=svg(this.inks,"radialGradient",{id:"w-ink-"+id,gradientUnits:"userSpaceOnUse",cx:seed[0],cy:seed[1],r:".001"});
      const core=svg(gradient,"stop",{offset:0,"stop-color":"white"});svg(gradient,"stop",{offset:1,"stop-color":"white","stop-opacity":0});
      const bounds={x:box.x-.1,y:box.y-.1,width:box.width+.2,height:box.height+.2};
      const mask=svg(this.inks,"mask",{id:"w-wash-"+id,maskUnits:"userSpaceOnUse",maskContentUnits:"userSpaceOnUse",...bounds});
      svg(mask,"rect",{...bounds,fill:"url(#w-ink-"+id+")"});
      const cover=svg(this.waves,"path",{d:r.d,fill:soil(result.state.owners[id]),"fill-rule":"evenodd",mask:"url(#w-wash-"+id+")"});
      overlays.push({id,gradient,core,cover,start,far,lightAt:Math.hypot(r.at[0]-seed[0],r.at[1]-seed[1])});
    }
    this.anim={before,after:result.state,combat:result.combat,routes,overlays,t:0,finish};this.draw();
    const start=performance.now(),tick=now=>{
      if(!this.anim)return;
      const t=clamp((now-start)/900,0,1);this.paint(t);
      if(t===1)this.stop();else this.frame=requestAnimationFrame(tick);
    };
    this.frame=requestAnimationFrame(tick);
  }
  paint(t){
    const anim=this.anim;if(!anim)return;anim.t=t;
    for(const wave of anim.overlays){
      const spread=ease((t-wave.start)/(1-wave.start)),r=Math.max(.001,wave.far*spread);
      wave.cover.style.opacity=spread===0?"0":"1";wave.gradient.setAttribute("r",r);wave.core.setAttribute("offset",Math.max(0,1-Math.min(.36,wave.far*.12)/r));
      if(this.towns[wave.id])this.town(this.towns[wave.id],r>=wave.lightAt?anim.after.owners[wave.id]:anim.before.owners[wave.id]);
    }
    for(const [id,node] of Object.entries(this.units)){
      const route=anim.routes[id];
      if(!route){if(id!=="mage"&&!anim.before.units[id])node.g.style.opacity=ease((t-.5)/.5);continue;}
      const retreat=route.kind==="retreat",step=ease((t-(retreat?.1:0))/(retreat?.7:.66)),at=curve(route.a,route.b,step);
      if(at[0]>180)at[0]-=360;else if(at[0]<-180)at[0]+=360;
      const p=this.point(at);
      if(route.kind==="disband")node.g.style.opacity=1-ease((t-.2)/.53);
      node.g.setAttribute("transform","translate("+(p[0]+node.offset[0])+" "+(p[1]+node.offset[1]-2.5*Math.sin(step*Math.PI))+") scale("+node.scale+")");
    }
    for(const g of this.fronts.querySelectorAll(".fresh-track"))g.style.opacity=ease((t-.45)/.5);
  }
  stop(){
    if(!this.anim)return;cancelAnimationFrame(this.frame);
    const done=this.anim.finish;this.anim=null;this.waves.replaceChildren();this.inks.replaceChildren();this.draw();done();
  }
  bindInput(){
    const root=this.root,pointers=new Map();let dragging=false,suppress=false;
    const pos=e=>{const r=root.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];};
    const pinch=()=>{const [a,b]=[...pointers.values()].map(p=>p.now);return {center:a.map((n,i)=>(n+b[i])/2),d:Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))};};
    root.addEventListener("wheel",e=>{e.preventDefault();this.zoom(Math.exp(-clamp(e.deltaY*(e.deltaMode?15:1),-420,420)*.0026),pos(e));},{passive:false});
    root.addEventListener("pointerdown",e=>{
      if(e.button!==0||pointers.size>=2)return;const p=pos(e);if(!pointers.size){dragging=false;suppress=false;}
      pointers.set(e.pointerId,{start:p,now:p});
    });
    root.addEventListener("pointermove",e=>{
      const prev=pointers.get(e.pointerId);if(!prev)return;
      const p=pos(e),two=pointers.size===2,from=two?pinch():null,old=prev.now;prev.now=p;
      if(!dragging&&!two&&Math.hypot(p[0]-prev.start[0],p[1]-prev.start[1])<5)return;
      const origin=dragging?old:prev.start;
      if(!dragging){dragging=suppress=true;root.classList.add("dragging");for(const id of pointers.keys())root.setPointerCapture(id);}
      if(two){const next=pinch();this.zoom(next.d/from.d,from.center,next.center);}else this.zoom(1,origin,p);
    });
    const end=e=>{pointers.delete(e.pointerId);if(!pointers.size)root.classList.remove("dragging");};
    document.addEventListener("pointerup",end);document.addEventListener("pointercancel",end);
    const choose=e=>{
      const el=e.target.closest("[data-arrow],[data-pawn],[data-mage],[data-cluster],[data-tile]");
      if(el)for(const kind of ["arrow","pawn","mage","cluster","tile"])if(el.hasAttribute("data-"+kind)){this.onPick(kind,el.getAttribute("data-"+kind));return;}
      this.onPick("none");
    };
    root.addEventListener("click",e=>{if(suppress){suppress=false;return;}choose(e);});
    root.addEventListener("keydown",e=>{
      if(e.key==="Enter"||e.key===" "){e.preventDefault();choose(e);return;}
      const steps={ArrowLeft:[80,0],ArrowRight:[-80,0],ArrowUp:[0,80],ArrowDown:[0,-80]};
      if(steps[e.key]){e.preventDefault();this.zoom(1,[0,0],steps[e.key]);}
      else if(["+","=","-","Home"].includes(e.key)){e.preventDefault();if(e.key==="Home")this.focus(this.state.mage);else this.zoom(e.key==="-"?.8:1.25);}
    });
  }
}
