import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { activeSkill, storeDraft } from './editor-test-helpers.mjs'

const browser = await chromium.launch({
  channel: process.env.PW_BROWSER || 'chrome',
  headless: true,
  args: ['--mute-audio'],
})
try {
  const context = await browser.newContext({
    viewport: { width: 1460, height: 895 },
    offline: true,
    // Reproduce a desktop with Windows animation effects switched off.
    reducedMotion: 'reduce',
  })
  const p = await context.newPage()
  p.setDefaultTimeout(5000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  const button = (name) => p.getByRole('button', { name, exact: true }).first()
  const field = (name) => p.getByLabel(name, { exact: true })
  const event = (id) => p.locator('.bktl-clip[data-event-id="' + id + '"]')
  const grip = (id) => p.locator('[data-trim-id="' + id + '"]')
  const frame = () => field('当前世界帧').inputValue()
  const change = async (name, n) => {
    await field(name).fill(String(n))
    await field(name).press('Enter')
  }
  const drag = async (el, dx, yEnd) => {
    const b = await el.boundingBox()
    const x = b.x + b.width / 2,
      y = b.y + b.height / 2
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(x + dx, yEnd ?? y, { steps: 12 })
    await p.mouse.up()
  }
  const url = pathToFileURL(resolve('releases/BattleKit.html')).href
  await p.goto(url)
  await button('七锋归一').click()
  const sparks = p.locator('[data-event-id="spark"],[data-repeat-of="spark"]')
  const samples = await sparks.evaluateAll((list) =>
    list.map((b) => {
      const { x, width } = b.getBoundingClientRect()
      return { t: Number(b.dataset.worldFrame), x, width }
    }),
  )
  assert.deepEqual(
    samples.map((s) => s.t),
    [33, 34, 38, 41, 48, 50, 51],
  )
  const expected = ((samples[6].x - samples[0].x) * 9) / 18
  assert.ok(samples.every(({ width }) => Math.abs(width - expected) < 0.2))
  await sparks.nth(3).click()
  assert.equal(await frame(), '41')
  console.log('✓ 连续触发的命中火花重叠时仍各占 9 帧，可逐次定位')
  await button('裂地重击').click()
  const generated = []
  for (const [source, point] of [
    ['heavy', 'hit'],
    ['massive', 'applied'],
  ]) {
    const before = (await activeSkill(p)).steps
    await event(source).click()
    await field('新增事件的触发点').selectOption(point)
    await button('关联事件').click()
    await p.locator('.op-card').filter({ hasText: 'HitStop' }).click()
    const after = (await activeSkill(p)).steps
    const added = Object.keys(after).filter((k) => !Object.hasOwn(before, k))
    assert.equal(added.length, 1)
    const id = added[0]
    assert.equal(after[id].on, source + '.' + point)
    assert.equal(after[id].start, undefined)
    generated.push(id)
  }
  await storeDraft(p)
  await p.reload()
  const savedHeavy = (await activeSkill(p)).steps
  assert.deepEqual(
    generated.map((id) => savedHeavy[id].on),
    ['heavy.hit', 'massive.applied'],
  )
  console.log('✓ 裂地重击只选来源、触发点和命令，保存重载后自动生成的 heavy.hit 和 massive.applied 均保留')
  await button('焰影突斩').click()
  const original = await activeSkill(p)
  await event('stop').click()
  const stop = await event('stop').boundingBox(),
    kick = await event('lunge_hit').boundingBox()
  assert.ok(Math.abs(stop.x - kick.x) < 1)
  assert.ok(Math.abs(kick.width / stop.width - 9 / 2) < 0.02)
  const ruler = p.locator('.bktl-ruler')
  const hold = p.getByRole('group', { name: '顿帧逐帧核对' })
  await hold.getByText('停住 W18').click()
  assert.equal(await frame(), '18')
  assert.match(await p.locator('.pose-hold').innerText(), /F17.*1\/2/)
  await hold.getByText('末帧 W19').click()
  assert.equal(await frame(), '19')
  assert.match(await p.locator('.pose-hold').innerText(), /F17.*2\/2/)
  await hold.getByText('恢复 W20').click()
  assert.equal(await frame(), '20')
  assert.equal(await ruler.getAttribute('aria-valuenow'), '18')
  assert.equal(await p.locator('.pose-hold').count(), 0)
  const speed = field('播放速度')
  await speed.selectOption('0.5')
  await button('0.25× 慢看').click()
  await button('结束慢看').waitFor()
  assert.equal(await speed.inputValue(), '0.25')
  assert.ok(await button('循环播放').isDisabled())
  await button('播放 (空格)').waitFor()
  assert.equal(await frame(), '27')
  assert.equal(await speed.inputValue(), '0.5')
  assert.equal(await button('循环播放').getAttribute('aria-pressed'), 'true')
  await button('0.25× 慢看').click()
  await button('结束慢看').click()
  assert.equal(await speed.inputValue(), '0.5')
  assert.ok(await button('显示设置').isVisible())
  assert.deepEqual(await activeSkill(p), original)
  await speed.selectOption('1')
  console.log('✓ 顿帧末帧与恢复可定位。局部慢看自动停止，手动停止也恢复原速、循环和显示')
  await event('stop').click()
  for (const [w, a] of [
    [18, 17],
    [19, 17],
    [20, 18],
  ]) {
    await ruler.press('ArrowRight')
    assert.equal(await frame(), String(w))
    assert.equal(await ruler.getAttribute('aria-valuenow'), String(a))
  }
  await ruler.press('ArrowLeft')
  assert.equal(await frame(), '19')
  await event('stop').click()
  await drag(grip('stop'), stop.width * 1.5)
  const changed = await activeSkill(p)
  await hold.getByText('恢复 W23').waitFor()
  assert.deepEqual(changed.steps, { ...original.steps, stop: { ...original.steps.stop, ticks: 5 } })
  assert.equal(await field('技能总帧数').inputValue(), '38')
  await button('撤销 (Ctrl+Z)').click()
  assert.deepEqual((await activeSkill(p)).steps, original.steps)
  await event('lunge_hit').click()
  await grip('lunge_hit').press('ArrowRight')
  assert.equal(await field('持续帧数').inputValue(), '10')
  await button('撤销 (Ctrl+Z)').click()
  await event('lunge_hit').click()
  await drag(grip('lunge_hit'), kick.width / 3)
  assert.deepEqual((await activeSkill(p)).steps.lunge_hit, { ...original.steps.lunge_hit, ticks: 12 })
  await button('撤销 (Ctrl+Z)').click()
  console.log('✓ 持续条按 2:9 绘制，逐帧穿过 W18、W19 的停顿，鼠标拖右端和键盘只改 ticks，撤销不改监听')
  const canvas = p.locator('.canvas-wrap canvas')
  // Measure signed camera travel, excluding push-in. A different static image alone isn't a shake.
  const trackCamera = (surface) =>
    surface.evaluate((c) => {
      const ctx = c.getContext('2d')
      const draw = ctx.drawImage
      const ellipse = ctx.ellipse
      window.travel = []
      window.feet = []
      ctx.drawImage = function (image, ...args) {
        if (args.length === 4 && image.naturalWidth > 500) {
          const m = this.getTransform()
          const mid = c.clientWidth / 2
          window.travel.push(((m.a * mid + m.e) * c.clientWidth) / c.width - mid)
          window.feet = []
        }
        return draw.call(this, image, ...args)
      }
      ctx.ellipse = function (x, y, rx, ry, ...rest) {
        if (rx > 6 && Math.abs(ry / rx - 0.073 / 0.4) < 1e-5) window.feet.push(x)
        return ellipse.call(this, x, y, rx, ry, ...rest)
      }
    })
  await trackCamera(canvas)
  const clearTravel = () =>
    p.evaluate(() => {
      window.travel.length = 0
    })
  const movement = (page = p) =>
    page.evaluate(() => Math.max(...window.travel, 0) - Math.min(...window.travel, 0))
  const measureDash = async () => {
    await clearTravel()
    for (const t of [17, 18, 19, 20, 21, 22, 23, 24, 25, 26]) await change('当前世界帧', t)
    return movement()
  }
  await event('lunge_hit').click()
  await change('当前世界帧', 16)
  const fullTravel = await measureDash()
  assert.ok(fullTravel > 12 && fullTravel < 15, '突斩 886px 画幅下的横向往返位移异常 ' + fullTravel)
  await change('当前世界帧', 17)
  const pose = () => p.evaluate(() => ({ background: window.travel.at(-1), feet: window.feet }))
  const hit = await pose()
  await button('下一帧 (→)').click()
  await button('下一帧 (→)').click()
  const rebound = await pose()
  assert.equal(await frame(), '19')
  assert.ok(rebound.background - hit.background > 10 && rebound.background - hit.background < 12)
  assert.ok(hit.feet.length >= 2 && hit.feet.length === rebound.feet.length)
  assert.ok(
    rebound.feet.every((x, i) => x - hit.feet[i] > 6),
    JSON.stringify({ hit, rebound }),
  )
  console.log(
    '✓ 系统减少动态效果时，W17 到 W19 的角色与背景同步反向移动，背景位移',
    (rebound.background - hit.background).toFixed(1),
    'px',
  )
  await drag(p.getByRole('separator').first(), 0, 385)
  const shortTravel = await measureDash()
  assert.ok(Math.abs(shortTravel - fullTravel) < 0.1, '竖向拖动不应压缩横向震动')
  await clearTravel()
  await button('从头播放 (R)').click()
  await p.waitForFunction(() => Number(document.querySelector('[aria-label="当前世界帧"]').value) >= 28)
  await button('暂停 (空格)').click()
  const travel = await movement()
  assert.ok(travel > 5 && travel < 15, '正常播放时横向往返幅度异常 ' + travel)
  await drag(p.getByRole('separator').first(), 0, 565)
  console.log('✓ 原速播放能看到往返，横向位移不随时间轴高度变化')
  const error = async (reset = false) =>
    canvas.evaluate((c, reset) => {
      const data = c.getContext('2d').getImageData(0, 0, c.width, Math.floor(c.height * 0.2)).data
      if (reset) window.refPixels = data
      let sum = 0
      for (let i = 0; i < data.length; i++) sum += Math.abs(data[i] - window.refPixels[i])
      return sum / data.length
    }, reset)
  const toggle = async (name) => {
    await button('显示设置').click()
    await p.getByRole('switch', { name }).click()
    await p.keyboard.press('Escape')
  }
  async function checkTraining(enabled) {
    const opened = p.waitForEvent('popup')
    await button('试玩').click()
    const player = await opened
    try {
      player.setDefaultTimeout(5500)
      await player.locator('#arena:not([inert])').waitFor()
      assert.ok(await player.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches))
      const motion = player.locator('#motion')
      assert.equal(await motion.getAttribute('aria-pressed'), String(enabled))
      await trackCamera(player.locator('#scene'))
      await player.locator('[data-action=attack]').click()
      await player.waitForFunction(() => Number(document.getElementById('damage').textContent) >= 186)
      await player.waitForTimeout(310)
      const pixels = await movement(player)
      assert.ok(enabled ? pixels > 5 && pixels < 15 : pixels < 0.01, '试玩横向震屏 ' + pixels)
      await motion.click()
      assert.equal(await motion.getAttribute('aria-pressed'), String(!enabled))
      await player.locator('#settings').click()
      const setting = player.locator('#motion-setting')
      assert.equal(await setting.isChecked(), !enabled)
      await setting.click()
      await player.locator('#cancel').click()
      assert.equal(await motion.getAttribute('aria-pressed'), String(enabled))
      await player.setViewportSize({ width: 961, height: 720 })
      const score = await player.locator('.score').boundingBox()
      const options = await player.locator('.options').boundingBox()
      assert.ok(score.x + score.width <= options.x, '试玩震屏开关不能挤到计分区')
      console.log(
        '✓ 试玩继承编辑器震屏',
        enabled ? '开' : '关',
        '往返位移',
        pixels.toFixed(2),
        'px，演武场也能独立切换',
      )
    } finally {
      await player.close()
    }
  }
  await checkTraining(true)
  await event('lunge_hit').click()
  await toggle('震屏与推近')
  await checkTraining(false)
  await error(true)
  await toggle('震屏与推近')
  const normal = await error()
  assert.ok(normal > 3, '命中时远处背景必须跟着镜头移动')
  await change('震动强度', 0)
  await change('推近比例', 0)
  assert.ok((await error()) < 1)
  await clearTravel()
  await change('震动强度', 1)
  await p.waitForFunction(() => Math.max(...window.travel) > 6 && Math.min(...window.travel) < -6)
  await p.waitForTimeout(490)
  const shift = await error()
  assert.ok(shift > 3)
  await change('震动强度', 0)
  await change('推近比例', 0.12)
  await p.waitForTimeout(600)
  const punch = await error()
  assert.ok(punch > 3)
  await toggle('技能特效')
  assert.ok((await error()) > 3, '关闭特效仍能检查镜头')
  await toggle('技能特效')
  await toggle('震屏与推近')
  await button('开启震屏并试震').waitFor()
  assert.ok((await error()) < 1)
  await button('开启震屏并试震').click()
  await p.waitForTimeout(600)
  assert.ok((await error()) > 3)
  await p.emulateMedia({ reducedMotion: 'no-preference' })
  console.log('✓ 同一帧单独检查横震和推近，修改强度自动试震。手动关闭时静止，预览区可一键开启并试震')
  await change('震动强度', 1)
  await change('持续帧数', 24)
  await change('当前世界帧', 0)
  const saved = (await activeSkill(p)).steps
  await error(true)
  await button('试震').click()
  await p.waitForFunction(() => {
    const c = document.querySelector('.canvas-wrap canvas')
    const data = c.getContext('2d').getImageData(0, 0, c.width, Math.floor(c.height * 0.2)).data
    let sum = 0
    for (let i = 0; i < data.length; i += 8) sum += Math.abs(data[i] - window.refPixels[i])
    return (sum * 8) / data.length > 3
  })
  await p.waitForTimeout(800)
  assert.ok((await error()) < 1)
  assert.equal(await frame(), '0')
  assert.deepEqual(await p.locator('.meters b').allTextContents(), ['0', '0'])
  assert.deepEqual((await activeSkill(p)).steps, saved)
  console.log('✓ 试震后恢复原画面，世界帧、命中、伤害和作者配置保持不变')
  // Compare the rendered green health bar and the hero sprite relative to its ground position.
  const anchor = async () =>
    canvas.evaluate((c) => {
      const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      let count = 0,
        first = Infinity,
        last = -Infinity
      for (let y = 0; y < c.height; y++)
        for (let x = 0; x < c.width * 0.4; x++) {
          const i = (y * c.width + x) * 4
          if (data[i] === 68 && data[i + 1] === 230 && data[i + 2] === 196) {
            count++
            first = Math.min(y, first)
            last = Math.max(y, last)
          }
        }
      return { count, first, last, height: c.height }
    })
  const before = await anchor()
  await drag(p.getByRole('separator').first(), 0, 385)
  await p.waitForTimeout(110)
  const after = await anchor()
  assert.ok(before.count > 0 && after.count > 0)
  assert.ok(before.height - after.height > 100)
  assert.ok(
    Math.abs((before.height - after.height) * 0.752 - before.first + after.first) <= 2,
    JSON.stringify({ before, after }),
  )
  console.log('✓ 调整时间轴高度，角色与站位同步，固定画幅中的血条到地面距离不变')
  await storeDraft(p)
  await toggle('震屏与推近')
  await p.reload()
  await button('开启震屏并试震').click()
  await p.reload()
  await button('预览区试震').waitFor()
  const standalone = await context.newPage()
  standalone.setDefaultTimeout(5500)
  await standalone.setViewportSize({ width: 390, height: 844 })
  await standalone.goto(pathToFileURL(resolve('dist/offline/BattleKit-Play.html')).href)
  await standalone.locator('#settings').click()
  const setting = standalone.locator('#motion-setting')
  assert.equal(await setting.isChecked(), false)
  await setting.click()
  await standalone.locator('#cancel').click()
  assert.equal(await standalone.locator('#motion').getAttribute('aria-pressed'), 'true')
  assert.deepEqual(errors, [])
  console.log('✓ 刷新保留编辑器镜头选择。独立演武场默认跟随系统，手机可从训练设置单独开启')
} finally {
  await browser.close()
}
