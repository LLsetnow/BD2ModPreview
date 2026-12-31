import assert from 'node:assert/strict'
import test from 'node:test'
import samples from '../src/data/dating-map-cross-tool-checkpoints.json' with {type:'json'}
import {datingMapLocation,datingMapRows,datingMapTiming} from '../src/utils/datingMap.ts'
const mk=(key,group,tool,id,animations=[])=>({key,group,tool,id,bone:key,corners:[[0,0],[1,0],[1,1]],drag:false,clickMax:1,motions:[],animations,hold:{mode:0,success:[]},hidden:{points:[]}})
for(const [scene,points] of Object.entries(samples))for(const [key,variants] of Object.entries(points))for(const [variant,s] of Object.entries(variants))test(`${scene}:${key}:${variant} cross-tool checkpoint resolves only verified source`,()=>{
 const actions=Array(s.index+1).fill('');actions[s.index]=s.name
 const target=mk(key,3,s.sourceTool===2?1:2,2), parent=mk(s.parent,3,s.sourceTool,1,actions)
 assert.equal(datingMapLocation(scene,target,[target,parent],variant).time,s.time)
 assert.equal(datingMapLocation(scene,target,[target],variant),null)
 assert.equal(datingMapLocation(scene,target,[target,{...parent,group:4}],variant),null)
 assert.equal(datingMapLocation(scene,target,[target,{...parent,tool:99}],variant),null)
 assert.equal(datingMapLocation(scene,target,[target,{...parent,animations:[]}],variant),null)
 assert.equal(datingMapTiming(scene,[target,parent],variant,s.animation,key).trigger,parent.key)
 const rows=datingMapRows(scene,[target],variant,[target,parent]);assert.equal(rows.length,1);assert.equal(rows[0].kind,'timed')
})
