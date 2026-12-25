import { activeSkill, storeDraft } from './editor-test-helpers.mjs'
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'
import sharp from 'sharp'
import { chromium } from 'playwright'
import { preview } from 'vite'

const out = resolve('artifacts/browser/design')
await mkdir(out, { recursive: true })
const browser = await chromium.launch({ channel: process.env.PW_BROWSER || 'chrome', headless: true })
const errors = [],
  network = []
let ed, host
const button = (name, p = ed) => p.getByRole('button', { name, exact: true })
const label = (name, p = ed) => p.getByLabel(name, { exact: true })
const set = async (name, value) => {
  const input = label(name)
  await input.fill(String(value))
  await input.press('Enter')
}
const snap = async (name, p = ed) => {
  if (p === ed) await p.locator('.toast').waitFor({ state: 'hidden' })
  await p.evaluate(() => document.fonts.ready)
  await p.screenshot({ path: resolve(out, name + '.png') })
}
const active = () => activeSkill(ed)
const store = () => ed.evaluate(() => JSON.parse(localStorage.getItem('battlekit.skill-library.1')))
const download = async (name) => {
  const pending = ed.waitForEvent('download')
  await button(name).click()
  const d = await pending
  const file = resolve(out, d.suggestedFilename())
  await d.saveAs(file)
  return { file, buf: await readFile(file) }
}
const output = async (type) => {
  await button('导出').click()
  await ed.locator('.format-options button').filter({ hasText: type }).click()
  return download('下载文件')
}
const frame = async (index, page = ed) => {
  await page.waitForFunction((n) => window.__frames?.includes(n), index, { timeout: 4500 })
}
async function setup(offline) {
  const ctx = await browser.newContext({ offline, viewport: { width: 1440, height: 920 } })
  ctx.setDefaultTimeout(5500)
  ctx.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)))
  if (offline)
    ctx.on('request', (req) => {
      if (/^https?:/.test(req.url())) network.push(req.url())
    })
  await ctx.addInitScript(() => {
    // Test-only observer: the renderer must sample the correct cell on the actual combat canvas.
    const original = CanvasRenderingContext2D.prototype.drawImage
    window.__frames = []
    CanvasRenderingContext2D.prototype.drawImage = function (img, ...args) {
      if (
        this.canvas.matches('.canvas-wrap canvas,#scene') &&
        img.naturalWidth === 122 &&
        img.naturalHeight === 61 &&
        args.length === 8
      )
        window.__frames.push(args[0])
      return original.call(this, img, ...args)
    }
  })
  return ctx
}
async function playback(page, checkEmbedded) {
  await page.locator('#slots button').first().waitFor()
  assert.equal(await page.locator('#skill-name').innerText(), '追焰火球 副本')
  if (checkEmbedded) assert.equal(await page.locator('#battlekit-art').count(), 1)
  await page.waitForTimeout(100)
  await page.locator('[data-action=attack]').click()
  await frame(0, page)
  await frame(61, page)
  await page.waitForFunction(() => Number(document.querySelector('#damage').textContent) > 0)
}
const reload = async (p = ed) => {
  if (p === ed) await storeDraft(p)
  const nav = p.waitForEvent('load')
  await button('清缓存并刷新', p).click()
  await nav
}
try {
  const ctx = await setup(true)
  ed = await ctx.newPage()
  const path = resolve(out, 'local.html')
  const html = await readFile('dist/offline/BattleKit.html', 'utf8')
  const v = html.match(/v\d+\.\d+\.\d+ · [a-f\d]{8}/)?.[0]
  assert.ok(v)
  await writeFile(path, html.replaceAll(v, 'v0.0.0 · 00000000'))
  await ed.goto(pathToFileURL(path).href)
  await button('追焰火球').click()
  await ed.locator('.bktl-clip[data-event-id="gather"]').click()
  const id = 'fx/红青闪 01'
  const cue = label('特效 ID')
  await cue.focus()
  assert.equal(await cue.getAttribute('type'), 'text')
  assert.equal(await cue.getAttribute('list'), null)
  assert.equal(await cue.getAttribute('autocomplete'), 'off')
  assert.equal(await cue.evaluate((input) => input.list), null)
  await snap('cue-text')
  await set('特效 ID', id)
  assert.equal((await active()).steps.gather.cue, id)
  await ed.getByText('未绑定图片 · 使用替代表现').waitFor()
  await button('特效库').click()
  // The custom ID is selected on a second page once the 36 built-in assets fill page one.
  await label('搜索特效').fill('spark')
  await ed.locator('[data-art="spark"]').click()
  await button('复制 ID spark').waitFor()
  const base = { width: 61, height: 61, channels: 4 }
  const sprite = await sharp({ create: { ...base, width: 122, background: '#ef2255' } })
    .composite([{ input: { create: { ...base, background: '#11eeb4' } }, top: 0, left: 61 }])
    .png()
    .toBuffer()
  await label('选择特效图片').setInputFiles({ name: 'myFX.png', mimeType: 'image/png', buffer: sprite })
  await label('资源 ID').fill(id)
  await set('列数', 2)
  await set('帧率', 10)
  const discard = ed.waitForEvent('dialog')
  ed.once('dialog', (d) => void d.dismiss())
  await ed.keyboard.press('Escape')
  assert.match((await discard).message(), /还未保存/)
  assert.equal(await label('资源 ID').inputValue(), id)
  await button('保存资源').click()
  await button('复制 ID ' + id).waitFor()
  await snap('library')
  const pack = await download('导出特效包')
  const data = JSON.parse(pack.buf)
  assert.deepEqual(
    data.sprites.map((s) => s.id),
    [id],
  )
  assert.equal(data.sprites[0].cols, 2)
  await button('关闭弹窗').click()
  await set('当前世界帧', 2)
  await frame(0)
  await ed.evaluate(() => (window.__frames = []))
  await set('当前世界帧', 7)
  await frame(61)
  const pixels = await ed.locator('.canvas-wrap canvas').evaluate((c) => {
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let n = 0
    for (let i = 0; i < data.length; i += 4)
      if (data[i] === 17 && data[i + 1] === 238 && data[i + 2] === 180) n++
    return n
  })
  assert.ok(pixels > 200, '自定义帧像素 ' + pixels)
  await snap('visual')
  await ed.evaluate(() => localStorage.setItem('unrelated', 'keep-me'))
  await writeFile(path, html)
  assert.match(await ed.locator('.brand').getAttribute('title'), /v0\.0\.0/)
  await reload()
  await ed.locator('.brand').waitFor()
  assert.equal(await ed.locator('.brand').getAttribute('title'), v)
  assert.equal(await ed.evaluate(() => localStorage.getItem('unrelated')), 'keep-me')
  assert.equal((await active()).steps.gather.cue, id)
  await set('当前世界帧', 7)
  await frame(61)
  await ed.locator('.bench-nav .brief').click()
  const ai = await label('AI 上下文预览').inputValue()
  assert.ok(ai.includes(id) && !ai.includes('data:image'))
  assert.ok(ai.includes('projectiles.<资源ID>.timeline') && ai.includes('on="<发射步骤ID>.<帧点ID>"'))
  await button('关闭弹窗').click()
  console.log('✓ 离线文件替换后刷新，版本更新，保留草稿、独立特效包及其他本地数据。第二帧像素', pixels)
  const popup = ed.waitForEvent('popup')
  await button('试玩').click()
  const game = await popup
  await playback(game, true)
  await game.close()
  const packed = await output('运行时 .bytes')
  const gameplay = gunzipSync(packed.buf).toString()
  assert.equal(JSON.parse(gameplay).steps.gather.cue, id)
  assert.ok(!gameplay.includes('data:image'))
  const page = await output('离线试玩 HTML')
  const virgin = await setup(true)
  const play = await virgin.newPage()
  await play.goto(pathToFileURL(page.file).href)
  await playback(play, true)
  await virgin.close()
  console.log('✓ 编辑器、快照、全新断网会话播放同一张序列帧，bytes 只带 ID')
  const library = await store()
  assert.equal(library.list.length, 1)
  assert.equal(library.list[0].steps.gather.cue, id)
  await button('追焰火球').click()
  assert.equal((await active()).steps.gather.cue, 'fire_coil')
  await button('破空三连').click()
  await button('技能设置').click()
  assert.equal(await ed.locator('.right-column textarea:visible').count(), 1)
  assert.ok(await ed.locator('.effect-description').isVisible())
  assert.equal(await label('技能说明').inputValue(), (await active()).description)
  assert.equal(await label('图标 ID').getAttribute('list'), null)
  await snap('skill-panel')
  await button('设计逻辑').click()
  assert.equal(await label('设计逻辑').inputValue(), (await active()).design)
  await button('设计逻辑').click()
  await button('技能设计').click()
  assert.equal(await label('技能说明').isEditable(), false)
  assert.equal(await ed.locator('.part').count(), 3)
  await snap('stages')
  await ed.locator('.part').nth(1).getByText('提取单段').click()
  const second = await active()
  assert.equal(second.id, 'triple_slash_thrust')
  assert.equal(second.steps.thrust.start, 0)
  assert.equal(second.steps.b.start, 8)
  assert.equal(second.steps.c, undefined)
  assert.equal(second.steps.finish, undefined)
  await storeDraft(ed)
  await button('环身剑阵').click()
  await button('技能设置').click()
  await set('技能时长', 156)
  assert.equal((await active()).duration, 156)
  await snap('copy-draft')
  await button('撤销 (Ctrl+Z)').click()
  assert.equal((await active()).duration, 15)
  await button('重做 (Ctrl+Y)').click()
  assert.equal((await active()).duration, 156)
  await button('环身剑阵').click()
  await button('否').click()
  assert.equal((await active()).duration, 15)
  assert.equal(
    (await store()).list.some((s) => s.id.startsWith('orbit_blades')),
    false,
  )
  console.log('✓ 特效 ID 聚焦无候选列表，技能说明只读，撤销、重做和放弃副本不影响示例')
  await button('闪电风暴').click()
  await button('技能设计').click()
  await snap('storm')
  await button('回春结界').click()
  await set('当前世界帧', 59)
  assert.equal(await ed.locator('.heal-total').innerText(), '25')
  await snap('sanctuary')
  await button('时间轴').click()
  await button('破空三连').click()
  await button('训练参数').click()
  await label('模拟来袭').click()
  await set('遭受攻击帧', 28)
  await ed.locator('.modal-drill footer button.primary').click()
  await set('当前世界帧', 60)
  await ed.locator('.meters .broken').waitFor()
  assert.deepEqual(await ed.locator('.meters b').allTextContents(), ['1', '72'])
  await snap('interrupted')
  console.log('✓ 自定义副本、提取第二段、受击断招、治疗和风暴')
  const arena = await ctx.newPage()
  await arena.goto(pathToFileURL(resolve('dist/offline/BattleKit-Play.html')).href + '#id=heavy_strike')
  await arena.locator('#slots button').last().waitFor()
  assert.deepEqual(
    await arena.locator('#actions button').evaluateAll((l) => l.map((b) => b.dataset.action)),
    ['counter', 'dodge', 'basic'],
  )
  await arena.keyboard.press('k')
  await arena.locator('[data-action=dodge].cooling').waitFor()
  await arena.keyboard.press('r')
  await arena.waitForFunction(() => document.getElementById('prompt').textContent.includes('按住 F 强化'))
  await arena.keyboard.down('f')
  await arena.waitForFunction(() => document.getElementById('prompt').textContent.includes('霸体'))
  await arena.keyboard.press('h')
  await arena.keyboard.up('f')
  await arena.waitForFunction(() => document.getElementById('damage').textContent === '1,083')
  assert.equal(await arena.locator('#hp').innerText(), '915 / 1000')
  await arena.keyboard.press('r')
  await arena.keyboard.press('f')
  await arena.keyboard.press('h')
  await arena.waitForFunction(() => document.querySelector('#hp').textContent.startsWith('915'))
  await arena.waitForTimeout(960)
  assert.equal(await arena.locator('#damage').textContent(), '0')
  await arena.keyboard.press('r')
  await arena.keyboard.press('x')
  await arena.waitForFunction(() => Number(document.getElementById('hits').textContent) >= 2)
  await snap('arena-storm', arena)
  assert.equal(await arena.locator('#skill-name').innerText(), '裂地重击')
  assert.equal(await arena.locator('[data-skill-id=heavy_strike]').getAttribute('aria-pressed'), 'true')
  await button('训练设置', arena).click()
  await reload(arena)
  await arena.locator('#slots button').last().waitFor()
  for (const w of [1440, 1100, 960, 830, 760, 640, 390, 360, 320]) {
    await ed.setViewportSize({ width: w, height: w < 500 ? 740 : 810 })
    const fits = await ed.evaluate(() => {
      const header = document.querySelector('.topbar')
      return (
        header.scrollWidth <= header.clientWidth + 1 &&
        header.querySelector('.primary').getBoundingClientRect().right <= innerWidth
      )
    })
    assert.ok(fits, '编辑器顶部宽度 ' + w)
    await arena.setViewportSize({ width: w, height: w < 500 ? 740 : 810 })
    const bounds = await arena.locator('header .options').boundingBox()
    assert.ok(bounds.x + bounds.width <= w + 0.5, '演武场顶部宽度 ' + w)
    assert.ok(await arena.locator('.vital-text').evaluate((v) => v.offsetHeight < 27), '血量栏换行 ' + w)
    if (w === 390) {
      await snap('editor-mobile')
      await snap('arena-mobile', arena)
    }
  }
  assert.deepEqual(network, [])
  await ctx.close()
  const artist = await setup(true)
  ed = await artist.newPage()
  await ed.goto(pathToFileURL(resolve('dist/offline/BattleKit.html')).href)
  await button('特效库').click()
  await label('选择特效包').setInputFiles(resolve('examples/art/lotus.art.json'))
  await button('复制 ID fx/青莲_01').waitFor()
  await snap('lotus-bank')
  await button('关闭弹窗').click()
  await label('选择技能文件').setInputFiles(resolve('examples/art/lotus.skill.json'))
  // A fresh, nonconflicting author file loads directly.
  await ed.locator('.custom-library .skill.selected').waitFor()
  await storeDraft(ed)
  assert.equal((await store()).id, 'lotus')
  await set('当前世界帧', 44)
  await snap('lotus')
  await set('当前世界帧', 59)
  assert.equal(await ed.locator('.heal-total').innerText(), '25')
  await button('技能设置').click()
  assert.equal(await label('原型 ID').count(), 0)
  assert.equal(await ed.locator('.custom-library .skill-main[aria-pressed="true"]').count(), 1)
  await label('搜索技能').fill('破空三击')
  assert.equal(await ed.locator('.skill-main').count(), 1)
  await button('破空三连').waitFor()
  await artist.close()
  assert.deepEqual(network, [])
  console.log('✓ 导入青莲示例图片包与作者稿、核对治疗、自定义技能平铺与按三击搜索')
  const review = await setup(true)
  ed = await review.newPage()
  await ed.emulateMedia({ reducedMotion: 'no-preference' })
  await ed.goto(pathToFileURL(resolve('releases/BattleKit.html')).href)
  await button('裂地重击').click()
  await button('技能设计').click()
  const beat = (id) => ed.locator('[aria-label="表现节奏"] button[title^="' + id + ' ·"]')
  await beat('ready_glint').click()
  assert.equal(await label('当前世界帧').inputValue(), '23')
  assert.equal(await label('特效 ID').inputValue(), 'focus')
  assert.equal(await beat('flick').count(), 0)
  await beat('impact_view').click()
  assert.equal(await label('当前世界帧').inputValue(), '46')
  assert.equal(await label('震动方向').inputValue(), 'vertical')
  assert.equal(await label('震动强度').inputValue(), '0.42')
  assert.equal(await label('推近比例').inputValue(), '0.03')
  const canvas = ed.locator('.canvas-wrap canvas')
  // Chromium may switch canvas rasterizers after readback. Compare pixel error, not PNG encodings.
  const picture = () =>
    canvas.evaluate((c) => {
      const pixels = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
      const reference = (window.impactReference ??= pixels)
      let error = 0
      for (let i = 0; i < pixels.length; i++) error += Math.abs(pixels[i] - reference[i])
      return error / pixels.length
    })
  await ed.evaluate(() => document.fonts.ready)
  assert.equal(await picture(), 0)
  await button('显示设置').click()
  await ed.getByRole('switch', { name: '震屏与推近' }).click()
  assert.ok((await picture()) > 5, 'turning off camera movement must update the combat frame')
  await ed.getByRole('switch', { name: '震屏与推近' }).click()
  assert.ok((await picture()) < 1, 'same frame must restore its original projection')
  await ed.keyboard.press('Escape')
  await set('当前世界帧', 49)
  await snap('heavy-impact')
  await button('御剑归锋').click()
  await beat('@Returning_Sword/recall/catch').click()
  assert.equal(await label('当前世界帧').inputValue(), '91')
  await set('当前世界帧', 99)
  assert.equal(await label('当前世界帧').inputValue(), '99')
  await button('裂地重击').click()
  await beat('land').click()
  assert.equal(await label('内置音效').inputValue(), 'impact')
  await label('内置音效').selectOption('slash')
  assert.equal((await active()).steps.land.soundId, 'slash')
  await set('音效 ID', 'sfx/重刃_01')
  await ed.getByText('项目音效 · 网页静音，导出保留 ID').waitFor()
  assert.equal((await active()).steps.land.soundId, 'sfx/重刃_01')
  await storeDraft(ed)
  await ed.reload()
  await button('裂地重击').waitFor()
  assert.equal((await active()).steps.land.soundId, 'sfx/重刃_01')
  await button('裂地重击').click()
  assert.equal((await active()).steps.land.soundId, 'impact')
  await review.close()
  assert.deepEqual(network, [])
  console.log('✓ 真实触发表现帧、镜头开关、飞剑余效、短音选择与自定义音效副本持久化')
  if (!process.argv.includes('--offline')) {
    host = await preview({ preview: { host: '127.0.0.1', port: 0, open: false }, logLevel: 'error' })
    const web = await setup(false)
    ed = await web.newPage()
    const root = host.resolvedUrls.local[0]
    await ed.goto(root + '?ref=author')
    await button('追焰火球').click()
    await button('特效库').click()
    await label('选择特效包').setInputFiles(pack.file)
    await button('复制 ID ' + id).waitFor()
    await button('关闭弹窗').click()
    await ed.locator('.bktl-clip[data-event-id="gather"]').click()
    await set('特效 ID', id)
    await ed.evaluate(async () => {
      const cache = await caches.open('battlekit-offline-v1')
      await cache.put(location.href, new Response('outdated'))
      await caches.open('unrelated.app')
    })
    await reload()
    await ed.locator('.brand').waitFor()
    assert.match(ed.url(), /ref=author&bkReload=\d+/)
    assert.deepEqual(await ed.evaluate(() => caches.keys()), ['unrelated.app'])
    assert.equal((await active()).steps.gather.cue, id)
    const connected = ed.waitForEvent('popup')
    await button('试玩').click()
    await playback(await connected, false)
    await web.close()
    console.log('✓ HTTP 缓存隔离、换版本请求地址及跨页面读取图片')
  }
  assert.deepEqual(errors, [])
  console.log('✓ 受击键、刷新按钮、9 种屏幕尺寸及新技能演示')
} catch (e) {
  if (ed && !ed.isClosed()) await snap('failure').catch(() => {})
  console.error(errors)
  throw e
} finally {
  await host?.close()
  await browser.close()
}
