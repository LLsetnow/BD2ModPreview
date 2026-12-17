import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { createServer } from 'vite'
import * as spine from '@esotericsoftware/spine-player'

const assetRoot = path.resolve(process.env.BD2_ASSET_ROOT ?? '../Brown-Dust-2-Asset')
const trial = process.env.BD2_QA_TRIAL_SKIP_EMPTY === '1'
const baselineOutput = path.resolve('docs/dating-action-qa')
const output = path.resolve(process.env.BD2_QA_OUTPUT ?? (trial ? path.join(os.tmpdir(), 'bd2-dating-audit-empty-clip-trial') : baselineOutput))
if (trial && output.toLowerCase() === baselineOutput.toLowerCase()) throw Error('An A/B trial must not overwrite the baseline report')
const scenesDir = path.join(assetRoot, 'audio/dating')
const spineDir = path.join(assetRoot, 'spine-4.2/illust/illust_dating')
const cache = new Map()
function loadData(name) {
  if (!/^illust_dating\d+(?:_\d+)?$/.test(name)) throw Error('invalid skeleton name: ' + name)
  if (!cache.has(name)) {
    const file = path.join(spineDir, name, name)
    const atlas = new spine.TextureAtlas(fs.readFileSync(file + '.atlas', 'utf8'))
    cache.set(name, new spine.SkeletonBinary(new spine.AtlasAttachmentLoader(atlas))
      .readSkeletonData(fs.readFileSync(file + '.skel')))
  }
  return cache.get(name)
}
const files = fs.readdirSync(scenesDir).filter(name => /^illust_dating\d+\.json$/.test(name))
  .sort((a,b) => a.localeCompare(b,'en',{numeric:true})).filter(name => !process.argv[2] || name === 'illust_dating'+process.argv[2]+'.json')
if (!files.length) throw Error('no scenes')
const mocks = {
  assetLibrary: `export const useAssetLibraryStore = () => ({activeRoot: 'qa', localUrl: globalThis.__datingQA.sceneUrl})`,
  ui: `import { reactive } from 'vue'; const ui = reactive({ datingAudio: false, standingVoiceLanguage: 'ja-JP', playbackVariant: 'v1' }); export const useUIStore = () => ui;`,
  spineRuntime: `import * as runtime from '@esotericsoftware/spine-player';
    export const updateSpinePose = skeleton => skeleton.updateWorldTransform(runtime.Physics.pose);
    export const loadSpineSkeleton = async url => ({
      runtime, data: globalThis.__datingQA.loadData(new URL(url,'http://qa').pathname.split('/').pop().replace(/\\.skel$/,'')),
      manager: { dispose(){} },
    });`,
}
globalThis.__datingQA = { loadData, sceneUrl(relative) {
  if (!/^audio\/dating\/illust_dating\d+\.json$/.test(relative)) throw Error('unexpected QA resource: '+relative)
  return 'data:application/json;base64,'+fs.readFileSync(path.join(assetRoot,relative)).toString('base64')
}}
const server = await createServer({ configFile:false, optimizeDeps:{noDiscovery:true,include:[]}, server:{ middlewareMode:true, ws:false }, plugins:[{
  name:'qa-io-boundary',
  enforce:'pre',
  resolveId(id) {
    const match = id.match(/(?:^|\/)(assetLibrary|ui|spineRuntime)(?:\.ts)?$/)
    if (match) return '\0dating-qa:'+match[1]
  },
  load(id) { if(id.startsWith('\0dating-qa:')) return mocks[id.slice(11)] },
  transform(code,id) {
    // Optional isolated A/B check. This never changes the application's files.
    if (trial && id.endsWith('/useDatingInteractions.ts')) {
      const from = 'if (!player?.skeleton.data.findAnimation(resolved)) return;';
      if (!code.includes(from)) throw Error('The exact baseline for the isolated A/B experiment changed')
      return code.replace(from, 'if (!resolved || !player?.skeleton.data.findAnimation(resolved)) return;')
    }
  },
}] })
try {
  const { auditScene } = await server.ssrLoadModule('/scripts/dating-action-qa/runner.ts')
  const rows = []
  const stages = []
  for(const file of files) {
    const document = JSON.parse(fs.readFileSync(path.join(scenesDir,file),'utf8'))
    const result = await auditScene(document)
    rows.push(...result.rows); stages.push(...result.stages)
    const summary = Object.groupBy(result.rows, r => r.status)
    console.log(document.sceneId, Object.fromEntries(Object.entries(summary).map(([key,list])=>[key,list.length])))
  }
  if (process.argv[2]) {
    const sampleReport = path.join(process.env.TEMP ?? process.cwd(), 'bd2-dating-action-'+process.argv[2]+(trial?'-trial':'')+'.json')
    fs.writeFileSync(sampleReport, JSON.stringify({rows,stages}, null, 2))
    console.log(sampleReport)
  } else {
    fs.mkdirSync(output,{recursive:true})
    const columns = ['scene','group','tool','id','key','bone','variant','case','status','condition','expected','played','elapsed','resultGroup','issues','staticIssues']
    const stageColumns = ['scene','group','tool','variant','status','expected','played','issues']
    const csv = (values, keys) => '\ufeff'+[keys.join(','), ...values.map(row => keys.map(k => '"'+String(row[k]??'').replaceAll('"','""')+'"').join(','))].join('\r\n')+'\r\n'
    fs.writeFileSync(path.join(output,'points.csv'), csv(rows,columns))
    fs.writeFileSync(path.join(output,'stages.csv'), csv(stages,stageColumns))
    const count = by => Object.fromEntries(Object.entries(Object.groupBy(rows, by)).map(([k,v])=>[k,v.length]))
    const byScene=Object.fromEntries(Object.entries(Object.groupBy(rows,x=>x.scene)).map(([key,subset])=>[key,Object.fromEntries(Object.entries(Object.groupBy(subset,x=>x.status)).map(([k,v])=>[k,v.length]))]))
    const totals = { count:rows.length, distinctPoints:new Set(rows.map(x=>x.scene+':'+x.key)).size, byStatus:count(r=>r.status), byVariant:count(r=>r.variant), byCase:count(r=>r.case), byScene, stages:stages.length, stagesPassed:stages.filter(x=>x.status==='passed').length }
    fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify(totals,null,2)+'\n')
    console.log(JSON.stringify(totals))
  }
} finally {
  await server.close()
  delete globalThis.__datingQA
}
