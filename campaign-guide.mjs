// These plates are browser screenshots of a new Porto game. In the portable
// edition only the six resource addresses are replaced by the offline builder.
const plates=[
  ["move","첫 이동","주술사를 에보라로","주술사를 아래 묘지로 끌고 턴 진행을 누르세요. 말과 목적지를 차례로 눌러도 됩니다.","포르투의 주술사에서 에보라 묘지까지 이어진 이동 화살표"],
  ["grave","소환","묘지에서 깨어난 무리","주술사가 오면 바로 깨어납니다. 무리로만 점령했다면 두 턴 더 지킨 뒤 칸이 빌 때 소환됩니다.","에보라 묘지가 사라지고 주술사 옆에 새 좀비 무리가 선 모습"],
  ["support","협공","지원으로 동점 깨기","에보라에서 리스본을 공격하면 1 대 1로 막힙니다. 포르투 무리도 리스본으로 끌면 지원으로 1이 더해집니다.","포르투 지원 점선이 에보라 공격선 가운데에 합류해 2 대 1이 된 모습"],
  ["review","턴 복기","화살표로 판정 읽기","포르투는 지원 무리가 지킵니다. 에보라는 공격 출발지라 퇴각할 수 없습니다. 정규군은 퇴로가 없어 해산합니다. 숨겨 둔 인간 명령도 이때 공개됩니다.","리스본 정복 2 대 1이 표시된 복기 지도와 화면 아래 확인 버튼"],
  ["land","다음 턴","지도에 남은 두 보상","리스본 거점이 묘지로 바뀝니다. 두 턴 더 지키고 칸을 비우면 소환됩니다. 에보라의 새 무리는 마지막 인간 부대가 해산한 보상입니다.","묘지에 두 턴이 남은 리스본과 마지막 부대가 무리로 합류한 에보라"],
  ["danger","다른 선택","주술사를 혼자 두면","리스본을 먼저 치면 퇴각한 적이 포르투로 올 수 있습니다. 무리 없이 주술사가 적과 마주치면 패배합니다.","에보라로 물러난 인간이 홀로 남은 주술사를 향해 포르투로 진입하는 붉은 화살표"]
];
const pictures={
  move:"./art/tutorial/move.jpg", grave:"./art/tutorial/grave.jpg", support:"./art/tutorial/support.jpg",
  review:"./art/tutorial/review.jpg", land:"./art/tutorial/land.jpg", danger:"./art/tutorial/danger.jpg"
};
const node=(root,tag,cls,txt)=>{
  const e=document.createElement(tag);
  if(cls)e.className=cls;
  if(txt)e.textContent=txt;
  root.append(e);return e;
};
function control(p,cls,txt,fn){
  const b=node(p,"button",cls,txt);
  b.type="button";b.addEventListener("click",fn);
  return b;
}
function shot(parent,n){
  const [key,,,,alt]=plates[n];
  const im=node(parent,"img","guide-image");
  im.src=pictures[key];im.alt=alt;
  return im;
}
const count=n=>String(n+1).padStart(2,"0");

function inspect(n){
  const box=document.getElementById("guide-focus");
  box.replaceChildren();
  const bar=node(box,"header","plate-top");
  const counter=node(bar,"b");
  const close=control(bar,"plate-close","×",()=>box.close());
  close.setAttribute("aria-label","큰 그림 닫기");
  const canvas=node(box,"div","plate-image");
  const sheet=node(box,"div","plate-caption");
  sheet.setAttribute("aria-live","polite");
  const title=node(sheet,"h2");title.id="plate-name";
  const caption=node(sheet,"p");
  const nav=node(box,"footer","plate-nav");
  const prev=control(nav,"plate-prev","‹  이전",()=>draw(n-1));
  const next=control(nav,"plate-next","다음  ›",()=>draw(n+1));
  function draw(index){
    if(index<0||index>=plates.length)return;
    n=index;
    const [,tag,heading,body]=plates[n];
    canvas.replaceChildren();shot(canvas,n);
    counter.textContent=count(n)+" / 06     "+tag;
    title.textContent=heading;caption.textContent=body;
    const active=document.activeElement;
    prev.disabled=n===0;next.disabled=n===plates.length-1;
    if(active===prev&&prev.disabled)next.focus({preventScroll:true});
    if(active===next&&next.disabled)prev.focus({preventScroll:true});
    box.scrollTop=0;
  }
  box.onkeydown=e=>{
    if(["ArrowLeft","ArrowRight"].includes(e.key)){
      e.preventDefault();e.stopPropagation();draw(n+(e.key==="ArrowLeft"?-1:1));
    }
  };
  box.onclick=e=>{if(e.target===box)box.close();};
  draw(n);box.showModal();close.focus({preventScroll:true});
}

export function fieldGuide(p,rules,settings,begin){
  const header=node(p,"div","guide-tabs");
  const examples=control(header,"guide-intro","포르투의 첫 두 턴",()=>switchTo(false));
  const reference=control(header,"guide-reference","규칙 찾아보기",()=>switchTo(true));
  const intro=node(p,"section","guide-start");intro.id="guide-start";
  const manual=node(p,"section","guide-book");manual.id="guide-book";
  examples.setAttribute("aria-controls",intro.id);
  reference.setAttribute("aria-controls",manual.id);
  function switchTo(book){
    examples.setAttribute("aria-pressed",String(!book));reference.setAttribute("aria-pressed",String(book));
    intro.hidden=book;manual.hidden=!book;
    document.getElementById("field-panel").scrollTop=0;
  }
  const top=node(intro,"div","guide-brief");
  const launch=control(top,"start-drill","▶  포르투 튜토리얼 시작",begin);
  launch.id="play-lesson";
  node(top,"span","","지도에서 두 턴 연습 / 내 판은 그대로");
  const field=node(intro,"ol","guide-plates");
  for(const [n,[key,tag,title]] of plates.entries()){
    const item=node(field,"li","guide-tile");
    item.dataset.scene=key;
    const thumb=control(item,"plate-thumb","",()=>inspect(n));
    thumb.setAttribute("aria-haspopup","dialog");
    thumb.setAttribute("aria-label",title+" 크게 보기");
    shot(thumb,n);
    const note=node(item,"div","guide-note");
    const label=node(note,"div","guide-label");
    node(label,"b","",count(n));node(label,"span","",tag);
    node(note,"h3","",title);node(note,"p","",["주술사 → 에보라 묘지","도착한 턴에 바로 소환","에보라 공격 / 포르투 지원","두 퇴로 봉쇄 → 정규군 해산","리스본에 묘지 / 에보라에 무리 +1","홀로 남은 주술사는 위험"][n]);
  }
  const fine=node(intro,"div","guide-tail");
  node(fine,"span","","예시는 포르투 / 기본 / 인간 명령 항상 표시");
  control(fine,"guide-more","규칙 찾아보기  ›",()=>{switchTo(true);reference.focus({preventScroll:true});});
  node(manual,"div","book-settings","현재 설정  /  "+settings);
  const index=node(manual,"div","rule-index");
  for(const [heading,topics] of rules){
    const group=node(index,"section","guide-chapter");node(group,"h3","",heading);
    for(const [title,scene,summary,more] of topics){
      const entry=node(group,"details","guide-rule");
      const row=node(entry,"summary");
      sketch(row,scene);
      const label=node(row,"span","rule-key");
      node(label,"strong","",title);
      node(label,"small","",summary);
      node(entry,"p","",more);
    }
  }
  if(document.getElementById("game")){const a=node(manual,"a","field-link","이베리아 판정 예시 ↗");a.href="?mode=examples";}
  switchTo(false);
}
// The key uses the board's own figures, colours and order symbols.
function sketch(parent,scene){
  const space=document.querySelector("#campaign svg").namespaceURI;
  const put=(root,type,attrs)=>{
    const e=document.createElementNS(space,type);
    for(const [name,val] of Object.entries(attrs))e.setAttribute(name,val);
    root.append(e);return e;
  };
  const svg=put(parent,"svg",{class:"rule-picture",viewBox:"0 0 144 60","aria-hidden":"true"});
  const line=(d,c="#d4c79e",w=2,dash="")=>put(svg,"path",{d,stroke:c,"stroke-width":w,"stroke-dasharray":dash,"stroke-linecap":"round","stroke-linejoin":"round",fill:"none"});
  const pawn=(mark,x,y=30,z=.88)=>put(svg,"use",{href:"#ink-"+mark,transform:"translate("+x+" "+y+") scale("+z+")"});
  const tag=(x,y,text,color="#e2d4af",size=14)=>{
    const e=put(svg,"text",{x,y,fill:color,"text-anchor":"middle","font-size":size});e.textContent=text;
  };
  const gold="#e5cc91",red="#e18f73",olive="#d4d08b",blue="#a5cace";
  const move=(a,b,y=30,c=olive)=>{line("M"+a+" "+y+"H"+b,c,2.6);line("M"+(b-6)+" "+(y-5)+"l6 5-6 5",c,2.6);};
  const help=(a,b,y=30)=>{line("M"+a+" "+y+"H"+(b-5),gold,2.6,"4 5");line("M"+b+" "+(y-5)+"l5 5-5 5-5-5Z",gold,2);};
  const tile=(x,w,c)=>put(svg,"rect",{x,y:6,width:w,height:48,rx:2,fill:c,stroke:"#968972"});
  switch(scene){
    case "drag":
      tile(4,60,"#626335");tile(66,74,"#37312d");pawn("west",27);move(49,108,30,gold);
      line("M96 16h23v28h-23",gold,1.8,"4 4");break;
    case "move":
      pawn("west",21);move(40,98);pawn("town",119);break;
    case "support":
      pawn("west",20,15,.58);pawn("west",20,45,.58);move(38,97,18);line("M38 43Q53 35 67 18",gold,2.6,"4 5");line("M67 13l5 5-5 5-5-5Z",gold,2);
      pawn("human",123);tag(79,44,"+1",gold,13);break;
    case "tie":
      pawn("west",18);pawn("human",125);tag(72,26,"1 = 1",gold,18);
      line("M64 34l15 14m0-14L64 48",red,3);break;
    case "win":
      pawn("west",19);pawn("human",126);tag(72,27,"2 > 1",olive,18);move(52,92,41);break;
    case "ritual":
      pawn("mage",20,29,.75);pawn("grave",52,30,.78);move(72,98,30,gold);pawn("west",122);break;
    case "timer":
      tile(4,39,"#626335");pawn("grave",23);tag(71,26,"2턴",gold,15);move(54,91,37,gold);pawn("west",120);break;
    case "safety":
      pawn("human",21);move(43,76,30,red);pawn("mage",99);line("M118 23l15 15m0-15-15 15",red,3);break;
    case "retreat":
      pawn("human",18);line("M37 38Q69 1 107 34",gold,2.8,"9 4 2 4");line("M98 35l10-1-3-9",gold,2.8);pawn("town",127,35,.8);break;
    case "sea":
      tile(3,37,"#626335");tile(42,60,"#1b3944");tile(104,37,"#37312d");
      pawn("west",21,33,.7);pawn("bridge",73,35,.98);move(32,115,14,blue);pawn("town",122,36,.7);break;
    case "cut":
      pawn("west",23);help(45,99,31);pawn("west",122);
      line("M63 22l16 17m0-17L63 39",red,3);break;
    case "hold":
      pawn("west",40);line("M71 14h28v14q0 13-14 19-14-6-14-19Z",olive,2.4);
      line("M82 24v9m6-9v9",olive,2.6);break;
    case "land":
      tile(3,45,"#626335");tile(50,45,"#596f82");tile(97,44,"#37312d");
      pawn("west",24,30,.72);pawn("human",72,30,.73);pawn("town",119,30,.81);break;
    case "goal":
      pawn("tower",24);tag(56,35,"+",gold,18);pawn("human",84);
      line("M72 18l24 24m0-24L72 42",red,3);line("M108 31l8 8 17-19",olive,3.3);break;
    case "seat-grave":
      pawn("tower",22);move(43,87,30,gold);tile(94,46,"#626335");pawn("grave",117);break;
    case "muster":
      pawn("human",20);line("M9 18l22 24m0-24L9 42",red,3);
      move(41,73,30,gold);pawn("west",99);tag(130,24,"+1",olive,14);break;
    case "orders":
      tile(4,40,"#626335");tile(45,44,"#626335");tile(90,50,"#37312d");pawn("mage",23,30,.75);move(45,117,30,gold);break;
    case "keys":
      for(const [i,c] of [..."MNHZ"].entries()){const x=5+i*34;put(svg,"rect",{x,y:15,width:28,height:30,rx:3,stroke:"#a5926e",fill:"#263131"});tag(x+14,36,c,gold,15);}break;
    case "report":
      move(9,42,16);help(9,42,39);tag(76,35,"2 > 1",olive,15);
      line("M106 30l8 8 17-18",gold,3);break;
    case "guard":
      pawn("human",24);help(42,93);pawn("militia",119);break;
    case "alarm":
      pawn("human",22);line("M71 10L50 47h42Z",red,2.3);tag(71,40,"!",red,20);pawn("search",119);break;
    case "cluster":
      pawn("west",22,31,.8);pawn("west",56,31,.8);move(76,123,30);break;
    case "home":
      tag(42,36,"1939",gold,19);pawn("tower",108);break;
    default:
      pawn("mage",27);move(52,104,30,gold);pawn("west",122);break;
  }
}

export function rulesFor(limit){
  return [
    ["말과 이동",[
      ["드래그","drag","말 → 밝은 칸","말과 목적지를 차례로 눌러도 됩니다. 명령이 없으면 제자리를 지킵니다."],
      ["무리","move","한 턴에 이웃 한 칸","한 칸에 한 무리만 섭니다. 실선은 이동, 적이 있으면 공격입니다."],
      ["주술사","orders","아군 땅을 지나 한 칸 더","이어진 좀비 땅과 다리로 이동합니다. 무리와 함께 설 수 있고 공격 대신 이웃을 지원합니다."],
      ["주술사 보호","safety","혼자 적과 만나면 패배","전투에서 이겨도 퇴각한 적이 주술사를 잡을 수 있습니다. 무리와 함께 두세요."]
    ]],
    ["협공과 결과",[
      ["지원","support","같은 목표로 한 번 더 / +1","지원 점선이 공격선 중간에 합류합니다. 지원한 말은 제자리에 남습니다. 움직이지 않는 아군으로 끌면 수비를 돕습니다."],
      ["동시 판정","tie","동점이면 정지","지원까지 더한 전력이 더 커야 이깁니다. 내 명령을 고쳐도 이번 턴 인간의 선택은 바뀌지 않습니다."],
      ["지원 차단","cut","지원자가 공격받으면 ×","공격 목표에서 출발한 적의 공격은 예외입니다. 지원자가 밀려나면 지원도 사라집니다."],
      ["퇴각과 해산","retreat","퇴로를 막고 협공하세요","정규군은 자기 나라의 빈 인간 땅이나 미점령지로 물러납니다. 공격 출발지와 동률로 막힌 칸은 제외됩니다. 퇴로가 없거나 같은 곳으로 퇴각이 겹치면 해산합니다. 거점을 이미 잃었다면 미점령지로도 못 갑니다."],
      ["턴 진행","report","결과 확인 → 다음 턴","숨김 모드에서도 복기할 때는 인간 명령이 보입니다. 결과를 눌러 목록을 보고 확인을 누르면 지도가 바뀝니다."]
    ]],
    ["묘지와 정복",[
      ["즉시 소환","ritual","묘지에 주술사 도착","도착한 턴에 묘지가 무리 하나로 바뀝니다. 이미 무리가 서 있으면 자리가 빌 때까지 기다립니다."],
      ["자동 소환","timer","점령 후 두 턴 유지","묘지의 숫자가 줄어들고 빈자리에 한 무리가 생깁니다. 땅을 잃으면 다시 시작합니다."],
      ["거점 점령","seat-grave","별 거점 → 새 묘지","점령한 턴은 빼고 두 턴 더 지킨 뒤 무리가 자리를 비우면 소환됩니다. 주술사가 의식하면 기다리는 시간을 없앱니다. 인간이 되찾으면 거점으로 돌아갑니다."],
      ["마지막 부대 해산","muster","나라당 한 번 / 무리 +1","수색대와 해군까지 마지막 인간 부대가 사라지면 무리 하나가 합류합니다. 마지막 전투와 이어진 좀비 땅이나 그 나라의 점령한 거점에 빈자리가 필요합니다. 묘지를 쓰지 않습니다."],
      ["나라 정복","goal","별 거점 점령 + 정규군 해산","해군이나 수색대가 남아도 나라를 정복할 수 있습니다. 별 거점을 빼앗기면 정복이 풀립니다. 모든 나라를 동시에 정복하면 승리합니다."]
    ]],
    ["지도와 인간",[
      ["땅의 색","land","좀비 / 인간 / 빈 땅","1939년 가을, 첫 무리가 깨어납니다. 계절은 4턴마다 바뀝니다. 계절과 마을 불빛은 전투와 이동에 영향을 주지 않습니다. 황토색 굵은 선은 국경이고 가는 선은 구역 경계입니다. 점선 해협은 걸어서 건넙니다."],
      ["시체 다리","sea","무리 하나 → 다리 하나","해안에서 바다로 끌어 놓습니다. 다리로 이어진 해안은 한 번에 건넙니다. 주술사와 무리로 다리를 지킬 수 있습니다."],
      ["인간의 반격","alarm","감염 확산 / 거점 위협","맞닿은 감염지가 "+limit+"곳이 되거나 주둔지가 공격받거나 수도를 잃으면 반격합니다. 강한 대응은 더 일찍 경계합니다."],
      ["공동 방어","guard","이웃 나라의 수비 지원","인간끼리는 싸우지 않습니다. 적대 관계가 아닌 이웃이 맞닿은 거점을 지킵니다. 수도를 잃으면 외국을 지원하지 못합니다."]
    ]],
    ["여러 전선 지휘",[
      ["다음 무리","cluster","녹색 무리 / 금빛 주술사","빈 원은 미명령, 체크는 예약, 방패는 수비입니다. 무리가 넷 이상이면 N으로 전선부터 미명령 무리를 찾습니다. M은 주술사로 이동합니다."],
      ["지도 조작","keys","M 주술사 / N 다음 무리","H 내 무리 / Z 되돌리기 / Esc 닫기. 빈 땅을 끌어 지도를 옮기고 휠이나 두 손가락으로 확대하세요. 오른쪽 위 다시 시작에서 새 판을 고릅니다."]
    ]]
  ];
}
