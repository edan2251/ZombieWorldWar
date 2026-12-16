// Flat paper silhouettes. Only windows, eyes and the edge facing the light use bright accents.
const figures=`
<g id="ink-shade"><path d="M-22 17L-12 13L17 14L24 18L-7 20Z" fill="#101314" opacity=".65"/></g>
<g id="ink-skull" fill="#d8c69f"><path d="M-8 1V-5L-4-9H4L8-5V1L4 3V7H-4V3Z"/><path d="M-6-3H-1V1H-5ZM6-3H1V1H5Z" fill="#181919"/></g>
<g id="ink-walker" stroke-linejoin="round">
  <path d="M-13-13L-16-17L-13-22L-8-23L-5-20L-5-17L-1-18L7-14L12-7L9 0L6 3L11 12L15 18L9 18L6 12L0 6L-3 9L-4 18L-11 18L-8 15L-9 7L-4 0L-6-9L-9-2L-11 8L-14 4L-13-4L-8-13L-11-12Z" fill="#151814" stroke="#b4af83" stroke-width="1"/>
  <path d="M-15-17L-13-22L-8-23L-5-20L-10-20ZM-5-17L-1-18L7-14L11-8L4-12L0-11L-3-15ZM6 3L11 12L5 7L2 3Z" fill="#8d8867"/>
  <path d="M3-11L3-3L-1 4L-2 10L-5 5L-3-4L-3-12Z" fill="#37392b"/>
  <path d="M-13-17L-10-17L-12-15" fill="#eed87f"/>
</g>
<g id="ink-west">
  <use href="#ink-shade"/>
  <use href="#ink-walker" transform="translate(-10 4) scale(.72)"/>
  <use href="#ink-walker" transform="translate(10 -1) scale(.99)"/>
</g>
<g id="ink-north"><use href="#ink-west"/></g>
<g id="ink-fallen"><use href="#ink-west"/></g>
<g id="ink-mage" stroke-linejoin="round">
  <use href="#ink-shade"/>
  <path d="M-15 17L-15-13L-19-17L-18-22L-13-26L-8-23L-8-18L-11-15L-15-13" fill="none" stroke="#221e1c" stroke-width="3.3"/>
  <path d="M-15 17L-15-13L-19-17L-18-22L-13-26L-8-23L-8-18L-11-15L-15-13" fill="none" stroke="#d4b988" stroke-width="1.35"/>
  <path d="M-5-9L-3-19L5-24L11-20L13-9L19-4L19 4L23 17L13 14L12 18L-9 18L-5 1L-12 6L-17-6L-15-9L-9-5Z" stroke="#dbc49d" stroke-width="1.1" fill="#151619"/>
  <path d="M-4-13L-3-19L5-24L11-20L13-9L9-13L5-20L0-18ZM11-10L19-4L19 4L23 17L13 14L14 9L8-5L1-1Z" fill="#756657"/>
  <path d="M-4-10L1-5L9-11L6-3L0 1ZM-5 15L3 0L3 13ZM-15-8L-10-5L-6-6L-10-1Z" fill="#4d4742"/>
  <path d="M2-21L5-24L10-20ZM13-9L19-4L12-6ZM-16-7L-15-9L-12-6Z" fill="#ecd6a8"/>
  <path d="M-3-12L0-11L-2-10ZM2-11L5-12L3-10Z" fill="#ffac42"/>
  <path d="M-14-17L-16-19L-13-23L-11-20Z" fill="#ebb653"/>
</g>
<g id="ink-soldier" stroke-linejoin="round">
  <path d="M-8-13L-10-15L-8-20L-2-22L5-19L7-16L5-14L5-10L10-8L11 4L7 6L10 17L4 17L0 8L-4 16L-11 17L-8 10L-6 4L-11 2L-12-6L-7-10Z" fill="#18191b" stroke="#bfa989" stroke-width="1"/>
  <path d="M-11-15L-9-20L-2-22L5-19L7-15L-1-16Z" fill="#96846c"/>
  <path d="M-7-9L0-7L6-10L9 2L4 3L3-4L-2 5L-7 4L-5-3L-11-1Z" fill="#585353"/>
  <path d="M-7-14L0-14L-4-10Z" fill="#eece94"/><path d="M-4-6L-1-5L-6 4H-8Z" fill="#ae7550"/>
</g>
<g id="ink-human"><use href="#ink-shade"/><use href="#ink-soldier"/></g>
<g id="ink-militia"><use href="#ink-human"/><path d="M-10-16L-6-22L5-21L8-16Z" fill="#a0674f"/></g>
<g id="ink-search"><use href="#ink-human"/><path d="M-12-15H1V-10H-12Z" fill="#15171a"/><path d="M-11-14H-8V-11H-11ZM-5-14H-2V-11H-5Z" fill="#b2cec7"/></g>
<g id="ink-navy">
  <path d="M-22 3L-10 4L-9-4H-4V-11H0V-6H5V-2H14L16 1L22 0L16 10L-16 10Z" fill="#14191b" stroke="#beaa8b" stroke-width="1.3"/>
  <path d="M-3-10V-19H8L5-16L8-13H-3" fill="#b35e46"/><path d="M-8-1H-4M1-1H4" stroke="#faab4e" stroke-width="2"/>
  <path d="M-23 12H13M-7 16H19" stroke="#669294" stroke-width="1.5"/>
</g>
<g id="ink-sub">
  <path d="M-22 4L-14-1L-5-2V-8H2V-2L14-1L21-4L18 3L22 9L15 7L2 11L-17 9Z" stroke="#bbab91" fill="#171d20" stroke-width="1.45"/>
  <path d="M-2-8V-14H-7M-19 13H12" stroke="#9ebeb5" stroke-width="2" fill="none"/>
  <path d="M-11 2H4" stroke="#e69a51" stroke-dasharray="2 3" stroke-width="2"/>
</g>
<g id="ink-bridge"><path d="M-22 9L-9-4L8-5L21 9V14L6 0H-7L-19 14Z" fill="#141817" stroke="#c1b477" stroke-width="1.6"/><use href="#ink-skull" transform="translate(0 -6)"/></g>
<g id="ink-grave">
  <path d="M-26 12L-16 6L17 7L26 12Z" fill="#191b17"/>
  <path d="M-18 10L-21-3L-18-7L-12-5L-11 9M-9 11L-5-15L1-19L8-16L5 10M7 10L12-4L17-6L21-3L16 10" stroke="#191a18" stroke-width="1.8" fill="#928875"/>
  <path d="M-21-3L-18-7L-12-5L-17-3L-16 10ZM-9 11L-5-15L1-19L8-16L-2-13ZM12-4L17-6L21-3L14-2L9 10Z" fill="#e1cda2"/>
  <path d="M1-11L0-1M-2-8L5-8" stroke="#303029" stroke-width="2"/>
  <path d="M-19 13L-22 7L-16 10L-9 8L-5 12L-4 6L0 10L13 8L20 11L24 6L22 13Z" fill="#232421"/>
</g>
<g id="ink-town" fill="#17191a">
  <path d="M-26 8L-20 5V-1L-16-4L-11-2V-6L-7-10L-2-7V-16L1-21L4-16V-4L10-8L16-5V0L20-2L22 1V6L28 9Z"/>
  <path d="M-11-6L-7-10L-2-7L-7-8ZM-2-16L1-21L4-16ZM4-4L10-8L16-5L10-6Z" fill="#655e52"/>
  <path d="M-8-3h2v4h-2zM8 0h2v4H8zM0-14h2v3H0z" fill="var(--flame,#d58a46)"/>
</g>
<g id="ink-tower">
  <path d="M-23 11L-21-4L-15-9L-9-6V-17H-5V-14H-1V-17H4V-14H8V-17H12V0L17-5L22-1V11Z" fill="#151719" stroke="#7b705d" stroke-width=".9"/>
  <path d="M-15-4H-9V10H-15ZM0-12H8V10H0Z" fill="#343032"/>
  <path d="M2-17V-33" stroke="#181819" stroke-width="1.8"/><path d="M3-33L13-30L20-31L17-23L9-23L3-26Z" fill="#ad4c36" stroke="#211f1e" stroke-width=".8"/>
  <path d="M-14-2h2v4h-2zM2-9h3v5H2zM15 1h2v4h-2z" fill="var(--flame,#f09343)"/>
  <path d="M-29 11L-18 6L5 10L16 6L28 11Z" fill="#101415"/>
</g>
`;


// Map paths use absolute M/L/Z contours. Deduplicate both traversal directions
// before stroking. Fill and border are independent so neither neighbour paints over the other.
export function borderNetwork(areas){
  const edges=new Map();
  for(const {d,country} of Object.values(areas))for(const ring of d.split("M").slice(1)){
    const points=ring.replace(/Z$/,"").split("L");
    let last=points.at(-1);
    for(const point of points){
      if(last!==point){
        const key=last<point?last+"L"+point:point+"L"+last;
        const edge=edges.get(key);
        if(!edge)edges.set(key,{country});
        else{edge.shared=true;edge.foreign=edge.country!==country;}
      }
      last=point;
    }
  }
  const coast=[],inside=[],countries=[],districts=[];
  for(const [line,e] of edges){
    if(!e.shared){coast.push("M"+line);continue;}
    inside.push("M"+line);
    (e.foreign?countries:districts).push("M"+line);
  }
  return {coast,inside,countries,districts};
}

export function illustrate(view,svg){
  const {world,borders}=view;
  view.defs.insertAdjacentHTML("beforeend",figures);
  const paths=borderNetwork(world.regions);
  // Group short strokes into local tiles so distant coastlines can be culled.
  function stroke(lines,layer,cls){
    const grid=new Map();
    for(const d of lines){
      const [x,y]=d.slice(1).split("L",1)[0].split(",").map(Number);
      const tile=Math.floor(x/9)+","+Math.floor(y/9);
      grid.set(tile,(grid.get(tile)||"")+d);
    }
    for(const d of grid.values())svg(layer,"path",{d,class:cls});
  }
  stroke(paths.districts,borders,"district-seam");
  stroke(paths.countries,borders,"country-seam");
  stroke(paths.coast,borders,"coast-seam");
  // Walkable straits are short, unheaded strings between the actual shores.
  // They live below the order and unit layers and never receive a pointer event.
  view.straits=[];
  for(const {a,b,ends:[p,q]} of world.straits||[]){
    const d="M"+p+"L"+q;
    const g=svg(borders,"g",{class:"walk-strait","data-between":a+" "+b});
    svg(g,"path",{class:"walk-ties",d});
    svg(g,"path",{class:"walk-end",d:"M"+p+"l.0001,0M"+q+"l.0001,0"});
    view.straits.push({g,a,b});
  }
  // Sea contours are generated from the same shared vertices as the sea polygons.
  stroke(borderNetwork(world.seas).inside,view.seas,"field-sea-border");
}

// Each print scale has a fixed origin in world space. Cross-fade adjacent
// scales to keep the dots small, without sliding the ink under the terrain.
export const bounds={x:-180,y:-112,width:360,height:194.56};
export function printGrain(view,svg){
  const c=document.createElement("canvas");c.width=317;c.height=293;
  const g=c.getContext("2d");let state=1939;
  const random=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
  for(let i=0;i<26000;i++){
    g.fillStyle=random()<.55?"#0b0806":"#e1cba8";
    g.globalAlpha=.025+random()*.09;
    g.fillRect(random()*317,random()*293,random()*1.7+.65,random()*1.2+.8);
  }
  for(let i=0;i<185;i++){
    const x=random()*317,y=random()*293;
    g.fillStyle=random()<.6?"#161111":"#ccb69b";
    for(let j=0;j<12;j++){
      g.globalAlpha=random()*.085;
      g.fillRect(x+random()*9,y+random()*3,random()*4+.6,random()*1.35+.25);
    }
  }
  const src=c.toDataURL();
  document.getElementById("campaign").style.setProperty("--grain","url("+src+")");
  const paper=svg(view.land,"g",{id:"war-print","aria-hidden":"true","pointer-events":"none"});
  view.land.insertBefore(paper,view.borders);
  const tiles=new Map();
  return k=>{
    const z=Math.log2(k),low=Math.floor(z),t=z-low;
    for(const [index,node] of tiles)if(index!==low&&index!==low+1)node.setAttribute("display","none");
    for(const index of [low,low+1]){
      let node=tiles.get(index);
      if(!node){
        const id="ink-paper-"+index,width=c.width/2**index,height=c.height/2**index;
        const pattern=svg(view.defs,"pattern",{id,width,height,patternUnits:"userSpaceOnUse"});
        svg(pattern,"image",{href:src,width,height,preserveAspectRatio:"none"});
        node=svg(paper,"rect",{...bounds,fill:"url(#"+id+")"});
        tiles.set(index,node);
      }
      const blend=index===low?1-t:t;
      node.setAttribute("display",blend<.003?"none":"inline");
      node.setAttribute("opacity",(.60*Math.sqrt(blend)).toFixed(4));
    }
  };
}
