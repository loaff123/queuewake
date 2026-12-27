"""Exercise only the staged build or its exact hosted counterpart."""
from contextlib import contextmanager
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading

from playwright.sync_api import sync_playwright, expect
from release import ROOT, WEB, get, stage

SLUG = "queuewake"


@contextmanager
def website(live):
    if live:
        yield f"https://loaff123.github.io/{SLUG}/"
        return
    with tempfile.TemporaryDirectory() as d:
        stage(Path(d)/SLUG)
        handler = partial(SimpleHTTPRequestHandler, directory=d)
        with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            t = threading.Thread(target=server.serve_forever, daemon=True)
            t.start()
            try:
                yield f"http://127.0.0.1:{server.server_port}/{SLUG}/"
            finally:
                server.shutdown()
                t.join()


def exercise(browser, url, dest, width, height):
    ctx = browser.new_context(viewport={"width": width, "height": height}, accept_downloads=True)
    page = ctx.new_page()
    page.set_default_timeout(6000)
    loc = page.locator
    errors, requests = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type in ('warning','error') else None)
    ctx.on('request', lambda r: requests.append((r.method,r.url)))
    ctx.on('requestfailed', lambda r: errors.append(r.url))
    page.on('response', lambda r: errors.append(r.url) if r.status >= 400 else None)

    def size():
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), width
        assert not page.evaluate("""()=>[...document.querySelectorAll('button,select,input,textarea')]
          .filter(e=>e.getClientRects().length && !(e.textContent.trim() || e.getAttribute('aria-label') || e.labels?.length))
          .map(e=>e.outerHTML)""")

    def shot(lang):
        size()
        page.mouse.move(1,1)
        page.evaluate("window.scrollTo(0,0)")
        page.screenshot(path=dest/f"{lang}-{width}.png",full_page=True)

    page.goto(url)
    expect(loc('#summary')).to_contain_text('0.76')
    page.reload()
    expect(loc('#rows button')).to_have_count(9)
    expect(loc('#summary')).to_contain_text('2.02')
    shot('en')
    count=len(requests)
    ctx.set_offline(True)
    loc('#language').click()
    expect(loc('#summary')).to_contain_text('推荐')
    shot('zh')
    loc('#language').click()
    loc('#rows button').first.focus()
    page.keyboard.press('Tab')
    page.keyboard.press('Enter')
    expect(loc('#ledger')).to_contain_text('+5 – +25')
    loc('#return').click()
    expect(loc('#stats')).to_contain_text('16.69')
    loc('#scenario').select_option('1')
    expect(loc('#stats')).to_contain_text('17.63')
    loc('#graph button').nth(5).click()
    expect(loc('#point')).to_contain_text('12 calls')
    for btn in loc('#downloads button').all():
        with page.expect_download() as event:
            btn.click()
        d=event.value
        assert d.path().read_bytes()==(dest/'cli'/d.suggested_filename).read_bytes()
    loc('#sample').select_option('bank')
    expect(loc('#origin')).to_contain_text('Historical')
    expect(loc('#summary')).to_contain_text('0.53')
    size()
    loc('#sample').select_option('reversal')
    expect(loc('#challenge')).to_contain_text('18.56 / 16.39')
    loc('#scenario').select_option('2')
    expect(loc('#stats')).to_contain_text('18.56')
    loc('#rows button').nth(4).click()
    expect(loc('#stats')).to_contain_text('16.39')
    expect(loc('#point')).to_contain_text('+25 min')
    with page.expect_download() as event:
        loc('#downloads button').nth(1).click()
    assert event.value.path().read_bytes()==(dest/'counter'/'choices.csv').read_bytes()
    size()
    loc('#sample').select_option('quiet')
    expect(loc('#stats')).to_contain_text('0.00')
    loc('#edit').click()
    loc('#inputs').fill('1,,3')
    loc('#apply').click()
    expect(loc('#invalid')).to_contain_text('forecasts')
    loc('#inputs').fill('4,5,8,7')
    loc('#apply').click()
    expect(loc('#rows button')).to_have_count(3)
    loc('#edit').click()
    loc('#file').set_input_files(ROOT/'examples/broken.json')
    expect(loc('#invalid')).to_contain_text('Invalid')
    loc('#file').set_input_files(dest/'cli'/'input.json')
    expect(loc('#summary')).to_contain_text('0.76')
    size()
    assert len(requests)==count
    ctx.set_offline(False)
    assert all(m=='GET' and u.startswith(url) and u[len(url):] in WEB+[''] for m,u in requests),requests
    assert not errors,errors
    if width==1366:
        # Use the same browser network stack for verification. A separate
        # APIRequestContext can have different DNS and proxy routing.
        assets=ctx.new_page()
        for name in WEB:
            if name=='.nojekyll':
                continue
            resp=assets.goto(url+('' if name=='index.html' else name),wait_until='load')
            assert resp.ok and sha256(resp.body()).digest()==sha256(get(name)).digest(),name
        assets.close()
        assert not errors,errors
    ctx.close()
    print('PASS',width,height,'assets, layout, keyboard, both languages, forecasts, chart, edits, CSV, downloads',flush=True)


if __name__=='__main__':
    if not __debug__:
        sys.exit('Assertions required')
    dest=Path(sys.argv[1]).resolve()
    dest.mkdir()
    subprocess.run(['node','cli.mjs','export','examples/surge.json',dest/'cli'],
                   cwd=ROOT,check=True,stdout=subprocess.DEVNULL)
    subprocess.run(['node','cli.mjs','export','examples/reversal.json',dest/'counter'],
                   cwd=ROOT,check=True,stdout=subprocess.DEVNULL)
    with website('--live' in sys.argv) as url, sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which('chromium'))
        print(url,browser.version,flush=True)
        for dims in [(1366,900),(390,844),(320,720),(768,1024)]:
            exercise(browser,url,dest,*dims)
        if '--live' not in sys.argv:
            # Simulate an unavailable worker once, then verify recovery without a reload.
            failed=browser.new_page()
            failed.add_init_script("""const Original=Worker; window.Worker=class extends Original {
              constructor(...a){ window.Worker=Original; throw new Error('injected') }
            }""")
            failed.goto(url)
            expect(failed.locator('#status')).to_contain_text('Retry')
            failed.locator('#sample').select_option('bank')
            expect(failed.locator('#summary')).to_contain_text('0.53')
            failed.close()
            print('PASS simulated worker startup failure and retry')
        browser.close()
