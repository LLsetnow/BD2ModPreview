import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'

// Exercise the actual closure with a synthetic Spine player and no game assets.
const source = fs.readFileSync(new URL('../src/composables/useDatingInteractions.ts', import.meta.url), 'utf8')
const select = source.match(/\tfunction selectTool\(value: number\) \{[\s\S]*?(?=\n\tfunction addScore)/)?.[0].replace('value: number', 'value')
assert.ok(select)
const simulate = new Function('target', 'busy', 'holdLoop', `${select}
  const calls = []
  const originalReaction = { trackTime: 2.25 }
  const reaction = originalReaction
  const hidden = new Map([['next', 10]])
  const clicks = new Map([['first', 2]])
  const dragPositions = new Map([['bone', { x: 4, y: 5 }]])
  const gauge = { value: 42 }, generation = 7
  const tools = { value: [{ id: 0 }, { id: 1 }] }, tool = { value: 0 }
  let hold = holdLoop ? { loopStarted: true } : null, drag = {}, markerPress = {}, pointer = {}
  let switching = busy === 'switching', transition = busy === 'transition' ? {} : null
  const markers = { value: ['marker'] }, visibleMapKeys = { value: new Set(['first']) }, ripples = new Map([['first', []]])
  const activeMapKey = { value: 'first' }, sceneHoveredKey = { value: 'first' }, hoveredMapKey = { value: 'first' }, mapTimeline = { value: {} }
  const player = { canvas: { style: { cursor: 'pointer' } }, skeleton: {}, animationState: { apply() { calls.push('apply') } } }
  function cancelHold(release, stopAudio) { calls.push(['cancelHold', release, stopAudio]); hold = null }
  function cancelDrag() { calls.push('cancelDrag'); drag = null }
  function applyTool() { calls.push('skin') }
  function updateSpinePose() { calls.push('pose') }
  function update() { calls.push('update') }
  function reset() { throw new Error('tool switch must not call scene reset') }
  selectTool(target)
  return { tool: tool.value, calls, sameReaction: reaction === originalReaction, time: reaction.trackTime, hidden: hidden.size, clicks: clicks.size, savedDrag: dragPositions.size, gauge: gauge.value, generation, hasHold: !!hold, hasDrag: !!drag }
`)

test('changing tool preserves action progress and cancels only transient input', () => {
  const result = simulate(1, '', false)
  assert.deepEqual(result, { tool: 1, calls: [['cancelHold', true, false], 'cancelDrag', 'skin', 'apply', 'pose', 'update'], sameReaction: true, time: 2.25, hidden: 1, clicks: 1, savedDrag: 1, gauge: 42, generation: 7, hasHold: false, hasDrag: false })
})
test('a held loop is cancelled safely without clearing the reaction', () => {
  const result = simulate(1, '', true)
  assert.deepEqual(result.calls[0], ['cancelHold', true, true])
  assert.equal(result.sameReaction, true)
})
test('current, invalid and transition-time tool selections are no-ops', () => {
  for (const [target, busy] of [[0, ''], [99, ''], [1, 'switching'], [1, 'transition']]) {
    const result = simulate(target, busy, false)
    assert.equal(result.tool, 0)
    assert.deepEqual(result.calls, [])
  }
})
