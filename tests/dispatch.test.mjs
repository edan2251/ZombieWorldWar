import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync as read, readdirSync} from "node:fs";
import {rulesFor} from "../campaign-guide.mjs";
import {saveKey,atlasKey} from "../campaign-intel.mjs";
const root=new URL("../",import.meta.url);
const file=(path)=>read(new URL(path,root),"utf8");

test("All playable copy and accessibility strings omit middle dots",()=>{
  for(const path of readdirSync(root).filter(p=>/\.(js|mjs|css|json)$/.test(p)||p==="index.html"||p==="ZombieWorldWar-Weather.html")){
    assert.doesNotMatch(file(path),/\u00b7|\\u00b7|&(?:middot|#183|#x0*b7);/i,path);
  }
});
test("The portable field manual has six distinct screenshot resources and no remote images",()=>{
  const g=file("campaign-guide.mjs");
  const files=Array.from(g.matchAll(/\.\/art\/tutorial\/([a-z]+\.jpg)/g),m=>m[1]);
  assert.deepEqual(files,["move.jpg","grave.jpg","support.jpg","review.jpg","land.jpg","danger.jpg"]);
  const sizes=new Set();
  for(const path of files){
    const data=read(new URL("art/tutorial/"+path,root));
    assert.equal(data.readUInt16BE(0),0xffd8);
    assert.equal(data.readUInt16BE(data.length-2),0xffd9);
    assert.ok(data.length>5000);sizes.add(data.length);
  }
  assert.equal(sizes.size,6);
  assert.doesNotMatch(g,/https?:\/\//);
});
test("Help includes the actual reaction limit and the entire turn loop",()=>{
  const a=rulesFor(3),b=rulesFor(6);
  const parse=(pages)=>pages.flatMap(([_,group])=>group).flat().join(" ");
  assert.equal(a.length,5);
  assert.match(parse(a),/감염지가 3곳/);
  assert.match(parse(b),/감염지가 6곳/);
  for(const text of ["턴 진행","동시 판정","퇴각","지원 차단","확인","두 턴","숨김 모드"])assert.ok(parse(a).includes(text));
});
test("Atlas saves can be read without being overwritten",()=>{
  assert.equal(atlasKey,"zww.atlas.1");assert.notEqual(saveKey,atlasKey);
});
