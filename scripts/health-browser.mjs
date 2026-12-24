import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const browser = await chromium.launch({ channel: process.env.PW_BROWSER || 'chrome', headless: true })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1280, height: 800 } })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.setDefaultTimeout(5500)
  const start = Date.UTC(2026, 0, 1)
  await page.clock.install({ time: new Date(start) })
  // Measure the real widths passed to Canvas, including the far edge of the pale loss segment.
  await page.addInitScript(() => {
    const proto = CanvasRenderingContext2D.prototype
    const draw = proto.fillRect
    window.bars = []
    let bar
    proto.fillRect = function (x, y, w, h) {
      if (this.canvas.id === 'scene' && h === 5) {
        if (this.fillStyle === '#53333f') {
          bar = { x, y, w, hp: 0, end: 0 }
          window.bars.push(bar)
        }
        if (bar && y === bar.y) {
          if (this.fillStyle === '#ffb989') bar.end = (x + w - bar.x) / bar.w
          if (this.fillStyle === '#fa6462') bar.hp = w / bar.w
        }
      }
      return draw.call(this, x, y, w, h)
    }
  })
  await page.goto(pathToFileURL(resolve('dist/offline/BattleKit-Play.html')).href + '#id=heavy_strike')
  await page.locator('#slots button').last().waitFor()
  await page.clock.pauseAt(new Date(start + 3000))
  await page.keyboard.press('Escape')
  for (const [key, n] of [
    ['targets', 1],
    ['distance', 2.35],
    ['targetHp', 1000],
    ['defense', 0],
  ]) {
    await page.locator('input[name=' + key + ']').evaluate((el, n) => {
      el.value = String(n)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }, n)
  }
  await page.locator('#setup button[type=submit]').dispatchEvent('click')
  await page.clock.runFor(64)
  await page.evaluate(() => {
    window.bars.length = 0
  })
  await page.keyboard.press('f')
  await page.clock.runFor(2900)
  const bars = await page.evaluate(() =>
    window.bars.map((b) => [Math.round(b.hp * 1000), Math.round(Math.max(b.end, b.hp) * 1000)]),
  )
  const cuts = bars.filter(([hp], i) => !i || bars[i - 1][0] !== hp)
  console.log('Heavy strike and bleed [current HP, trail edge]', JSON.stringify(cuts))
  assert.deepEqual(errors, [])
  assert.equal(await page.locator('#damage').textContent(), '130')
  assert.deepEqual(cuts, [
    [1000, 1000],
    [906, 1000],
    [894, 906],
    [882, 894],
    [870, 882],
  ])
  assert.deepEqual(bars.at(-1), [870, 870])
  for (let i = 1; i < bars.length; i++) {
    assert.ok(bars[i][1] <= bars[i - 1][1], 'damage must not make the trailing edge move right')
  }
  console.log('✓ 裂地重击 94 和三次流血各 12，逐帧没有虚假回血')

  const heroBars = () =>
    page.evaluate(() =>
      ['health', 'health-loss'].map((id) => {
        const el = document.getElementById(id)
        if (!el.offsetWidth || !el.offsetHeight) throw Error('Missing player HP bar')
        return Math.round(new DOMMatrixReadOnly(getComputedStyle(el).transform).a * 1000)
      }),
    )
  await page.keyboard.press('h')
  await page.clock.runFor(32)
  assert.deepEqual(await heroBars(), [915, 1000])
  await page.clock.runFor(238)
  assert.deepEqual(await heroBars(), [915, 915])
  await page.keyboard.press('h')
  await page.clock.runFor(32)
  assert.deepEqual(await heroBars(), [830, 915])
  await page.keyboard.press('Escape')
  await page.clock.runFor(400)
  assert.deepEqual(await heroBars(), [830, 915])
  await page.locator('#close').dispatchEvent('click')
  await page.clock.runFor(250)
  assert.deepEqual(await heroBars(), [830, 830])
  await page.keyboard.press('r')
  await page.clock.runFor(32)
  assert.deepEqual(await heroBars(), [1000, 1000])
  assert.deepEqual(errors, [])
  console.log('✓ 主角血条两次受击、暂停、继续及重置均与世界帧同步')
} finally {
  await browser.close()
}
