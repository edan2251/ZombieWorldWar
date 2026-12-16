from playwright.sync_api import sync_playwright
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import threading,sys,os,functools
from pathlib import Path
import tempfile,subprocess
project=Path(__file__).resolve().parents[1]
out=Path(tempfile.mkdtemp(prefix="zww-checks-"))
print("Browser test output", out)
subprocess.run(["node",str(project/"tools/offline.mjs"),str(out/"ZombieWorldWar-Breeze.html")],check=True)
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
    def list_directory(self,path): self.send_error(404)
def server(path):
    h=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(path)))
    threading.Thread(target=h.serve_forever,daemon=True).start()
    return 'http://127.0.0.1:%d/'%h.server_port
def observe(p):
    p.on("pageerror",lambda e: print("PAGE ERROR",e,e.stack))
    p.on("console",lambda m: print("CONSOLE",m.text[:300]) if m.type in ('error','warning') else None)
    p.set_default_timeout(6500)
def boot(p,url):
    p.goto(url);p.wait_for_selector('#restart-dialog[open], #end-turn:enabled');p.wait_for_timeout(220);p.evaluate("document.fonts.ready");p.mouse.move(10,p.viewport_size['height']-4)
    if loc('#restart-dialog').is_visible():
        assert loc('#mode-shown').is_checked()
        assert loc('#restart-dialog').evaluate('e=>e.scrollHeight<=e.clientHeight+1')
        if label=='fresh_hidden':
            assert state() is None
            assert not loc('.field-order.hostile,.human-guard,[data-human-order]').count()
            click('#mode-hidden')
        click('#restart-confirm')
    print(p.title(),p.locator("#field-note").inner_text(),p.locator('[data-pawn]').count())
import traceback
errors=[]
def loc(name):
    if name.startswith('#') or name.startswith('.'):return p.locator(name)
    if name=='M':return p.locator('[data-mage]')
    if len(name)==4 and name.isascii():return p.locator('.site-mark[data-tile="'+name+'"]')
    return p.locator('[data-pawn][aria-label="'+name+'"]')
def point(name):
    x,y=loc(name).evaluate('(e)=> {const m=e.getScreenCTM();return [m.e,m.f]}',timeout=2000)
    assert 0<x<width and 0<y<height,(name,x,y)
    return x,y
def say():
    return [p.locator(x).all_text_contents() for x in ('#field-note','.ink-call','.field-total','#field-danger:not([hidden])')]
def status(name):
    if name in ('pincer','rush','danger','win','cut'):trace_order(name)
    print(name,*say(),flush=True)
def click(name):
    a=loc(name)
    if a.evaluate('e=>e.tagName==="g"'):
        (p.touchscreen.tap if phone else p.mouse.click)(*point(name))
    else: (a.tap if phone else a.click)()
    p.wait_for_timeout(75)
def drag(a,b):
    start=point(a);end=point(b)
    if phone:
        session=c.new_cdp_session(p)
        def touch(k,points):session.send("Input.dispatchTouchEvent",{"type":"touch"+k,"touchPoints":points})
        def t(x,y):return [{'x':x,'y':y,'id':0}]
        touch('Start',t(*start))
        for i in range(1,8):touch('Move',t(*(start[j]+(end[j]-start[j])*i/7 for j in range(2))))
        touch('End',[])
        session.detach()
    else:
        p.mouse.move(*start);p.mouse.down();p.mouse.move(*end,steps=7)
        p.mouse.up()
    p.wait_for_timeout(65)
def state():
    return p.evaluate("JSON.parse("+('session' if practice else 'local')+"Storage.getItem('zww.drill.1'))")
def check(text):
    assert text in str(say()),(text,say())
def reload():
    p.reload();p.wait_for_selector('#end-turn:visible');p.wait_for_timeout(350)
def end():
    click('#end-turn')
    if loc('#restart-dialog').is_visible():click('#restart-confirm')
    else:
        snap=state()
        assert loc('#review-bar').is_visible() and loc('#end-turn').is_disabled()
        assert snap['review']['turn']==snap['state']['turn']
        click('#apply-turn')
    p.wait_for_selector('#end-turn:enabled');p.wait_for_timeout(335)
P,E,L,S,SE,D,V='포르투 좀비 무리','에보라 좀비 무리','리스본 좀비 무리','살라망카 좀비 무리','세비야 좀비 무리','마드리드 정규군','발렌시아 수색대'
R='리스본 정규군'
def danger():
    status('start')
    drag('M',R);check('적 주둔')
    assert loc('#field-danger').is_visible();click('#risk-undo')
    assert not loc('#field-danger').is_visible()
    drag(P,R);drag('M',R);status('danger');check('2 : 1')
    end();check('적 진입');assert loc('#field-danger').is_visible()
    prev=state();reload();assert prev==state();check('적 진입');status('restored')
    end();status('caught');assert state()['state']['ending']=='caught'
    assert loc('#field-ending').is_visible() and not loc('.field-order').count() and not loc('.ink-call').count()
    assert loc('#end-turn').get_attribute('title')=='새 판' and loc('#retry').is_visible()
    click('#show-report');status('report');assert '리스본 → 에보라 퇴각' in loc('#field-content').inner_text()
    click('#field-panel [data-close]');end();assert state()['state']['turn']==1
def check_rise():
    assert any(e['type']=='awake' for e in state()['state']['history'][0]['events'])
    assert not loc('.ink-call.ritual,.rising-walker').count()
    assert '무리 +1!' not in str(say())
def rush():
    drag(P,R);status('alone');check('지원 가능')
    drag('M',R);status('rush');check('2 : 1')
    assert not loc('#field-danger').is_visible()
    end();status('threat');assert loc('#field-danger').is_visible()
    drag(L,'에보라 정규군');drag('M',L);status('escape');assert not loc('#field-danger').is_visible()
    end();status('rise');check_rise()
    drag(L,'포르투 정규군');drag(E,'포르투 정규군');end();status('early')
    assert state()['state']['conquered']['PRT']
def rite():
    click('M');status('selected');click('PRT2');check('도착 즉시 소환')
    end();status('awaken');check_rise();assert state()['state']['turn']==2 and at(state()['state'],'PRT2')['kind']=='horde'
    click(E);click(R);check('1 : 1');status('invite');click(P);click(R)
    status('pincer');check('2 : 1');end();status('joined')
    assert state()['state']['conquered']['PRT'] and loc('.fresh-track').count()>0 and loc(P).count()==1
def spain():
    p.mouse.move(width/2,height/2);p.mouse.wheel(0,160);p.wait_for_timeout(160)
    p.wait_for_selector('#war-map:not(.travelling)')
    drag(P,'ESP3');drag(E,'ESP4');drag(L,'PRT2');drag('M','PRT0')
    status('relay');end();check_rise()
    drag(S,D);drag(SE,D);check('2 : 2');status('tie');end();status('stalemate');check('막힘')
    drag('M',S);end()
    drag(S,D);drag(SE,D);drag('M',D);status('win');check('3 : 2');end();status('counter');check('점령')
    drag(SE,V);status('cut');end();status('held');check('지원 차단')
    assert loc('마드리드 좀비 무리').count()==1
def keyboard():
    p.keyboard.press('m');p.keyboard.press('Enter');p.keyboard.press('Tab');p.keyboard.press('Enter')
    status('keys');assert state()['mageTo']=='PRT2'
    p.keyboard.press('z');assert not state()['mageTo']
    p.keyboard.press('h');assert loc('#field-panel').is_visible()
    p.keyboard.press('Escape');assert not loc('#field-panel').is_visible()
    click('#field-compass');click('#field-zoom [data-camera="world"]');p.wait_for_timeout(250);status('world')
    click('#field-compass');click('#field-zoom [data-camera="mage"]')
    click('#field-compass');click('#restart-game');click('#restart-cancel');assert not loc('#field-zoom').is_visible()
    drag('M','PRT2');end();click('#field-compass');click('#restart-game');click('#restart-confirm');assert state()['state']['turn']==1
def normal():
    drag(P,R);drag('M',R);end();drag(L,'PRT2')
    prev=state();reload();assert state()==prev;check('체포')
    if not offline:
        boot(p,base+'?practice=1')
        assert not loc('#field-danger').is_visible()
        drag(P,R);p.goto(base);p.wait_for_timeout(450)
        assert state()==prev;check('체포')
    end();assert state()['state']['ending']=='caught';end();assert state()['state']['turn']==1
def joined_attack():
    # The end of the dashed branch must be on the visible move shaft, not
    # the city, even if the mage shares the attacker's starting position.
    xy=p.evaluate("""()=>{
      const help=document.querySelector('#war-orders .field-order.help[data-joins]:not(.hostile)');
      if(!help)return null;
      const id=help.dataset.joins;
      const shaft=document.querySelector('#war-orders [data-command="'+id+'"] .field-order, #war-orders [data-actor="'+id+'"][data-route=move] .field-order');
      if(!shaft)return null;
      const end=help.getPointAtLength(help.getTotalLength());
      const [x,y,c,d,X,Y]=shaft.getAttribute('d').slice(1).split(/[Q ,]+/).map(Number);
      const gap=Math.hypot(end.x-(x+2*c+X)/4,end.y-(y+2*d+Y)/4);
      return [gap,Math.hypot(X-end.x,Y-end.y),shaft.getAttribute('marker-end'),help.getAttribute('marker-end')];
    }""")
    assert xy and xy[0]<.1 and xy[1]>4 and 'tip-' in xy[2] and 'gem-' in xy[3],xy
    print('Midpoint gap and distance to tip',xy,flush=True)
def trace_order(name):
    values=p.evaluate("""() => {
        const paths=[...document.querySelectorAll('#war-orders .field-order')], labels=[...document.querySelectorAll('.field-name.major')];
        const clashes=[];
        for(const path of paths) for(const label of labels){
            const box=label.getBBox(),len=path.getTotalLength();
            for(let i=0;i<=len;i+=2){
                const {x,y}=path.getPointAtLength(i);
                if(x>box.x && x<box.x+box.width && y>box.y && y<box.y+box.height){
                    clashes.push([path.dataset.side,label.textContent]);break;
                }
            }
        }
        const overlap=(r,s)=>Math.min(r.bottom,s.bottom)-Math.max(r.top,s.top)>3&&Math.min(r.right,s.right)-Math.max(r.left,s.left)>3;
        const name=labels.find(x=>x.textContent.includes('리스본')),areas=[...document.querySelectorAll('.field-total rect,.ink-call path,.field-piece .hit')];
        const cover=name ? areas.filter(x=>overlap(name.getBoundingClientRect(),x.getBoundingClientRect())).map(x=>x.parentNode.getAttribute('class')) : ['missing'];
        return {clashes,cover,n:paths.length, support:paths.filter(x=>x.classList.contains('help')&&!x.classList.contains('hostile')).length}
    }""")
    print('Geometry',name,values,flush=True)
    if name in ('pincer','rush','danger'):
        joined_attack()
        assert values['support']==1
        assert not values['clashes'] and not values['cover'],values
def extra():
    drag(P,R);drag('M',R);drag(P,'ESP3')
    assert 'mage' not in state()['draft']
    click('#undo-order');assert state()['draft']['mage']['type']=='support'
    click('#field-menu');click('#field-panel [data-pane="guide"]')
    assert '판정' in loc('#field-content').inner_text()
    click('#field-panel [data-close]')
    p.goto(base+'?mode=examples')
    p.wait_for_selector('#phase-action:enabled');click('#phase-action')
    assert not loc('#campaign').is_visible()
def fleet():
    # Start from a purpose-built fixture in a disposable profile. Never inject it into an existing session.
    data=p.evaluate("""async () => {
      const {createCampaign,occupantMap}=await import('./campaign-rules.mjs?v=33');
      const w=await (await fetch('./campaign-map.json')).json();
      const s=createCampaign(w);
      for(const u of Object.values(s.units))if(u.home==='DEU'&&u.at!=='SEA08')delete s.units[u.id];
      const z=occupantMap(s).PRT1; s.turn=9;s.mage=z.at="DEU8";s.owners.DEU8=z.home;
      sessionStorage.setItem("zww.drill.1",JSON.stringify({state:s,draft:{}}));
      return w.regions.DEU8.name;
    }""")
    reload()
    source=data+' 좀비 무리'
    # The East Prussian marker moved to the centre of the merged district.
    p.mouse.move(width/2,height*.47);p.mouse.wheel(0,161);p.wait_for_timeout(100)
    p.wait_for_selector('#war-map:not(.travelling)')
    drag(source,'발트해 잠수함');drag('M','발트해 잠수함')
    status('navy');check('2 : 1');end();status('converted')
    assert not state()['state']['fallen']['DEU']['deployed']
    end();assert state()['state']['turn']==11
def start_again():
    click('#field-compass');click('#restart-game');click('#restart-confirm')
    assert state()['state']['turn']==1
def blind_clean():
    leaks=p.evaluate("""() => {
        const q=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)];
        const found=all('.person-order,.review-line,#human-count:not([hidden]),.field-order.hostile,.field-order-under.hostile,.field-order.retreat,.field-order.blocked,.field-total,.human-guard,[data-human-order],.enemy-list,#field-danger:not([hidden]),#end-turn.risky,#end-turn[aria-description]').map(e=>e.outerHTML.slice(0,100));
        for(const g of all('.field-piece.asset-human')){
            if(g.hasAttribute('aria-description')||g.querySelector('title').textContent!==g.getAttribute('aria-label'))found.push(g.outerHTML.slice(0,150));
        }
        for(const node of all('#field-info,#war-drag,#field-note,#risk-focus,#war-signals,#field-ending,#field-content .field-row')){
            if(/예상|수비 성공|전투력|함락|점령 실패|체포|퇴각|지원 끊김|반격 중|[0-9] *: *[0-9]/.test(node.textContent))found.push(node.textContent);
        }
        return found;
    }""")
    assert not leaks,leaks
def inspect_enemy(unit,visible,description):
    if not phone:p.mouse.move(*point(unit));p.wait_for_timeout(80)
    assert loc(unit).get_attribute('aria-description')==(description if visible else None)
    click(unit)
    assert loc('#field-info').is_visible()
    assert (description in loc('#field-info').inner_text())==visible,loc('#field-info').inner_text()
    if not visible:blind_clean()
    click('#field-info .icon-button')
def check_log(visible):
    click('#show-report')
    assert loc('.enemy-list .field-row').count()==(128 if visible else 0)
    if visible:
        click('.enemy-list summary')
        actions=loc('.enemy-list .field-row small').all_text_contents()
        assert actions.count('대기')==128 and sum('지원' in x for x in actions)==0
        assert sum(x.startswith('공격 →') for x in actions)==0
    else:blind_clean()
    click('#field-panel [data-close]')
def observe_mode(visible):
    check_mode='shown' if visible else 'hidden'
    assert state()['orderVisibility']==check_mode
    if visible:
        assert loc(R).get_attribute('data-human-order')=='hold'
        assert loc('.human-guard').count()>=1
    else:blind_clean()
def open_picker():
    click('#field-compass');click('#restart-game')
    assert loc('#restart-dialog').is_visible()
def test_modes():
    games=[]
    for visible in (True,False):
        mode='shown' if visible else 'hidden'
        if not visible:
            click('#end-turn');assert loc('#restart-dialog').is_visible()
            click('#mode-hidden');click('#restart-confirm')
        observe_mode(visible)
        inspect_enemy(R,visible,'대기')
        check_log(visible)
        click(P);click(R)
        assert loc('.field-order[data-side="zombie"]').count()==1
        if visible:check('1 : 1')
        else:blind_clean()
        click('#undo-order');assert not state()['draft'];observe_mode(visible)
        check_log(visible)
        if not visible:blind_clean()
        drag(P,R);drag('M',R)
        if visible:check('2 : 1')
        else:blind_clean()
        assert loc('.field-order.help[data-side="mage"]').count()==1
        drag(P,'PRT2');assert 'mage' not in state()['draft']
        if not visible:blind_clean()
        click('#undo-order')
        assert state()['draft']['mage']['type']=='support'
        if not visible:blind_clean()
        prev=state();reload();assert state()==prev
        if visible:
            check('2 : 1')
            assert not loc('#field-danger').is_visible()
        else:
            blind_clean()
            click('#find-hordes');blind_clean();click('#field-panel [data-close]')
            click('M');blind_clean();click('#field-info .icon-button')
        end()
        if visible:check('적 진입')
        else:blind_clean()
        end()
        assert state()['state']['ending']=='caught'
        assert '체포' in loc('#field-ending').inner_text()
        assert not loc('.field-order,.human-guard').count()
        click('#show-report');text=loc('#field-content').inner_text()
        assert '리스본 → 에보라 퇴각' in text and '주술사' in text and '2 대 1' in text,text
        click('#field-panel [data-close]')
        games.append((prev['state'],prev['draft'],state()['state']))
        print('caught, reload, report',mode,flush=True)
    assert games[0]==games[1]
    click('#end-turn');assert loc('#mode-hidden').is_checked();click('#restart-confirm')
    observe_mode(False)
    # A move aimed at the SAME tile, then at the enemy's source, must not reveal the counterattack.
    drag(P,R);drag('M',R);blind_clean();end();blind_clean()
    inspect_enemy('에보라 정규군',False,'공격 → 포르투')
    drag(L,'PRT1');blind_clean()
    assert next(iter(state()['draft'].values()))['to']=='PRT1'
    drag(L,'에보라 정규군');blind_clean()
    assert next(iter(state()['draft'].values()))['to']=='PRT2'
    click('#undo-order');blind_clean();prev=state()
    open_picker();click('#mode-shown');click('#restart-cancel');assert state()==prev;blind_clean()
    open_picker();click('#mode-shown');click('#restart-confirm');reload();observe_mode(True)
    drag(P,R);drag('M',R);end()
    assert loc('.field-order.hostile').count()
    inspect_enemy('에보라 정규군',True,'공격 → 포르투')
    drag(L,'PRT1');assert prev['draft']==state()['draft'] and prev['state']==state()['state']
    assert loc('.field-order.hostile').count()
    print('same-target attack hidden or shown, cancellation, new game, restore and identical adjudication',flush=True)
def fresh_hidden():
    observe_mode(False);check_log(False)
    drag(P,R);drag('M',R);blind_clean()
    prev=state();reload();assert state()==prev;blind_clean()
    end();blind_clean()
    assert loc('에보라 정규군').count()
def legacy():
    for key in ['zww.campaign.1','zww.lantern.1','zww.dusk.1','zww.ink.1','zww.tide.1','zww.wake.1','zww.review.1','zww.atlas.1','zww.dispatch.1']:
        drag(P,R)
        saved=p.evaluate("""k=>{
          const original=JSON.parse(localStorage.getItem('zww.drill.1'));
          delete original.orderVisibility;delete original.state.origin;delete original.state.difficulty;
          localStorage.setItem(k,JSON.stringify(original));
          localStorage.removeItem('zww.drill.1');
          return JSON.stringify(original);
        }""",key)
        reload()
        assert not loc('#restart-dialog').is_visible() and loc('.human-guard').count()
        check('1 : 1')
        drag('M',R);check('2 : 1');observe_mode(True)
        assert p.evaluate("k=>localStorage.getItem(k)",key)==saved
        start_again()
def terrain():
    rite();p.wait_for_timeout(2550)
    old=state()['state']['owners']
    assert len({old[key] for key in ['PRT0','PRT1','PRT2']})==2
    def check_map():
        results=p.evaluate("""() => {
            const paint=id=>getComputedStyle(document.querySelector('.field-land[data-tile="'+id+'"]')).fill;
            const borders=['.district-seam','.coast-seam','.field-sea-border'].map(cls=>{
                const nodes=[...document.querySelectorAll(cls)];
                const style=getComputedStyle(nodes[0]);
                return [style.stroke,style.strokeWidth,style.vectorEffect,nodes.filter(e=>{
                    const rect=e.getBoundingClientRect();
                    return rect.right>0&&rect.left<innerWidth&&rect.bottom>0&&rect.top<innerHeight;
                }).length];
            });
            return {borders,soil:['PRT0','PRT1','PRT2','ESP0','ESP3'].map(paint),water:getComputedStyle(document.querySelector('.field-sea')).fill};
        }""")
        print('map', [b[1] for b in results['borders']],results['soil'][:3],flush=True)
        assert p.evaluate("""() => {
          const boxes=[...document.querySelectorAll('[data-pawn][aria-label*="좀비 무리"] .hit')].map(n=>n.getBoundingClientRect());
          return boxes.every((a,i)=>boxes.slice(i+1).every(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)<3 || Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)<3));
        }""")
        assert results['soil'][:3]==['rgb(98, 99, 53)']*3
        assert results['soil'][3:]==['rgb(89, 111, 130)','rgb(55, 49, 45)']
        assert not loc('#war-rivers,.relief,.ocean-art,#ink-range,#ink-cedars,#ink-ripple').count()
        assert len(set(results['soil']+[results['water']]))==4
        assert len(set(x[0] for x in results['borders']))==3
        for stroke,w,vector,n in results['borders']:
            assert stroke!='none' and float(w.replace('px',''))>0 and vector=='non-scaling-stroke'
        return results
    check_map()
    click('#field-compass')
    for direction in ['in','out','out','out','out','out','world']:
        click('#field-zoom [data-camera="'+direction+'"]')
        result=check_map()
    assert all(r[-1]>0 for r in result['borders'])
def refresh_board(place,level='normal',visibility='hidden'):
    if state()['state']['ending']:click('#end-turn')
    else:open_picker()
    assert loc('#origin-board .origin-pin').count()==6
    pin='.origin-pin[data-origin="'+place+'"]'
    click(pin)
    assert loc(pin).get_attribute('aria-pressed')=='true'
    assert loc('#origin-name').inner_text() in loc('#origin-preview').get_attribute('aria-label')
    assert not loc('#restart-dialog .field-order,#restart-dialog [data-human-order],#restart-dialog .human-guard').count()
    click('#level-'+level);click('#mode-'+visibility);click('#restart-confirm')
    first=state()
    assert first['orderVisibility']==visibility and first['state']['difficulty']==level
    assert first['state']['origin']==first['state']['mage']==place and place not in first['state']['graves']
    assert len([u for u in first['state']['units'].values() if u['kind']=='horde' and u['home']==u['at']==place])==1
    assert place=='PRT1' or 'PRT1' in first['state']['graves']
    if visibility=='hidden':blind_clean()
    return first
def starts():
    cases=[('PRT1','PRT2'),('ESP5','ESP2'),('ESP5','FRA1'),('SWE1','NOR1'),('CHN1','CHN3'),('RHO1','MOZ1'),('USA3','MEX1')]
    for i,(origin,rite_at) in enumerate(cases):
        level='hard' if i in [0,3,4,6] else 'normal'
        opening=refresh_board(origin,level)
        reload();assert state()==opening
        assert not loc('#restart-dialog').is_visible()
        assert loc('#war-map .field-piece[data-mage]').count()==1
        blind_clean()
        if phone:
            rect=loc('M').bounding_box()
            assert rect['width']>=40 and rect['height']>=40,(origin,rect)
        drag('M',rite_at)
        assert state()['mageTo']==rite_at,(origin,rite_at,state()['mageTo'],say())
        blind_clean();end();blind_clean();end();blind_clean()
        now=state()['state']
        assert now['turn']==3 and not now['ending'] and rite_at not in now['graves']
        assert len([u for u in now['units'].values() if u['kind']=='horde'])==2
        if origin=='ESP5':
            if rite_at=='ESP2':
                drag('오비에도 좀비 무리','ESP0');drag('사라고사 좀비 무리','ESP0');drag('M','ESP0')
                expected='마드리드 점령 - 3 대 2'
            else:
                if not phone:
                    p.mouse.move(width/2,height/2);p.mouse.wheel(0,240);p.wait_for_timeout(250)
                drag('보르도 좀비 무리','FRA0');drag('M','FRA0')
                expected='파리 공격 막힘 - 2 대 4'
            blind_clean();end();click('#show-report')
            assert expected in loc('#field-content').inner_text(),loc('#field-content').inner_text()
            click('#field-panel [data-close]')
        print('opening',origin,rite_at,level,'turn',state()['state']['turn'],flush=True)
    # Check the opposite combination, including the real support on this board.
    new_game=refresh_board('ESP5','hard','shown')
    assert loc('.field-order.hostile.help').count()>=2
    inspect_enemy('마드리드 정규군',True,'수비 지원 → 발렌시아')
    reload();assert state()==new_game and loc('.field-order.hostile.help').count()>=2
    concealed=refresh_board('ESP5','hard','hidden')
    assert new_game['state']==concealed['state'];blind_clean()
    inspect_enemy('마드리드 정규군',False,'수비 지원 → 발렌시아')
    drag('사라고사 좀비 무리','ESP0');blind_clean()
    print('Hard: enemy support concealed on approach, visible by default in open mode',flush=True)
def replace_drag():
    refresh_board('PRT1')
    drag('M','PRT2');drag(P,R)
    before=state()
    assert before['mageTo']=='PRT2'
    u=loc(P).get_attribute('data-pawn')
    assert before['draft'][u]['to']=='PRT0'
    def fixed(unit):
        return p.locator('#war-orders [data-command="'+unit+'"] .field-order').first.is_visible()
    def test_one(pawn,case):
        unit=u if pawn==P else 'mage'
        other='mage' if unit==u else u
        old=state()
        assert fixed(unit) and fixed(other)
        a=point(pawn);target=point('PRT2' if unit==u else 'PRT0')
        if phone:session=c.new_cdp_session(p)
        def event(k,pt=None):
            if phone:
                session.send("Input.dispatchTouchEvent",{"type":"touch"+k,"touchPoints":[] if not pt else [{'x':pt[0],'y':pt[1],'id':0}]})
            elif k=='Start':p.mouse.move(*pt);p.mouse.down()
            elif k=='Move':p.mouse.move(*pt)
            elif k=='Cancel':p.keyboard.press('Escape');p.mouse.up()
            else:p.mouse.up()
            p.wait_for_timeout(32)
        def shades():
            return p.evaluate("""()=>{
              const style=q=>getComputedStyle(document.querySelector(q));
              const colors=['ESP0','PRT2','PRT1','SEA03'].map(id=>style('#war-world [data-tile="'+id+'"]').fill);
              return {colors,dim:document.querySelectorAll('#war-map.ordering .off-route').length};
            }""")
        initial=shades()
        event('Start',a)
        assert not fixed(unit) and fixed(other)
        for step in ([.11,.48,.77,1] if phone else [.007,.18,.51,.78,1]):
            at=[round(a[j]+step*(target[j]-a[j])) for j in range(2)]
            event('Move',at)
            live=loc('#war-drag .field-order')
            assert live.count()==1,(case,unit,step,at,say())
            xy=live.evaluate('e=>{const n=e.getPointAtLength(e.getTotalLength());return [n.x,n.y]}')
            assert max(abs(at[i]-xy[i]) for i in range(2))<1.5,(xy,at)
            assert not fixed(unit) and fixed(other)
            blind_clean()
        focus=shades()
        assert focus['dim']>0 and focus['colors'][0]!=initial['colors'][0] and focus['colors'][3]!=initial['colors'][3],focus
        assert initial['colors'][1:3]==focus['colors'][1:3]
        assert loc('#war-map.ordering .field-piece.selected:not(.off-route)').count()==1
        assert loc('#war-map.ordering .field-land.available[data-tile="PRT2"]').count()
        assert loc('#war-map.ordering .field-land:not(.available)[data-tile="ESP0"]').count()
        if case=='invalid':event('Move',[32,36])
        event('Cancel' if case=='cancel' else 'End')
        if phone:session.detach()
        p.wait_for_timeout(90)
        assert shades()==initial
        assert not loc('#war-drag .field-order').count()
        assert fixed(unit) and fixed(other)
        blind_clean()
        if case!='ok':
            assert state()==old,(case,state()['draft'],state()['mageTo'])
        elif unit==u:
            assert state()['mageTo']==old['mageTo'] and state()['draft'][unit]['to']=='PRT2'
        else:
            assert state()['draft'][other]==old['draft'][other] and state()['draft']['mage']['to']=='PRT0'
        print('drag',unit,case,'preserved partner',flush=True)
    for unit in [P,'M']:
        for name in ['cancel','invalid','ok']:test_one(unit,name)
        click('#undo-order');assert state()==before
    click(P);click('PRT2');assert state()['draft'][u]['to']=='PRT2'
    blind_clean()

def journal():
    click('#show-report')
    body=loc('#field-content').inner_text()
    click('#field-panel [data-close]')
    return body
def issue(actor,name):
    click(actor)
    assert loc('#field-info').is_visible()
    click('#field-info summary')
    target=loc('#field-info .field-row').filter(has_text=name).first
    target.scroll_into_view_if_needed()
    (target.tap if phone else target.click)()
    p.wait_for_timeout(100)
def at(board,loc):
    return next((u for u in board['units'].values() if u['at']==loc),None)
def verify_route():
    previous=None
    for visibility in ('shown','hidden'):
        reset=refresh_board('ESP5','hard',visibility)
        click('M')
        rect=loc('#field-info').bounding_box()
        for site in ['ESP2','ESP7','FRA1']:
            x,y=point(site)
            assert not(rect['x']<=x<=rect['x']+rect['width'] and rect['y']<=y<=rect['y']+rect['height']),(site,rect,x,y)
            assert p.evaluate('([x,y])=>!!document.elementFromPoint(x,y)?.closest("#war-map")',[x,y])
        click('ESP2')
        drag('사라고사 좀비 무리','ESP7')
        assert state()['mageTo']=='ESP2'
        assert loc('#find-mage.is-planned').count()==1 and loc('#find-hordes.all-planned').count()==1
        saved=state();reload();assert state()==saved
        if visibility=='hidden':blind_clean()
        end()
        assert at(state()['state'],'ESP2')['kind']=='horde'
        drag('바르셀로나 좀비 무리','ESP5')
        if visibility=='hidden':blind_clean()
        end()
        current=state()['state']
        assert current['owners']['ESP5']=='human' and at(current,'ESP5')['home']=='ESP'
        body=journal()
        assert '사라고사 상실 - 1 대 2' in body and '양측이 위치를 지켰습니다.' not in body,body
        if visibility=='hidden':
            assert '인간 명령 /' not in body and current==previous
        previous=current
        print('Zaragoza',width,visibility,rect,current['turn'],body[:90].replace('\n',' / '))
def gulf():
    for level,visibility in [('normal','shown'),('hard','hidden')]:
        refresh_board('USA3',level,visibility)
        issue('뉴올리언스 좀비 무리','멕시코만')
        end()
        assert at(state()['state'],'SEA16')['kind']=='bridge'
        issue('M','나소')
        assert state()['mageTo']=='BWI1'
        rec=state();reload();assert state()==rec
        if visibility=='hidden':
            blind_clean()
            assert '붕괴' not in str(say())
        else:check('다리 붕괴 위험')
        end()
        assert state()['state']['mage']=='USA3' and at(state()['state'],'SEA16')['kind']!='bridge'
        assert '다리 붕괴 - 이동 실패' in journal()
        issue('M','몬테레이');end()
        assert at(state()['state'],'MEX1')['kind']=='horde'
        assert not state()['state']['ending']
        print('Gulf: collapse, stranded mage, Monterrey recovery',level,visibility)
def load_fixture(saved,key='zww.drill.1'):
    p.evaluate("""([blob,key])=>{localStorage.removeItem('zww.drill.1');localStorage.setItem(key,JSON.stringify(blob))}""",[saved,key])
    reload()
def verify_endgame():
    import json
    for level,visibility in [('normal','shown'),('hard','hidden')]:
        script="import {lastStand} from './tests/final-front.mjs';console.log(JSON.stringify(lastStand('BWI','"+level+"')));"
        game=json.loads(subprocess.check_output(['node','--input-type=module','-e',script],cwd=project))
        load_fixture({'state':game,'orderVisibility':visibility,'draft':{},'mageTo':None})
        assert len(state()['state']['conquered'])==119
        def command_at(place,destination):
            who=at(state()['state'],place)['id']
            click('#find-hordes')
            issue('#field-content [data-unit="'+who+'"]',destination)
        command_at('COL1','킹스턴')
        assert next(iter(state()['draft'].values()))['to']=='BWI0'
        end()
        assert not state()['state']['ending'] and len(state()['state']['conquered'])==119
        assert at(state()['state'],'BWI0')['kind']=='horde'
        command_at('GTM0','벨리즈');command_at('MEX2','벨리즈')
        old=state()
        assert len(old['draft'])==2 and any(o['type']=='support' for o in old['draft'].values())
        reload();assert state()==old
        end()
        final=state()
        assert final['state']['ending']=='won' and len(final['state']['conquered'])==120
        assert '120 / 120' in loc('#field-ending').inner_text()
        assert not loc('#war-orders .field-order').count()
        assert '세계의 모든 대표 거점을 정복' in journal()
        reload();assert state()==final and loc('#field-ending').is_visible()
        if visibility=='hidden':
            click('#retry')
        else:end()
        fresh=state()
        assert fresh['orderVisibility']==visibility and fresh['state']['difficulty']==level and fresh['state']['origin']==game['origin']
        assert fresh['state']['turn']==1 and not fresh['state']['ending']
        assert not fresh['draft'] and not fresh.get('repeat') and not fresh['mageTo'] and not fresh['state']['history']
        assert fresh['state']['conquered']=={} and at(fresh['state'],'BWI0')==None
        assert at(fresh['state'],'BWI3')['kind']=='army'
        assert not any(v['kind']=='bridge' for v in fresh['state']['units'].values())
        print('Synthetic 119 -> landing -> Belize -> 120 -> reload -> restart',level,visibility)
def ink_save():
    game=refresh_board('ESP5','hard','hidden')
    drag('M','ESP2');drag('사라고사 좀비 무리','ESP7')
    old=state();s=old['state']
    for a,b in [('BWI3','BWI0'),('USA7','USA8')]:
        at(s,a)['at']=b;s['owners'][a]=None;s['owners'][b]='human'
    load_fixture(old,'zww.ink.1')
    assert not loc('#restart-dialog').is_visible()
    assert loc('#find-mage.is-planned').count()==1
    blind_clean()
    assert not state()
    end()
    now=state()
    assert now['state']['origin']=='ESP5' and now['state']['difficulty']=='hard' and now['orderVisibility']=='hidden'
    assert now['state']['mage']=='ESP2' and at(now['state'],'ESP7')['kind']=='horde'
    assert at(now['state'],'BWI3')['kind']=='army' and not at(now['state'],'BWI0')
    assert at(now['state'],'USA7')['kind']=='militia' and not at(now['state'],'USA8')
    assert p.evaluate("JSON.parse(localStorage.getItem('zww.ink.1'))")==old
    print("Prior Ink payload preserved, two garrisons migrated, draft executed")
def verify_pan():
    def edge(full=False):
        loc('#war-map').evaluate("e=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))")
        dims=p.evaluate("""() => {
          const m=document.querySelector('#war-world').getScreenCTM();
          const tx=document.querySelector('#war-print rect').getScreenCTM();
          return [m.e-180*m.a,m.e+180*m.a,m.f-112*m.d,m.f+82.56*m.d,m.a,tx.e-m.e,tx.f-m.f,tx.a-m.a];
        }""")
        l,r,t,b,k,dx,dy,dk=dims
        assert max(abs(dx),abs(dy),abs(dk))<.01
        if full:
            assert abs((l+r)/2-width/2)<.7 and abs((t+b)/2-height/2)<.7
            assert l>-.5 and t>-.5 and r<=width+.5 and b<=height+.5,dims
        else:assert l<.5 and r>=width-.5 and t<.5 and b>=height-.5,dims
        return dims
    def pan(x,y,dx,dy):
        if phone:
            session=c.new_cdp_session(p)
            for phase,points in [('Start',[{'x':x,'y':y,'id':0}]),('Move',[{'x':x+dx,'y':y+dy,'id':0}]),('End',[])]:
                session.send("Input.dispatchTouchEvent",{"type":"touch"+phase,"touchPoints":points})
            session.detach()
        else:
            p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+dx,y+dy,steps=4);p.mouse.up()
        p.wait_for_timeout(105)
    old=state()
    assert loc('#campaign').evaluate("e=>getComputedStyle(e,'::after').backgroundImage")=='none'
    assert loc('#war-world #war-print').count()==1
    before=edge();pan(85,185,70,55);after=edge()
    assert abs((after[0]-before[0])-70)<1 and abs((after[2]-before[2])-55)<1,(before,after)
    p.mouse.move(width*.47,height*.4)
    for _ in range(6):p.mouse.wheel(0,410);p.wait_for_timeout(120)
    edge()
    for _ in range(2):
        for fx,fy in [(1,1),(-1,-1),(1,-1),(-1,1)]:
            pan(65 if fx>0 else width-65,140 if fy>0 else height-140,fx*(width-130),fy*(height-280))
            edge()
    click('#field-compass');click('#field-zoom [data-camera="world"]')
    a=edge(True)
    pan(80,142,width-126,height-246);b=edge(True)
    assert a==b and state()==old
    p.mouse.move(width/2,height/2);p.mouse.wheel(0,-280);p.wait_for_timeout(160)
    if phone:
        # A partial zoom from the full atlas keeps the short side centred
        # until the user has enlarged the map enough to fill the screen.
        k,x,y=loc('#war-world').evaluate('e=>{let m=e.getScreenCTM();return [m.a,m.e,m.f]}')
        assert 2<k/b[4]<2.15 and x-180*k<=.5 and x+180*k>=width-.5
        assert abs(y+(-112+82.56)*k/2-height/2)<.7
        p.mouse.wheel(0,-280);p.wait_for_timeout(160)
    edge()
    if phone:
        session=c.new_cdp_session(p)
        initial=edge()[4]
        def pair(d):
            return [{'x':width/2-d,'y':height*.31,'id':0},{'x':width/2+d,'y':height*.31,'id':1}]
        for phase,points in [('Start',pair(41)),('Move',pair(102)),('End',[])]:
            session.send("Input.dispatchTouchEvent",{"type":"touch"+phase,"touchPoints":points})
        session.detach()
        p.wait_for_timeout(150)
        assert edge()[4]>initial*1.5
    print('Mouse/touch pan bounds & grain transform',width,height,b)
def repeat():
    rite()
    p.mouse.move(width/2,height/2);p.mouse.wheel(0,160);p.wait_for_timeout(340)
    drag(P,'ESP3');drag(E,'ESP4');drag(L,'PRT2');drag('M','PRT0')
    rec=state()
    assert len(rec['draft'])==3 and rec['mageTo']=='PRT0'
    reload();assert state()==rec
    end()
    p.mouse.move(width/2,height/2);p.mouse.wheel(0,160);p.wait_for_timeout(310)
    drag(S,D);drag(SE,D)
    prev=state()['draft'];end()
    assert '동률' in loc('#field-flash').inner_text()
    assert state()['repeat']==prev
    reload()
    click('#find-hordes');click('#repeat-orders')
    assert state()['draft']==prev
    click('#undo-order');assert not state()['draft']
    print('Recall pairs only, restore 3 horde orders + mage, one-step undo')
def endurance():
    import statistics
    results=p.evaluate("""async () => {
      const b=document.querySelector('#end-turn'),times=[],sizes=[];
      for(let i=0;i<150;i++){
        if(b.disabled)throw Error("locked on "+i);
        const t=performance.now();b.click();document.querySelector('#apply-turn').click();times.push(performance.now()-t);
        if(i%4===3||i===149){
          await new Promise(requestAnimationFrame);
          sizes.push([document.querySelectorAll('*').length,localStorage.getItem("zww.drill.1").length,
                      document.querySelector('#war-calendar').dataset.phase,i+2]);
        }
      }
      return {times,sizes};
    }""")
    rec=state()
    assert rec['state']['turn']==151 and len(rec['state']['history'])==24
    sizes=results['sizes']
    # Compare every repeat of each season after the 24-turn history is full.
    # Snow has more marks than dust. Comparing spring to winter masks real leaks.
    assert sizes[-1][3]==151
    for phase in ['autumn','winter','spring','summer']:
        series=[row for row in sizes if row[2]==phase and row[3]>=40]
        assert len(series)>=6,(phase,sizes)
        assert max(s[0] for s in series)<=series[0][0]+10,series
        assert max(s[1] for s in series)<=series[0][1]+256,series
        print('stable board',phase,'DOM',series[0][0],series[-1][0],'turns',series[0][3],series[-1][3])
    assert sizes[-1][1]<=next(row[1] for row in sizes if row[3]>=40)+256,sizes
    reload();assert state()==rec
    print('150 uninterrupted turns / median JS ms (first,last 30)',statistics.median(results['times'][:30]),statistics.median(results['times'][-30:]),'DOM / payload chars',sizes[-1])
def dense():
    game=state()
    game['state']=p.evaluate("""s=>{
      const occupied=new Set(Object.values(s.units).map(u=>u.at));
      let n=0;
      for(const at of Object.keys(s.owners)){
        if(occupied.has(at)||s.owners[at]||/^(PRT|ESP|FRA)/.test(at))continue;
        let id='u'+s.nextUnit++;
        s.owners[at]=s.origin;
        s.units[id]={kind:'horde',id,at,home:s.origin};
        if(++n===100)break;
      }
      return s;
    }""",game['state'])
    load_fixture(game)
    assert len([u for u in game['state']['units'].values() if u['kind']=='horde'])==101
    click('#find-hordes')
    assert loc('#field-content [data-unit]').count()==101
    click('#field-panel [data-close]')
    click('#field-compass');click('#field-zoom [data-camera="world"]')
    assert loc('#war-map.atlas .field-cluster').count()
    assert not loc('.field-order').count()
    counts=p.evaluate("""async () => {
       let records=[];
       for(let i=0;i<30;i++){
         const btn=document.getElementById('end-turn');
         if(btn.disabled||btn.title!=='턴 진행')throw Error('locked or lost at '+i);
         const t=performance.now();btn.click();document.querySelector('#apply-turn').click();
         const s=JSON.parse(localStorage.getItem('zww.drill.1')).state;
         records.push([s.turn,Object.values(s.units).length,document.querySelectorAll('*').length,Math.round(performance.now()-t)]);
         if(i%3===0)await new Promise(requestAnimationFrame);
       }
       return records;
    }""")
    rec=state();assert len(rec['state']['history'])==24 and rec['state']['turn']==31
    reload();assert state()==rec
    print('Dense synthetic start with 101 hordes / samples [turn, units, DOM, ms]',counts[::7])
def icons():
    refresh_board('PRT1','normal','hidden')
    click(P);click('#field-info .field-actions button')
    assert loc('.own-guard').count()==1 and loc('#find-hordes.all-planned').count()==1
    drag(P,R)
    assert loc('#war-orders .attack-sign').count()==1
    check('지원 가능 +1')
    drag('M',R)
    joined_attack()
    assert loc('.field-order.help').count()==1 and loc('.mage-seal').count()==1
    click(P)
    assert loc('#war-orders .order-focus').count()==1 and loc('#war-orders .order-muted').count()==1
    click('ESP3')
    assert '지원 1개 해제' in loc('#field-flash').inner_text()
    assert not loc('#war-orders [data-joins],#find-mage.is-planned').count()
    assert not loc('#war-orders .attack-sign').count()
    blind_clean()
    print('Hold, attack, support, focus and withdrawn support marked independently')
def clock_check():
    drag(P,'PRT2');end()
    assert state()['state']['graves']['PRT2']['due']==3
    click(E);assert '2턴' in loc('#field-info .grave-time').inner_text()
    click('#field-info .icon-button')
    rec=state();reload();assert state()==rec
    end();click(E);assert '1턴' in loc('#field-info .grave-time').inner_text()
    click('#field-info .icon-button')
    end();click(E);assert '비우면' in loc('#field-info .grave-time').inner_text()
    click('#field-info .icon-button')
    rec=state();reload();assert state()==rec
    issue(E,'세비야');end()
    latest=state()['state']
    assert 'PRT2' not in latest['graves']
    assert at(latest,'PRT2')['home']=='PRT2' and at(latest,'ESP4')['home']=='PRT1'
    assert latest['mage']=='PRT1' and any(e['type']=='awake' and e['automatic'] for e in latest['history'][0]['events'])
    start_again();drag(P,'PRT2');end()
    issue(E,'세비야');end()
    assert not at(state()['state'],'PRT2')
    end()
    assert at(state()['state'],'PRT2')['kind']=='horde'
    print('Cemetery 2, 1, ready and immediate vacancy. Also clean turn 3 arrival without mage.')
def verify_review():
    initial=refresh_board('PRT1','normal','hidden')
    drag(P,R);drag('M',R);blind_clean()
    before=state()
    click('#end-turn')
    assert loc('#review-bar').is_visible() and loc('#end-turn').is_disabled()
    assert state()==dict(before,review={'turn':1,'index':0})
    def group():
        return loc('.review-line.primary').evaluate_all('rs=>rs.map(r=>[r.dataset.from,r.dataset.to,r.dataset.route])')
    assert sorted(group())==sorted([['PRT1','PRT0','help'],['PRT1','PRT0','move'],['PRT0','PRT2','retreat']]),group()
    joined_attack()
    assert loc('.review-line.primary .review-hit').count()==3
    assert '리스본 - 점령' in loc('#review-head').inner_text() and '2 : 1' in loc('#review-head').inner_text()
    assert '에보라 퇴각' in loc('#review-detail').inner_text()
    assert loc(P).count()==1 and loc(R).count()==1 and loc(L).count()==0
    visit=state()
    p.keyboard.press('z');p.keyboard.press('m');p.keyboard.press('h')
    click(P);assert loc('#field-info').is_hidden() and loc('#field-panel').is_hidden()
    assert state()==visit
    p.reload();p.wait_for_selector('#review-bar:visible');p.wait_for_timeout(125)
    assert state()==visit and len(group())==3
    joined_attack()
    click('#review-current');assert '주술사 지원' in loc('#review-items').inner_text()
    click('#review-close')
    open_picker();click('#restart-cancel')
    assert state()==visit and loc('#review-bar').is_visible()
    click('#apply-turn')
    assert 'review' not in state() and state()['state']['turn']==2 and loc(L).count()
    assert loc('#review-bar').is_hidden() and loc('#review-items').inner_text()==''
    assert not loc('.review-line').count()
    blind_clean()
    click('#end-turn')
    assert '체포' in loc('#review-head').inner_text() and loc('#field-ending').is_hidden()
    assert ['PRT2','PRT1','move'] in group() and not state()['state']['ending']
    click('#apply-turn');assert loc('#retry').is_visible() and state()['state']['ending']=='caught'
    reload();assert loc('#retry').is_visible()
    click('#retry');assert initial==state() and loc('#field-ending').is_hidden()
    reload();assert initial==state()
    drag(P,R);click('#end-turn')
    assert group()==[['PRT1','PRT0','blocked']] and '1 : 1' in loc('#review-head').inner_text()
    start_again();assert state()==initial and not loc('.review-line').count()
    # Two orders to different places produce independently selectable results.
    drag(P,R);drag('M','PRT2');click('#end-turn')
    assert '막힘' in loc('#review-head').inner_text() and not loc('#review-next').is_disabled()
    # A tap on the dimmed route itself brings this action forward.
    xy=loc('.review-line.secondary .review-hit').evaluate("""e=>{
        for(const v of [.41,.57,.25,.75]){
            const p=e.getPointAtLength(v*e.getTotalLength()).matrixTransform(e.getScreenCTM());
            if(document.elementFromPoint(p.x,p.y)===e)return [p.x,p.y];
        }
        return null;
    }""")
    assert xy
    (p.touchscreen.tap if phone else p.mouse.click)(*xy)
    p.wait_for_timeout(95)
    assert state()['review']['index']==1
    click('#review-prev')
    click('#review-next');second=state()
    assert second['review']['index']==1 and '무리 소환' in loc('#review-head').inner_text()
    p.reload();p.wait_for_selector('#review-bar:visible');p.wait_for_timeout(150)
    assert state()==second and '무리 소환' in loc('#review-head').inner_text()
    p.keyboard.press('ArrowLeft');assert state()['review']['index']==0
    click('#review-current');click('.review-entry:nth-child(2)')
    assert state()==second
    camera=lambda:loc('#war-world').evaluate('e=>e.getAttribute("transform")')
    first_view=camera()
    click('#field-compass');click('#field-zoom [data-camera="out"]')
    assert first_view!=camera()
    p.wait_for_selector('#war-map:not(.travelling)')
    manual_view=camera()
    click('#apply-turn')
    assert camera()==manual_view
    assert state()['state']['turn']==2 and loc(E).count() and not state()['state']['ending']
    assert not loc('.review-line').count()
    click('#find-hordes');click('.new-match')
    click('#restart-cancel')
    assert loc('#field-panel').is_visible() and state()['state']['turn']==2
    click('#field-panel [data-pane="guide"]')
    assert loc('.plate-thumb img').count()==6 and '판정' in loc('#field-content').inner_text()
    click('.guide-reference')
    assert loc('.guide-rule summary').count()>=17
    print('Both sides locked, retreat and defeat, blocked, summoning, cursor and retry after reload')
def verify_disclosure():
    init=refresh_board('PRT1','normal','hidden')
    assert loc('#restart-game').is_visible() and loc('#restart-game').inner_text().strip()=='다시 시작'
    assert loc('#campaign').get_attribute('data-phase')=='orders'
    drag(P,R);drag('M',R);blind_clean();prior=state()
    click('#end-turn')
    assert loc('#campaign').get_attribute('data-phase')=='results'
    assert '전원 대기' in loc('#human-count').inner_text()
    assert loc(R).get_attribute('data-human-order')=='hold' and '퇴각' in loc(R).get_attribute('aria-description')
    assert loc('#field-menu').evaluate("e=>e.getBoundingClientRect().right<document.querySelector('#restart-game').getBoundingClientRect().left")
    click('#show-report')
    assert loc('.person-order[data-kind=hold]').count()==128
    assert '리스본' in loc('.person-order').first.inner_text()
    click('.person-order:nth-child(2)')
    assert '인간 대기' in loc('#review-head').inner_text()
    waiting=state();p.reload();p.wait_for_selector('#review-bar:visible');p.wait_for_timeout(180)
    assert waiting==state() and '인간 대기' in loc('#review-head').inner_text()
    click('#show-report');click('.person-order:first-child')
    assert '대기 / 퇴각' in loc('#review-detail').inner_text()
    click('#restart-game');click('#restart-cancel')
    assert state()['state']==prior['state'] and loc('#review-bar').is_visible()
    click('#apply-turn')
    assert loc('#campaign').get_attribute('data-phase')=='orders'
    blind_clean()
    click('#end-turn')
    assert loc('에보라 정규군').get_attribute('data-human-order')=='move'
    assert '공격 → 포르투' in loc('에보라 정규군').get_attribute('aria-description')
    assert loc('.review-line[data-team=human][data-from=PRT2][data-to=PRT1]').count()
    click('#show-report')
    assert loc('.person-order[data-kind=move]').count()==1
    assert '공격 → 포르투' in loc('.person-order').first.inner_text()
    click('#review-close')
    click('#restart-game');click('#restart-confirm')
    assert state()==init
    blind_clean()
    refresh_board('ESP5','hard','hidden')
    blind_clean();click('#end-turn')
    assert loc('.review-line[data-team=human][data-route=help]').count()>=2
    click('#show-report')
    assert loc('.person-order[data-kind=support]').count()==4
    click('.person-order:first-child')
    assert '수비 지원' in loc('#review-detail').inner_text()
    click('#apply-turn')
    blind_clean()
    print('Hidden orders disclosed for review only, including wait, retreat, attack and support. Restart and reload tested.')
def board_readability():
    # The western tip and the central marker now target one playable coast.
    p.evaluate("localStorage.setItem('zww.nightfall.1','older game')")
    refresh_board('PRT1')
    assert loc('.field-land').count()==289 and loc('.field-sea').count()==65
    assert loc('.walk-strait').count()==11 and not loc('.field-land[data-tile="ESP1"]').count()
    for id in ['ESP2','ESP3','PRT0','PRT2']:
        x,y=point(id)
        assert x>=18 and x<=width-18 and y>48 and y<height-70,(id,x,y)
    def weights():
        return p.evaluate("['country-seam','district-seam'].map(a=>parseFloat(getComputedStyle(document.querySelector('#war-borders .'+a)).strokeWidth))")
    major,minor=weights()
    assert major>minor>0
    click('M')
    assert loc('.field-land.available[data-tile="ESP2"]').count()
    x,y=loc('#war-world').evaluate("e=>{const m=e.getScreenCTM(),p=new DOMPoint(-8.3,-54.5).matrixTransform(m); return [p.x,p.y]}")
    assert 0<x<width and 50<y<height-70,(x,y)
    (p.touchscreen.tap if phone else p.mouse.click)(x,y)
    p.wait_for_timeout(100)
    assert state()['mageTo']=='ESP2',(state()['mageTo'],say())
    blind_clean()
    reload();assert state()['mageTo']=='ESP2'
    blind_clean();end();blind_clean()
    after=state()['state']
    assert after['mage']=='ESP2' and 'ESP2' not in after['graves']
    assert len([u for u in after['units'].values() if u['kind']=='horde' and u['at']=='ESP2'])==1
    assert p.evaluate("localStorage.getItem('zww.nightfall.1')")=='older game'
    click('#field-compass');click('#field-zoom [data-camera="world"]')
    outer,inner=weights()
    assert major>outer>inner>0
    blind_clean()
    if not phone:
        # At this intermediate scale a submarine used to be looked up as a land capital.
        import math
        click('#field-compass');click('#field-zoom [data-camera="mage"]')
        p.mouse.move(width/2,height*.47)
        scale=lambda:loc('#war-world').evaluate('e=>e.getScreenCTM().a')
        for _ in range(4):
            k=scale()
            if k<9:break
            p.mouse.wheel(0,min(410,round(math.log(k/8)/.0026)));p.wait_for_timeout(160)
        assert 7<scale()<9
        point('발트해 잠수함');blind_clean()

def check_words():
    violations=p.evaluate("""() => {
      const dots = s=>s&&s.includes(String.fromCharCode(183));
      const errors=[];
      if(dots(document.title)||dots(document.body.innerText))errors.push('page');
      for(const node of document.querySelectorAll('[aria-label],[aria-description],[title],[alt],#war-map title')){
        for(const k of ['aria-label','title','aria-description','alt'])if(dots(node.getAttribute(k)))errors.push(k);
        if(node.localName==='title'&&dots(node.textContent))errors.push('svg:title');
      }
      return errors;
    }""")
    assert not violations,violations

def guide_check():
    c.set_offline(True)
    refresh_board('PRT1','normal','hidden')
    drag('M','PRT2')
    before=state()
    check_words();blind_clean()
    click('#field-menu');click('#field-panel [data-pane="guide"]')
    p.wait_for_selector('#guide-start:visible')
    p.wait_for_function("Array.from(document.querySelectorAll('.plate-thumb img')).every(i=>i.complete&&i.naturalWidth)")
    assert loc('.plate-thumb').count()==6
    check_words()
    panel=loc('#field-panel')
    assert panel.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
    assert panel.bounding_box()['width']>min(width*.86,940)
    plates=loc('.guide-tile').evaluate_all("""rows=>rows.map(row=>{
      const pic=row.querySelector('img'),caption=row.querySelector('p');
      const p=pic.getBoundingClientRect(),c=caption.getBoundingClientRect();
      return [pic.src.startsWith('data:image/jpeg;base64,'),pic.alt.length,pic.naturalWidth,
        p.width,parseFloat(getComputedStyle(caption).fontSize),p.right<=c.left||p.bottom<=c.top,
        Math.min(c.left,p.left),Math.max(c.right,p.right),row.scrollWidth<=row.clientWidth+1];
    })""")
    for record in plates:
        embedded,alt,pixels,line,font,separate,x,y,fits=record
        assert embedded and alt>8 and pixels>=640 and line>=(240 if width<570 else 160),record
        assert font>=15 and separate and x>=0 and y<=width and fits,record
    click('.guide-tile[data-scene="review"] .plate-thumb')
    box=loc('#guide-focus')
    assert box.is_visible() and '판정' in loc('#plate-name').inner_text()
    assert box.evaluate("e=>e.scrollWidth<=e.clientWidth+1&&e.querySelector('img').naturalWidth>0")
    check_words()
    if phone:click('.plate-next')
    else:p.keyboard.press('ArrowRight')
    assert '지도' in loc('#plate-name').inner_text()
    click('.plate-next');assert loc('.plate-next').is_disabled()
    if phone:click('.plate-close')
    else:p.keyboard.press('Escape')
    assert not box.is_visible() and panel.is_visible()
    click('.guide-reference')
    assert loc('.guide-rule').count()==20 and loc('.rule-picture').count()==20
    assert loc('.rule-picture').evaluate_all("""a=>a.every(svg=>svg.clientWidth>=76&&svg.getBBox().height>8&&[...svg.querySelectorAll('use')].every(use=>use.getBBox().height>2))""")
    for item in loc('.guide-rule summary').all():
        (item.tap if phone else item.click)()
        assert item.evaluate('s=>s.parentNode.open'),item.inner_text()
    check_words()
    assert panel.evaluate("e=>e.scrollWidth<=e.clientWidth+1")
    click('.guide-intro')
    assert panel.evaluate('e=>e.scrollTop')<=1
    click('#field-panel [data-close]')
    assert not panel.is_visible() and state()==before
    blind_clean()
    print('Offline guide, six images, 20 topics, reading width and state',width,height,min(round(row[3]) for row in plates))

def handoff():
    c.set_offline(True)
    opening=refresh_board('PRT1','normal','hidden')
    drag('M','PRT2');blind_clean()
    initial=state()
    # Open the older save on the same origin, with no new-format key.
    load_fixture(initial,'zww.atlas.1')
    assert loc('M').count()==1
    assert p.evaluate("JSON.parse(localStorage.getItem('zww.atlas.1'))")==initial
    assert loc('.field-order').count()
    p.locator('#end-turn').focus()
    p.keyboard.down('Enter')
    for _ in range(5):p.keyboard.down('Enter')
    p.keyboard.up('Enter')
    assert loc('#review-bar').is_visible() and not loc('#review-index').is_visible()
    assert state()['state']==opening['state'] and loc('#human-count').is_visible()
    assert loc(E).count()==0 and loc('.review-line.primary').count()
    check_words()
    waiting=state()
    p.reload()
    p.wait_for_selector('#review-bar:visible')
    p.wait_for_timeout(320)
    assert state()==waiting and loc('.review-line.primary').count()
    p.evaluate("""() => {
      const root=document.getElementById('campaign'),q=s=>document.querySelector(s);
      const frames=window.samples=[];
      function frame(){
        if(root.dataset.phase!=='update')return;
        frames.push([q('#turn-count').textContent,q('#passage-meter').style.transform,
          q('[data-mage]').getAttribute('transform'),!!q('#war-waves path'),
          q('#turn-passage').hidden,q('#field-dock').hidden,q('#end-turn').disabled,
          !!q('[data-human-order],.review-line'),q('#passage-from').textContent,q('#passage-to').textContent]);
        requestAnimationFrame(frame);
      }
      q('#apply-turn').addEventListener('click',()=>{frame();},{once:true});
    }""")
    if phone:
        pos=loc('#apply-turn').bounding_box()
        for _ in range(2):p.touchscreen.tap(pos['x']+pos['width']/2,pos['y']+pos['height']/2)
    else:
        loc('#apply-turn').focus()
        p.keyboard.down('Enter');p.keyboard.down('Enter');p.keyboard.up('Enter')
    p.wait_for_selector('#end-turn:enabled',timeout=5000)
    samples=p.evaluate('samples')
    assert len(samples)>=3,len(samples)
    assert len(set(a[2] for a in samples))>1 and len(set(a[1] for a in samples))>1
    assert any(a[3] for a in samples)
    assert all(a[0]=='1턴' and a[4:8]==[False,True,True,False] and a[8:]==['1턴','2턴'] for a in samples)
    assert state()['state']['turn']==2 and loc('#turn-count').inner_text()=='2턴'
    assert loc('#turn-passage').is_hidden() and loc('#field-dock').is_visible()
    assert p.evaluate("JSON.parse(localStorage.getItem('zww.atlas.1'))")==initial
    assert loc(E).count()==1
    blind_clean();check_words()
    p.wait_for_timeout(250)
    drag(E,R);drag(P,R)
    blind_clean()
    pos=loc('#end-turn').bounding_box()
    xy=pos['x']+pos['width']/2,pos['y']+pos['height']/2
    if phone:
        for _ in range(2):p.touchscreen.tap(*xy)
    else:p.mouse.dblclick(*xy,delay=10)
    assert state()['review']['turn']==2 and state()['review']['index']==0
    assert loc('#review-bar').is_visible() and '2 : 1' in loc('#review-head').inner_text()
    assert loc(E).count()==1 and loc(P).count()==1 and loc(L).count()==0
    p.wait_for_timeout(300);check_words()
    click('#apply-turn')
    p.wait_for_selector('#campaign[data-phase=update]')
    p.emulate_media(reduced_motion="reduce")
    p.wait_for_selector('#end-turn:enabled')
    assert state()['state']['turn']==3 and loc(L).count()==1 and loc(P).count()==1
    assert not loc('#war-waves path,.spent-ink,.rising-walker').count()
    blind_clean();check_words()
    p.wait_for_timeout(140)
    fast=loc('#end-turn').evaluate("""b=>{b.click();b.click();let a=document.getElementById('apply-turn');a.click();a.click();return [b.disabled,document.querySelector('#campaign').dataset.phase,document.querySelector('#turn-count').textContent]}""")
    assert fast==[False,'orders','4턴'],fast
    blind_clean()
    click('#end-turn');assert loc('#review-bar').is_visible()
    open_picker();click('#restart-confirm')
    assert state()==opening
    assert p.evaluate("JSON.parse(localStorage.getItem('zww.atlas.1'))")==initial
    print('New turn, key repeat and pointer, Atlas read-only, simultaneous reveal, reduced motion and restart',len(samples))

def lesson_walk():
    c.set_offline(True)
    refresh_board('PRT1','normal','hidden')
    drag(P,R);blind_clean()
    before=state()
    camera=point('M')
    def step(key):
        p.wait_for_selector('#campaign[data-lesson='+key+']',state='attached',timeout=4900)
        if key in ('mage','attack','support'):
            assert loc('.gesture-guide').count()==1
            assert loc('#end-turn').is_disabled()
            assert loc('.guide-hand').count()==(0 if p.evaluate("matchMedia('(prefers-reduced-motion: reduce)').matches") else 1)
            assert loc('.field-piece[aria-current=step]').count()==1
        assert state()==before
    def launch():
        click('#field-menu');click('#field-panel [data-pane="guide"]')
        click('#play-lesson');step('mage')
    launch()
    drag('M',R);step('mage')
    drag('M','PRT2');step('advance')
    click('#undo-order');step('mage')
    click('M');click('PRT2');step('advance')
    click('#end-turn');step('check')
    assert loc(E).count()==0 and '소환' in loc('#review-head').inner_text()
    p.wait_for_timeout(340);click('#apply-turn');step('attack')
    drag(E,R);step('support')
    assert '1 : 1' in loc('.field-total').text_content()
    drag(P,R);step('advance')
    click('#undo-order');step('support')
    click(P);click(R);step('advance')
    assert '2 : 1' in loc('.field-total').text_content()
    joined_attack()
    click('#end-turn');step('check');joined_attack()
    assert '2 : 1' in loc('#review-head').inner_text() and loc(R).count()
    assert '퇴로 없음' in loc('#drill-hint').inner_text()
    p.wait_for_timeout(320);click('#apply-turn');step('done')
    assert loc(L).count()==1 and loc(P).count()==1
    assert loc('#drill-return').is_visible()
    gains=loc('#drill-complete').inner_text()
    assert '리스본 거점 → 묘지' in gains and '에보라에 무리 +1' in gains and '나라당 한 번' in gains
    assert loc('#drill-complete .drill-gain').count()==2
    check_words()
    click('#drill-return');p.wait_for_selector('#war-map:not(.travelling)');blind_clean()
    assert state()==before and point('M')==camera and loc(R).count() and loc('.field-order').count()
    launch()
    if phone:
        drag('M','PRT2')
    else:
        p.keyboard.press('Enter');p.keyboard.press('Enter')
    step('advance');click('#end-turn');step('check')
    click('#drill-exit');p.wait_for_selector('#war-map:not(.travelling)')
    assert state()==before and loc('#drill-head').is_hidden()
    blind_clean()
    click('#undo-order');assert not state()['draft']
    drag(P,R);assert state()==before
    launch()
    reload()
    assert state()==before and loc('#drill-head').is_hidden()
    blind_clean()
    print('Real lesson, wrong destination, touch / keyboard, undo, both battles, exit and reload',width)
def lesson_intro():
    p.evaluate("localStorage.removeItem('zww.drill.1')")
    p.reload();p.wait_for_selector('#learn-start:visible')
    click('#mode-hidden');click('#learn-start')
    assert loc('#drill-head').is_visible() and state() is None
    drag('M','PRT2');click('#end-turn')
    assert loc('#review-bar').is_visible() and state() is None
    p.wait_for_timeout(325);click('#apply-turn')
    p.wait_for_selector('#campaign[data-lesson=attack]')
    drag(E,R);drag(P,R);click('#end-turn')
    p.wait_for_timeout(325);click('#apply-turn')
    p.wait_for_selector('#drill-complete:visible')
    assert loc('#drill-complete').evaluate("""card=>{
        const b=card.getBoundingClientRect();
        return card.scrollHeight<=card.clientHeight+1 && card.scrollWidth<=card.clientWidth+1 &&
          [...document.querySelectorAll('[data-mage],.asset-west[data-pawn],.asset-fallen[data-pawn]')].every(q=>{
            const r=q.getBoundingClientRect();return r.bottom<=b.top||r.right<=b.left;
          });
    }""")
    click('#drill-retry')
    assert loc('#campaign').get_attribute('data-lesson')=='mage' and state() is None
    click('#drill-exit')
    assert loc('#mode-hidden').is_checked() and loc('#restart-dialog').is_visible() and state() is None
    click('#restart-confirm');blind_clean()
    assert state()['state']['turn']==1 and state()['orderVisibility']=='hidden'
    print('New player practice, repeat, setup and settings intact',width)
def front_finder():
    refresh_board('PRT1','normal','hidden')
    assert loc('#next-free').is_hidden() and loc('.mage-locator').count()==1
    game=state()
    for at in ('PRT2','ESP3','ESP4'):
        s=game['state']
        assert not any(u['at']==at for u in s['units'].values()),at
        key='u'+str(s['nextUnit']);s['nextUnit']+=1
        s['units'][key]=dict(kind='horde',id=key,at=at,home=s['origin'])
        s['owners'][at]=s['origin']
    load_fixture(game,'zww.dispatch.1')
    assert loc('#next-free').is_visible()
    assert loc('.waiting-locator').count()>=2
    drag(P,R);blind_clean()
    assert loc(P).locator('.field-order-check').count()
    assert not loc(P).locator('.waiting-locator').count()
    assert '3개' in loc('#next-free').get_attribute('aria-label')
    click('#find-hordes');click('#only-free')
    assert loc('#field-content [data-unit]').count()==3
    assert not loc('#field-content .is-planned[data-unit]').count()
    click('#field-panel [data-close]')
    original=state();units=[]
    for i in range(4):
        if not phone and i:p.keyboard.press('n')
        else:click('#next-free')
        p.wait_for_selector('.field-piece.selected[data-pawn]')
        units.append(loc('.field-piece.selected[data-pawn]').get_attribute('aria-label'))
        assert state()==original and loc('#field-info').is_visible()
        click('#field-info .icon-button')
    assert P not in units and len(set(units))==3 and units[0]==units[3],units
    p.keyboard.press('m')
    assert loc('.field-piece[data-mage].selected').count()==1
    assert p.evaluate("JSON.parse(localStorage.getItem('zww.dispatch.1'))")==game
    assert state()==original
    print('Four-unit fixture, skip planned, cycle idle, shaman and prior save',units)
def ink_draw():
    refresh_board('PRT1','normal','hidden')
    drag(P,R);drag('M',R);blind_clean()
    end();blind_clean()
    anchor=loc('#end-turn').bounding_box()
    p.evaluate("""()=>{
      const frames=window.inkFrames=[];
      const btn=document.querySelector('#end-turn');
      btn.addEventListener('click',()=>{
        let start=performance.now();
        function sample(){
          const paths=[...document.querySelectorAll('.review-line[data-team=human] .field-order')];
          const box=document.querySelector('#review-bar').getBoundingClientRect();
          frames.push([performance.now()-start,paths.map(e=>e.getTotalLength()),box.x,box.y]);
          if(performance.now()-start<740)requestAnimationFrame(sample);
        }
        sample();
      },{once:true});
    }""")
    click('#end-turn')
    p.wait_for_timeout(830)
    rec=p.evaluate('inkFrames')
    assert len(rec)>3 and rec[-1][1],rec[-1]
    assert max(rec[0][1])<.5 and max(rec[-1][1])>20,(rec[0],rec[-1])
    assert any(.5<max(row[1])<max(rec[-1][1])-.5 for row in rec),rec
    assert abs(rec[0][2]-rec[-1][2])+abs(rec[0][3]-rec[-1][3])>=3,(rec[0],rec[-1])
    confirm=loc('#apply-turn').bounding_box()
    for axis,size in [('x','width'),('y','height')]:
        assert abs(anchor[axis]+anchor[size]-confirm[axis]-confirm[size])<8,(anchor,confirm)
    assert loc('#review-bar').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
    assert state()['state']['turn']==2
    click('#apply-turn');p.wait_for_selector('#end-turn:enabled')
    assert state()['state']['ending']=='caught'
    print('Hidden until review, actual path lengths and lower right panel',rec[0],rec[len(rec)//4],rec[-1])

def seat_and_units():
    c.set_offline(True)
    refresh_board('PRT1','normal','hidden')
    assert loc('.mage-tag').count()==1 and loc('.horde-tag').count()==1
    assert loc('.mage-tag').text_content()=='주술사' and loc('.horde-tag').text_content()=='무리'
    assert loc('.shaman-sun').count()==1 and loc('.horde-wash').count()==1
    assert not loc('.asset-human .unit-halo').count()
    assert loc('.unit-tag').evaluate_all("""tags=>tags.every(tag=>{
      const b=tag.getBoundingClientRect();
      return b.left>=0 && b.right<=innerWidth && b.top>=0 && b.bottom<=innerHeight && getComputedStyle(tag).pointerEvents==='none' &&
          [...document.querySelectorAll('.piece-graphic,.field-name.major')].every(other=>{
            const r=other.getBoundingClientRect();
            return r.right<=b.left||r.left>=b.right||r.bottom<=b.top||r.top>=b.bottom;
          });
      })""")
    click(R)
    assert '퇴로를 막고 협공' in loc('#field-info').inner_text()
    blind_clean();click('#field-info .icon-button')
    drag(P,R);drag('M',R);blind_clean()
    end()
    assert state()['state']['graves']['PRT0']['due']==3 and not state()['state']['fallen'].get('PRT')
    assert at(state()['state'],'PRT2')['kind']=='army'
    refresh_board('PRT1','normal','hidden')
    drag('M','PRT2');end();drag(E,R);drag(P,R)
    blind_clean();click('#end-turn')
    assert '정규군 해산' in loc('#review-detail').inner_text()
    click('#review-next')
    assert '마지막 부대' in loc('#review-detail').inner_text()
    click('#apply-turn')
    p.wait_for_selector('#end-turn:enabled');p.wait_for_timeout(340)
    assert at(state()['state'],'PRT2')['home']=='fallen:PRT'
    assert loc('.horde-wash').count()>=3
    assert state()['state']['graves']['PRT0']['due']==4
    click(L);assert '2턴' in loc('#field-info .grave-time').inner_text()
    click('#field-info .icon-button')
    issue(E,'세비야');end()
    click(L);assert '1턴' in loc('#field-info .grave-time').inner_text()
    click('#field-info .icon-button')
    issue(L,'에보라');end();blind_clean()
    assert 'PRT0' not in state()['state']['graves']
    assert at(state()['state'],'PRT0')['home']=='PRT0'
    assert len([u for u in state()['state']['units'].values() if u['kind']=='horde'])==4
    before=state();reload();assert state()==before
    click('#field-compass');click('#field-zoom [data-camera="world"]')
    assert loc('.shaman-sun').count() and loc('.field-cluster').count()
    click('#find-mage');p.wait_for_selector('#field-info:visible')
    assert loc('.field-piece[data-mage].selected').count()==1
    assert state()==before
    print('Real retreat versus encirclement, separate muster and grave, four hordes and visible unit marks',width)

def seasons():
    c.set_offline(True)
    refresh_board('PRT1','normal','hidden')
    def plate(name,stamp,sky=''):
        p.wait_for_function("document.querySelectorAll('#war-calendar > g').length===1")
        assert loc('#war-calendar').get_attribute('data-phase')==name
        assert loc('#war-calendar > g').count()==1 and loc('#war-tide > rect').count()==1
        owners=state()['state']['owners']
        inks=loc('#war-ground .field-land').evaluate_all("""es=>Object.fromEntries(es.map(e=>[e.dataset.tile,getComputedStyle(e).fill]))""")
        assert len(set(inks.values()))==3
        assert all(fill==('rgb(89, 111, 130)' if owners.get(tile)=='human' else 'rgb(98, 99, 53)' if owners.get(tile) else 'rgb(55, 49, 45)') for tile,fill in inks.items())
        assert loc('#war-calendar > g > *').count()==1
        assert loc('#war-calendar use[href="#season-land"]').get_attribute('fill')==['#ab6743','#87adce','#9ac996','#eabe76'][stamp]
        assert loc('#season-seal').get_attribute('data-season')==str(stamp)
        assert p.evaluate("""()=>[...document.querySelectorAll('#season-seal path')].filter(e=>getComputedStyle(e).display!=='none').length""")==1
        assert p.evaluate("""()=>[...document.querySelectorAll('#war-calendar *,#war-ruins *,#war-air *,#war-tide *,#war-grade *')].every(e=>getComputedStyle(e).pointerEvents==='none')""")
        if not sky:
            assert loc('#war-air.watching').count()==1
            assert loc('#war-air').get_attribute('data-sky')==['leaf','snow','petal','dust'][stamp]
        else:
            assert loc('#war-air').evaluate("e=>getComputedStyle(e).display!=='none'")
            assert loc('#war-air .'+sky).count(),sky
            assert loc('#war-air').get_attribute('data-sky')==sky
            assert loc('#war-air').get_attribute('data-motion')==('off' if phone else 'on')
            if sky=='petal':assert loc('#war-air .mist').count()>=1
        assert not loc('#war-sun,.sun-beam').count()
        grade=loc('#war-grade rect')
        assert grade.get_attribute('fill')==['rgb(167,80,39)','rgb(114,176,221)','rgb(230,239,197)','rgb(255,209,137)'][stamp]
        assert .03<float(grade.get_attribute('opacity'))<.07
    def drift(sky,moving):
        motes=loc('#war-air .'+sky)
        def boxes():return motes.evaluate_all("""es=>es.map(e=>{let box=e.getBoundingClientRect();
          return [box.x,box.y,box.width,box.height,+getComputedStyle(e).opacity]})""")
        first=boxes()
        p.wait_for_timeout(410)
        second=boxes()
        inside=lambda b:b[2]>=4 and 0<b[0]<width and 0<b[1]<height and b[4]>.32
        assert len([b for b in first if inside(b)])>=2
        travel=max(abs(a[0]-b[0])+abs(a[1]-b[1]) for a,b in zip(first,second) if inside(a))
        assert (travel>4 if moving else travel<.05),(sky,moving,travel)
        print('visible weather',sky,moving,round(travel,1))
    def loss():return float(loc('#war-calendar').get_attribute('data-loss'))
    def live(tile):
        return loc('.site-mark[data-tile="'+tile+'"] .town-life').evaluate_all("a=>a.some(e=>getComputedStyle(e).display!=='none')")
    def progress(change=False):
        if not phone:
            p.evaluate("""()=>{window.mix=[];window.lights=[];window.blends=[];
              const listen=()=>{
                const el=document.querySelectorAll('#war-calendar > g');
                const weights=nodes=>[...nodes].map(n=>Number(n.style.opacity));
                if(el.length===2){
                  mix.push(weights(el));
                  const sky=document.querySelectorAll('#war-air>g');
                  if(sky.length===2)blends.push([weights(el),weights(sky),weights(document.querySelectorAll('#war-tide>rect')),
                    document.querySelector('#war-grade rect').getAttribute('fill'),!document.querySelector('#end-turn').disabled]);
                }
                const town=document.querySelector('.ink-effect.light .town-life');
                if(town)lights.push(getComputedStyle(town).display!=='none');
                if(document.querySelector('#end-turn').disabled||el.length===2)requestAnimationFrame(listen)
              };
              document.querySelector('#apply-turn').addEventListener('click',()=>requestAnimationFrame(listen),{once:true});
            }""")
        click('#apply-turn');p.wait_for_selector('#end-turn:enabled');p.wait_for_timeout(275)
        if not phone:
            p.wait_for_function("document.querySelectorAll('#war-calendar>g').length===1")
            frames=p.evaluate('mix')
            assert frames,frames
            if change:
                joined=p.evaluate('blends')
                assert any(.05<a<.95 and .05<b<.95 and abs(a+b-1)<.01 for a,b in frames),frames
                assert joined and all(g==a==w for g,a,w,_,_ in joined),joined[:3]
                assert len(set(wash for _,_,_,wash,_ in joined))>2
                assert any(0<g[1]<1 and ready for g,_,_,_,ready in joined)
                assert all(f[1]<=g[1] for f,g in zip(frames,frames[1:]))
            else:assert all(a==1 and b==0 for a,b in frames),frames
    plate('autumn',0,'leaf')
    drift('leaf',not phone)
    assert live('PRT0') and not live('PRT1')
    assert loc('.site-mark[data-tile="PRT1"] .town-wreck').is_visible()
    old=loss()
    drag('M','PRT2');blind_clean()
    assert loss()==old
    click('#end-turn');plate('autumn',0)
    assert loss()==old and live('PRT0')
    progress();plate('autumn',0,'leaf')
    assert loss()>old
    old=loss()
    drag(E,R);drag(P,R);blind_clean()
    assert live('PRT0') and loss()==old
    click('#end-turn');plate('autumn',0)
    assert live('PRT0') and loss()==old
    saved=state()
    p.reload();p.wait_for_selector('#review-bar:visible');p.wait_for_timeout(360)
    assert state()==saved and loss()==old and live('PRT0')
    plate('autumn',0)
    progress();plate('autumn',0,'leaf');blind_clean()
    assert not live('PRT0') and loss()>old and state()['state']['conquered']['PRT']
    assert loc('#war-ruins [data-ruin="PRT0"]').count()==1
    assert p.evaluate("""()=>[...document.querySelectorAll('#war-ruins [data-ruin]')].every(g=>{
        const id=g.dataset.ruin;
        return g.getAttribute('clip-path')==='url(#ruins-'+id+')' &&
          document.querySelector('#ruins-'+id+' path').getAttribute('d')===document.querySelector('#war-ground [data-tile="'+id+'"]').getAttribute('d')
    })""")
    if not phone:
        lights=p.evaluate('lights')
        assert lights and lights[0] and not lights[-1],lights
    after=loss();reload();plate('autumn',0,'leaf');assert after==loss()
    refresh_board('PRT1')
    weather=[('autumn','leaf'),('winter','snow'),('spring','petal'),('summer','dust')]
    for t in range(1,18):
        phase=((t-1)//4)%4
        name,sky=weather[phase]
        plate(name,phase,sky)
        assert loc('#turn-year').inner_text()==str(1939+(t+7)//16)
        assert loc('#turn-count').inner_text()==str(t)+'턴'
        if t in [5,9,13,17]:drift(sky,not phone)
        if t==17:break
        if t%4==0:
            click('#end-turn');plate(name,phase)
            if t==4:
                snap=state()
                p.reload();p.wait_for_selector('#review-bar:visible');p.wait_for_timeout(260)
                assert snap==state()
                plate(name,phase)
            progress(True);blind_clean()
        else:end()
    refresh_board('SWE1')
    for n in range(4):end()
    plate('winter',1,'snow')
    assert loc('#war-calendar use[href="#season-land"]').count()==1
    assert loc('.winter-cap').count()
    saved=state()
    p.emulate_media(reduced_motion="no-preference" if phone else "reduce")
    p.wait_for_timeout(180)
    drift('snow',phone)
    click('#field-compass');click('#weather-motion')
    assert loc('#weather-motion').get_attribute('aria-pressed')==str(not phone).lower()
    click('#field-compass')
    drift('snow',not phone)
    assert state()==saved
    print('17 calendar turns, held review, motion, static option, northern snow caps and extinction',after)

def camera_sweep():
    # Record the real map projection, including all intermediate frames, without
    # touching SVG transform lists or reaching into campaign / view internals.
    c.set_offline(True)
    refresh_board('PRT1','normal','hidden')
    def settle():
        p.wait_for_selector('#war-map:not(.travelling)')
        p.wait_for_timeout(65)
    settle()
    p.evaluate("""()=>{
      window.track=[];
      window.sample=()=>{
        const m=document.querySelector('#war-world').getScreenCTM();
        return [m.a,m.e,m.f];
      };
      const record=()=>{track.push(sample());requestAnimationFrame(record)};
      record();
    }""")
    def start():p.evaluate('track=[sample()]')
    def current():return p.evaluate('sample()')
    def finish(idx=0,expect=True):
        settle()
        frames=p.evaluate('[...track,sample()]')
        seq=[m[idx] for m in frames]
        low,high=sorted([seq[0],seq[-1]])
        mid=set(v for v in seq if low+.001<v<high-.001)
        print('projection',idx,round(seq[0],2),round(seq[-1],2),len(mid))
        assert len(mid)>=2 if expect else not mid,seq
        return frames
    def globe():
        if not loc('#field-zoom').is_visible():click('#field-compass')
        click('#field-zoom [data-camera="world"]')
    snapshot=state()
    start();globe();wide=finish()
    assert wide[0][0]>wide[-1][0] and loc('#war-map.atlas').count()
    if phone:
        # A small pinch from a letterboxed atlas must not jump to the
        # minimum zoom of the cropped regional map.
        d=c.new_cdp_session(p)
        def pinch(kind,radius):
            contacts=[] if kind=='End' else [{'id':i,'x':width/2+sign*radius,'y':height/2} for i,sign in enumerate([-1,1])]
            d.send('Input.dispatchTouchEvent',{'type':'touch'+kind,'touchPoints':contacts})
        pinch('Start',60)
        for r in [62,65,68]:pinch('Move',r)
        pinch('End',0);d.detach();settle()
        assert 1.01<current()[0]/wide[-1][0]<1.23,current()
    start();click('#find-mage');near=finish()
    assert near[0][0]<near[-1][0]
    click('#field-info .icon-button')
    if not phone:
        x,y=width*.32,height*.39
        p.mouse.move(x,y)
        start();p.mouse.wheel(0,-155);p.wait_for_timeout(310)
        samples=finish()
        k,a,b=samples[0]
        assert all(abs((x-a)/k*z+dx-x)<1 and abs((y-b)/k*z+dy-y)<1 for z,dx,dy in samples)
        start();click('#find-mage');settle()
        assert abs(current()[0]-samples[-1][0])<.001
        click('#field-info .icon-button')
        loc('#war-map').focus();start();p.keyboard.press('ArrowRight');finish(1)
        # Simulate tightly spaced trackpad events in addition to the
        # physical wheel input above. Do not postpone the zoom to the end.
        start()
        during=p.evaluate("""()=>new Promise(done=>{
          const map=document.querySelector('#war-map'),values=[];
          function burst(){
            map.dispatchEvent(new WheelEvent('wheel',{clientX:420,clientY:250,deltaY:23,cancelable:true}));
            values.push(sample()[0]);
            if(values.length<15)requestAnimationFrame(burst);else done(values);
          }
          requestAnimationFrame(burst);
        })""")
        sequence=finish()
        assert during[-1]<during[0]*.82 and len(set(during))>=6,during
        assert all(.7<b[0]/a[0]<1.001 for a,b in zip(sequence,sequence[1:]))
        # Pick up a flight in midair. Held input must freeze its current
        # position and never teleport to a scheduled destination.
        start();globe();p.mouse.move(width*.27,height*.48);p.mouse.down()
        interrupted=current()
        p.wait_for_timeout(550)
        assert current()==interrupted and wide[-1][0]<interrupted[0]<samples[-1][0],interrupted
        p.mouse.move(width*.27+12,height*.48);p.mouse.up()
    assert snapshot==state()
    refresh_board('PRT1','normal','hidden');settle()
    drag(P,R);drag('M',R);blind_clean()
    globe();settle();before=current()
    start();click('#end-turn');review=finish()
    assert review[-1][0]>before[0] and loc('#review-bar').is_visible()
    start();click('#apply-turn');p.wait_for_selector('#end-turn:enabled');finish()
    assert current()==before and state()['state']['turn']==2
    blind_clean()
    # Confirm during an automatic close-up, while the target is still
    # well ahead. The frozen board must be the last displayed projection.
    click('#end-turn')
    freeze=p.evaluate("""()=>{
      const moving=document.querySelector('#war-map').classList.contains('travelling'),v=sample();
      document.querySelector('#apply-turn').click();return [v,sample(),moving];
    }""")
    assert freeze[0]==freeze[1] and freeze[2],freeze
    start();p.wait_for_selector('#end-turn:enabled');finish()
    # Without a new order the remaining enemy captures the shaman in Porto.
    # This final focus takes priority over the normal return to the atlas.
    assert state()['state']['turn']==3 and state()['state']['ending']=='caught'
    assert current()[0]>before[0] and loc('#retry').is_visible()
    p.emulate_media(reduced_motion='reduce')
    refresh_board('PRT1','normal','hidden')
    globe();settle()
    assert current()==before
    start();click('#find-mage');finish(expect=False)
    assert current()[0]>before[0] and not loc('#war-map.travelling').count()
    print('Real atlas, local framing, review, restored projection and motion preference',width)

def fast_turns():
    drag('M','PRT2')
    for i in range(7):
        info=loc('#end-turn').evaluate("""e=>{e.click();const locked=e.disabled;e.click();const b=document.getElementById('apply-turn');const prior=JSON.parse(localStorage.getItem('zww.drill.1')).state.turn;b.click();b.click();return [locked,prior,JSON.parse(localStorage.getItem('zww.drill.1')).state.turn,document.querySelectorAll('.rising-walker').length]}""")
        assert info[:3]==[True,i+1,i+2],info
        if i==0:assert info[3]==2 and loc('.buried-hand').count()==1,info
        p.wait_for_selector('#end-turn:enabled',timeout=3800)
        assert state()['state']['turn']==i+2
        assert not loc('#war-waves path,.rising-walker,.buried-hand').count()
    print('7 animated double activations advanced exactly 7 turns')

if __name__=='__main__':
    base=server(project)
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'),headless=True,args=['--disable-dev-shm-usage'])
        print('Chromium', b.version)
        for label,width,height,runs in [('glide',1250,810,[camera_sweep]),('glide_touch',390,844,[camera_sweep]),('season',1300,810,[seasons]),('season_touch',390,844,[seasons]),('seat',1300,810,[seat_and_units]),('seat_touch',390,844,[seat_and_units]),('lesson',1280,800,[lesson_walk]),('lesson_touch',390,844,[lesson_walk]),('lesson_intro',320,568,[lesson_intro]),('lesson_wide',844,390,[lesson_intro]),('queue',1280,800,[front_finder]),('queue_touch',360,740,[front_finder]),('ink_draw',1380,820,[ink_draw]),('ink_touch',390,844,[ink_draw]),('guide',1366,820,[guide_check]),('guide_touch',390,844,[guide_check]),('guide_small',320,568,[guide_check]),('guide_wide',844,390,[guide_check]),('guide_tablet',768,1024,[guide_check]),('passage',1360,800,[handoff]),('passage_touch',360,740,[handoff]),('atlas',1280,800,[board_readability]),('atlas_touch',320,568,[board_readability]),('reveal',1280,800,[verify_disclosure]),('reveal_touch',320,568,[verify_disclosure]),('review',1380,800,[verify_review]),('review_touch',390,844,[verify_review]),('clock',1380,800,[clock_check]),('clock_touch',390,844,[clock_check]),('dense',1440,860,[dense]),('icons',1440,900,[icons]),('zaragoza',1024,768,[verify_route]),('zaragoza_touch',390,844,[verify_route]),('strait',1344,816,[gulf]),('strait_touch',390,844,[gulf]),('victory',1380,820,[verify_endgame]),('ink_save',1320,790,[ink_save]),('pan',1366,768,[verify_pan]),('pan_touch',390,844,[verify_pan]),('repeat',1440,900,[repeat]),('endurance',1280,800,[endurance]),('animated',1350,810,[fast_turns]),('openings',1380,820,[starts]),('openings_phone',390,844,[starts]),('drag_mouse',1440,900,[replace_drag]),('drag_touch',390,844,[replace_drag]),('fresh_hidden',390,844,[fresh_hidden]),('modes',1440,900,[test_modes]),('mobile_modes',390,844,[test_modes]),('legacy',1366,768,[legacy]),('map',1440,900,[terrain]),('phone_map',360,740,[terrain]),('small',320,568,[rite,start_again,danger]),('tablet',768,1024,[rite]),('examples',1100,730,[extra]),('fleet',1450,920,[fleet]),('danger',1440,900,[danger,rush]),('rite',1440,900,[rite,spain]),('phone',390,844,[danger,rush]),('touch',360,740,[rite]),('wide',844,390,[rite]),('keys',1366,768,[keyboard]),('normal',1280,800,[normal]),('file',1390,870,[normal,rite,spain])]:
            if len(sys.argv)>1 and label not in sys.argv:continue
            print('----',label)
            phone=width<900
            c=b.new_context(viewport={'width':width,'height':height},is_mobile=phone,has_touch=phone,locale='ko-KR',reduced_motion='reduce' if label in ['season_touch','seat','seat_touch','lesson_touch','lesson_intro','lesson_wide','queue','queue_touch','guide','guide_touch','guide_small','guide_wide','guide_tablet','atlas','atlas_touch','reveal','reveal_touch','review','review_touch','clock','clock_touch','dense','icons','zaragoza','zaragoza_touch','strait','strait_touch','victory','ink_save','pan','pan_touch','repeat','endurance','openings','openings_phone','drag_mouse','drag_touch','fresh_hidden','modes','mobile_modes','legacy','map','phone_map','phone','touch','normal','keys','tablet','small'] else 'no-preference')
            p=c.new_page();observe(p);p.on('pageerror',lambda e:errors.append(str(e)))
            offline=label in ['glide','glide_touch','season','season_touch','seat','seat_touch','lesson','lesson_touch','lesson_intro','lesson_wide','queue','queue_touch','ink_draw','ink_touch','passage','passage_touch','guide','guide_touch','guide_small','guide_wide','guide_tablet','atlas','atlas_touch','reveal','reveal_touch','review','review_touch','clock','clock_touch','dense','icons','zaragoza','zaragoza_touch','strait','strait_touch','victory','ink_save','pan','pan_touch','repeat','endurance','animated','openings','openings_phone','drag_mouse','drag_touch','fresh_hidden','file','modes','mobile_modes','phone_map','map'];practice=not offline and label not in ['normal','legacy']
            try:
                boot(p,(out/'ZombieWorldWar-Breeze.html').as_uri() if offline else base+('?practice=1' if practice else ''))
                assert loc('M').count()==1
                for run in runs:run()
                print('PASS',label,flush=True)
            except Exception as ex:
                errors.append((label,str(ex)));traceback.print_exc();status('error')
            finally:c.close()
        b.close()
    if errors:print(errors);sys.exit(1)
