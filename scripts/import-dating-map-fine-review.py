"""Merge point-keyed visual review, independently binding every edit to its frame."""
import argparse, csv, json
from pathlib import Path

parser=argparse.ArgumentParser()
parser.add_argument('inputs',type=Path,nargs='+')
args=parser.parse_args()
with Path('docs/dating-map-visual-qa/points.csv').open(encoding='utf-8-sig',newline='') as f:
    evidence={(r['scene'],r['key']):r for r in csv.DictReader(f)}
path=Path('scripts/dating-map-anatomy-review.json')
combined={}
for p in args.inputs:
    source=json.loads(p.read_text(encoding='utf-8-sig'))
    for scene,by_key in source.items():
        for key,change in by_key.items():
            row=evidence.get((scene,key))
            if row is None:
                raise ValueError(f'Unknown review key {scene}:{key} in {p.name}')
            if not row['image']:
                raise ValueError(f'Missing frame for {scene}:{key} in {p.name}')
            if change.get('unverified'):continue
            target=combined.setdefault(scene,{})
            if key in target and not p.name.startswith('finish-'):
                raise ValueError(f'Conflicting visual reviewers on {scene}:{key}')
            frame=dict(stage=int(row['stage']),tool=int(row['tool']),animation=row['animation'],time=float(row['time']))
            for field,value in frame.items():
                if field in change and change[field]!=value:raise ValueError(f'Changed frame: {scene}:{key}')
            target[key]={**target.get(key,{}),**change,**frame,'image':row['image']}
path.write_text(json.dumps(combined,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print('Visual point reviews:',sum(map(len,combined.values())), 'scenes:',len(combined))
