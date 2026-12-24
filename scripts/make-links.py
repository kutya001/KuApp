"""Ярлыки приложений: links/<id>.json и картинки 192 и 512 из apps/index.json (значок и цвет каталога).
Запуск после добавления или переименования приложения: python scripts/make-links.py (нужны playwright, Pillow и Chromium)."""
import asyncio, json, os, pathlib
from PIL import Image
from playwright.async_api import async_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'links'
PAGE = '''<body style="margin:0"><div style="width:512px;height:512px;display:grid;place-items:center;background:linear-gradient(150deg,color-mix(in srgb,%(c)s 35%%,#fff),%(c)s);font:%(size)spx/1 'Noto Color Emoji',sans-serif;color:#16213d">%(icon)s</div>'''


async def main():
    apps = [g for c in json.loads((ROOT / 'apps/index.json').read_text('utf-8'))['categories'] for g in c['games']]
    OUT.mkdir(exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get('CHROMIUM') or None)
        for g in apps + [{'id': 'online', 'name': 'Онлайн', 'icon': '🌐', 'color': '#5b8cff'}]:
            for size in (512, 192):
                pg = await b.new_page(viewport={'width': 512, 'height': 512}, device_scale_factor=size / 512)
                await pg.set_content(PAGE % {'c': g['color'], 'icon': g['icon'], 'size': 270 if len(g['icon']) < 3 and ord(g['icon'][0]) > 0x2700 or len(g['icon']) > 2 else 190})
                f = OUT / f"{g['id']}-{size}.png"; await pg.screenshot(path=f); await pg.close()
                Image.open(f).convert('RGB').quantize(128).save(f, optimize=True)               # втрое меньше места
            if g['id'] == 'online': continue
            (OUT / f"{g['id']}.json").write_text(json.dumps({
                'id': f"../?app={g['id']}", 'name': g['name'], 'short_name': g['name'], 'description': g.get('desc', ''), 'lang': 'ru',
                'start_url': f"../?app={g['id']}", 'scope': '../', 'display': 'standalone', 'orientation': 'any',
                'background_color': '#eef2f9', 'theme_color': '#eef2f9',
                'icons': [{'src': f"{g['id']}-{s}.png", 'sizes': f'{s}x{s}', 'type': 'image/png', 'purpose': 'any maskable' if s == 512 else 'any'} for s in (192, 512)],
            }, ensure_ascii=False, indent=1) + '\n', 'utf-8')
        await b.close()
asyncio.run(main())
