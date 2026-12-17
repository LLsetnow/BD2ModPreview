import { effectScope, nextTick } from 'vue'
import * as spine from '@esotericsoftware/spine-player'
import { useDatingInteractions } from '../../src/composables/useDatingInteractions'
import { isDatingMapPoint } from '../../src/utils/datingMap'
import { resolvePointTrigger } from '../../src/utils/datingDrag'
import { resolveVariantAnimation } from '../../src/utils/animationVariant'
import { useUIStore } from '../../src/stores/ui'

const io = (globalThis as any).__datingQA;
const variants = ['v1','v2','v3'] as const
const rect = { x:0,y:0,left:0,top:0,right:10000,bottom:10000,width:10000,height:10000 } as DOMRect
const center = (corners: number[][]) => ({
  x:corners.reduce((n,a)=>n+a[0],0)/corners.length,
  y:corners.reduce((n,a)=>n+a[1],0)/corners.length,
})
const event = (x:number,y:number) => ({clientX:x,clientY:y,button:0,pointerId:1,preventDefault(){}} as PointerEvent)
const message = (e:unknown) => e instanceof Error ? e.message : String(e)
const toId = (track:number, name:string) => track+':'+name
const caseName = (c:any) => c.kind + (c.kind.startsWith('drag') || c.kind==='tap-random' ? ':'+c.index : '')
const calibratedClose:Record<string,string> = {
  point4_8_touch:'mix4_8_end', point4_16_touch:'mix4_16_end',
  point4_22_touch:'mix4_22_end', point5_14_touch:'mix5_14_end',
}

export async function auditScene(doc:any) {
  const scene = doc.scene
  const initialName = scene.groups[0].skeleton || scene.skeleton
  const out:any[] = [], stages:any[] = []
  const scope = effectScope()
  const log:string[] = [], errors:string[] = []
  let elapsedTest = 0
  const player: any = {
    spineRuntime:spine,
    spineAssets:{skeletonFilename:'http://qa/'+initialName+'/'+initialName+'.skel'},
    config:{defaultMix:0},
    canvas:{width:rect.width,height:rect.height,style:{},getBoundingClientRect:()=>rect,
      setPointerCapture(){},releasePointerCapture(){},hasPointerCapture:()=>true},
    sceneRenderer:{ camera:{
      worldToScreen:({x,y}:any)=>({x:x+5000,y:y+5000,z:0}),
      screenToWorld:({x,y}:any)=>({x:x-5000,y:5000-y,z:0}),
    }},
  }
  const stateDescriptor = {
    get: () => player._state,
    set: (state:spine.AnimationState) => {
      if (!(state as any).qaSeen) {
        (state as any).qaSeen = true
        const setter = state.setAnimation.bind(state)
        state.setAnimation = ((track:number, name:string, loop:boolean) => {
          const entry = setter(track,name,loop)
          log.push(toId(track,entry.animation.name))
          return entry
        }) as typeof state.setAnimation
      }
      player._state=state
    }
  }
  Object.defineProperty(player,'animationState',stateDescriptor)
  const initial = io.loadData(initialName)
  player.skeleton = new spine.Skeleton(initial)
  player.animationState = new spine.AnimationState(new spine.AnimationStateData(initial))
  const rt = scope.run(()=>useDatingInteractions(()=>{},()=>{},(text)=>errors.push(text)))!
  const ui = useUIStore()
  const start = async () => {
    rt.load(player,player.spineAssets.skeletonFilename)
    for (let i=0;i<40 && !rt.available.value;i++) await new Promise(r=>setTimeout(r,5))
    if (!rt.available.value) throw Error('runtime scene failed to load: '+doc.sceneId+' '+errors.join(';'))
    rt.enabled.value=true
    await nextTick()
    await Promise.resolve()
  }
  const frame = async (delta=0) => {
    elapsedTest += delta
    player.animationState.update(delta)
    player.animationState.apply(player.skeleton)
    player.skeleton.updateWorldTransform(spine.Physics.pose)
    rt.update(delta)
    await Promise.resolve()
    rt.updateMarkers(rect)
  }
  const toolsFor = (g:any) => g.tools.length ? g.tools : [{id:0}]
  async function setup(g:any,t:any) {
    log.length=0; errors.length=0; elapsedTest=0
    await rt.restart()
    if (rt.group.value?.id !== g.id) await rt.selectGroup(g.id)
    if (rt.tool.value !== t.id) rt.selectTool(t.id)
    rt.showPoints.value=true
    rt.showAreas.value=true
    await frame()
    return rt.group.value?.id===g.id && rt.tool.value===t.id && !errors.length
  }

  const locate = async (point:any) => {
    let marker = rt.markers.value.find(m=>m.key===point.key)
    if (marker) return { marker, condition:'initial' }
    await rt.locateMapPoint(point.key)
    await frame()
    marker = rt.markers.value.find(m=>m.key===point.key)
    return { marker, condition: marker ? 'map-seek' : point.gauge.IsOn ? 'gated-or-offscreen' : 'not-visible' }
  }
  const markerEvent = (marker:any) => event(marker.screenX,marker.screenY)
  function press(marker:any) {
    // Isolate projection overlaps but never bypass the runtime eligibility / bone gates.
    const original = rt.markers.value
    const overlaps = original.some(m=>m.key!==marker.key&&Math.hypot(m.screenX-marker.screenX,m.screenY-marker.screenY)<=(m.drag?22:14))
    if (overlaps) rt.markers.value=[marker]
    const handled = rt.pointerDown(markerEvent(marker))
    if (overlaps) rt.markers.value=original
    return { handled:handled && rt.activeMapKey.value===marker.key, overlaps }
  }

  async function reachGauge(point:any) {
    const group = rt.group.value
    if (!point.gauge.IsOn || !group?.gauge.IsOn) return false
    const { x:min,y:max } = point.gauge.InteractableMinMaxRange
    const distance = (score:number) => Math.max(0,min-score,score-max)
    let previous = '', streak = 0
    if (distance(Math.round(rt.gauge.value))===0) return false
    for(let attempt=0;attempt<28 && rt.group.value===group;attempt++) {
      const before=Math.round(rt.gauge.value)
      if(!distance(before)) return true
      const candidates=rt.markers.value.flatMap(marker=>{
        const scorePoint=rt.scenePoints.value.find(p=>p.key===marker.key)
        if(!scorePoint?.gauge.IsOn||scorePoint.drag||scorePoint.hold.mode||scorePoint.motions.some(Boolean)||scorePoint.nextGroup) return []
        const scores=scorePoint.gauge.Scores
        if(!scores.length) return []
        const delta=scores[Math.min(previous===marker.key?streak:0,scores.length-1)]
        const proposed=Math.max(group.gauge.MinMaxScore.x,Math.min(group.gauge.MinMaxScore.y,rt.gauge.value+delta))
        const gain=distance(before)-distance(Math.round(proposed))
        return gain>0?[{ marker,gain }]:[]
      }).sort((a,b)=>b.gain-a.gain)
      const best=candidates[0]
      if(best) {
        if(!press(best.marker).handled) break
        rt.pointerUp(markerEvent(best.marker))
        if(previous===best.marker.key) streak++
        else {previous=best.marker.key;streak=1}
        await frame(0.04)
      } else {
        const speed=group.gauge.AutoDecreaseScorePerSecond
        const limit=group.gauge.AutoDecreaseScoreMinMaxLimit
        if(!speed || rt.gauge.value<limit.x || rt.gauge.value>limit.y ||
          (before<min&&speed<0)||(before>max&&speed>0)) break
        await frame(Math.min(30,Math.max(0.05,distance(before)/Math.abs(speed))))
      }
      if(Math.round(rt.gauge.value)===before) break
    }
    return distance(Math.round(rt.gauge.value))===0
  }

  async function animateTransition(expectedGroup?:number) {
    const current = player.animationState.getCurrent(0)
    if (current && !current.loop) await frame(Math.max(0, current.animation.duration-current.trackTime+0.035))
    await Promise.resolve()
    const next = player.animationState.getCurrent(0)
    if (next && !next.loop && next !== current) await frame(Math.max(0, next.animation.duration-next.trackTime+0.035))
    if (expectedGroup != null && rt.group.value?.id !== expectedGroup) await frame(0.05)
  }

  function cases(point:any) {
    if (point.drag) {
      const destinations=point.destinations.flatMap((d:any,i:number)=>d?[i]:[])
      if (doc.sceneId==='illust_dating23' && point.group===3 && point.tool===14 && point.id===27 && !destinations.length)
        return [{kind:'drag-transition',index:0}]
      return destinations.length
        ? destinations.flatMap((i:number)=>point.hold.mode ? [{kind:'drag-hold',index:i},{kind:'drag-early-release',index:i}] : [{kind:'drag-destination',index:i}])
        : [{kind:'drag-release',index:0}]
    }
    if (point.hold.mode) return [{kind:'hold-complete',index:0},{kind:'hold-early-release',index:0}]
    if (point.random && point.animations.length) return point.animations.map((_:any,i:number)=>({kind:'tap-random',index:i}))
    const ordinary = {kind:point.clickMax>1?'repeat':'tap',index:0}
    return doc.sceneId==='illust_dating24' && calibratedClose[point.bone]
      ? [ordinary,{kind:'timed-close',index:0}] : [ordinary]
  }

  function staticIssues(point:any,sk:any,variant:string) {
    const issues:string[]=[]
    if (!sk.findBone(point.bone)) issues.push('missing-bone:'+point.bone)
    for (const item of [point.zone,...point.destinations]) if(item&&!sk.findBone(item.bone))
      issues.push('missing-region-bone:'+item.bone)
    for (const [kind,list] of Object.entries({
      click:point.animations, motion:point.motions, 'hold-loop':point.hold.loop,
      'hold-success':point.hold.success,'hold-fail':point.hold.fail,
    })) {
      (list as string[]).forEach((n,i)=>{
        if(n&&!sk.findAnimation(resolveVariantAnimation(sk,n,variant as any))) issues.push('missing-'+kind+'['+i+']:'+n)
      })
    }
    for (const key of point.hidden.points) if(!rt.scenePoints.value.some(p=>p.key===key))
      issues.push('hidden-target-not-in-map:'+key)
    return [...new Set(issues)]
  }

  async function run(point:any,testCase:any,g:any,t:any,variant:typeof variants[number]) {
    const row:any = {scene:doc.sceneId, group:g.id, tool:t.id, id:point.id,
      key:point.key,bone:point.bone, variant,case:caseName(testCase)}
    if(!await setup(g,t)) return {...row,status:'stage-unavailable',issues:errors.join(';')}
    const data=player.skeleton.data
    const staticNotes=staticIssues(point,data,variant)
    row.staticIssues=staticNotes.join(';')
    const issues:string[]=[]
    let {marker,condition} = await locate(point)
    if(!marker&&point.gauge.IsOn && await reachGauge(point)) {
      const score=rt.gauge.value
      const retried=await locate(point)
      marker=retried.marker;condition='gauge-by-gesture:'+Number(score.toFixed(2))+';'+retried.condition
    }
    row.condition=condition
    if(!marker) return {...row,status:'not-triggered',issues:'no-reachable-marker-in-baseline-or-checkpoint'}
    const expected:string[]=[]
    const add=(track:number,name?:string)=>{
      if (name) expected.push(toId(track,resolveVariantAnimation(data,name,variant)))
    }
    const index=testCase.index
    let groupTarget:number|undefined
    let holdDestinationActive=false
    let dragMoved=false
    const target = (i:number) => resolvePointTrigger(point,i,scene.groups)
    const expectTrigger=(i:number)=>{
      const tr=target(i)
      if(tr?.type==='group') groupTarget=tr.group.id
      if(tr) add(0,tr.motion)
    }
    log.length=0; errors.length=0; elapsedTest=0
    let selected=marker
    let handled=true
    if(point.drag) {
      const h=press(marker)
      if(h.overlaps) row.condition+=';isolated-overlap'
      handled=h.handled
      if(handled) {
        add(1,point.animations[0])
        const dest=point.destinations[index]
        if (dest) {
          const dragBone=player.skeleton.findBone(point.bone)
          const beforeX=dragBone.worldX, beforeY=dragBone.worldY
          // First exceed the drag threshold, then use the real destination geometry.
          const moveTo=()=>{
            const region=player.skeleton.findBone(dest.bone).localToWorld(center(dest.corners))
            const offset=dragBone.localToWorld(center(point.collider?.length?point.collider:point.corners))
            return event(region.x-(offset.x-dragBone.worldX)+5000,5000-(region.y-(offset.y-dragBone.worldY)))
          }
          rt.pointerMove(moveTo())
          if (rt.group.value?.id===g.id) {
            rt.pointerMove(moveTo())
            await frame(0)
          }
          dragMoved=Math.hypot(dragBone.worldX-beforeX,dragBone.worldY-beforeY)>0.01
          const moving=rt.markers.value.find(m=>m.key===point.key)
          if(point.hold.mode) {
            holdDestinationActive=!!moving?.destinations[index]?.active
            if(testCase.kind==='drag-hold') {
              add(2,point.hold.loop[index])
              if(target(index)) expectTrigger(index); else add(1,point.hold.success[index])
              if(holdDestinationActive) await frame(Math.max(point.hold.time+0.025,0.045))
            } else add(1,point.hold.fail[index])
          } else if(target(index)) expectTrigger(index)
        } else {
          const bone=player.skeleton.findBone(point.bone)
          const beforeX=bone.worldX,beforeY=bone.worldY
          rt.pointerMove(event(marker.screenX+40,marker.screenY+30))
          dragMoved=Math.hypot(bone.worldX-beforeX,bone.worldY-beforeY)>0.01
          if(testCase.kind==='drag-transition') expectTrigger(index)
        }
        if (groupTarget==null && (!point.hold.mode || !holdDestinationActive)) add(1,point.animations[1])
        rt.pointerUp(markerEvent(marker))
      }
    } else if(point.hold.mode) {
      add(1,point.animations[0])
      const h=press(marker)
      if(h.overlaps) row.condition+=';isolated-overlap'
      handled=h.handled
      if(testCase.kind==='hold-complete') {
        if(target(0)) expectTrigger(0); else add(1,point.hold.success[0])
        const duration=player.animationState.getCurrent(1)?.animation.duration??0
        if(duration<=point.hold.time) add(2,point.hold.loop[0])
        await frame(Math.max(point.hold.time+0.025,0.045))
      } else add(1,point.hold.fail[0])
      rt.pointerUp(markerEvent(marker))
    } else {
      const n=['tap-random','timed-close'].includes(testCase.kind)?1:Math.max(1,point.clickMax,point.animations.length)
      for(let i=0;i<n;i++) {
        const tr=target(0)
        const transition=!!tr&&(tr.type==='group'||!point.animations.length)&&i+1>=point.clickMax
        if(transition) expectTrigger(0)
        else add(1,point.animations[testCase.kind==='tap-random'?index:Math.min(i,point.animations.length-1)])
        const originalRandom=Math.random
        let h
        try {
          if(testCase.kind==='tap-random') Math.random=()=> (index+0.5)/point.animations.length
          h=press(selected)
        } finally { Math.random=originalRandom }
        if(h.overlaps&&!row.condition.includes('isolated-overlap')) row.condition+=';isolated-overlap'
        handled &&=h.handled
        rt.pointerUp(markerEvent(selected))
        if(transition||!h.handled) break
        await frame(0.025)
        let current=rt.markers.value.find(m=>m.key===point.key)
        if(!current && i+1<n) {
          // Retry only while the real repeat counter can still be valid. For
          // non-repeat sequences allow the current one-shot to settle.
          const remaining=point.clickMax>1 ? Math.max(0,point.clickReset-0.04) :
            Math.min(25,player.animationState.getCurrent(1)?.animation.duration??0)
          for(let waited=0;!current&&waited<remaining;waited+=0.075) {
            await frame(Math.min(0.075,remaining-waited))
            current=rt.markers.value.find(m=>m.key===point.key)
          }
          if(!current) {issues.push('followup-marker-missing');break}
          row.condition+=';waited-for-marker'
        }
        selected=current??selected
      }
    }
    if(testCase.kind==='timed-close') {
      const track=player.animationState.getCurrent(1)
      await frame(0.1)
      if(!point.hidden.points.some((key:string)=>rt.visibleMapKeys.value.has(key))) {
        // Some branches only bring the child bone into view later in the opening shot.
        await frame(1)
        if(!point.hidden.points.some((key:string)=>rt.visibleMapKeys.value.has(key))) issues.push('hidden-children-not-observed')
      }
      add(1,calibratedClose[point.bone])
      await frame((track?.animation.duration??0)+point.hidden.duration+0.05)
      if(point.hidden.points.some((key:string)=>rt.visibleMapKeys.value.has(key))) issues.push('hidden-children-still-visible')
    }
    await Promise.resolve()
    await animateTransition(groupTarget)
    const last=player.animationState.getCurrent(1)
    if(last?.animation.duration && last.trackTime < Math.min(last.animation.duration,0.05)) await frame(0.05)
    const missing = expected.filter((name,i)=>log.filter(x=>x===name).length < expected.slice(0,i+1).filter(x=>x===name).length)
    if(groupTarget!=null&&rt.group.value?.id!==groupTarget) issues.push('expected-group:'+groupTarget)
    if(!handled) issues.push('pointer-not-handled')
    if (point.hold.mode && point.drag && !holdDestinationActive) issues.push('hold-destination-not-entered')
    if (testCase.kind==='drag-release' && !dragMoved && !expected.length) issues.push('drag-did-not-move-bone')
    if (missing.length) issues.push('expected-not-played:'+missing.join(','))
    if (errors.length) issues.push(...errors.map(e=>'runtime:'+e))
    row.expected=expected.join(' | ');row.played=log.join(' | ')
    row.resultGroup=rt.group.value?.id;row.elapsed=Number(elapsedTest.toFixed(3));row.issues=issues.join(';')
    row.status=issues.length?'needs-review':expected.length||groupTarget!=null||dragMoved?'triggered':'no-action-declared'
    return row
  }

  try {
    await start()
    for(const variant of variants) {
      if(ui.playbackVariant!==variant){ui.playbackVariant=variant;await nextTick();await Promise.resolve()}
      for(const g of scene.groups) for(const t of toolsFor(g)) {
        const ok=await setup(g,t)
        const data=player.skeleton.data
        const idle=resolveVariantAnimation(data,g.animation,variant)
        const intro=resolveVariantAnimation(data,g.switchAnimation??'',variant)
        const actual=player.animationState.getCurrent(0)?.animation.name
        const problems=[...errors]
        if(intro&&!data.findAnimation(intro)) problems.push('missing-stage-entry:'+intro)
        if(t.skin&&!data.findSkin(t.skin)) problems.push('missing-tool-skin:'+t.skin)
        if(!ok||actual!==idle) problems.push('idle-mismatch')
        stages.push({scene:doc.sceneId,group:g.id,tool:t.id,variant,
          status:problems.length?'needs-review':'passed',expected:idle,played:actual,issues:problems.join(';')})
        const points=rt.scenePoints.value.filter((p:any)=>p.group===g.id&&p.tool===t.id&&isDatingMapPoint(p))
        for(const p of points) for(const testCase of cases(p)) {
          try{out.push(await run(p,testCase,g,t,variant))}
          catch(e){out.push({scene:doc.sceneId,group:g.id,tool:t.id,id:p.id,key:p.key,bone:p.bone,variant,case:caseName(testCase),played:log.join(' | '),elapsed:Number(elapsedTest.toFixed(3)),resultGroup:rt.group.value?.id,status:e instanceof Error && e.stack?.includes('useDatingInteractions.ts')?'runtime-error':'harness-error',issues:message(e) + (e instanceof Error ? ' [' + (e.stack?.split('\n').find(line=>line.includes('useDatingInteractions.ts'))?.trim()??'') + ']' : '')})}
        }
      }
    }
  } finally {
    rt.enabled.value=false;rt.load(null)
    scope.stop()
  }
  return {rows:out,stages}
}
