# Screenshot the app with a fake GitHub API backed by the local data repo.
import asyncio, base64, hashlib, json, os, sys, urllib.parse
from playwright.async_api import async_playwright
# usage: python3 scripts/contrast.py URL _ DATA_DIR   (not shipped; dev aid)
URL=sys.argv[1]; OUT=sys.argv[2]; DATA=sys.argv[3]; 
def sha(p): return hashlib.sha1(open(p,'rb').read()).hexdigest()
def files():
    for dp,ds,fs in os.walk(DATA):
        if '.git' in dp: continue
        for f in fs:
            p=os.path.join(dp,f); yield os.path.relpath(p,DATA),p
async def handle(route):
    u=urllib.parse.urlparse(route.request.url); path=urllib.parse.unquote(u.path)
    if '/git/trees/' in path:
        return await route.fulfill(json={'tree':[{'path':r,'type':'blob','sha':sha(p)} for r,p in files()]})
    if path.rstrip('/').endswith('/exam-bank-data'): return await route.fulfill(json={'name':'exam-bank-data'})
    rel=path.split('/contents/',1)[1] if '/contents/' in path else ''
    full=os.path.join(DATA,rel)
    if route.request.method=='PUT':
        return await route.fulfill(status=201,json={'content':{'sha':'x'*40}})
    if os.path.isdir(full):
        return await route.fulfill(json=[{'path':os.path.join(rel,n),'sha':'d','type':'dir' if os.path.isdir(os.path.join(full,n)) else 'file'} for n in os.listdir(full)])
    if not os.path.exists(full): return await route.fulfill(status=404,json={})
    if 'raw' in (route.request.headers.get('accept') or ''):
        return await route.fulfill(body=open(full,'rb').read())
    b=open(full,'rb').read()
    return await route.fulfill(json={'content':base64.b64encode(b).decode(),'sha':sha(full),'size':len(b)})


JS = """(sels) => {
  const parse = (c) => { const m = c.match(/[\\d.]+/g).map(Number); const k = c.startsWith('color(') ? 255 : 1; return { r: m[0] * k, g: m[1] * k, b: m[2] * k, a: m.length > 3 ? m[3] : 1 } }
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0.5) return c } return parse(getComputedStyle(document.body).backgroundColor) }
  const out = []
  for (const s of sels) for (const el of [...document.querySelectorAll(s)].slice(0, 3)) {
    if (!el.offsetParent && getComputedStyle(el).position !== 'fixed') continue
    const st = getComputedStyle(el); const fg = parse(st.color); const bg = bgOf(el)
    let op = 1; for (let e = el; e; e = e.parentElement) op *= parseFloat(getComputedStyle(e).opacity)
    const mix = { r: fg.r * op + bg.r * (1 - op), g: fg.g * op + bg.g * (1 - op), b: fg.b * op + bg.b * (1 - op) }
    const [L1, L2] = [lum(mix), lum(bg)].sort((a, b) => b - a)
    out.push({ s, text: el.textContent.trim().slice(0, 30), ratio: +((L1 + 0.05) / (L2 + 0.05)).toFixed(2) })
  }
  return out
}"""
CHECK = {
  'study': ['.muted', '.quote span', '.quote small', '.week-stats .streak', '.wb small', '.tab', '.daytype', '.done', '.hero-status', '.shortcut span', '.sync-pill', '.topbar h1'],
  'quiz': ['.badge', '.media figcaption', '.media figcaption a', '.opt.right .key', '.opt.wrong .key', '.opt.faded', '.meta', '.count', '.hook', '.whywrong'],
  'bank': ['.badge', '.badge.img', '.qlist-stem', '.small-print', '.bank-stats span', '.chip'],
}
async def run(p, scheme):
    b = await p.chromium.launch()
    ctx = await b.new_context(viewport={'width': 390, 'height': 844}, color_scheme=scheme)
    await ctx.route('https://api.github.com/**', handle)
    pg = await ctx.new_page(); await pg.goto(URL); await pg.wait_for_timeout(1500)
    await pg.get_by_label('What should I call you?').fill('Ana')
    await pg.get_by_role('button', name='Continue').click(); await pg.wait_for_timeout(500)
    await pg.get_by_role('button', name='Settings', exact=True).click(); await pg.wait_for_timeout(300)
    await pg.locator('input[type=password]').first.fill('ghp_demo')
    await pg.get_by_role('button', name='Save', exact=True).click(); await pg.wait_for_timeout(4000)
    await pg.get_by_role('button', name='Study', exact=True).click(); await pg.wait_for_timeout(800)
    res = {'study': await pg.evaluate(JS, CHECK['study'])}
    await pg.get_by_role('button', name='Custom session').click(); await pg.wait_for_timeout(300)
    await pg.locator('.seg-track label', has_text='Topics').first.click(); await pg.wait_for_timeout(200)
    await pg.locator('label.chip', has_text='Image questions').click(); await pg.wait_for_timeout(200)
    await pg.locator('.sticky-cta button').click(); await pg.wait_for_timeout(1200)
    await pg.locator('button.opt').nth(1).click(); await pg.get_by_role('button', name='Sure', exact=True).click(); await pg.wait_for_timeout(400)
    res['quiz'] = await pg.evaluate(JS, CHECK['quiz'])
    await pg.get_by_role('button', name='End session').click(); await pg.wait_for_timeout(400)
    await pg.get_by_role('button', name='Bank', exact=True).click(); await pg.wait_for_timeout(500)
    res['bank'] = await pg.evaluate(JS, CHECK['bank'])
    await b.close()
    return res

async def main():
    bad = 0
    async with async_playwright() as p:
        for scheme in ('light', 'dark'):
            res = await run(p, scheme)
            for screen, items in res.items():
                for it in items:
                    flag = 'FAIL' if it['ratio'] < 4.5 else 'ok  '
                    if it['ratio'] < 4.5: bad += 1
                    print(f"{flag} {scheme:5} {screen:5} {it['ratio']:5} {it['s']:22} {it['text']}")
    print('FAILURES', bad)
asyncio.run(main())
