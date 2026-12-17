import collections
import functools
import json
import os
import sys
from pathlib import Path
from PIL import Image

root = Path(os.environ.get('BD2_ASSET_ROOT', '../Brown-Dust-2-Asset')) / 'spine-4.2/illust/illust_dating'
report = Path(os.environ.get('BD2_VISUAL_QA', Path(os.environ['TEMP']) / 'bd2-dating-visual-review'))

@functools.lru_cache(maxsize=18)
def page(name):
    filename = (root / name).resolve()
    if not filename.is_relative_to(root.resolve()) or filename.suffix.lower() != '.png':
        raise ValueError('invalid local atlas page')
    with Image.open(filename) as im:
        return im.convert('RGBA')

def rank(sites):
    evidence = {}
    for i, stack in enumerate(sites):
        remaining = 1.
        weight = 2. if i == 0 else 1.
        for texture, region, slot, bone, u, v, opacity, mode in stack:
            if mode != 0 or not (0 <= u <= 1 and 0 <= v <= 1):
                continue
            im = page(texture)
            x, y = min(im.width - 1, int(u * im.width)), min(im.height - 1, int(v * im.height))
            rgba = im.getpixel((x, y))
            a = rgba[3] / 255 * opacity
            if a < 0.18:
                continue
            amount = remaining * a * weight
            key = (texture, region, slot, bone)
            if key not in evidence:
                evidence[key] = dict(page=texture, region=region, slot=slot, bone=bone, weight=0, pixel=[x,y], rgba=list(rgba), samples=0, center=False)
            e = evidence[key]
            e['weight'] += amount
            e['samples'] += 1
            e['center'] = e['center'] or i == 0
            remaining *= 1 - a
            if remaining < 0.025:
                break
    values = sorted(evidence.values(),key=lambda x:-x['weight'])
    for e in values:
        e['weight'] = round(e['weight'],2)
    return values[:8]

selected = set(sys.argv[1].split(',')) if len(sys.argv)>1 else None
for f in sorted(report.glob('illust_dating*-projection.json'),key=lambda f:int(f.name.split('-')[0][13:])):
    if selected and f.name.split('-')[0][13:] not in selected:
        continue
    rows=json.loads(f.read_text(encoding='utf-8'))
    for r in rows:
        if 'sites' in r:
            r['pixels']=rank(r.pop('sites'))
    name=f.name.replace('-projection.json','-pixels.json')
    (report/name).write_text(json.dumps(rows,ensure_ascii=False),encoding='utf-8')
    print(name,len(rows),sum(bool(x.get('pixels')) for x in rows),flush=True)
