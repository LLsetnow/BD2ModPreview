import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as S from '@esotericsoftware/spine-player'
import { loadDatingScene } from '../src/utils/datingScenes.ts'
const root=path.resolve(process.env.BD2_ASSET_ROOT??'../Brown-Dust-2-Asset')
const report=path.resolve(process.env.BD2_VISUAL_QA??path.join(os.tmpdir(),'bd2-dating-visual-review'))
const scenes=path.join(root,'audio','dating')
const skeletonRoot=path.join(root,'spine-4.2','illust','illust_dating')
const checkpoints=JSON.parse(fs.readFileSync('src/data/dating-map-checkpoints.json','utf8'))
fs.mkdirSync(report,{recursive:true})
const allowed=p=>p.corners.length>=3&&!((p.sourceActionType===2||/_gyro(?:_|$)/i.test(p.bone))&&!p.drag)
const stock=(s)=>new S.SkeletonBinary(new S.AtlasAttachmentLoader(new S.TextureAtlas(
  fs.readFileSync(path.join(skeletonRoot,s,s+'.atlas'),'utf8'))))
  .readSkeletonData(fs.readFileSync(path.join(skeletonRoot,s,s+'.skel')))
function pointIn(x,y,poly){
  let yes=false
  for(let i=0,j=poly.length-2;i<poly.length;j=i,i+=2) {
    if((poly[i+1]>y)!==(poly[j+1]>y)&&x<(poly[j]-poly[i])*(y-poly[i+1])/(poly[j+1]-poly[i+1])+poly[i]) yes=!yes
  }
  return yes
}
function renderLayers(sk,skeletonName){
  const layers=[]
  let clip
  for(const slot of sk.drawOrder){
    const a=slot.getAttachment()
    if(slot.bone.active && a && slot.color.a>0.025){
      if(a instanceof S.ClippingAttachment && !clip){
        const poly=new Float32Array(a.worldVerticesLength)
        a.computeWorldVertices(slot,0,poly.length,poly,0,2)
        clip={poly,end:a.endSlot}
      } else if((a instanceof S.MeshAttachment||a instanceof S.RegionAttachment)&&a.region?.page?.name&&a.color.a>0.025){
        const geo=new Float32Array(a instanceof S.RegionAttachment?8:a.worldVerticesLength)
        if(a instanceof S.RegionAttachment) a.computeWorldVertices(slot,geo,0,2)
        else a.computeWorldVertices(slot,0,geo.length,geo,0,2)
        const uv=a.uvs
        const tri=a instanceof S.RegionAttachment?[0,1,2,2,3,0]:a.triangles
        const page=skeletonName+'/'+a.region.page.name
        const opacity=a.color.a*slot.color.a*sk.color.a
        const entry={slot:slot.data.name,bone:slot.bone.data.name,region:a.region.name,page,opacity,blend:slot.data.blendMode,geo,uv,tri,clip:clip?.poly}
        layers.push(entry)
      }
    }
    if(clip?.end===slot.data) clip=undefined
  }
  return layers
}
function layerHit(x,y,o){
  if(o.clip&&!pointIn(x,y,o.clip))return
  const vertex=o.geo, uv=o.uv
  for(let j=0;j<o.tri.length;j+=3){
    const i0=2*o.tri[j],i1=2*o.tri[j+1],i2=2*o.tri[j+2]
    const ax=vertex[i0],ay=vertex[i0+1], bx=vertex[i1],by=vertex[i1+1], cx=vertex[i2],cy=vertex[i2+1]
    if(x<Math.min(ax,bx,cx)||x>Math.max(ax,bx,cx)||y<Math.min(ay,by,cy)||y>Math.max(ay,by,cy))continue
    const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy)
    if(Math.abs(det)<1e-8)continue
    const a=((by-cy)*(x-cx)+(cx-bx)*(y-cy))/det,b=((cy-ay)*(x-cx)+(ax-cx)*(y-cy))/det,c=1-a-b
    if(Math.min(a,b,c)<-1e-5)continue
    return [o.page,o.region,o.slot, o.bone,
      Math.round((a*uv[i0]+b*uv[i1]+c*uv[i2])*100000)/100000,
      Math.round((a*uv[i0+1]+b*uv[i1+1]+c*uv[i2+1])*100000)/100000,
      +o.opacity.toFixed(3),o.blend]
  }
}
function buildFrame(g,tool,k,snap,draw=true){
  const sk=new S.Skeleton(k.data)
  if(tool.skin&&k.data.findSkin(tool.skin)) sk.setSkinByName(tool.skin)
  sk.setToSetupPose()
  const state=new S.AnimationState(new S.AnimationStateData(k.data))
  const idle=state.setAnimation(0,g.animation,true)
  idle.trackTime=snap.idleTime??0
  if(snap.animation){
    const track=state.setAnimation(1,snap.animation,false)
    track.trackTime=Math.min(track.animation.duration,snap.time)
  }
  state.apply(sk)
  sk.updateWorldTransform(S.Physics.pose)
  return {sk, layers:draw?renderLayers(sk,k.name):[]}
}

function getSites(point,bone){
  const g=point.corners
  const center={x:g.reduce((v,e)=>v+e[0],0)/g.length,y:g.reduce((v,e)=>v+e[1],0)/g.length}
  const sites=[center]
  for(const s of g) sites.push({x:center.x+(s[0]-center.x)*0.2,y:center.y+(s[1]-center.y)*0.2})
  return sites.map(p=>bone.localToWorld(p))
}
function posedLandmarks(geometry) {
  // World coordinates of named reference layers. Never use screenshot X or Y
  // as left/right or anatomical up. Use only limbs/layers with explicit side.
  const atlasLegend = []
  for (const layer of geometry) {
    if (layer.blend!==0||layer.opacity<0.65) continue
    const points=layer.geo
    let loX=Infinity,hiX=-Infinity,loY=Infinity,hiY=-Infinity
    for (let i=0; i<points.length; i+=2) {
      loX=Math.min(loX,points[i]); hiX=Math.max(hiX,points[i])
      loY=Math.min(loY,points[i+1]); hiY=Math.max(hiY,points[i+1])
    }
    const x=(loX+hiX)/2,y=(loY+hiY)/2
    if (Math.abs(x)<4000&&Math.abs(y)<4000)
      atlasLegend.push([layer.region,layer.slot,+x.toFixed(2),+y.toFixed(2),+(hiX-loX).toFixed(2),+(hiY-loY).toFixed(2)])
  }
  return atlasLegend
}
function recoverFrame(g,tool,k,points,target) {
  const options = [...new Set([
    ...g.gauge.MotionNameByScoreList.map(entry=>entry.MixAnimationName),
    ...points.flatMap(p=>[...p.animations,...p.hold.loop,...p.hold.success,...p.hold.fail]),
    g.switchAnimation,
  ].filter(Boolean))]
  const boneData=k.data.findBone(target.bone)
  const ancestorIndices=new Set()
  for (let b=boneData,d=0;b&&d<4;b=b.parent,d++) ancestorIndices.add(b.index)
  const clips=options.map(n=>k.data.findAnimation(n)).filter(Boolean)
    .filter(a=>a.timelines.some(t=>ancestorIndices.has(t.boneIndex)))
  const inspect=(frame,source)=>{
    const {sk}=buildFrame(g,tool,k,frame,false)
    const bone=sk.findBone(target.bone)
    const v=getSites(target,bone)[0]
    if(!bone.active||Math.abs(v.x)>=4000||Math.abs(v.y)>=4000)return null
    const hits=renderLayers(sk,k.name).slice().reverse().flatMap(o=>{
      const h=layerHit(v.x,v.y,o)
      return h&&h[6]>=0.35&&h[7]===0&&!/(^|_)bg\d*(_|$)/i.test(h[1])?[h]:[]
    })
    return hits.length?{...frame,source}:null
  }
  const idle=k.data.findAnimation(g.animation)
  for (let t=0.12; t<=Math.min(idle?.duration??0,20);t+=0.12) {
    const frame=inspect({animation:'',time:0,idleTime:+t.toFixed(3)},'idle-track')
    if(frame)return frame
  }
  for (const a of clips) for(let t=0;t<=Math.min(a.duration,45);t+=0.10) {
    const frame=inspect({animation:a.name,time:+t.toFixed(3)},'configured-clip')
    if(frame)return frame
  }
  return null
}

const only=process.argv[2]?new Set(process.argv[2].split(',').map(Number)):null
for(let sceneNumber=1;sceneNumber<=(only?.has(24)?24:23);sceneNumber++){
  if(only&&!only.has(sceneNumber))continue
  const id='illust_dating'+sceneNumber
  const raw=fs.readFileSync(path.join(scenes,id+'.json'))
  const scene=await loadDatingScene('data:application/json;base64,'+raw.toString('base64'),id,new AbortController().signal)
  if(!scene)throw Error('scene unavailable: '+id)
  const data=new Map()
  const rows=[]
  const posing={}
  for(const g of scene.groups){
    const name=g.skeleton||scene.skeleton
    if(!data.has(name)) data.set(name,{name,data:stock(name)})
    const k=data.get(name)
    for(const tool of g.tools.length?g.tools:[{id:0,skin:''}]){
      const samples=new Map()
      const rendering=(spec)=>{
        const key=JSON.stringify(spec)
        if(!samples.has(key)) samples.set(key,buildFrame(g,tool,k,spec))
        return samples.get(key)
      }
      const base={animation:'',time:0}
      const idle=rendering(base)
      const points=scene.points.filter(p=>p.group===g.id&&p.tool===tool.id&&allowed(p))
      for(const p of points){
        const cp=checkpoints[id]?.[p.key]?.v1
        let snapshot=base
        const row={scene:id,group:g.id,tool:tool.id,id:p.id,key:p.key,bone:p.bone,skeleton:name,variant:'v1',idle:g.animation,skin:tool.skin||'',frame:snapshot}
        const baseBone=idle.sk.findBone(p.bone)
        if(!baseBone){rows.push({...row,state:'missing-bone'});continue}
        const [pos]=getSites(p,baseBone)
        const hidden=points.some(t=>t.hidden.points.includes(p.key))
        const within=v=>Math.abs(v.x)<4000&&Math.abs(v.y)<4000
        if(hidden||!baseBone.active||!within(pos)){
          if(!cp){
            const recovered=recoverFrame(g,tool,k,points,p)
            if(!recovered){rows.push({...row,state:'no-frame'});continue}
            snapshot=recovered
          } else snapshot={animation:cp.animation,time:cp.time}
        }
        const baseFrame=rendering(snapshot)
        const bone=baseFrame.sk.findBone(p.bone)
        const sites=getSites(p,bone)
        if(!bone.active||!within(sites[0])){rows.push({...row,frame:snapshot,state:'offscreen'});continue}
        row.frame=snapshot
        const signature=JSON.stringify([g.id,tool.id,snapshot])
        if(!Object.hasOwn(posing,signature)) posing[signature]=posedLandmarks(baseFrame.layers)
        row.world=[+sites[0].x.toFixed(2),+sites[0].y.toFixed(2)]
        row.sites=sites.map(({x,y})=>baseFrame.layers.slice().reverse().flatMap(o=>{const h=layerHit(x,y,o);return h?[h]:[]}).slice(0,18))
        rows.push(row)
      }
    }
  }
  fs.writeFileSync(path.join(report,id+'-projection.json'),JSON.stringify(rows))
  fs.writeFileSync(path.join(report,id+'-landmarks.json'),JSON.stringify(posing))
  console.log(id,rows.length,rows.filter(r=>r.sites).length)
}
