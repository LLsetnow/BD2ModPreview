import assert from 'node:assert/strict'
import test from 'node:test'
import {
  PreviewPointerController,
  RIGHT_LONG_PRESS_MS,
} from '../src/utils/previewPointerControls.ts'

function createHarness(options = {}) {
  let datingEnabled = options.datingEnabled ?? true
  let sequenceActive = options.sequenceActive ?? false
  let nextTimerId = 1
  const timers = new Map()
  const calls = {
    interactionDown: 0,
    interactionMove: 0,
    interactionUp: 0,
    interactionStarted: 0,
    standingClicks: 0,
    pans: [],
    captures: [],
    releases: [],
    cursorChanges: [],
  }

  const controller = new PreviewPointerController({
    isDatingEnabled: () => datingEnabled,
    isSequenceActive: () => sequenceActive,
    tryInteractionPointerDown: (event) => {
      calls.interactionDown++
      return options.onInteractionDown ? options.onInteractionDown(event) : false
    },
    tryInteractionPointerMove: (event) => {
      calls.interactionMove++
      return options.onInteractionMove ? options.onInteractionMove(event) : false
    },
    tryInteractionPointerUp: (event) => {
      calls.interactionUp++
      return options.onInteractionUp ? options.onInteractionUp(event) : false
    },
    onInteractionStarted: () => {
      calls.interactionStarted++
    },
    hitTestStanding: () => options.standingHit ?? false,
    onStandingClick: () => {
      calls.standingClicks++
    },
    onPan: (dx, dy) => {
      calls.pans.push([dx, dy])
    },
    capturePointer: (id) => calls.captures.push(id),
    releasePointer: (id) => calls.releases.push(id),
    setPanningCursor: (panning) => calls.cursorChanges.push(panning),
    setTimeoutFn: (fn, ms) => {
      const id = nextTimerId++
      timers.set(id, { fn, ms })
      return id
    },
    clearTimeoutFn: (id) => {
      timers.delete(id)
    },
  })

  return {
    controller,
    calls,
    timers,
    setDatingEnabled: (value) => {
      datingEnabled = value
    },
    setSequenceActive: (value) => {
      sequenceActive = value
    },
    fireAllTimers: () => {
      for (const [id, entry] of [...timers]) {
        timers.delete(id)
        entry.fn()
      }
    },
    fireTimerMatching: (delayMs) => {
      for (const [id, entry] of [...timers]) {
        if (entry.ms === delayMs) {
          timers.delete(id)
          entry.fn()
        }
      }
    },
  }
}

const pt = (button, clientX, clientY, pointerId = 1) => ({
  pointerId,
  button,
  clientX,
  clientY,
})

test('dating mode: left click/drag never pans camera even when missing interaction points', () => {
  const { controller, calls } = createHarness({ datingEnabled: true })

  assert.equal(controller.pointerDown(pt(0, 100, 100)), false)
  assert.equal(calls.interactionDown, 1)
  assert.deepEqual(calls.captures, [])

  assert.equal(controller.pointerMove(pt(0, 160, 140)), false)
  assert.deepEqual(calls.pans, [])
  assert.equal(controller.panning, false)

  assert.equal(controller.pointerUp(pt(0, 160, 140)), false)
  assert.deepEqual(calls.pans, [])
})

test('dating mode: left click/drag on a dating point triggers interaction and does not pan', () => {
  const { controller, calls } = createHarness({
    datingEnabled: true,
    onInteractionDown: (e) => e.button === 0,
    onInteractionMove: () => true,
    onInteractionUp: () => true,
  })

  assert.equal(controller.pointerDown(pt(0, 50, 50)), true)
  assert.equal(calls.interactionStarted, 1)
  assert.equal(controller.pointerMove(pt(0, 120, 90)), false)
  assert.deepEqual(calls.pans, [])
  assert.equal(controller.pointerUp(pt(0, 120, 90)), true)
})

test('dating mode: single right click opens context menu and does not pan', () => {
  const { controller, calls } = createHarness({ datingEnabled: true })

  assert.equal(controller.pointerDown(pt(2, 100, 100)), true)
  assert.deepEqual(calls.captures, [1])

  // Minor jitter within threshold (<= 6px) still counts as a click
  assert.equal(controller.pointerMove(pt(2, 103, 102)), false)
  assert.deepEqual(calls.pans, [])
  assert.equal(controller.panning, false)

  assert.equal(controller.pointerUp(pt(2, 103, 102)), true)
  assert.deepEqual(calls.releases, [1])
  assert.equal(controller.shouldSuppressContextMenu(), false)
})

test('dating mode: right-button drag pans camera immediately and suppresses context menu', () => {
  const { controller, calls, fireAllTimers } = createHarness({ datingEnabled: true })

  assert.equal(controller.pointerDown(pt(2, 100, 100)), true)
  // Crosses 6px threshold immediately -> starts panning without waiting for timer
  assert.equal(controller.pointerMove(pt(2, 115, 108)), true)
  assert.equal(controller.panning, true)
  assert.deepEqual(calls.pans, [[15, 8]])
  assert.equal(calls.cursorChanges.at(-1), true)

  assert.equal(controller.pointerMove(pt(2, 125, 110)), true)
  assert.deepEqual(calls.pans, [
    [15, 8],
    [10, 2],
  ])

  assert.equal(controller.pointerUp(pt(2, 125, 110)), true)
  assert.equal(controller.panning, false)
  assert.equal(calls.cursorChanges.at(-1), false)
  // Context menu must be suppressed once after panning
  assert.equal(controller.shouldSuppressContextMenu(), true)
  // Next single right click works normally
  assert.equal(controller.shouldSuppressContextMenu(), false)

  // Fallback timer cleanup does not interfere with future clicks
  fireAllTimers()
  assert.equal(controller.pointerDown(pt(2, 200, 200)), true)
  assert.equal(controller.pointerUp(pt(2, 200, 200)), true)
  assert.equal(controller.shouldSuppressContextMenu(), false)
})

test('dating mode: holding right button past long-press threshold enters pan mode and suppresses menu', () => {
  const { controller, calls, fireTimerMatching } = createHarness({ datingEnabled: true })

  assert.equal(controller.pointerDown(pt(2, 100, 100)), true)
  fireTimerMatching(RIGHT_LONG_PRESS_MS)
  assert.equal(controller.panning, true)
  assert.equal(calls.cursorChanges.at(-1), true)

  // Release without moving -> still treated as long press, not single click
  assert.equal(controller.pointerUp(pt(2, 100, 100)), true)
  assert.equal(controller.panning, false)
  assert.equal(controller.shouldSuppressContextMenu(), true)
})

test('dating mode: middle button still pans camera', () => {
  const { controller, calls } = createHarness({ datingEnabled: true })

  assert.equal(controller.pointerDown(pt(1, 50, 50)), true)
  assert.equal(controller.pointerMove(pt(1, 70, 60)), true)
  assert.deepEqual(calls.pans, [[20, 10]])
  assert.equal(controller.pointerUp(pt(1, 70, 60)), true)
})

test('non-dating mode: left button pans camera and triggers standing click, right button is ignored', () => {
  const { controller, calls } = createHarness({
    datingEnabled: false,
    standingHit: true,
  })

  // Right button is not captured in non-dating mode
  assert.equal(controller.pointerDown(pt(2, 100, 100)), false)
  assert.equal(controller.shouldSuppressContextMenu(), false)

  // Left click without move triggers standing click
  assert.equal(controller.pointerDown(pt(0, 100, 100)), true)
  assert.equal(controller.pointerUp(pt(0, 102, 101)), true)
  assert.equal(calls.standingClicks, 1)
  assert.deepEqual(calls.pans, [])

  // Left drag pans camera without standing click
  assert.equal(controller.pointerDown(pt(0, 100, 100)), true)
  assert.equal(controller.pointerMove(pt(0, 120, 115)), true)
  assert.deepEqual(calls.pans, [[20, 15]])
  assert.equal(controller.pointerUp(pt(0, 120, 115)), true)
  assert.equal(calls.standingClicks, 1)
})

test('canceling or losing pointer capture during right-drag suppresses menu and resets cursor', () => {
  const { controller, calls, fireAllTimers } = createHarness({ datingEnabled: true })

  assert.equal(controller.pointerDown(pt(2, 100, 100)), true)
  assert.equal(controller.pointerMove(pt(2, 130, 100)), true)
  controller.cancel(1)
  assert.equal(controller.panning, false)
  assert.equal(calls.cursorChanges.at(-1), false)
  assert.equal(controller.shouldSuppressContextMenu(), true)
  fireAllTimers()
})
