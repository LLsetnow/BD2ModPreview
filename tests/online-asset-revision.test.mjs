import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { onlineAssetUrl, onlineMetadataCandidates, ONLINE_CDN_PREFIX, ONLINE_RAW_PREFIX, ONLINE_ASSET_REVISION } from '../src/utils/onlineAssetRevision.ts'
import { loadDatingScene } from '../src/utils/datingScenes.ts'
import { getDatingSkeletonList, buildDatingUrlParts } from '../src/utils/modGrouping.ts'
import { spineAssetCandidates, officialSpinePath } from '../src/utils/assetLibraryUrls.ts'
const master = 'https://cdn.jsdelivr.net/gh/LLsetnow/Brown-Dust-2-Asset@master/'
const scenePath = 'audio/dating/illust_dating1.json'
const stage4 = 'spine/illust/illust_dating/illust_dating1_2/illust_dating1_2'

test('online metadata is pinned to an immutable asset revision and never falls back to master', () => {
  assert.match(ONLINE_ASSET_REVISION, /^[0-9a-f]{40}$/)
  for (const rel of ['modpreview.json', 'characters.json', scenePath]) {
    assert.equal(onlineAssetUrl(master + rel), ONLINE_CDN_PREFIX + rel)
    assert.deepEqual(onlineMetadataCandidates(onlineAssetUrl(master + rel)), [ONLINE_CDN_PREFIX + rel, ONLINE_RAW_PREFIX + rel])
  }
  assert.equal(onlineAssetUrl('/local/fixture.json'), '/local/fixture.json')
  assert.equal(onlineAssetUrl(master + 'ui/illust/fixture.png'), master + 'ui/illust/fixture.png')
})

test('base skeleton plus numbered second part is a two-part source, not a single source', () => {
  const catalog = {illust_dating1: ['illust_dating1_2', 'illust_dating1']}
  const parts = getDatingSkeletonList(1, catalog)
  assert.deepEqual(parts, ['illust_dating1','illust_dating1_2'])
  assert.deepEqual(getDatingSkeletonList(16,{illust_dating16:['illust_dating16','illust_dating16_c']}),['illust_dating16'])
  const urls = buildDatingUrlParts(parts,'illust/illust_dating',master+'spine','https://raw.githubusercontent.com/LLsetnow/Brown-Dust-2-Asset/refs/heads/master/spine')
  assert.equal(urls.length,2)
  const part2 = urls[1]
  const pinned = {type:'url',skeletonUrl:onlineAssetUrl(part2.skeletonUrl),atlasUrl:onlineAssetUrl(part2.atlasUrl),skeletonUrlFallback:onlineAssetUrl(part2.skeletonUrlFallback),atlasUrlFallback:onlineAssetUrl(part2.atlasUrlFallback)}
  const pair = spineAssetCandidates(pinned)[0]
  assert.equal(pair.skeletonUrl,ONLINE_CDN_PREFIX+stage4.replace('spine/','spine-4.2/')+'.skel')
  assert.equal(pair.atlasUrl,ONLINE_CDN_PREFIX+stage4.replace('spine/','spine-4.2/')+'.atlas')
  assert.equal(officialSpinePath(pair.skeletonUrl,'http://local/'), stage4.replace('spine/','spine-4.2/')+'.skel')
})

test('dating metadata on a stalled CDN falls back to the same pinned revision', async t => {
  const scene={groups:[{id:1},{id:2},{id:3},{id:4,skeleton:'illust_dating1_2'}],points:[{group:4,id:1}]}
  const fixture={schemaVersion:1,sceneId:'illust_dating1',scene}
  const fetch=t.mock.method(globalThis,'fetch',async url=>url===ONLINE_CDN_PREFIX+scenePath? new Response(null,{status:503}):Response.json(fixture))
  const actual=await loadDatingScene(onlineAssetUrl(master+scenePath),'illust_dating1',new AbortController().signal)
  assert.deepEqual(actual.groups.map(g=>g.id),[1,2,3,4])
  assert.deepEqual(fetch.mock.calls.map(c=>c.arguments[0]),[ONLINE_CDN_PREFIX+scenePath,ONLINE_RAW_PREFIX+scenePath])
})

test('real exported asset metadata has the fourth stage and published catalog references both parts', {skip:!process.env.BD2_ASSET_ROOT}, async t => {
  const root=process.env.BD2_ASSET_ROOT
  const catalog=JSON.parse(fs.readFileSync(path.join(root,'modpreview.json'),'utf8'))
  const envelope=JSON.parse(fs.readFileSync(path.join(root,scenePath),'utf8'))
  assert.equal(catalog.gameVersion,'2.42.10')
  assert.deepEqual(getDatingSkeletonList(1,catalog.datingAssets),['illust_dating1','illust_dating1_2'])
  t.mock.method(globalThis,'fetch',async()=>Response.json(envelope))
  const scene=await loadDatingScene(onlineAssetUrl(master+scenePath),'illust_dating1',new AbortController().signal)
  assert.deepEqual(scene.groups.map(g=>g.id),[1,2,3,4])
  assert.equal(scene.groups[3].skeleton,'illust_dating1_2')
  assert.equal(scene.points.filter(p=>p.group===4).length,29)
})
