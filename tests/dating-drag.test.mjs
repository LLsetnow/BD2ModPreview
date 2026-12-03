import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveDragRadius, resolvePointTrigger } from '../src/utils/datingDrag.ts'

test('resolveDragRadius keeps Spine-scaled radii unchanged', () => {
  const scene = {
    points: [
      { radius: 90 },
      { radius: 1350 },
    ],
  }
  assert.equal(resolveDragRadius({ radius: 90 }, scene), 90)
  assert.equal(resolveDragRadius({ radius: 1350 }, scene), 1350)
  assert.equal(resolveDragRadius({ radius: 0 }, scene), 0)
})

test('resolveDragRadius scales unscaled Unity radii (e.g. illust_dating23)', () => {
  const scene = {
    points: [
      { radius: 1, sourceActionType: 0 },
      { radius: 15, sourceActionType: 1 },
    ],
  }
  assert.equal(resolveDragRadius(scene.points[0], scene), 90)
  assert.equal(resolveDragRadius(scene.points[1], scene), 1350)
  assert.equal(resolveDragRadius({ radius: 15 }), 1350)
})

test('resolveDragRadius does not double-scale if scene already uses Spine-scaled radii', () => {
  const scene = {
    points: [
      { radius: 1350, sourceActionType: 1 },
      { radius: 90, sourceActionType: 0 },
    ],
  }
  assert.equal(resolveDragRadius(scene.points[0], scene), 1350)
  assert.equal(resolveDragRadius(scene.points[1], scene), 90)
})

test('resolvePointTrigger resolves group transitions and same-group motions when nextGroup is 0', () => {
  const groups = [
    { id: 1, animation: 'idle1' },
    { id: 2, animation: 'idle2' },
  ]

  assert.deepEqual(
    resolvePointTrigger({ nextGroup: 2, motions: ['motion1_18'] }, 0, groups),
    { type: 'group', group: groups[1], motion: 'motion1_18' },
  )

  assert.deepEqual(
    resolvePointTrigger({ nextGroup: 0, motions: ['motion1_3'] }, 0, groups),
    { type: 'motion', motion: 'motion1_3' },
  )

  assert.equal(
    resolvePointTrigger({ nextGroup: 0, motions: [] }, 0, groups),
    null,
  )
})
