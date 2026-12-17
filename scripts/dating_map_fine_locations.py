"""Conservative finer anatomical and scenery location refinements."""
from collections import Counter,defaultdict
import math
import re
from dating_map_direction import sub,dot,norm,centroid,point_roles,establish_frame,enrich_frame,signature,side_of

LOWER_LIMB={'leg','thigh','calf','knee','foot','ankle','stocking','boots','socks','heels','shoes','heel','sole','toes'}
SCENERY={'wall','rock_wall','innerwall','partition','ceiling','floor','bedsheet','blanket','curtain','window','skirt',
         'sofa','sofa_back','sofa_arm','tray','bottle','glass','cup','candle','talisman','flower','rope','strap',
         'chair','table','poster','picture_frame','display','sky','knees','rail','bookshelf','wall_panel','divider','towel'}

def project_segment(p,a,b):
    ab=sub(b,a);d=dot(ab,ab)
    if d<=1e-6:return None
    u=dot(sub(p,a),ab)/d
    closest=(a[0]+max(0,min(1,u))*ab[0],a[1]+max(0,min(1,u))*ab[1])
    return u,math.dist(p,closest),math.sqrt(d)

def classify_leg(point,hip,knee,ankle,foot=None):
    """Requires pose-local ordered joint landmarks; invariant under rigid turns."""
    if hip is None or knee is None or ankle is None:return None
    a=project_segment(point,hip,knee);b=project_segment(point,knee,ankle)
    if a is None or b is None or min(a[2],b[2])<35:return None
    # The shared joint needs real proximity, not just a decision boundary.
    if math.dist(point,knee)<min(a[2],b[2])*0.11:return 'knee'
    if foot is not None:
        c=project_segment(point,ankle,foot)
        if c and c[2]>20 and c[0]>0.20 and c[1]<c[2]*0.5 and c[1]+10<min(a[1],b[1]):return 'foot'
    if math.dist(point,ankle)<min(b[2]*0.13,48):return 'ankle'
    if 0.08<=a[0]<=0.94 and a[1]<a[2]*0.18 and a[1]+12<b[1]:return 'thigh'
    if 0.10<=b[0]<=0.92 and b[1]<b[2]*0.18 and b[1]+12<a[1]:return 'calf'
    return None

def explicit_region_term(row):
    # Actual sampled visible texture, never a loose substring like 'leg1'.
    surfaces=row.get('_pixels') or []
    if not surfaces:return None
    top=surfaces[0]
    if not top.get('center') or top['weight']<3.25:return None
    name=top['region'].lower()
    rule=[
      ('thigh',r'thighs?'),('calf',r'calf|shin'),('knee',r'knee|kneecap'),
      ('ankle',r'ankle'),('heel',r'heel'),('sole',r'sole'),('toes',r'toe|toes'),('foot',r'foot|feet'),
      ('upper_arm',r'upper_arm|upperarm'),('forearm',r'forearm|lower_arm|lowerarm'),('wrist',r'wrist'),
      ('elbow',r'elbow'),('instep',r'instep'),('hand_palm',r'palm'),('finger',r'finger|fingers'),
    ]
    for term,pattern in rule:
        if re.search(r'(?<![a-z])(?:'+pattern+r')(?![a-z])',name):
            return term
    return None

def anatomy_refine(rows,evidence_dir):
    stats=Counter()
    frames={}
    for row in rows:
        if row.get('_anatomy_locked') or not row.get('_term') or not row.get('_world'):continue
        previous=row['_term']
        if previous in LOWER_LIMB|{'arm','hand','forearm','finger'}:
            direct=explicit_region_term(row)
            if direct and direct!=previous:
                row['_term']=direct
                row['_position']=None
                row['directionEvidence']='specific-visible-atlas-region'
                stats['visible-part-refinements']+=1
                continue
        if previous!='leg' or not row.get('_side'):continue
        scene=row['scene']
        if scene not in frames:
            file=evidence_dir/(scene+'-landmarks.json')
            import json
            frames[scene]={k:point_roles(v) for k,v in json.loads(file.read_text(encoding='utf-8')).items()} if file.exists() else {}
        anchors=frames[scene].get(signature(row),{})
        side=row['_side']
        b=lambda kind:anchors.get((kind,side))
        # An ankle center must be separately authored; the centroid of a foot
        # sprite is not the ankle joint. No unverified numeric-suffix rules.
        refined=classify_leg(row['_world'],b('hip') or b('pelvis'),b('knee'),b('ankle'),b('foot'))
        if refined:
            row['_term']=refined
            row['_position']=None
            row['directionEvidence']='pose-joints'
            stats['pose-joint-refinements']+=1
    return stats

def inherit_annotated_texture(rows):
    seeds=defaultdict(list)
    parts=LOWER_LIMB|{'arm','upper_arm','forearm','wrist','elbow','hand','finger','hand_palm'}
    def sample(row):
        first=(row.get('_pixels') or [None])[0]
        return first if first and first.get('center') and first['weight']>=3.75 else None
    for r in rows:
        p=sample(r)
        if p and r.get('_anatomy_locked') and r.get('_term') in parts-{'leg','arm'}:
            seeds[r['scene'],p['page'],p['region']].append((p['pixel'],r['_term']))
    n=0
    for row in rows:
        if row.get('_anatomy_locked') or row.get('_term') not in parts:continue
        p=sample(row)
        if not p:continue
        places=seeds[row['scene'],p['page'],p['region']]
        near=sorted((math.dist(p['pixel'],px),term) for px,term in places)
        if not near or near[0][0]>65:continue
        distance,term=near[0]
        if any(candidate!=term and d<=max(40,distance*1.6) for d,candidate in near):continue
        if term==row['_term']:continue
        row['_term']=term
        row['_position']=None
        row['directionEvidence']='same-verified-atlas-area'
        n+=1
    return n

def scenery_refine(rows,evidence_dir):
    groups=defaultdict(list); pool=defaultdict(list); poses={}; counts=Counter()
    for r in rows:
        if not r.get('_term') or not r.get('_world'):continue
        s=(r['scene'],signature(r))
        pool[s].append(r)
        if r['_term'] in SCENERY:groups[s,r['_term']].append(r)
    for ((scene,frame),term),batch in groups.items():
        if len(batch)<2:continue
        if scene not in poses:
            file=evidence_dir/(scene+'-landmarks.json')
            import json
            poses[scene]={k:establish_frame(point_roles(v)) for k,v in json.loads(file.read_text(encoding='utf-8')).items()} if file.exists() else {}
        pose=enrich_frame(poses[scene].get(frame),pool[scene,frame])
        if not pose:continue
        lateral=pose.get('frontalLeft') or pose.get('lateral')
        if not lateral:continue
        center=pose['core']
        by_side=defaultdict(list)
        # Actor-relative positions are measured before projection, not image x/y.
        for row in batch:
            dx=dot(sub(row['_world'],center),lateral)
            lim=max(36,pose['length']*0.18)
            side='l' if dx>lim else 'r' if dx < -lim else None
            if not row.get('_direction_locked') and not row.get('_side') and side:
                row['_side']=side
                row['directionEvidence']='scenery-versus-character-axis'
                counts['scenery-side']+=1
            by_side[row.get('_side')].append(row)
        for side,cluster in by_side.items():
            if len(cluster)<2:continue
            vertical=pose['up']
            coords=[dot(sub(r['_world'],center),vertical) for r in cluster]
            lo,hi=min(coords),max(coords)
            if hi-lo<max(75,pose['length']*0.20):continue
            # Local lower/center/upper uses occupied points of the same object
            # and the character axis. Ties are retained for separate review.
            for row,y in zip(cluster,coords):
                if row.get('_direction_locked') or row.get('_position'):continue
                fraction=(y-lo)/(hi-lo)
                row['_position']='upper' if fraction>0.70 else 'lower' if fraction<0.30 else 'middle'
                row['directionEvidence']='scenery-versus-character-axis'
                counts['scenery-height']+=1
    return counts


LEG_NEIGHBORS={'ankle','knee','thigh','calf','heel','foot','toes','instep','sole','hip'}
ARM_NEIGHBORS={'wrist','elbow','upper_arm','forearm','hand','finger','hand_palm','shoulder','cuff'}
TORSO_NEIGHBORS={'neck','collarbone','waist','navel','abdomen','hip','pelvis','shoulder','chest','back'}
FACE_NEIGHBORS={'eye','ear','nose','mouth','chin','forehead','eyebrow','cheek','hair_clip'}
ARCHITECTURE={'wall','wall_panel','window','window_frame','wall_corner','door','ceiling','roof','floor','rail','beam',
              'corner','curtain','neon_sign','display','poster','picture_frame','folding_screen','sofa','table','ceiling','light'}
LOCALIZATIONS=('zh-CN','en-US','ja-JP','ko-KR')

def anchor_alternatives(term):
    if term in LOWER_LIMB:return LEG_NEIGHBORS
    if term in ARM_NEIGHBORS|{'arm','sleeve','gloves'}:return ARM_NEIGHBORS
    if term in TORSO_NEIGHBORS|{'bra','body','shirt','top','corset','underwear','skirt'}:return TORSO_NEIGHBORS
    if term in FACE_NEIGHBORS|{'face','hair','bangs','head','headband'}:return FACE_NEIGHBORS
    if term in ARCHITECTURE: return ARCHITECTURE
    return set()

def add_nearby_landmark_labels(rows):
    frames=defaultdict(list)
    duplicate=defaultdict(list)
    occupied=defaultdict(set)
    for r in rows:
        if r.get('zh-CN') and r.get('_world'):
            frames[r['scene'],signature(r)].append(r)
            scope=(r['scene'],r['stage'],r['tool'])
            duplicate[(*scope,r['zh-CN'])].append(r)
            occupied[scope].add(r['zh-CN'])
    n=0
    # Work from the unmodified names so that references don't chain.
    base={r['key']:{k:r[k] for k in LOCALIZATIONS} for r in rows if r.get('zh-CN') and r.get('_world')}
    for (scene,stage,tool,_),group in duplicate.items():
        if len(group)<2:continue
        choices=[]
        for row in group:
            acceptable=anchor_alternatives(row['_term'])-{row['_term']}
            nearby={}
            for marker in frames[scene,signature(row)]:
                if marker['_term'] not in acceptable or (row.get('_side') and marker.get('_side') and row['_side']!=marker['_side']):
                    continue
                anchor=base[marker['key']]
                d=math.dist(row['_world'],marker['_world'])
                if not (20<=d<480):continue
                title=anchor['zh-CN']
                if title not in nearby or d<nearby[title][0]:
                    nearby[title]=(d,anchor)
            ranked=sorted(nearby.values(),key=lambda t:t[0])
            if ranked and (len(ranked)==1 or ranked[1][0]-ranked[0][0]>=max(28,ranked[0][0]*0.28)):
                choices.append(ranked[0][1])
            else:choices.append(None)
        by_name=Counter(a['zh-CN'] for a in choices if a)
        for row,anchor in zip(group,choices):
            if not anchor or by_name[anchor['zh-CN']]!=1:continue
            title=row['zh-CN']+'（靠近'+anchor['zh-CN']+'）'
            if title in occupied[scene,stage,tool]:continue
            row.update({'zh-CN':title,'en-US':row['en-US']+' (near '+anchor['en-US'].lower()+')',
                        'ja-JP':row['ja-JP']+'（'+anchor['ja-JP']+'付近）','ko-KR':row['ko-KR']+' ('+anchor['ko-KR']+' 근처)'})
            occupied[scene,stage,tool].add(title)
            row['directionEvidence']='nearby-visible-landmark'
            n+=1
    return n

def classify_coincident_positions(rows):
    """Group only coincident evidence. Distinct buttons/actions are retained."""
    by_name=defaultdict(list)
    for r in rows:
        if r.get('zh-CN') and r.get('image') and r.get('_world'):
            by_name[r['scene'],r['stage'],r['tool'],r['zh-CN']].append(r)
    stats=Counter()
    def visible_layer(row):
        for p in row.get('_pixels') or []:
            if p.get('center') and p['weight']>=2 and p['rgba'][3]>=160:return p
        return None
    def same(a,b):
        if a.get('_verified_shared_target') and a['_verified_shared_target']==b.get('_verified_shared_target'):
            return True
        a_px,b_px=visible_layer(a),visible_layer(b)
        if not a_px or not b_px:return False
        selector=('page','region','slot')
        if all(a_px[k]==b_px[k] for k in selector) and math.dist(a_px['pixel'],b_px['pixel'])<=4:
            return True
        if signature(a)==signature(b) and math.dist(a['_world'],b['_world'])<=7:
            return a_px['slot']==b_px['slot']
        # Already peer-reviewed names on the same stationary body position can
        # survive a minor appearance swap (e.g. lips or sash during reactions).
        return (a.get('_anatomy_locked') and b.get('_anatomy_locked') and
            a.get('_term') in {'mouth','obibelt','hair_bow','hand_bow','shirt'} and
            a['_term']==b['_term'] and math.dist(a['_world'],b['_world'])<=5)
    for (_,_,_,_),batch in by_name.items():
        if len(batch)<2:continue
        if not all(same(a,b) for i,a in enumerate(batch) for b in batch[i+1:]):continue
        key=min(r['key'] for r in batch)
        for row in batch:
            row['coincidentLocation']=key
            row['directionStatus']='shared-location'
            row['directionEvidence']='frame-reviewed-shared-location' if row.get('_verified_shared_target') else 'coincident-projection-and-attachment'
        stats['groups']+=1
        stats['points']+=len(batch)
    return stats
