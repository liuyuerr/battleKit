import { chromium } from 'playwright'
import sharp from 'sharp'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mkdir, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { activeSkill, storeDraft } from './editor-test-helpers.mjs'

const output = resolve('artifacts/browser/workshop')
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ channel: process.env.PW_BROWSER || 'chrome', headless: true })
const p = await browser.newPage({ offline: true, viewport: { width: 1440, height: 920 } })
p.setDefaultTimeout(5900)
const errors = []
p.on('pageerror', (e) => errors.push(e.message))
p.on('request', (r) => {
  if (/^https?:/.test(r.url())) errors.push(r.url())
})
const btn = (name, scope = p) => scope.getByRole('button', { name, exact: true })
const label = (name, scope = p) => scope.getByLabel(name, { exact: true })
const loc = (q) => p.locator(q)
const modal = loc('.modal')
const input = (name) => label(name, modal)
const value = async (name, v, scope = p) => {
  const field = label(name, scope)
  await field.fill(String(v))
  await field.press('Enter')
}
const screenshot = async (name) => {
  await p.evaluate(() => document.fonts.ready)
  await p.screenshot({ path: resolve(output, name + '.png'), animations: 'disabled' })
}
const view = async (width, height = width < 640 ? 780 : 920) => {
  await p.setViewportSize({ width, height })
}
const check = async () => {
  const overflow = await modal.evaluate((root) =>
    [
      root,
      ...root.querySelectorAll(
        'section,.prototype-layout,.prototype-art,.catalog-list,.catalog-detail,.catalog-tabs,.art-layout,.frame-deck,.art-controls,.art-form,.art-browse,.shot-figure,.shot-numbers,.spread,footer,.art-instructions',
      ),
    ]
      .filter((n) => n.clientWidth && n.scrollWidth > n.clientWidth + 2)
      .map((n) => [n.className, n.scrollWidth, n.clientWidth]),
  )
  assert.deepEqual(overflow, [], JSON.stringify([p.viewportSize(), overflow]))
}
const shotId = 'fx/环涌_A'
const sprite = 'fx/青莲动效'
const bank = () => p.evaluate(() => JSON.parse(localStorage.getItem('battlekit.projectile-library.1')))
const book = () => p.evaluate(() => JSON.parse(localStorage.getItem('battlekit.skill-library.1')))
const row = (id) => loc('[data-shot="' + id + '"]')
const art = (id) => loc('[data-art="' + id + '"]')
const openLibrary = async () => {
  await btn('投射物库').click()
  await modal.waitFor()
}
const close = () => btn('关闭弹窗').click()
const tab = (name) => loc('.catalog-tabs button').filter({ hasText: name }).click()
const sample = () => loc('.art-sample').evaluate((c) => c.toDataURL())
const tones = ['#d12121', '#11b011', '#2929f3', '#b345ab', '#db9912']
const files = await Promise.all(
  tones.map(async (background, i) => ({
    name: 'Pulse_' + [1, 2, 3, 10, 11][i] + '.png',
    mimeType: 'image/png',
    buffer: await sharp({ create: { width: 32, height: 32, channels: 4, background } })
      .png()
      .toBuffer(),
  })),
)
const editor = pathToFileURL(resolve('dist/offline/BattleKit.html')).href
try {
  await p.goto(editor)
  await btn('回澜电环').click()
  for (const frame of [44, 59, 74, 108]) {
    await value('当前世界帧', frame)
    await screenshot('ring-' + frame)
  }
  assert.deepEqual(await loc('.meters b').allTextContents(), ['6', '750'])
  await btn('XZ 顶视图 (T)').click()
  await value('当前世界帧', 47)
  await screenshot('ring-top')
  await btn('游戏视角').click()
  console.log('✓ 往返电环预览 6 次 / 750，顶视碰撞')
  await btn('焰影突斩').click()
  const base = await activeSkill(p)
  await btn('特效库').click()
  const area = await modal.boundingBox()
  assert.ok(area.width > 1300 && area.height > 820)
  await art('lightning').click()
  await btn('暂停特效').click()
  await input('特效进度').fill('12')
  const preset = () => loc('.asset-preview').evaluate((c) => c.toDataURL())
  const still = await preset()
  await input('特效进度').fill('28')
  assert.notEqual(await preset(), still)
  await input('选择特效图片').setInputFiles(resolve('examples/art/lotus.png'))
  await input('资源 ID').fill(sprite)
  assert.match(await loc('.art-preview').innerText(), /静态/)
  assert.equal(await input('列数').inputValue(), '1')
  await value('列数', 4, modal)
  await value('行数', 2, modal)
  await value('帧率', 20, modal)
  await btn('暂停特效').click()
  await input('特效进度').fill('0')
  const start = await sample()
  await btn('特效下一帧').click()
  assert.notEqual(await sample(), start)
  await btn('特效上一帧').click()
  assert.equal(await sample(), start)
  await input('特效进度').fill('4')
  await screenshot('sheet')
  await btn('查看图集').click()
  const canvas = await loc('.art-sample').boundingBox()
  await p.mouse.click(canvas.x + canvas.width * 0.88, canvas.y + canvas.height * 0.68)
  assert.equal(await input('特效进度').inputValue(), '7')
  await screenshot('cells')
  await btn('单帧预览').click()
  await btn('播放特效').click()
  await p.waitForFunction(() => document.querySelector('[aria-label="特效进度"]').value !== '7')
  assert.match(await loc('.art-preview').innerText(), /160 × 160/)
  await btn('保存并新建投射物').click()
  await input('投射物资源 ID').fill(shotId)
  await input('投射物名称').fill('青莲波环')
  assert.equal(await input('外观 ID').inputValue(), sprite)
  assert.equal(await loc('input[list],datalist').count(), 0)
  await input('飞行模式').selectOption('wave')
  await value('生存时间', 96, modal)
  await value('外端半径', 5.5, modal)
  await btn('添加时间点', modal).click()
  await value('时间点 ID', 'crest', modal)
  await value('时间点名称', '花瓣绽放', modal)
  await value('时间点首帧', 47, modal)
  await input('投射物进度').fill('47')
  await check()
  await screenshot('shot-form')
  p.once('dialog', (d) => d.dismiss())
  await p.keyboard.press('Escape')
  await input('外观 ID').waitFor()
  for (const w of [1150, 970, 785, 690, 390, 320]) {
    await view(w)
    await check()
  }
  await view(1440)
  await btn('保存投射物').click()
  await row(shotId).waitFor()
  assert.equal(await loc('.shot-owner').count(), 0)
  assert.equal((await bank())[shotId].timeline.crest.start, 47)
  assert.equal(await book(), null)
  await close()
  assert.deepEqual(await activeSkill(p), base)
  await p.reload()
  await openLibrary()
  await tab('未发射')
  await row(shotId).click()
  assert.match(await loc('.catalog-frames').innerText(), /花瓣绽放/)
  const outputBank = p.waitForEvent('download')
  await btn('导出自定义库').click()
  const downloaded = JSON.parse(await readFile(await (await outputBank).path(), 'utf8'))
  assert.deepEqual(downloaded, await bank())
  await btn('插入发射事件').click()
  const first = await activeSkill(p)
  assert.equal(first.id, 'ember_dash_copy')
  assert.equal(first.steps.launch.projectile, shotId)
  assert.deepEqual(first.projectiles[shotId], downloaded[shotId])
  assert.equal(await label('投射物 ID').getAttribute('list'), null)
  await storeDraft(p)
  assert.deepEqual((await book()).shotLinks[first.id], [shotId])
  await btn('追焰火球').click()
  await loc('.bktl-clip[data-event-id="throw"]').click()
  await value('投射物 ID', shotId)
  await storeDraft(p)
  const second = await activeSkill(p)
  assert.equal(second.id, 'fireball_copy')
  assert.equal(second.projectiles[shotId].waveEnd, 5.5)
  assert.deepEqual((await book()).shotLinks[second.id], [shotId])
  await openLibrary()
  await row(shotId).click()
  assert.equal(await loc('.shot-owner').count(), 2)
  await btn('删除独立投射物').click()
  await loc('.catalog-error').filter({ hasText: '解除' }).waitFor()
  await btn('编辑投射物').click()
  await value('外端半径', 6.25, modal)
  await btn('保存投射物').click()
  await row(shotId).waitFor()
  await close()
  assert.equal((await activeSkill(p)).projectiles[shotId].waveEnd, 6.25)
  assert.equal(await loc('.save-skill:visible').count(), 0)
  await p.reload()
  await btn(first.name).click()
  assert.equal((await activeSkill(p)).projectiles[shotId].waveEnd, 6.25)
  await openLibrary()
  await row(shotId).click()
  await btn('编辑当前定义').click()
  await value('外端半径', 7.25)
  await storeDraft(p)
  assert.equal((await book()).shotLinks[first.id], undefined)
  assert.equal((await bank())[shotId].waveEnd, 6.25)
  await p.reload()
  assert.equal((await activeSkill(p)).projectiles[shotId].waveEnd, 7.25)
  await btn(second.name).click()
  await loc('.bktl-clip[data-event-id="throw"]').click()
  await btn('从投射物库选择').click()
  await row('orb').click()
  await btn('替换当前发射').click()
  assert.equal((await activeSkill(p)).steps.throw.projectile, 'orb')
  await storeDraft(p)
  console.log('✓ 特效直建投射物 · 轨迹拖帧、独立时间点、持久化、手输 ID、跨技能链接和私有修改')
  await btn('特效库').click()
  await input('选择序列帧图片').setInputFiles([...files].reverse())
  await input('资源 ID').waitFor()
  await btn('暂停特效').click()
  assert.equal(await input('资源 ID').inputValue(), 'Pulse')
  assert.equal(await input('有效帧数').inputValue(), '5')
  assert.equal(await input('列数').inputValue(), '3')
  assert.equal(await input('行数').inputValue(), '2')
  for (let i = 0; i < 5; i++) {
    await input('特效进度').fill(String(i))
    const color = await loc('.art-sample').evaluate((c) =>
      Array.from(
        c
          .getContext('2d')
          .getImageData(c.width / 2, c.height / 2, 1, 1)
          .data.slice(0, 3),
      ),
    )
    assert.deepEqual(
      color,
      tones[i]
        .slice(1)
        .match(/../g)
        .map((n) => parseInt(n, 16)),
    )
  }
  await btn('特效下一帧').click()
  assert.equal(await input('特效进度').inputValue(), '0')
  await btn('保存资源').click()
  await btn('复制 ID Pulse').waitFor()
  await btn('用此特效新建投射物').click()
  assert.equal(await input('外观 ID').inputValue(), 'Pulse')
  await btn('选特效').click()
  await input('搜索投射物外观').fill('青莲动效')
  await loc('.skin-pick button[title="' + sprite + '"]').click()
  assert.equal(await input('外观 ID').inputValue(), sprite)
  p.once('dialog', (d) => d.accept())
  await btn('取消', modal).click()
  await close()
  await btn('特效库').click()
  const before = await readFile(resolve('examples/art/lotus.art.json'), 'utf8')
  const cropped = JSON.parse(before).sprites[0]
  const baked = await Promise.all(
    Array.from({ length: 8 }, async (_, i) => {
      const tile = await sharp(Buffer.from(cropped.src.split(',')[1], 'base64'))
        .extract({ width: 160, height: 160, left: (i % 4) * 160, top: Math.floor(i / 4) * 160 })
        .resize(64, 64)
        .png()
        .toBuffer()
      return 'data:image/png;base64,' + tile.toString('base64')
    }),
  )
  const pack = {
    version: 1,
    sprites: Array.from({ length: 204 }, (_, i) => ({
      id: 'fx/花瓣_' + String(i + 1).padStart(3, '0'),
      src: baked[i % 8],
    })),
  }
  await input('选择特效包').setInputFiles({
    name: 'art.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(pack)),
  })
  await btn('复制 ID fx/花瓣_001').waitFor()
  await tab('已导入')
  assert.equal(await loc('[data-art]').count(), 36)
  assert.match(await loc('.art-browse').innerText(), /206 项/)
  await btn('特效下一页').click()
  await art('fx/花瓣_048').click()
  await screenshot('grid')
  await btn('列表视图').click()
  await screenshot('list')
  await btn('特效上一页').click()
  await btn('网格视图').click()
  await input('搜索特效').fill('花瓣_204')
  assert.equal(await loc('[data-art]').count(), 1)
  await btn('复制 ID fx/花瓣_204').waitFor()
  await input('搜索特效').fill('')
  await tab('序列帧')
  assert.equal(await loc('[data-art]').count(), 2)
  await art(sprite).click()
  await btn('暂停特效').click()
  await input('特效进度').fill('3')
  for (const w of [1440, 1250, 1120, 950, 836, 768, 635, 530, 390, 360, 320]) {
    await view(w)
    await check()
    if (w === 390) await screenshot('mobile')
  }
  await view(1440)
  await loc('.catalog-links button').filter({ hasText: '独立投射物' }).first().click()
  await btn('编辑投射物').waitFor()
  await close()
  await p.reload()
  await btn('特效库').click()
  await loc('.catalog-tabs button')
    .filter({ hasText: /已导入\s*206/ })
    .waitFor()
  await input('搜索特效').fill('Pulse')
  await art('Pulse').click()
  await btn('暂停特效').click()
  assert.equal(await input('有效帧数').inputValue(), '5')
  await close()
  console.log('✓ 多文件顺序、五帧六格无空白、206 项特效搜索分页、切换列表、视口检查和重载')
  await openLibrary()
  await btn('新建投射物', modal).click()
  await input('投射物资源 ID').fill('write-conflict')
  await p.evaluate(() => localStorage.setItem('battlekit.projectile-library.1', '{}'))
  await btn('保存投射物').click()
  await loc('.catalog-error').filter({ hasText: '另一个窗口' }).waitFor()
  assert.deepEqual(await bank(), {})
  p.once('dialog', (d) => d.accept())
  await btn('取消', modal).click()
  await close()
  console.log('✓ 并发修改拒绝覆盖其他标签页的投射物库')

  assert.deepEqual(errors, [])
} catch (error) {
  console.error(errors, (await loc('.catalog-error,.code-error,.toast').allTextContents()).slice(0, 4))
  await screenshot('failure')
  throw error
} finally {
  await browser.close()
}
