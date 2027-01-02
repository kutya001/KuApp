#!/usr/bin/env python3
"""Запускает только те проверки, которых касается правка. Обычный запуск — без параметров:

    python3 tests/check.py                 что изменилось после выпуска (origin/main) — то и проверить
    python3 tests/check.py --list          только показать список и причины
    python3 tests/check.py chess diary     проверить названные приложения целиком, что бы ни менялось
    python3 tests/check.py --since HEAD~1  сравнивать с другим местом истории
    python3 tests/check.py --again         и то, что с тем же содержимым уже прошло
    python3 tests/check.py --all           всё подряд (правка общего ядра, большой ремонт)

Пройденное запоминается в tests/.state.json вместе с отпечатком файлов: пока они не менялись, повторно не запускается.
Новая группа в browser_test.py или новый *.test.mjs — строка в GROUPS или NODE ниже, иначе не пройдёт project.test.mjs.
Вывод каждой проверки — tests/.out/, SHOTS=папка сохраняет снимки. Нужны POSTGREST и CHROMIUM (см. README.md)."""
import ast, concurrent.futures as cf, hashlib, json, os, re, subprocess, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STATE, OUT = ROOT / 'tests/.state.json', ROOT / 'tests/.out'

# группа: приложения. «4» — четыре экрана отдельными запусками, «apps» — умеет APPS=…, только названные приложения,
# «+имя» — открывает и это приложение, но от его правок не запускается,
# «net» — партия через сервер: правка общей функции базы запускает из групп игры только их
GROUPS = {
    'company': 'company 4', 'coassets': 'company 4', 'corefs': 'company 4', 'coplan': 'company 4',
    'finplan': 'finance 4', 'finhide': 'finance 4', 'findash': 'finance company 4', 'finfull': 'finance company 4', 'side': 'finance company diary 4', 'fincells': 'finance company', 'visits': 'finance', 'finance': 'finance', 'finui': 'finance 4', 'finai': 'finance', 'finchat': 'finance',
    'voice': 'diary dictionary 4', 'voicereal': 'diary dictionary', 'voiceload': '+dictionary 4',
    'diary': 'diary +finance', 'diarynet': 'diary', 'diarymotion': 'diary', 'diaryedit': 'diary', 'diarytime': 'diary', 'diarywork': 'diary', 'diaryplans': 'diary', 'diaryquick': 'diary', 'diaryhome': 'diary', 'diarymd': 'diary 4', 'share': 'diary 4', 'namaz': 'namaz 4', 'namazreal': 'namaz',
    'dictionary': 'dictionary', 'studio': 'dictionary 4', 'korean': 'dictionary 4',
    'kidschool': 'kidschool 4', 'kidsteps': 'kidschool 4', 'kidages': 'kidschool 4', 'sets': 'dictionary 4', 'ownwords': 'dictionary 4',
    'chess': 'chess 4', 'chesslearn': 'chess 4', 'chessnet': 'chess net', 'chesslook': 'chess', 'durak': 'durak 4', 'duraknet': 'durak net', 'duraklook': 'durak',
    'battleship': 'battleship', 'battlelook': 'battleship', 'battlenet': 'battleship net', 'spider': 'spider 4',
    'kit': 'tower', 'kitrace': 'tower net', 'kitarcade': 'flapball ballrun helix apps',
    'kitblocks': 'sand woodblock escape apps', 'kitduo': 'checkers dots apps', 'kitpuzzle': 'onefill colorfill arrows paintmaze apps',
    'kitall': 'flapball onefill sand tower escape colorfill ballrun arrows helix paintmaze woodblock dots checkers apps skyhop toguz', 'kitnets': 'flapball onefill sand tower escape colorfill ballrun arrows helix paintmaze woodblock apps net skyhop', 'chat': 'tictac durak net',
    'chatfit': 'arrows ballrun battleship billiard checkers chess colorfill dots durak escape flapball helix onefill paintmaze reversi sand sudoku tictac tower wallrush woodblock apps net toguz', 'market': 'marketplace', 'worlds': 'kucraft',
    'kucraft': 'kucraft', 'builder': 'tpb trainer', 'utils': 'tpb trainer apps',
    'online': 'tictac net', 'audit3': 'finance company diary trainer tpb marketplace apps', 'audit2': 'blockblast mathcross 2048 fifteen sudoku minesweeper watersort memory snakepuzzle tictac reversi battleship chess durak spider wallrush wordle apps net',
    'skyhop': 'skyhop 4', 'toguz': 'toguz 4', 'toguznet': 'toguz net', 'toguzkid': 'kidschool toguz',
    'rubezh': 'rubezh 4',
    'blockblast': 'blockblast', 'mathcross': 'mathcross', 'billiard': 'billiard', 'pong': 'pong', 'arcade': 'tetris snake apps', 'puzzles': 'watersort snakepuzzle memory tictac 4 apps',
    'audit1': 'tetris snake breakout bounce pacman flappy dino kucraft pong basketball billiard apps',
    'runners': 'pacman flappy dino basketball 4 apps', 'classic': 'minesweeper sudoku breakout bounce dino flappy apps', 'touch': '2048 basketball pacman memory fifteen apps', 'controls': 'bounce snake pacman dino flappy 4 apps',
    'farm': 'farm', 'farm3d': 'farm', 'farmplay': 'farm', 'farmqueue': 'farm', 'farmraid': 'farm', 'farmtale': 'farm', 'farmtaleph': 'farm', 'farmlife': 'farm', 'farmlifeph': 'farm', 'farmback': 'farm',
    # одинаковое для многих приложений: открываются только изменённые
    'launch': '* 4 apps', 'back': '* apps', 'art': '* apps', 'gametheme': 'игры 4 apps', 'finish': 'игры trainer apps', 'realxp': 'игры apps',
    # оболочка: к приложениям не относится
    **dict.fromkeys(('platform', 'menu', 'scroll', 'access', 'kids', 'telegram', 'saves', 'progress', 'xp', 'links', 'news', 'themes', 'full', 'shell', 'guide', 'cache', 'offline'), ''),
}
MARKS = ('4', 'apps', 'net')
CROSS = [g for g, v in GROUPS.items() if v.split()[:1] in (['*'], ['игры'])]
SHELL = [g for g, v in GROUPS.items() if not v]
# тест без браузера: приложения
NODE = {
    'project': '', 'supabase': '', 'telegram': '',
    'chat': 'tictac durak net', 'visits': 'finance', 'finance': 'finance company',
    'finance-claude': 'finance diary', 'plans': 'finance company', 'board': 'finance company', 'company': 'company',
    'company-db': 'company', 'kids': '', 'kidschool': 'kidschool chess checkers toguz', 'toguz': 'toguz', 'kidchess': 'kidschool chess', 'kidcode': 'kidschool', 'kidthink': 'kidschool',
    'diary': 'diary', 'diaryedit': 'diary', 'diarymd': 'diary', 'share': 'diary', 'namaz': 'namaz', 'namazbook': 'namaz', 'studio': 'dictionary',
    'korean': 'dictionary', 'chess': 'chess', 'chess-learn': 'chess',
    'chess-net': 'chess net', 'durak': 'durak', 'durak-net': 'durak net',
    'packs': 'dictionary', 'voice': 'diary dictionary',
    'battleship': 'battleship net', 'spider': 'spider', 'race': 'tower net', 'games': 'snakepuzzle blockblast mathcross 2048 billiard farm', 'kitarcade': 'flapball ballrun helix', 'kitblocks': 'sand woodblock escape',
    'audit3': 'finance company', 'kitduo': 'checkers dots', 'kitpuzzle': 'onefill colorfill arrows paintmaze',
    'skyhop': 'skyhop', 'rubezh': 'rubezh',
}
# общий файл (начало пути): группы, которые проверяют именно его. Приложения, которые его подключают, проходят ещё и сквозные группы
SHARED = {
    'shared/js/ku-guide': 'guide', 'shared/css/ku-guide': 'guide', 'shared/guides/': 'guide n:project',
    'shared/js/ku-game': 'kit kitrace kitall kitnets n:race', 'shared/css/ku-game': 'kit kitall', 'shared/js/ku-chat': 'chat chatfit n:chat', 'shared/css/ku-chat': 'chat chatfit', 'shared/js/kunet': 'online chat kitrace kitnets battlenet duraknet chessnet back',
    'shared/js/ku-voice': 'voice voicereal voiceload', 'shared/js/ku-say': 'voice n:voice', 'shared/css/ku-voice': 'voice voiceload', 'shared/voice/': 'voicereal n:voice', 'shared/vendor/ort': 'voicereal', 'shared/vendor/mediapipe': 'namaz', 'shared/vendor/amiri': 'namaz',
    'shared/js/lock': 'diary finance', 'shared/js/theme': 'themes shell', 'shared/css/themes': 'themes shell', 'shared/js/cloud': 'platform saves access online', 'shared/js/config': 'platform',
}
# файл оболочки: его группы; остальные файлы оболочки — вся оболочка
PLATFORM = {
    'platform/js/share.js': 'share offline links n:share', 'platform/js/voice.js': 'voiceload', 'platform/js/guides.js': 'guide', 'platform/js/changelog.js': 'news', 'platform/js/access.js': 'access menu kids', 'platform/js/admin-access.js': 'access', 'platform/css/access.css': 'access',
    'platform/js/admin.js': 'platform access kids', 'platform/js/chat.js': 'chat', 'platform/css/chat.css': 'chat', 'platform/js/telegram.js': 'telegram',
    'platform/css/telegram.css': 'telegram', 'platform/js/xp.js': 'xp realxp', 'platform/js/stats.js': 'xp', 'platform/js/saves.js': 'saves progress platform',
    'platform/js/save-mark.js': 'progress', 'platform/js/kids.js': 'kids n:kids', 'platform/css/kids.css': 'kids',
    'platform/js/shortcuts.js': 'links shell', 'platform/js/catalog.js': 'menu shell', 'platform/js/devguide.js': 'platform', 'platform/js/profile.js': 'xp platform', 'platform/js/online.js': 'online back',
    'platform/js/account.js': 'platform access telegram', 'platform/js/settings.js': 'shell full platform', 'platform/js/app-frame.js': 'launch back full shell links offline', 'platform/js/back.js': 'back menu links',
}
FUNCS = {'account': 'platform access n:supabase', 'finance': 'finchat diarynet n:finance-claude n:diary', 'telegram': 'telegram n:telegram', 'visits': 'visits n:visits'}      # функции сервера


def git(*a): return subprocess.run(['git', '-c', 'core.quotePath=false', *a], cwd=ROOT, capture_output=True, text=True).stdout


def catalog(text): return {g['id']: (g, c['id'] == 'tools') for c in json.loads(text)['categories'] for g in c['games']}


CAT = catalog((ROOT / 'apps/index.json').read_text('utf-8'))
ALL_APPS, GAMES = list(CAT), [i for i, (g, tool) in CAT.items() if not tool]


def apps_of(group):
    out = []
    for w in GROUPS[group].split():
        if w not in MARKS and w[0] != '+': out += ALL_APPS if w == '*' else GAMES if w == 'игры' else [w]
    return out


# ── Кто подключает файл: читаем страницы и скрипты, чтобы список не вести руками ──
def users_of(path):
    """Приложения, на страницах которых подключён файл shared/… или файл другого приложения."""
    tail = path if path.startswith('shared/') else path.removeprefix('apps/'); out = []
    for d in (ROOT / 'apps').iterdir():
        if d.is_dir() and not path.startswith(f'apps/{d.name}/') and any('../' + tail in p.read_text('utf-8') for p in d.glob('*.html')): out.append(d.name)
    return out


# ── База: какие приложения зовут то, что меняет миграция ──
def sql_apps(path):
    """Новое ничьё, кроме своего приложения; добавленная колонка чужого не меняет."""
    text = re.sub(r'(?is)alter\s+table\s+[^;]*?\sadd\s+column\b[^;]*;', '', (ROOT / path).read_text('utf-8')); name = r'(?:public|private)\.(\w+)'
    new = set(re.findall(r'(?i)\b(?:create|alter)\s+(?:or\s+replace\s+)?(?:table|function|policy\s+\S+\s+on)\s+(?:if\s+not\s+exists\s+|if\s+exists\s+)?' + name, text))
    bodies = {}
    for f in sorted((ROOT / 'supabase/migrations').glob('*.sql')):
        for m in re.finditer(r'(?is)create\s+(?:or\s+replace\s+)?function\s+' + name + r'(.*?)(\$\w*\$)(.*?)\3', f.read_text('utf-8')): bodies[m[1]] = m[4]
    calls, step = set(new), set(new)
    while step:                                                       # от изменённого — вверх, к тем, кто его зовёт
        rx = re.compile(r'\b(?:' + '|'.join(map(re.escape, step)) + r')\b'); step = {f for f, b in bodies.items() if f not in calls and rx.search(b)}; calls |= step
    rx = re.compile(r"""['"`](?:rpc/)?(""" + '|'.join(map(re.escape, calls)) + r""")['"`?]"""); apps, files = set(), set()
    for p in [*(ROOT / 'apps').rglob('*.js'), *(ROOT / 'shared/js').glob('*.js'), *(ROOT / 'platform/js').glob('*.js')]:
        r = p.relative_to(ROOT).as_posix()
        if rx.search(p.read_text('utf-8')): apps.add(r.split('/')[1]) if r.startswith('apps/') else files.add(r)
    return apps, files


# ── Тесты: какие группы задела правка в самих тестах ──
class Py:
    def __init__(self, read):
        self.mods = {}
        for f in sorted({p.name for p in (ROOT / 'tests').glob('browser_*.py')}):
            try: tree = ast.parse(read(f))
            except (SyntaxError, TypeError): continue
            d, imp = {}, {}
            for n in tree.body:
                if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)): d[n.name] = n
                elif isinstance(n, ast.Assign):
                    for x in (x for t in n.targets for x in ast.walk(t) if isinstance(x, ast.Name)): d[x.id] = n
                elif isinstance(n, ast.ImportFrom): imp.update({a.asname or a.name: (n.module + '.py', a.name) for a in n.names})
            self.mods[f] = (d, imp)

    def find(self, f, name):
        d, imp = self.mods.get(f, ({}, {}))
        if name in d: return f, name
        return self.find(*imp[name]) if name in imp and imp[name][0] in self.mods else None

    def text(self, key): return ast.dump(self.mods[key[0]][0][key[1]])

    def tree(self, key):
        """Всё, на что опирается функция, по всем файлам тестов."""
        seen, st = {key}, [key]
        while st:
            f, name = st.pop()
            for x in ast.walk(self.mods[f][0][name]):
                k = None
                if isinstance(x, ast.Name): k = self.find(f, x.id)
                elif isinstance(x, ast.Attribute) and isinstance(x.value, ast.Name): k = self.find('browser_test.py', x.attr) if x.value.id == 'T' else self.find(x.value.id + '.py', x.attr)
                if k and k not in seen and k[1] not in ('GROUPS', 'main'): seen.add(k); st.append(k)
        return seen


def group_fns(py):
    g = py.mods['browser_test.py'][0]['GROUPS'].value; out = {'offline': ('browser_test.py', 't_offline')}
    for k, v in zip(g.keys, g.values): out[k.value] = ('browser_test.py', v.id) if isinstance(v, ast.Name) else (v.value.id + '.py', v.attr)
    return {g: py.find(*k) for g, k in out.items()}


def test_changes(base):
    """(группа, приложения или None) для каждой правки в browser_*.py. Общие помощники всех групп не в счёт: их проверит любой запуск."""
    now = Py(lambda f: (ROOT / 'tests' / f).read_text('utf-8')); was = Py(lambda f: git('show', f'{base}:tests/{f}')); fns = group_fns(now); trees = {g: now.tree(k) for g, k in fns.items()}
    changed = {}
    for f, (d, _) in now.mods.items():
        for n in d:
            if n in ('GROUPS', 'main'): continue
            o = was.mods.get(f, ({}, {}))[0].get(n)
            if o is None or ast.dump(o) == now.text((f, n)): continue                 # новое само по себе не повод: изменился тот, кто его зовёт
            keys, a, b = None, getattr(d[n], 'value', None), getattr(o, 'value', None)
            if isinstance(a, ast.Dict) and isinstance(b, ast.Dict) and all(isinstance(k, ast.Constant) and k.value in CAT for k in a.keys):      # словарь «приложение: что делать»
                old = {k.value: ast.dump(v) for k, v in zip(b.keys, b.values) if k}; keys = {k.value for k, v in zip(a.keys, a.values) if old.get(k.value) != ast.dump(v)}
            elif isinstance(a, (ast.Set, ast.Tuple, ast.List)) and isinstance(b, (ast.Set, ast.Tuple, ast.List)) and all(isinstance(x, ast.Constant) and x.value in CAT for x in a.elts):      # список приложений
                keys = {x.value for x in a.elts} ^ {x.value for x in b.elts if isinstance(x, ast.Constant)}
            changed[(f, n)] = keys
    out = []
    for key, keys in changed.items():
        hit = [g for g, t in trees.items() if key in t]
        if len(hit) <= len(trees) / 3: out += [(g, keys, f'тест {key[0]}: {key[1]}') for g in hit]
    return out


# ── Выбор ──
class Plan:
    def __init__(self): self.jobs = {}                               # (вид, имя) → {приложения}, {причины}, {файлы}

    def add(self, name, why, file=None, apps=None):
        kind, name = ('node', name[2:]) if name.startswith('n:') else ('web', name); j = self.jobs.setdefault((kind, name), {'apps': set(), 'why': set(), 'files': set(), 'full': False})
        if kind == 'web' and 'apps' in GROUPS[name].split():
            if apps is None: j['full'] = True
            else: j['apps'] |= set(apps) & set(apps_of(name))
        j['why'].add(why)
        if file: j['files'].add(file)

    def app(self, a, why, file=None, deep=True):
        """Приложение изменилось: его группы и его доля сквозных. deep=False — изменился лишь подключённый общий файл."""
        for g in GROUPS:
            if a in apps_of(g) and (deep or g in CROSS): self.add(g, why, file, [a])
        if deep:
            for t, v in NODE.items():
                if a in v.split(): self.add('n:' + t, why, file)

    def base(self, a, why, file):
        """Изменилась функция базы, которую приложение зовёт: у сетевых игр — партия по сети, у остальных — всё приложение."""
        net = [g for g in GROUPS if a in apps_of(g) and 'net' in GROUPS[g].split()]
        if not net: return self.app(a, why, file)
        for g in net: self.add(g, why, file, [a])
        for t, v in NODE.items():
            if a in v.split() and 'net' in v.split(): self.add('n:' + t, why, file)

    def words(self, names, why, file, apps=None):
        for n in names.split(): self.add(n, why, file, apps)


def select(files, base):
    p, notes = Plan(), []
    for f in files:
        part = f.split('/')
        if f.startswith('apps/') and len(part) > 2:
            if part[1] in CAT: p.app(part[1], part[1], f)
            for a in users_of(f): p.app(a, f'{a} подключает {f}', f)
            if any(f'../{"/".join(part[0:])}' in q.read_text('utf-8') for q in (ROOT / 'supabase/functions/finance').glob('*.js')): p.words(FUNCS['finance'], 'функция finance берёт ' + f, f)
        elif f == 'apps/index.json':
            try: was = catalog(git('show', f'{base}:{f}'))
            except ValueError: was = {}
            for a in CAT:
                if CAT[a] != was.get(a): p.app(a, a + ': запись в каталоге', f, deep=a not in was)
            p.words('menu shell links', 'каталог', f)
        elif f.startswith('shared/'):
            for k, v in SHARED.items():
                if f.startswith(k): p.words(v, 'общий ' + f, f)
            u = users_of(f); notes.append(f'{f} подключают приложения: {len(u)}. Для них — сквозные проверки; всё целиком — ключ --all')
            for a in u: p.app(a, 'общий ' + f, f, deep=False)
        elif f.startswith('supabase/migrations/'):
            apps, plat = sql_apps(f); p.add('n:supabase', 'миграция', f)
            for a in apps: p.base(a, f'{a} зовёт функции из {part[-1]}', f)
            for q in plat:
                for k, v in {**SHARED, **PLATFORM}.items():
                    if q.startswith(k): p.words(v, f'миграция {part[-1]} → {q}', f)
        elif f.startswith('supabase/functions/'): p.words(FUNCS.get(part[2], ' '.join(SHELL)), 'функция ' + part[2], f)
        elif re.fullmatch(r'tests/[\w-]+\.test\.mjs', f):
            if part[1][:-9] in NODE: p.add('n:' + part[1][:-9], 'сам тест', f)
        elif f == 'scripts/namaz-book.py': p.add('n:namazbook', 'сборка текстов', f)
        elif f == 'tests/supabase-stack.mjs': p.words('n:supabase platform online', 'стенд', f)
        elif f.startswith('platform/') or f in ('index.html', 'sw.js', 'manifest.json', 'link.html', 'connect.html'):
            for g in (PLATFORM.get(f) or ' '.join(SHELL)).split(): p.add(g, 'оболочка: ' + f, f)
    if any(re.match(r'tests/browser_\w+\.py', f) for f in files):
        for g, apps, why in test_changes(base):
            if apps is None or not apps_of(g) or set(apps) & set(apps_of(g)): p.add(g, why, None, apps)
    if files: p.add('n:project', 'всегда')
    return p, notes


def digest(paths):
    h = hashlib.sha256()
    for f in sorted(paths): q = ROOT / f; h.update(f.encode()); h.update(q.read_bytes() if q.is_file() else b'-')
    return h.hexdigest()[:16]


def explode(plan, files):
    """Задания с отпечатками: четыре экрана — четыре запуска."""
    py = Py(lambda f: (ROOT / 'tests' / f).read_text('utf-8')); fns = group_fns(py); out = []
    for (kind, name), j in plan.jobs.items():
        if kind == 'node': out.append({'id': 'n:' + name, 'kind': kind, 'name': name, 'env': {}, 'why': j['why'], 'print': digest((files if name == 'project' else j['files']) | {f'tests/{name}.test.mjs'})}); continue
        v = GROUPS[name].split(); env = {}
        if 'apps' in v and not j['full']:
            if not j['apps']: continue
            env['APPS'] = ','.join(sorted(j['apps']))
        src = hashlib.sha256(''.join(sorted(py.text(k) for k in py.tree(fns[name]))).encode()).hexdigest()[:16]; fp = digest(j['files']) + src
        for s in ('390', '360', '844', '1280') if '4' in v else (None,):
            e = {**env, **({'SCREEN': s} if s else {})}; out.append({'id': ' '.join([name, *(x for x in e.values())]), 'kind': kind, 'name': name, 'env': e, 'why': j['why'], 'print': fp})
    return out


def run(job, port, slow):
    t = time.time(); cmd = ['node', '--test', f"tests/{job['name']}.test.mjs"] if job['kind'] == 'node' else [sys.executable, '-u', 'tests/browser_test.py', job['name']]
    log = OUT / (re.sub(r'[^\w,-]+', '_', job['id'])[:90] + '.txt')
    try: r = subprocess.run(cmd, cwd=ROOT, env={**os.environ, **job['env'], 'PORT': str(port)}, stdout=log.open('w'), stderr=subprocess.STDOUT, timeout=slow).returncode
    except subprocess.TimeoutExpired: r = f'дольше {slow} с'
    text = log.read_text('utf-8', 'replace'); bad = re.findall(r'^\s*(?:СБОЙ .*|not ok .*)$', text, re.M); n = re.search(r'ИТОГО: (\d+)|^# pass (\d+)', text, re.M); skip = re.search(r'^# skipped ([1-9]\d*)', text, re.M)
    if not r and not n: r = 'проверок не было'
    if not r and job['kind'] == 'web' and n[1] == '0': r = 'ни одной проверки'
    return job, r, bad, int(n[1] or n[2]) if n else 0, time.time() - t, log, int(skip[1]) if skip else 0


def main():
    if sys.argv[1:] == ['--table']: return print(json.dumps({'groups': {g: apps_of(g) for g in GROUPS}, 'node': {t: v.split() for t, v in NODE.items()}, 'files': [*SHARED, *PLATFORM]}))      # для project.test.mjs
    argv = sys.argv[1:]; flags = {a for a in argv if a.startswith('--')}; rest = [a for a in argv if not a.startswith('--')]
    since = rest.pop(0) if '--since' in flags and rest else 'origin/main'; base = git('merge-base', since, 'HEAD').strip()
    if unknown := flags - {'--list', '--since', '--again', '--all'}: sys.exit('Нет такого ключа: ' + ' '.join(unknown))
    if bad := [a for a in rest if a not in CAT]: sys.exit('Нет такого приложения: ' + ' '.join(bad))
    if not base: sys.exit(f'Не нашёл {since}: git fetch origin main')
    files = set(git('diff', '--name-only', '--no-renames', base).split('\n') + git('ls-files', '--others', '--exclude-standard').split('\n')) - {''}
    if '--all' in flags:
        plan, notes = Plan(), []
        for g in GROUPS: plan.add(g, 'всё')
        for t in NODE: plan.add('n:' + t, 'всё')
    elif rest:
        plan, notes = Plan(), []; plan.add('n:project', 'всегда')
        for a in rest:
            mine = {f for f in git('ls-files', f'apps/{a}').split('\n') if f}
            for f in mine or [None]: plan.app(a, 'названо', f)
    else: plan, notes = select(files, base)
    jobs = explode(plan, files); state = json.loads(STATE.read_text()) if STATE.exists() else {}
    done = [j for j in jobs if state.get(j['id']) == j['print'] and not flags & {'--again', '--all'}]; todo = [j for j in jobs if j not in done]
    total = len(explode(everything(), files)); print(f'Изменено файлов: {len(files)}. Проверок к запуску: {len(todo)} из {total}' + (f', ещё {len(done)} уже прошли с этими же файлами' if done else ''))
    for n in notes: print('  ' + n)
    if '--list' in flags or not todo:
        for j in todo: print(f"  {j['id']:<34} {'; '.join(sorted(j['why'])[:2])}")
        return
    if any(j['kind'] == 'web' for j in todo) and not os.environ.get('POSTGREST'): sys.exit('Нужна переменная POSTGREST: путь к программе PostgREST (tests/README.md)')
    OUT.mkdir(exist_ok=True); [f.unlink() for f in OUT.glob('*.txt')]; red, t0, checks = [], time.time(), 0
    todo.sort(key=lambda j: -state.get('t:' + j['id'], 60))              # долгие — первыми, чтобы в конце никого не ждать
    with cf.ThreadPoolExecutor(min(4, os.cpu_count() or 2)) as pool:
        for k, x in enumerate(cf.as_completed([pool.submit(run, j, 9300 + i * 4, 900) for i, j in enumerate(todo)]), 1):
            job, r, bad, n, sec, log, skip = x.result(); ok = not r and not bad; checks += n; state['t:' + job['id']] = round(sec)
            if ok and not skip: state[job['id']] = job['print']
            else: state.pop(job['id'], None)
            print(f"{'  ок  ' if ok else ' СБОЙ '} {k}/{len(todo)}  {job['id']}  {n} проверок, {sec:.0f} с" + (f', пропущено {skip}' if skip else ''), flush=True)
            if not ok: red.append(job['id']); print('        ' + '\n        '.join([str(r)] * (not bad) + [b.strip()[:400] for b in bad[:6]] + [str(log.relative_to(ROOT))]), flush=True)
            STATE.write_text(json.dumps(state, ensure_ascii=False, indent=0, sort_keys=True))
    print(f'ИТОГО: {checks} проверок за {(time.time() - t0) / 60:.1f} мин. ' + ('Сбои: ' + ', '.join(red) if red else 'Всё прошло')); sys.exit(bool(red))


def everything():
    p = Plan()
    for g in GROUPS: p.add(g, '')
    for t in NODE: p.add('n:' + t, '')
    return p


if __name__ == '__main__': main()
