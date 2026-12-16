"""Replay a new game exclusively with HTML buttons. Reads storage for verification only.
python3 tests/campaign-play.py /path/to/ZombieWorldWar-Weather.html [grouped | rush | rush hard] [hidden] [manual]
"""
from pathlib import Path
import sys,os,json,time,hashlib
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent
game=Path(sys.argv[1]).resolve()
grouped='grouped' in sys.argv
rush='rush' in sys.argv
hard='hard' in sys.argv
manual='manual' in sys.argv
mode='hidden' if 'hidden' in sys.argv else 'shown'
tape=json.loads((root/('porto-hard.json' if hard else 'porto-rush.json' if rush else 'porto-grouped.json' if grouped else 'porto.json')).read_text())
perform=r"""async ({entry:r,grouped,mode,manual,rush,undo})=>{
  const sel=x=>document.querySelector(x);
  const get=()=>JSON.parse(localStorage.getItem('zww.drill.1'));
  const ensure=(v,msg)=>{if(!v)throw Error('Turn '+r.turn+' '+msg);};
  const old=get();
  ensure(old.state.turn===r.turn&&!old.state.ending&&!Object.keys(old.draft).length,'start');
  const open=()=>{
    if(mode==='hidden')ensure(!sel('[data-human-order],.field-order.hostile,.human-guard,.field-total,#field-danger:not([hidden])'),'order leak');
  };
  let clicks=0;
  function click(q){
    const b=sel(q);
    ensure(b&&!b.disabled&&!b.closest('[hidden]')&&!b.closest('details:not([open]) :not(summary)'),q);
    b.click();clicks++;
  }
  open();
  const equal=(a,b)=>!!b&&a.type===b.type&&a.to===b.to&&a.unit===b.unit;
  const group=(id,n)=>{
    click('#find-hordes');
    const q='#'+id,b=sel(q);
    ensure(b&&+b.dataset.count===n,q+' expected '+n+' got '+b?.dataset.count);
    const trial=mode==='hidden'&&undo.includes(id);
    const initial=trial?JSON.stringify(get()):null;
    click(q);open();
    if(trial){
      click('#undo-order');open();
      ensure(JSON.stringify(get())===initial,'batch undo '+id);
      click('#find-hordes');click(q);open();

    }
  };
  let defense=0;
  if(grouped && !manual && old.guards && Object.entries(old.guards).every(([id,o])=>equal(o,r.draft[id]))){
    defense=Object.keys(old.guards).length;
    group('repeat-guard',defense);
  }
  const parts=Object.entries(r.draft);
  const singles=manual?parts:parts.slice(0,parts.length-(r.group||0));
  for(const [id,o] of singles){
    if(id==='mage'||defense&&old.guards[id])continue;
    if(!rush&&r.turn===9&&o.to==='FRA0'&&o.type==='move'){
      click('#show-report');
      click('.objectives summary');
      click('[data-goal="FRA0"]');
      ensure(sel('.sea-access summary'),'coastal goal');
      click('.nearby summary');
      click('.nearby [data-from="'+id+'"]');
      open();continue;
    }
    click('#find-hordes');
    click('#field-content [data-unit="'+id+'"]');
    click('#field-info .field-options summary');
    click('#field-info [data-destination="'+o.to+'"]');
    open();
  }
  if(r.draft.mage||r.mageTo){
    click('#find-mage');
    click('#field-info .field-options summary');
    const n=r.mageTo||r.draft.mage.to;
    click('#field-info [data-destination="'+n+'"][data-action="'+(r.mageTo?'move':'support')+'"]');
    open();
  }
  if(r.group&&!manual)group('move-reserves',r.group);
  const game=get();
  const diff=parts.filter(([id,o])=>!equal(o,game.draft[id]));
  ensure(!diff.length&&parts.length===Object.keys(game.draft).length&&r.mageTo===game.mageTo,JSON.stringify({diff,expected:r.draft,actual:game.draft,mage:game.mageTo}));
  ensure(game.orderVisibility===mode,'disclosure');
  click('#end-turn');
  const pending=get();
  const calendar=state=>{
    const q=Math.floor((state.turn-1-(state.ending?1:0))/4)%4;
    const phase=["autumn","winter","spring","summer"][q];
    const ink=sel('#war-calendar');
    ensure(ink?.dataset.phase===phase&&ink.children.length===1&&ink.firstElementChild.dataset.season===phase,'season mismatch '+state.turn);
    ensure(sel('#season-seal').dataset.season===String(q),'turn seal');
    const held=Object.values(state.owners).filter(id=>id&&id!=="human").length;
    const loss=.68*Object.keys(state.conquered).length/120+.32*held/Object.keys(state.owners).length;
    ensure(Math.abs(Number(ink.dataset.loss)-loss)<.0001,'decline '+state.turn+' '+ink.dataset.loss+' vs '+loss);
    ensure(!sel('.field-town.undead .town-life')||getComputedStyle(sel('.field-town.undead .town-life')).display==='none','lamp in ruins');
    ensure(!sel('#war-air[data-motion="on"]'),'weather in reduced motion');
  };
  calendar(pending.state);
  ensure(pending.review?.turn===r.turn&&JSON.stringify(pending.state)===JSON.stringify(old.state),'turn held');
  ensure(sel('#end-turn').disabled&&sel('#review-bar:not([hidden])'),'review');
  ensure(sel('#campaign').dataset.phase==='results'&&sel('#human-count:not([hidden])'),'reveal');
  if(r.turn===1)ensure(sel('.human-guard')&&sel('[data-human-order]'),'missing first human orders');
  click('#apply-turn');
  for(let i=0;i<150&&sel('#end-turn').disabled;i++)await new Promise(requestAnimationFrame);
  ensure(!sel('#end-turn').disabled,'stuck');
  ensure(!sel('#human-count:not([hidden]),.review-line,.person-order'),'orders from previous season');
  if(old.orderVisibility==='hidden')ensure(!sel('[data-human-order],.human-guard,.field-order.hostile'),'disclosure after confirmation');
  const a=get().state;
  ensure(a.turn===r.turn+1,'no turn');calendar(a);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(a)))),v=>v.toString(16).padStart(2,'0')).join('');
  ensure(hash===r.hash,'hash '+hash+' vs '+r.hash);
  open();
  return [clicks,defense,manual?0:r.group||0,Object.keys(a.conquered).length,a.ending];
}"""
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'),headless=True,args=['--disable-dev-shm-usage'])
    context=browser.new_context(viewport={'width':1366,'height':810},offline=True,reduced_motion='reduce',locale='ko-KR')
    page=context.new_page()
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(game.as_uri())
    page.wait_for_selector('#restart-dialog[open]')
    assert page.locator('#level-normal').is_checked()
    if hard:page.locator('#level-hard').check()
    page.locator('#mode-'+mode).check()
    page.locator('#restart-confirm').click()
    origin=page.evaluate("JSON.parse(localStorage.getItem('zww.drill.1')).state")
    assert origin['origin']==origin['mage']=='PRT1' and origin['turn']==1 and origin['difficulty']==('hard' if hard else 'normal')
    clicks=guard=reserve=0
    started=time.monotonic()
    print('start',game.name,hashlib.sha256(game.read_bytes()).hexdigest(),browser.version,mode,grouped,manual,rush,hard)
    for r in tape:
        n,g,b,count,end=page.evaluate(perform,dict(entry=r,mode=mode,grouped=grouped,manual=manual,rush=rush,undo=([] if guard else ["repeat-guard"])+([] if reserve else ["move-reserves"])))
        assert not errors,errors
        clicks+=n
        guard+=g
        reserve+=b
        if r['turn']%5==0 or end or r['turn']<5:
            print('turn',r['turn'],'conquered',count,'guard',guard,'rear',reserve,'clicks',clicks,'seconds',round(time.monotonic()-started,2),flush=True)
        if r['turn'] in [15,35,53,90] or end:
            page.reload()
            page.wait_for_selector('#end-turn:enabled')
            assert not page.locator('#restart-dialog').is_visible()
        if count>=118 and not end:
            page.locator('#show-report').click()
            page.locator('.objectives summary').click()
            page.locator('[data-goal]').first.click()
            assert page.locator('#field-info').is_visible()
            page.keyboard.press('Escape')
    assert count==120 and end=='won'
    banner=page.locator('#field-ending').inner_text()
    assert '세계 정복' in banner and '120 / 120' in banner,banner
    page.locator('#end-turn').click()
    page.locator('#restart-confirm').click()
    assert page.evaluate("JSON.parse(localStorage.getItem('zww.drill.1')).state")==origin
    assert not errors,errors
    print('PASS Porto',len(tape),'turns',sum(r['stats']['issued'] for r in tape),'orders',clicks,'clicks',guard,'guards',reserve,'reserves',banner.replace('\n',' '))
    context.close()
    browser.close()
