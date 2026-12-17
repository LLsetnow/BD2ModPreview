import re,json,os
from pathlib import Path
from collections import defaultdict,Counter

LOCALES=('zh-CN','en-US','ja-JP','ko-KR')
WORDS={
 'tap':('点按','Tap','タップ','누르기'),
 'hold':('长按','Hold','長押し','길게 누르기'),
 'drag':('拖拽','Drag','ドラッグ','드래그'),
 'drag_hold':('拖拽后长按','Drag and hold','ドラッグして長押し','드래그 후 길게 누르기'),
 'transition':('切换姿势','Switch pose','ポーズ切替','자세 전환'),
}

def localized_action(p):
    if not p:return None
    if p.get('drag'):
        key='drag_hold' if p.get('hold',{}).get('mode') else 'drag'
    elif p.get('hold',{}).get('mode'):
        key='hold'
    elif p.get('clickMax',0)>1:
        n=p['clickMax']
        return dict(zip(LOCALES,(f'连点 {n} 次',f'Tap {n}×',f'{n} 回タップ',f'{n}회 누르기')))
    elif p.get('nextGroup') or any(p.get('motions',[])):
        key='transition'
    else:key='tap'
    return dict(zip(LOCALES,WORDS[key]))

def add_context(rows):
    # Distinguish different gestures or explicit unlock branches on a target;
    # never claim a visual displacement when only behavior differs.
    directory=Path(os.environ.get('BD2_ASSET_ROOT','../Brown-Dust-2-Asset'))/'audio/dating'
    scenes={}
    named={(x['scene'],x['key']):{l:x[l] for l in LOCALES} for x in rows if x.get('zh-CN')}
    duplicate=defaultdict(list)
    reserved=defaultdict(set)
    for row in rows:
        if row.get('zh-CN'):
            k=(row['scene'],row['stage'],row['tool'])
            duplicate[(*k,row['zh-CN'])].append(row)
            reserved[k].add(row['zh-CN'])
    stats=Counter()
    for (scene,stage,tool,_),batch in duplicate.items():
        if len(batch)<2:continue
        if scene not in scenes:
            path=directory/(scene+'.json')
            points=json.loads(path.read_text(encoding='utf-8-sig'))['scene']['points'] if path.exists() else []
            parents=defaultdict(list)
            for entry in points:
                for child in entry.get('hidden',{}).get('points',[]):
                    parents[child].append(entry)
            scenes[scene]=({p['key']:p for p in points},parents)
        points,parents=scenes[scene]
        candidates=[]
        for row in batch:
            point=points.get(row['key'])
            action=localized_action(point)
            gauge=(point or {}).get('gauge',{})
            range_=gauge.get('InteractableMinMaxRange',{}) if gauge.get('IsOn') else {}
            if 'x' in range_ and 'y' in range_:
                span=str(range_['x']) if range_['x']==range_['y'] else f"{range_['x']}–{range_['y']}"
                score=dict(zip(LOCALES,(f'计分 {span}',f'Score {span}',f'スコア {span}',f'점수 {span}')))
            else:score=None
            owners=[p for p in parents.get(row['key'],[]) if p['group']==stage and p['tool']==tool]
            branch=named.get((scene,owners[0]['key'])) if len(owners)==1 else None
            variants=[]
            if branch:
                variants.append(('explicit-unlock-branch',{
                    'zh-CN':branch['zh-CN']+'后','en-US':'After '+branch['en-US'].lower(),
                    'ja-JP':branch['ja-JP']+'の後','ko-KR':branch['ko-KR']+' 이후'}))
            if score:variants.append(('distinct-score-window',score))
            if action:variants.append(('gesture-description',action))
            if branch and action:
                b=variants[0][1]
                variants.append(('branch-and-gesture',{k:b[k]+' · '+action[k] for k in LOCALES}))
            if score and action:
                variants.append(('score-and-gesture',{k:score[k]+' · '+action[k] for k in LOCALES}))
            candidates.append(variants)
        # A modifier is accepted only when unique inside the original tie.
        count=Counter(v['zh-CN'] for group in candidates for _,v in group)
        for row,choices in zip(batch,candidates):
            for kind,mod in choices:
                if count[mod['zh-CN']]!=1:continue
                updated={
                    'zh-CN':row['zh-CN']+'（'+mod['zh-CN']+'）',
                    'en-US':row['en-US']+' ('+mod['en-US']+')',
                    'ja-JP':row['ja-JP']+'（'+mod['ja-JP']+'）',
                    'ko-KR':row['ko-KR']+' ('+mod['ko-KR']+')',
                }
                label_space=reserved[scene,stage,tool]
                if updated['zh-CN'] in label_space:continue
                label_space.add(updated['zh-CN'])
                row.update(updated)
                row['actionContextEvidence']=kind
                stats[kind]+=1
                break
    return stats

def add_pose_context(rows):
    # Points can be in one anatomical position but available in different
    # animation states. Use only the recorded real frame and its declared
    # source owner, never a point number as a location.
    root=Path(os.environ.get('BD2_ASSET_ROOT','../Brown-Dust-2-Asset'))/'audio/dating'
    checkpoints=json.loads(Path('src/data/dating-map-checkpoints.json').read_text(encoding='utf-8'))
    scenes={}
    group=defaultdict(list)
    occupied=defaultdict(set)
    names={(r['scene'],r['key']):{k:r[k] for k in LOCALES} for r in rows if r.get('zh-CN')}
    for r in rows:
        if r.get('zh-CN'):
            scope=(r['scene'],r['stage'],r['tool'])
            group[(*scope,r['zh-CN'])].append(r)
            occupied[scope].add(r['zh-CN'])
    stats=Counter()
    for (scene,stage,tool,_),batch in group.items():
        if len(batch)<2:continue
        if scene not in scenes:
            path=root/(scene+'.json')
            scenes[scene]=json.loads(path.read_text(encoding='utf-8-sig'))['scene'] if path.exists() else {'groups':[],'points':[]}
        data=scenes[scene]
        ids={p['key']:p for p in data['points']}
        contexts=[]
        for row in batch:
            if not row.get('image'):
                contexts.append(None);continue
            motion=row['_frame'].get('animation')
            if not motion:
                contexts.append(('observed-idle-pose',dict(zip(LOCALES,('待机姿势','Idle pose','待機ポーズ','대기 자세')))))
                continue
            cp=checkpoints.get(scene,{}).get(row['key'],{}).get(row['variant'])
            owners=[]
            for point in data['points']:
                if point['group']!=stage or point['tool']!=tool:continue
                for bucket in (point.get('animations',[]),point.get('hold',{}).get('success',[]),point.get('motions',[])):
                    for idx,name in enumerate(bucket):
                        if name and re.sub(r'_v[23]$','',name)==re.sub(r'_v[23]$','',motion):
                            owners.append((point['key'],idx, len(set(n for n in bucket if n))>1,point.get('random',False)))
            if cp and cp.get('parent') in ids and cp.get('animation')==motion:
                anchored=[x for x in owners if x[0]==cp['parent']]
                if anchored:owners=anchored
            owners=list(dict.fromkeys(owners))
            if len(owners)!=1:
                contexts.append(None);continue
            source,idx,multi,random=owners[0]
            owner=names.get((scene,source))
            if not owner:
                contexts.append(None);continue
            if multi and not random:
                n=idx+1
                mod={'zh-CN':owner['zh-CN']+f'动作第{n}段','en-US':owner['en-US']+f', motion phase {n}',
                     'ja-JP':owner['ja-JP']+f'の動作段階 {n}','ko-KR':owner['ko-KR']+f' 동작 {n}단계'}
            elif multi:
                n=idx+1
                mod={'zh-CN':owner['zh-CN']+f'的动作变体{n}','en-US':owner['en-US']+f', motion variant {n}',
                     'ja-JP':owner['ja-JP']+f'の動作バリエーション {n}','ko-KR':owner['ko-KR']+f' 동작 변형 {n}'}
            else:
                mod={'zh-CN':owner['zh-CN']+'动作中','en-US':'During '+owner['en-US'].lower()+' motion',
                     'ja-JP':owner['ja-JP']+'の動作中','ko-KR':owner['ko-KR']+' 동작 중'}
            contexts.append(('observed-configured-pose',mod))
        counts=Counter(mod['zh-CN'] for ctx in contexts if ctx for mod in [ctx[1]])
        for row,ctx in zip(batch,contexts):
            if not ctx:continue
            kind,mod=ctx
            if counts[mod['zh-CN']]!=1:continue
            words={'zh-CN':row['zh-CN']+'（'+mod['zh-CN']+'）','en-US':row['en-US']+' ('+mod['en-US']+')',
                   'ja-JP':row['ja-JP']+'（'+mod['ja-JP']+'）','ko-KR':row['ko-KR']+' ('+mod['ko-KR']+')'}
            slots=occupied[scene,stage,tool]
            if words['zh-CN'] in slots:continue
            slots.add(words['zh-CN'])
            row.update(words)
            row['actionContextEvidence']=kind
            stats[kind]+=1
    return stats
