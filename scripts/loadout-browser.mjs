/** Drive physical keys, drag gestures, persistence and touch fallback through the built UI. */
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
const file = (name) => pathToFileURL(resolve('dist/offline/' + name + '.html')).href
const folder = resolve('artifacts/browser/loadout')
await mkdir(folder, { recursive: true })
const browser = await chromium.launch({ channel: process.env.PW_BROWSER || 'chrome', headless: true })
const errors = []
function watch(p) {
  p.setDefaultTimeout(5500)
  p.on('pageerror', (err) => errors.push(err.message))
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  return p
}
try {
  const page = watch(await browser.newPage({ offline: true, viewport: { width: 1366, height: 768 } }))
  const player = file('BattleKit-Play') + '#id=fireball'
  const l = (s) => page.locator(s)
  const key = (s) => page.keyboard.press(s)
  const click = (s) => l(s).click()
  const slot = (i) => '#slots [data-place="' + i + '"]'
  const cell = (i) => '#load-grid [data-place="' + i + '"] .load-item'
  const bind = (i) => '[data-binding="' + i + '"]'
  const layout = () => l('#slots kbd').allTextContents()
  const selected = () => l('#skill-name').getAttribute('data-current')
  const skill = (i) => l(slot(i)).getAttribute('data-skill-id')
  const rekey = async (i, k) => {
    await click(bind(i))
    await key(k)
  }
  const drag = async (from, to) => {
    const center = async (s) => {
      const el = l(s)
      await el.scrollIntoViewIfNeeded()
      const box = await el.boundingBox()
      return [box.x + box.width / 2, box.y + box.height / 2]
    }
    const a = await center(from),
      b = await center(to)
    await page.mouse.move(...a)
    await page.mouse.down()
    await page.mouse.move(...b, { steps: 8 })
    assert.equal(await l('.drag-ghost').count(), 1)
    assert.equal(await l('.drop-ready').count(), 1)
    await page.mouse.up()
    assert.equal(await l('.drag-ghost').count(), 0)
  }
  await page.goto(player)
  await l(slot(11)).waitFor()
  const keys = [...'1234~QEFZXCV']
  assert.deepEqual(await layout(), keys)
  for (const [code, index] of [
    ['w', 0],
    ['a', 1],
    ['s', 2],
    ['d', 3],
    ['ArrowRight', 3],
    ['ArrowUp', 0],
    ['ArrowLeft', 1],
    ['ArrowDown', 2],
  ]) {
    await page.keyboard.down(code)
    assert.equal(await l('#stick span:nth-child(' + (index + 1) + ').pressed').count(), 1)
    await page.keyboard.up(code)
    assert.equal(await l('#stick .pressed').count(), 0)
  }
  await key('5')
  await page.waitForTimeout(180)
  assert.equal(await l('#slots .casting').count(), 0)
  assert.equal(await l('#damage').textContent(), '0')
  for (const k of ['Backquote', 'Shift+Backquote']) {
    await key('r')
    await key(k)
    await l(slot(4) + '.casting').waitFor()
    assert.equal(await skill(4), 'frost_nova')
    assert.equal(await selected(), 'fireball')
  }
  await key('r')
  await click('#layout-open')
  await l('#load-grid .load-item').first().waitFor()
  assert.equal(await l('#load-grid .load-cell').count(), 12)
  assert.equal(await l('.bank-item').count(), 19)
  await page.screenshot({ path: resolve(folder, 'panel.png') })
  await click(bind(4))
  for (const k of ['w', 'a', 's', 'd', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'r', 'Tab']) {
    await key(k)
    assert.equal(await l(bind(4) + '.recording-key').count(), 1, k)
    assert.match(await l('#load-info').innerText(), /移动|重置|单个/)
  }
  await key('Escape')
  assert.equal(await l('#loadout[open]').count(), 1)
  assert.equal(await l(bind(4)).innerText(), '~')
  await rekey(0, 'Backquote')
  assert.equal(await l(bind(0)).innerText(), '~')
  assert.equal(await l(bind(4)).innerText(), '1')
  await click('#load-cancel')
  assert.deepEqual(await layout(), keys)
  console.log('✓ 12 格实按 ~ 和 Shift+~ 均施放冰霜新星，5 留空，WASD、方向键、R 均受保护，冲突交换可取消')
  await drag(slot(0), slot(1))
  assert.equal(await selected(), 'fireball')
  assert.equal(await skill(1), 'fireball')
  assert.equal(await skill(0), 'ember_dash')
  assert.deepEqual(await layout(), keys)
  await page.reload()
  await l(slot(11)).waitFor()
  assert.equal(await skill(1), 'fireball')
  await click('#layout-open')
  await l('#load-query').fill('returning_sword')
  assert.equal(await l('.bank-item').count(), 1)
  await drag('.bank-item img', cell(3))
  await l('#load-query').fill('')
  await drag(cell(3), cell(4))
  assert.equal(await l(cell(4)).getAttribute('data-offer'), 'returning_sword')
  assert.equal(await l(cell(3)).getAttribute('data-offer'), 'frost_nova')
  await click(cell(0))
  await click('#load-remove')
  await rekey(4, 'p')
  await rekey(1, 'Backquote')
  assert.equal(await l(bind(1)).innerText(), '~')
  await click(cell(1))
  await click('#load-next')
  await click(cell(4))
  assert.match(await l('#load-next').innerText(), /P.*御剑归锋/)
  await click(cell(4))
  await click('#load-demo')
  await click('#load-next')
  await click(cell(1))
  await click('#load-keys')
  await rekey('counter', 'u')
  await rekey('dodge', 'o')
  await rekey('combo', 'm')
  assert.match(await l('#load-path').innerText(), /御剑归锋.*追焰火球/)
  await click('#load-save')
  assert.match(await l('#notice').innerText(), /已保存/)
  await key('r')
  await page.reload()
  await l('#slots .empty').waitFor()
  assert.equal(await skill(0), null)
  assert.equal(await skill(4), 'returning_sword')
  assert.equal(await l('[data-action=counter] kbd').textContent(), 'U')
  assert.equal(await l('[data-action=dodge] kbd').textContent(), 'O')
  assert.equal(await l('#fire-combo kbd').textContent(), 'M')
  await key('Shift+Tab')
  assert.equal(await selected(), 'poison_mist')
  await key('Tab')
  assert.equal(await selected(), 'fireball')
  await key('Backquote')
  await l(slot(1) + '.casting').waitFor()
  await page.waitForFunction(() => document.querySelector('#slots .follow kbd')?.textContent === 'P')
  await key('r')
  await key('p')
  await l(slot(4) + '.casting').waitFor()
  await key('r')
  await key('o')
  await l('[data-action=dodge].cooling').waitFor()
  await key('r')
  await key('u')
  await l('[data-action=counter].cooling').waitFor()
  await key('r')
  await key('m')
  await l(slot(4) + '.casting').waitFor()
  await l(slot(1) + '.casting').waitFor()
  await key('r')
  await click(slot(0))
  assert.equal(await l('#load-grid .picked').getAttribute('data-place'), '0')
  await click('#load-default')
  await click('#load-save')
  assert.deepEqual(await layout(), keys)
  assert.equal(await skill(0), 'fireball')
  assert.equal(await l('[data-action=counter] kbd').textContent(), 'J')
  console.log(
    '✓ HUD 换位、搜索拖放、保留空槽并跳过、技能与操作改键、下一招及循环演示、R 和刷新保留、恢复默认',
  )
  await page.close()
  const phone = watch(
    await browser.newPage({
      offline: true,
      hasTouch: true,
      isMobile: true,
      viewport: { width: 390, height: 844 },
    }),
  )
  await phone.goto(player)
  const tap = (s) => phone.locator(s).tap()
  await tap('#layout-open')
  await tap(cell(11))
  await phone.locator('#load-query').fill('whirlwind')
  await tap('.bank-item span')
  await tap('#load-save')
  assert.equal(await phone.locator(slot(11)).getAttribute('data-skill-id'), 'whirlwind')
  await tap(slot(11))
  assert.equal(await phone.locator('#skill-name').getAttribute('data-current'), 'whirlwind')
  await tap('[data-action=attack]')
  await phone.locator(slot(11) + '.casting').waitFor()
  await tap('#reset')
  await tap('#layout-open')
  await phone.locator('#load-query').fill('marked_blades')
  const from = await phone.locator('.bank-item img').boundingBox()
  const to = await phone.locator(cell(4)).boundingBox()
  const touch = await phone.context().newCDPSession(phone)
  const point = (r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 })
  const send = (type, ...touchPoints) => touch.send('Input.dispatchTouchEvent', { type, touchPoints })
  await send('touchStart', point(from))
  const a = point(from),
    b = point(to)
  for (let i = 1; i <= 12; i++)
    await send('touchMove', { x: a.x + ((b.x - a.x) * i) / 12, y: a.y + ((b.y - a.y) * i) / 12 })
  await phone.waitForTimeout(95)
  await send('touchEnd')
  await phone.locator(cell(4) + '[data-offer="marked_blades"]').waitFor()
  await tap('#load-save')
  assert.equal(await phone.locator(slot(4)).getAttribute('data-skill-id'), 'marked_blades')
  await phone.close()
  console.log('✓ 390 × 844 触屏点选装备、拖动图标和金色施放键')
  const editor = watch(await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } }))
  await editor.goto(file('BattleKit'))
  const open = async () => {
    const [popup] = await Promise.all([
      editor.waitForEvent('popup'),
      editor.getByRole('button', { name: '试玩', exact: true }).click(),
    ])
    watch(popup)
    await popup.locator(slot(11)).waitFor()
    assert.ok(await popup.evaluate(() => !window.opener))
    return popup
  }
  const popup = await open()
  await popup.locator('#layout-open').click()
  await popup.locator(bind(4)).click()
  await popup.keyboard.press('p')
  await popup.locator('#load-save').click()
  await popup.locator('#notice').filter({ hasText: '已保存' }).waitFor()
  await popup.reload()
  await popup.locator(slot(11)).waitFor()
  assert.equal(await popup.locator(slot(4) + ' kbd').innerText(), 'P')
  await popup.locator('#layout-open').click()
  await popup.locator(bind(4)).click()
  await popup.keyboard.press('u')
  await popup.locator('#load-save').click()
  await popup.locator('#notice').filter({ hasText: '已保存' }).waitFor()
  await popup.close()
  await editor.reload()
  const reopened = await open()
  assert.equal(await reopened.locator(slot(4) + ' kbd').innerText(), 'U')
  await reopened.close()
  await editor.close()
  console.log('✓ 编辑器离线快照改键、刷新试玩后再保存、关闭并刷新编辑器后仍保留')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
