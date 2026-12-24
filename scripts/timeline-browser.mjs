import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { activeSkill } from './editor-test-helpers.mjs'

const browser = await chromium.launch({
  channel: process.env.PW_BROWSER || 'chrome',
  headless: true,
  args: ['--mute-audio'],
})
const url = pathToFileURL(resolve('releases/BattleKit.html')).href
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, offline: true })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(5000)
  const button = (name) => p.getByRole('button', { name, exact: true })
  const field = (name) => p.getByLabel(name, { exact: true })
  const event = (id) => p.locator('.bktl-clip[data-event-id="' + id + '"]')
  const linked = (id) => event(id).locator('.bktl-linked-label')
  const frame = () => field('当前世界帧').inputValue()
  const query = async (text) => {
    await button('搜索时间轴事件').click()
    await field('查找时间轴事件').fill(text)
  }
  const change = async (name, value) => {
    await field(name).fill(String(value))
    await field(name).press('Enter')
  }
  const undo = () => button('撤销 (Ctrl+Z)').click()
  await p.goto(url)
  const docs = (await readdir('content/skills')).filter((f) => f.endsWith('.json'))
  let total = 0,
    links = 0
  for (const file of docs) {
    const { name, steps } = JSON.parse(await readFile(resolve('content/skills', file), 'utf8'))
    await button(name).first().click()
    const rendered = await p
      .locator('.bktl-clip[data-locked=false]')
      .evaluateAll((nodes) => nodes.map((e) => [e.dataset.eventId, e.dataset.link ?? '']))
    const anonymous = await p
      .locator('.bktl-clip[data-locked=false][data-point=true]')
      .evaluateAll((nodes) => nodes.filter((e) => !e.textContent.trim()).map((e) => e.dataset.eventId))
    assert.deepEqual(anonymous, [], name + ' 的瞬时事件应可直接读到名称')
    assert.deepEqual(
      rendered.sort(),
      Object.entries(steps)
        .map(([k, s]) => [k, s.on ?? ''])
        .sort(),
      name,
    )
    total += rendered.length
    links += rendered.filter(([, s]) => s).length
  }
  console.log('✓ 离线时间轴逐项核对', docs.length, '招，', total, '个事件，其中', links, '个关联事件')
  await button('焰影突斩').first().click()
  const original = await activeSkill(p)
  for (const id of ['stop', 'lunge_hit']) {
    assert.ok(
      await event(id).evaluate((el) => {
        const v = el.closest('.bktl-viewport').getBoundingClientRect(),
          r = el.getBoundingClientRect()
        return r.top >= v.top && r.bottom <= v.bottom && r.left >= v.left && r.right <= v.right
      }),
      '无需滚动即可找到 ' + id,
    )
  }
  await linked('stop').click()
  assert.equal(await frame(), '17')
  assert.equal(await field('持续帧数').inputValue(), '2')
  assert.equal(await field('监听事件').inputValue(), 'strike.applied')
  await button('添加事件').click()
  assert.equal(await p.locator('.op-card').count(), 1)
  assert.match(await p.locator('.op-card').innerText(), /HitStop/)
  await p.keyboard.press('Escape')
  await linked('lunge_hit').click()
  assert.equal(await field('震动强度').inputValue(), '0.24')
  assert.equal(await field('推近比例').inputValue(), '0.01')
  assert.equal(await field('持续帧数').inputValue(), '9')
  await query('strike.applied')
  assert.equal(await p.locator('.bktl-linked').count(), 6)
  await field('查找时间轴事件').fill('顿帧')
  await field('查找时间轴事件').press('Enter')
  await button('查看触发源').click()
  assert.equal(await event('strike').getAttribute('aria-pressed'), 'true')
  assert.equal(await field('查找时间轴事件').count(), 0)
  await event('stop').click()
  await change('持续帧数', 5)
  assert.match(await linked('stop').innerText(), /5 帧/)
  assert.deepEqual((await activeSkill(p)).steps.stop, { ...original.steps.stop, ticks: 5 })
  await undo()
  assert.deepEqual((await activeSkill(p)).steps, original.steps)
  await button('停用「顿帧」轨道').click()
  assert.match(await linked('stop').innerText(), /已停用/)
  await button('启用「顿帧」轨道').click()
  assert.match(await linked('stop').innerText(), /W17/)
  await undo()
  await undo()
  await event('cut').click()
  await change('半径', 0.3)
  assert.match(await linked('stop').innerText(), /未触发/)
  assert.match(await linked('lunge_hit').innerText(), /未触发/)
  await undo()
  assert.match(await linked('stop').innerText(), /W17/)
  await event('cut').click()
  await change('事件开始帧', 20)
  assert.equal(await p.locator('.bktl-linked[data-link="strike.applied"][data-world-frame="20"]').count(), 6)
  await event('stop').click()
  assert.equal(await frame(), '20')
  assert.deepEqual((await activeSkill(p)).steps.stop, original.steps.stop)
  await undo()
  console.log('✓ 直接编辑顿帧与震屏、按信号查找、定位上游、撤销及轨道开关，监听关系不变')
  await button('裂地重击').first().click()
  await query('场景暗化')
  await field('查找时间轴事件').press('Enter')
  assert.equal(await frame(), '23')
  assert.equal(await field('暗化强度').inputValue(), '0.7')
  await field('查找时间轴事件').press('Escape')
  const before = await frame()
  await query('震屏')
  await button('未触发').click()
  assert.equal(await p.locator('.bktl-linked').count(), 1)
  await linked('tap_view').click()
  assert.equal(await frame(), before)
  assert.equal(await field('监听事件').inputValue(), 'less.applied')
  await button('退出时间轴搜索').click()
  await button('闪电风暴').first().click()
  await event('scan').click()
  const times = p.getByRole('group', { name: '预演触发帧' }).getByRole('button')
  assert.deepEqual(await times.allTextContents(), ['W32', 'W50', 'W68', 'W86', 'W104', 'W122'])
  await p.locator('[data-repeat-of="scan"]').last().click()
  assert.equal(await frame(), '122')
  await times.nth(2).click()
  assert.equal(await frame(), '68')
  await event('storm_view').click()
  assert.deepEqual(await times.allTextContents(), ['W32', 'W122'])
  console.log('✓ 轻击分支未执行仍可编辑，落雷多次触发、世界帧定位和震屏最小间隔')
  await button('焰影突斩').first().click()
  await event('strike').click()
  await field('新增事件的触发点').selectOption('applied')
  await button('关联事件').click()
  await field('搜索命令').fill('顿帧')
  await p.locator('.op-card').filter({ hasText: 'HitStop' }).click()
  const added = p.locator('.bktl-linked[aria-pressed=true]')
  assert.equal(await added.getAttribute('data-link'), 'strike.applied')
  assert.equal(await added.getAttribute('data-world-frame'), '17')
  await undo()
  assert.equal(await p.locator('.bktl-linked').count(), 7)
  assert.deepEqual(errors, [])
  console.log('✓ 从时间轴直接添加关联顿帧并留在时间轴')
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    offline: true,
  })
  phone.setDefaultTimeout(5000)
  await phone.goto(url)
  await phone.locator('[data-event-id="stop"] .bktl-linked-label').tap()
  assert.equal(await phone.getByLabel('持续帧数', { exact: true }).inputValue(), '2')
  assert.equal(await phone.getByLabel('当前世界帧', { exact: true }).inputValue(), '17')
  console.log('✓ 窄屏点选关联事件')
} finally {
  await browser.close()
}
