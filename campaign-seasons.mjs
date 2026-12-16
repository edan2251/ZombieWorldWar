// The campaign calendar starts in northern autumn. The board projects
// [longitude, latitude] to [x, -1.28 * latitude]. No prediction or save data.
import {HUMAN,zombieHeld,seasonIndex} from "./campaign-rules.mjs?v=47";
import {bounds} from "./ink-atlas.mjs?v=47";

const names=["autumn","winter","spring","summer"];
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=t=>{const u=clamp(t);return u*u*(3-2*u);};
const hash=s=>{
  let v=1939;
  for(const c of s)v=Math.imul(v^c.charCodeAt(0),16777619);
  // Mix neighbouring grid coordinates so streaks never line up in columns.
  v=Math.imul(v^(v>>>16),0x7feb352d);
  v=Math.imul(v^(v>>>15),0x846ca68b);
  return ((v^(v>>>16))>>>0)/4294967296;
};
export function phaseOf(state){
  return seasonIndex(state.turn-(state.ending?1:0))%4;
}
export function climateAt([lon,y],phase){
  const lat=-y/1.28,a=Math.abs(lat),quarter=(phase+(lat<0?2:0))%4;
  // Broad seasonal illustration, not a reconstruction of historical weather.
  const desert=lat>14&&lat<34&&lon>-17&&lon<61 ||
    lat>30&&lat<44&&lon>56&&lon<105 || lat<-17&&lat>-32&&lon>115&&lon<143 ||
    lat<-17&&lat>-30&&lon>10&&lon<25 || lat>24&&lat<38&&lon>-117&&lon<-104;
  if(desert)return ["ochre","sand","sand","sirocco"][quarter];
  if(a<23.5)return quarter<2?"humid":"monsoon";
  if(quarter===1){
    const inland=lon>23&&lon<140 || lon<-68&&lon>-123;
    if(a>=55||a>=46&&inland)return "snow";
    if(a>=48||a>=41&&inland)return "frost";
    return "rain";
  }
  if(quarter===2&&a>65)return "frost";
  return names[quarter];
}
export function decline(world,s){
  const lands=Object.keys(world.regions);
  const occupied=lands.reduce((n,id)=>n+Number(zombieHeld(s,id)),0)/Math.max(1,lands.length);
  const taken=Object.keys(s.conquered).length/Math.max(1,Object.keys(world.countries).length);
  return clamp(taken*.68+occupied*.32);
}
export function settlement(owner,id,loss){
  const ruined=!!owner&&owner!==HUMAN;
  // Stable per town so a redraw cannot relight individual houses.
  const dim=ruined||hash(id+"lamp")<loss*.86;
  return {ruined,dim,smoke:!ruined&&hash(id+"smoke")>=.12+loss*.83,
    lamplight:ruined?0:(dim?.5:1)*(1-loss*.43)};
}

// A small set of overprinted inks. Each row gives the wash on empty land,
// the cooler wash on human land, and the regional ground print.
const palette={
  autumn:["#814326",.36,"#907568",.17,"leaves"],
  winter:["#465569",.60,"#9bb6d0",.28,"wet"],
  rain:["#46566b",.57,"#91b7d8",.32,"wet"],
  frost:["#7b8b9c",.47,"#a8c5d3",.37,"frost"],
  snow:["#9cabae",.47,"#c0d9e1",.45,"snow"],
  spring:["#285f52",.54,"#53a1a2",.26,"shoots"],
  summer:["#9a672e",.39,"#a88c68",.19,"straw"],
  monsoon:["#265047",.63,"#438d92",.26,"wet"],
  humid:["#4f5430",.46,"#4c8279",.26,"shoots"],
  ochre:["#95612f",.46,"#937061",.18,"straw"],
  sand:["#806044",.33,"#937868",.16,"sand"],
  sirocco:["#ac7237",.47,"#b0855d",.23,"sand"]
};
const paper={
  leaves:[
    ["#c27642",.54,"M38 67l5-10 9-1-2 10-8 3-5 5 4-7ZM333 259l12-1-2 8-11-2-4-6Z"],
    ["#edb261",.45,"M193 172l9-6 8 4-6 5-9 1-6 3ZM404 94l8-5-2 9Z"],
    ["#db7149",.43,"M267 37l5-10 11 7-9 4-2 5ZM83 281l-2-6 11 7-2 5Z"],
    ["#241f23",.34,"M37 69l11-8-6 7ZM332 260l9 4-6 2ZM90 270l33-3-7 3ZM229 295l7-3 4 2-8 4ZM237 297l7-2-1 3Z"]
  ],
  wet:[
    ["#9dbcc8",.29,"M27 64l6-3 26 1-18 1-4 2ZM153 278l18-4 26 2-27 2-4 2ZM290 160l11-4 29 2-18 1-6 2Z"],
    ["#182b38",.42,"M46 69l23-3 8 2-27 2ZM170 283l20-3 29 1-28 3ZM340 61l12 1-5 2-15-2ZM267 152l19-2 5 1-4 2Z"]
  ],
  snow:[
    ["#e9eee5",.26,"M15 36l37-18 81-10-13 10-34 5 19 4-51 12-21-3ZM383 140l-27 24 19 4-53 14 62 1-24 12-74 4-31-10 55-18 20-21ZM95 287l87-51 42-8-17 17 87 2-40 15-71 4-39 19Z"],
    ["#e8ebe2",.34,"M53 68l64-21 34-1-16 12-36 2ZM193 130l33-8 26 7-54 5ZM8 226l38-14 45 5-58 12ZM241 28l44-7 35 9-58 3Z"],
    ["#f4f1db",.49,"M154 98l6-3 3 4-8 2ZM290 77l7-5 2 4-8 4ZM320 41h4v5h-5ZM72 142l6 1-3 4-5-1ZM115 241h5v3h-6ZM372 286h7v4h-8Z"]
  ],
  frost:[
    ["#ddedeb",.27,"M15 47l34-11 29 7-38 8ZM263 204l47-10 16 8-57 6ZM220 82l30-7 9 6-23 3ZM71 304l32-21 23 6-20 3Z"],
    ["#e1f1ed",.48,"M146 196h5v3h-6ZM387 58l9-4-1 5-7 2ZM81 159l6-1-5 5ZM174 32l5 4-7 2Z"]
  ],
  shoots:[
    ["#97b68b",.46,"M62 98l-7-8 9 4 4-13 1 13 9-5-6 9ZM246 267l-6-10 10 8 9-11-6 14ZM355 81l-4-8 6 3 4-7 1 10Z"],
    ["#213c31",.55,"M49 101l10-5 24 3-15 4ZM234 270l5-4 33 1-15 5ZM17 225l47-5-19 7ZM176 37l22-4 16 2-11 3Z"],
    ["#82a594",.32,"M125 183l24-3 8 2-24 3ZM311 193l21-3 19 1-28 4Z"]
  ],
  straw:[
    ["#dfb15d",.38,"M50 82l-4-9 8 7 9-16-4 16 8-3-7 5ZM310 247l3-15 1 13 8-6-4 9ZM191 139l6-11-2 11Z"],
    ["#251c1b",.32,"M166 143l23-5 13 3-17 3ZM234 43l4-2 17 3-8 1ZM122 236l34-8-10 5ZM363 95l29 3-9 2Z"]
  ],
  sand:[
    ["#c99965",.31,"M44 74l76-9-43 11ZM103 83l42-5-9 5ZM273 207l21-10 70 5-49 2Z"],
    ["#412f2b",.3,"M79 77l50-8-18 6ZM269 209l57-8-12 6ZM41 252l24 1-17 4Z"]
  ]
};

const seaPairs=[
  ["#3c3b39","#1f4452","#284d44"],["#2a536e","#183746","#445039"],
  ["#284d44","#1f4452","#3c3b39"],["#445039","#183746","#2a536e"]
];
const debris=[
  ["#292421",.55,"M52 85l29-4 9 5-18 1ZM187 137l4-9 7 3-2 6-3-1-3 4ZM310 248l-8 6 23-5 8-4-15 4Z"],
  ["#211e20",.42,"M155 212l7-9 5 5 14-7-9 8-6-1-6 7ZM20 42l5-6 7 6-7-1ZM255 36l18-7-10 6Z"]
];
// The moving marks follow the season shown by the clock. The print on
// the ground still follows local geography, including southern latitudes.
const skyByPhase=["leaf","snow","petal","dust"];
// A very light full-board grade, behind the orders and every caption.
const washes=[[167,80,39,.056],[114,176,221,.064],[230,239,197,.044],[255,209,137,.065]];
export function ambientAt(a,b,t){
  const old=washes[a],next=washes[b];
  return old.map((x,i)=>x+(next[i]-x)*clamp(t));
}
function makeWeatherStamps(defs,svg){
  const stamp=(kind,d)=>svg(defs,"path",{id:"float-"+kind,d,fill:"currentColor"});
  stamp("leaf","M-7 2L-5-3 0-3 6-6 5 0 1 4-4 3-8 6-6 2Z");
  svg(defs,"path",{id:"float-snow",d:"M0-5V5M-4-2.5L4 2.5M-4 2.5L4-2.5",
    fill:"none",stroke:"currentColor","stroke-width":1.35});
  stamp("petal","M-4-3Q-1-6 0-3Q3-6 4-2Q5 1-2 5Q-5 1-4-3Z");
  stamp("dust","M-4 0l4-2 3 1-4 3Z");
  const fog=svg(defs,"radialGradient",{id:"spring-haze"});
  svg(fog,"stop",{offset:0,"stop-color":"#dee7d8","stop-opacity":.13});
  svg(fog,"stop",{offset:1,"stop-color":"#dee7d8","stop-opacity":0});
  svg(defs,"ellipse",{id:"float-mist",rx:215,ry:39,fill:"url(#spring-haze)"});
}
const colors={leaf:["#d28543","#edb366"],snow:["#d6ecf7","#e7eef1"],
  petal:["#e6adb1","#f1c4c0"],dust:["#eac781","#dcb376"]};

// Board, seasons and weather share the camera. Only the paper underneath the
// tokens changes. Nothing here sees a forecast, a future order or an AI plan.
export class SeasonArt {
  constructor(v,svg){
    this.v=v;this.svg=svg;this.cache=new WeakMap();
    const layer=(parent,id,before)=>{
      const g=svg(parent,"g",{id,"aria-hidden":"true","pointer-events":"none"});
      parent.insertBefore(g,before);return g;
    };
    this.ground=layer(v.land,"war-calendar",v.waves);
    this.skyline=layer(v.land,"war-ruins",document.getElementById("war-print")||v.borders);
    this.clips=new Set();
    this.ocean=layer(v.seas,"war-tide",v.seas.querySelector(".field-sea-border"));
    makeWeatherStamps(v.defs,svg);
    const grade=layer(v.stage,"war-grade",v.passages);
    this.gradeRect=svg(grade,"rect",{x:0,y:0});
    this.skies=new Map();this.accents=[];
    this.air=layer(v.stage,"war-air",v.passages);
    for(const [name,marks] of Object.entries({...paper,debris})){
      const tile=svg(v.defs,"pattern",{id:"season-"+name,width:5.25,height:4,patternUnits:"userSpaceOnUse",viewBox:"0 0 420 320"});
      for(const [fill,opacity,d] of marks)svg(tile,"path",{d,fill,opacity});
    }
    for(const [i,colors] of seaPairs.entries()){
      const g=svg(v.defs,"linearGradient",{id:"tide-"+i,gradientUnits:"userSpaceOnUse",x1:0,x2:0,y1:-98,y2:82});
      colors.forEach((c,j)=>svg(g,"stop",{offset:[.13,.545,.96][j],"stop-color":c}));
    }
    // A broken steeple, missing roofs and a second row of walls. The whole
    // silhouette is clipped to the occupied land and stays behind every order.
    const street=svg(v.defs,"g",{id:"lost-street"});
    svg(street,"path",{fill:"#302f28",d:"M-70 4l7-3 2-10 4-1 5 3 1-11 7-6 6 6 5-2 4 3 1 7 6 1 2-13 5 2 4-4 1 10 5-6 3-1 2 12 7-2 1-6 4-1 3-6 5 6 3-1 1 10 4-2 1-7 9-4 5 8 9-3 2 14 8 1 7 6Z"});
    svg(street,"path",{fill:"#131717",d:"M-76 7l13-6 3-6 7 5 6-2 2-14 3 3 9-2 2 8 3-3-2-18 3-2-1-11 3 2 3-7 2 9 2 2-2 5 2 17 5 3 3 8 16-3 1-9 6-3 3 5 1 8 7-5 0-10 7 2-2-7 6 2 5-6-1 22 3-1 1-4 6 3 8-5-1 12 16 5-52 1-11 4-31-2-12 2Z"});
    svg(street,"path",{fill:"#726440",d:"M-41-9h3v4h-3ZM-26-27h3v5h-3ZM-25-15h3v4h-3ZM10-10h2v4h-2ZM27-13h3v3h-3ZM34-17h2v4h-2ZM32-8h3v5h-3ZM48-4h2v3h-2Z"});
    svg(street,"path",{fill:"#121414",d:"M-65 9l9-1 2 3-8 1ZM-50 15l9-4 14 1-5 2ZM40 12l14-2 6 3-14 2ZM59 9l8-5 3 3ZM-14-26l6-3-1 3 5-2-3 3-1 3Z"});
    const halo=svg(v.defs,"radialGradient",{id:"town-lamp"});
    svg(halo,"stop",{offset:0,"stop-color":"#faa24d","stop-opacity":.69});
    svg(halo,"stop",{offset:1,"stop-color":"#e27635","stop-opacity":0});
  }
  sheet(s,phase=phaseOf(s)){
    const cached=this.cache.get(s)??[];
    if(cached[phase])return cached[phase];
    const {v,svg}=this,world=v.world,loss=decline(world,s);
    const doc=document.createDocumentFragment();
    const ground=svg(doc,"g",{"data-season":names[phase]});
    const ocean=svg(doc,"rect",{...bounds,fill:"url(#tide-"+phase+")","fill-opacity":.41-loss*.19});
    const groups=new Map(),zones={};
    for(const [id,r] of Object.entries(world.regions)){
      const zone=zones[id]=climateAt(r.at,phase);
      const role=zombieHeld(s,id)?"ruin":s.owners[id]===HUMAN?"human":"empty";
      const k=zone+"-"+role;
      if(!groups.has(k))groups.set(k,{zone,role,paths:[]});
      groups.get(k).paths.push(r.d);
    }
    // Combine districts using the same ink. The zombie base is never tinted.
    for(const {zone,role,paths} of groups.values()){
      const [neutral,a,human,b,mark]=palette[zone],occupied=role==="ruin";
      const d=paths.join(""),base={d,"fill-rule":"evenodd"};
      if(!occupied)svg(ground,"path",{...base,fill:role==="human"?human:neutral,
        "fill-opacity":(role==="human"?b:a)*(1-.46*loss)});
      const wintry=mark==="snow"||mark==="frost"||mark==="wet";
      svg(ground,"path",{...base,class:"weather-print",fill:"url(#season-"+mark+")",
        "fill-opacity":(occupied?(wintry?.34:.22):.68)*(1-loss*(wintry?.22:.82))});
      if(occupied)svg(ground,"path",{...base,class:"weather-print",fill:"url(#season-debris)","fill-opacity":.47+loss*.5});
    }
    const garrisons=new Set([s.mage,...Object.values(s.units).map(u=>u.at)]);
    const fallen=[...garrisons].filter(id=>world.regions[id]&&id!==s.origin&&zombieHeld(s,id));
    const sheet={ground,ocean,zones,phase,loss,fallen};
    cached[phase]=sheet;this.cache.set(s,cached);return sheet;
  }
  // Let the weather finish even when the movement is shorter. It never
  // delays input. Preserve the old air layer through review and confirmation.
  begin(before,after){
    const a=phaseOf(before),b=phaseOf(after);
    this.cancelBlend();
    if(a===b||this.v.motion.matches||document.hidden||after.ending)return;
    this.mix={state:after,a,b,amount:0,start:performance.now()};
    const tick=now=>{
      if(!this.mix)return;
      const t=clamp((now-this.mix.start)/1150);
      this.mix.amount=smooth(t);
      this.grade();
      if(t<1)this.blendFrame=requestAnimationFrame(tick);
      else this.finishBlend();
    };
    this.blendFrame=requestAnimationFrame(tick);
  }
  cancelBlend(){
    cancelAnimationFrame(this.blendFrame);
    this.mix=null;
  }
  finishBlend(){
    if(!this.mix)return;
    this.mix.amount=1;this.grade();
    this.cancelBlend();this.draw();
  }
  draw(){
    const {v}=this;
    if(this.mix&&this.mix.state!==v.state)this.cancelBlend();
    const next=this.sheet(v.state);
    // After the conquest ink finishes, both colour plates use the new
    // owners, so the old colour cannot bleed back onto a captured town.
    const from=v.anim?this.sheet(v.anim.before):this.mix?this.sheet(v.state,this.mix.a):next;
    const to=this.mix||v.anim?next:null;
    if(this.from!==from||this.to!==to){
      this.from=from;this.to=to;
      this.ground.replaceChildren(from.ground);this.ocean.replaceChildren(from.ocean);
      if(to&&to!==from){this.ground.append(to.ground);this.ocean.append(to.ocean);}
    }
    const visible=v.anim?from:next;
    this.ground.dataset.phase=names[visible.phase];
    this.ground.dataset.loss=visible.loss.toFixed(4);
    this.streets(from,v.anim?to:null);
    this.breeze();
  }
  grade(){
    const {from,to,mix}=this;
    if(!from)return;
    const u=mix?mix.amount:0;
    from.ground.style.opacity=from.ocean.style.opacity=1-u;
    if(to&&to!==from)to.ground.style.opacity=to.ocean.style.opacity=u;
    const [r,g,b,a]=ambientAt(from.phase,mix?.b??from.phase,u);
    this.gradeRect.setAttribute("fill","rgb("+[r,g,b].map(Math.round).join(",")+")");
    this.gradeRect.setAttribute("opacity",a.toFixed(4));
    for(const [phase,layer] of this.skies){
      layer.node.style.opacity=phase===from.phase?1-u:u;
    }
    for(const {el,start,end} of this.accents)el.setAttribute("opacity",start+(end-start)*u);
  }
  paint(t){
    if(this.fading){
      const reveal=smooth((t-.48)/.52);
      this.fading.old.style.opacity=1-reveal;
      this.fading.fresh.style.opacity=reveal;
    }
  }
  streets(from,to){
    const {v,svg,skyline}=this,k=v.camera.k;
    this.fading=null;skyline.replaceChildren();
    if(k<41||v.overview)return;
    const row=sheet=>{
      const g=svg(skyline,"g");
      for(const id of sheet.fallen){
        const r=v.world.regions[id];
        if(!v.visible(v.point(r.at),k))continue;
        const key="ruins-"+id;
        if(!this.clips.has(id)){
          const clip=svg(v.defs,"clipPath",{id:key,clipPathUnits:"userSpaceOnUse"});
          svg(clip,"path",{d:r.d,"clip-rule":"evenodd"});
          this.clips.add(id);
        }
        const city=v.world.countries[r.country].seat===id;
        const scale=clamp(.0135,0,2.2/k)*(.78+.3*hash("street"+id));
        const [x,y]=r.at;
        const ruin=svg(g,"g",{"clip-path":"url(#"+key+")","data-ruin":id});
        svg(ruin,"use",{href:"#lost-street",transform:"translate("+x+" "+(y-.33)+") scale("+
          (hash("bank"+id)<.5?-scale:scale)+" "+(scale*(city?1.25:.9))+")",
          opacity:(.24+.32*sheet.loss)*(city?1.08:1)});
      }
      return g;
    };
    const old=row(from);
    if(to&&from!==to)this.fading={old,fresh:row(to)};
  }
  toggleMotion(){
    this.manualMotion=!(this.manualMotion??!this.v.motion.matches);
    this.breeze();
  }
  breeze(){
    const {v,air,from,svg}=this,k=v.camera.k,moving=this.manualMotion??!v.motion.matches;
    const toggle=document.getElementById("weather-motion");
    toggle.setAttribute("aria-pressed",String(moving));
    toggle.title=moving?"날씨 움직임 끄기":"날씨 움직임 켜기";
    air.dataset.motion=moving?"on":"off";
    this.gradeRect.setAttribute("width",v.width);this.gradeRect.setAttribute("height",v.height);
    const phases=this.mix?[this.mix.a,this.mix.b]:[from.phase];
    air.dataset.sky=skyByPhase[v.anim?from.phase:phases.at(-1)];
    air.classList.toggle("watching",!!v.review);
    // Keep a dim trace of the outgoing season under the review arrows.
    // During a camera flight, the same particles travel with their cells.
    air.style.display=v.overview||k<14||document.hidden||v.state.ending?"none":"";
    for(const [phase,layer] of this.skies){
      if(!phases.includes(phase)){layer.node.remove();this.skies.delete(phase);}
    }
    if(!air.style.display)for(const phase of phases){
      let layer=this.skies.get(phase);
      if(!layer){
        layer={node:svg(air,"g",{"data-sky":skyByPhase[phase]})};
        this.skies.set(phase,layer);
      }
      this.wind(layer,phase);
    }
    this.grade();
  }
  wind(layer,phase){
    const {v,svg}=this,k=v.camera.k,sky=skyByPhase[phase];
    // A small number of widely spaced, one-colour shapes. Use a stable
    // grid in world space, independent of the turn, units and hidden orders.
    const target=Math.max(v.small?210:277,Math.sqrt(v.width*v.height/14));
    const step=2**(Math.round(2*Math.log2(target/k))/2);
    const pitch=step*k;
    const cols=Math.ceil((v.width+280)/pitch/2),rows=Math.ceil((v.height+330)/pitch/2);
    const cx=Math.floor(v.camera.x/step),cy=Math.floor(v.camera.y/step);
    const [x,y]=v.point([cx*step,cy*step]);
    const key=[cx,cy,cols,rows,step].join("/");
    layer.node.setAttribute("transform","translate("+x+" "+y+")");
    if(layer.key===key&&layer.k===k)return;
    const old=layer.cells||new Map(),cells=new Map();
    layer.k=k;layer.key=key;layer.cells=cells;
    const stamp=(kind,col,row,rand,token)=>{
      const mist=kind==="mist",snow=kind==="snow",leaf=kind==="leaf",dust=kind==="dust";
      const id=token+kind;
      let group=old.get(id);
      if(!group){
        const size=(mist?1.04:dust?.82:.94)*(.83+rand(3)*.34)*(v.small?.91:1);
        const color=colors[kind]?.[rand(14)>.5?0:1]||"#e5dfcb";
        const opacity=(mist?.56:snow?.71:leaf?.71:dust?.5:.73)*(.78+.22*rand(7));
        const dx=(leaf?65:snow?-31:dust?161:mist?115:-62)*(.81+.41*rand(15));
        const dy=(mist?4:dust?-27:163)*(.82+.34*rand(16));
        const spin=(leaf?125:dust?0:snow?56:137)*(rand(24)>.5?1:-1);
        const sway=(leaf?29:snow?11:dust?3:21)*(.75+.46*rand(8));
        const duration=(mist?20:snow?8.7:dust?7.4:7.7)*(.88+rand(22)*.28);
        group=svg(layer.node,"g",{opacity,color});
        const style="--x:"+dx+"px;--y:"+dy+"px;--s:"+sway+"px;--r:"+spin+
          "deg;--wind-time:"+duration+"s;--delay:"+(-rand(17)*duration)+"s";
        const mote=svg(group,"g",{class:"season-mote "+kind,style});
        svg(mote,"use",{href:"#float-"+kind,transform:"rotate("+(mist||dust?0:rand(19)*360)+") scale("+size+")"});
      }
      group.setAttribute("transform","translate("+col*pitch+" "+row*pitch+")");
      cells.set(id,group);
    };
    for(let i=-cols;i<=cols;i++)for(let j=-rows;j<=rows;j++){
      const token=sky+"/"+(cx+i)+"/"+(cy+j),rand=n=>hash(n+":"+token);
      const a=i+.18+rand(5)*.64,b=j+.16+rand(7)*.68;
      if(a*pitch+x < -150||a*pitch+x>v.width+150||b*pitch+y < -156||b*pitch+y>v.height+156)continue;
      if(sky==="petal"&&(cx+i)%2===0&&(cy+j)%2===0)
        stamp("mist",i+.48,j+.15+rand(38)*.71,rand,token);
      stamp(sky,a,b,rand,token);
    }
    for(const [key,g] of old)if(!cells.has(key))g.remove();
  }
  beacon(id,p){
    const life=settlement(this.v.state.owners[id],id,this.from.loss);
    if(!life.ruined&&!life.dim)this.svg(this.v.sites,"circle",{cx:p[0],cy:p[1],r:Math.min(12,3+this.v.camera.k*2.7),
      class:"capital-lamp",fill:"url(#town-lamp)",opacity:life.lamplight,"pointer-events":"none"});
  }
  site(node,id,kind){
    const {v,svg,from}=this,grave=kind==="grave",tower=kind==="tower";
    const zone=from.zones[id],cold=zone==="snow"||zone==="frost";
    const life=settlement(null,id,from.loss);
    node.dataset.place=id;
    if(!grave){
      node.classList.toggle("dim",life.dim);
      const lights=svg(node,"g",{class:"town-life",opacity:life.lamplight});
      svg(lights,"ellipse",{cx:tower?-7:3,cy:0,rx:tower?22:20,ry:13,fill:"url(#town-lamp)"});
      if(life.smoke&&v.camera.k>=42){
        const plume=svg(lights,"g",{class:"chimney",transform:tower?"translate(-16 -8)":"translate(12 -6)"});
        svg(plume,"path",{d:"M-1 5V-4H2V5Z",fill:"#202120"});
        const factor=.68+.34*hash("hearth-"+id);
        const stack=svg(plume,"g",{transform:"translate(0 -4) scale("+(factor*(.75+.6*hash(id+"wind")))+" "+factor+") translate(0 4)"});
        const smoke=svg(stack,"g",{class:"wisp",style:"animation-delay:-"+(hash(id)*7)+"s;animation-duration:"+(5.6+2.4*hash(id+"drift"))+"s"});
        svg(smoke,"path",{d:hash(id+"wind")<.5?"M0-4l-4-7 4-5-6-5-9-2 7-4 11 4 4 7-5 6Z":"M0-4l-1-9-7-1-5-6-1-5 10 3 2 5 6 1 1 6Z",fill:"#d4cdbb",opacity:cold?.62:.37});
        if(hash("cinders"+id)>.23)svg(smoke,"path",{d:"M-12-27l-12-2-4-5 13 2 6 3Z",fill:"#dcd3c0",opacity:.31});
      }
    }
    svg(node,"use",{href:"#ink-"+kind,class:grave?"cemetery":"intact-town"});
    if(!grave){
      const wreck=svg(node,"g",{class:"town-wreck","aria-hidden":"true",transform:"scale("+(hash(id+"ruin")<.5?-1:1)+" "+(tower?1.17:.78+.28*hash(id+"tower"))+")"});
      if(tower)svg(wreck,"path",{d:"M-12 2l4-17 1-12 1 2-1 19 6 2v11ZM-6-26l7 3-3 2 2 4-7-3Z",fill:"#332925"});
      svg(wreck,"path",{fill:"#191b18",d:"M-26 9l7-5-1-10 5 2 4-2 1 7 4-1v-14l4 2 3-6 3 2-1 8 4 3v9l4-3 1-6 5 3 3-2-1 9 9 5Z"});
      svg(wreck,"path",{fill:"#5d5747",d:"M-21-7l7 1 3-2-3 5ZM-6-14l5 1 2-6 3 2-5 7ZM11-5l5 2 4-2-3 4Z"});
      svg(wreck,"path",{fill:"#0e1212",d:"M-26 9l5-4 6 1 5-3 4 3 7-5 6 4 4-2 14 6ZM-4-9l3 1-1 6 1 3-3 1Z"});
    }
    const later=this.mix?this.to.zones[id]:zone;
    const frost=z=>z==="snow"?.86:z==="frost"?.56:0;
    const accent=(start,end,attrs)=>{
      if(!start&&!end)return;
      const el=svg(node,"path",{...attrs,opacity:start+(end-start)*(this.mix?.amount??0)});
      if(start!==end)this.accents.push({el,start,end});
    };
    accent(frost(zone),frost(later),{class:"winter-cap",fill:"#d3e0de",
      d:grave?"M-7-15l7-6 9 4-2 3-6-2-9 4ZM-22-4l4-5 6 2 1 3-7-1ZM11-4l6-4 5 5-6-1-6 3Z":
        tower?"M-23-4l8-7 6 3v3l-6-2ZM-10-18h6v3h-6ZM-2-18h7v3h-7ZM7-18h6v3H7Z":
        "M-19-3l3-3 6 1 3-7 6 4-2 2-4-2-4 6-5-1ZM4-5l6-5 7 4v2l-7-2-5 3Z"});
    if(grave)accent(+(zone==="spring"),+(later==="spring"),{fill:"#a0ad75",d:"M-20 11l-6-7 7 4 4-8-1 10ZM14 10l-4-8 6 4 7-7-4 10Z"});
  }
}
