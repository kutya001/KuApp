"""Ярлыки приложений: links/<id>.json (прежний адрес /?app=<id>), links/a/<id>.json (своя установка по адресу /a/<id>/) и картинки 192 и 512 из apps/index.json (значок и цвет каталога).
Запуск после добавления или переименования приложения: python scripts/make-links.py (нужны playwright, Pillow и Chromium).
Только описания, без картинок: python scripts/make-links.py json"""
import asyncio, json, os, pathlib, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'links'
PAGE = '''<body style="margin:0"><div style="width:512px;height:512px;display:grid;place-items:center;background:linear-gradient(150deg,color-mix(in srgb,%(c)s 35%%,#fff),%(c)s);font:%(size)spx/1 'Noto Color Emoji',sans-serif;color:#16213d">%(icon)s</div>'''


APPS = [g for c in json.loads((ROOT / 'apps/index.json').read_text('utf-8'))['categories'] for g in c['games']]


def receives(base):
    """«Поделиться» и «Открыть с помощью»: то же, что в manifest.json. На Android фильтр строится только по типам: text/plain нужен и для ссылок,
    application/octet-stream — так старые Android и мессенджеры подписывают .md. Приём — platform/js/share.js."""
    return {
        'share_target': {'action': base + 'share', 'method': 'POST', 'enctype': 'multipart/form-data', 'params': {'title': 'title', 'text': 'text', 'url': 'url', 'files': [
            {'name': 'files', 'accept': ['text/markdown', 'text/x-markdown', 'text/plain', 'application/octet-stream', '.md', '.markdown', '.txt']}]}},
        'file_handlers': [{'action': base, 'accept': {'text/markdown': ['.md', '.markdown'], 'text/plain': ['.txt']}}],
    }


def manifest(g, path, img, **where):
    path.write_text(json.dumps({
        'id': where['start_url'], 'name': g['name'], 'short_name': g['name'], 'description': g.get('desc', ''), 'lang': 'ru', **where, 'display': 'standalone', 'orientation': 'any',
        'background_color': '#eef2f9', 'theme_color': '#eef2f9',
        'icons': [{'src': f"{img}{g['id']}-{s}.png", 'sizes': f'{s}x{s}', 'type': 'image/png', 'purpose': 'any maskable' if s == 512 else 'any'} for s in (192, 512)],
        **(receives(where['scope']) if g['id'] == 'diary' and where['scope'] == '/a/diary/' else {}),
    }, ensure_ascii=False, indent=1) + '\n', 'utf-8')


def manifests():
    (OUT / 'a').mkdir(parents=True, exist_ok=True)
    for g in APPS:
        manifest(g, OUT / f"{g['id']}.json", '', start_url=f"../?app={g['id']}", scope='../')
        manifest(g, OUT / 'a' / f"{g['id']}.json", '../', start_url=f"/a/{g['id']}/", scope=f"/a/{g['id']}/")


async def pictures():
    from PIL import Image
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM') or None)
        for g in APPS + [{'id': 'online', 'name': 'Онлайн', 'icon': '🌐', 'color': '#5b8cff'}]:
            for size in (512, 192):
                pg = await b.new_page(viewport={'width': 512, 'height': 512}, device_scale_factor=size / 512)
                await pg.set_content(PAGE % {'c': g['color'], 'icon': g['icon'], 'size': 270 if len(g['icon']) < 3 and ord(g['icon'][0]) > 0x2700 or len(g['icon']) > 2 else 190})
                f = OUT / f"{g['id']}-{size}.png"; await pg.screenshot(path=f); await pg.close()
                Image.open(f).convert('RGB').quantize(128).save(f, optimize=True)               # втрое меньше места
        await b.close()
manifests()
if 'json' not in sys.argv: asyncio.run(pictures())
