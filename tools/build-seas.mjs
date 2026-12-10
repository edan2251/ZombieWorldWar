// Divide the oceans into named sea zones and connect them to coastal districts.
// Run after tools/build-world.mjs: node tools/build-seas.mjs
// Water is rasterised on a 0.5° grid, each zone grows from a seed through water only (so a zone never
// reaches across land), and a district borders every zone its coastline faces.
// Narrow straits become land links: hordes walk across them without a bridge.
import {readFile,writeFile} from "node:fs/promises";

const STRAITS="JPN0/JPN2 ITA2/ITA3 AUS4/AUS5 NZL0/NZL1 NEI0/NEI1 NEI0/NEI2 NEI1/NEI2 NEI2/NEI3 NEI3/NEI4";
// name lon lat
const SEEDS=`북대서양 서부 -55 38|북대서양 동부 -30 45|이베리아 앞바다 -13 40|비스케이만 -5 45.5|켈트해 -8 50|북해 3 56|노르웨이해 3 67|바렌츠해 40 73|발트해 19 57
|덴마크 해협 -30 64|래브라도해 -54 58|배핀만 -65 73|허드슨만 -85 60|대서양 중부 -40 22|카나리아 앞바다 -18 28|카리브해 -75 15|멕시코만 -90 25
|대서양 적도 -25 3|기니만 2 0|남대서양 서부 -40 -30|남대서양 동부 0 -25|드레이크 해협 -65 -58|남빙양 서부 -20 -57
|지중해 서부 5 39|지중해 중부 17 35|아드리아해 15.5 43|에게해 25 38.5|지중해 동부 30 33.5|흑해 34 43.5|카스피해 51 42|홍해 38 20|페르시아만 51 27
|아라비아해 63 15|벵골만 88 15|모잠비크 해협 41 -18|인도양 서부 60 -12|인도양 중부 80 -8|인도양 남부 70 -40|인도양 동부 100 -20|남빙양 동부 110 -55
|안다만해 96 9|남중국해 114 13|동중국해 125 29|황해 123 36|동해 135 40|오호츠크해 150 55|필리핀해 132 18|자바해 112 -5|반다해 128 -6|아라푸라해 135 -10
|산호해 155 -18|태즈먼해 160 -38|북태평양 서부 160 35|알래스카만 -145 55|베링해 -178 58|북태평양 동부 -140 32|하와이 앞바다 -160 14
|동태평양 -105 12|페루 앞바다 -82 -15|남태평양 동부 -110 -30|남태평양 서부 -170 -22|카라해 75 75|동시베리아해 150 74|보퍼트해 -140 73|북극해 0 84`;
// Links the raster closes at 0.5°: Gibraltar, Bosporus and Dardanelles, Danish straits, Strait of Hormuz, Bab-el-Mandeb.
const LINKS=["이베리아 앞바다/지중해 서부","흑해/에게해","발트해/북해","페르시아만/아라비아해","홍해/아라비아해"];

const map=JSON.parse(await readFile(new URL("../campaign-map.json",import.meta.url),"utf8"));
const {regions}=map;
const project=([lon,lat])=>[lon,-lat*1.28];
const snap=n=>+n.toFixed(3);

// Land rings per district, with bounding boxes for quick rejection.
const rings=[];
for(const [id,r] of Object.entries(regions))for(const part of r.d.split("M").filter(Boolean)){
  const pts=[...part.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(m=>[+m[1],+m[2]]);
  const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);
  rings.push({id,pts,box:[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]});
}
function landAt([x,y]){
  const odd={};
  for(const {id,pts,box} of rings){
    if(x<box[0]||x>box[2]||y<box[1]||y>box[3])continue;
    let inside=false;
    for(let i=0,j=pts.length-1;i<pts.length;j=i++){
      const [xi,yi]=pts[i],[xj,yj]=pts[j];
      if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)inside=!inside;
    }
    if(inside)odd[id]=!odd[id];
  }
  return Object.keys(odd).find(id=>odd[id])||null;
}

const DX=.5,DY=.64,X0=-180,Y0=-112,W=720,H=Math.ceil((82-Y0)/DY);
const center=(c,r)=>[X0+(c+.5)*DX,Y0+(r+.5)*DY];
const cellOf=([x,y])=>[Math.floor((x-X0)/DX),Math.floor((y-Y0)/DY)];
const water=new Uint8Array(W*H);
for(let r=0;r<H;r++)for(let c=0;c<W;c++)water[r*W+c]=landAt(center(c,r))?0:1;

const seeds=SEEDS.split("|").map(s=>s.trim()).filter(Boolean).map((s,i)=>{
  const parts=s.split(" "),lat=+parts.pop(),lon=+parts.pop();
  return {id:"SEA"+String(i).padStart(2,"0"),name:parts.join(" "),at:project([lon,lat]).map(snap)};
});
const byName=Object.fromEntries(seeds.map(z=>[z.name,z]));

// Grow zones through water (Dijkstra on an 8-neighbour grid that wraps east-west).
function grow(zone,passable,starts){
  const dist=new Float64Array(W*H).fill(Infinity),heap=[];
  const push=(d,i)=>{heap.push([d,i]);let k=heap.length-1;while(k){const p=(k-1)>>1;if(heap[p][0]<=heap[k][0])break;[heap[p],heap[k]]=[heap[k],heap[p]];k=p;}};
  const pop=()=>{const top=heap[0],last=heap.pop();if(heap.length){heap[0]=last;let k=0;for(;;){const l=2*k+1,r=l+1;let m=k;if(l<heap.length&&heap[l][0]<heap[m][0])m=l;if(r<heap.length&&heap[r][0]<heap[m][0])m=r;if(m===k)break;[heap[m],heap[k]]=[heap[k],heap[m]];k=m;}}return top;};
  for(const [i,z,d] of starts){dist[i]=d;zone[i]=z;push(d,i);}
  while(heap.length){
    const [d,i]=pop();if(d>dist[i])continue;
    const r=Math.floor(i/W),c=i%W;
    for(const [dc,dr] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
      const rr=r+dr;if(rr<0||rr>=H)continue;
      const j=rr*W+(c+dc+W)%W;if(!passable(j))continue;
      const nd=d+Math.hypot(dc*DX,dr*DY);
      if(nd<dist[j]){dist[j]=nd;zone[j]=zone[i];push(nd,j);}
    }
  }
}
const zone=new Int16Array(W*H).fill(-1);
grow(zone,j=>water[j],seeds.map((z,k)=>{
  const [c,r]=cellOf(z.at),i=r*W+c;
  if(!water[i])throw Error("Seed on land: "+z.name);
  return [i,k,0];
}));
// Painted zones also cover nearby land so the drawn sea reaches the coast under the land layer.
const paint=Int16Array.from(zone);
grow(paint,()=>true,[...zone.keys()].filter(i=>zone[i]>=0).map(i=>[i,zone[i],0]));

// Smooth outlines. Diagonal pinches are removed so each zone meets a grid corner in one arc; the boundary
// between zones is split into chains at junctions, and each chain is smoothed once (edge midpoints,
// Douglas-Peucker, Chaikin) so neighbouring zones still share exactly the same curve.
for(let changed=true;changed;){
  changed=false;
  for(let r=0;r+1<H;r++)for(let c=0;c+1<W;c++){
    const i=r*W+c,a=paint[i],b=paint[i+1],d=paint[i+W],e=paint[i+W+1];
    if(a===e&&b!==a&&d!==a){paint[i+1]=a;changed=true;}
    else if(b===d&&a!==b&&e!==b){paint[i]=b;changed=true;}
  }
}
const vid=(c,r)=>r*(W+1)+c,vxy=v=>[v%(W+1),Math.floor(v/(W+1))];
const zoneAt=(c,r)=>c<0||c>=W||r<0||r>=H?-2:paint[r*W+c];
// owner.get(u+">"+v) is the zone whose outline runs u→v (cell kept on the same side throughout).
const owner=new Map(),links=new Map();
function boundary(u,v,z){
  owner.set(u+">"+v,z);
  for(const [a,b] of [[u,v],[v,u]]){const l=links.get(a)||links.set(a,new Set()).get(a);l.add(b);}
}
for(let r=-1;r<=H;r++)for(let c=-1;c<=W;c++){
  const z=zoneAt(c,r);if(z===-2)continue;
  if(zoneAt(c,r-1)!==z)boundary(vid(c,r),vid(c+1,r),z);
  if(zoneAt(c+1,r)!==z)boundary(vid(c+1,r),vid(c+1,r+1),z);
  if(zoneAt(c,r+1)!==z)boundary(vid(c+1,r+1),vid(c,r+1),z);
  if(zoneAt(c-1,r)!==z)boundary(vid(c,r+1),vid(c,r),z);
}
const used=new Set(),chains=[],ekey=(u,v)=>u<v?u+"-"+v:v+"-"+u;
function walk(start,first){
  const path=[start,first];used.add(ekey(start,first));
  while(links.get(path.at(-1)).size===2&&path.at(-1)!==start){
    const at=path.at(-1),next=[...links.get(at)].find(n=>!used.has(ekey(at,n)));
    if(next===undefined)break;
    used.add(ekey(at,next));path.push(next);
  }
  chains.push(path);
}
for(const [v,l] of links)if(l.size!==2)for(const n of l)if(!used.has(ekey(v,n)))walk(v,n);
for(const [v,l] of links)for(const n of l)if(!used.has(ekey(v,n)))walk(v,n);
function simplify(pts,eps){
  if(pts.length<3)return pts;
  const [a,b]=[pts[0],pts.at(-1)],dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
  let far=0,at=0;
  for(let i=1;i<pts.length-1;i++){
    const p=pts[i],d=len?Math.abs(dy*p[0]-dx*p[1]+b[0]*a[1]-b[1]*a[0])/len:Math.hypot(p[0]-a[0],p[1]-a[1]);
    if(d>far){far=d;at=i;}
  }
  return far>eps?simplify(pts.slice(0,at+1),eps).slice(0,-1).concat(simplify(pts.slice(at),eps)):[a,b];
}
function smooth(vertices){
  const xy=vertices.map(v=>{const [c,r]=vxy(v);return [X0+c*DX,Y0+r*DY];});
  let pts=[xy[0]];
  for(let i=1;i<xy.length;i++)pts.push([(xy[i-1][0]+xy[i][0])/2,(xy[i-1][1]+xy[i][1])/2]);
  pts.push(xy.at(-1));
  pts=simplify(pts,.3);
  for(let k=0;k<2;k++){
    const out=[pts[0]];
    for(let i=0;i+1<pts.length;i++){const [a,b]=[pts[i],pts[i+1]];out.push([a[0]*.75+b[0]*.25,a[1]*.75+b[1]*.25],[a[0]*.25+b[0]*.75,a[1]*.25+b[1]*.75]);}
    out.push(pts.at(-1));pts=out;
  }
  return pts.map(p=>p.map(n=>+n.toFixed(2)));
}
const pieces=chains.map(v=>({v,pts:smooth(v),fwd:owner.get(v[0]+">"+v[1])??-2,rev:owner.get(v[1]+">"+v[0])??-2}));
const pathOf=pts=>pts.map(p=>p.join(",")).join("L");
function outline(k){
  const starts=new Map();
  for(const p of pieces){
    if(p.fwd===k)starts.set(p.v[0],{from:p.v[0],to:p.v.at(-1),pts:p.pts});
    if(p.rev===k)starts.set(p.v.at(-1),{from:p.v.at(-1),to:p.v[0],pts:[...p.pts].reverse()});
  }
  let d="";
  while(starts.size){
    const [first]=starts.keys();let at=first,ring=[];
    do{const piece=starts.get(at);starts.delete(at);ring=ring.concat(ring.length?piece.pts.slice(1):piece.pts);at=piece.to;}while(at!==first&&starts.has(at));
    d+="M"+pathOf(ring)+"Z";
  }
  return d;
}
const borders=()=>pieces.filter(p=>p.fwd>=0&&p.rev>=0).map(p=>"M"+pathOf(p.pts)).join("");

// Sea-to-sea adjacency from touching water cells, plus the hand-listed straits.
const touch=new Map();
for(let r=0;r<H;r++)for(let c=0;c<W;c++){
  const i=r*W+c;if(zone[i]<0)continue;
  for(const j of [r*W+(c+1)%W,r+1<H?i+W:-1])if(j>=0&&zone[j]>=0&&zone[j]!==zone[i]){
    const k=[zone[i],zone[j]].sort((a,b)=>a-b).join("/");touch.set(k,(touch.get(k)||0)+1);
  }
}
const seaLinks=new Set([...touch].filter(([,n])=>n>=2).map(([k])=>k));
for(const pair of LINKS){const [a,b]=pair.split("/").map(n=>seeds.indexOf(byName[n]));seaLinks.add([a,b].sort((x,y)=>x-y).join("/"));}

// Coast: a district edge with land on one side only faces the zone of the water beside it.
const facing=new Map();
function zoneNear(p){
  const [c0,r0]=cellOf(p);
  for(let rad=0;rad<=3;rad++)for(let dr=-rad;dr<=rad;dr++)for(let dc=-rad;dc<=rad;dc++){
    if(Math.max(Math.abs(dr),Math.abs(dc))!==rad)continue;
    const r=r0+dr,c=(c0+dc+W)%W;if(r<0||r>=H)continue;
    const z=zone[r*W+c];if(z>=0&&water[r*W+c])return z;
  }
  return -1;
}
for(const {id,pts} of rings)for(let i=0;i<pts.length;i++){
  const a=pts[i],b=pts[(i+1)%pts.length],len=Math.hypot(b[0]-a[0],b[1]-a[1]);if(len<1e-6)continue;
  const m=[(a[0]+b[0])/2,(a[1]+b[1])/2],n=[-(b[1]-a[1])/len*.06,(b[0]-a[0])/len*.06];
  const sides=[[m[0]+n[0],m[1]+n[1]],[m[0]-n[0],m[1]-n[1]]],open=sides.filter(p=>!landAt(p));
  if(!open.length)continue;
  const z=zoneNear(open[0]);if(z<0)continue;
  const f=facing.get(id)||new Map();f.set(z,(f.get(z)||0)+len);facing.set(id,f);
}

for(const r of Object.values(regions)){r.sea=[];r.coast=[];}
for(const pair of STRAITS.split(" ")){
  const [a,b]=pair.split("/");
  if(!regions[a].land.includes(b))regions[a].land.push(b);
  if(!regions[b].land.includes(a))regions[b].land.push(a);
}
const seas={};
seeds.forEach((z,k)=>{seas[z.id]={name:z.name,at:z.at,d:outline(k),coast:[],sea:[]};});
for(const [id,f] of facing){
  const best=Math.max(...f.values());
  for(const [z,len] of f)if(len>=.4||len===best){regions[id].coast.push(seeds[z].id);seas[seeds[z].id].coast.push(id);}
}
for(const k of seaLinks){const [a,b]=k.split("/").map(n=>seeds[+n].id);seas[a].sea.push(b);seas[b].sea.push(a);}
for(const r of [...Object.values(regions),...Object.values(seas)])for(const list of ["land","coast","sea"])r[list]?.sort();

// Every district must be reachable from Porto by walking or along the sea zones.
const seen=new Set(["PRT1"]);
for(const id of seen){const r=regions[id]||seas[id];for(const n of [...(r.land||[]),...r.coast,...r.sea])seen.add(n);}
const lost=Object.keys(regions).filter(id=>!seen.has(id));
const idle=Object.entries(seas).filter(([,z])=>!z.coast.length||!z.sea.length).map(([,z])=>z.name);
map.seas=seas;map.seaBorders=borders();map.version=2;
await writeFile(new URL("../campaign-map.json",import.meta.url),JSON.stringify(map)+"\n");
console.log(Object.keys(seas).length+" sea zones, "+seaLinks.size+" sea links, "+Object.values(regions).filter(r=>r.coast.length).length+" coastal districts");
if(lost.length)console.log("unreachable:",lost.join(" "));
if(idle.length)console.log("zones without coast or neighbours:",idle.join(", "));
