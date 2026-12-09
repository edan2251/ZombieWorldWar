import assert from "node:assert/strict";
import {resolve} from "node:path";
import {chromium} from "playwright-core";
const root="https://edan2251.github.io/ZombieWorldWar/";
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN||"/usr/bin/google-chrome",headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
  const errors=[];
  const ready=async p=>{await p.locator("#war-pawns [data-mage]").waitFor({timeout:45000});assert.equal(await p.locator("#war-ground > path").count(),296);};
  const page=await browser.newPage({viewport:{width:1280,height:780},deviceScaleFactor:1});
  page.on("pageerror",e=>errors.push(String(e)));await page.goto(root+"?practice=1&v=673ef453");await ready(page);
  const image=async (p,id)=>{await p.screenshot({path:resolve("/tmp","zww-"+id+".jpg"),type:"jpeg",quality:73});};
  await image(page,"local");
  assert.equal(await page.locator("#issued-count").textContent(),"0");
  const dest=async name=>{await page.locator("#field-info summary").click();await page.locator("#field-info details").getByRole("button",{name:new RegExp("^"+name)}).click();};
  const mage=async where=>{await page.locator("#find-mage").click();await dest(where);};
  const pawn=at=>page.locator('#war-pawns [aria-label="'+at+' 좀비 무리"]');
  const select=async at=>{const id=await pawn(at).getAttribute("data-pawn");await page.locator("#find-hordes").click();await page.locator('#field-content [data-unit="'+id+'"]').click();};
  const move=async (from,to)=>{await select(from);await dest(to);};
  const end=async n=>{await page.locator("#end-turn").click();await page.waitForFunction(n=>document.querySelector("#turn-number").textContent===String(n).padStart(2,"0")&&!document.querySelector("#end-turn").disabled,n+1);};
  const save=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem("zww.campaign.1")));
  await mage("갈리시아");await pawn("포르투").click();await dest("에보라");await end(1);
  assert.equal(await page.locator("#horde-count").textContent(),"2");
  await mage("오비에도");await move("에보라","리스본");await select("포르투");
  const attacker=await pawn("에보라").getAttribute("data-pawn"),supporter=await pawn("포르투").getAttribute("data-pawn");
  const path=page.locator('#war-orders [data-arrow="'+attacker+'"]');
  const point=await path.evaluate(line=>{for(const f of [.48,.35,.62,.25,.74,.15,.82]){const p=line.getPointAtLength(line.getTotalLength()*f).matrixTransform(line.getScreenCTM());if(document.elementFromPoint(p.x,p.y)?.closest("[data-arrow]")===line)return [p.x,p.y];}return null;});
  if(point){await page.mouse.click(...point);}else{await page.locator("#field-info").getByRole("button",{name:"지원",exact:true}).click();await page.locator("#field-info details").getByRole("button",{name:/리스본/}).click();}
  const original=(await save()).draft;assert.equal(original[supporter].type,"support");assert.equal(await page.locator("#issued-count").innerText(),"2");
  await move("에보라","세비야");assert.deepEqual((await save()).draft[supporter],original[supporter]);await move("에보라","리스본");
  await page.reload();await ready(page);
  assert.equal(await page.locator("#issued-count").textContent(),"2");assert.deepEqual((await save()).draft,original);assert.equal((await save()).mageTo,"ESP2");
  assert.equal(await page.locator("#war-pawns .field-order-check").count(),3);
  await image(page,"orders");await end(2);
  const turn2=await save();assert.equal(turn2.state.mage,"ESP2");assert.equal(turn2.state.conquered.PRT,true);
  assert.ok(turn2.state.history[0].events.some(e=>e.type==="advance"&&e.at==="PRT0"&&e.attack===2&&e.defense===1));
  assert.equal(turn2.state.history[0].events.some(e=>e.type==="awake"&&e.at==="ESP2"),false);
  await end(3);assert.ok((await save()).state.history[0].events.some(e=>e.type==="awake"&&e.at==="ESP2"));
  await page.locator("#field-compass").click();await page.locator('[data-camera="world"]').click();await page.locator("#war-map.overview").waitFor();
  const labels=await page.locator("#war-names .field-country").allTextContents();
  assert.ok(labels.includes("미국")&&labels.includes("브라질")&&labels.includes("중화인민공화국"),JSON.stringify(labels));
  assert.ok(await page.locator("#war-sites .field-capital").count()>100);assert.equal(await page.locator("#war-rivers").isVisible(),false);
  await image(page,"world");
  assert.ok(await page.locator("#war-pawns [data-cluster]").count()>0);await page.locator("#war-pawns [data-cluster]").last().click();await page.locator("#war-map:not(.overview)").waitFor();
  console.log("Desktop turn 1 reinforcement, two independent orders with mage movement, support edits, reload, turn 2 Lisbon 2:1 and turn 3 awakening verified. World labels:",labels.length);
  const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  mobile.on("pageerror",e=>errors.push(String(e)));await mobile.goto(root+"?practice=1&v=673ef453");await ready(mobile);
  for(const [selector,name] of [["#find-mage","갈리시아"],["#war-pawns [data-pawn][aria-label='포르투 좀비 무리']","에보라"]]){
    await mobile.locator(selector).tap();await mobile.locator("#field-info summary").tap();
    await mobile.locator("#field-info details").getByRole("button",{name:new RegExp("^"+name)}).tap();
  }
  await mobile.locator("#end-turn").tap();await mobile.waitForFunction(()=>document.querySelector("#horde-count").textContent==="2"&&!document.querySelector("#end-turn").disabled);
  assert.ok(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await image(mobile,"mobile");
  await page.goto(root+"?mode=examples");await page.locator("#phase-action").click();await page.getByText("좀비 점령",{exact:true}).waitFor();
  assert.deepEqual(errors,[]);console.log("Mobile touch, two recruited hordes and viewport verified.");
} finally {if(browser)await browser.close();}

await import("./published-restart.mjs");
