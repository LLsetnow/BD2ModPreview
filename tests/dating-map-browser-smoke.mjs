import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const edge = process.env.EDGE_PATH ?? path.join(process.env['ProgramFiles(x86)'] ?? '', 'Microsoft/Edge/Application/msedge.exe')
assert.ok(fs.existsSync(edge), 'Set EDGE_PATH to an installed Chromium/Edge binary')
const file = '.dating-map-smoke-' + process.pid
const html = file + '.html'
const script = file + '.ts'
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bd2-map-edge-'))
const nebGroups = process.env.BD2_ASSET_ROOT
  ? JSON.parse(fs.readFileSync(path.join(process.env.BD2_ASSET_ROOT,'audio/dating/illust_dating1.json'),'utf8')).scene.groups.map(({id})=>({id}))
  : [{id:1},{id:2},{id:3},{id:4}]
assert.deepEqual(nebGroups.map(g=>g.id),[1,2,3,4])
let server
try {
  fs.writeFileSync(html, '<meta charset=utf-8><div id="map"></div><output id="result">PENDING</output><script type="module" src="/' + script + '"></script>', { flag: 'wx' })
  fs.writeFileSync(script, `
    import { createApp, h, nextTick, ref } from 'vue'
    import { createI18n } from 'vue-i18n'
    import Panel from './src/components/DatingMapPanel.vue'
    import en from './src/locales/en-US.json'
    import labels from './src/data/dating-map-visual-labels.json'
    const [knownKey,knownWords] = Object.entries(labels.illust_dating1)[0]
    const shared = Object.entries(labels.illust_dating12).filter(([,v]) => v.coincidentLocation)
    const pair=shared.filter(([,v])=>v.coincidentLocation === shared[0][1].coincidentLocation).slice(0,2)
    const result = document.querySelector('#result')
    const assert = (check, message) => { if (!check) throw new Error(message) }
    const selected = ref('')
    const selectedGroup = ref(1)
    const useNamed = ref(false)
    const useShared = ref(false)
    const calls: string[] = []
    const point = { id: 7, group: 1, tool: 0, key: 'a', bone: 'point1_7_touch', corners: [[0,0],[1,0],[1,1]], drag: false, clickMax: 1, motions: [], animations: [], hold: { mode: 0, success: [] }, hidden: { points: [] } }
    try {
      createApp({ render: () => h(Panel, {
        sceneId: useShared.value ? 'illust_dating12' : 'illust_dating1', variant: 'v1', points: useShared.value ? pair.map(([key],index) => ({ ...point, key, id: index+17, group: 2 })) : useNamed.value ? [{ ...point, key: knownKey, id: 17, group: 2 }] : selectedGroup.value === 1 ? [point] : [{ ...point, key: 'b', id: 10, group: 2 }],
        groups: useShared.value ? [{id:1},{id:2}] : ${JSON.stringify(nebGroups)}, activeGroupId: selectedGroup.value, tools: [{ id: 0 }, { id: 9 }], activeTool: 0,
        activeKey: selected.value, hoveredKey: '', visibleKeys: new Set(['a']),
        timeline: null, paused: false, voiceLanguage: 'ja-JP', audioEnabled: true,
        onLocate: (key: string) => { selected.value = key; calls.push('locate:' + key) },
        onHover: (key: string) => calls.push('hover:' + key),
        onSelectGroup: (group: number) => { selectedGroup.value = group; calls.push('group:' + group) },
        onSelectTool: (tool: number) => calls.push('tool:' + tool),
        onLanguage: (value: string) => calls.push('lang:' + value)
      } as any) }).use(createI18n({ legacy: false, locale: 'en-US', messages: { 'en-US': en } })).mount('#map')
      const first = document.querySelector<HTMLButtonElement>('[data-map-node="1:7"]')!
      assert(first.classList.contains('visible') && first.textContent?.includes('Point 7'), 'generic map not rendered')
      first.dispatchEvent(new Event('pointerenter'))
      first.click()
      await nextTick()
      assert(first.getAttribute('aria-current') === 'true', 'selection wiring')
      const group = document.querySelectorAll<HTMLButtonElement>('.map-stages button')[1]!
      group.click()
      await nextTick()
      const second = document.querySelector<HTMLButtonElement>('[data-map-node="2:10"]')!
      second.click()
      await nextTick()
      assert(document.querySelector('.map-hint')?.textContent.includes('no verified jump frame'), 'missing location hint')
      document.querySelectorAll<HTMLButtonElement>('.map-tools button')[1]!.click()
      const language = document.querySelector<HTMLSelectElement>('[data-dating-map] select')!
      language.value = 'ko-KR'
      language.dispatchEvent(new Event('change'))
      assert(calls.join(',').includes('hover:a,locate:a,group:2,locate:b,tool:9,lang:ko-KR'), 'event wiring: ' + calls)
      useNamed.value = true
      await nextTick()
      assert(document.querySelector('[data-map-node="2:17"] .map-name')?.textContent === knownWords['en-US'], 'visual label not rendered')
      useShared.value = true
      await nextTick()
      const aliases = [...document.querySelectorAll<HTMLButtonElement>('[data-shared-location]')]
      assert(aliases.length === 2, 'both co-located actions remain available')
      const sharedName = pair[0][1]['en-US']
      assert(aliases.filter(button=>button.querySelector('.map-name')?.textContent?.trim() === sharedName).length === 1, 'shared physical name should render once')
      assert(aliases[1].querySelector('.map-name')?.textContent?.includes('Another action'), 'same-location clue')
      aliases[1].click()
      assert(calls.at(-1) === 'locate:' + pair[1][0], 'underlying co-located action lost')
      useShared.value = false; useNamed.value = false; await nextTick()
      const stages = document.querySelectorAll<HTMLButtonElement>('.map-stages button')
      assert(stages.length===4, 'real metadata must render all four stage buttons')
      stages[3].click(); await nextTick()
      assert(calls.at(-1)==='group:4' && selectedGroup.value===4, 'fourth stage selection event')
      result.textContent = 'BD2_MAP_BROWSER_PASS'
    } catch (error) { result.textContent = 'BD2_MAP_BROWSER_FAIL ' + error }
  `, { flag: 'wx' })
  server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false } })
  await server.listen()
  const url = `http://127.0.0.1:${server.httpServer.address().port}/${html}`
  const dom = await new Promise((resolve, reject) => {
    let out = ''
    const browser = spawn(edge, ['--headless=new', '--disable-gpu', '--disable-extensions', '--no-first-run', '--disable-background-networking', '--dump-dom', '--virtual-time-budget=12000', '--user-data-dir=' + profile, url], { windowsHide: true })
    const deadline = setTimeout(() => { browser.kill(); reject(new Error('Edge smoke timeout')) }, 30000)
    browser.stdout.on('data', chunk => out += chunk)
    browser.on('error', error => { clearTimeout(deadline); reject(error) })
    browser.on('close', () => { clearTimeout(deadline); resolve(out) })
  })
  const result = dom.match(/<output id="result">(.*?)<\/output>/s)?.[1]
  assert.equal(result, "BD2_MAP_BROWSER_PASS")
  console.log('Browser smoke passed: generic labels, stage switch, hover, selection and language event.')
} finally {
  if (server) await server.close()
  for (const f of [html, script]) if (fs.existsSync(f)) fs.unlinkSync(f)
}
