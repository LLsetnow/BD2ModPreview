import collections,json,os,re,csv
from pathlib import Path
from PIL import Image
from dating_map_direction import refine_positions, pending_oriented_duplicates
from dating_map_fine_locations import anatomy_refine, scenery_refine, inherit_annotated_texture, add_nearby_landmark_labels, classify_coincident_positions
from dating_map_action_context import add_context, add_pose_context

work=Path(os.environ.get('BD2_VISUAL_QA',Path(os.environ['TEMP'])/'bd2-dating-visual-review'))
shots=json.loads((work/'shots-index.json').read_text(encoding='utf-8'))
terms={}
patterns=[]
locs=('zh-CN','en-US','ja-JP','ko-KR')
for line in Path('scripts/dating-map-visual-terms.tsv').read_text(encoding='utf-8').splitlines():
    if not line or line.startswith('#'):
        continue
    key,zh,en,ja,ko,aliases=line.split('|')
    if key in terms:
        raise ValueError(key)
    terms[key]=dict(zip(locs,(zh,en,ja,ko)))
    for alias in aliases.split(','):
        patterns.append((len(alias),re.compile(r'(?<![a-z])'+re.escape(alias)+r'(?![a-z])'),key))
patterns.sort(key=lambda x:-x[0])
paired=set('eye eyebrow cheek ear shoulder forearm elbow wrist finger hand arm upper_arm hip thigh knee calf ankle foot heel sole toes instep leg boots heels shoes stocking socks gloves sleeve cuff hand_palm'.split())
def detect_region(text):
    n=re.sub(r'[^a-z0-9]+','_',text.lower())
    for _,pattern,key in patterns:
        if pattern.search(n):
            side=re.search(r'\(([lr])\)|(?:^|[^a-z])([lr])(?=[^a-z]|$)|(?:^|[^a-z])(left|right)(?=[^a-z]|$)',text.lower())
            side=next((s[0] for s in side.groups() if s),None) if side and key in paired else None
            return key,side
    return None

def labels(k,s,position=None):
    words=terms[k].copy()
    if k=='wall' and s in {'l','r'}: words['zh-CN']='墙'
    if s in {'l','r'}:
        if s=='l':
            words=dict(zip(locs,('左'+words['zh-CN'],'Left '+words['en-US'].lower(),'左'+words['ja-JP'],'왼쪽 '+words['ko-KR'])))
        else:
            words=dict(zip(locs,('右'+words['zh-CN'],'Right '+words['en-US'].lower(),'右'+words['ja-JP'],'오른쪽 '+words['ko-KR'])))
    modifiers={
        'upper':('上部','upper','上部','윗부분'),
        'lower':('下部','lower','下部','아랫부분'),
        'middle':('中央','center','中央','가운데'),
    }
    if position in modifiers:
        zh,en,ja,ko=modifiers[position]
        words=dict(zip(locs,(words['zh-CN']+zh,words['en-US']+' · '+en,words['ja-JP']+'・'+ja,words['ko-KR']+' '+ko)))
    return words

# Only overrides made against the actual numbered frame, never on point IDs alone.
overrides={}
manual=Path('scripts/dating-map-frame-review.json')
if manual.exists():
    overrides=json.loads(manual.read_text(encoding='utf-8'))
direction_overrides={}
direction_file=Path('scripts/dating-map-direction-review.json')
if direction_file.exists():
    direction_overrides=json.loads(direction_file.read_text(encoding='utf-8'))
data={}
rows=[]
for file in sorted(work.glob('*-pixels.json'),key=lambda f:int(f.name.split('-')[0][13:])):
    scene=file.name.split('-')[0]
    if scene == 'illust_dating24': continue
    for r in json.loads(file.read_text(encoding='utf-8')):
        pixels=r.get('pixels',[])
        hit=shots.get(r['key'])
        source=(work/'frames'/hit['file']) if hit else None
        verdict='no-frame'
        decision=None
        named=[]
        for e in pixels:
            candidate=detect_region(e['region'])
            if candidate:
                named.append((candidate,e))
        if hit and source.is_file():
            verdict='unresolved-surface'
            if r['key'] in overrides.get(scene,{}):
                manual_entry=overrides[scene][r['key']]
                frame=r.get('frame',{})
                if (manual_entry.get('stage')!=r['group'] or manual_entry.get('tool')!=r['tool'] or
                    manual_entry.get('animation')!=(frame.get('animation') or r['idle']) or
                    manual_entry.get('time')!=frame.get('idleTime',frame.get('time'))):
                    raise ValueError('review override is for a different frame: '+scene+':'+r['key'])
                if manual_entry.get('term'):
                    decision=(manual_entry['term'],manual_entry.get('side'))
                    verdict='frame-reviewed'
                else:
                    verdict='frame-reviewed-unresolved'
            elif named:
                mass=collections.Counter()
                for (candidate,side),e in named:
                    mass[candidate]+=e['weight']
                ordered=mass.most_common()
                concept,weight=ordered[0]
                best=pixels[0]
                # Majority of the five actual scoped alpha probes, including
                # the center. Do not label weak matches or layers behind the top
                # visible feature just because their names look plausible.
                usable=[(side,e) for (name,side),e in named if name==concept]
                central=any(e['center'] and e is best for side,e in usable)
                sides={side for side,e in usable if side and e['weight']>=1.25}
                if central and weight>=4.0 and (len(ordered)==1 or weight-ordered[1][1]>=2.2):
                    decision=(concept,next(iter(sides)) if len(sides)==1 else None)
                    verdict='pixel-supported'
                else:
                    verdict='ambiguous-layers'
        top=' | '.join(e['region']+' ('+str(e['weight'])+')' for e in pixels[:4])
        frame=r.get('frame',{})
        rows.append(dict(scene=scene,stage=r['group'],tool=r['tool'],point=r['id'],key=r['key'],
                         bone=r['bone'],variant=r['variant'],animation=frame.get('animation') or r['idle'],
                         time=frame.get('idleTime',frame.get('time')),frameSource=frame.get('source','map-checkpoint' if frame.get('animation') else 'idle-start'),image=hit['file'] if hit else '',imageX=hit['x'] if hit else '',
                         imageY=hit['y'] if hit else '',surfaceLayers=top,status=verdict,
                         _term=decision[0] if decision else None,_side=decision[1] if decision else None,
                         _position=(overrides.get(scene,{}).get(r['key']) or {}).get('position'),
                         _direction_locked=bool((overrides.get(scene,{}).get(r['key']) or {}).get('directionLocked')),
                         _frame=frame,_world=r.get('world'),_pixels=pixels,
                         directionEvidence='frame-reviewed-side' if decision and decision[1] and verdict=='frame-reviewed' else
                           'atlas-side-marker' if decision and decision[1] else ''))

missing=set((scene,key) for scene,points in overrides.items() for key in points)-{(r['scene'],r['key']) for r in rows}
if missing: raise ValueError(f'unknown keys in hand review: {missing}')

record_keys={(r['scene'],r['key']) for r in rows}
for sid,by_key in direction_overrides.items():
    for key in by_key:
        if (sid,key) not in record_keys:
            raise ValueError('unknown direction-review key: '+sid+':'+key)
for row in rows:
    review=direction_overrides.get(row['scene'],{}).get(row['key'])
    if not review:continue
    if (review['stage']!=row['stage'] or review['tool']!=row['tool'] or
        review['animation']!=row['animation'] or review['time']!=row['time'] or not row['_term']):
        raise ValueError('saved direction review no longer matches frame: '+row['scene']+':'+row['key'])
    row['_side']=review.get('side')
    row['_position']=review.get('position')
    row['_direction_locked']=True
fine_file=Path('scripts/dating-map-anatomy-review.json')
fine_review=json.loads(fine_file.read_text(encoding='utf-8')) if fine_file.exists() else {}
rows_by_key={(r['scene'],r['key']):r for r in rows}
for scene,by_key in fine_review.items():
    for key,review in by_key.items():
        row=rows_by_key.get((scene,key))
        if row is None or not row['image']:
            raise ValueError('fine review not tied to a visual frame: '+scene+':'+key)
        if any(review.get(field)!=row[field] for field in ('stage','tool','animation','time')):
            raise ValueError('fine review stale: '+scene+':'+key)
        if review.get('term'):
            if review['term'] not in terms:raise ValueError('unknown glossary term: '+review['term'])
            row['_term']=review['term']
        if review.get('labels'):
            if set(review['labels'])!=set(locs) or not all(v.strip() for v in review['labels'].values()):
                raise ValueError('invalid localization: '+scene+':'+key)
            row['_custom_labels']=review['labels']
            row['_term']=row.get('_term') or 'body'
        if not row.get('_term'):raise ValueError('fine review has no name: '+scene+':'+key)
        if 'side' in review:row['_side']=review['side']
        if row.get('_side') not in (None,'l','r'):raise ValueError('invalid anatomical side')
        row['_position']=review.get('position')
        row['_direction_locked']=True
        row['_anatomy_locked']=True
        if review.get('sameLocation'):
            row['_verified_shared_target']=review['sameLocation']
        row['status']='frame-reviewed'
anatomy_totals=anatomy_refine(rows,work)
anatomy_totals['matched-reviewed-atlas-area']=inherit_annotated_texture(rows)
direction_totals, prior_clusters=refine_positions(rows,work)
scenery_totals=scenery_refine(rows,work)
for row in rows:
    if not row['_term']:continue
    words=row.get('_custom_labels') or labels(row['_term'],row['_side'],row.get('_position'))
    row.update(words)
    if row['_direction_locked']:
        row['directionEvidence']='frame-reviewed-direction'
    row['directionStatus']='stated' if row.get('_side') or row.get('_position') else 'not-stated'
    data.setdefault(row['scene'],{})[row['key']]=words
landmark_count=add_nearby_landmark_labels(rows)
context_stats=add_context(rows)
context_stats.update(add_pose_context(rows))
for row in rows:
    if row.get('zh-CN'):
        data[row['scene']][row['key']]={k:row[k] for k in locs}
coincident_stats=classify_coincident_positions(rows)
for row in rows:
    if row.get('coincidentLocation'):
        data[row['scene']][row['key']]['coincidentLocation']=row['coincidentLocation']
unresolved_direction=pending_oriented_duplicates([r for r in rows if not r.get('coincidentLocation')])
# Positions are evidence-based. A unique neutral point tag is the fallback,
# never an arbitrary left/right assignment. Put it in the UI for leftover ties.
for row in unresolved_direction:
    row['directionStatus']='needs-direction'
    k=row['key']
    data[row['scene']][k]=dict(data[row['scene']][k])
    data[row['scene']][k]['directionPending']=True
for row in rows:
    for field in [k for k in row if k.startswith('_')]:del row[field]

out=Path('src/data/dating-map-visual-labels.json')
out.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
docs=Path('docs/dating-map-visual-qa')
docs.mkdir(parents=True,exist_ok=True)
with (docs/'points.csv').open('w',encoding='utf-8-sig',newline='') as handle:
    writer=csv.DictWriter(handle,fieldnames=['scene','stage','tool','point','key','bone','variant','animation','time','frameSource','image','imageX','imageY','surfaceLayers','status','directionEvidence','directionStatus','actionContextEvidence','coincidentLocation']+list(locs))
    writer.writeheader()
    writer.writerows(rows)
summary={'sourcePoints':len(rows),'labels':sum(len(x) for x in data.values()),
         'status':dict(collections.Counter(r['status'] for r in rows)),
         'direction':{'initialConceptGroups':len(prior_clusters),'pendingPoints':len(unresolved_direction),'manuallyOriented':sum(len(v) for v in direction_overrides.values()),'automatic':dict(direction_totals),'fineReviewed':sum(len(v) for v in fine_review.values()),'anatomyRefinements':dict(anatomy_totals),'scenery':dict(scenery_totals),'nearbyLandmark':landmark_count,'actionContext':dict(context_stats),'coincidentLocations':dict(coincident_stats)},
         'byScene':{scene:dict(collections.Counter(r['status'] for r in rows if r['scene']==scene)) for scene in sorted({r['scene'] for r in rows},key=lambda s:int(s[13:]))}}
(docs/'summary.json').write_text(json.dumps(summary,indent=2)+'\n',encoding='utf-8')
print(json.dumps(summary))
