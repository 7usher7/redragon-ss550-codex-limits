from pathlib import Path
import json
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

BASE = Path(__file__).resolve().parent
P = BASE / 'com.hermes.codex.limits.sdPlugin'
DIST = BASE / 'artifacts'
VERSION = json.loads((P/'manifest.json').read_text(encoding='utf-8'))['Version']
assert VERSION == json.loads((P/'package.json').read_text(encoding='utf-8'))['version']
DIST.mkdir(exist_ok=True)


def bundle(name, files):
    out = DIST / name
    with ZipFile(out, 'w', compression=ZIP_DEFLATED, compresslevel=9) as z:
        for p in sorted(files):
            info = ZipInfo(p.relative_to(BASE).as_posix(), (2026, 1, 1, 0, 0, 0))
            info.compress_type = ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            z.writestr(info, p.read_bytes(), compresslevel=9)
    with ZipFile(out) as z:
        if z.testzip() is not None:
            raise RuntimeError(f'Bad archive: {out}')
        print(out.name, f'{len(z.namelist())} files', out.stat().st_size, 'bytes')


own = [P/f for f in ('manifest.json','package.json','package-lock.json','config.example.json')]
own += sorted((P/'plugin').glob('*.js')) + sorted((P/'static').glob('*.png'))
own += [P/'propertyInspector'/f for f in ('index.html','inspector.js')]
ws = P/'node_modules'/'ws'
external = [ws/f for f in ('package.json','index.js','wrapper.mjs','browser.js','LICENSE','README.md')]
external += sorted((ws/'lib').glob('*.js'))
assert all(p.is_file() for p in own) and (ws/'lib'/'websocket.js').is_file()
assert (P/'package-lock.json').is_file()
docs = [BASE/'README.md', BASE/'CHANGELOG.md']
if (BASE/'LICENSE').is_file():
    docs.append(BASE/'LICENSE')
bundle(f'redragon-ss550-codex-limits-{VERSION}.zip', [*docs,*own,*external])
bundle(f'redragon-ss550-codex-limits-{VERSION}-source.zip', [*docs, BASE/'.gitignore', BASE/'build.py', *own, *sorted((BASE/'test').rglob('*.js'))])
