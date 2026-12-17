import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import * as spine from '@esotericsoftware/spine-player'

// Only skeleton and atlas metadata are opened; textures and audio are not.
const assetRoot = path.resolve(process.argv[2] ?? '../Brown-Dust-2-Asset')
const datingRoot = path.join(assetRoot, 'audio', 'dating')
const spineRoot = path.join(assetRoot, 'spine-4.2', 'illust', 'illust_dating')
const output = path.resolve(process.argv[3] ?? 'src/data/dating-map-checkpoints.json')
const skeletons = new Map()
const configurations = {}
const audit = {}
const step = 0.04

function loadSkeleton(name) {
  if (!skeletons.has(name)) {
    const base = path.join(spineRoot, name, name)
    const atlas = new spine.TextureAtlas(fs.readFileSync(base + '.atlas', 'utf8'))
    skeletons.set(name, new spine.SkeletonBinary(new spine.AtlasAttachmentLoader(atlas))
      .readSkeletonData(fs.readFileSync(base + '.skel')))
  }
  return skeletons.get(name)
}

function resolve(data, name, variant) {
  const normalized = name.replace(/_v[23]$/i, '')
  const candidate = variant === 'v1' ? normalized : normalized + '_' + variant
  return data.findAnimation(candidate)?.name ?? data.findAnimation(name)?.name
}

function sources(point) {
  return [
    ...point.animations.map((name, index) => ({ name, index, action: 'click' })),
    ...point.hold.success.map((name, index) => ({ name, index, action: 'success' })),
  ].filter(({ name }) => name)
}

function canMap(point) {
  return point.corners.length >= 3 &&
    !((point.sourceActionType === 2 || /_gyro(?:_|$)/i.test(point.bone)) && !point.drag)
}

function sample(data, skin, idle, action, targets) {
  const sk = new spine.Skeleton(data)
  if (skin && data.findSkin(skin)) sk.setSkinByName(skin)
  sk.setToSetupPose()
  const state = new spine.AnimationState(new spine.AnimationStateData(data))
  state.setAnimation(0, idle, true)
  const reaction = action ? state.setAnimation(1, action, false) : null
  const duration = reaction?.animation.duration ?? 0
  const num = Math.ceil(duration / step)
  const results = new Map()
  const run = new Array(targets.length)
  for (let i = 0; i <= num; i++) {
    const t = Math.min(i * step, duration)
    if (reaction) reaction.trackTime = t
    sk.setToSetupPose()
    state.apply(sk)
    sk.updateWorldTransform(spine.Physics.pose)
    for (let j = 0; j < targets.length; j++) {
      const { key, bone, x, y } = targets[j]
      const b = sk.findBone(bone)
      const world = b?.active && b.localToWorld({ x, y })
      const inside = world && Math.abs(world.x) < 4000 && Math.abs(world.y) < 4000
      if (inside) {
        run[j] ??= { start: t, end: t }
        run[j].end = t
      }
      if ((!inside || i === num) && run[j]) {
        const old = results.get(key)
        if (!old || run[j].end - run[j].start > old.end - old.start) results.set(key, run[j])
        run[j] = undefined
      }
    }
  }
  return results
}

// A timeline that directly moves the target or one of its parents is stronger
// evidence of how the point appeared than a coincident pose change.
function boneDistance(data, animation, boneName) {
  const timelines = data.findAnimation(animation).timelines
  let distance = 0
  for (let bone = data.findBone(boneName); bone; bone = bone.parent) {
    if (timelines.some(t => t.boneIndex === bone.index)) return distance
    distance++
  }
  return Infinity
}

function scan(scene) {
  const result = {}
  const report = { groups: scene.groups.length, points: 0, hidden: 0, sampled: 0, unresolved: 0, visualOnly: 0, missingBones: 0, pending: [] }
  for (const g of scene.groups) {
    const data = loadSkeleton(g.skeleton || scene.skeleton)
    for (const tool of g.tools.length ? g.tools : [{ id: 0, skin: '' }]) {
      const points = scene.points.filter(p => p.group === g.id && p.tool === tool.id && canMap(p))
      const owners = new Map()
      for (const p of points) for (const child of p.hidden.points) {
        const list = owners.get(child) ?? []
        list.push(p.key)
        owners.set(child, list)
      }
      report.points += points.length
      report.hidden += points.filter(p => owners.has(p.key)).length
      report.missingBones += points.filter(p => !data.findBone(p.bone)).length
      const targets = points.map(p => ({
        key: p.key, bone: p.bone,
        x: p.corners.reduce((a, b) => a + b[0], 0) / p.corners.length,
        y: p.corners.reduce((a, b) => a + b[1], 0) / p.corners.length,
      }))
      const baseKeys = new Set()
      const cache = new Map()
      for (const variant of ['v1', 'v2', 'v3']) {
        const idle = resolve(data, g.animation, variant)
        assert.ok(idle, `missing idle: ${scene.skeleton} ${g.animation}`)
        const base = sample(data, tool.skin, idle, '', targets)
        const missing = targets.filter(p => owners.has(p.key) || !base.has(p.key))
        const byKey = new Map(missing.map(target => [target.key, target]))
        const options = new Map()
        for (const p of points) {
          for (const source of sources(p)) {
            const animation = resolve(data, source.name, variant)
            if (!animation || !missing.length) continue
            const cacheKey = idle + ':' + animation + ':' + missing.map(p => p.key).join(',')
            if (!cache.has(cacheKey)) cache.set(cacheKey, sample(data, tool.skin, idle, animation, missing))
            for (const [key, window] of cache.get(cacheKey)) {
              const explicit = owners.get(key)
              if (key === p.key || (explicit && !explicit.includes(p.key)) ||
                  (!explicit && owners.has(p.key)) || window.end - window.start < step * 0.9) continue
              const byOwner = options.get(key) ?? new Map()
              const previous = byOwner.get(p.key)
              const distance = boneDistance(data, animation, byKey.get(key).bone)
              if (!previous || distance < previous.distance || (distance === previous.distance &&
                  window.end - window.start > previous.end - previous.start)) {
                byOwner.set(p.key, { ...source, animation, parent: p.key, distance, ...window })
                options.set(key, byOwner)
              }
            }
          }
        }
        for (const target of missing) {
          if (variant === 'v1') baseKeys.add(target.key)
          const byOwner = options.get(target.key)
          const candidates = [...(byOwner?.values() ?? [])].sort((a, b) =>
            a.distance - b.distance || (b.end - b.start) - (a.end - a.start) || a.parent.localeCompare(b.parent))
          if (!candidates.length) {
            if (variant === 'v1') report.pending.push({
              key: target.key, group: g.id, tool: tool.id, reason: 'not-observed',
            })
            continue
          }
          // A pose can be useful even when more than one action exposes the point.
          // Do not turn an ambiguous visual match into a claimed parent-child edge.
          const visualOnly = candidates.length > 1 &&
            !(candidates[0].distance <= 2 && candidates[0].distance < candidates[1].distance)
          if (visualOnly && variant === 'v1') report.visualOnly++
          const { distance: _distance, ...sample } = candidates[0]
          const round = n => Number(n.toFixed(3))
          const entry = (result[target.key] ??= {})
          entry[variant] = {
            ...sample, ...(visualOnly ? { visualOnly } : {}), start: round(sample.start), end: round(sample.end),
            time: round((sample.start + sample.end) / 2),
          }
        }
      }
      report.sampled += [...baseKeys].filter(key => result[key]?.v1).length
      report.unresolved += [...baseKeys].filter(key => !result[key]?.v1).length
    }
  }
  return { result, report }
}

const files = fs.readdirSync(datingRoot)
  .filter(name => /^illust_dating\d+\.json$/.test(name))
  .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
for (const file of files) {
  const { schemaVersion, sceneId, scene } = JSON.parse(fs.readFileSync(path.join(datingRoot, file), 'utf8'))
  assert.equal(schemaVersion, 1)
  assert.equal(sceneId, file.slice(0, -5))
  if (sceneId === 'illust_dating24') continue // Keep its hand-calibrated map authoritative.
  const { result, report } = scan(scene)
  if (Object.keys(result).length) configurations[sceneId] = result
  audit[sceneId] = report
  const { pending: _pending, ...counts } = report
  console.log(sceneId, JSON.stringify(counts))
}
if (process.argv[4]) fs.writeFileSync(path.resolve(process.argv[4]), JSON.stringify(audit, null, 2) + '\n')
fs.writeFileSync(output, JSON.stringify(configurations, null, 2) + '\n')
