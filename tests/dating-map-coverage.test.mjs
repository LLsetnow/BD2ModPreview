import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import data from '../src/data/dating-map-checkpoints.json' with { type: 'json' }
import { datingMapLocation, datingMapNode, datingMapRows, datingMapTiming, isDatingMapPoint } from '../src/utils/datingMap.ts'

const fixture = (key, overrides = {}) => ({
  id: 1, key, group: 1, tool: 0, bone: 'point1_1_' + key,
  corners: [[0,0], [1,0], [1,1]], drag: false, clickMax: 1,
  motions: [], animations: [], hold: { mode: 0, success: [] },
  hidden: { points: [] }, ...overrides,
})

test('a scene without checkpoints still has a map, and ambiguous IDs use distinct nodes', () => {
  const a = fixture('a', { hidden: { points: ['b'] } })
  const b = fixture('b')
  const c = fixture('c', { bone: 'point1_gyro', sourceActionType: 2, drag: true })
  const d = fixture('d', { bone: 'point1_0_gyro', sourceActionType: 2 })
  const e = fixture('e', { tool: 6, hidden: { points: ['c'] } })
  const points = [d, c, e, b, a].filter(isDatingMapPoint)
  const rows = datingMapRows('illust_dating99', points, 'v1')
  assert.deepEqual(rows.map(row => [row.point.key, row.depth, row.kind]), [
    ['a', 0, 'tap'], ['b', 1, 'tap'], ['c', 0, 'drag'], ['e', 0, 'tap'],
  ])
  assert.equal(new Set(rows.map(r => datingMapNode('illust_dating99', r.point, points))).size, rows.length)
  assert.equal(datingMapLocation('illust_dating99', b, points, 'v1'), null)
})

test('cyclic metadata cannot lose or duplicate a row', () => {
  const a = fixture('a', { hidden: { points: ['b'] } })
  const b = fixture('b', { hidden: { points: ['a'] } })
  assert.deepEqual(datingMapRows('illust_dating99', [a,b], 'v1').map(r => r.point.key), ['a','b'])
})

test('checkpoint lookup is isolated by scene, variant and original parent action', () => {
  const [scene, pts] = Object.entries(data)[0]
  const [key, variants] = Object.entries(pts).find(([, variants]) => variants.v1)
  const sample = variants.v1
  const names = Array.from({ length: sample.index + 1 }, () => '')
  names[sample.index] = sample.name
  const parent = fixture(sample.parent, sample.action === 'click' ? { animations: names } : { hold: { mode: 1, success: names } })
  const target = fixture(key, { id: 2 })
  const points = [parent, target]
  assert.equal(datingMapLocation(scene, target, points, 'v1').time, sample.time)
  assert.equal(datingMapTiming(scene, points, 'v1', sample.animation).start, sample.start)
  assert.equal(datingMapLocation('illust_dating99', target, points, 'v1'), null)
  assert.equal(datingMapLocation(scene, target, [{ ...parent, tool: 2 }, target], 'v1'), null)
  assert.equal(datingMapLocation(scene, target, [fixture(sample.parent), target], 'v1'), null)
})

const assetRoot = path.resolve(process.env.BD2_ASSET_ROOT ?? '../Brown-Dust-2-Asset')
const scenesDir = path.join(assetRoot, 'audio', 'dating')
test('current asset checkout: all 24 maps cover every eligible point across each stage/tool/variant', {
  skip: !fs.existsSync(scenesDir) ? 'optional local Brown-Dust-2-Asset checkout unavailable' : false,
}, () => {
  const ids = fs.readdirSync(scenesDir).filter(n => /^illust_dating\d+\.json$/.test(n))
  assert.ok(ids.length >= 24)
  for (const filename of ids) {
    const { sceneId, scene } = JSON.parse(fs.readFileSync(path.join(scenesDir, filename), 'utf8'))
    const eligible = scene.points.filter(isDatingMapPoint)
    const seen = new Set()
    for (const group of scene.groups) for (const tool of group.tools.length ? group.tools : [{ id: 0 }]) {
      const points = eligible.filter(p => p.group === group.id && p.tool === tool.id)
      for (const variant of ['v1','v2','v3']) {
        const rows = datingMapRows(sceneId, points, variant)
        assert.deepEqual(new Set(rows.map(r => r.point.key)), new Set(points.map(p => p.key)), sceneId)
        assert.equal(rows.length, points.length, sceneId)
        assert.equal(new Set(rows.map(r => datingMapNode(sceneId, r.point, points))).size, rows.length, sceneId)
        for (const point of points) {
          const stored = data[sceneId]?.[point.key]?.[variant]
          if (!stored) continue
          const location = datingMapLocation(sceneId, point, points, variant)
          assert.ok(location, sceneId + ':' + point.key)
          assert.ok(location.start <= location.time && location.time <= location.end)
        }
      }
      for (const p of points) seen.add(p.key)
    }
    assert.equal(seen.size, eligible.length, sceneId)
    for (const key of Object.keys(data[sceneId] ?? {})) assert.ok(seen.has(key), sceneId + ':' + key)
  }
})


// Test actual bone geometry at the saved seek frame (no texture loading or rendering).
test('generated checkpoint midpoints are inside the runtime marker bounds on real skeletons', {
  skip: !fs.existsSync(scenesDir) ? 'optional local Brown-Dust-2-Asset checkout unavailable' : false,
}, async () => {
  const spine = await import('@esotericsoftware/spine-player')
  const skeletonRoot = path.join(assetRoot, 'spine-4.2', 'illust', 'illust_dating')
  const cache = new Map()
  let measured = 0
  for (const [sceneId, points] of Object.entries(data)) {
    const { scene } = JSON.parse(fs.readFileSync(path.join(scenesDir, sceneId + '.json'), 'utf8'))
    for (const [key, variants] of Object.entries(points)) {
      const point = scene.points.find(p => p.key === key)
      const group = scene.groups.find(g => g.id === point.group)
      const name = group.skeleton || scene.skeleton
      if (!cache.has(name)) {
        const file = path.join(skeletonRoot, name, name)
        const atlas = new spine.TextureAtlas(fs.readFileSync(file + '.atlas', 'utf8'))
        cache.set(name, new spine.SkeletonBinary(new spine.AtlasAttachmentLoader(atlas))
          .readSkeletonData(fs.readFileSync(file + '.skel')))
      }
      const skeletonData = cache.get(name)
      for (const [variant, checkpoint] of Object.entries(variants)) {
        const baseIdle = group.animation.replace(/_v[23]$/i, '')
        const variantIdle = variant === 'v1' ? baseIdle : baseIdle + '_' + variant
        const idle = skeletonData.findAnimation(variantIdle)?.name ?? group.animation
        const skeleton = new spine.Skeleton(skeletonData)
        const skin = group.tools.find(t => t.id === point.tool)?.skin
        if (skin && skeletonData.findSkin(skin)) skeleton.setSkinByName(skin)
        skeleton.setToSetupPose()
        const state = new spine.AnimationState(new spine.AnimationStateData(skeletonData))
        state.setAnimation(0, idle, true)
        const reaction = state.setAnimation(1, checkpoint.animation, false)
        assert.ok(checkpoint.end <= reaction.animation.duration + 0.001)
        reaction.trackTime = checkpoint.time
        state.apply(skeleton)
        skeleton.updateWorldTransform(spine.Physics.pose)
        const bone = skeleton.findBone(point.bone)
        const n = point.corners.length
        const world = bone.localToWorld({
          x: point.corners.reduce((sum, corner) => sum + corner[0], 0) / n,
          y: point.corners.reduce((sum, corner) => sum + corner[1], 0) / n,
        })
        assert.ok(bone.active && Math.abs(world.x) < 4000 && Math.abs(world.y) < 4000,
          [sceneId, key, variant, checkpoint.animation, checkpoint.time, world.x, world.y].join(' '))
        measured++
      }
    }
  }
  assert.ok(measured > 0)
})
