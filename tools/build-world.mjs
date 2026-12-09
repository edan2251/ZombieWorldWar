// Regenerate the playable district graph from Natural Earth's public-domain country and river vectors.
// node tools/build-world.mjs [countries.geojson rivers110.geojson rivers50.geojson]
import {readFile,writeFile} from "node:fs/promises";
const sites={
  "PRT": "리스본 -9.13 38.72|포르투 -8.61 41.15|에보라 -7.91 38.57",
  "ESP": "마드리드 -3.7 40.42|갈리시아 -8.54 42.88|오비에도 -5.85 43.36|살라망카 -5.66 40.97|세비야 -5.99 37.38|사라고사 -0.88 41.65|발렌시아 -0.38 39.47|바르셀로나 2.17 41.38",
  "FRA": "파리 2.35 48.86|보르도 -0.57 44.84|브르타뉴 -2.76 48.18|리옹 4.84 45.76|마르세유 5.37 43.3|카옌 -52.33 4.9",
  "GBR": "런던 -0.12 51.51|맨체스터 -2.24 53.48|에든버러 -3.19 55.95|벨파스트 -5.93 54.6",
  "IRL": "더블린 -6.26 53.35|코크 -8.47 51.9",
  "ITA": "로마 12.5 41.9|밀라노 9.19 45.46|나폴리 14.25 40.85|팔레르모 13.36 38.12|사르데냐 9.06 40.05",
  "DEU": "베를린 13.4 52.52|함부르크 10 53.55|쾰른 6.95 50.94|뮌헨 11.58 48.14",
  "POL": "바르샤바 21.01 52.23|그단스크 18.63 54.35|크라쿠프 19.94 50.06",
  "UKR": "키이우 30.52 50.45|르비우 24.03 49.84|오데사 30.72 46.48|하르키우 36.23 49.99",
  "NOR": "오슬로 10.75 59.91|트론헤임 10.4 63.43|트롬쇠 18.96 69.65",
  "SWE": "스톡홀름 18.07 59.33|예테보리 11.97 57.71|우메오 20.26 63.83",
  "FIN": "헬싱키 24.94 60.17|오울루 25.47 65.01",
  "TUR": "앙카라 32.85 39.93|이스탄불 28.98 41.01|에르주룸 41.28 39.9",
  "GRC": "아테네 23.73 37.98|테살로니키 22.94 40.64",
  "MAR": "라바트 -6.83 34.02|탕헤르 -5.81 35.76|마라케시 -7.98 31.63",
  "DZA": "알제 3.06 36.75|오랑 -0.64 35.7|타만라세트 5.53 22.79",
  "EGY": "카이로 31.24 30.04|알렉산드리아 29.92 31.2|아스완 32.9 24.09",
  "ZAF": "프리토리아 28.19 -25.75|케이프타운 18.42 -33.92|더반 31.02 -29.86",
  "NGA": "아부자 7.49 9.06|라고스 3.38 6.52|카노 8.52 12",
  "COD": "킨샤사 15.27 -4.44|키상가니 25.2 0.52|루붐바시 27.48 -11.66",
  "USA": "워싱턴 -77.04 38.91|뉴욕 -74 40.71|시카고 -87.63 41.88|뉴올리언스 -90.07 29.95|덴버 -104.99 39.74|로스앤젤레스 -118.24 34.05|시애틀 -122.33 47.61|알래스카 -149.9 61.2|하와이 -155.5 19.7",
  "CAN": "오타와 -75.7 45.42|밴쿠버 -123.12 49.28|위니펙 -97.14 49.9|퀘벡 -71.21 46.81|옐로나이프 -114.37 62.45",
  "MEX": "멕시코시티 -99.13 19.43|몬테레이 -100.32 25.69|메리다 -89.59 20.97",
  "BRA": "브라질리아 -47.88 -15.79|마나우스 -60.02 -3.12|헤시피 -34.88 -8.05|상파울루 -46.63 -23.55|벨렝 -48.5 -1.45",
  "ARG": "부에노스아이레스 -58.38 -34.6|코르도바 -64.18 -31.42|파타고니아 -68.05 -45.86",
  "CHL": "산티아고 -70.67 -33.45|안토파가스타 -70.4 -23.65|발디비아 -73.25 -39.82",
  "COL": "보고타 -74.07 4.71|카르타헤나 -75.51 10.39",
  "PER": "리마 -77.04 -12.05|쿠스코 -71.97 -13.52",
  "RUS": "모스크바 37.62 55.75|상트페테르부르크 30.32 59.93|카잔 49.12 55.79|예카테린부르크 60.6 56.84|노보시비르스크 82.92 55.03|이르쿠츠크 104.28 52.29|야쿠츠크 129.73 62.03|블라디보스토크 131.89 43.12|페트로파블롭스크 158.65 53.04",
  "CHN": "베이징 116.4 39.9|상하이 121.47 31.23|광저우 113.26 23.13|청두 104.07 30.67|시안 108.94 34.34|우루무치 87.62 43.83|라싸 91.13 29.65|하얼빈 126.63 45.8",
  "KOR": "서울 126.98 37.56|부산 129.08 35.18|전주 127.15 35.82",
  "PRK": "평양 125.75 39.04|청진 129.78 41.78",
  "JPN": "도쿄 139.69 35.68|오사카 135.5 34.69|삿포로 141.35 43.06|후쿠오카 130.4 33.59",
  "IND": "뉴델리 77.21 28.61|뭄바이 72.88 19.08|첸나이 80.27 13.08|콜카타 88.36 22.57|구와하티 91.74 26.15",
  "IDN": "자카르타 106.85 -6.21|수마트라 101.45 0.51|보르네오 114.59 -3.32|술라웨시 119.43 -5.15|파푸아 138.95 -4.08",
  "AUS": "캔버라 149.13 -35.28|퍼스 115.86 -31.95|다윈 130.84 -12.46|브리즈번 153.03 -27.47|애들레이드 138.6 -34.93|태즈메이니아 147.33 -42.88",
  "NZL": "웰링턴 174.78 -41.29|크라이스트처치 172.64 -43.53",
  "KAZ": "아스타나 71.43 51.17|알마티 76.89 43.24|악퇴베 57.16 50.28",
  "IRN": "테헤란 51.39 35.69|시라즈 52.58 29.59|마슈하드 59.61 36.3",
  "SAU": "리야드 46.68 24.71|제다 39.17 21.54|담맘 50.1 26.42",
  "PAK": "이슬라마바드 73.05 33.69|카라치 67.01 24.86",
  "ISL": "레이캬비크 -21.94 64.15|아쿠레이리 -18.09 65.68",
  "CUB": "아바나 -82.37 23.11|산티아고데쿠바 -75.82 20.02",
  "MDG": "안타나나리보 47.51 -18.88|토아마시나 49.4 -18.15",
  "PHL": "마닐라 120.98 14.6|다바오 125.61 7.07",
  "TWN": "타이베이 121.56 25.03|타이난 120.21 23"
};
const voyages="PRT0/USA1 PRT1/IRL1 ESP4/MAR1 FRA2/GBR0 GBR1/IRL0 GBR2/ISL1 ISL0/GRL0 GRL0/CAN3 CAN1/JPN2 USA5/USA8 USA8/JPN0 USA8/AUS3 USA6/USA7 USA7/RUS8 USA3/CUB0 FRA4/DZA0 ITA0/ITA4 ITA2/ITA3 ITA3/TUN0 NOR0/DNK0 FIN0/EST0 KOR1/JPN3 JPN0/JPN2 JPN1/JPN3 CHN1/TWN0 PHL0/TWN1 IDN0/AUS2 IDN1/MYS0 IDN0/IDN1 IDN0/IDN2 IDN2/IDN3 IDN3/IDN4 AUS4/AUS5 AUS3/NZL0 NZL0/NZL1 BRA4/PRT0 ZAF1/AUS1 IRL0/GBR3 CAN3/FRA2";
const straits="JPN0/JPN2 ITA2/ITA3 AUS4/AUS5 NZL0/NZL1 IDN0/IDN1 IDN0/IDN2 IDN1/IDN2 IDN2/IDN3 IDN3/IDN4";

function buildWorld(boundaries, waterways, localWater, sites, voyages, straits) {
  const project = ([lon,lat]) => [lon,-lat*1.28];
  const snap = n => +n.toFixed(3);
  const coord = p => p.map(snap).join(",");
  const distance = (a,b) => (a[0]-b[0])**2+(a[1]-b[1])**2;
  const edge = (a,b) => [a,b].sort().join("/");
  const path = (points, close) => "M"+points.map(coord).join("L")+(close?"Z":"");
  function area(ring) {
    return Math.abs(ring.reduce((sum,a,i)=>{
      const b=ring[(i+1)%ring.length];
      return sum+a[0]*b[1]-a[1]*b[0];
    },0))/2;
  }
  function contains(ring,[x,y]) {
    let inside=false;
    for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
      const a=ring[i],b=ring[j];
      if((a[1]>y)!==(b[1]>y) && x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]) inside=!inside;
    }
    return inside;
  }
  function clip(ring,a,b) {
    const mid=a.map((n,i)=>(n+b[i])/2), dx=b[0]-a[0],dy=b[1]-a[1];
    const side=p=>(p[0]-mid[0])*dx+(p[1]-mid[1])*dy;
    const out=[];
    let prev=ring.at(-1),before=side(prev);
    for(const p of ring) {
      const after=side(p);
      if((before<=0)!==(after<=0)){
        const t=before/(before-after);
        out.push(prev.map((n,i)=>n+(p[i]-n)*t));
      }
      if(after<=0)out.push(p);
      prev=p;before=after;
    }
    return out;
  }
  function interior(ring,aim) {
    if(contains(ring,aim))return aim;
    const xs=ring.map(p=>p[0]),ys=ring.map(p=>p[1]);
    const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys);
    let best=ring[0],score=Infinity;
    for(let i=0;i<18;i++)for(let j=0;j<18;j++){
      const p=[l+(i+.5)*(r-l)/18,t+(j+.5)*(b-t)/18];
      if(contains(ring,p)&&distance(p,aim)<score){best=p;score=distance(p,aim);}
    }
    return best;
  }
  const regions={},countries={},land=new Set(),sea=new Set(),borders=new Map(),nationalEdges=new Map();
  for(const f of boundaries.features) {
    const {ADM0_A3:code,NAME_KO,NAME,LABEL_X,LABEL_Y}=f.properties;
    if(["ATA","ATF"].includes(code))continue;
    const name=NAME_KO||NAME, points=sites[code]?sites[code].split("|").map(s=>{
      const [label,x,y]=s.split(" ");return [label,project([+x,+y])];
    }):[[name,project([LABEL_X,LABEL_Y])]];
    const polygons=(f.geometry.type==="Polygon"?[f.geometry.coordinates]:f.geometry.coordinates).map(poly=>poly.map(r=>r.slice(0,-1).map(project)));
    const ids=points.map((_,i)=>code+i);
    countries[code]={name,seat:ids[0],outline:polygons.flat().map(ring=>path(ring,true)).join("")};
    for(const [i,[label,site]] of points.entries()) {
      const pieces=[];
      for(const poly of polygons)for(const ring of poly){
        let cut=ring;
        for(const [j,[,other]] of points.entries())if(i!==j&&cut.length)cut=clip(cut,site,other);
        if(cut.length>=3 && area(cut)>.000001)pieces.push(cut);
      }
      if(!pieces.length)throw Error("Empty district "+ids[i]);
      const main=pieces.find(r=>contains(r,site))||pieces.sort((a,b)=>area(b)-area(a))[0];
      regions[ids[i]]={name:label,country:code,at:interior(main,site).map(snap),d:pieces.map(r=>path(r,true)).join(""),land:[],sea:[]};
      for(const ring of pieces)for(let k=0;k<ring.length;k++){
        const a=ring[k],b=ring[(k+1)%ring.length];
        if(distance(a,b)<1e-10)continue;
        const key=edge(coord(a),coord(b)),old=borders.get(key);
        if(old&&old!==ids[i])land.add(edge(ids[i],old));else borders.set(key,ids[i]);
      }
    }
    // International boundaries can meet two differently clipped districts along one source segment.
    for(const poly of polygons)for(const ring of poly)for(let i=0;i<ring.length;i++){
      const a=ring[i],b=ring[(i+1)%ring.length],k=edge(coord(a),coord(b)),prev=nationalEdges.get(k);
      if(prev && prev!==ids)for(const t of [.25,.75]){
        const p=a.map((n,j)=>n+(b[j]-n)*t);
        const nearest=list=>list.reduce((best,id)=>distance(regions[id].at,p)<distance(regions[best].at,p)?id:best);
        const left=nearest(ids),right=nearest(prev);if(left!==right)land.add(edge(left,right));
      }else nationalEdges.set(k,ids);
    }
  }
  for(const route of straits.split(" ")){const [a,b]=route.split("/"),k=edge(a,b);land.delete(k);sea.add(k);}
  for(const route of voyages.split(" ")){const [a,b]=route.split("/"),k=edge(a,b);if(!land.has(k))sea.add(k);}
  const ids=Object.keys(regions),links=Object.fromEntries(ids.map(id=>[id,[]]));
  const attach=(a,b)=>{links[a].push(b);links[b].push(a);};
  for(const k of [...land,...sea])attach(...k.split("/"));
  function reached(start){const seen=new Set([start]);for(const id of seen)for(const n of links[id])seen.add(n);return seen;}
  let mainland=reached("PRT1");
  while(mainland.size<ids.length){
    const group=reached(ids.find(id=>!mainland.has(id)));
    let closest,best=Infinity;
    for(const a of group)for(const b of mainland){const d=distance(regions[a].at,regions[b].at);if(d<best){best=d;closest=[a,b];}}
    sea.add(edge(...closest));attach(...closest);mainland=reached("PRT1");
  }
  // Give ocean islands a second approach without assigning ports to landlocked enclaves.
  const landEnds=new Set([...land].flatMap(k=>k.split("/")));
  for(const id of ids)if(!landEnds.has(id)&&links[id].length===1){
    const near=ids.filter(n=>n!==id&&!links[id].includes(n)).sort((a,b)=>distance(regions[id].at,regions[a].at)-distance(regions[id].at,regions[b].at))[0];
    sea.add(edge(id,near));attach(id,near);
  }
  for(const [type,set] of [["land",land],["sea",sea]])for(const k of set){
    const [a,b]=k.split("/");regions[a][type].push(b);regions[b][type].push(a);
  }
  for(const r of Object.values(regions)){r.land.sort();r.sea.sort();}
  const local=localWater.features.filter(f=>/^(douro|duero|tagus|tajo|tejo|ebro)$/i.test(f.properties.name)||/^(douro|duero|tagus|tajo|tejo|ebro)$/i.test(f.properties.name_en));
  const rivers=[...waterways.features,...local].flatMap(f=>f.geometry.type==="MultiLineString"?f.geometry.coordinates:[f.geometry.coordinates]).map(line=>path(line.map(project),false));
  return {version:1,countries,regions,rivers};
}

const names=["ne_110m_admin_0_countries","ne_110m_rivers_lake_centerlines","ne_50m_rivers_lake_centerlines"];
const sources=await Promise.all(names.map(async(name,i)=>{
  if(process.argv[i+2])return JSON.parse(await readFile(process.argv[i+2],"utf8"));
  const r=await fetch("https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/"+name+".geojson");
  if(!r.ok)throw Error(name+" HTTP "+r.status);return r.json();
}));
const world=buildWorld(...sources,sites,voyages,straits);
await writeFile(new URL("../campaign-map.json",import.meta.url),JSON.stringify(world)+"\n");
console.log(Object.keys(world.regions).length+" playable districts");
