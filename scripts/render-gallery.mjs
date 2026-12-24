import { build } from 'esbuild'
import { chromium } from 'playwright'
import { mkdir, readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { resolve } from 'node:path'
const out = resolve('artifacts/gallery')
await mkdir(out, { recursive: true })
const script = (
  await build({
    stdin: {
      contents: `
  import {Preview} from './packages/runtime'
  import {skills} from './content'
  import {Scene} from './packages/renderer/scene'
  const scene = new Scene(document.querySelector('canvas'))
  window.skillCount = skills.length
  window.paint=(i,debug=false,frame=-1)=>{
    const s=skills[i]
    const p=new Preview(s).seek(frame<0?s.demo.frame:frame)
    scene.render(p.world,{boxes:debug,selected:'cut',handles:true})
    return s.id
  }
  window.scene=scene`,
      resolveDir: process.cwd(),
    },
    bundle: true,
    write: false,
  })
).outputFiles[0].text
const browser = await chromium.launch({ channel: process.env.PW_BROWSER || 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 936, height: 428 } })
  const uri = 'data:image/webp;base64,' + (await readFile('public/temple.webp')).toString('base64')
  await page.evaluate((uri) => (globalThis.__battleAssets = { 'temple.webp': uri }), uri)
  await page.setContent('<style>body{margin:0}canvas{width:100vw;height:100vh}</style><canvas></canvas>')
  page.on('pageerror', console.error)
  await page.addScriptTag({ content: script })
  await page.evaluate(() => scene.image.decode())
  const count = await page.evaluate(() => window.skillCount)
  // Give the first and last skills a 2x2 cell when that fills the grid.
  const featured = count >= 14 && (count + 6) % 5 === 0 ? 2 : count >= 5 && count % 4 === 1 ? 1 : 0
  const columns = featured === 2 ? 5 : featured ? 4 : 3
  const rows = Math.ceil((count + 3 * featured) / columns)
  const corners = new Map()
  const taken = new Set()
  function feature(i, cell) {
    corners.set(i, cell)
    for (const dx of [0, 1]) for (const dy of [0, columns]) taken.add(cell + dx + dy)
  }
  if (featured) feature(0, 0)
  if (featured === 2) feature(count - 1, (rows - 1) * columns - 2)
  let free = 0
  const composite = []
  for (let i = 0; i < count; i++) {
    const id = await page.evaluate((i) => paint(i, i === 0), i)
    const img = await page.screenshot({ path: out + '/' + id + '.png' })
    while (taken.has(free)) free++
    const cell = corners.get(i) ?? free++
    composite.push({
      input: corners.has(i) ? img : await sharp(img).resize(468).png().toBuffer(),
      left: 468 * (cell % columns),
      top: 214 * Math.floor(cell / columns),
    })
  }
  await sharp({ create: { width: 468 * columns, height: 214 * rows, channels: 3, background: '#111722' } })
    .composite(composite)
    .png()
    .toFile(out + '/all.png')
} finally {
  await browser.close()
}
