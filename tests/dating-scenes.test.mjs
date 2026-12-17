import assert from 'node:assert/strict'
import test from 'node:test'
import { loadDatingScene } from '../src/utils/datingScenes.ts'

const id = 'illust_dating7'
const url = 'http://bd2library.localhost/audio/dating/' + id + '.json'
const scene = { skeleton: id, groups: [{ id: 1 }], points: [] }
const envelope = { schemaVersion: 1, sceneId: id, scene }

test('dating scenes load without device credentials or a license cache', async t => {
  const signal = new AbortController().signal
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(envelope))

  assert.deepEqual(await loadDatingScene(url, id, signal), scene)
  assert.deepEqual(fetch.mock.calls[0].arguments, [url, { signal }])
})

test('an existing asset library can still use previously exported scene files', async () => {
  const exported = { ...envelope, expiresAtMs: 1 }
  const dataUrl = 'data:application/json,' + encodeURIComponent(JSON.stringify(exported))

  assert.deepEqual(await loadDatingScene(dataUrl, id, new AbortController().signal), scene)
})

test('missing scenes stay unavailable and mismatched scene data is rejected', async t => {
  const signal = new AbortController().signal
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }))

  assert.equal(await loadDatingScene(url, id, signal), null)
  fetch.mock.mockImplementation(async () => Response.json({ ...envelope, sceneId: 'illust_dating8' }))
  await assert.rejects(loadDatingScene(url, id, signal), /Invalid dating scene configuration/)
})

test('Dating24 restores the original hold while preserving the tap', async t => {
  const sceneId = 'illust_dating24'
  const point = { bone: 'point3_2_touch', animations: ['mix3_2_1'], hold: { mode: 0, time: 0, loop: [], success: [], fail: [] } }
  const nextPoint = { bone: 'point3_3_touch', motions: ['motion3_3'] }
  const fixture = { schemaVersion: 1, sceneId, scene: { groups: [{ id: 3 }, { id: 4 }], points: [point, nextPoint] } }
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(fixture))
  const signal = new AbortController().signal

  const loaded = await loadDatingScene(url, sceneId, signal)
  assert.deepEqual(loaded.points[0].hold, { mode: 1, time: 1, loop: [], success: ['mix3_2_1_long'], fail: [] })
  assert.deepEqual(loaded.points[0].animations, point.animations)
  assert.deepEqual(loaded.points[1], nextPoint)

  const exportedHold = { ...point.hold, mode: 1, time: 1.5, success: ['mix3_2_1_long'] }
  const corrected = { ...fixture, scene: { ...fixture.scene, points: [{ ...point, hold: exportedHold }, nextPoint] } }
  fetch.mock.mockImplementation(async () => Response.json(corrected))
  assert.deepEqual((await loadDatingScene(url, sceneId, signal)).points[0].hold, exportedHold)
})
