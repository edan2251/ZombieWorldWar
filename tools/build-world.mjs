// Regenerate the playable 1939 district map from Natural Earth's public-domain modern countries and rivers.
// node tools/build-world.mjs [countries.geojson rivers110.geojson rivers50.geojson], then node tools/build-seas.mjs
// Polities, colonies and city sites are listed in tools/world-1939.mjs. Every district is one city: a modern
// country is divided between the sites standing in it (nearest site wins), and a district's pieces from several
// modern countries are merged. Shared edges decide land adjacency; edges between polities are national borders.
import {readFile,writeFile} from "node:fs/promises";
import {POLITIES,RINGS,CAMPS,WARS} from "./world-1939.mjs";

const project=([lon,lat])=>[lon,-lat*1.28];
const snap=n=>+n.toFixed(3)||0;
const sp=p=>[snap(p[0]),snap(p[1])];
const key=p=>p[0]+","+p[1];
const dist2=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2;
const signed=ring=>ring.reduce((s,a,i)=>{const b=ring[(i+1)%ring.length];return s+a[0]*b[1]-a[1]*b[0];},0)/2;
function contains(ring,[x,y]){
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j];
    if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }
  return inside;
}
function segDist(p,a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1],l=dx*dx+dy*dy,t=l?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/l)):0;
  return dist2(p,[a[0]+t*dx,a[1]+t*dy]);
}
function clean(ring){
  const out=[];
  for(const p of ring.map(sp))if(!out.length||key(out.at(-1))!==key(p))out.push(p);
  while(out.length>1&&key(out[0])===key(out.at(-1)))out.pop();
  return out;
}
// Keep the side of the bisector nearer to site a (Sutherland–Hodgman); orientation is preserved.
function clip(ring,a,b){
  const mid=a.map((n,i)=>(n+b[i])/2),dx=b[0]-a[0],dy=b[1]-a[1];
  const side=p=>(p[0]-mid[0])*dx+(p[1]-mid[1])*dy;
  const out=[];let prev=ring.at(-1),before=side(prev);
  for(const p of ring){
    const after=side(p);
    if((before<=0)!==(after<=0)){const t=before/(before-after);out.push(prev.map((n,i)=>n+(p[i]-n)*t));}
    if(after<=0)out.push(p);
    prev=p;before=after;
  }
  return out;
}
function interior(ring,aim){
  if(contains(ring,aim))return aim;
  const xs=ring.map(p=>p[0]),ys=ring.map(p=>p[1]);
  const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
  let best=ring[0],score=Infinity;
  for(let i=0;i<24;i++)for(let j=0;j<24;j++){
    const p=[l+(i+.5)*(r-l)/24,t+(j+.5)*(b-t)/24];
    if(contains(ring,p)&&dist2(p,aim)<score){best=p;score=dist2(p,aim);}
  }
  return best;
}

function buildWorld(boundaries,waterways,localWater){
  // Modern countries as polygons: outer rings counter-clockwise (positive area), holes clockwise.
  const modern={};
  for(const f of boundaries.features){
    const code=f.properties.ADM0_A3;
    if(["ATA","ATF"].includes(code))continue;
    const polys=f.geometry.type==="Polygon"?[f.geometry.coordinates]:f.geometry.coordinates;
    modern[code]=polys.map(poly=>poly.map((r,i)=>{
      const ring=clean(r.map(project));
      return (signed(ring)>0)===(i===0)?ring:ring.reverse();
    })).filter(poly=>poly[0].length>=3).map(poly=>poly.filter(r=>r.length>=3));
  }
  for(const [code,[from,lon,lat]] of Object.entries(RINGS)){
    const p=project([lon,lat]),i=modern[from].findIndex(poly=>contains(poly[0],p));
    if(i<0)throw Error("No ring of "+from+" at "+lon+" "+lat);
    modern[code]=modern[from].splice(i,1);
  }
  const inside=(code,p)=>modern[code].some(poly=>contains(poly[0],p)&&!poly.slice(1).some(h=>contains(h,p)));
  function codeAt(p){
    const hit=Object.keys(modern).find(code=>inside(code,p));
    if(hit)return hit;
    let best=null,score=Infinity;
    for(const [code,polys] of Object.entries(modern))for(const poly of polys){
      const r=poly[0];for(let i=0;i<r.length;i++){const d=segDist(p,r[i],r[(i+1)%r.length]);if(d<score){score=d;best=code;}}
    }
    return best;
  }

  const countries={},sites=[];
  for(const line of POLITIES.trim().split("\n")){
    const [code,name,camp,power,...list]=line.split("|");
    countries[code]={name,seat:code+"0",camp:camp||null,...(power?{power}:{})};
    list.forEach((text,i)=>{
      const parts=text.trim().split(/\s+/),tag=c=>parts.filter(w=>w[0]===c).map(w=>w.slice(1));
      const words=parts.filter(w=>!"+@".includes(w[0])),lat=+words.pop(),lon=+words.pop(),p=project([lon,lat]);
      sites.push({id:code+i,polity:code,name:words.join(" "),p,claims:[...new Set([tag("@")[0]||codeAt(p),...tag("+")])]});
    });
  }
  for(const c of Object.values(countries))if(!c.camp)c.camp=countries[c.power].camp;
  const claimants={};
  for(const s of sites)for(const code of s.claims){if(!modern[code])throw Error(s.name+" claims unknown "+code);(claimants[code]??=[]).push(s);}
  const unclaimed=Object.keys(modern).filter(code=>!claimants[code]);
  if(unclaimed.length)throw Error("Modern countries without a 1939 site: "+unclaimed.join(" "));

  // Divide each modern country between its sites.
  const pieces=new Map(sites.map(s=>[s.id,[]]));
  for(const [code,list] of Object.entries(claimants))for(const poly of modern[code])for(const s of list){
    const cut=ring=>{let r=ring;for(const o of list)if(o!==s&&r.length>=3)r=clip(r,s.p,o.p);return r;};
    const outer=cut(poly[0]);
    if(outer.length<3||Math.abs(signed(outer))<1e-6)continue;
    pieces.get(s.id).push(outer);
    for(const hole of poly.slice(1)){const h=cut(hole);if(h.length>=3&&Math.abs(signed(h))>1e-6)pieces.get(s.id).push(h);}
  }
  for(const s of sites)if(!pieces.get(s.id).some(r=>signed(r)>0))throw Error("Empty district "+s.id+" "+s.name);
  // Weld vertices that two clippings computed a hair apart, then snap them.
  const welded=new Map(),W=.01,TOL=.003**2;
  function weld(p){
    const cx=Math.floor(p[0]/W),cy=Math.floor(p[1]/W);
    for(let x=cx-1;x<=cx+1;x++)for(let y=cy-1;y<=cy+1;y++)for(const q of welded.get(x+":"+y)||[])if(dist2(p,q)<=TOL)return q;
    const q=sp(p);(welded.get(cx+":"+cy)||welded.set(cx+":"+cy,[]).get(cx+":"+cy)).push(q);return q;
  }
  for(const [id,rings] of pieces)pieces.set(id,rings.map(r=>clean(r.map(weld))).filter(r=>r.length>=3));

  // Edges, split wherever another ring's vertex lies on them, so neighbouring pieces share identical edges.
  const verts=new Map(),grid=new Map(),G=.5,cell=(x,y)=>Math.floor(x/G)+":"+Math.floor(y/G);
  for(const rings of pieces.values())for(const r of rings)for(const p of r)if(!verts.has(key(p))){
    verts.set(key(p),p);const c=cell(...p);(grid.get(c)||grid.set(c,[]).get(c)).push(p);
  }
  function split(a,b){
    const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy),found=[];
    const x0=Math.floor((Math.min(a[0],b[0])-.01)/G),x1=Math.floor((Math.max(a[0],b[0])+.01)/G);
    const y0=Math.floor((Math.min(a[1],b[1])-.01)/G),y1=Math.floor((Math.max(a[1],b[1])+.01)/G);
    for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)for(const p of grid.get(x+":"+y)||[]){
      const t=((p[0]-a[0])*dx+(p[1]-a[1])*dy)/len;
      if(t<=.0015||t>=len-.0015)continue;
      if(Math.abs(dx*(p[1]-a[1])-dy*(p[0]-a[0]))/len<=.0012)found.push([t,p]);
    }
    return [a,...found.sort((m,n)=>m[0]-n[0]).map(f=>f[1]),b];
  }
  const directed=new Map(),undirected=new Map();
  for(const s of sites){
    const counts=new Map(),order=[];
    for(const r of pieces.get(s.id))for(let i=0;i<r.length;i++){
      const pts=split(r[i],r[(i+1)%r.length]);
      for(let j=0;j+1<pts.length;j++){
        const u=key(pts[j]),v=key(pts[j+1]);if(u===v)continue;
        const back=v+">"+u;
        if(counts.get(back)>0){counts.set(back,counts.get(back)-1);continue;}
        counts.set(u+">"+v,(counts.get(u+">"+v)||0)+1);order.push([u,v]);
      }
    }
    const edges=[];
    for(const [u,v] of order){const k=u+">"+v;if(counts.get(k)>0){counts.set(k,counts.get(k)-1);edges.push([u,v]);}}
    directed.set(s.id,edges);
    for(const [u,v] of edges){const k=u<v?u+"|"+v:v+"|"+u;(undirected.get(k)||undirected.set(k,[]).get(k)).push(s.id);}
  }
  const point=k=>verts.get(k);
  const path=pts=>"M"+pts.map(key).join("L");
  const regions={},byId=Object.fromEntries(sites.map(s=>[s.id,s]));
  for(const s of sites){
    const next=new Map();
    for(const [u,v] of directed.get(s.id))(next.get(u)||next.set(u,[]).get(u)).push(v);
    let d="";const rings=[];
    while(next.size){
      const [start]=next.keys(),loop=[];let at=start;
      while(next.has(at)){const list=next.get(at),v=list.pop();if(!list.length)next.delete(at);loop.push(point(at));at=v;}
      if(loop.length>=3){d+=path(loop)+"Z";rings.push(loop);}
    }
    const outers=rings.filter(r=>signed(r)>0);
    const main=outers.find(r=>contains(r,s.p))||outers.sort((a,b)=>signed(b)-signed(a))[0];
    regions[s.id]={name:s.name,country:s.polity,at:sp(interior(main,s.p)),d,land:[],sea:[]};
  }
  // Land links between districts that share an edge; national borders and coasts as polylines.
  const links=new Set(),border=new Map();
  const addBorder=(u,v)=>{for(const [a,b] of [[u,v],[v,u]])(border.get(a)||border.set(a,[]).get(a)).push(b);};
  for(const [k,ids] of undirected){
    const owners=[...new Set(ids)];
    if(owners.length>1)for(let i=0;i<owners.length;i++)for(let j=i+1;j<owners.length;j++)links.add([owners[i],owners[j]].sort().join("/"));
    if(owners.length===1||new Set(owners.map(id=>byId[id].polity)).size>1)addBorder(...k.split("|"));
  }
  for(const k of links){const [a,b]=k.split("/");regions[a].land.push(b);regions[b].land.push(a);}
  for(const r of Object.values(regions))r.land.sort();
  let borders="";const walked=new Set(),ek=(u,v)=>u<v?u+"|"+v:v+"|"+u;
  const walk=(start,first)=>{
    const line=[point(start)];let prev=start,at=first;walked.add(ek(start,first));
    for(;;){
      line.push(point(at));
      const nextOne=(border.get(at).length===2)&&border.get(at).find(n=>!walked.has(ek(at,n)));
      if(!nextOne)break;
      walked.add(ek(at,nextOne));prev=at;at=nextOne;
    }
    borders+=path(line);
  };
  for(const [v,list] of border)if(list.length!==2)for(const n of list)if(!walked.has(ek(v,n)))walk(v,n);
  for(const [v,list] of border)for(const n of list)if(!walked.has(ek(v,n)))walk(v,n);

  const local=localWater.features.filter(f=>/^(douro|duero|tagus|tajo|tejo|ebro)$/i.test(f.properties.name)||/^(douro|duero|tagus|tajo|tejo|ebro)$/i.test(f.properties.name_en));
  const rivers=[...waterways.features,...local].flatMap(f=>f.geometry.type==="MultiLineString"?f.geometry.coordinates:[f.geometry.coordinates]).map(line=>"M"+line.map(project).map(sp).map(key).join("L"));
  return {version:1,year:1939,camps:CAMPS,wars:WARS,countries,regions,borders,rivers};
}

const names=["ne_110m_admin_0_countries","ne_110m_rivers_lake_centerlines","ne_50m_rivers_lake_centerlines"];
const sources=await Promise.all(names.map(async(name,i)=>{
  if(process.argv[i+2])return JSON.parse(await readFile(process.argv[i+2],"utf8"));
  const r=await fetch("https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/"+name+".geojson");
  if(!r.ok)throw Error(name+" HTTP "+r.status);return r.json();
}));
const world=buildWorld(...sources);
await writeFile(new URL("../campaign-map.json",import.meta.url),JSON.stringify(world)+"\n");
console.log(Object.keys(world.countries).length+" polities, "+Object.keys(world.regions).length+" districts");
