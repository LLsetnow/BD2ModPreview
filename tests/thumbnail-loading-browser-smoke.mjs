import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createServer } from 'vite'

const edge = process.env.EDGE_PATH ?? path.join(process.env['ProgramFiles(x86)'] ?? '', 'Microsoft/Edge/Application/msedge.exe')
assert.ok(fs.existsSync(edge), 'Set EDGE_PATH to an installed Chromium/Edge binary')
const source = fs.readFileSync('src/components/CharactersList.vue', 'utf8')
assert.match(source, /\.character-card\s*\{\s*aspect-ratio:\s*1\s*\/\s*1;/)
assert.equal((source.match(/<CharacterThumbnail /g) ?? []).length, 2)
const file = '.thumbnail-smoke-' + process.pid
const html = file + '.html'
const script = file + '.ts'
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'bd2-thumbnail-edge-'))
let server
let requests = 0
try {
  fs.writeFileSync(html, '<meta charset=utf-8><style>section{width:160px;aspect-ratio:1/1}</style><section id="card"></section><output id="result">PENDING</output><script type="module" src="/' + script + '"></script>', { flag: 'wx' })
  fs.writeFileSync(script, `
    import { createApp, h, nextTick, ref } from 'vue'
    import { createI18n } from 'vue-i18n'
    import Thumbnail from './src/components/CharacterThumbnail.vue'
    import { thumbnailFallback, thumbnailRetryUrl } from './src/utils/thumbnailLoading'
    import en from './src/locales/en-US.json'
    const result = document.querySelector('#result')!
    const assert = (check: unknown, msg: string) => { if (!check) throw Error(msg) }
    const enabled = ref(false)
    const src = ref(location.origin + '/__thumbnail-test')
    let selected = 0
    const state = () => document.querySelector('[data-thumbnail-state]')?.getAttribute('data-thumbnail-state')
    const waitFor = async (expected: string) => {
      for(let i=0;i<150;i++){ if(state()===expected)return; await new Promise(resolve=>setTimeout(resolve,20)) }
      throw Error('expected '+expected+', got '+state())
    }
    try {
      const cdn = 'https://cdn.jsdelivr.net/gh/LLsetnow/Brown-Dust-2-Asset@master/ui/fixture.png'
      assert(thumbnailFallback(cdn) === 'https://raw.githubusercontent.com/LLsetnow/Brown-Dust-2-Asset/refs/heads/master/ui/fixture.png', 'fallback path')
      assert(!thumbnailFallback('/fixture.png'), 'unknown prefix must not fallback')
      assert(new URL(thumbnailRetryUrl(cdn,1)).searchParams.get('bd2_thumb_retry')==='1', 'retry cache key')
      createApp({render:()=>h('div', {style:'height:100%',onClick:()=>selected++}, [h(Thumbnail,{src:src.value,label:'Fixture',enabled:enabled.value})])})
        .use(createI18n({legacy:false,locale:'en-US',messages:{'en-US':en}})).mount('#card')
      await nextTick()
      assert(state()==='loading', 'placeholder before lazy mount')
      assert(document.querySelector('.thumbnail-frame')!.getBoundingClientRect().height===160,'placeholder reserves height')
      enabled.value=true
      await waitFor('error')
      assert(document.querySelector('.thumbnail-frame')!.getBoundingClientRect().height===160,'failed thumbnail preserves height')
      const retry=document.querySelector<HTMLButtonElement>('.thumbnail-retry')!
      assert(retry && retry.textContent?.includes('Retry'),'retry visible')
      retry.click()
      await waitFor('ready')
      assert(selected===0,'retry must not open character')
      assert(document.querySelector<HTMLImageElement>('.character-image')!.naturalWidth===8,'actual image decoded')
      assert(document.querySelector('.thumbnail-frame')!.getBoundingClientRect().height===160,'success preserves height')
      src.value='';await nextTick();assert(state()==='missing','missing source must not collapse')
      result.textContent='BD2_THUMBNAIL_PASS'
    } catch(error) { result.textContent='BD2_THUMBNAIL_FAIL '+String(error) }
  `, { flag: 'wx' })
  server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false }, plugins: [{name: 'thumbnail-fixture', configureServer(server) {server.middlewares.use((req,res,next)=>{if(!req.url?.startsWith('/__thumbnail-test'))return next();requests++;if(!req.url.includes('bd2_thumb_retry=1')){res.statusCode=404;return res.end('fixture failure')}res.setHeader('Content-Type','image/svg+xml');res.end('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="green"/></svg>')})}}] })
  await server.listen()
  const url = `http://127.0.0.1:${server.httpServer.address().port}/${html}`
  const dom = await new Promise((resolve, reject) => {
    let out = ''
    const browser = spawn(edge, ['--headless=new','--disable-gpu','--disable-extensions','--no-first-run','--disable-background-networking','--dump-dom','--virtual-time-budget=12000','--user-data-dir='+profile,url], {windowsHide:true})
    const deadline=setTimeout(()=>{browser.kill();reject(Error('Edge smoke timeout'))},30000)
    browser.stdout.on('data',chunk=>out+=chunk)
    browser.on('error',error=>{clearTimeout(deadline);reject(error)})
    browser.on('close',()=>{clearTimeout(deadline);resolve(out)})
  })
  assert.equal(dom.match(/<output id="result">(.*?)<\/output>/s)?.[1], 'BD2_THUMBNAIL_PASS')
  assert.equal(requests,2,'one failure and one retry')
  console.log('Browser smoke passed: reserved size, failed state, retry, image decode, no accidental opening, missing source.')
} finally {
  if(server)await server.close()
  for(const f of [html,script])if(fs.existsSync(f))fs.unlinkSync(f)
}
