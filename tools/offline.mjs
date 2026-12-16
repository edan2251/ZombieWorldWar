// Offline, campaign-only build. No bundler, network or server required to play.
import {readFileSync as read,writeFileSync as write} from "node:fs";
const get=p=>read(new URL("../"+p,import.meta.url),"utf8");
const modules=["campaign-ritual","campaign-rules","campaign-save","campaign-training","campaign-signals","campaign-intel","campaign-review","ink-atlas","campaign-seasons","campaign-view","campaign-setup","campaign-guide","campaign-ui"];
const namespace=name=>name.replaceAll("-","_");
const js=modules.map(name=>{
  let src=get(name+".mjs");
  const names=[...src.matchAll(/export (?:class|function|const) (\w+)/g)].map(m=>m[1]);
  if(name==="campaign-rules")names.push("HUMAN","zombieHeld");
  src=src.replace(/import \{(.*?)\} from "\.\/(.*?)\.mjs[^"]*";/g,(_,vars,mod)=>"const {"+vars+"}="+namespace(mod)+";")
    .replace(/^export \{.*?\};/gm,"").replace(/^export /gm,"");
  if(name==="campaign-guide")src=src.replace(/\.\/art\/tutorial\/[a-z]+\.jpg/g,
    file=>"data:image/jpeg;base64,"+read(new URL("../"+file,import.meta.url)).toString("base64"));
  if(name==="campaign-ui")src=src.replace(/const response=[\s\S]*?await response.json\(\)/,()=>"const world="+get("campaign-map.json").trim());
  return "const "+namespace(name)+"=(()=>{\n"+src+"\nreturn {"+names.join(",")+"};})();";
}).join("\n");
const font=read(new URL("../art/Night.woff",import.meta.url)).toString("base64");
const style=get("atlas.css")+"\n"+get("campaign.css").replace("./art/Night.woff","data:font/woff;base64,"+font);
const page=get("index.html").replace(/  <link rel="stylesheet"[\s\S]*?<\/head>/,()=>"<style>"+style+"</style>\n<!-- "+get("art/Night-OFL.txt")+" -->\n</head>")
  .replace(/  <main id="game"[\s\S]*?<\/main>/,"")
  .replace("</body>",()=>'<script type="module">\n'+js+'\n</script>\n</body>');
write(process.argv[2]||"ZombieWorldWar-Weather.html",page);
