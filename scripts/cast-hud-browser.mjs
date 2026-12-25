/** Public player UI only. Run after build or point BK_TEST_PLAYER at an isolated offline player. */
import assert from 'node:assert/strict'
import { mkdir, readFile, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const player = pathToFileURL(resolve(process.env.BK_TEST_PLAYER || 'dist/offline/BattleKit-Play.html'))
const dir = resolve('artifacts/browser/cast-hud')
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: process.env.PW_BROWSER || 'chrome', headless: true })
const errors = []
async function open(width, height, mobile = false) {
  const p = await browser.newPage({
    viewport: { width, height },
    offline: true,
    isMobile: mobile,
    hasTouch: mobile,
  })
  p.setDefaultTimeout(5000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  const start = Date.UTC(2026, 0, 1)
  await p.clock.install({ time: new Date(start) })
  await p.goto(player.href)
  await p.locator('#slots button').first().waitFor()
  await p.clock.pauseAt(new Date(start + 60000))
  return p
}
const snap = (p, id) => p.screenshot({ path: resolve(dir, id + '.png') })
const slot = (p, id) => p.locator('#slots [data-skill-id="' + id + '"]')
const title = (p) => p.locator('#cast-hud strong')
const mode = (p) => p.locator('#cast-hud .cast-title span').textContent()
const meter = (p) => p.locator('#cast-hud [role=progressbar]')
const progress = async (p) => Number(await meter(p).getAttribute('aria-valuenow'))
const reset = async (p) => {
  await p.keyboard.press('r')
  await p.clock.runFor(48)
  assert.ok(await p.locator('#cast-hud').isHidden())
}
const selectJob = async (p, job) => {
  await p.locator('#job-open').click()
  await p.locator('#job-list [data-profile="' + job + '"]').click()
  await p.clock.runFor(64)
  assert.ok(await p.locator('#cast-hud').isHidden())
  assert.equal(await p.locator('#slots .ultimate-mark').count(), 2)
  const combos = {
    swordsman: ['triple_slash'],
    assassin: ['shadow_pass'],
    archer: ['spiral_shot', 'sun_arrow'],
    mage: [],
  }
  assert.deepEqual(
    await p.locator('#slots [data-combo]').evaluateAll((nodes) => nodes.map((n) => n.dataset.skillId)),
    combos[job],
  )
  for (const id of combos[job]) {
    const marker = slot(p, id).locator('.combo-mark')
    assert.ok(await marker.isVisible())
    assert.equal(await marker.textContent(), '连')
  }
}
async function checkCard(p, id) {
  const skill = JSON.parse(await readFile('content/skills/' + id + '.json', 'utf8'))
  const card = p.locator('#cast-hud')
  assert.ok(await card.isVisible())
  assert.equal(await card.getAttribute('data-cast-id'), id)
  assert.equal(await title(p).textContent(), skill.name)
  assert.equal(await card.locator('p').textContent(), skill.description)
  assert.equal(await card.locator('em').isVisible(), !!skill.ultimate)
  assert.equal(await card.getAttribute('data-cast-mode'), skill.castMode ?? '')
  if (await slot(p, id).count()) {
    assert.equal(await card.locator('kbd').textContent(), await slot(p, id).locator('kbd').textContent())
    assert.equal(
      await card.locator('img').getAttribute('src'),
      await slot(p, id).locator('img').getAttribute('src'),
    )
  }
}
async function checkBounds(p) {
  const conflicts = await p.evaluate(() => {
    const box = (sel) => document.querySelector(sel).getBoundingClientRect()
    const card = box('#cast-hud')
    const issues = []
    if (!card.width || card.left < 0 || card.right > innerWidth || card.bottom > innerHeight)
      issues.push('outside viewport')
    for (const sel of [
      '.identity',
      '.score',
      '.options',
      '#enemy-ai',
      '#notice',
      '#burn-panel',
      '#fire-combo',
      '#streak',
      '#stick',
      '.deck',
      '#actions',
    ]) {
      const other = box(sel)
      if (
        Math.min(card.right, other.right) - Math.max(card.left, other.left) > 1 &&
        Math.min(card.bottom, other.bottom) - Math.max(card.top, other.top) > 1
      )
        issues.push(sel)
    }
    return issues
  })
  assert.deepEqual(conflicts, [], JSON.stringify(p.viewportSize()) + ' ' + conflicts.join(', '))
}
// Exercise the real CSS with the longest authored outcome for each move, including small landscape screens.
const cards = await Promise.all(
  (await readdir('content/skills'))
    .filter((f) => f.endsWith('.json'))
    .map(async (f) => {
      const s = JSON.parse(await readFile('content/skills/' + f, 'utf8'))
      const hint = Object.values(s.steps)
        .map((step) => step.hudText || '')
        .sort((a, b) => b.length - a.length)[0]
      return { id: s.id, description: s.description, ultimate: s.ultimate, hint }
    }),
)
async function checkDescriptions(page) {
  const cut = await page.evaluate((cards) => {
    const real = document.querySelector('#cast-hud .cast-copy')
    const probe = real.cloneNode(true)
    real.after(probe)
    probe.hidden = false
    const clipped = []
    for (const c of cards) {
      probe.querySelector('p').textContent = c.description
      probe.querySelector('em').hidden = !c.ultimate
      probe.querySelector('i').textContent = c.hint
      if (probe.scrollHeight > probe.clientHeight + 1) clipped.push(c.id)
    }
    probe.remove()
    return clipped
  }, cards)
  assert.deepEqual(cut, [], JSON.stringify(page.viewportSize()) + ' truncated descriptions ' + cut.join(', '))
}

try {
  const p = await open(1440, 900)
  const l = (q) => p.locator(q)
  const run = (ms) => p.clock.runFor(ms)
  const cast = async (key, ms) => {
    await p.keyboard.press(key)
    await run(ms)
  }
  const key = async (id) => (await slot(p, id).locator('kbd').textContent()).toLowerCase()

  await slot(p, 'triple_slash').click()
  await run(48)
  assert.ok(await l('#cast-hud').isHidden())
  assert.equal(await slot(p, 'heavy_strike').locator('.mode-mark').textContent(), '蓄')
  assert.equal(await slot(p, 'aegis_cut').locator('.mode-mark').textContent(), '引')
  assert.equal(await slot(p, 'triple_slash').locator('.combo-mark').textContent(), '连')
  assert.equal(await l('#slots .combo-mark').count(), 1)
  await p.keyboard.down(await key('heavy_strike'))
  await run(160)
  await checkCard(p, 'heavy_strike')
  assert.equal(await mode(p), '蓄力中')
  assert.ok((await progress(p)) > 0 && (await progress(p)) < 100)
  await cast('j', 80)
  await checkCard(p, 'heavy_strike')
  await run(217)
  assert.equal(await progress(p), 100)
  assert.equal(await mode(p), '已蓄满')
  assert.doesNotMatch(await l('#prompt').textContent(), /松开/)
  await p.keyboard.up(await key('heavy_strike'))
  await run(225)
  assert.ok(await meter(p).isHidden())
  assert.equal(await mode(p), '满蓄释放')
  await reset(p)
  await p.keyboard.down('j')
  await run(1650)
  await checkCard(p, 'sword_basic')
  assert.ok(await meter(p).isHidden())
  assert.equal(await l('#cast-hud kbd').textContent(), 'J')
  await p.keyboard.up('j')
  await reset(p)
  await cast('l', 160)
  await checkCard(p, 'counter')
  assert.equal(await l('#cast-hud kbd').textContent(), 'L')
  assert.equal(await l('#skill-name').getAttribute('data-current'), 'triple_slash')
  await reset(p)
  await cast('g', 100)
  const first = await title(p).textContent()
  await run(875)
  assert.notEqual(await title(p).textContent(), first)
  await checkBounds(p)
  console.log('✓ 选中和被拒绝的按键不切换说明，蓄满自动释放、长按普攻、反击和连招跟随实招')

  await selectJob(p, 'assassin')
  const hint = l('#cast-hint')
  const evade = await key('veil_step')
  await cast(evade, 170)
  assert.match(await hint.textContent(), /按 K · /)
  assert.ok(await l('#slots .input-open').isVisible())
  await cast('k', 48)
  assert.ok(await hint.isHidden())
  await reset(p)
  await l('#layout-open').click()
  await l('#load-keys').click()
  await l('[data-binding=dodge]').click()
  await p.keyboard.press('p')
  await l('#load-save').click()
  await cast(evade, 170)
  assert.match(await hint.textContent(), /按 P · /)
  await cast('p', 48)
  assert.ok(await hint.isHidden())
  await selectJob(p, 'archer')
  const solar = await key('sun_arrow')
  await cast(solar, 200)
  assert.ok(await hint.isHidden())
  await run(520)
  await checkCard(p, 'sun_arrow')
  assert.match(await hint.textContent(), new RegExp('再按 ' + solar.toUpperCase() + ' · '))
  assert.ok(await l('#slots .input-open').isVisible())
  await snap(p, 'second-press')
  await run(425)
  assert.ok(await hint.isHidden())
  assert.equal(await l('#slots .input-open').count(), 0)
  await reset(p)
  console.log('✓ 二次输入提示和图标描边只在有效窗口内出现，闪避提示跟随改键，输入后当帧清除')
  const draw = await key('full_draw')
  const button = slot(p, 'full_draw')
  await button.click()
  await l('#selected-cast').hover()
  await p.mouse.down()
  await run(165)
  await checkCard(p, 'full_draw')
  await p.mouse.up()
  await run(80)
  assert.equal(await mode(p), '已释放')
  assert.ok(await meter(p).isHidden())
  await run(390)
  assert.ok(await button.locator('.slot-cooldown').isVisible())
  assert.ok(await button.locator('.mode-mark').isVisible())
  await reset(p)
  await p.keyboard.down(draw)
  await run(170)
  await cast('h', 64)
  await p.keyboard.up(draw)
  assert.equal(await mode(p), '已打断')
  assert.ok(await meter(p).isHidden())
  assert.equal(await l('#slots .casting').count(), 0)
  await reset(p)
  const remote = await key('spiral_shot')
  await cast(remote, 390)
  assert.ok(await meter(p).isHidden())
  assert.match(await l('#prompt').textContent(), /再按/)
  await cast(remote, 64)
  assert.equal(await l('#notice').textContent(), '已接续')
  assert.ok(await hint.isHidden())
  console.log('✓ 鼠标提前放箭、冷却角标、受击打断、二次按键与长按的状态互不混淆')

  await selectJob(p, 'mage')
  const gate = await key('astral_gate')
  await p.keyboard.down(gate)
  await run(520)
  await checkCard(p, 'astral_gate')
  await checkDescriptions(p)
  assert.equal(await mode(p), '引导中')
  assert.equal(await l('#cast-hud .cast-copy i').textContent(), '侵蚀达标')
  await checkBounds(p)
  await snap(p, 'channel-desktop')
  await p.keyboard.up(gate)
  await run(64)
  assert.equal(await mode(p), '提前收束')
  assert.ok(await meter(p).isHidden())
  await reset(p)
  await p.keyboard.down(gate)
  for (let i = 0; i < 25; i++) {
    await run(90)
    if ((await meter(p).isVisible()) && (await progress(p)) === 100) break
  }
  assert.equal(await mode(p), '引导完成')
  assert.equal(await l('#cast-hud .cast-copy i').textContent(), '坠星就绪')
  await snap(p, 'star-ready')
  assert.match(await l('#prompt').textContent(), /松开/)
  assert.doesNotMatch(await l('#notice').textContent(), /蓄力/)
  await p.keyboard.up(gate)
  await run(64)
  assert.equal(await mode(p), '已收束')
  assert.ok(await meter(p).isHidden())
  await run(4000)
  assert.ok(await l('#cast-hud').isHidden())
  await l('#layout-open').click()
  await l('#load-query').fill('连招')
  assert.equal(await l('.bank-item .combo-mark').count(), 4)
  assert.equal(await l('.bank-item').count(), 4)
  for (const [term, count] of [
    ['蓄力', 2],
    ['引导', 4],
    ['大招', 8],
    ['奥义', 8],
  ]) {
    await l('#load-query').fill(term)
    assert.equal(await l('.bank-item').count(), count, term)
  }
  await l('#load-grid [data-place="0"] .load-item').click()
  await l('.bank-item[data-offer=astral_gate]').click()
  await l('#load-save').click()
  const moved = slot(p, 'astral_gate')
  assert.equal(await moved.locator('kbd').textContent(), '1')
  assert.ok(await moved.locator('.ultimate-mark').isVisible())
  assert.equal(await moved.locator('.mode-mark').textContent(), '引')
  await reset(p)
  await cast('1', 96)
  await checkCard(p, 'astral_gate')
  await p.close()
  console.log('✓ 引导提前或完整收束，说明自动收起，八个奥义可搜索，换槽后保留实际类型与键位')

  for (const [width, height] of [
    [390, 844],
    [852, 393],
    [320, 568],
    [480, 320],
  ]) {
    const phone = await open(width, height, true)
    await selectJob(phone, 'archer')
    await slot(phone, 'full_draw').tap()
    const box = await phone.locator('#selected-cast').boundingBox()
    const touch = await phone.context().newCDPSession(phone)
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
    })
    await phone.clock.runFor(180)
    assert.equal(await mode(phone), '蓄力中')
    await checkDescriptions(phone)
    await checkBounds(phone)
    await phone.clock.runFor(240)
    assert.equal(await mode(phone), '已蓄满')
    assert.equal(await phone.locator('#selected-cast span').textContent(), '松开')
    await snap(phone, 'charge-' + width)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await phone.clock.runFor(64)
    assert.equal(await mode(phone), '满蓄释放')
    assert.ok(await meter(phone).isHidden())
    if (width === 390) {
      await reset(phone)
      await slot(phone, 'sun_arrow').tap()
      await phone.locator('#selected-cast').tap()
      await phone.clock.runFor(730)
      assert.match(await phone.locator('#cast-hint').textContent(), /再点 · /)
      await phone.locator('#selected-cast').tap()
      await phone.clock.runFor(48)
      assert.ok(await phone.locator('#cast-hint').isHidden())
    }
    await phone.close()
  }
  assert.deepEqual(errors, [])
  console.log('✓ 手机横竖屏 4 种尺寸下触控蓄力、松手释放，说明避开 AI、连击与操作区')
} finally {
  await browser.close()
}
