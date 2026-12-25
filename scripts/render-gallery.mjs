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
  import {Preview,JOBS,JOB_NAMES} from './packages/runtime'
  import {skills} from './content'
  import kits from './content/jobs.json'
  import {controls,rows} from './apps/playground/loadout.json'
  import {lessons} from './apps/editor/lessons'
  import {hasFollowPress} from './apps/skill-input'
  import {Scene} from './packages/renderer/scene'
  const scene = new Scene(document.querySelector('canvas'))
  const byId = new Map(skills.map(s=>[s.id,s]))
  const keys = [controls.basic,...rows.flatMap(row=>[...row.keys])]
  const columns = JOBS.map(job=>[kits[job].basic,...kits[job].ids])
  window.cards = keys.flatMap((key,i)=>columns.map((column,j)=>({
    id: column[i], key, job: JOB_NAMES[JOBS[j]]
  })))
  window.cards.push({id:'counter',key:controls.counter,job:'通用'})
  if (new Set(cards.map(c=>c.id)).size!==skills.length) throw Error('职业栏未覆盖完整技能库')
  window.paint=id=>{
    const s=byId.get(id)
    const frame=s.demo.frame
    const p=new Preview(s).seek(frame)
    scene.render(p.world,{boxes:id==='ember_dash',selected:'cut',handles:true})
    const mode={charge:'蓄力',channel:'引导'}[s.castMode]
    return {name:s.name,frame,topic:lessons[id].topic,tag:[s.ultimate?'奥义':'',mode,hasFollowPress(s)?'连招':''].filter(Boolean).join(' · ')}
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
  await page.setContent(`<style>
    body{margin:0;background:#0d1421;color:#eef4fb;font:19px "Microsoft YaHei",sans-serif}
    #preview{display:block;width:100vw;height:100vh}
    main{width:1920px;display:grid;grid-template-columns:repeat(4,468px);gap:16px;padding:16px}
    header{grid-column:1/-1;font-size:30px;padding:8px 4px;font-weight:bold}
    header span{float:right;color:#b9cbe0;font-size:20px;line-height:42px;font-weight:400}
    article,aside{background:#1a2639;border-radius:10px;overflow:hidden;--ink:#ffbf7a}
    article:nth-of-type(4n+2){--ink:#ff94b3}
    article:nth-of-type(4n+3){--ink:#89f0cc}
    article:nth-of-type(4n){--ink:#a2caff}
    section{display:flex;gap:12px;align-items:center;padding:11px 15px 0;color:var(--ink)}
    strong{font-size:23px;color:white}
    kbd{padding:2px 10px;background:var(--ink);color:#131d2a;border-radius:6px;font:bold 21px monospace}
    b{font-size:16px;color:#ffe1a1}
    small{margin-left:auto;color:#b8c7dc;font:17px monospace}
    p{margin:6px 15px 11px;color:#cee0f4;white-space:nowrap}
    article canvas{display:block}
    aside{grid-column:span 3;display:grid;align-content:center;gap:12px;padding-left:32px}
    aside p{font-size:23px}
  </style><canvas id="preview"></canvas>
  <main><header><span>演武场默认按键　 /　 W 世界帧</span>BattleKit　四职业技能组装图鉴</header></main>`)
  page.on('pageerror', console.error)
  await page.addScriptTag({ content: script })
  await page.evaluate(() => scene.image.decode())
  const cards = await page.evaluate(() => window.cards)
  for (const { id, key, job } of cards) {
    await page.evaluate(
      ({ id, key, job }) => {
        const { name, frame, topic, tag } = window.paint(id)
        const card = document.createElement('article')
        const heading = document.createElement('section')
        for (const [tagName, value] of [
          ['kbd', key],
          ['span', job],
          ['strong', name],
          ['b', tag],
          ['small', 'W' + frame],
        ]) {
          const el = document.createElement(tagName)
          el.textContent = value
          heading.append(el)
        }
        const caption = document.createElement('p')
        caption.textContent = topic
        const thumb = document.createElement('canvas')
        thumb.width = 468
        thumb.height = 214
        thumb.getContext('2d').drawImage(document.querySelector('#preview'), 0, 0, 468, 214)
        card.append(heading, caption, thumb)
        document.querySelector('main').append(card)
        if (caption.scrollWidth > caption.clientWidth || heading.scrollWidth > heading.clientWidth)
          throw Error('图鉴文字溢出 ' + name)
      },
      { id, key, job },
    )
    await page.screenshot({ path: out + '/' + id + '.png' })
  }
  await page.evaluate(() => {
    document.querySelector('#preview').remove()
    document.querySelector('main').insertAdjacentHTML(
      'beforeend',
      `<aside>
      <p><strong>在编辑器里拆一招</strong></p>
      <p>搜技能名，打开「技能设计 → 组装拆解」。点步骤看触发条件，点「复制试改」看一次改动会影响哪些结果。</p>
      <p>试试七锋归一。把七道剑气改成六道，最后一剑还能落下吗？</p>
    </aside>`,
    )
  })
  const all = await page.locator('main').screenshot()
  await sharp(all)
    .png({ palette: true, effort: 5, dither: 0.25 })
    .toFile(out + '/all.png')
} finally {
  await browser.close()
}
