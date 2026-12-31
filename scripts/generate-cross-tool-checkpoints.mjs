import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import * as spine from '@esotericsoftware/spine-player'
// Reproducible, targeted cross-tool checkpoints based on real skeleton geometry.
// No textures or audio are opened. Preserve the main generated catalog.
const root = path.resolve(process.argv[2] ?? '../Brown-Dust-2-Asset')
const dest = process.argv[3] ?? 'src/data/dating-map-cross-tool-checkpoints.json'
const cases = [
  { scene: 8, group: 3, sourceTool: 0, sourcePoint: 10, sourceIndex: 0, targets: [[2,24],[12,25]] },
  { scene: 5, group: 2, sourceTool: 3, sourcePoint: 28, sourceIndex: 9, targets: [[1,20],[2,23]] },
]
const result = {}
for (const c of cases) {
  const sceneId = `illust_dating${c.scene}`
  const {scene} = JSON.parse(fs.readFileSync(path.join(root,'audio/dating',sceneId+'.json'),'utf8'))
  const group = scene.groups.find(g=>g.id===c.group)
  const source = scene.points.find(p=>p.group===c.group && p.tool===c.sourceTool && p.id===c.sourcePoint)
  const name=source.animations[c.sourceIndex]
  const skeletonName=group.skeleton || scene.skeleton
  const base=path.join(root,'spine-4.2/illust/illust_dating',skeletonName,skeletonName)
  const data=new spine.SkeletonBinary(new spine.AtlasAttachmentLoader(new spine.TextureAtlas(fs.readFileSync(base+'.atlas','utf8')))).readSkeletonData(fs.readFileSync(base+'.skel'))
  const resolve=(n,v)=>data.findAnimation(v==='v1'?n:n+'_'+v)?.name??data.findAnimation(n)?.name
  for (const [tool,id] of c.targets) {
    const point=scene.points.find(p=>p.group===c.group && p.tool===tool && p.id===id)
    const skin=group.tools.find(t=>t.id===tool)?.skin
    const target=(result[sceneId]??={})[point.key]={}
    for(const variant of ['v1','v2','v3']) {
      const sk=new spine.Skeleton(data)
      if(skin&&data.findSkin(skin))sk.setSkinByName(skin)
      const state=new spine.AnimationState(new spine.AnimationStateData(data))
      state.setAnimation(0,resolve(group.animation,variant),true)
      const entry=state.setAnimation(1,resolve(name,variant),false)
      const duration=entry.animation.duration
      const center={x:point.corners.reduce((a,b)=>a+b[0],0)/point.corners.length,y:point.corners.reduce((a,b)=>a+b[1],0)/point.corners.length}
      const visible=t=>{entry.trackTime=t;sk.setToSetupPose();state.apply(sk);sk.updateWorldTransform(spine.Physics.pose);const b=sk.findBone(point.bone);const w=b?.active&&b.localToWorld({...center});return !!w&&Math.abs(w.x)<4000&&Math.abs(w.y)<4000}
      // Select the contiguous observed interval containing the verified mid-action frame.
      const time=duration/2;assert.ok(visible(time),`${sceneId}:${id}:${variant} midpoint unavailable`)
      let start=time,end=time
      while(start>=0.04&&visible(start-0.04))start-=0.04
      while(end+0.04<=duration&&visible(end+0.04))end+=0.04
      const round=n=>Number(n.toFixed(4))
      target[variant]={name,index:c.sourceIndex,action:'click',animation:entry.animation.name,parent:source.key,sourceTool:c.sourceTool,start:round(start),end:round(end),time:round(time)}
      console.log(sceneId, id,tool,variant,round(start),round(end),round(time))
    }
  }
}
fs.writeFileSync(dest,JSON.stringify(result,null,2)+'\n')
