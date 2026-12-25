import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const folder = resolve('artifacts/browser/enemies')
const standalone = (name) => pathToFileURL(resolve('dist/offline/' + name + '.html')).href
await mkdir(folder, { recursive: true })
const browser = await chromium.launch({ channel: process.env.PW_BROWSER || 'chrome', headless: true })
const errors = []
const watch = (page) => {
  page.setDefaultTimeout(6500)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
}
const ai = (mode) => '#enemy-ai [data-mode="' + mode + '"]'
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } })
  watch(page)
  const start = Date.UTC(2026, 1, 1)
  await page.clock.install({ time: new Date(start) })
  await page.goto(standalone('BattleKit-Play') + '#id=counter')
  await page.locator('#slots button').last().waitFor()
  await page.clock.pauseAt(new Date(start + 60000))
  const tap = (sel) => page.locator(sel).dispatchEvent('click')
  const key = (k) => page.keyboard.press(k)
  const run = (ms) => page.clock.runFor(ms)
  const txt = (id) => page.locator('#' + id).innerText()
  const mode = () => page.locator('#enemy-ai [aria-pressed=true]').getAttribute('data-mode')
  const snap = (name) => page.screenshot({ path: resolve(folder, name + '.png') })
  async function setup(distance, targets = 1) {
    await key('Escape')
    await page.locator('dialog[open]').waitFor()
    for (const [key, value] of [
      ['targets', targets],
      ['distance', distance],
    ]) {
      await page.locator('input[name=' + key + ']').evaluate((el, n) => {
        el.value = String(n)
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }, value)
    }
    await tap('#setup button[type=submit]')
    await run(20)
  }
  assert.deepEqual(await page.locator('#enemy-ai button').allTextContents(), ['木桩', '简单', '中级', '高级'])
  assert.equal(await mode(), 'off')
  await setup(4)
  await key('i')
  assert.equal(await mode(), 'easy')
  await run(1600)
  assert.equal(await txt('hp'), '1000 / 1000')
  assert.ok(await page.locator('#incoming').isDisabled())
  await key('Escape')
  assert.ok(await page.locator('#auto-incoming').isDisabled())
  await key('i')
  assert.equal(await mode(), 'easy')
  await tap('#close')
  await setup(1.25)
  await key('r')
  await key('l')
  await run(425)
  assert.equal(await txt('damage'), '248')
  assert.equal(await txt('hits'), '1')
  assert.equal(await txt('hp'), '1000 / 1000')
  await key('r')
  await run(210)
  await snap('swing')
  await tap(ai('off'))
  await run(670)
  assert.equal(await txt('hp'), '1000 / 1000')
  assert.ok(await page.locator('#incoming').isEnabled())
  console.log('✓ 简单档原地等候，真刀格挡反击 248，切木桩消除前摇，模拟受击只在木桩模式可用')
  await setup(4)
  await tap(ai('normal'))
  await run(1480)
  assert.equal(await txt('hp'), '1000 / 1000')
  await run(400)
  assert.equal(await txt('hp'), '939 / 1000')
  assert.equal(await txt('damage'), '0')
  assert.equal(await txt('hits'), '0')
  await key('Tab')
  await key('i')
  assert.equal(await mode(), 'hard')
  assert.equal(await txt('hp'), '939 / 1000')
  await key('r')
  assert.notEqual(await txt('skill-name'), '影遁反击')
  await run(700)
  assert.equal(await txt('prompt'), '等待出手')
  await run(200)
  assert.equal(await txt('prompt'), '现在按 L 格挡')
  await snap('bolt')
  await key('Escape')
  const hp = await txt('hp')
  await run(1200)
  assert.equal(await txt('hp'), hp)
  await tap('#close')
  await page.keyboard.down('w')
  await run(645)
  await page.keyboard.up('w')
  assert.equal(await txt('hp'), '1000 / 1000')
  await key('r')
  await run(1490)
  assert.equal(await txt('hp'), '894 / 1000')
  await key('r')
  await run(1210)
  await key('l')
  await run(210)
  assert.equal(await txt('damage'), '248')
  assert.equal(await txt('hp'), '1000 / 1000')
  await tap('[data-skill-id="meteor_rain"]')
  await key('r')
  await key('4')
  await run(1050)
  assert.equal(await txt('hits'), '0')
  await snap('evade')
  await key('i')
  assert.equal(await mode(), 'off')
  console.log(
    '✓ 中级追击受伤 61 不计入玩家战绩，Tab、切档和重置，落雷命中 106 或通过走位躲开，敌人实际闪开陨星',
  )
  await tap('[data-skill-id="fireball"]')
  await key('r')
  await key('1')
  await run(870)
  await tap(ai('hard'))
  await run(55)
  assert.ok(await page.locator('#burn-panel').isVisible())
  for (const [width, height] of [
    [1440, 900],
    [1024, 630],
    [960, 720],
    [900, 640],
    [852, 393],
    [768, 432],
    [712, 464],
    [667, 375],
    [640, 360],
    [580, 345],
    [500, 320],
    [480, 320],
    [390, 844],
    [375, 740],
    [360, 760],
    [320, 568],
    [768, 1024],
    [1024, 1024],
  ]) {
    await page.setViewportSize({ width, height })
    await run(19)
    const overlaps = await page.evaluate(() => {
      const rects = [
        '.identity',
        '.score',
        '.options',
        '#enemy-ai',
        '#notice',
        '#burn-panel',
        '#fire-combo',
      ].map((s) => [s, document.querySelector(s).getBoundingClientRect()])
      const conflicts = []
      for (const [i, [name, a]] of rects.entries()) {
        if (a.left < -0.1 || a.right > innerWidth + 0.1) conflicts.push(name + ' overflow')
        for (const [other, b] of rects.slice(i + 1))
          if (
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
          )
            conflicts.push(name + ' / ' + other)
      }
      return conflicts
    })
    assert.deepEqual(overlaps, [], width + 'x' + height + ' ' + overlaps.join(', '))
  }
  console.log('✓ 18 种屏幕尺寸下 AI 档位、灼烧栏、血条、伤害和提示互不遮挡')
  await page.evaluate(() => {
    location.hash = '#id=whirlwind'
  })
  await page.locator('#skill-name[data-current="whirlwind"]').waitFor()
  await run(40)
  assert.equal(await mode(), 'hard')
  assert.equal(await txt('skill-name'), '疾风旋斩')
  assert.ok(await page.locator('#incoming').isDisabled())
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.evaluate(() => {
    location.hash = '#id=ignition'
  })
  await page.locator('#skill-name[data-current="ignition"]').waitFor()
  await setup(1.35, 4)
  await tap(ai('normal'))
  await key('r')
  await run(263)
  await key('2')
  await run(140)
  assert.equal(await txt('hp'), '939 / 1000')
  assert.match(await txt('notice'), /稳住招式/)
  assert.equal(await txt('prompt'), '施放中')
  await snap('brace')
  await run(715)
  assert.equal(await txt('hp'), '878 / 1000')
  assert.ok(Number(await txt('damage')) > 0)
  assert.match(await txt('notice'), /受击打断.*三重烬印/)
  console.log('✓ 近身斩第一刀扣血后继续施印，第二刀打断同一次施法')
  const option = (mode) => page.locator('#protection-options input[value="' + mode + '"]')
  const apply = () => tap('#setup button[type=submit]')
  await key('Escape')
  assert.ok(await option('first').isChecked())
  await option('practice').check()
  assert.match(await txt('protection-help'), /连续斩击和落雷/)
  await tap('#cancel')
  await key('Escape')
  assert.ok(await option('first').isChecked())
  await option('none').check()
  await apply()
  await run(263)
  await key('2')
  await run(140)
  assert.match(await txt('notice'), /受击打断/)
  await setup(4)
  await tap(ai('hard'))
  await key('Escape')
  await option('practice').check()
  await snap('protection')
  await apply()
  await run(1200)
  await key('2')
  await run(195)
  assert.equal(await txt('hp'), '894 / 1000')
  assert.match(await txt('notice'), /练招保护/)
  await run(895)
  assert.ok(Number(await txt('damage')) > 0)
  await tap(ai('off'))
  await key('r')
  await key('2')
  await run(75)
  await key('h')
  await run(60)
  assert.match(await txt('notice'), /受击打断/)
  console.log('✓ 原规则首击打断，练招保护抗落雷，取消保留原选项，木桩 H 仍能打断')
  await page.close()
  const mobile = await browser.newPage({
    offline: true,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
  })
  watch(mobile)
  await mobile.goto(standalone('BattleKit-Play') + '#id=fireball')
  await mobile.locator(ai('hard')).tap()
  await mobile.waitForFunction(() => document.getElementById('hp').textContent !== '1000 / 1000')
  await mobile.screenshot({ path: resolve(folder, 'mobile.png') })
  await mobile.locator(ai('off')).tap()
  assert.equal(await mobile.locator(ai('off')).getAttribute('aria-pressed'), 'true')
  const health = await mobile.locator('#hp').innerText()
  await mobile.locator('button[data-action=attack]').tap()
  await mobile.waitForFunction(() => document.getElementById('damage').textContent !== '0')
  assert.equal(await mobile.locator('#hp').innerText(), health)
  await mobile.locator('#reset').tap()
  await mobile.locator('button[data-action=counter]').tap()
  await mobile.locator('#incoming').tap()
  await mobile.waitForFunction(() => document.getElementById('damage').textContent === '248')
  assert.equal(await mobile.locator('#skill-name').innerText(), '追焰火球')
  assert.equal(await mobile.locator('#hp').innerText(), '1000 / 1000')
  await mobile.locator('#settings').tap()
  await mobile.locator('#protection-options input[value="practice"]').tap()
  assert.match(await mobile.locator('#mode').innerText(), /推荐/)
  assert.ok(await mobile.locator('#setup').evaluate((d) => d.scrollWidth <= d.clientWidth))
  await mobile.locator('#setup button[type=submit]').tap()
  await mobile.locator('#settings').tap()
  assert.ok(await mobile.locator('#protection-options input[value="practice"]').isChecked())
  await mobile.close()
  const editor = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } })
  watch(editor)
  await editor.goto(standalone('BattleKit'))
  await editor.getByRole('button', { name: '影遁反击', exact: true }).click()
  const open = editor.waitForEvent('popup')
  await editor.getByRole('button', { name: '试玩', exact: true }).click()
  const popup = await open
  watch(popup)
  await popup.locator(ai('normal')).click()
  await popup.waitForFunction(() => document.getElementById('hp').textContent !== '1000 / 1000')
  assert.equal(await popup.locator('#damage').innerText(), '0')
  await popup.locator(ai('off')).click()
  await popup.close()
  assert.deepEqual(errors, [])
  console.log('✓ 竖屏触控实战、暂停进攻和断网编辑器里的「试玩」入口')
} finally {
  await browser.close()
}
