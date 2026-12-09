import assert from "node:assert/strict";
import {chromium} from "playwright-core";
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||"/usr/bin/google-chrome",headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
const publicURL="https://edan2251.github.io/ZombieWorldWar/?practice=1&v=80aa3440";
const errors=[];
try {
  const page=await browser.newPage({viewport:{width:1200,height:760},deviceScaleFactor:1});
  page.on("pageerror",err=>{errors.push(String(err));console.log("PAGE ERROR",String(err));});
  page.on("console",msg=>{if(msg.type()==="error")console.log("Browser console:",msg.text());});
  const ready=async p=>{await p.locator("#end-turn:enabled").waitFor({timeout:45000});await p.locator("#war-pawns [data-mage]").waitFor();};
  await page.goto(publicURL,{waitUntil:"networkidle"});await ready(page);
  assert.equal(await page.locator("#war-ground path").count(),296);
  console.log("Desktop ready. Screenshot "+(await page.screenshot({type:"jpeg",quality:35})).length+" bytes.");
  const boardImage=await page.screenshot({type:"jpeg",quality:60,path:"/tmp/zww-desktop.jpg"});console.log("ZWW_DESKTOP="+boardImage.toString("base64"));
  const end=async turn=>{await page.locator("#end-turn").click();if(turn===1)await page.locator("#war-waves path").first().waitFor({state:"attached",timeout:1800});await page.waitForFunction(n=>document.querySelector("#turn-number").textContent===n&&!document.querySelector("#end-turn").disabled,String(turn+1).padStart(2,"0"));};
  const horde=async name=>{await page.locator("#find-hordes").click();await page.locator("#field-content").getByRole("button",{name:new RegExp("^"+name+" 무리")}).click();};
  const dest=async name=>{await page.locator("#field-info summary").click();await page.locator("#field-info details").getByRole("button",{name:new RegExp("^"+name)}).click();};
  const mage=async name=>{await page.locator("#find-mage").click();await dest(name);};
  const move=async (who,target)=>{await horde(who);await dest(target);};
  const hold=async name=>{await horde(name);await page.locator("#field-info").getByRole("button",{name:"대기",exact:true}).click();};
  await mage("갈리시아");await move("포르투","에보라");await end(1);
  await mage("오비에도");await hold("포르투");await end(2);
  await hold("포르투");await end(3);assert.equal(await page.locator("#horde-count").innerText(),"2");
  await mage("갈리시아");await hold("포르투");await move("오비에도","살라망카");await end(4);
  await mage("포르투");await hold("포르투");await move("오비에도","포르투");await end(5);
  await move("포르투","리스본");await horde("오비에도");
  const attacker=await page.locator('#war-pawns [aria-label="에보라 좀비 무리"]').getAttribute("data-pawn");
  const point=await page.locator('#war-orders [data-arrow="'+attacker+'"]').evaluate(path=>{
    for(const f of [.48,.35,.62,.25,.74,.15,.82]){
      const p=path.getPointAtLength(path.getTotalLength()*f).matrixTransform(path.getScreenCTM());
      if(document.elementFromPoint(p.x,p.y)?.closest("[data-arrow]")===path)return [p.x,p.y];
    }
    return null;
  });
  assert.ok(point,"the attack route must have a clickable point");await page.mouse.click(...point);
  assert.match(await page.locator("#field-note").innerText(),/지원/);
  await end(6);assert.equal(await page.locator("#horde-count").innerText(),"3");
  await page.reload({waitUntil:"networkidle"});await ready(page);assert.equal(await page.locator("#turn-number").innerText(),"07");assert.equal(await page.locator("#horde-count").innerText(),"3");
  await page.locator("#find-hordes").click();await page.locator("#field-content").getByRole("button",{name:/포르투갈 무리/}).waitFor();
  await page.locator("#field-compass").click();await page.locator('[data-camera="world"]').click();await page.locator("#war-map.overview").waitFor();
  console.log("Six turns, conversion, save/restore, country horde selection and world view passed.");
  await page.locator("#field-menu").click();await page.locator('[data-pane="guide"]').click();await page.getByRole("link",{name:/이베리아 판정/}).click();
  await page.locator("#phase-action").click();console.log("Example after click",await page.locator("#target-state").innerText());
  await page.getByText("좀비 점령",{exact:true}).waitFor({timeout:6000});
  const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  mobile.on("pageerror",err=>errors.push(String(err)));await mobile.goto(publicURL,{waitUntil:"networkidle"});await ready(mobile);
  assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const mobileImage=await mobile.screenshot({type:"jpeg",quality:60,path:"/tmp/zww-mobile.jpg"});console.log("ZWW_MOBILE="+mobileImage.toString("base64"));
  await mobile.locator("#find-mage").tap();await mobile.locator("#field-info summary").tap();await mobile.locator("#field-info details").getByRole("button",{name:/^갈리시아/}).tap();
  await mobile.locator("#end-turn").tap();await mobile.waitForFunction(()=>document.querySelector("#turn-number").textContent==="02" && !document.querySelector("#end-turn").disabled);
  assert.deepEqual(errors,[]);console.log("Mobile touch command, result, legacy map and console passed.");
} finally {await browser.close();}
