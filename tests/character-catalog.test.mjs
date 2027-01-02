import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { compareCatalogVersions, loadLatestCharacterCatalog } from '../src/utils/characterCatalog.ts'

const bundle = JSON.parse(readFileSync(new URL('../public/data/characters.json', import.meta.url), 'utf8'))
const fixture = (version, id) => ({ version, characters: [{ costume_id: id }], dating: {} })
const id = (value, costume) => value.characters.some(c => c.costume_id === costume)

async function run(read) {
  const values = [], errors = []
  await loadLatestCharacterCatalog(['shared', 'bundled'], read, c => values.push(c), (url, err) => errors.push([url, err]))
  return { last: values.at(-1), values, errors }
}

test('0.0.37 bundle covers both game 2.42.10 costumes', () => {
  assert.equal(bundle.version, '0.0.37')
  assert.ok(id(bundle, '003393'))
  assert.ok(id(bundle, '060707'))
})

test('slow older shared catalog cannot hide the new costumes', async () => {
  const slow = Promise.withResolvers()
  const values = []
  const pending = loadLatestCharacterCatalog(['shared','bundled'], url => url === 'shared' ? slow.promise : Promise.resolve(bundle), c => values.push(c), () => {})
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(values.at(-1), bundle)
  slow.resolve(fixture('0.0.36', 'old'))
  await pending
  assert.deepEqual(values, [bundle])
})

test('newer shared catalog beats bundle regardless of finish order', async () => {
  assert.equal(compareCatalogVersions('0.0.100', '0.0.99'), 1)
  const newer = fixture('0.0.100','new')
  for (const delay of ['shared','bundled']) {
    const slow = Promise.withResolvers()
    const data = { shared: newer, bundled: bundle }
    const pending = run(url => url === delay ? slow.promise : Promise.resolve(data[url]))
    await new Promise(resolve => setImmediate(resolve))
    slow.resolve(data[delay])
    assert.equal((await pending).last, newer)
  }
})

test('shared wins ties; corrupt/unavailable sources fall back safely', async () => {
  const shared = fixture(bundle.version,'verified')
  assert.equal((await run(url => Promise.resolve(url === 'shared' ? shared : bundle))).last, shared)
  for (const broken of [null, fixture('invalid','bad'), {version:'9.0.0',characters:[]}]) {
    const result = await run(url => Promise.resolve(url === 'shared' ? broken : bundle))
    assert.equal(result.last,bundle)
    assert.equal(result.errors.length,1)
  }
  const unavailable = await run(url => url === 'shared' ? Promise.reject(new Error('offline')) : Promise.resolve(bundle))
  assert.equal(unavailable.last,bundle)
  assert.equal(unavailable.errors.length,1)
})
