import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { activeSkill } from './editor-test-helpers.mjs'

const output = resolve('artifacts/browser/status')
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ channel: process.env.PW_BROWSER || 'chrome', headless: true })
const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 920 } })
page.setDefaultTimeout(6500)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('request', (r) => {
  if (/^https?:/.test(r.url())) errors.push(r.url())
})
const loc = (q) => page.locator(q)
const field = (name) => page.getByLabel(name, { exact: true })
const btn = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => btn(name).click()
const set = async (name, value) => {
  const input = field(name)
  await input.fill(String(value))
  await input.press('Enter')
}
const at = async (frame) => {
  await page.evaluate(() => {
    window.labels = []
  })
  await set('当前世界帧', frame)
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
}
const shot = async (name) => {
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: resolve(output, name + '.png'), animations: 'disabled' })
}
const labels = () => page.evaluate(() => window.labels)
const modal = loc('.modal-buffs')
const local = modal.locator('[data-exclusive="ignition/ember"]')
try {
  await page.addInitScript(() => {
    const text = CanvasRenderingContext2D.prototype.fillText
    window.labels = []
    CanvasRenderingContext2D.prototype.fillText = function (label, ...args) {
      if (typeof label === 'string' && /^(中毒|减速|烬印|灼烧)/.test(label) && window.labels.length < 100)
        window.labels.push(label)
      return text.call(this, label, ...args)
    }
  })
  await page.goto(pathToFileURL(resolve('dist/offline/BattleKit.html')).href)
  await click('蚀骨毒雾')
  const s = await activeSkill(page)
  assert.deepEqual(Object.keys(s.buffs), ['poison'])
  assert.equal(s.steps.lob.endAnchor, 'self')
  await at(30)
  assert.deepEqual(await loc('.meters b').allTextContents(), ['0', '0'])
  assert.match(await loc('.flight-check .path-point.end').innerText(), /落点 F41/)
  await shot('toss')
  await click('顶视调整')
  assert.match(await loc('.range-active').innerText(), /不碰撞/)
  await btn('定位参考范围 search').waitFor()
  await shot('toss-map')
  await click('游戏视角')
  await at(107)
  assert.ok((await labels()).includes('中毒 ×5'), JSON.stringify(await labels()))
  assert.ok(!(await labels()).some((x) => x.startsWith('减速')))
  await shot('mist')
  await click('XZ 顶视图 (T)')
  await at(102)
  await shot('field')
  await click('游戏视角')
  await at(197)
  assert.deepEqual(await loc('.meters b').allTextContents(), ['15', '750'])
  await click('资源')
  await loc('.resource-row').filter({ hasText: 'poison' }).click()
  await click('连放验证')
  await loc('.buff-history tbody').waitFor()
  const history = await loc('.buff-history tr').allTextContents()
  assert.ok(
    history.some((row) => row === '177结算 1 层210'),
    JSON.stringify(history.slice(15, 24)),
  )
  assert.ok(history.includes('132部分到期4—'))
  await shot('stacks')
  console.log('✓ 毒弹空中无伤，固定雾区叠满五层，三人 15 次命中 / 750 点。错开施毒时总层数与当次结算分开。')
  await click('烈焰引爆')
  await at(12)
  assert.deepEqual(await loc('.meters b').allTextContents(), ['1', '100'])
  await shot('detonate')
  await field('搜索技能').fill('三重烙印')
  await click('三重烬印')
  await field('搜索技能').fill('')
  const mark = await activeSkill(page)
  await at(39)
  assert.ok((await labels()).includes('烬印 2/3'), JSON.stringify(await labels()))
  await shot('ember-two')
  await at(54)
  assert.ok(!(await labels()).some((text) => text.startsWith('烬印')))
  assert.deepEqual(await loc('.meters b').allTextContents(), ['6', '510'])
  await shot('ember-done')
  console.log('✓ 主角引爆与目标命中表现，烬印显示 2/3，叠满清空。')
  await click('公共 Buff 库')
  const query = field('查找公共 Buff')
  await modal.locator('.buff-scopes button').last().click()
  assert.equal(await local.getAttribute('aria-pressed'), 'true')
  assert.deepEqual(
    await modal
      .locator('[data-exclusive]')
      .evaluateAll((rows) => rows.map((r) => r.dataset.exclusive).sort()),
    [
      'falling_knives/seam',
      'frost_nova/frozen',
      'heavy_strike/might',
      'ignition/ember',
      'phantom_dance/echo',
      'sanctuary/ward',
      'star_familiar/mirror',
    ],
  )
  assert.match(await modal.innerText(), /达到 3 层时触发/)
  await shot('ember-library')
  for (const term of ['烙印', '烬印', 'ember', '三重烬印', '三重烙印']) {
    await query.fill(term)
    assert.equal(await local.getAttribute('aria-pressed'), 'true')
  }
  for (const width of [1280, 960, 768, 390, 320]) {
    await page.setViewportSize({ width, height: width <= 390 ? 800 : 720 })
    assert.deepEqual(
      await modal.evaluate((m) =>
        [m, ...m.querySelectorAll('.buff-grid,.buff-form,.buff-rail,.buff-tools,.buff-scopes')]
          .filter((el) => el.scrollWidth > el.clientWidth + 2)
          .map((el) => [el.className, el.scrollWidth, el.clientWidth]),
      ),
      [],
      String(width),
    )
    if (width === 390) await shot('ember-mobile')
  }
  await page.setViewportSize({ width: 1440, height: 920 })
  await click('查看技能内定义')
  await btn('技能专属 · 查看触发事件').waitFor()
  assert.equal(await field('层数上限').inputValue(), '3')
  assert.deepEqual(await activeSkill(page), mark)
  await click('技能专属 · 查看触发事件')
  await modal.locator('button[title="定位 explode"]').click()
  assert.equal(await field('事件名称').inputValue(), '三层引爆')
  await click('蚀骨毒雾')
  await click('公共 Buff 库')
  await query.fill('烙印')
  await local.waitFor()
  await click('查看技能内定义')
  await btn('技能专属 · 查看触发事件').waitFor()
  assert.deepEqual(await activeSkill(page), mark)
  await click('公共 Buff 库')
  await query.fill('中毒')
  assert.equal(await modal.locator('[data-buff="poison"]').getAttribute('aria-pressed'), 'true')
  await query.fill('找不到这个状态')
  assert.equal(await modal.locator('[data-buff]').count(), 0)
  await click('清空搜索')
  assert.equal(await modal.locator('[data-buff]').count(), 18)
  await click('关闭弹窗')
  assert.deepEqual(errors, [])
  console.log('✓ 同一入口检索公共与专属状态，切换所属技能、定位满层事件、返回原定义和窄屏显示。')
} catch (err) {
  await shot('failure')
  console.error(errors)
  throw err
} finally {
  await browser.close()
}
