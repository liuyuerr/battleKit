/** Exercise the two shipped single-file entry points without reaching into their JS state. */
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const dir = resolve('artifacts/browser/jobs')
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: process.env.PW_BROWSER || 'chrome', headless: true })
const errors = []
const prepare = async (width, height, mobile = false, editor = false) => {
  const p = await browser.newPage({
    viewport: { width, height },
    offline: true,
    isMobile: mobile,
    hasTouch: mobile,
  })
  p.setDefaultTimeout(6000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  const start = Date.UTC(2026, 0, 1)
  if (!editor) await p.clock.install({ time: new Date(start) })
  const file = editor ? 'BattleKit.html' : 'BattleKit-Play.html'
  await p.goto(pathToFileURL(resolve('dist/offline', file)).href)
  await p
    .locator(editor ? '.skill-main' : '#slots button')
    .first()
    .waitFor()
  if (!editor) await p.clock.pauseAt(new Date(start + 60000))
  return p
}
const snap = (p, name) => p.screenshot({ path: resolve(dir, name + '.png') })
const change = async (p, job) => {
  await p.locator('#job-open').click()
  await p.locator('#job-list [data-profile="' + job + '"]').click()
}
const score = async (p) => Number((await p.locator('#damage').textContent()).replaceAll(',', ''))
const chosen = (p) => p.locator('#skill-name').getAttribute('data-current')
const reset = async (p) => {
  await p.keyboard.press('r')
  await p.clock.runFor(64)
}
const roles = [
  ['swordsman', 'wind_draw', 56],
  ['assassin', 'twin_fang', 39],
  ['archer', 'split_shot', 63],
  ['mage', 'fireball', 72],
]
try {
  const p = await prepare(1280, 800)
  const basic = p.locator('#actions [data-action=basic]')
  assert.deepEqual(await p.locator('#actions button kbd').allTextContents(), ['L', 'K', 'J'])
  assert.equal(await p.locator('#job-open').getAttribute('data-profile'), 'swordsman')
  const skills = new Set()
  for (const [job, first, hit] of roles) {
    if (job !== 'swordsman') await change(p, job)
    await p.clock.runFor(64)
    assert.equal(await chosen(p), first)
    assert.equal(await basic.getAttribute('data-job'), job)
    assert.equal(await p.locator('[data-weapon="' + job + '"]:visible').count(), 1)
    assert.equal(await p.locator('#slots [data-skill-id]').count(), 12)
    for (const id of await p
      .locator('#slots button')
      .evaluateAll((list) => list.map((b) => b.dataset.skillId))) {
      assert.ok(id && !id.endsWith('_basic') && id !== 'counter')
      skills.add(id)
    }
    await p.keyboard.press('j')
    await p.clock.runFor(632)
    assert.equal(await score(p), hit, job + ' J')
    await reset(p)
    await p.keyboard.down('j')
    await p.clock.runFor(800)
    await snap(p, job + '-basic')
    await p.clock.runFor(820)
    await p.keyboard.up('j')
    assert.ok((await score(p)) > hit, job + ' sustained J')
    assert.equal(await chosen(p), first)
    await reset(p)
    await p.keyboard.press('l')
    await p.clock.runFor(180)
    await p.keyboard.press('h')
    await p.clock.runFor(520)
    assert.equal(await score(p), 248, job + ' L')
    assert.equal(await p.locator('#hp').textContent(), '1000 / 1000')
    assert.equal(await chosen(p), first)
    await reset(p)
    await p.keyboard.press('1')
    await p.clock.runFor(850)
    assert.ok((await score(p)) > 0, job + ' skill')
  }
  assert.equal(skills.size, 48)
  await p.reload()
  await p.locator('#job-open[data-profile=mage]').waitFor()
  assert.equal(await chosen(p), 'fireball')
  await change(p, 'mixed')
  assert.equal(await p.locator('#slots [data-skill-id=ember_dash]').count(), 1)
  await p.close()
  console.log('✓ 四套职业栏 48 招、J 轻点和长按、L 实际反击、选中不变、职业保存与混搭')

  for (const [width, height] of [
    [390, 844],
    [852, 393],
  ]) {
    const mobile = await prepare(width, height, true)
    await mobile.locator('#job-open').tap()
    await snap(mobile, width + '-jobs')
    await mobile.locator('#job-list [data-profile=archer]').tap()
    await mobile.clock.runFor(64)
    const client = await mobile.context().newCDPSession(mobile)
    const hold = async (selector, ms) => {
      const b = await mobile.locator(selector).boundingBox()
      const point = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
      assert.ok(point.x > 0 && point.x < width && point.y > 0 && point.y < height)
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] })
      await mobile.clock.runFor(ms)
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await mobile.clock.runFor(800)
    }
    await hold('[data-action=basic]', 800)
    // The split-shot opening drill lines up one enemy for each basic arrow.
    assert.equal(await score(mobile), 63 + 78)
    await mobile.locator('#slots [data-skill-id=full_draw]').tap()
    await reset(mobile)
    assert.equal(await chosen(mobile), 'full_draw')
    await hold('#selected-cast', 440)
    assert.equal(await score(mobile), 474)
    await snap(mobile, width + '-draw')
    await mobile.close()
  }
  console.log('✓ 手机竖屏和横屏均可切换、长按普攻和松手放箭')

  const editor = await prepare(1440, 900, false, true)
  const query = editor.getByLabel('搜索技能', { exact: true })
  assert.equal(await editor.locator('.skill-main .library-icon b').count(), 4)
  assert.deepEqual(await editor.locator('.category-toggle').allTextContents(), [
    '剑士13',
    '刺客13',
    '弓箭手13',
    '法师13',
    '通用1',
  ])
  for (const [term, count] of [
    ['弓箭手', 13],
    ['普攻', 4],
    ['大招', 8],
    ['持续施法', 4],
    ['动作变速', 23],
    ['ActionSpeed', 23],
  ]) {
    await query.fill(term)
    assert.equal(await editor.locator('.skill-main').count(), count)
  }
  assert.equal(await editor.getByRole('button', { name: '日冕贯界', exact: true }).count(), 1)
  await editor.getByRole('button', { name: '听风拔剑', exact: true }).first().click()
  const changeField = async (name, value) => {
    const field = editor.getByLabel(name, { exact: true })
    await field.fill(String(value))
    await field.press('Enter')
  }
  const frame = () => editor.locator('.bktl-ruler').getAttribute('aria-valuenow')
  for (const [w, f] of [
    [1, 0],
    [4, 2],
    [12, 6],
    [16, 13],
    [17, 13],
    [19, 15],
  ]) {
    await changeField('当前世界帧', w)
    assert.equal(await frame(), String(f), 'W' + w)
    if (w === 17) assert.match(await editor.locator('small.pose-hold').textContent(), /停留 1\/2/)
  }
  const ruler = editor.locator('.bktl-ruler')
  assert.equal(await ruler.locator('[data-slow=true]').count(), 6)
  assert.equal(await ruler.locator('[data-slow=false]').count(), 1)
  for (const [key, w, f] of [
    ['ArrowLeft', 18, 13],
    ['ArrowRight', 19, 15],
    ['ArrowRight', 20, 17],
    ['ArrowLeft', 19, 15],
  ]) {
    await ruler.press(key)
    assert.equal(await editor.getByLabel('当前世界帧', { exact: true }).inputValue(), String(w))
    assert.equal(await frame(), String(f))
  }
  await editor.locator('.bktl-clip[data-event-id=quiet]').click()
  assert.equal(await editor.getByLabel('动作倍率', { exact: true }).inputValue(), '0.5')
  await snap(editor, 'action-speed')
  await changeField('动作倍率', 1)
  await changeField('当前世界帧', 4)
  assert.equal(await frame(), '4')
  await editor.getByRole('button', { name: '撤销 (Ctrl+Z)', exact: true }).click()
  await changeField('当前世界帧', 4)
  assert.equal(await frame(), '2')
  await query.fill('七锋')
  await editor.getByRole('button', { name: '七锋归一', exact: true }).first().click()
  const design = editor.getByRole('button', { name: '技能设计', exact: true })
  await design.click()
  const lesson = editor.getByLabel('组装实验')
  assert.match(await lesson.innerText(), /等七道回锋/)
  assert.match(await lesson.getByLabel('试改对照').innerText(), /2399\s*→\s*872/)
  await lesson.locator('[data-step="fan"]').click()
  const countField = editor.getByLabel('发射数量', { exact: true })
  assert.equal(await countField.inputValue(), '7')
  await design.click()
  await lesson.getByLabel('试改对照').evaluate((row) => row.scrollIntoView({ block: 'end' }))
  await editor.getByText('已生成自定义副本，内置示例保持原样').waitFor({ state: 'hidden' })
  await snap(editor, 'assembly')
  await lesson.locator('.trial-copy').click()
  await editor.locator('.bktl-ruler').waitFor()
  assert.equal(await countField.inputValue(), '6')
  await editor.getByRole('button', { name: '撤销 (Ctrl+Z)', exact: true }).click()
  await design.click()
  await lesson.locator('[data-step="fan"]').click()
  assert.equal(await countField.inputValue(), '7')
  console.log('✓ 内置组装拆解按实际判定对照，定位、复制试改和撤销保持原作')
  await editor.close()
  assert.deepEqual(errors, [])
  console.log('✓ 离线编辑器按职业、普攻和变速检索，核对动作帧、世界帧、顿帧和倍率修改撤销')
} finally {
  await browser.close()
}
