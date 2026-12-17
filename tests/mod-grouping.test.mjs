import assert from 'node:assert/strict'
import test from 'node:test'
import {
  areSpineSourcesEqual,
  buildDatingUrlParts,
  findModsForSourcePaths,
  getDatingSkeletonList,
  getSourceFolderPaths,
  groupFolderPathsForPreview,
  parseDatingSkeletonStem,
} from '../src/utils/modGrouping.ts'

test('groups paired folders matching BD2MM modGroup metadata in partIndex order', async () => {
  const pathA = 'F:\\Neowiz\\mods\\Luvencia卢班希亚逾矩圣诞 心契之约Part A'
  const pathB = 'F:\\Neowiz\\mods\\Luvencia卢班希亚逾矩圣诞 心契之约Part B'
  const other = 'F:\\Neowiz\\mods\\OtherMod'
  const managerMods = [
    {
      name: 'mods/LuvenciaPartB',
      path: pathB,
      enabled: true,
      errors: [],
      modType: 'Dating',
      modGroup: {
        id: 'dating:23:group-1',
        name: 'Luvencia卢班希亚逾矩圣诞 心契之约',
        partIndex: 2,
        partCount: 2,
        partLabel: 'Part B',
      },
    },
    {
      name: 'mods/LuvenciaPartA',
      path: pathA,
      enabled: true,
      errors: [],
      modType: 'Dating',
      modGroup: {
        id: 'dating:23:group-1',
        name: 'Luvencia卢班希亚逾矩圣诞 心契之约',
        partIndex: 1,
        partCount: 2,
        partLabel: 'Part A',
      },
    },
  ]

  const grouped = await groupFolderPathsForPreview([pathB, other, pathA], managerMods)
  assert.equal(grouped.length, 2)
  assert.deepEqual(grouped[0], {
    title: 'Luvencia卢班希亚逾矩圣诞 心契之约',
    paths: [pathA, pathB],
    source: { type: 'folder', path: pathA, paths: [pathA, pathB] },
  })
  assert.deepEqual(grouped[1], {
    title: 'OtherMod',
    paths: [other],
    source: { type: 'folder', path: other },
  })
})

test('standalone fallback pairs complementary dating skeletons without colliding across authors', async () => {
  const a1 = 'F:\\Neowiz\\mods\\AuthorOne\\Luvencia卢班希亚逾矩圣诞 心契之约Part A'
  const b1 = 'F:\\Neowiz\\mods\\AuthorOne\\Luvencia卢班希亚逾矩圣诞 心契之约Part B'
  const a2 = 'F:\\Neowiz\\mods\\AuthorTwo\\Christmas_Part A'
  const b2 = 'F:\\Neowiz\\mods\\AuthorTwo\\Christmas_Part B'
  const standaloneC = 'F:\\Neowiz\\mods\\CensoredVariant'

  const skeletons = new Map([
    [a1, { skeletonFilename: 'illust_dating23_1.skel' }],
    [b1, { skeletonFilename: 'illust_dating23_2.skel' }],
    [a2, { skeletonFilename: 'illust_dating23_1.skel' }],
    [b2, { skeletonFilename: 'illust_dating23_2.skel' }],
    [standaloneC, { skeletonFilename: 'illust_dating16_c.skel' }],
  ])

  const grouped = await groupFolderPathsForPreview(
    [b1, a2, standaloneC, a1, b2],
    [],
    async path => skeletons.get(path) ?? null,
  )

  assert.equal(grouped.length, 3)
  assert.deepEqual(grouped[0].paths, [a1, b1])
  assert.deepEqual(grouped[1].paths, [a2, b2])
  assert.deepEqual(grouped[2].paths, [standaloneC])
})

test('standalone fallback refuses ambiguous duplicate part numbers', async () => {
  const a1 = 'F:\\Mods\\First'
  const a2 = 'F:\\Mods\\Second'
  const b1 = 'F:\\Mods\\Third'
  const b2 = 'F:\\Mods\\Fourth'

  const skeletons = new Map([
    [a1, { skeletonFilename: 'illust_dating23_1.skel' }],
    [a2, { skeletonFilename: 'illust_dating23_1.skel' }],
    [b1, { skeletonFilename: 'illust_dating23_2.skel' }],
    [b2, { skeletonFilename: 'illust_dating23_2.skel' }],
  ])

  const grouped = await groupFolderPathsForPreview(
    [a1, b1, a2, b2],
    [],
    async path => skeletons.get(path) ?? null,
  )

  assert.equal(grouped.length, 4)
})

test('findModsForSourcePaths matches Windows paths case-insensitively and preserves order', () => {
  const mods = [
    { name: 'b', path: 'F:/Neowiz/Mods/Part B/', enabled: false, errors: [] },
    { name: 'a', path: 'F:\\Neowiz\\Mods\\Part A', enabled: true, errors: [] },
  ]
  const matched = findModsForSourcePaths(
    ['f:\\neowiz\\mods\\part a\\', 'F:\\Neowiz\\Mods\\Part B'],
    mods,
  )
  assert.deepEqual(matched.map(mod => mod.name), ['a', 'b'])
})

test('getDatingSkeletonList and buildDatingUrlParts emit ordered multi-part official skeletons only for numbered parts', () => {
  const catalog = {
    illust_dating23: ['illust_dating23_2', 'illust_dating23_1'],
    illust_dating16: ['illust_dating16', 'illust_dating16_c'],
  }

  const parts23 = getDatingSkeletonList(23, catalog)
  assert.deepEqual(parts23, ['illust_dating23_1', 'illust_dating23_2'])
  assert.deepEqual(getDatingSkeletonList(16, catalog), ['illust_dating16'])
  assert.equal(parseDatingSkeletonStem('sub/illust_dating16_c.skel'), null)

  const urls = buildDatingUrlParts(parts23, 'illust/illust_dating', 'https://cdn', 'https://gh')
  assert.equal(urls.length, 2)
  assert.equal(urls[0].skeletonUrl, 'https://cdn/illust/illust_dating/illust_dating23_1/illust_dating23_1.skel')
  assert.equal(urls[1].label, 'Part 2')
})

test('areSpineSourcesEqual distinguishes single-folder and multi-folder history entries', () => {
  const single = { type: 'folder', path: 'F:\\Mods\\Part A' }
  const multi = { type: 'folder', path: 'F:\\Mods\\Part A', paths: ['F:\\Mods\\Part A', 'F:\\Mods\\Part B'] }
  assert.equal(areSpineSourcesEqual(single, multi), false)
  assert.equal(areSpineSourcesEqual(multi, {
    type: 'folder',
    path: 'f:/mods/part a/',
    paths: ['f:/mods/part a', 'F:\\Mods\\Part B'],
  }), true)
  assert.deepEqual(getSourceFolderPaths(multi), ['F:\\Mods\\Part A', 'F:\\Mods\\Part B'])
})
