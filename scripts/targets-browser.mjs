import { strict as assert } from 'node:assert'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const out = resolve('artifacts/browser/targets')
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: process.env.PW_BROWSER || 'chrome', headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1480, height: 984 }, offline: true })
  const errors = []
  context.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)))
  context.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  context.setDefaultTimeout(5000)
  const ed = await context.newPage()
  const button = (name) => ed.getByRole('button', { name, exact: true })
  const field = (name) => ed.getByLabel(name, { exact: true })
  const clip = (id) => ed.locator('.bktl-clip[data-event-id="' + id + '"]')
  const order = () => ed.locator('.target-order code').allTextContents()
  const set = async (name, v) => {
    await field(name).fill(String(v))
    await field(name).press('Enter')
  }
  const snap = async (name) => {
    await ed.evaluate(() => document.fonts.ready)
    await ed.screenshot({ path: resolve(out, name + '.png') })
  }
  await ed.goto(pathToFileURL(resolve('dist/offline/BattleKit.html')).href)
  await button('锁敌剑雨').click()
  await ed.locator('.target-order').waitFor()
  await snap('original')
  assert.deepEqual(await order(), ['#103', '#102', '#101'])
  assert.equal(await field('目标排序').inputValue(), 'farthest')
  assert.equal(await field('新增事件的触发点').inputValue(), 'each')
  await field('目标排序').selectOption('nearest')
  await set('最多目标', 2)
  await set('目标列表', 'row')
  assert.deepEqual(await order(), ['#100', '#101'])
  await clip('release').click()
  assert.equal(await field('目标列表').inputValue(), 'row')
  assert.deepEqual(await order(), ['#100', '#101'])
  await set('取前几名', 1)
  assert.equal(await ed.locator('.target-order .rest').count(), 1)
  await snap('operation')
  await clip('find').click()
  await button('定位').click()
  await ed.keyboard.press('t')
  await ed.locator('.zoom-level').waitFor()
  await snap('top')
  await field('目标阵营').selectOption('ally')
  await ed.getByRole('switch', { name: '排除自己' }).click()
  assert.match(await ed.locator('.target-check').innerText(), /空列表/)
  await field('目标阵营').selectOption('enemy')
  await ed.keyboard.press('End')
  await button('导出').click()
  await ed.locator('.format-options button').filter({ hasText: '源文件 JSON' }).click()
  const download = ed.waitForEvent('download')
  await button('下载文件').click()
  const file = await download
  const data = JSON.parse(await readFile(await file.path(), 'utf8'))
  assert.equal(data.steps.find.list, 'row')
  assert.equal(data.steps.release.list, 'row')
  assert.equal(data.steps.find.maxTargets, 2)
  assert.equal(data.steps.release.maxTargets, 1)
  assert.equal(data.steps.find.sort, 'nearest')
  const [game] = await Promise.all([context.waitForEvent('page'), button('试玩').click()])
  assert.equal(data.id, 'marked_blades_copy')
  await game.locator('#skill-name[data-current="marked_blades_copy"]').waitFor()
  await game.locator('[data-action=attack]').click()
  await game.waitForFunction(() => document.querySelector('#damage').textContent === '120')
  assert.equal(await game.locator('#hits').innerText(), '1')
  await game.close()
  await button('保存').click()
  await ed.locator('.save-success').waitFor()
  await ed.reload()
  await ed.locator('.target-order').waitFor()
  assert.deepEqual(await order(), ['#100', '#101'])
  assert.deepEqual(errors, [])
  console.log(
    '✓ 离线编辑器切换排序、改名、分组、阵营、顶视范围、导出与重载，试玩只发一剑，命中 1 次，伤害 120',
  )
} finally {
  await browser.close()
}
