import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {resolve,extname} from "node:path";
import {createRequire} from "node:module";
const {chromium}=createRequire(import.meta.url)(process.env.ZWW_DRIVER || "playwright-core");
const project=process.env.ZWW_PROJECT, root=project?"https://campaign.test/":"https://edan2251.github.io/ZombieWorldWar/";
const build=process.env.ZWW_BUILD || "673ef453";
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.CHROME_BIN||"/usr/bin/google-chrome",headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
  const errors=[],key="zww.campaign.1";
  async function context(mobile=false){
    const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1280,height:780},deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile});
    if(project)await ctx.route("https://campaign.test/**",async route=>{
      const name=new URL(route.request().url()).pathname.slice(1)||"index.html",mime={".html":"text/html",".js":"text/javascript",".mjs":"text/javascript",".css":"text/css",".json":"application/json"};
      try{await route.fulfill({contentType:mime[extname(name)],body:await readFile(resolve(project,name))});}
      catch{await route.fulfill({status:404,body:""});}
    });
    ctx.on("page",p=>p.on("pageerror",e=>errors.push(String(e))));return ctx;
  }
  const ready=async p=>{await p.locator("#war-pawns [data-mage]").waitFor({timeout:45000});await p.locator("#end-turn:enabled").waitFor();};
  const start=async p=>{await p.goto(root+"?v="+build);await ready(p);};
  const stored=p=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const end=async(p,turn)=>{await p.locator("#end-turn").click();await p.waitForFunction(n=>!document.getElementById("end-turn").disabled&&document.getElementById("turn-number").textContent===n,String(turn+1).padStart(2,"0"));};
  const step=async(p,what,dest)=>{
    await p.locator(what).click();await p.locator("#field-info summary").click();
    await p.locator("#field-info details").getByRole("button",{name:new RegExp("^"+dest)}).click();
  };
  async function fresh(p){
    await ready(p);const save=await stored(p);
    assert.equal(save.state.turn,1);assert.equal(save.state.ending,null);assert.equal(save.state.mage,"PRT1");
    assert.deepEqual(save.state.history,[]);assert.deepEqual(save.state.alerted,{});
    assert.deepEqual(save.draft,{});assert.equal(save.mageTo,null);
    assert.equal(Object.values(save.state.units).filter(u=>u.kind!=="horde").length,116);
    assert.equal(await p.locator("#horde-count").innerText(),"1");
    assert.equal(await p.locator("#issued-count").innerText(),"0");
    assert.equal(await p.locator("#end-turn").innerText(),"턴 종료");
  }
  const desktop=await context(),p=await desktop.newPage();await start(p);
  assert.equal(await p.locator("#war-ground path").count(),296);
  assert.equal(await p.locator("#restart-game").innerText(),"다시하기");
  const menu=await p.locator("#field-menu").boundingBox(),reset=await p.locator("#restart-game").boundingBox();
  assert.ok(reset.x>menu.x+menu.width);
  await p.locator('[aria-label="마드리드 정규군"]').click();assert.match(await p.locator("#field-info").innerText(),/거점 방어.*1\/5/);await p.keyboard.press("Escape");
  await end(p,1);await end(p,2);await end(p,3);
  const opening=await stored(p);
  assert.equal(Object.values(opening.state.owners).filter(o=>o&&o!=="human").length,6);
  assert.equal(opening.state.alerted.ESP,true);assert.equal(opening.state.alerted.USA,undefined);
  assert.match(await p.locator("#field-note").innerText(),/스페인.*반격/);
  await p.locator('[aria-label="마드리드 정규군"]').click();assert.match(await p.locator("#field-info").innerText(),/반격 중/);await p.keyboard.press("Escape");
  await step(p,"#find-mage","갈리시아");
  await p.locator("#find-hordes").click();await p.locator("#field-content [data-unit]").first().click();
  await p.locator("#field-info").getByRole("button",{name:"대기",exact:true}).click();
  const planned=await stored(p);assert.ok(Object.keys(planned.draft).length);assert.ok(planned.mageTo);
  await p.locator("#restart-game").click();await p.locator("#restart-dialog[open]").waitFor();
  assert.equal(await p.locator("#restart-cancel").evaluate(b=>b===document.activeElement),true);
  await p.keyboard.press("Escape");assert.deepEqual(await stored(p),planned);
  await p.locator("#restart-game").click();await p.locator("#restart-cancel").click();assert.deepEqual(await stored(p),planned);
  const second=await desktop.newPage();await start(second);assert.equal(await second.locator("#turn-number").innerText(),"04");
  await p.locator("#field-compass").click();await p.locator('[data-camera="world"]').click();
  await p.locator("#restart-game").click();await p.locator("#restart-confirm").click();await fresh(p);
  await p.locator("#war-map:not(.overview)").waitFor();
  await second.waitForFunction(()=>document.getElementById("turn-number").textContent==="01"&&document.getElementById("horde-count").textContent==="1");
  await p.reload();await fresh(p);
  await step(p,"#find-mage","리스본");await p.locator("#end-turn").click();
  await p.waitForFunction(()=>document.querySelector("#end-turn span").textContent==="다시하기"&&!document.querySelector("#end-turn").disabled);
  assert.equal((await stored(p)).state.ending,"caught");await p.reload();await ready(p);
  await p.locator("#end-turn").click();await fresh(p);
  await p.evaluate(k=>{const o=JSON.parse(localStorage.getItem(k));o.state.ending="won";o.state.turn=15;localStorage.setItem(k,JSON.stringify(o));},key);
  await p.reload();await ready(p);assert.equal(await p.locator("#end-turn").innerText(),"다시하기");await p.locator("#end-turn").click();await fresh(p);
  console.log("Desktop verified: 3-turn growth to 6 districts; country response and orders, cancellation, reset, reload, other tab, defeat and saved victory replay.");
  const mob=await context(true),m=await mob.newPage();await start(m);await m.locator("#end-turn").tap();
  await m.waitForFunction(()=>document.querySelector("#turn-number").textContent==="02"&&!document.querySelector("#end-turn").disabled);
  await m.locator("#restart-game").tap();const box=await m.locator("#restart-dialog").boundingBox();assert.ok(box.x>=0&&box.x+box.width<=390);
  await m.screenshot({path:resolve("/tmp","zww-restart-mobile.jpg")});
  await m.locator("#restart-confirm").tap();await fresh(m);assert.ok(await m.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await m.setViewportSize({width:320,height:640});
  const left=await m.locator("#field-menu").boundingBox(),right=await m.locator("#restart-game").boundingBox(),turn=await m.locator("#end-turn").boundingBox();
  assert.ok(left.x+left.width<=right.x);assert.ok(turn.x+turn.width<=320);
  console.log("Mobile touch verified: visible restart button and complete new-game reset.");
  assert.deepEqual(errors,[]);
}finally{if(browser)await browser.close();}
