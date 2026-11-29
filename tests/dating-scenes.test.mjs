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
