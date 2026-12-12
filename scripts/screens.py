# Screenshot the app with a fake GitHub API backed by the local data repo.
import asyncio, base64, hashlib, json, os, sys, urllib.parse
from playwright.async_api import async_playwright
# usage: python3 scripts/screens.py URL OUT_DIR DATA_DIR   (not shipped; dev aid)
URL=sys.argv[1]; OUT=sys.argv[2]; DATA=sys.argv[3]; os.makedirs(OUT,exist_ok=True)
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

async def run(p, scheme, w, h, tag):
    b=await p.chromium.launch()
    ctx=await b.new_context(viewport={'width':w,'height':h},device_scale_factor=2,color_scheme=scheme)
    await ctx.route('https://api.github.com/**',handle)
    pg=await ctx.new_page(); await pg.goto(URL); await pg.wait_for_timeout(1500)
    async def shot(n, full=False):
        await pg.screenshot(path=f'{OUT}/{tag}-{n}.png', full_page=full)
        sw = await pg.evaluate('document.documentElement.scrollWidth - window.innerWidth')
        if sw > 0:
            print(f'OVERFLOW {tag}-{n}: {sw}px wider than the screen')
            if os.environ.get('WHO'):
                print(await pg.evaluate('''() => [...document.querySelectorAll('body *')].filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 && r.width > 0 }).filter(e => ![...e.children].some(c => c.getBoundingClientRect().right > innerWidth + 1)).slice(0, 6).map(e => e.tagName + '.' + e.className + ' right=' + Math.round(e.getBoundingClientRect().right) + ' ' + (e.textContent||'').slice(0,30))'''))
    await shot('00-welcome')
    await pg.get_by_label('What should I call you?').fill('Ana')
    await pg.get_by_role('button',name='Continue').click(); await pg.wait_for_timeout(600)
    await pg.get_by_role('button',name='Settings',exact=True).click(); await pg.wait_for_timeout(300)
    await pg.locator('input[type=password]').first.fill('ghp_demo')
    await pg.get_by_role('button',name='Save',exact=True).click(); await pg.wait_for_timeout(4000)
    await shot('09-settings', True)
    await pg.get_by_role('button',name='Study',exact=True).click(); await pg.wait_for_timeout(800)
    await shot('01-study')
    await pg.get_by_role('button',name='Custom session').click(); await pg.wait_for_timeout(400)
    await shot('02-setup')
    await pg.locator('.sticky-cta button').click(); await pg.wait_for_timeout(600)
    await pg.locator('button.opt').nth(1).click(); await pg.wait_for_timeout(200)
    await pg.get_by_role('button',name='Sure',exact=True).click(); await pg.wait_for_timeout(400)
    await shot('03-answered', True)
    await pg.get_by_role('button',name='End session').click(); await pg.wait_for_timeout(600)
    await shot('04-summary')
    await pg.get_by_role('button',name='Progress',exact=True).click(); await pg.wait_for_timeout(500)
    await pg.get_by_role('button',name='Medicine').first.click(); await pg.wait_for_timeout(200)
    await shot('05-progress', True)
    await pg.get_by_role('button',name='Bank',exact=True).click(); await pg.wait_for_timeout(500)
    await shot('06-bank')
    await pg.get_by_role('button',name='Open question').first.click(); await pg.wait_for_timeout(500)
    await shot('07-question', True)
    await pg.get_by_role('button',name='Study',exact=True).click(); await pg.wait_for_timeout(400)
    await pg.get_by_role('button',name='OSCE',exact=False).first.click(); await pg.wait_for_timeout(500)
    await shot('08-osce')
    await pg.get_by_role('button',name='Open').first.click(); await pg.wait_for_timeout(600)
    await shot('10-station')
    await b.close()

async def main():
    async with async_playwright() as p:
        sizes = os.environ.get('SIZES')
        if sizes:
            for item in sizes.split(','):
                tag, wh = item.split('=')
                w, h = map(int, wh.split('x'))
                await run(p, 'light', w, h, tag)
            return
        for scheme in ('light','dark'):
            await run(p, scheme, 390, 844, f'phone-{scheme}')
        await run(p, 'light', 820, 1180, 'ipad-light')
asyncio.run(main())
