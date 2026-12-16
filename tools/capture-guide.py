"""Capture the six field manual plates from fresh games. No saves or CSS are injected.
Usage: python3 tools/capture-guide.py /path/to/ZombieWorldWar-Weather.html [--check]
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os, sys, hashlib
game=Path(sys.argv[1]).resolve()
plates=Path(__file__).resolve().parents[1]/"art"/"tutorial"
errors=[]
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'),headless=True,args=['--disable-dev-shm-usage'])
    ctx=browser.new_context(viewport=dict(width=420,height=554),device_scale_factor=2,locale="ko-KR",offline=True,reduced_motion="reduce")
    page=ctx.new_page()
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.set_default_timeout(5000)
    page.goto(game.as_uri())
    def ready():
        page.evaluate("document.fonts.ready")
        page.mouse.move(5,548)
        page.wait_for_timeout(170)
    def press(selector):
        page.locator(selector).click()
        page.wait_for_timeout(65)
    def point(selector):
        return page.locator(selector).evaluate('n=>{const m=n.getScreenCTM();return [m.e,m.f]}')
    def order(source,target):
        a=point(source);b=point(target)
        page.mouse.move(*a)
        page.mouse.down()
        page.mouse.move(*b,steps=10)
        page.mouse.up()
        ready()
    def advance():
        press("#end-turn")
        page.wait_for_selector("#review-bar:visible")
        ready()
    def confirm():
        press("#apply-turn")
        page.wait_for_selector("#end-turn:enabled")
        ready()
    mage="[data-mage]"
    porto='[data-pawn][aria-label="포르투 좀비 무리"]'
    evora='[data-pawn][aria-label="에보라 좀비 무리"]'
    lisbon='[data-pawn][aria-label="리스본 정규군"]'
    grave='.site-mark[data-tile="PRT2"]'
    press("#mode-shown");press("#restart-confirm");ready()

    def zoom():
        page.mouse.move(328,288);page.mouse.wheel(0,98);page.wait_for_timeout(200)
        ready()
    zoom()
    # Each rectangle is taken directly from the rendered board at 2x.
    # No file postprocessing, composited overlays or invented positions.
    frames={"move":(27,171,336,280),"grave":(36,171,336,280),
            "support":(17,171,336,280),"review":(3,199,414,345),
            "land":(32,171,336,280),"danger":(6,135,408,340)}
    def picture(name):
        if name not in frames:return
        if name=="grave":assert page.locator(evora).count()
        if name=="support":assert "2 : 1" in page.locator("#field-note").inner_text()
        if name=="review":assert "정복" in page.locator("#review-head").inner_text()
        if name=="land":assert page.locator('[aria-label="리스본 좀비 무리"]').count()
        if name=="danger":assert "주술사 체포" in page.locator("#field-danger").inner_text()
        x,y,w,h=frames[name]
        buf=page.screenshot(type="jpeg",quality=91,clip=dict(x=x,y=y,width=w,height=h),scale="device")
        path=plates/(name+".jpg")
        if "--check" in sys.argv:
            assert path.read_bytes()==buf,"Frame mismatch "+name
            import base64
            assert base64.b64encode(buf) in game.read_bytes(),"Missing plate "+name
        else:
            plates.mkdir(exist_ok=True,parents=True)
            path.write_bytes(buf)
        print(name,w*2,h*2,len(buf),hashlib.sha256(buf).hexdigest()[:16],flush=True)
    order(mage,grave)
    picture("move")
    advance()
    confirm()
    picture("grave")
    order(evora,lisbon)
    order(porto,lisbon)
    picture("support")
    advance()
    picture("review")
    confirm()
    picture("land")
    press("#restart-game");press("#restart-confirm");ready();zoom()
    order(porto,lisbon);order(mage,lisbon);advance();confirm()
    picture("danger")
    assert not errors,errors
    browser.close()
