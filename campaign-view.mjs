import {SeasonArt} from "./campaign-seasons.mjs?v=47";
import {drawLesson} from "./campaign-training.mjs?v=47";
import {HUMAN,isHorde,isZombie,neighbours,occupantMap,sourceStyle,zombieHeld,mageReach,spot} from "./campaign-rules.mjs?v=47";

import {illustrate,printGrain,bounds} from "./ink-atlas.mjs?v=47";
import {mageFate,battleCaption} from "./campaign-signals.mjs?v=47";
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
const tones={zombie:"#c1bd74",human:"#dc8a69",retreat:"#deb169",mage:"#e6d7b7"};
export const soil=owner=>owner===HUMAN?"#596f82":owner?"#626335":"#37312d";
// Germany's fleet is a U-boat.
const submarine=u=>u.kind==="navy"&&u.home==="DEU";
export const pawnName=u=>submarine(u)?"잠수함":({army:"정규군",militia:"자경단",search:"수색대",navy:"해군",horde:"좀비 무리",bridge:"시체 다리"})[u.kind];
export const pawnMark=u=>isHorde(u)?sourceStyle(u.home):u.kind==="army"?"human":submarine(u)?"sub":u.kind;

// A five-pointed star for a capital.
const star=r=>"M"+Array.from({length:10},(_,i)=>{const a=-Math.PI/2+i*Math.PI/5,d=i%2?r*.45:r;return (d*Math.cos(a)).toFixed(2)+" "+(d*Math.sin(a)).toFixed(2);}).join("L")+"Z";
// Interpolate scale logarithmically. For travel between distant fronts
// widen the view on the way out and narrow it again near the destination.
// Short, cursor-anchored zooms interpolate the visible extent so that the
// geographic point under the cursor remains fixed throughout.
export function cameraPath(a,b,size,anchored=false){
  const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
  const w=size/a.k,W=size/b.k;
  const frame=(u,span)=>({x:a.x+u*dx,y:a.y+u*dy,k:size/span});
  if(anchored||d<.7*Math.max(w,W)){
    return t=>{
      const span=w*Math.pow(W/w,t);
      const u=Math.abs(w-W)<1e-8?t:(span-w)/(W-w);
      return frame(u,span);
    };
  }
  const p=1.6*d;
  const r=-Math.asinh((W*W-w*w+p*p)/(2*w*p));
  const R=-Math.asinh((W*W-w*w-p*p)/(2*W*p));
  return t=>{
    const at=r+(R-r)*t;
    const u=w/p*(Math.cosh(r)*Math.tanh(at)-Math.sinh(r));
    return frame(clamp(u,0,1),w*Math.cosh(r)/Math.cosh(at));
  };
}
export class CampaignView {
  constructor(world,onPick,command=null) {
    this.world=world;this.onPick=onPick;this.command=command;this.root=document.getElementById("war-map");this.paths={};
    for(const k of ["defs","seas","ground","waves","borders","fronts","passages","names","orders","sites","pawns","signals"])this[k]=document.getElementById("war-"+k);
    this.land=document.getElementById("war-world");
    this.stage=document.getElementById("war-stage");
    this.progress=document.getElementById("passage-meter");
    this.root.addEventListener("pointerdown",()=>this.haltCamera(),{capture:true,passive:true});
    this.detailLimit=17;
    this.camera={x:-7.27,y:-51.04,k:1};this.width=0;this.height=0;
    this.motion=matchMedia("(prefers-reduced-motion: reduce)");
    for(const [side,color] of Object.entries(tones)){
      for(const help of [false,true]){
        const marker=svg(this.defs,"marker",{id:(help?"gem-":"tip-")+side,viewBox:"0 0 10 10",refX:help?5:7,refY:5,
          markerWidth:help?15:19,markerHeight:help?15:19,markerUnits:"userSpaceOnUse",orient:"auto"});
        svg(marker,"path",help?{d:"m5 1 4 4-4 4-4-4z",fill:"#191c19",stroke:side==="zombie"?"#dfc79b":color,"stroke-width":1.4}:{d:"m1 1 8 4-8 4 2-4z",fill:color,stroke:"#1d2026","stroke-width":.6});
      }
    }
    this.inks=svg(this.defs,"g");
    this.districtCounts={};this.seaPaths={};
    // Sea zones lie under the land; only their water shows.
    for(const [id,z] of Object.entries(world.seas||{})){
      const p=svg(this.seas,"path",{d:z.d,class:"field-sea","data-tile":id});
      svg(p,"title",{},z.name);this.seaPaths[id]=p;
    }
    for(const [id,r] of Object.entries(world.regions)){
      this.districtCounts[r.country]=(this.districtCounts[r.country]||0)+1;
      const p=svg(this.ground,"path",{d:r.d,"fill-rule":"evenodd",class:"field-land","data-tile":id});
      svg(p,"title",{},r.name+" - "+world.countries[r.country].name);this.paths[id]=p;
    }
    this.printScale=printGrain(this,svg);

    // Polity names sit at the middle of their districts, larger for larger polities.
    illustrate(this,svg);
    this.weather=new SeasonArt(this,svg);
    this.middles={};
    this.extents=[];
    for(const [id,r] of Object.entries(world.regions)){
      const m=this.middles[r.country]??={x:0,y:0,n:0,tiles:[],left:Infinity,right:-Infinity};
      m.x+=r.at[0];m.y+=r.at[1];m.n++;m.tiles.push(id);
      const xy=r.d.split("M").slice(1).flatMap(t=>t.slice(0,-1).split("L")).map(p=>p.split(",").map(Number));
      const xs=xy.map(p=>p[0]),ys=xy.map(p=>p[1]);
      const left=Math.min(...xs),right=Math.max(...xs);
      m.left=Math.min(m.left,left);m.right=Math.max(m.right,right);
      this.extents.push({node:this.paths[id],left,right,top:Math.min(...ys),bottom:Math.max(...ys)});
    }
    for(const m of Object.values(this.middles)){m.x/=m.n;m.y/=m.n;}
    this.preview=svg(this.root,"g",{id:"war-drag","aria-hidden":"true"});
    this.bindInput();
    new ResizeObserver(()=>this.dockInfo()).observe(document.getElementById("field-info"));
    new ResizeObserver(()=>this.resize()).observe(this.root);
    this.motion.addEventListener("change",()=>{if(this.motion.matches){this.finishInk();this.stop();this.haltCamera(true);this.weather.finishBlend();}if(this.lesson)this.draw();else if(this.weather.from)this.weather.breeze();});
    document.addEventListener("visibilitychange",()=>{if(document.hidden){this.finishInk();this.stop();this.haltCamera(true);this.weather.finishBlend();}if(this.weather.from)this.weather.breeze();});
  }
  get overview(){return this.atlas||this.camera.k<7;}
  get small(){return this.width<690||this.height<540;}
  localZoom(){return clamp(Math.min(this.width/(this.width<690?4.7:11.1),this.height/(this.height<540?6.95:8.0)),38,144);}
  minZoom(atlas=this.atlas){
    const fit=atlas?Math.min:Math.max;
    return fit(this.width/bounds.width,this.height/bounds.height);
  }
  // Constrain viewport edges, not just the point under the camera. At atlas
  // scale the shorter axis stays centred and cannot be dragged off the map.
  constrain(c=this.camera,atlas=this.atlas){
    const {width:w,height:h}=this;
    c.k=clamp(c.k,this.minZoom(atlas),Math.max(200,this.localZoom()*3.6));
    const axis=(v,lo,span,pixels,anchor)=>{
      const size=pixels/c.k;
      if(size>=span)return lo+span*.5+(anchor-.5)*size;
      return clamp(v,lo+size*anchor,lo+span-size*(1-anchor));
    };
    c.x=axis(c.x,bounds.x,bounds.width,w,.5);
    c.y=axis(c.y,bounds.y,bounds.height,h,.47);
  }
  resize(){
    const {width,height}=this.root.getBoundingClientRect();
    if(!width||!height)return;
    const first=!this.width,wasWorld=!first&&this.atlas;
    const returning=this.flight?.end;
    if(!first)this.haltCamera();
    this.width=width;this.height=height;
    if(first){this.camera.k=this.localZoom();if(this.width<690)this.camera.x=-8.08;}

    this.root.setAttribute("viewBox","0 0 "+width+" "+height);
    if(this.state){
      this.draw();
      if(this.lesson&&!this.anim)this.home(first);
      else if(!first&&(returning?.atlas||(!returning&&wasWorld)))this.all();
      else if(returning)this.travel({...returning,width,height},"resize");
    }
  }
  point([x,y]){return [(x-this.camera.x)*this.camera.k+this.width*.5,(y-this.camera.y)*this.camera.k+this.height*.47];}
  visible([x,y],pad=55){return x>-pad&&x<this.width+pad&&y>-pad&&y<this.height+pad;}
  home(instant=false){
    const frame={atlas:false};
    const id=this.state?.origin||"PRT1";
    if(id==="PRT1"){
      // Show the whole Portuguese opening, including the merged north coast.
      const short=this.height<540;
      const k=Math.min(this.localZoom(),this.width/5.55,(this.height-(short?128:193))/5.62);
      Object.assign(frame,{x:this.width<690?-7.58:-7.27,y:short?-51.84:-51.79,k:Math.max(17,k)});
      // Leave the two rewards visible beside the map on wide screens,
      // or fit the three Portuguese provinces above them on narrow screens.
      if(this.lesson?.kind==="done"){
        const box=document.getElementById("drill-complete").getBoundingClientRect();
        const wide=box.left>300,top=short?78:92,bottom=wide?this.height-12:box.top-6;
        const level=Math.max(18,Math.min(k,(bottom-top-116)/3.19));
        const cx=wide?Math.min(this.width*.48,box.left*.62):this.width*.46;
        Object.assign(frame,{k:level,x:-8.20+(this.width/2-cx)/level,y:-50.975+(this.height*.47-(top+bottom)/2)/level});
      }
    }
    else{
      const start=this.world.regions[id];
      const points=[start.at,...start.land.map(n=>this.world.regions[n].at)];
      const bounds=[0,1].map(i=>[Math.min(...points.map(p=>p[i])),Math.max(...points.map(p=>p[i]))]);
      const [[left,right],[top,bottom]]=bounds;
      const k=clamp(Math.min((this.width-(this.small?84:164))/(right-left||1),
        (this.height-(this.height<540?148:236))/(bottom-top||1)),10,this.localZoom());
      Object.assign(frame,{x:(left+right)/2,y:(top+bottom)/2-this.height*.03/k,k});
    }
    this.detailLimit=Math.min(17,frame.k);
    this.travel(frame,"home",instant);
  }
  focus(id,instant=false){
    const region=spot(this.world,id);if(!region)return;
    const k=this.overview||this.camera.k<this.detailLimit?this.localZoom():this.camera.k;
    const [x,y]=region.at;
    this.travel({x,y,k,atlas:false},"focus",instant);
  }
  all(){this.travel({x:0,y:-19,k:this.minZoom(true),atlas:true},"atlas");}
  zoom(factor,from=[this.width/2,this.height*.47],to=from,mode="zoom"){
    const direct=mode==="direct";
    const base=!direct&&this.flight?.mode===mode?this.flight.end:this.framing();
    // Keep the fitted atlas while a small pinch still leaves letterboxing.
    const atlas=!!base.atlas&&(factor<=1||base.k*factor<this.minZoom(false));
    const c={...base,atlas},old=c.k,next=clamp(old*factor,this.minZoom(atlas),Math.max(200,this.localZoom()*3.6));
    c.x+=(from[0]-this.width*.5)/old-(to[0]-this.width*.5)/next;
    c.y+=(from[1]-this.height*.47)/old-(to[1]-this.height*.47)/next;
    c.k=next;
    if(!direct){this.travel(c,mode);return;}
    this.haltCamera();this.position(c);
    if(!this.pending)this.pending=requestAnimationFrame(()=>{this.pending=0;this.draw();});
  }
  setBoard(s,ours,humans,selection,mageTo,draft,forecast=null){
    this.terrainKey=null;this.draft=draft;this.forecast=forecast;this.state=s;this.ours=ours;this.humans=humans;this.selection=selection;this.mageTo=mageTo;
    if(!this.width)this.resize();else this.draw();
  }
  terrain(){
    const s=this.anim?.before||this.state,sel=this.selection,overview=this.overview;
    this.root.classList.toggle("atlas",!!this.atlas);
    this.root.classList.toggle("overview",overview);
    this.root.classList.toggle("regional",!overview&&this.camera.k<26);

    const prev=this.terrainKey;
    if(prev&&prev.s===s&&prev.sel===sel&&prev.overview===overview&&prev.anim===this.anim)return;
    this.terrainKey={s,sel,overview,anim:this.anim};
    const selected=sel?.type==="unit"?s.units[sel.id]?.at:sel?.type==="mage"?s.mage:sel?.id;
    const valid=this.anim?[]:sel?.type==="mage"?[...mageReach(this.world,s)]:sel?.type==="unit"&&selected?neighbours(this.world,s,selected):[];
    this.available = new Set(this.lesson?valid.filter(n=>n===this.lesson.to):valid);
    this.inFocus = at => at===selected || this.available.has(at);
    if(!this.anim && (sel?.type==="mage"||sel?.type==="unit")) {
      for (const o of Object.values(this.draft)) if(o.type==="move" && this.command.target(sel.type,sel.id,o.to)) this.available.add(o.to);
      for (const u of Object.values(s.units)) if(u.kind==="bridge"&&this.command.target(sel.type,sel.id,u.at)) this.available.add(u.at);
    }
    for(const {g,a,b} of this.straits)g.classList.toggle("active",selected===a||selected===b);
    for(const [id,p] of Object.entries(this.paths)){
      p.style.setProperty("--soil",soil(s.owners[id]));p.classList.toggle("available",this.available.has(id));p.classList.toggle("chosen",id===selected);
    }
    for(const [id,p] of Object.entries(this.seaPaths)){p.classList.toggle("available",this.available.has(id));p.classList.toggle("chosen",id===selected);}
  }
  draw(){
    if(!this.state||!this.width)return;
    this.finishInk();this.constrain();
    this.printScale(this.camera.k);
    this.land.setAttribute("transform","translate("+this.point([0,0]).join(" ")+") scale("+this.camera.k+")");this.terrain();this.weather.draw();
    this.taken=[];this.links=[];this.occupation=occupantMap(this.state);
    const left=this.small?122:153,high=this.small?84:100;
    this.reserve(left/2,high/2,left,high);
    const toolSize=this.review?(this.small?222:304):(this.small?187:238);
    this.reserve(this.width-toolSize/2,37,toolSize,74);
    if(this.review){
      const footer=Math.min(this.width,this.small?540:642);
      this.reserve(this.width-footer/2,this.height-53,footer,113);
    }
    else{this.reserve(this.width-107,this.height-38,214,76);this.reserve(43,this.height-42,86,84);}
    this.fate=mageFate(this.state,this.forecast,this.mageTo,!!this.draft?.mage,this.world);
    this.dockInfo();
    for(const g of [this.signals,this.names,this.passages,this.sites,this.orders,this.pawns,this.fronts])g.replaceChildren();
    this.weather.accents=[];this.towns={};this.units={};this.drawFront();this.drawOrders();this.drawPieces();
    if(this.lesson)drawLesson(this,svg);
    if(this.review)this.reviewStamp();else this.drawTotals();
    this.drawPlaces();if(!this.review&&!this.lesson)this.hints();
    this.unitTags();
    if(this.atlas&&!this.review)this.atlasKey();
    if(this.anim)this.drawEffects();
    if(this.anim)this.paint(this.anim.t);
    if(this.review&&this.inkEpoch&&performance.now()-this.inkEpoch<660)this.writeOrders(this.inkEpoch);
  }
  atlasKey(){
    const h=bounds.height*this.camera.k,margin=(this.height-h)/2;
    if(margin<157||this.anim)return;
    const x=this.width/2,y=margin+h;
    const g=svg(this.signals,"g",{class:"atlas-key",transform:"translate("+x+" "+y+")"});
    svg(g,"text",{y:-h-35,class:"atlas-count"},"정복  "+Object.keys(this.state.conquered).length+" / "+Object.keys(this.world.countries).length);
    const entries=[["미점령",soil(null)],["인간",soil(HUMAN)],["좀비",soil("PRT1")]];
    entries.forEach(([title,fill],i)=>{
      const dx=(i-1)*89;
      svg(g,"path",{d:"M-30 22h15l-1 14h-16Z",transform:"translate("+dx+" 0)",fill,stroke:"#c7b18a","stroke-width":.8});
      svg(g,"text",{x:dx+9,y:35},title);
    });
  }
  dockInfo(){
    const box=document.getElementById("field-info"),sel=this.selection;
    if(!sel||box.hidden||!this.occupation)return;
    const w=box.offsetWidth,h=box.offsetHeight,W=this.width,H=this.height;
    if(!w||!h)return;
    const id=sel.type==="mage"?this.state.mage:sel.type==="unit"?this.state.units[sel.id]?.at:sel.id;
    if(!id)return;
    const points=[[...this.anchor(id,sel.type==="mage"),20]];
    for(const n of this.available||[]){
      const p=this.anchor(n);
      if(this.visible(p,0))points.push([...p,this.state.graves[n]?5:2]);
    }
    const inset=this.small?12:24;
    const left=inset,right=Math.max(left,W-w-inset);
    const top=this.small?84:110,bottom=Math.max(10,H-h-(this.small?80:94));
    const options=[];
    const ys=this.small?[bottom,top,(H-h)/2]:[top,bottom,(H-h)/2];
    const risk=document.getElementById("field-danger"),alert=!risk.hidden&&risk.getBoundingClientRect();
    for(const y0 of ys)for(const x of [left,right]){
      const y=clamp(y0,8,Math.max(8,H-h-8));
      let score=0;
      for(const [px,py,weight] of points){
        const d=Math.hypot(Math.max(x-px,0,px-x-w),Math.max(y-py,0,py-y-h));
        score+=weight*(d===0?100:Math.max(0,36-d));
      }
      if(alert&&x<alert.right&&x+w>alert.left&&y<alert.bottom&&y+h>alert.top)score+=1600;
      options.push({x,y,score});
    }
    const {x,y}=options.sort((a,b)=>a.score-b.score)[0];
    Object.assign(box.style,{left:x+"px",top:y+"px",right:"auto",bottom:"auto"});
    this.reserve(x+w/2,y+h/2,w,h);
  }
  figureScale(side,at){
    const k=this.camera.k;
    if(this.overview)return .56;
    const local=(this.small?.99:1.41)*(side==="human"?.97:1)*clamp(k/62,.60,1.18);
    // Nearby coastal pieces must remain separate on the regional map.
    const base=Math.min(local,Math.max(.30,k/44));
    if(!at||k<this.detailLimit||base>=1)return base;
    if(this.state.origin==="PRT1")return this.small&&k>=44&&side!=="human"?Math.max(.94,base):base;
    const origin=this.world.regions[this.state.origin];
    if(side==="human"&&!origin?.land.includes(at))return base;
    // Large countries need a wider starting camera, not smaller touch targets.
    const [x,y]=spot(this.world,at).at;
    let room=46;
    for(const other of Object.keys(this.occupation)){
      if(other===at)continue;
      const [X,Y]=spot(this.world,other).at;
      room=Math.min(room,Math.hypot(X-x,Y-y)*k);
    }
    return Math.max(base,Math.min(side==="human"?.86:1,room/46));
  }
  mageOffset(at,s=this.state){
    if(this.overview)return [15,-20];
    const shared=s===this.state?this.occupation[at]:occupantMap(s)[at];
    if(!shared)return [0,0];
    const scale=this.figureScale("mage",at),[x,y]=this.world.regions[at].at;
    const dir=this.point([x,y])[0]>this.width-65?-1:1;
    // Prefer the same side of the province border for a shared mage and horde.
    for(const [u,v] of [[47,-13],[35,-35],[12,-48],[12,48],[-47,-13],[-22,46]]){
      const dx=dir*u*scale,dy=v*scale,k=this.camera.k;
      if(this.paths[at].isPointInFill(new DOMPoint(x+dx/k,y+dy/k)))return [dx,dy];
    }
    return [dir*47*scale,-13*scale];
  }
  anchor(id,mage=false){
    const p=this.point(spot(this.world,id).at);
    return mage?p.map((v,i)=>v+this.mageOffset(id)[i]):p;
  }
  reserve(x,y,w,h){this.taken.push({x,y,w,h});}
  place(x,y,w,h,offsets){
    let best,score=Infinity;
    for(const [dx,dy] of offsets){
      const X=x+dx,Y=y+dy;
      const hits=this.taken.filter(q=>Math.abs(X-q.x)<(q.w+w)/2&&Math.abs(Y-q.y)<(q.h+h)/2).length;
      const cost=hits*50+this.links.filter(p=>Math.abs(p[0]-X)<w/2+4&&Math.abs(p[1]-Y)<h/2+5).length*10+
        (X<w/2||X>this.width-w/2||Y<h/2||Y>this.height-h/2?36:0);
      if(cost<score){score=cost;best=[X,Y,cost];}
      if(!cost)break;
    }
    return best;
  }
  framing(){
    const {x,y,k}=this.camera;
    return {x,y,k,atlas:this.atlas,width:this.width,height:this.height};
  }
  // The camera itself is animated. The map, the pieces, hit testing and
  // every arrow use the same projection even when the player interrupts.
  destination(){return this.flight?.end??this.framing();}
  haltCamera(complete=false){
    const trip=this.flight;
    if(!trip)return;
    cancelAnimationFrame(this.flightFrame);this.flight=null;
    this.root.classList.remove("travelling");
    if(complete){this.position(trip.end);this.draw();}
  }
  position({x,y,k,atlas}){
    this.atlas=!!atlas;
    Object.assign(this.camera,{x,y,k});this.constrain();
  }
  travel(target,mode="focus",instant=false){
    const start=this.framing();
    // A stream of wheel events can arrive before each animation frame.
    // Retarget from the last displayed frame instead of resetting time to
    // zero on each event and saving the entire zoom for the final tick.
    const continued=(mode==="wheel"||mode==="zoom")&&this.flight?.mode===mode;
    const stamp=continued?this.flight.stamp:performance.now();
    this.haltCamera();
    const end={...start,...target,atlas:!!target.atlas};
    this.constrain(end,end.atlas);
    const w=this.width,h=this.height;
    const d=Math.hypot(start.x-end.x,start.y-end.y);
    const scale=Math.abs(Math.log(end.k/start.k));
    if(!w||!h||instant||this.motion.matches||document.hidden||
       (d*start.k<.2&&scale<.0001)){
      this.position(end);this.draw();return;
    }
    const zoom=mode==="zoom"||mode==="wheel";
    const distance=d*Math.min(start.k,end.k)/Math.min(w,h);
    const duration=mode==="wheel"?158:zoom?235:clamp(220+distance*105+scale*83,220,660);
    const project=cameraPath(start,end,Math.min(w,h),zoom);
    const trip=this.flight={end,mode,stamp};
    this.root.classList.add("travelling");
    // Bound the visual step after a long paint. The camera never blocks
    // input, and a direct manipulation always takes over at its current pose.
    const step=Math.min(56,duration*.24,duration*.32/Math.max(.25,scale*(zoom?3:1.5)));
    let elapsed=0;
    const tick=now=>{
      if(this.flight!==trip)return;
      elapsed+=clamp(now-trip.stamp,0,step);
      trip.stamp=Math.max(now,trip.stamp);
      const t=Math.min(1,elapsed/duration);
      if(t>=1){this.haltCamera(true);return;}
      const frame=project(mode==="wheel"?1-(1-t)**3:ease(t));
      // Allow letterboxing only on the last stretch to or from the atlas.
      frame.atlas=(start.atlas||end.atlas)&&frame.k<this.minZoom(false);
      this.position(frame);this.draw();
      this.flightFrame=requestAnimationFrame(tick);
    };
    this.flightFrame=requestAnimationFrame(tick);
  }
  // Draw the actual quadratic routes from their origin. Subdivision keeps
  // arrowheads attached and preserves dashes on supports and withdrawals.
  finishInk(){
    cancelAnimationFrame(this.inkFrame);
    if(this.strokeFinish)this.strokeFinish();
    this.strokeFinish=null;
  }
  writeOrders(start=performance.now()){
    this.finishInk();
    if(!this.review||this.motion.matches||document.hidden)return;
    const paths=[];
    for(const row of this.orders.querySelectorAll('.review-line[data-team="human"],.review-line[data-route="retreat"]')){
      const ink=row.querySelector(".field-order"),rim=row.querySelector(".field-order-under");
      if(!ink||!rim)continue;
      const d=ink.getAttribute("d"),values=d.slice(1).split(/[Q ,]+/).map(Number);
      if(values.length!==6||!values.every(Number.isFinite))continue;
      const [x,y,cx,cy,X,Y]=values;
      const delay=row.dataset.route==="retreat"?205:55;
      const duration=clamp(Math.hypot(X-x,Y-y)*.56+240,285,437);
      const signs=[...row.querySelectorAll("g")];
      paths.push({row,ink,rim,d,signs,x,y,cx,cy,X,Y,delay,duration});
    }
    if(!paths.length)return;
    this.strokeFinish=()=>{
      for(const {row,ink,rim,d,signs} of paths){
        ink.setAttribute("d",d);rim.setAttribute("d",d);row.style.removeProperty("opacity");
        for(const mark of signs)mark.style.removeProperty("opacity");
      }
    };
    const draw=now=>{
      let moving=false;
      for(const item of paths){
        if(item.complete)continue;
        const {row,ink,rim,d,signs,x,y,cx,cy,X,Y,delay,duration}=item;
        const t=clamp((now-start-delay)/duration,0,1);
        const u=ease(t),a=x+(cx-x)*u,b=y+(cy-y)*u;
        const px=a+(cx+(X-cx)*u-a)*u,py=b+(cy+(Y-cy)*u-b)*u;
        const sub=t===1?d:"M"+x+" "+y+"Q"+a+" "+b+" "+px+" "+py;
        ink.setAttribute("d",sub);rim.setAttribute("d",sub);
        row.style.opacity=String(ease(t*5));
        for(const mark of signs)mark.style.opacity=String(ease((t-.52)*3));
        item.complete=t===1;moving||=!item.complete;
      }
      if(moving)this.inkFrame=requestAnimationFrame(draw);else this.finishInk();
    };
    draw(performance.now());
  }
  revealResult(){
    this.inkEpoch=performance.now();this.writeOrders(this.inkEpoch);
    if(this.motion.matches||document.hidden||!this.orders.animate)return;
    this.orders.getAnimations().forEach(a=>a.cancel());
    this.orders.animate([{opacity:.5},{opacity:1}],{duration:178,easing:"ease-out"});
    this.signals.querySelector(".field-stamp")?.animate(
      [{opacity:0,translate:"0 -5px"},{opacity:1,translate:"0 0"}],
      {duration:164,delay:66,fill:"backwards",easing:"ease-out"});
  }
  traces(){
    this.finishInk();
    if(this.motion.matches||document.hidden)return [];
    return Array.from(this.orders.querySelectorAll(".review-line.primary .field-order"),p=>({
      d:p.getAttribute("d"),stroke:getComputedStyle(p).stroke,
      "stroke-dasharray":getComputedStyle(p).strokeDasharray
    }));
  }
  returnFromReview({previous,next}){
    // Restore only the automatic first close-up. A pan, pinch or change of
    // orientation during review means the player has chosen another view.
    const current=this.framing();
    if(Object.keys(next).some(key=>current[key]!==next[key]))return;
    this.travel(previous,"restore");
  }
  frameReview(row){
    // Keep the player's framing when the whole action is already readable.
    if(!this.width||!row.rank)return;
    const points=row.focus.map(id=>spot(this.world,id).at),w=this.width,h=this.height;
    const top=h<500?70:108,bottom=h<500?96:147,side=this.small?53:84;
    if(!this.atlas&&this.camera.k>=this.detailLimit&&points.every(pt=>{
      const [x,y]=this.point(pt);return x>side&&x<w-side&&y>top&&y<h-bottom;
    }))return;
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
    // The Pacific is split at the map seam. Frame both coastlines and draw
    // short edge segments instead of an arrow going around the planet.
    if(r-l>180){
      this.all();return;
    }
    const level=!this.atlas&&this.camera.k>=this.detailLimit?this.camera.k:this.localZoom();
    const k=Math.max(this.minZoom(false),Math.min(level,(w-side*2)/(r-l||1),(h-top-bottom)/(b-t||1)));
    this.travel({x:(l+r)/2,y:(t+b)/2+(h*.47-(h+top-bottom)/2)/k,k,atlas:false},"review");
  }
  reviewLines(){
    const {items,current:row}=this.review,index=items.indexOf(row),tiny=this.overview;
    const path=this.paths[row.at]||this.seaPaths[row.at];
    const tone=row.tone==="bad"?"#d38c70":row.tone==="good"?"#d2cd88":"#d0b885";
    if(path&&!tiny)svg(this.fronts,"path",{d:path.getAttribute("d"),class:"review-outline",stroke:tone,fill:"none","vector-effect":"non-scaling-stroke"});
    const paint=(g,i)=>{
      const focus=index===i;
      // Resolve each visible attack before drawing the branches that join it.
      for(const l of [...g.lines].sort((a,b)=>Number(!!a.supportFor)-Number(!!b.supportFor))){
        if(!focus&&tiny&&l.side!=="human"&&l.kind!=="retreat")continue;
        const a=this.anchor(l.from),b=this.anchor(l.to);
        if(!this.visible(a)&&!this.visible(b)&&!focus)continue;
        const node=svg(this.orders,"g",{"data-result":i,"data-route":l.kind,"data-from":l.from,"data-to":l.to,"data-actor":l.id,"data-team":l.side,class:"review-line "+(focus?"primary":"secondary")});
        const pair=g.lines.some(h=>h!==l&&h.from===l.from&&h.to===l.to);
        const lane=l.kind==="retreat"?-clamp(Math.hypot(a[0]-b[0],a[1]-b[1])*.23,24,64):pair?(l.side==="mage"?-1:1)*this.lane(l.from,l.to):0;
        this.route(l.from,l.to,l.side,l.kind,false,lane,node,l.supportFor);
      }
    };
    items.forEach((g,i)=>{if(i!==index)paint(g,i);});if(index>=0)paint(row,index);
    if(tiny){
      for(let i=0;i<items.length;i++){
        const g=items[i],[x,y]=this.anchor(g.at);
        if(this.visible([x,y]))svg(this.signals,"path",{class:"review-pin",d:star(i===index?11:6),transform:"translate("+x+" "+y+")",fill:i===index?"#eed69f":g.tone==="bad"?"#c07257":"#b5b47a"});
      }
    }
  }
  reviewStamp(){
    if(this.overview)return;
    const row=this.review.current,p=this.anchor(row.at);
    if(!this.visible(p,0))return;
    const text=row.stamp+(row.score?"  "+row.score:""),w=24+Array.from(text).reduce((n,c)=>n+(c.charCodeAt(0)>255?16:8),0);
    const gap=this.small?46:57,d=w/2+(this.small?27:41);
    const offsets=[[0,-gap],[0,gap],[d,0],[-d,0],[-d,-gap],[d,-gap],[-d,gap],[d,gap],[0,-gap-29],[0,gap+29]];
    const [x,y,cost]=this.place(...p,w,30,offsets.map(([dx,dy])=>[clamp(p[0]+dx,w/2+5,this.width-w/2-5)-p[0],clamp(p[1]+dy,21,this.height-109)-p[1]]));
    if(cost>=50)return;
    this.reserve(x,y,w,33);
    const tag=svg(this.signals,"g",{class:"field-stamp "+row.tone,transform:"translate("+x+" "+y+") rotate(-2)"});
    svg(tag,"path",{d:"M"+(-w/2)+" -13l5-2H"+(w/2-7)+"l7 2 -1 25 -6 2H"+(-w/2+3)+"Z"});
    svg(tag,"path",{class:"stamp-line",d:"M"+(-w/2+5)+" -10H"+(w/2-5)+"M"+(-w/2+5)+" 10H"+(w/2-5)});
    svg(tag,"text",{y:5},text);
  }
  joined(before,result){
    this.trails=[];
    const {orders,cuts,moves}=result.combat;
    for (const [id,o] of Object.entries(orders)){
      const helper=before.units[id],leader=before.units[o.unit];
      if(o.type!=="support"||!isHorde(helper)||!isHorde(leader)||cuts.includes(id)
         ||helper.home===leader.home||!this.world.regions[o.to])continue;
      if(!moves.some(m=>m.type==="move"&&m.id===o.unit&&m.to===o.to))continue;
      for(const from of [leader.at,helper.at])this.trails.push({from,to:o.to});
    }
  }
  drawFront(){
    if(this.camera.k<30)return;
    for(const {from,to} of this.trails||[]){
      const a=this.anchor(from),b=this.anchor(to);
      if(!this.visible(a)&&!this.visible(b))continue;
      const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
      const count=clamp(Math.round(len/15),4,32);
      for(let n=1;n<count;n++){
        const t=n/count,p=curve(a,b,t);
        const g=svg(this.passages,"g",{class:"fresh-track","data-start":.20+t*.49,transform:"translate("+p.join(" ")+") rotate("+(Math.atan2(dy,dx)*180/Math.PI+90)+")"});
        svg(g,"path",{transform:"translate("+(n%2?3:-3)+" 0)",d:"M-2-3Q0-6 2-3L2 1H-2ZM-1.6 3H1.6V5H-1.6Z",fill:"#242417",stroke:"#b5ae79","stroke-width":1.5,"paint-order":"stroke"});
      }
    }
  }
  arrow(a,b,side,kind,auto=false,parent=this.orders,lane=0,join=null){
    const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);const live=parent===this.preview;if(len<(live ? .5 : 10))return;
    const help=kind==="help"||kind==="cut",retreat=kind==="retreat";
    const bend=lane||(join?-Math.min(14,len*.018):-Math.min(44,len*.13));
    const control=[(a[0]+b[0])/2-dy/len*bend,(a[1]+b[1])/2+dx/len*bend];
    const trim=(v,n)=>{
      const length=Math.hypot(control[0]-v[0],control[1]-v[1])||1;
      return v.map((x,i)=>x+(control[i]-x)*Math.min(.60,n/length));
    };
    const size=clamp(this.camera.k/48,.36,1);
    const p=live?a:trim(a,size*(this.small?18:22)),q=live||join?b:trim(b,size*(len>135?(this.small?39:52):(this.small?26:33)));
    const cls=" "+kind+(side==="human"?" hostile":"")+(auto?" auto":"");
    const d="M"+p.join(" ")+"Q"+control.join(" ")+" "+q.join(" ");
    const samples=clamp(Math.ceil(len/8),12,100);
    if(parent===this.orders||this.review)for(let i=0;i<=samples;i++){
      const t=i/samples;this.links.push(p.map((v,j)=>v*(1-t)**2+control[j]*2*t*(1-t)+q[j]*t*t));
    }
    if(this.drawingOrder && !live){
      const chosen=this.selection?.type==="mage"?"mage":this.selection?.type==="unit"?this.selection.id:null;
      const ref=this.drawingOrder,focus=chosen===ref;
      const hasPlan=chosen==="mage"?this.mageTo||this.draft?.mage:this.draft?.[chosen]?.to;
      parent=svg(parent,"g",{"data-command":ref,class:focus?"order-focus":hasPlan?"order-muted":""});
    }
    svg(parent,"path",{d,class:"field-order-under"+cls});
    const line=svg(parent,"path",{d,class:"field-order"+cls,"data-side":side});
    line.style.setProperty("--tone",help&&side==="zombie"?"#dfc79b":tones[side]);
    if(join){
      line.dataset.joins=join.actor;
      join.sight?.remove();
    }
    if(this.review){
      svg(parent,"path",{d,class:"review-hit"});
      if(help&&!join&&kind!=="cut"&&!this.overview){
        const mid=p.map((v,i)=>(v+2*control[i]+q[i])/4);
        const badge=svg(parent,"g",{class:"help-tick",transform:"translate("+mid.join(" ")+")"});
        svg(badge,"path",{d:"M0-9 9 0 0 9-9 0Z",fill:"#202118",stroke:side==="human"?"#cf8669":"#cab58c","stroke-width":1.5});
        svg(badge,"path",{d:"M-4 0h8M0-4v8",stroke:"#e9d6ad","stroke-width":2});
      }
    }
    if(kind==="blocked"||kind==="cut"){
      const mid=p.map((v,i)=>(v+2*control[i]+q[i])/4);
      const cross=svg(parent,"g",{transform:"translate("+mid.join(" ")+") rotate(-8)"});
      for(const [stroke,width] of [["#221d1b",7],["#d88b68",3.5]])svg(cross,"path",{d:"M-6-7L6 6M-7 6L7-6",stroke,"stroke-width":width});
    }
    if(kind!=="cut"&&(kind!=="blocked"||this.review))line.setAttribute("marker-end","url(#"+(help?"gem-":"tip-")+side+")");
    let sight;
    if(kind==="attack"&&len>54){
      const mid=p.map((v,i)=>(v+2*control[i]+q[i])/4);
      sight=svg(parent,"g",{class:"attack-sign",transform:"translate("+mid.join(" ")+") scale("+clamp(size,.76,1)+")"});
      svg(sight,"circle",{r:8.2,fill:"#302523",stroke:"#d97552","stroke-width":2});
      svg(sight,"path",{d:"M-10 0h6M4 0h6M0-10v6M0 4v6",stroke:"#ffdaa0","stroke-width":2});
    }
    // The visible shaft is a trimmed quadratic. Interpolate that curve, not
    // the city centres. Leave a blocked move's cross readable at its centre.
    const t=kind==="blocked"?.32:.5;
    return {point:p.map((n,i)=>n*(1-t)**2+2*(1-t)*t*control[i]+t*t*q[i]),sight};
  }
  route(from,to,side,kind,auto=false,lane=0,parent=this.orders,supportFor=null){
    const a=spot(this.world,from).at,b=spot(this.world,to).at;
    const end=[Math.abs(b[0]-a[0])>180?b[0]+Math.sign(a[0]-b[0])*360:b[0],b[1]];
    for(const dx of (end[0]!==b[0]?[0,b[0]-end[0]]:[0])){
      const p=this.point([a[0]+dx,a[1]]),q=this.point([end[0]+dx,end[1]]);
      if(side==="mage"&&!this.anim){const offset=this.mageOffset(from);p[0]+=offset[0];p[1]+=offset[1];}
      const actor=this.drawingOrder||parent.dataset.actor;
      // Match by supported unit and destination, including the same copy
      // of a route crossing the Pacific seam. Defence stays on the unit.
      const key=id=>id+"/"+to+"/"+q[0];
      const join=kind==="help"&&supportFor?this.shafts.get(key(supportFor)):null;
      const endPoint=join?.point||q;
      if(!this.visible(p)&&!this.visible(endPoint)&&!this.visible(q))continue;
      const shape=this.arrow(p,endPoint,side,kind,auto,parent,lane,join);
      if(shape&&actor&&["move","attack","blocked"].includes(kind))
        this.shafts.set(key(actor),{...shape,actor});
    }
  }
  drawOrders(){
    this.shafts=new Map();
    if(this.review){this.reviewLines();return;}
    const s=this.state;
    if(this.overview)return;
    if(this.anim){
      // The plotted routes were already read during review. Follow the pieces now.
      return;
    }
    if(s.ending)return;
    const all={...this.humans,...this.ours},cuts=new Set(this.forecast?.cuts||[]);
    const mageTo=this.mageTo||this.draft?.mage?.to;
    const both=Object.entries(this.ours).some(([id,o])=>o.to===mageTo&&s.units[id].at===s.mage);
    for(const [id,o] of Object.entries(all).sort(([,a],[,b])=>Number(a.type==="support")-Number(b.type==="support"))){
      const u=s.units[id];if(!u||o.type==="hold"||this.lifted===id)continue;
      this.drawingOrder=id;
      const share=both&&o.to===mageTo&&u.at===s.mage;
      const target=this.occupation[o.to],attack=target&&isZombie(target)!==isZombie(u);
      this.route(u.at,o.to,isZombie(u)?"zombie":"human",cuts.has(id)?"blocked":o.type==="support"?"help":attack?"attack":"move",o.auto,share?this.lane(u.at,mageTo):0,this.orders,o.unit);
    }
    this.drawingOrder="mage";
    if(this.lifted!=="mage"&&mageTo&&mageTo!==s.mage)this.route(s.mage,mageTo,"mage",this.mageTo?"move":cuts.has("mage")?"blocked":"help",false,both?-this.lane(s.mage,mageTo):0,this.orders,this.draft.mage?.unit);
    this.drawingOrder=null;
    for(const g of this.orders.querySelectorAll(".order-focus"))this.orders.append(g);
    if(!this.lifted&&this.fate.danger==="retreat")this.route(this.fate.from,this.fate.at,"retreat","retreat",false,-53);
  }
  lane(from,to){
    const [x,y]=this.anchor(from),[X,Y]=this.anchor(to),[dx,dy]=this.mageOffset(from);
    return Math.sign((Y-y)*dx-(X-x)*dy||1)*clamp(Math.hypot(X-x,Y-y)*.29,27,56);
  }
  drawPlaces(){
    const s=this.state,k=this.camera.k,occupied=this.occupation,labels=[];
    const sel=this.selection, start=!this.review&&s.turn===1 && !this.mageTo&&!this.draft?.mage&&!this.anim;
    const opening=this.world.regions[s.origin||"PRT1"];
    const doorstep=id=>opening.land.includes(id);
    for(const [id,r] of Object.entries(this.world.regions)){
      const p=this.point(r.at);if(!this.visible(p,42))continue;
      const seat=this.world.countries[r.country].seat===id,grave=s.graves[id],ours=isZombie(occupied[id])||s.mage===id;
      if(this.overview||k<this.detailLimit){
        const size=this.districtCounts[r.country];
        if(seat&&(k>=2.2||size>=3)&&(!occupied[id]||this.overview)){
          this.weather.beacon(id,p);
          svg(this.sites,"path",{d:star(k<4?2.9:4.1),transform:"translate("+p.join(" ")+")",class:"field-capital "+(zombieHeld(s,id)?"undead":"human")});
          if(sel?.id===id){
            const m=this.middles[r.country],q=size>1?this.point([m.x,m.y]):[p[0],p[1]+13];
            labels.push({p:q,name:this.world.countries[r.country].name,country:true,big:size>=5,rank:size});
          }
        }
        continue;
      }
      if(k<28&&!grave&&!seat&&!ours&&!this.available.has(id)&&sel?.id!==id&&!doorstep(id))continue;
      const group=svg(this.sites,"g",{transform:"translate("+p.join(" ")+")",class:"site-mark","data-tile":id,role:"button",tabindex:0,"aria-label":r.name+" 구역"});
      group.classList.toggle("off-route",!this.inFocus(id));
      const hit=k<28?Math.min(21,Math.max(10,k*.65)):22;
      svg(group,"rect",{x:-hit,y:-hit,width:2*hit,height:2*hit,class:"hit"});
      svg(group,"path",{class:"target-frame",d:"M-19-10v-9h9M10-19h9v9M19 10v9h-9M-10 19h-9v-9"});
      const busy=occupied[id]||s.mage===id, scale=Math.max(doorstep(id)&&grave&&k>=28?.76:0,(this.small?.80:1.12)*clamp(k/68,.38,1.18));
      if(busy&&seat&&occupied[id]&&!isZombie(occupied[id])&&k>=40){
        const city=svg(group,"g",{class:"field-town behind",transform:"translate("+(-21*scale)+" "+(-3*scale)+") scale("+(scale*1.18)+")"});
        this.weather.site(city,id,"tower");this.towns[id]=city;this.town(city,s.owners[id]);
      }
      if(busy&&id===s.origin&&k>=56&&zombieHeld(s,id)){
        const town=svg(group,"g",{class:"field-town behind undead",transform:"translate("+(8*scale)+" "+(-36*scale)+") scale("+(scale*1.11)+")"});
        this.weather.site(town,id,"town");this.reserve(p[0]+8*scale,p[1]-36*scale,49*scale,25*scale);
      }
      if(!busy){
        if(!this.lesson&&grave && ((doorstep(id)&&start&&k>=32)||sel?.type==="mage"&&this.available.has(id))){
          svg(group,"path",{class:"grave-cut",d:"M-22-7l2-9 10-3M9-18l10 2 3 10M21 7l-2 8-9 2M-8 18l-12-2-2-9",fill:"none",stroke:"#cbb479","stroke-width":2});
        }
        const mark=svg(group,"g",{class:"field-town",transform:"scale("+scale+")"});
        this.weather.site(mark,id,grave?"grave":seat?"tower":"town");
        this.towns[id]=mark;this.town(mark,s.owners[id]);this.reserve(...p,32*scale,26*scale);
      }
      const rank=ours?10:busy?9:grave?6:seat?5:2;
      const focus=sel?.type==="tile"&&sel.id===id;
      const involved=Object.values(this.draft||{}).some(o=>o.to===id)||this.mageTo===id;
      const important=this.review?.current.focus.includes(id)||focus||involved||this.available.has(id)||this.moment?.at===id;
      const nearby=k>=28&&(s.mage===id||(k>=32||start)&&(ours||doorstep(id)&&(grave||seat||start&&k>=42)));
      if(important||this.visible(p,-9)&&(nearby||k>=56&&(busy||seat||grave)||k>=75))
        labels.push({p,busy,ours,id,grave,seat,rank:rank+(focus||involved||s.mage===id?14:this.available.has(id)?6:0),name:r.name});
      if(this.available.has(id)&&!this.anim){
        const command=this.command.target(sel.type,sel.id,id);
        if(command){
          const support=command.includes("지원"),danger=command.includes("적 주둔"),attack=command.includes("공격")&&!support;
          const x=busy?(this.small?-22:-34):0,y=busy?(this.small?-26:-37):-28;
          const marker=svg(group,"g",{transform:"translate("+x+" "+y+")",class:"destination"});
          svg(marker,"circle",{r:11,fill:danger||attack?"#973944":support?"#534131":"#283547",stroke:"#dbc292","stroke-width":2});
          if(attack)svg(marker,"path",{d:"M0-7v4M-7 0h4M7 0H3M0 7V3M5 0A5 5 0 1 1-5 0A5 5 0 1 1 5 0",fill:"none",stroke:"#f2dbad","stroke-width":1.8});
          else if(grave&&sel.type==="mage"&&!danger&&!support)svg(marker,"path",{d:"M2-7A7 7 0 1 0 7 3Q-3 4 2-7",fill:"#f2dbad"});
          else svg(marker,"text",{y:5,"text-anchor":"middle",fill:"#f2dbad","font-size":16},danger?"!":support?"+":"↓");
        }
      }
    }
    for(const row of labels.sort((a,b)=>b.rank-a.rank)){
      const {p,busy,seat,ours,country,grave}=row;
      const due=grave&&row.id&&zombieHeld(s,row.id)?Math.max(0,(s.graves[row.id].due??s.turn+1)-s.turn+1):null;
      const teaching=this.lesson&&s.turn===2&&this.review?.current.at==="PRT0";
      const action=teaching?(row.id==="PRT1"?" 봉쇄":row.id==="PRT2"?" 출발":""):
        this.lesson?.kind==="done"&&row.id==="PRT2"?" +1":"";
      const name=row.name+action+(due==null?"":due?" "+due+"턴":" ✓"), w=name.length*(this.small?15:19)+(busy&&grave?17:0)+6;
      const h=country?16:20,gap=busy?Math.min(this.small?42:57,26*this.figureScale("zombie",row.id)+14):country?0:(this.small?33:40);
      const side=w/2+gap-6;
      const left=Math.max(-side,w/2+3-p[0]),right=Math.min(side,this.width-w/2-3-p[0]);
      const spots=country?[[0,0]]:[[0,gap],[left,0],[right,0],[left,gap*.65],[right,gap*.65],[-gap*.63,gap],[gap*.63,gap],[left,-gap*.82],[right,-gap*.82],[0,-gap],[-gap*.55,-gap],[gap*.55,-gap]];
      // Prefer lettering on the tile itself. Critical orders may use a free
      // margin on narrow coasts but never cover another counter or route.
      const fits=([a,b])=>!row.id||this.paths[row.id].isPointInFill(new DOMPoint(this.world.regions[row.id].at[0]+a/k,this.world.regions[row.id].at[1]+b/k));
      const home=spots.filter(fits);
      const fixed=country||row.rank>4||this.available.has(row.id);
      if(!fixed&&!home.length)continue;
      const [x,y,cost]=this.place(...p,w,h,fixed?[...home,...spots]:home);
      if((cost>=45||x<w/2||x>this.width-w/2||y<8||y>this.height-8))continue;
      this.reserve(x,y,w,h);
      const cls=country?"field-country"+(row.big?" big":""):"field-name"+(seat||busy||grave?" major":"")+(ours?" ours":grave?" grave":"");
      if(busy&&grave)svg(this.names,"use",{href:"#ink-grave",transform:"translate("+(x-w/2+10)+" "+(y-1)+") scale(.55)"});
      svg(this.names,"text",{x:x+(busy&&grave?9:0),y:y+5,class:cls+(!busy&&!seat&&!grave&&!country?" plain":"")+(this.inFocus(row.id)?"":" off-route")},name);
    }
    const quiet=!sel&&!this.review&&!this.anim&&!this.lifted&&!Object.keys(this.draft||{}).length&&!this.mageTo;
    if(quiet&&!this.atlas&&k>=6&&k<44){
      for(const {ends:[a,b]} of this.world.straits||[]){
        const [x,y]=this.point(a),[X,Y]=this.point(b);
        this.reserve((x+X)/2,(y+Y)/2,Math.abs(x-X)+8,Math.abs(y-Y)+8);
      }
    }
    if(quiet&&!this.atlas&&k>=6&&k<28){
      // A regional zoom needs a few country names, not every town or army.
      for(const [code,c] of Object.entries(this.world.countries).sort(([a],[b])=>this.districtCounts[b]-this.districtCounts[a])){
        const count=this.districtCounts[code];
        if(count<(k<11?5:k<17?3:2))continue;
        const r=this.world.regions[c.seat],m=this.middles[code];
        const pos=this.point(r.at),width=c.name.length*17+7;
        if(width>(m.right-m.left)*k+26)continue;
        const candidates=[[m.x,m.y],r.at,...m.tiles.slice(0,3).map(id=>this.world.regions[id].at)];
        for(const pt of candidates){
          const p=this.point(pt);if(!this.visible(p,0))continue;
          const [x,y,cost]=this.place(...p,width,20,[[0,0],[0,18],[0,-18],[0,29],[0,-29]]);
          if(cost||this.taken.some(t=>t.mapLabel&&Math.hypot(t.x-x,t.y-y)<90))continue;
          const dot=new DOMPoint(r.at[0]+(x-pos[0])/k,r.at[1]+(y-pos[1])/k);
          if(!m.tiles.some(id=>this.paths[id].isPointInFill(dot)))continue;
          this.taken.push({x,y,w:width,h:20,mapLabel:true});
          svg(this.names,"text",{x,y:y+5,class:"field-country board-country"+(count>=5?" big":"")},c.name);
          break;
        }
      }
    }
    if(k>=5)for(const [id,z] of Object.entries(this.world.seas||{})){
      const key=this.review?.current.focus.includes(id)||this.selection?.id===id||this.available.has(id)||Object.values(this.draft||{}).some(o=>o.to===id);
      if(!key&&!(quiet&&k>=9&&k<44&&!this.atlas))continue;
      const p=this.point(z.at);if(!this.visible(p))continue;
      const [x,y,cost]=this.place(...p,z.name.length*16,18,occupied[id]&&k>=this.detailLimit?[[0,37],[-60,2],[60,2],[0,-38]]:key?[[0,0]]:[[0,0],[0,18],[0,-18]]);
      if(cost)continue;
      if(!key){
        const ct=new DOMPoint(z.at[0]+(x-p[0])/k,z.at[1]+(y-p[1])/k);
        const rad=(z.name.length*7+5)/k;
        const margin=[-rad,0,rad].map(dx=>new DOMPoint(ct.x+dx,ct.y));
        if(!margin.every(point=>this.seaPaths[id].isPointInFill(point))||this.extents.some(t=>ct.y>=t.top&&ct.y<=t.bottom&&ct.x+rad>=t.left&&ct.x-rad<=t.right&&margin.some(pt=>t.node.isPointInFill(pt))))continue;
      }
      this.reserve(x,y,z.name.length*16,18);
      svg(this.names,"text",{x,y:y+5,class:"field-sea-name"+(key?"":" board-sea-label")},z.name);
    }
  }
  drawTotals(){
    if(this.anim||this.lifted||this.overview||!this.forecast)return;
    if(this.forecast.battles.length&&this.camera.k>=this.detailLimit)for(const [id,r] of Object.entries(this.world.regions)){
      const p=this.point(r.at);if(this.visible(p)&&!this.occupation[id])this.reserve(...p,28,21);
    }
    for(const b of this.forecast.battles){
      const label=battleCaption(b,this.state,this.occupation[b.at],this.forecast);if(!label)continue;
      const p=this.anchor(b.at);
      if(!this.visible(p,4))continue;
      const good=label.good,text=label.text.match(/\d+ : \d+/)?.[0]||label.text,w=text.length*10+14,above=this.camera.k<this.detailLimit?30:this.small?42:52;
      const dx=w/2+32;
      const shifts=[[0,-above],[-dx,-12],[dx,-12],[-dx,-above],[dx,-above],[0,above],[-dx,above],[dx,above],[-dx,-above-30],[dx,-above-30]];
      // Test the *clamped* rectangle, not an imaginary box beyond the viewport edge.
      const [X,Y]=this.place(...p,w,26,shifts.map(([x,y])=>[clamp(x+p[0],w/2+5,this.width-w/2-5)-p[0],clamp(y+p[1],18,this.height-20)-p[1]]));
      const x=clamp(X,w/2+5,this.width-w/2-5),y=clamp(Y,18,this.height-20);
      this.reserve(x,y,w,27);
      const g=svg(this.signals,"g",{class:"field-total "+(good?"win":"lose"),transform:"translate("+x+" "+y+")",role:"img","aria-label":label.text});
      svg(g,"rect",{x:-w/2,y:-13,width:w,height:26,rx:2});
      svg(g,"text",{x:0,y:5},text);
    }
  }
  callout(id,text,kind="",mage=false){
    const p=this.anchor(id,mage);
    if(!this.visible(p,-10)||this.camera.k<this.detailLimit)return;
    const w=text.length*15+24,h=32;
    const shifts=[[0,-68],[0,-90],[-w/2-26,-55],[w/2+26,-55],[0,78],[0,-112],[0,102]];
    const [X,Y]=this.place(...p,w,h,shifts.map(([x,y])=>[clamp(x+p[0],w/2+6,this.width-w/2-6)-p[0],clamp(y+p[1],22,this.height-100)-p[1]]));
    const x=clamp(X,w/2+6,this.width-w/2-6),y=clamp(Y,22,this.height-100);
    this.reserve(x,y,w+4,h+4);
    const g=svg(this.signals,"g",{class:"ink-call "+kind,transform:"translate("+x+" "+y+")"});
    svg(g,"path",{d:"M"+(-w/2)+" -14L"+(w/2-7)+" -16L"+w/2+" -10L"+(w/2-4)+" 14L"+(-w/2+4)+" 16Z"});
    svg(g,"text",{x:0,y:5},text);
  }
  hints(){
    const s=this.state;
    if(this.overview||this.anim||s.ending||this.selection||this.camera.k<this.detailLimit)return;
    if(this.fate.danger){this.callout(this.fate.at,"!","danger",this.fate.at===s.mage);return;}
    if(this.fate.blocked){this.callout(s.mage,"다리 붕괴 위험","danger",true);return;}
    if(this.moment){this.callout(this.moment.at,this.moment.text,this.moment.kind);return;}
    const here=s.mage;
    if(!this.draft?.mage&&!this.mageTo&&s.graves[here]){
      const occupied=this.fate.occupied||(!this.forecast&&this.occupation[here]);
      const arrived=s.history[0]?.events.some(e=>e.type==="mage"&&e.at===here);
      if(occupied&&!arrived)return;
      const tip=occupied?"비우면 소환":"이번 턴 소환";
      this.callout(here,tip,"ritual",true);return;
    }
    if(this.mageTo&&s.graves[this.mageTo]){const at=this.mageTo,unit=this.occupation[at];
      const full=this.forecast?this.fate.occupied:(unit&&this.ours[unit.id]?.type!=="move"||Object.values(this.draft).some(o=>o.type==="move"&&o.to===at));
      this.callout(at,full?"비우면 소환":"도착 즉시 소환","ritual");return;}
    if(s.turn<=4){
      // Teach support using only the player's order and the visible occupant.
      const attack=Object.values(this.draft||{}).find(o=>o.type==="move"&&this.occupation[o.to]&&!isZombie(this.occupation[o.to]));
      if(!attack||Object.values(this.draft).some(o=>o.type==="support"&&o.to===attack.to))return;
      const helper=Object.values(s.units).find(u=>isHorde(u)&&!this.draft[u.id]&&this.command.target("unit",u.id,attack.to)?.includes("지원"));
      if(helper)this.callout(helper.at,"지원 가능 +1");
      else if(!this.mageTo&&!this.draft?.mage&&this.command.target("mage","mage",attack.to)?.includes("지원"))this.callout(s.mage,"지원 가능 +1","",true);
    }
  }
  town(node,owner){node.classList.toggle("human",owner===HUMAN);node.classList.toggle("undead",Boolean(owner)&&owner!==HUMAN);}
  // Colour is paired with a shape: a brass disk for the shaman, torn
  // green paper and a double footing for a horde. Neither is a hit target.
  underlay(g,mage,ordered){
    const halo=svg(g,"g",{class:"unit-halo "+(mage?"shaman-sun":"horde-wash")+(ordered?" ordered-halo":""),"aria-hidden":"true"});
    if(mage){
      svg(halo,"circle",{cy:-3,r:23.3,fill:"#b57a38",stroke:"#231d16","stroke-width":3});
      svg(halo,"circle",{cy:-3,r:22.1,fill:"none",stroke:"#f4ce80","stroke-width":2.4});
      svg(halo,"path",{d:"M-18 3L-19-9-8-20 3-21 15-16 19-6 17 3 7 14-8 12Z",fill:"#ecc576"});
    }else{
      svg(halo,"path",{d:"M-21 16L-23 3-20-10-17-5-11-17-5-13 3-21 8-14 17-18 15-9 21-13 24 1 21 16 8 21-10 21Z",fill:"#bdd7a0",stroke:"#1c2720","stroke-width":2.4,"stroke-linejoin":"round"});
      svg(halo,"path",{d:"M-23 12L-14 14H18L23 12 21 19 6 21H-11L-22 18Z",fill:"#24342a"});
      svg(halo,"path",{d:"M-19 17L-10 19H9L19 17",fill:"none",stroke:"#d3ecb0","stroke-width":2.4});
    }
  }
  unitTags(){
    if(this.anim||this.review||this.lifted||this.state.ending||this.lesson?.kind==="done")return;
    const atlas=this.overview;
    const mark=(id,mage)=>{
      const piece=this.units[id];if(!piece)return;
      const at=mage?this.state.mage:this.state.units[id].at;
      const [x,y]=this.anchor(at).map((v,i)=>v+piece.offset[i]);
      if(!this.visible([x,y],0))return;
      const label=mage?"주술사":"무리",half=mage?32:23,H=22;
      const dist=Math.round((mage?29:24)*piece.scale)+16;
      const side=half+Math.round(25*piece.scale)+9;
      const [X,Y,cost]=this.place(x,y,half*2+5,H+5,[[0,-dist],[0,-dist-8],[-side,0],[side,0],[0,dist]]);
      if(cost>0)return;
      const lateral=X!==x;
      const g=svg(this.signals,"g",{class:"unit-tag "+(mage?"mage-tag":"horde-tag"),"aria-hidden":"true",transform:"translate("+X+" "+Y+")"});
      const end=(lateral?X<x:Y<y)?1:-1;
      const tip=lateral?"M"+(half-2)*end+" -5L"+(half+5)*end+" 0L"+(half-2)*end+" 5":"M-5 "+9*end+"L0 "+15*end+"L5 "+9*end;
      svg(g,"path",{d:"M"+(-half)+" -10L"+(half-4)+" -11L"+half+" -8L"+(half-1)+" 10L"+(-half+4)+" 11L"+(-half)+" 8Z",
        fill:mage?"#edc27c":"#c5dda1",stroke:"#191c19","stroke-width":2.6,"stroke-linejoin":"round"});
      svg(g,"path",{d:tip,fill:mage?"#edc27c":"#c5dda1",stroke:"#191c19","stroke-width":2.3});
      svg(g,"text",{y:5},label);
      this.reserve(X,Y,half*2+5,H+7);
    };
    // At world scale the army totals already have a label. Keep precisely
    // one name for the shaman and avoid repeating text on crowded fronts.
    if(!this.lesson||this.lesson.kind==="mage"||this.lesson.kind==="advance")mark("mage",true);
    if(atlas)return;
    const selected=this.selection?.type==="unit"?this.selection.id:this.lesson?.id;
    if(selected&&isHorde(this.state.units[selected]))mark(selected,false);
    else if(!this.selection&&!this.lesson&&this.state.turn===1&&this.camera.k>=42&&!Object.keys(this.draft).length){
      const first=this.occupation[this.state.origin];
      if(isHorde(first))mark(first.id,false);
    }
  }
  drawPieces(){
    const s=this.state,units={...this.anim?.before.units,...s.units},occupied=occupantMap(s);
    const make=(id,at,mark,side,label,offset,count=1)=>{
      const pos=this.point(spot(this.world,at).at),entry=this.anim?.routes[id];
      if(!this.visible(pos,70)&&(!entry||!this.visible(this.point(entry.a),70)))return;
      const small=this.camera.k<this.detailLimit;
      if(small&&side==="human"&&this.world.regions[at]&&this.camera.k<9&&
         this.world.countries[this.world.regions[at].country].seat!==at&&!this.available.has(at))return;
      const mage=id==="mage";
      let scale=this.figureScale(mage?"mage":side,at);
      // In dense regions the centres of two adjacent garrisons may be less
      // than one full piece apart even when their land polygons are distinct.
      if(side==="human"&&!this.anim){
        for(const n of this.world.regions[at]?.land||[]){
          if(!occupied[n])continue;
          const [x,y]=this.anchor(n);
          const room=Math.max(Math.abs(pos[0]-x),Math.abs(pos[1]-y));
          scale=Math.min(scale,Math.max(.23,room/49));
        }
      }
      this.reserve(pos[0]+offset[0],pos[1]+offset[1],44*scale,47*scale);
      const g=svg(this.pawns,"g",{class:"field-piece asset-"+(side==="human"?"human":mark),role:"button",tabindex:0,"aria-label":label,
        [mage?"data-mage":"data-pawn"]:id,transform:"translate("+(pos[0]+offset[0])+" "+(pos[1]+offset[1])+") scale("+scale+")"});
      g.classList.toggle("off-route",!this.inFocus(at));
      g.classList.toggle("selected",this.review?this.review.subject===id:mage?this.selection?.type==="mage":this.selection?.type==="unit"&&this.selection.id===id);
      const intel=!this.anim&&side==="human"?this.humans[id]:null;
      const planned=intel?this.humanLabel(id):"";
      if(planned){
        g.setAttribute("aria-description",planned);
        g.setAttribute("data-human-order",intel.type);
      }
      svg(g,"title",{},planned?label+" - "+planned:label);svg(g,"rect",{x:-22,y:-25,width:44,height:47,class:"hit"});
      svg(g,"path",{class:"piece-frame",d:"M-25-10l1-12 15-3M10-24l13 2 2 12M24 9l-2 13-13 2M-9 24l-14-2-2-13",fill:"none"});
      if(!this.anim&&!s.ending&&(mage||isHorde(s.units[id])))
        this.underlay(g,mage,!!this.draft[id]||mage&&!!this.mageTo);
      if(mage&&!this.anim&&!this.review&&!this.lesson&&!s.ending){
        // Open diamonds are for the shaman only. Circles denote idle hordes.
        svg(g,"path",{class:"mage-locator",d:"M-10-26L0-34 10-26 0-19Z",fill:"#d7b571",stroke:"#192021","stroke-width":"2.8"});
        svg(g,"path",{d:"M-3-26l3-3 3 3-3 3Z",fill:"#292722"});
      }else if(this.guideUnits&&isHorde(s.units[id])&&!this.draft[id]&&!this.anim){
        svg(g,"circle",{class:"waiting-locator",cx:16,cy:-16,r:6.25,fill:"#192020",stroke:"#ddd891","stroke-width":2.5});
      }
      svg(g,"use",{href:"#ink-"+mark,class:"piece-graphic"+(side==="human"?"":" friendly")});
      if(intel?.type==="hold"||(!this.anim&&side!=="human"&&!mage&&this.draft[id]?.type==="hold")){
        const badge=svg(g,"g",{class:intel?"human-guard":"own-guard",transform:"translate(13 -14)","aria-hidden":"true"});
        svg(badge,"path",{d:"M-6-6L0-8L6-6V0L4 4L0 7L-4 4L-6 0Z",fill:"#242224",stroke:"#e3bf8e","stroke-width":1.1});
        svg(badge,"path",{d:"M-1.6-3V2M1.6-3V2",stroke:"#e3bf8e","stroke-width":1.5});
      }
      if(count>1){
        const stack=svg(g,"g",{class:"field-stack "+side,transform:"translate(-17 -17)","aria-hidden":"true"});
        svg(stack,"rect",{x:-8,y:-8,width:16,height:16,rx:1});svg(stack,"text",{x:0,y:4.5},String(count));
      }
      if(!this.anim&&(mage?this.mageTo||this.draft?.mage:this.draft[id])){
        const badge=svg(g,"g",{class:"field-order-check",transform:"translate(15 -16) scale(1.22)","aria-hidden":"true"});
        if(mage)svg(badge,"rect",{x:-5.5,y:-5.5,width:11,height:11,rx:1.4,transform:"rotate(45)",class:"mage-seal"});
        else if(this.draft[id]?.type!=="hold")svg(badge,"rect",{x:-5.5,y:-5.5,width:11,height:11,rx:5.5});
        if(mage||this.draft[id]?.type!=="hold")svg(badge,"path",{d:"m-3 0 2 2 4-4"});
      }
      this.units[id]={g,offset,scale};
    };
    if(this.overview){
      const groups=new Map();
      for(const u of Object.values(s.units).filter(isHorde)){
        const country=this.world.regions[u.at].country;
        if(!groups.has(country))groups.set(country,{at:u.at,count:0,waiting:0});
        const group=groups.get(country);group.count++;
        if(!this.draft[u.id]){if(!group.waiting)group.at=u.at;group.waiting++;}
      }
      const marks=[];
      for(const [country,{at,count,waiting}] of groups){
        const [x,anchor]=this.point(this.world.regions[at].at);
        if(!this.visible([x,anchor]))continue;
        let y=anchor;
        while(marks.some(p=>Math.abs(p.x-x)<25&&Math.abs(p.y-y)<15))y+=15;
        marks.push({x,y});
        const name=this.world.countries[country].name+" - 좀비 "+count+"무리"+(this.guideUnits?" / 미명령 "+waiting:"")+" - 확대";
        const g=svg(this.pawns,"g",{"data-cluster":at,class:"field-cluster",role:"button",tabindex:0,"aria-label":name,transform:"translate("+x+" "+y+")"});
        this.reserve(x,y,count<10?26:32,17);
        svg(g,"title",{},name);svg(g,"rect",{x:-12,y:-8,width:count<10?24:30,height:16,rx:2});
        svg(g,"path",{d:"M-10 6h10",stroke:"#c2e098","stroke-width":2,"pointer-events":"none"});
        svg(g,"use",{href:"#ink-west",transform:"translate(-4 0) scale(.33)"});
        svg(g,"text",{x:3,y:3.5},String(count));
        if(this.guideUnits&&waiting)svg(g,"circle",{class:"waiting-locator",cx:count<10?10:16,cy:-6,r:3.5,stroke:"#ddd891",fill:"#192020","stroke-width":1.6});
      }
    }else{
      // A stack fans out up and to the left; the top piece carries the count and is the one you grab.
      const stacks={};
      for(const u of Object.values(units))(stacks[u.at]??=[]).push(u);
      for(const list of Object.values(stacks)){
        const n=list.length;
        list.sort((a,b)=>Number(Boolean(this.draft?.[b.id]))-Number(Boolean(this.draft?.[a.id]))||b.id.localeCompare(a.id,"en",{numeric:true}));
        list.forEach((u,i)=>{const d=Math.min(n-1-i,4);
          make(u.id,u.at,pawnMark(u),isZombie(u)?"zombie":"human",spot(this.world,u.at).name+" "+pawnName(u),[-d*5,-d*4]);});
      }
    }
    make("mage",s.mage,"mage","mage","주술사 / "+this.world.regions[s.mage].name,this.mageOffset(s.mage));
  }
  // Build the birth inside the piece's own coordinate system. The two
  // silhouettes pass through a ragged soil line, ending in the exact pose
  // of the normal horde. All paths are discarded on redraw or turn end.
  drawRise(id,grave){
    const node=this.units[id];if(!node)return;
    const g=svg(node.g,"g",{class:"ground-rise","pointer-events":"none","aria-hidden":"true"});
    node.rising=true;
    node.g.querySelector(".piece-graphic").style.visibility="hidden";
    const cut=svg(g,"clipPath",{id:"earth-"+id,clipPathUnits:"userSpaceOnUse"});
    svg(cut,"path",{d:"M-55-62H55V18L30 17 18 19 8 18 1 19-14 18-23 19-55 17Z"});
    const ground=svg(g,"g",{class:"split-soil"});
    svg(ground,"path",{d:"M-36 17l9-5 8 1 6-5 13 3 9-4 13 4 4-1 10 6-9 4-28 2-19-1Z",fill:"#1a1916"});
    svg(ground,"path",{d:"M-43 12l10 3 8-6 7 4 10-8 6 4 3-7M12 10l8 4 8-7 9 3 6-2M-16 18l-9 4-2 4M14 21l6 3 5-1 4 3",stroke:"#201b16","stroke-width":1.8,fill:"none"});
    const stone=grave?svg(g,"use",{href:"#ink-grave",opacity:.75}):null;
    const pit=svg(g,"g",{"clip-path":"url(#earth-"+id+")"});
    const arm=svg(pit,"g",{class:"buried-hand"});
    svg(arm,"path",{d:"M-5 30L-1 7-5 1-11-5-10-8-4-5-7-17-5-19-1-9 0-23 3-24 4-11 8-20 10-19 8-6 13-12 14-9 9 2 5 8 4 31Z",fill:"#151913",stroke:"#8b8766","stroke-width":1.35,"stroke-linejoin":"bevel"});
    svg(arm,"path",{d:"M-1 7L5 0 2 10 3 15-3 22Z",fill:"#454433"});
    const walkers=[.72,.99].map(()=>svg(pit,"use",{href:"#ink-walker",class:"rising-walker"}));
    const loose=svg(g,"g",{class:"loose-earth"});
    svg(loose,"path",{d:"M-32 18l4-4 6 1 6-5 5 4 7-1 4 3 11-5 4 3 9-2 8 5-5 2-27 2-25-1Z",fill:"#30271f",stroke:"#1a1916","stroke-width":1.4});
    svg(loose,"path",{d:"M-25 16l6-2 1 3ZM-12 15l7 1-2 2ZM9 13l6 3-11 1ZM18 15l4-1 2 2Z",fill:"#65543d"});
    const clods=[[-13,-9,6],[13,12,8],[-7,-5,4],[19,7,5],[-21,-7,4]].map(([x,dx,h],i)=>({
      x,dx,h,delay:.22+i*.065,el:svg(loose,"path",{d:"M-3 0L0-3 3-1 2 2-2 2Z",fill:i%2?"#241f18":"#493a29",stroke:"#1b1814"})
    }));
    this.anim.fx.push({kind:"rise",ground,stone,arm,walkers,loose,clods});
  }
  rise(f,t){
    const {ground,stone,arm,walkers,loose,clods}=f;
    const split=ease((t-.08)/.29),sink=ease((t-.14)/.29),entry=ease((t-.18)/.24),grip=ease((t-.44)/.26);
    if(stone){
      stone.setAttribute("transform","translate("+(-6*sink)+" "+(10*sink)+") rotate("+(-27*sink)+" 0 11)");
      stone.style.opacity=.76*(1-sink);
    }
    ground.setAttribute("transform","translate(0 16) scale("+(.12+.88*split)+" "+(.25+.75*split)+") translate(0 -16)");
    ground.style.opacity=ease(t/.10)*(1-.44*ease((t-.78)/.22));
    arm.setAttribute("transform","translate("+(-2-12*grip)+" "+(45-39*entry+17*grip)+") rotate("+(-7+8*entry-51*grip)+" 0 14)");
    arm.style.opacity=1-ease((t-.54)/.11);
    walkers.forEach((el,i)=>{
      const p=ease((t-(i? .40:.55))/(i? .46:.43)),effort=.67*ease(p/.53)+.33*ease((p-.57)/.43);
      const y=(i?-1:4)+(1-effort)*(i?46:38);
      el.setAttribute("transform","translate("+((i?10:-10)-(1-effort)*5)+" "+y+") rotate("+(-21*(1-effort))+" 1 9) scale("+(i? .99:.72)+")");
    });
    loose.style.opacity=split*(1-ease((t-.81)/.19));
    for(const c of clods){
      const k=clamp((t-c.delay)/.29,0,1);
      c.el.setAttribute("transform","translate("+(c.x+c.dx*k)+" "+(16-4*c.h*k*(1-k))+") rotate("+(k*c.dx*9)+")");
    }
  }
  drawEffects(){
    const anim=this.anim;anim.fx=[];
    if(this.camera.k<this.detailLimit)return;
    for(const {at,kind,id} of anim.marks){
      if(kind==="wake"||kind==="muster"){this.drawRise(id,kind==="wake");continue;}
      const [x,y]=this.anchor(at);if(!this.visible([x,y]))continue;
      const g=svg(this.passages,"g",{transform:"translate("+x+" "+y+") scale("+(this.small?.86:1)+")",class:"ink-effect "+kind});
      if(kind==="light"){
        const town=svg(g,"g",{transform:"translate(0 -17) scale(1.55)",class:"field-town"});
        this.weather.site(town,at,this.world.countries[this.world.regions[at].country].seat===at?"tower":"town");
        anim.fx.push({kind,g,town,at});
      }else{
        const mark=svg(g,"path",{d:"M-23-15l43 33m-39 1 42-38",stroke:"#9a563e","stroke-width":5,opacity:.8});
        anim.fx.push({kind,g,mark});
      }
    }
  }
  paintEffects(t){
    for(const fx of this.anim.fx){
      const {kind,g,town,at}=fx;
      if(kind==="rise"){this.rise(fx,t);continue;}
      if(town){
        const wave=this.anim.overlays.find(w=>w.id===at);
        const changed=!wave||wave.far*ease((t-wave.start)/(1-wave.start))>=wave.lightAt;
        this.town(town,(changed?this.anim.after:this.anim.before).owners[at]);
        g.style.opacity=1-ease((t-.57)/.32);
      }else g.style.opacity=ease(t/.19)*(1-ease((t-.32)/.26));
    }
  }
  animate(before,result,finish,traces=[]){
    this.stop();
    if(this.motion.matches||document.hidden){finish();return;}
    const routes={},entering={},overlays=[];
    const trip=(from,to,kind)=>{
      const a=spot(this.world,from).at.slice(),b=spot(this.world,to).at;
      if(Math.abs(a[0]-b[0])>180)a[0]+=Math.sign(b[0]-a[0])*360;
      return {a,b,kind};
    };
    for(const m of result.combat.moves){routes[m.id]=trip(m.from,m.to||m.toward||m.from,m.type);if(m.to)entering[m.to]=routes[m.id];}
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
    const near=occupantMap(before);
    const marks=[
      ...result.events.filter(e=>e.type==="awake"||e.type==="muster").map(e=>({at:e.at,id:e.id,kind:e.type==="awake"?"wake":"muster"})),
      ...result.combat.battles.filter(b=>!b.winner&&(isHorde(before.units[b.attacker])||isHorde(near[b.at]))).map(b=>({at:b.at,kind:"bounce"})),
      ...result.changes.filter(at=>!before.graves[at]&&zombieHeld(before,at)!==zombieHeld(result.state,at)).map(at=>({at,kind:"light"}))
    ];
    this.anim={before,after:result.state,combat:result.combat,routes,overlays,marks,t:0,finish};this.draw();
    // Keep only anonymous ink from the action just reviewed. It disappears as
    // the old pieces leave. No new hostile order is drawn until input resumes.
    const ghost=this.anim.ghost=svg(this.passages,"g",{class:"spent-ink",fill:"none","stroke-width":3,"stroke-linecap":"round","aria-hidden":true,opacity:.56});
    for(const line of traces)svg(ghost,"path",line);
    const duration=this.anim.fx.some(f=>f.kind==="rise")?1040:
      (this.anim.fx.length||overlays.length||Object.keys(routes).length)?665:350;
    const start=performance.now(),tick=now=>{
      if(!this.anim)return;
      const t=clamp((now-start)/duration,0,1);this.paint(t);
      if(t===1)this.stop();else this.frame=requestAnimationFrame(tick);
    };
    this.frame=requestAnimationFrame(tick);
    // Backgrounded windows may stop receiving animation frames.
    this.finishTimer=setTimeout(()=>this.stop(),duration+560);
  }
  paint(t){
    const anim=this.anim;if(!anim)return;anim.t=t;this.weather.paint(t);
    if(anim.ghost)anim.ghost.setAttribute("opacity",.56*(1-ease(t/.39)));
    this.progress.style.transform="scaleX("+ease(t)+")";
    for(const wave of anim.overlays){
      const spread=ease((t-wave.start)/(1-wave.start)),r=Math.max(.001,wave.far*spread);
      wave.cover.style.opacity=spread===0?"0":"1";wave.gradient.setAttribute("r",r);wave.core.setAttribute("offset",Math.max(0,1-Math.min(.36,wave.far*.12)/r));
      if(this.towns[wave.id])this.town(this.towns[wave.id],r>=wave.lightAt?anim.after.owners[wave.id]:anim.before.owners[wave.id]);
    }
    this.paintEffects(t);
    for(const [id,node] of Object.entries(this.units)){
      if(node.rising)continue;
      const route=anim.routes[id];
      if(!route){
        if(id==="mage"&&anim.marks.some(m=>m.kind==="wake"&&m.at===this.state.mage)){
          const p=this.anchor(anim.after.mage),u=ease(t/.47);
          node.g.setAttribute("transform","translate("+(p[0]+u*node.offset[0])+" "+(p[1]+u*node.offset[1])+") scale("+node.scale+")");
        }else if(id!=="mage"&&!anim.before.units[id]){
          node.g.style.opacity=ease((t-.38)/.58);
        }
        continue;
      }
      const retreat=route.kind==="retreat",step=ease((t-(retreat?.32:.048))/(retreat?.60:.58)),at=curve(route.a,route.b,step);
      if(at[0]>180)at[0]-=360;else if(at[0]<-180)at[0]+=360;
      const p=this.point(at);
      if(route.kind==="disband")node.g.style.opacity=1-ease((t-.24)/.42);
      const old=id==="mage"?this.mageOffset(anim.before.mage,anim.before):node.offset;
      const offset=node.offset.map((v,i)=>v*step+old[i]*(1-step));
      node.g.setAttribute("transform","translate("+(p[0]+offset[0])+" "+(p[1]+offset[1]-2*Math.sin(step*Math.PI))+") scale("+node.scale+")");
    }
    for(const g of this.passages.querySelectorAll(".fresh-track"))g.style.opacity=ease((t-Number(g.dataset.start))/.18);
  }
  stop(){
    if(!this.anim)return;cancelAnimationFrame(this.frame);clearTimeout(this.finishTimer);
    const done=this.anim.finish;this.anim=null;this.waves.replaceChildren();this.inks.replaceChildren();
    this.progress.style.removeProperty("transform");done();
  }
  // A press that starts on a controllable piece draws an order arrow; anywhere else it pans the map.
  dragTarget(e){
    const el=document.elementFromPoint(e.clientX,e.clientY)?.closest("[data-pawn],[data-mage],[data-cluster],[data-tile]");
    if(!el||!this.root.contains(el))return null;
    if(el.hasAttribute("data-pawn"))return this.state.units[el.getAttribute("data-pawn")]?.at||null;
    if(el.hasAttribute("data-mage"))return this.state.mage;
    return el.getAttribute("data-cluster")||el.getAttribute("data-tile");
  }
  drawDrag(drag,p,target){
    this.preview.replaceChildren();
    for(const node of this.root.querySelectorAll(".drag-target"))node.classList.remove("drag-target");
    const from=drag.kind==="mage"?this.state.mage:this.state.units[drag.id]?.at;if(!from)return;
    const a=this.anchor(from,drag.kind==="mage"),label=target&&this.command.target(drag.kind,drag.id,target);
    if(label&&target!==from)(this.paths[target]||this.seaPaths[target])?.classList.add("drag-target");
    const side=drag.kind==="mage"?"mage":"zombie",kind=label?.includes("지원")?"help":"move";
    this.arrow(a,p,side,kind,!label,this.preview);
    if(!drag.active)return;
    const tag=svg(this.preview,"g",{class:"drag-label"+(label?"":" invalid"),transform:"translate("+clamp(p[0],92,this.width-92)+" "+Math.max(p[1]-48,20)+")"});
    const far=target&&this.command.distant(drag.kind,drag.id,target);
    const text=far?(label?"이동 - 지원은 인접만":"목표와 인접해야 지원 가능"):label?(label.includes("지원")?label+" +1":label):(target?"갈 수 없음":"취소");
    svg(tag,"rect",{x:-(text.length*7+10),y:-12,width:text.length*14+20,height:27,rx:12});
    svg(tag,"text",{x:0,y:5},text);
  }
  bindInput(){
    const root=this.root,pointers=new Map();let dragging=false,suppress=false,order=null;
    const pos=e=>{const r=root.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];};
    const pinch=()=>{const [a,b]=[...pointers.values()].map(p=>p.now);return {center:a.map((n,i)=>(n+b[i])/2),d:Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))};};
    // Lifting is visual only. The saved order and any related supports are
    // untouched until a valid drop. The live arrow ends exactly at the pointer.
    const lift=id=>{
      this.lifted=id;root.classList.add("lifting");
      for(const path of this.orders.querySelectorAll("[data-command]"))
        if(path.dataset.command===id)path.style.display="none";
    };
    const release=()=>{
      this.lifted=null;root.classList.remove("lifting","ordering");
      for(const path of this.orders.querySelectorAll("[data-command]"))path.style.removeProperty("display");
      this.preview.replaceChildren();
      for(const node of root.querySelectorAll(".drag-target"))node.classList.remove("drag-target");
    };
    const dropOrder=()=>{
      if(!order)return;const active=order.active;order=null;
      release();if(active)this.command?.cancel();
    };
    root.addEventListener("wheel",e=>{e.preventDefault();if(this.lesson)return;this.zoom(Math.exp(-clamp(e.deltaY*(e.deltaMode?15:1),-420,420)*.0026),pos(e),undefined,"wheel");},{passive:false});
    // Do not let the end of a fast order drag suppress the next tap on a control.
    // Only take over for friendly pieces. A tap on that piece is dispatched on pointerup.
    root.addEventListener("touchstart",e=>{
      if(order&&e.touches.length===1&&e.cancelable){order.touchTap=true;e.preventDefault();}
    },{passive:false});
    // A flung pan can consume the next control tap as a browser scroll-stop.
    // The SVG already owns pan and pinch. Suppress only the native gesture.
    root.addEventListener("touchmove",e=>{
      if((dragging||pointers.size>1)&&e.cancelable)e.preventDefault();
    },{passive:false});
    root.addEventListener("pointerdown",e=>{
      if(e.button!==0)return;
      if(order){dropOrder();return;}
      const piece=e.target.closest("[data-pawn],[data-mage]"),p=pos(e);
      if(!pointers.size&&piece&&!this.anim&&this.command){
        const kind=piece.hasAttribute("data-mage")?"mage":"unit",id=kind==="mage"?"mage":piece.getAttribute("data-pawn");
        if(this.command.can(kind,id)){lift(id);order={pointerId:e.pointerId,kind,id,start:p,active:false};suppress=false;return;}
      }
      if(this.lesson){suppress=false;return;}
      if(pointers.size>=2)return;if(!pointers.size){dragging=false;suppress=false;}
      pointers.set(e.pointerId,{start:p,now:p});
    });
    root.addEventListener("pointermove",e=>{
      if(order&&e.pointerId===order.pointerId){
        const p=pos(e);
        if(!order.active){
          if(Math.hypot(p[0]-order.start[0],p[1]-order.start[1])<4){this.drawDrag(order,p,this.dragTarget(e));return;}
          order.active=suppress=true;try{root.setPointerCapture(e.pointerId);}catch{}root.classList.add("ordering");this.command.start(order.kind,order.id);
        }
        if(order)this.drawDrag(order,p,this.dragTarget(e));return;
      }
      const prev=pointers.get(e.pointerId);if(!prev)return;
      const p=pos(e),two=pointers.size===2,from=two?pinch():null,old=prev.now;prev.now=p;
      if(!dragging&&!two&&Math.hypot(p[0]-prev.start[0],p[1]-prev.start[1])<5)return;
      const origin=dragging?old:prev.start;
      if(!dragging){dragging=suppress=true;root.classList.add("dragging");for(const id of pointers.keys())root.setPointerCapture(id);}
      if(two){const next=pinch();this.zoom(next.d/from.d,from.center,next.center,"direct");}else this.zoom(1,origin,p,"direct");
    });
    const end=e=>{
      if(order&&e.pointerId===order.pointerId){
        if(order.touchTap&&!order.active&&e.type==="pointerup"){
          const {kind,id}=order;order=null;release();suppress=true;
          this.onPick(kind==="mage"?"mage":"pawn",id);return;
        }
        const done=order.active?order:null,target=done&&e.type==="pointerup"?this.dragTarget(e):null;
        if(done&&target&&this.command.target(done.kind,done.id,target)){order=null;release();
          this.command.finish(done.kind,done.id,target);}
        else dropOrder();
        return;
      }
      pointers.delete(e.pointerId);if(!pointers.size)root.classList.remove("dragging");
    };
    this.resetInput=()=>{order=null;pointers.clear();suppress=dragging=false;root.classList.remove("dragging");release();};
    window.addEventListener("blur",()=>{dropOrder();pointers.clear();dragging=false;root.classList.remove("dragging");});
    root.addEventListener("lostpointercapture",e=>{if(order?.active&&order.pointerId===e.pointerId)dropOrder();pointers.delete(e.pointerId);if(!pointers.size){dragging=false;root.classList.remove("dragging");}});
    document.addEventListener("keydown",e=>{if(order&&e.key==="Escape"){e.preventDefault();dropOrder();}},true);
    document.addEventListener("pointerup",end);document.addEventListener("pointercancel",end);
    const choose=e=>{
      const el=e.target.closest("[data-pawn],[data-mage],[data-cluster],[data-tile],[data-result]");
      if(el)for(const kind of ["pawn","mage","cluster","tile","result"])if(el.hasAttribute("data-"+kind)){this.onPick(kind,el.getAttribute("data-"+kind));return;}
      this.onPick("none");
    };
    root.addEventListener("click",e=>{if(suppress){suppress=false;return;}choose(e);});
    root.addEventListener("keydown",e=>{
      if(e.key==="Enter"||e.key===" "){
        e.preventDefault();choose(e);
        const panel=document.getElementById("field-info");
        if(!panel.hidden)(panel.querySelector("summary")||panel.querySelector("button"))?.focus();
        else root.focus({preventScroll:true});
        return;
      }
      if(this.lesson)return;
      const steps={ArrowLeft:[80,0],ArrowRight:[-80,0],ArrowUp:[0,80],ArrowDown:[0,-80]};
      if(this.review&&["ArrowLeft","ArrowRight"].includes(e.key))return;
      if(steps[e.key]){e.preventDefault();this.zoom(1,[0,0],steps[e.key]);}
      else if(["+","=","-","Home"].includes(e.key)){e.preventDefault();if(e.key==="Home")this.focus(this.state.mage);else this.zoom(e.key==="-"?.8:1.25);}
    });
  }
}
