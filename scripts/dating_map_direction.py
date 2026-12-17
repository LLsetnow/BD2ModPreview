"""Character-relative label refinement. Never uses CSS/image/screen coordinates."""
from collections import Counter, defaultdict
import json
import math
import re
from statistics import median

def sub(a,b): return (a[0]-b[0],a[1]-b[1])
def dot(a,b): return a[0]*b[0]+a[1]*b[1]
def norm(a):
    length=math.hypot(*a)
    return (a[0]/length,a[1]/length) if length>1e-6 else None
def middle(a,b): return ((a[0]+b[0])/2,(a[1]+b[1])/2)
def centroid(a):return (median(x[0] for x in a),median(x[1] for x in a))
SIDE = re.compile(r'\(([lr])\)|(?:^|[^a-z])([lr])(?=[^a-z]|$)|(?:^|[^a-z])(left|right)(?=[^a-z]|$)',re.I)
def side_of(s):
    m=SIDE.search(s)
    return next((v[0].lower() for v in m.groups() if v),None) if m else None
def rx(x):return re.compile(r'(?<![a-z])(?:'+x+r')(?![a-z])',re.I)
anchor_patterns={
 'eye':rx('eye|eyeball'), 'head':rx('face|head'), 'shoulder':rx('shoulder'),
 'chest':rx('breast|chest'), 'hip':rx('hip|hips|butt'), 'pelvis':rx('pelvis'),
 'waist':rx('waist|abdomen|belly'), 'forearm':rx('forearm'), 'elbow':rx('elbow'),
 'arm':rx('arm'), 'hand':rx('hand|wrist'), 'thigh':rx('thigh|thighs'),
 'knee':rx('knee'), 'calf':rx('calf|shin'), 'foot':rx('foot|feet'), 'ankle':rx('ankle'),
}
BAD=rx('shadow|flushing|tattoo|effect|spark|blink|eyelight|clothes|shirt|bikini|bra|ref|cloth|pupil|sticker|hand|breast_top|strap')
def point_roles(landmarks):
    values=defaultdict(list)
    for region,slot,x,y,w,h in landmarks:
        name=region.lower()
        # Region names are used first; overlay planes and sub-effects are not body anchors.
        if BAD.search(name) and not anchor_patterns['hand'].search(name):continue
        if min(w,h)<14 or max(w,h)>1600:continue
        kinds=[k for k,e in anchor_patterns.items() if e.search(name)]
        if len(kinds)!=1:continue
        component=kinds[0]
        side=side_of(name) or side_of(slot)
        # Hands/crossed limbs are not allowed to orient the whole character.
        if component=='eye' and max(w,h)>360:continue
        values[component,side].append((x,y,w*h))
    result={}
    for k,rows in values.items():
        max_area=max(r[2] for r in rows)
        result[k]=centroid([r for r in rows if r[2]>=max_area*0.45])
    return result

def establish_frame(anchors):
    def ref(*roles):
        for part in roles:
            a,b=anchors.get((part,'l')),anchors.get((part,'r'))
            if a is not None and b is not None:return middle(a,b)
            if (part,None) in anchors:return anchors[part,None]
        return None
    head=ref('head','eye')
    core=ref('pelvis','hip','waist')
    # Body-up needs a visible head/core pair. A shoulder/pelvis pair is an
    # acceptable fallback when the head is occluded in a tight crop.
    upper=head or ref('shoulder')
    if upper is None or core is None:return None
    length=math.dist(upper,core)
    if length<100:return None
    up=norm(sub(upper,core))
    if up is None:return None
    pairs={}
    for role in ('eye','shoulder','chest','hip'):
        l,r=anchors.get((role,'l')),anchors.get((role,'r'))
        if l is None or r is None:continue
        width=math.dist(l,r)
        v=norm(sub(l,r))
        if v is None or width<20 or abs(dot(v,up))>0.63:continue
        pairs[role]=(v,middle(l,r),width)
    lateral=None
    if pairs:
        votes=list(pairs.values())
        first=votes[0][0]
        if all(dot(v[0],first)>0.55 for v in votes):
            w=(sum(v[0][0] for v in votes),sum(v[0][1] for v in votes))
            pu=dot(w,up)
            lateral=norm((w[0]-up[0]*pu,w[1]-up[1]*pu))
    return dict(up=up,lateral=lateral,core=core,head=head,pairs=pairs,length=length,
                chest=ref('chest'),shoulder=ref('shoulder'),hip=ref('hip','pelvis'),anchors=anchors)

LIMB={'arm','forearm','elbow','hand','finger','wrist','leg','thigh','knee','calf','foot','ankle','boots','stocking','heels','shoes','socks','gloves','sleeve','cuff'}
PAIRED=LIMB|{'eye','ear','cheek','eyebrow','shoulder','chest','bra','hip','animal_ears','earring'}
MIDLINE={'face','head','torso','body','abdomen','navel','neck','back','pelvis','waist','bangs','hair','skirt','corset'}
BACKGROUND={'sky','wall','floor','ceiling','innerwall','rock_wall','neon_sign','display','window','board','bedsheet','blanket',
            'table','sofa','sofa_back','sofa_arm','tray','folding_screen','poster','picture_frame','light','illustration','tendril','glass','bottle'}
def longitudinal(term,side,axes):
    ak=axes['anchors']
    def ref(*roles):
        return next((ak[role,side] for role in roles if (role,side) in ak),None)
    if term in {'arm','forearm','sleeve','cuff','wrist','elbow','hand','gloves','finger'}:
        near=ref('elbow','forearm','shoulder','arm')
        far=ref('hand')
    elif term in {'leg','thigh','calf','foot','ankle','knee','boots','heels','shoes','socks','stocking'}:
        near=ref('knee','thigh','hip','pelvis')
        far=ref('foot','calf')
    else:return axes['up'],axes['core'],axes['length'],'body-longitudinal'
    if not side or near is None or far is None:return None
    d=math.dist(near,far)
    if d<45:return None
    return norm(sub(near,far)),far,d,'limb-proximal'

def signature(row):
    # The projector uses canonical, compact frame JSON insertion order.
    return json.dumps([int(row['stage']),int(row['tool']),row['_frame']],ensure_ascii=False,separators=(',',':'))

def enrich_frame(axes, pool):
    def found(*terms):
        points=[r['_world'] for r in pool if r.get('_term') in terms and r.get('_world')]
        return centroid(points) if points else None
    head=found('face','eye','nose','mouth','chin','forehead','head') or (axes and axes['head'])
    core=found('abdomen','navel','waist','pelvis','hip') or (axes and axes['core'])
    chest=found('chest','bra','collarbone')
    shoulders=found('shoulder')
    if core is None and head is not None and chest is not None and math.dist(head,chest)>70:
        core=(chest[0]+0.75*(chest[0]-head[0]),chest[1]+0.75*(chest[1]-head[1]))
    if axes is None and head is not None and core is not None and math.dist(head,core)>=115:
        axes=dict(up=norm(sub(head,core)),lateral=None,core=core,head=head,pairs={},
                  length=math.dist(head,core), chest=chest, shoulder=shoulders,
                  hip=found('hip','pelvis'),anchors={})
    elif axes:
        axes=axes.copy()
        axes['chest']=axes['chest'] or chest
        axes['head']=axes['head'] or head
    if not axes:return None
    # Two independent visible anterior marks (facial region + front upper torso)
    # fix front-facing parity. Deliberately don't use only a texture L/R suffix
    # when front/back anatomy contradicts authored screen-oriented names.
    face=found('face','eye','nose','mouth','chin','forehead')
    front=found('chest','bra','collarbone','navel')
    back=found('back')
    # Skip mixed views where the head turns independently of the back.
    if face is not None and front is not None and back is None and head is not None and core is not None:
        visual_up=norm(sub(head,core))
        if visual_up is not None and dot(visual_up,axes['up'])>0.65:
            axes['frontalLeft']=(visual_up[1],-visual_up[0])
            axes['frontalChest']=chest
    return axes

def refine_positions(rows, evidence_dir):
    frames={}
    groups=defaultdict(list)
    totals=Counter()
    pose_rows=defaultdict(list)
    for row in rows:
        if not row.get('_term'):continue
        pose_rows[row['scene'],signature(row)].append(row)
        groups[row['scene'],row['stage'],row['tool'],row['_term']].append(row)
    all_clusters={}
    for (scene,stage,tool,term),batch in groups.items():
        if len(batch)<2:continue
        all_clusters[scene,stage,tool,term]=[r['key'] for r in batch]
        items=defaultdict(list)
        for row in batch: items[signature(row)].append(row)
        for frame_key, same in items.items():
            if len(same)<2:continue
            if scene not in frames:
                p=evidence_dir/(scene+'-landmarks.json')
                frames[scene]={k:establish_frame(point_roles(values)) for k,values in json.loads(p.read_text(encoding='utf-8')).items()} if p.exists() else {}
            axes=enrich_frame(frames[scene].get(frame_key),pose_rows[scene,frame_key])
            if axes is None or term in BACKGROUND:continue
            eligible=[r for r in same if r.get('_world') and not r.get('_direction_locked')]
            if len(eligible)<2:continue
            front_certified=term in {'chest','bra','shoulder','eye','cheek','ear','eyebrow'} and axes.get('frontalLeft') is not None
            lateral=axes['frontalLeft'] if front_certified else axes['lateral']
            if lateral is not None:
                target_role={'bra':'chest','necklace':'shoulder','cheek':'eye','eyebrow':'eye','ear':'eye','earring':'eye','animal_ears':'eye'}.get(term,term)
                pair=axes['pairs'].get(target_role)
                center=pair[1] if pair is not None else None
                width=pair[2] if pair else None
                if center is None:
                    if term in {'chest','bra'} and axes['chest'] is not None:
                        center=axes['chest']
                    elif term in {'hip'} and axes['hip'] is not None: center=axes['hip']
                    elif term in {'eye','ear','cheek','eyebrow','animal_ears','earring','headband','bangs','hair'}:
                        center=axes['head']
                    elif term in MIDLINE:
                        center=axes['core']
                if front_certified and term in {'chest','bra'} and axes.get('frontalChest') is not None:
                    center=axes['frontalChest']
                if center is not None:
                    offsets=[dot(sub(r['_world'],center),lateral) for r in eligible]
                    floor=max(18,(width or axes['length']*0.7)*0.18)
                    # Require two sides actually observed in this frame, rather than
                    # assigning a lone point to the opposite side from its neighbor.
                    if min(offsets)<-floor and max(offsets)>floor:
                        for row,x in zip(eligible,offsets):
                            if row.get('_side') and not front_certified:continue
                            if abs(x)>floor and (term in PAIRED or term in MIDLINE or term=='headband'):
                                row['_side']='l' if x>0 else 'r'
                                row['directionEvidence']='visible-front-landmarks' if front_certified else 'paired-anatomical-landmarks'
                                totals['side_added']+=1
                            elif abs(x)<floor*0.55 and (term in MIDLINE or term in {'chest','bra','headband'}):
                                row['_position']='middle'
                                row['directionEvidence']='visible-front-landmarks' if front_certified else 'paired-anatomical-landmarks'
                                totals['center_added']+=1
            sides=defaultdict(list)
            for row in eligible:sides[row.get('_side')].append(row)
            for side,subgroup in sides.items():
                open_direction=[r for r in subgroup if not r.get('_position')]
                if len(open_direction)<2 or len(open_direction)>3:continue
                if term in PAIRED and not side and term not in {'chest','bra'}:
                    # Without affirmed left/right, e.g. legs may actually be two
                    # separate limbs. Don't collapse them onto an invented axis.
                    continue
                along=longitudinal(term,side,axes)
                if along is None:continue
                along_vec,origin,axis_len,reason=along
                if along_vec is None:continue
                order=sorted(open_direction,key=lambda r:dot(sub(r['_world'],origin),along_vec))
                scores=[dot(sub(r['_world'],origin),along_vec) for r in order]
                if min(b-a for a,b in zip(scores,scores[1:]))<max(18,axis_len*0.05):continue
                # For a paired region with unknown side, do not project a
                # lateral pair onto the longitudinal axis simply because it tilts.
                delta=sub(order[-1]['_world'],order[0]['_world'])
                if abs(dot(delta,along_vec)) < math.hypot(*delta)*0.72:continue
                for row,p in zip(order,['lower','upper'] if len(order)==2 else ['lower','middle','upper']):
                    row['_position']=p
                    row['directionEvidence']=row.get('directionEvidence','')+('+' if row.get('directionEvidence') else '')+reason
                    totals['longitudinal_added']+=1
    return totals,all_clusters

def pending_oriented_duplicates(rows):
    visible_groups=defaultdict(list)
    for r in rows:
        if r.get('zh-CN'):
            visible_groups[(r['scene'],r['stage'],r['tool'],r['zh-CN'])].append(r)
    result=[]
    for values in visible_groups.values():
        if len(values)<2:continue
        for r in values:
            r['directionStatus']='needs-direction'
            result.append(r)
    return result
