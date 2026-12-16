import {borderNetwork} from "./ink-atlas.mjs?v=46";
import {OPENINGS,openingFor,createCampaign,occupantMap,HUMAN} from "./campaign-rules.mjs?v=46";
import {soil} from "./campaign-view.mjs?v=46";

// The picker only reads the initial positions. It deliberately has no order planner.
export function setupAtlas(world){
  const get=id=>document.getElementById(id);
  const board=get("origin-board"),map=get("origin-map"),mini=get("origin-preview");
  const node=(g,name,attrs)=>{
    const el=document.createElementNS("http://www.w3.org/2000/svg",name);
    for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
    g.append(el);return el;
  };
  const all=Object.values(world.regions);
  const edges=borderNetwork(world.regions);
  const overview=node(map,"g",{transform:"translate(500 302) scale(2.73)"});
  node(overview,"path",{d:all.map(r=>r.d).join(""),"fill-rule":"evenodd",fill:"#514b42"});
  node(overview,"path",{d:edges.countries.join(""),stroke:"#98866c","stroke-width":.29,fill:"none"});
  node(overview,"path",{d:edges.coast.join(""),stroke:"#cfb589","stroke-width":.41,fill:"none"});
  let selected;
  const pins={};
  function choose(id){
    const start=openingFor(id);
    selected=start.id;
    const state=createCampaign(world,selected);
    const region=world.regions[selected],here=occupantMap(state);
    get("origin-name").textContent=region.name;
    get("origin-theme").textContent=(selected==="PRT1"?"추천 / ":"")+start.theme;
    get("origin-path").textContent=start.path;
    for(const [n,p] of Object.entries(pins)){
      p.button.setAttribute("aria-pressed",String(n===selected));
      p.stem.setAttribute("stroke",n===selected?"#f7d893":"#aa9a7d");
      p.dot.setAttribute("fill",n===selected?"#f7d893":"#cdb489");
    }
    const nearby=region.land.filter(n=>state.graves[n]||state.owners[n]===HUMAN);
    const ids=[id,...nearby],points=ids.map(n=>world.regions[n].at);
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
    const x=(Math.max(...xs)+Math.min(...xs))/2,y=(Math.max(...ys)+Math.min(...ys))/2;
    const k=Math.min(38,253/Math.max(.1,Math.max(...xs)-Math.min(...xs)),88/Math.max(.1,Math.max(...ys)-Math.min(...ys)));
    const project=n=>{
      const [u,v]=world.regions[n].at;
      return [160+(u-x)*k,69+(v-y)*k];
    };
    mini.replaceChildren();
    const land=node(mini,"g",{transform:"translate("+(160-x*k)+" "+(69-y*k)+") scale("+k+")"});
    for(const [n,d] of Object.entries(world.regions)){
      const [u,v]=project(n);
      if(!ids.includes(n)&&(Math.abs(u-160)>210+14*k||Math.abs(v-69)>120+14*k))continue;
      node(land,"path",{d:d.d,fill:soil(state.owners[n]),stroke:"#aa9c80","stroke-width":1,"vector-effect":"non-scaling-stroke","fill-rule":"evenodd"});
    }
    for(const lines of [edges.countries,edges.coast])node(land,"path",{d:lines.join(""),"vector-effect":"non-scaling-stroke","stroke-width":1.7,fill:"none",stroke:"#dbc090"});
    const names=[];
    for(const n of nearby){
      const [u,v]=project(n),r=world.regions[n];
      if(Math.hypot(u-project(id)[0],v-project(id)[1])<21)continue;
      const grave=state.graves[n]&&!here[n],capital=world.countries[r.country].seat===n;
      if(!grave&&!capital&&!here[n])continue;
      node(mini,"use",{href:grave?"#ink-grave":capital?"#ink-tower":"#ink-human",transform:"translate("+u+" "+v+") scale(.57)"});
      names.push(r.name+(grave?" 묘지":capital?" 거점":" 주둔군"));
    }
    const [u,v]=project(id);
    node(mini,"use",{href:"#ink-west",transform:"translate("+(u-14)+" "+v+") scale(.71)"});
    node(mini,"use",{href:"#ink-mage",transform:"translate("+(u+14)+" "+(v-4)+") scale(.72)"});
    mini.setAttribute("aria-label",region.name+" 주술사와 첫 무리 - "+names.join(" / "));
  }
  // Labels are fanned out for a thumb-sized hit area. Dots retain actual coordinates.
  const callouts={PRT1:[355,121],ESP5:[548,230],SWE1:[544,65],CHN1:[817,173],RHO1:[567,394],USA3:[186,224]};
  for(const {id} of OPENINGS){
    const r=world.regions[id],[x,y]=callouts[id],[lon,lat]=r.at;
    const cx=500+lon*2.73,cy=302+lat*2.73;
    const stem=node(map,"path",{d:"M"+cx+" "+cy+"L"+x+" "+y,"stroke-width":1.5,"vector-effect":"non-scaling-stroke"});
    const dot=node(map,"circle",{cx,cy,r:5.6,stroke:"#191815","stroke-width":2});
    const button=document.createElement("button");
    button.type="button";button.className="origin-pin";button.dataset.origin=id;
    button.style.left=x/10+"%";button.style.top=y/5.3+"%";
    button.setAttribute("aria-label",r.name+" 묘지");
    const glyph=node(button,"svg",{viewBox:"-30 -27 60 54","aria-hidden":"true"});
    node(glyph,"use",{href:"#ink-grave"});
    const label=document.createElement("span");label.textContent=r.name;button.append(label);
    button.addEventListener("click",()=>choose(id));board.append(button);
    pins[id]={button,stem,dot};
  }
  const compact={...callouts,PRT1:[357,129],SWE1:[562,64],ESP5:[539,235]};
  const wide={PRT1:[408,143],ESP5:[584,187],SWE1:[543,45],CHN1:[789,180],RHO1:[577,360],USA3:[232,212]};
  const layout=()=>{
    const set=board.clientWidth<500?compact:wide;
    for(const [id,{dot,stem,button}] of Object.entries(pins)){
      const [x,y]=set[id];
      button.style.left=x/10+"%";button.style.top=y/5.3+"%";
      stem.setAttribute("d","M"+dot.getAttribute("cx")+" "+dot.getAttribute("cy")+"L"+x+" "+y);
    }
  };
  new ResizeObserver(layout).observe(board);
  return {choose,current:()=>selected};
}
