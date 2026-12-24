import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import { cpus } from 'node:os'
import { build } from 'esbuild'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const out = 'artifacts/bench'
await mkdir(out, { recursive: true })
const gallery = await readFile('public/temple.webp')
const html =
  '<!doctype html><meta charset=utf-8><link rel="icon" href="data:,"><style>body{margin:0}canvas{width:100vw;height:100vh}</style><canvas></canvas>'
const local = createServer((req, res) => {
  const image = req.url === '/temple.webp'
  res.writeHead(200, {
    'Content-Type': image ? 'image/webp' : 'text/html',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp',
  })
  res.end(image ? gallery : html)
})
await new Promise((done) => local.listen(0, '127.0.0.1', done))
const script = await build({
  stdin: {
    contents: `
  import {Scene} from './packages/renderer/scene'
  import {scenarios,runCase,createLoad,stats} from './scripts/load'
  import {measureOpponents} from './scripts/enemy-load'
  window.measureOpponents=measureOpponents
  const scene=new Scene(document.querySelector('canvas'))
  const next=()=>new Promise(done=>requestAnimationFrame(done))
  window.dataCases=scenarios
  window.cpu=()=>scenarios.map(s=>runCase(s))
  window.probe=async function(index,n){
    const info=index<0?{name:'1 × 3',players:1,targets:3,shots:0}:scenarios[index]
    await scene.image.decode()
    const {world,tick}=createLoad(info,true)
    const sim=[],paint=[],total=[],gaps=[],slow=[]
    let prev=0
    for(let f=-18;f<n;f++){
      const now=await next()
      const t=performance.now()
      tick()
      const r=performance.now()
      scene.render(world,{game:true,sound:false})
      const end=performance.now()
      if(f>=0){
        sim.push(r-t);paint.push(end-r);total.push(end-t);gaps.push(now-prev)
        if(now-prev>25)slow.push({worldTick:world.time,interval:now-prev,cpu:end-t,bullets:world.bullets.length,effects:world.effects.length})
      }
      prev=now
    }
    return {name:info.name,frames:n,hits:world.stats.hits,damage:world.stats.damage,peak:world.stats.peakProjectiles,
      warnings:world.stats.warnings,width:scene.canvas.width,height:scene.canvas.height,
      sim:stats(sim),commands:stats(paint),combined:stats(total),raf:stats(gaps),over25ms:slow.length,slow}
  }`,
    resolveDir: process.cwd(),
  },
  write: false,
  bundle: true,
  minify: true,
  charset: 'utf8',
})
const browser = await chromium.launch({ channel: process.env.PW_BROWSER || 'chrome', headless: true })
const data = {
  browser: browser.version(),
  cpu: cpus()[0].model,
  logicalCores: cpus().length,
  isolated: false,
  cases: [],
  render: [],
}
try {
  for (const [width, height, dpr] of [
    [1366, 768, 1],
    [390, 844, 2],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr })
    page.on('pageerror', (e) => console.error(e.message))
    await page.goto('http://127.0.0.1:' + local.address().port)
    await page.addScriptTag({ content: script.outputFiles[0].text })
    data.isolated = await page.evaluate(() => crossOriginIsolated)
    if (width === 1366) {
      data.cases = await page.evaluate(() => window.cpu())
      console.table(data.cases)
    }
    for (const index of width === 1366 ? [-1, 1, 2, 3, 4, 5, 6] : [-1, 1]) {
      const result = await page.evaluate(async (i) => window.probe(i, i === -1 ? 222 : 99), index)
      data.render.push(result)
      console.log(
        width,
        result.name,
        'p95 JS ' +
          result.combined.p95 +
          ' ms, frame interval ' +
          result.raf.p95 +
          ' ms, >25ms ' +
          result.over25ms +
          '/' +
          result.frames,
      )
      assert.equal(result.warnings, 0)
      if (index === 2 || index === 5 || index === 6)
        await page.screenshot({ path: out + '/pressure-' + index + '.png' })
    }
    if (width === 1366) {
      data.opponents = await page.evaluate(() => window.measureOpponents())
      console.table(data.opponents)
    }
    await page.close()
  }
  await writeFile(out + '/chrome.json', JSON.stringify(data, null, 2) + '\n')
} finally {
  await browser.close()
  local.close()
}
