import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import ts from 'typescript'
import { setTimeout as sleep } from 'node:timers/promises'
import { createLoadDeadline, waitForAssetManager, withAbortDeadline } from '../src/utils/assetLoadDeadline.ts'

test('deadline advances stalled asset exactly once and ignores late success', async () => {
  let advances = 0
  const attempt = createLoadDeadline(10, () => advances++)
  await sleep(30)
  assert.equal(advances, 1)
  assert.equal(attempt.finish(), false)
  assert.equal(attempt.cancel(), false)
})
test('completed and cancelled attempts do not advance fallback', async () => {
  let advances = 0
  const success = createLoadDeadline(10, () => advances++)
  const cancelled = createLoadDeadline(10, () => advances++)
  assert.equal(success.finish(), true)
  assert.equal(cancelled.cancel(), true)
  await sleep(30)
  assert.equal(advances, 0)
})
test('stalled skeleton or body fetch is aborted and reports a bounded error', async () => {
  let signal
  await assert.rejects(withAbortDeadline(s => { signal = s; return new Promise(() => {}) }, 10, 'mock.skel'), /timed out: mock.skel/)
  assert.equal(signal.aborted, true)
})
test('a new source aborts its abandoned request without waiting for timeout', async () => {
  const parent = new AbortController()
  let signal
  const first = withAbortDeadline(s => { signal = s; return new Promise(() => {}) }, 500, 'old', parent.signal)
  parent.abort(new Error('source changed'))
  await assert.rejects(first, /source changed/)
  assert.equal(signal.aborted, true)
  assert.equal(await withAbortDeadline(async () => 'new', 50, 'new'), 'new')
})
test('stalled atlas manager times out and does not keep polling after rejection', async () => {
  let polls = 0
  const manager = { isLoadingComplete() { polls++; return false }, hasErrors: () => false, getErrors: () => ({}) }
  await assert.rejects(waitForAssetManager(manager, 'mock.atlas', 50), /timed out: mock.atlas/)
  const stopped = polls
  await sleep(100)
  assert.equal(polls, stopped)
})
test('completed asset manager resolves, real errors are propagated', async () => {
  await waitForAssetManager({ isLoadingComplete: () => true, hasErrors: () => false, getErrors: () => ({}) }, 'ok', 50)
  const errors = { 'mock.png': 'not found' }
  await assert.rejects(waitForAssetManager({ isLoadingComplete: () => true, hasErrors: () => true, getErrors: () => errors }, 'bad', 50), value => value === errors)
})

// Use the actual candidate and player initialization closures with a synthetic
// player; no network, game content or WebGL context is needed.
const previewSource = fs.readFileSync(new URL('../src/composables/usePreview.ts', import.meta.url), 'utf8')
const candidate = previewSource.match(/\tasync function activateUrlSource\([\s\S]*?(?=\n\tasync function loadSpineFromUrl)/)?.[0]
const initialize = previewSource.match(/\tasync function initializePlayer\([\s\S]*?(?=\n\tfunction trackLoadSteps)/)?.[0]
assert.ok(candidate && initialize)
const runtimeFunctions = ts.transpileModule(candidate + '\n' + initialize, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
const simulatePreview = new Function('createLoadDeadline', 'sleep', 'mode', `
  return (async () => {
    ${runtimeFunctions}
    const calls = [], configs = []
    let loadId = 1, spinePlayer = null, skeletonRead, playerLoadAttempt, cancelPlayerDeadline, releaseSkeletonUrl
    let loadResults = []
    const ATLAS_LOAD_TIMEOUT_MS = 15
    const source = { value: { type: 'url', skeletonUrl: 'first.skel', atlasUrl: 'first.atlas' } }
    const playerContainer = { value: { innerHTML: '', replaceChildren() {} } }
    const preview = { value: { isLoading: true } }, title = { value: 'synthetic' }
    const library = { ready: async () => {}, url: url => url }
    const spineAssetCandidates = () => [ { skeletonUrl: 'first.skel', atlasUrl: 'first.atlas' }, { skeletonUrl: 'second.skel', atlasUrl: 'second.atlas' } ]
    const createPlayerConfig = assets => ({ atlasUrl: assets.atlasFilename })
    const runtime = { SpinePlayer: class {
      constructor(container, config) {
        this.config = config; configs.push(config); calls.push('start:' + config.atlasUrl)
        if (config.atlasUrl === 'first.atlas') {
          if (mode === 'throw') { config.error(this, 'missing atlas'); throw new Error('missing atlas') }
          if (mode === 'all-stall') return
          setTimeout(() => { config.success(this); config.error(this, 'late error') }, 45)
        } else if (mode !== 'all-stall') setTimeout(() => config.success(this), 2)
      }
      dispose() { calls.push('dispose:' + this.config.atlasUrl) }
    }}
    const readSpineSource = async path => ({ runtime, version:'4.2', path })
    const spineSourceUrl = s => ({ url:s.path, release() {} })
    const atlasDataUri = () => ''
    const describeLoadError = e => [e]
    const logMessage = () => {}
    const showError = message => { calls.push('error:' + String(message)); preview.value.isLoading = false }
    const onPlayerSuccess = player => calls.push('success:' + player.config.atlasUrl)
    const addToHistory = () => {}
    const trackLoadSteps = () => {}
    function destroyPlayer() {
      skeletonRead?.abort(); skeletonRead = undefined; playerLoadAttempt = undefined;
      cancelPlayerDeadline?.(); cancelPlayerDeadline = undefined;
      releaseSkeletonUrl?.(); releaseSkeletonUrl = undefined;
      spinePlayer?.dispose(); spinePlayer = null;
    }
    await activateUrlSource(source.value, loadId)
    await sleep(100)
    return { calls, loading: preview.value.isLoading, count: configs.length }
  })()
`)

test('a stalled preview candidate advances to backup exactly once and ignores late callbacks', async () => {
  const result = await simulatePreview(createLoadDeadline, sleep, 'stall')
  assert.deepEqual(result.calls, ['start:first.atlas','dispose:first.atlas','start:second.atlas','success:second.atlas'])
  assert.equal(result.loading, false)
  assert.equal(result.count, 2)
})
test('constructor reporting an error then throwing does not start two fallback players', async () => {
  const result = await simulatePreview(createLoadDeadline, sleep, 'throw')
  assert.deepEqual(result.calls, ['start:first.atlas','start:second.atlas','success:second.atlas'])
  assert.equal(result.loading, false)
})
test('when every source stalls the preview reaches a bounded, readable failure', async () => {
  const result = await simulatePreview(createLoadDeadline, sleep, 'all-stall')
  assert.deepEqual(result.calls, ['start:first.atlas','dispose:first.atlas','start:second.atlas','dispose:second.atlas','error:Asset load timed out: second.atlas'])
  assert.equal(result.loading, false)
})
