import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import {
  datingMapLocation,
  datingMapNode,
  datingMapRows,
  datingMapTag,
  datingMapTiming,
} from '../src/utils/dating24Map.ts'
import { resolveDatingAudioCues } from '../src/utils/datingAudio.ts'

const makePoint = (overrides) => ({
  id: 1,
  key: `${overrides.group ?? 1}:${overrides.id ?? 1}`,
  group: 1,
  tool: 0,
  bone: `point${overrides.group ?? 1}_${overrides.id ?? 1}_touch`,
  corners: [],
  drag: false,
  sourceActionType: 0,
  radius: 1,
  clickMax: 0,
  clickReset: 1,
  random: false,
  animations: [],
  nextGroup: 0,
  motions: [],
  collider: [],
  destinations: [],
  zone: null,
  gauge: {
    IsOn: false,
    InteractableMinMaxRange: { x: 0, y: 100 },
    Scores: [],
    LongPressSuccessScore: 0,
    LongPressFailScore: 0,
  },
  hold: { mode: 0, time: 0, loop: [], success: [], fail: [] },
  hidden: { points: [], duration: 5, exclusive: false, reset: false, closeParent: false },
  ...overrides,
})

test('datingMapRows builds hierarchy, filters gyro points, and resolves duplicate tags', () => {
  const gyro = makePoint({ id: 0, group: 4, sourceActionType: 2, bone: 'point4_0_gyro' })
  const p3a = makePoint({ id: 3, group: 4, bone: 'point4_3_touch1', key: '4:3a' })
  const p3b = makePoint({ id: 3, group: 4, bone: 'point4_3_touch2', key: '4:3b' })
  const p21 = makePoint({ id: 21, group: 4, clickMax: 3, animations: ['mix4_21_1', 'mix4_21_2', 'mix4_21_3'] })
  const p22 = makePoint({ id: 22, group: 4, animations: ['mix4_22_1'], hidden: { points: ['4:26'], duration: 5, exclusive: false, reset: false, closeParent: false } })
  const p26 = makePoint({ id: 26, group: 4, motions: ['motion4_26'] })

  assert.equal(datingMapTag(p3a), '3a')
  assert.equal(datingMapNode(p3b), '4:3b')

  const rows = datingMapRows([gyro, p3b, p3a, p26, p22, p21])
  assert.deepEqual(
    rows.map((row) => [datingMapNode(row.point), row.depth, row.kind]),
    [
      ['4:21', 0, 'repeat'],
      ['4:22', 1, 'tap'],
      ['4:26', 2, 'transition'],
      ['4:3a', 0, 'tap'],
      ['4:3b', 0, 'tap'],
    ],
  )
  assert.equal(datingMapLocation(p22, [p21, p22, p26])?.animation, 'mix4_21_3')
  assert.equal(datingMapLocation(p26, [p21, p22, p26])?.time, 1.07)
})

test('datingMapTiming matches base and variant timed animations', () => {
  assert.deepEqual(datingMapTiming('mix3_2_1_long'), { trigger: '3:2', start: 0.34, end: 1.53 })
  assert.deepEqual(datingMapTiming('mix5_23_1_v3'), { trigger: '5:23', start: 12.78, end: 16.8 })
  assert.equal(datingMapTiming('mix4_1_1'), undefined)
})

test('datingMap locale files define labels for every stage 1-5 point', () => {
  const expectedNodes = [
    '1:1', '1:2',
    '2:1',
    '3:1', '3:2', '3:3',
    '4:1', '4:2', '4:3a', '4:3b', '4:4', '4:5', '4:6', '4:7', '4:8',
    '4:9', '4:10', '4:11', '4:12', '4:13', '4:14', '4:15',
    '4:16', '4:17', '4:18', '4:19', '4:20',
    '4:21', '4:22', '4:23', '4:24', '4:25', '4:26',
    '5:1', '5:2', '5:3', '5:4', '5:5', '5:6', '5:7a', '5:7b',
    '5:8', '5:9', '5:10', '5:11', '5:12', '5:13', '5:14',
    '5:15', '5:16', '5:17', '5:18',
    '5:19', '5:20', '5:21', '5:22', '5:23', '5:24',
  ]
  for (const lang of ['zh-CN', 'en-US', 'ja-JP', 'ko-KR']) {
    const json = JSON.parse(fs.readFileSync(new URL(`../src/locales/${lang}.json`, import.meta.url), 'utf8'))
    assert.ok(json.datingMap, `${lang} missing datingMap`)
    for (const node of expectedNodes) {
      const [group, tag] = node.split(':')
      assert.ok(json.datingMap.points?.[group]?.[tag], `${lang} missing point ${node}`)
    }
  }
})

test('resolveDatingAudioCues handles indexed transitions, end clips, and language variants', () => {
  const catalog = {
    points: {
      '2:1': {
        soundFXName: ['event:/SFX/mix2_01_1', 'event:/SFX/motion2_2'],
        soundVoiceName: ['Common/Char/Embarrass1', 'Common/Char/Neutral1'],
      },
      '4:8': {
        soundFXName: ['event:/SFX/mix4_08_1', 'event:/SFX/mix4_08_end'],
        soundVoiceName: ['Common/Char/Neutral1'],
      },
      '3:2': {
        soundFXName: ['event:/SFX/mix3_02_1'],
        soundVoiceName: ['Common/Char/Embarrass1'],
      },
    },
    events: {
      'event:/SFX/motion2_2': { file: 'sfx_motion2_2', loop: false },
      'event:/SFX/mix4_08_end': { file: 'sfx_4_8_end', loop: false },
      'event:/Voices/Common/Char/Neutral1_JP': { file: 'voice_neutral_jp', loop: false },
      'event:/Voices/Common/Char/Neutral1_KR': { file: 'voice_neutral_kr', loop: false },
    },
  }

  assert.deepEqual(
    resolveDatingAudioCues(catalog, { group: 2, id: 1 }, 'motion', 0, 'motion2_2', 'ja-JP'),
    [
      { event: 'event:/Voices/Common/Char/Neutral1_JP', loop: false },
      { event: 'event:/SFX/motion2_2', loop: false },
    ],
  )
  assert.deepEqual(
    resolveDatingAudioCues(catalog, { group: 4, id: 8 }, 'end', 0, 'mix4_8_end_v3', 'ko-KR'),
    [{ event: 'event:/SFX/mix4_08_end', loop: false }],
  )
  assert.deepEqual(
    resolveDatingAudioCues(catalog, { group: 4, id: 8 }, 'end', 0, 'mix4_unknown', 'ko-KR'),
    [],
  )
  assert.deepEqual(
    resolveDatingAudioCues(catalog, { group: 3, id: 2 }, 'loop', 0, '', 'ja-JP'),
    [],
  )
})
