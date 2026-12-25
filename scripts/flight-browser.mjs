import { activeSkill, storeDraft } from './editor-test-helpers.mjs'
import { chromium } from 'playwright'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'

const output = resolve('artifacts/browser/flight')
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ channel: process.env.PW_BROWSER || 'chrome', headless: true })
const errors = []
try {
  const c = await browser.newContext({
    viewport: { width: 1480, height: 984 },
    offline: true,
    acceptDownloads: true,
  })
  c.setDefaultTimeout(5000)
  c.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)))
  c.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  const ed = await c.newPage()
  const btn = (name) => ed.getByRole('button', { name, exact: true })
  const clip = (id) => ed.locator('.bktl-clip[data-event-id="' + id + '"]')
  const snap = async (name) => {
    await ed.evaluate(() => document.fonts.ready)
    await ed.screenshot({ path: resolve(output, name + '.png') })
  }
  const enter = async (role, name, value) => {
    const field =
      role === 'textbox' ? ed.getByLabel(name, { exact: true }) : ed.getByRole(role, { name, exact: true })
    if (role === 'textbox') assert.equal(await field.evaluate((e) => e.tagName), 'INPUT')
    await field.fill(String(value))
    await field.press('Enter')
  }
  const spin = (name, v) => enter('spinbutton', name, v)
  const active = () => activeSkill(ed)
  const exportFile = async (name) => {
    await btn('导出').click()
    if (name) await ed.locator('.format-options button').filter({ hasText: name }).click()
    const got = ed.waitForEvent('download')
    await btn('下载文件').click()
    const file = await got
    const path = resolve(output, file.suggestedFilename())
    await file.saveAs(path)
    return path
  }
  const reload = async (path) => {
    await storeDraft(ed)
    await ed.locator('input[aria-label="选择技能文件"]').setInputFiles(path)
    await btn('确认导入').click()
  }
  const open = async () => {
    const [p] = await Promise.all([c.waitForEvent('page'), btn('试玩').click()])
    await p.locator('#slots button').first().waitFor()
    return p
  }
  await ed.goto(pathToFileURL(resolve('dist/offline/BattleKit.html')).href)
  await btn('陨星坠落').click()
  await ed.locator('.path-point.end').waitFor()
  const original = await active()
  await snap('rain')
  assert.equal(original.steps.rock.projectile, 'Meteor_Fire_01')
  const read = () => ed.locator('.path-point').allInnerTexts()
  const initial = await read()
  assert.match(initial[0], /F19/)
  assert.match(initial[1], /F58/)
  await btn('顶视调整').click()
  const canvas = ed.locator('.canvas-wrap canvas')
  await ed.locator('.zoom-level').waitFor()
  const area = await canvas.boundingBox()
  const scale = Math.min((area.width - 36) / 15.6, (area.height - 94) / 7.8)
  const left = area.x + area.width / 2,
    top = area.y + area.height / 2 + 4
  const drag = async (x, z, dx, dz) => {
    const startX = left + x * scale,
      startY = top + z * scale
    await ed.mouse.move(startX, startY)
    await ed.mouse.down()
    await ed.mouse.move(startX + dx * scale, startY + dz * scale, { steps: 8 })
    await ed.mouse.up()
  }
  await snap('top')
  await drag(-1.3, -1.25, -0.8, 0.45)
  const moved = await active()
  assert.ok(Math.abs(moved.steps.rock.forward + 3.6) < 0.06)
  assert.ok(Math.abs(moved.steps.rock.offsetZ + 0.8) < 0.06)
  assert.equal((await read())[1], initial[1])
  assert.notEqual((await read())[0], initial[0])
  const gap = Math.max(22, 0.38 * scale + 10)
  await drag(1.5 - (gap * 0.84) / scale, (gap * 0.65) / scale, 0.6, 0.5)
  const adjusted = await active()
  assert.ok(Math.abs(adjusted.steps.aim.forward - 0.6) < 0.06)
  assert.ok(Math.abs(adjusted.steps.aim.offsetZ - 0.5) < 0.06)
  assert.equal(adjusted.steps.rock.forward, moved.steps.rock.forward)
  assert.notEqual((await read())[1], initial[1])
  await btn('撤销 (Ctrl+Z)').click()
  await btn('撤销 (Ctrl+Z)').click()
  assert.deepEqual(await active(), original)
  console.log('✓ 起点与共享落点可分别拖动，撤销精确还原')
  const key = 'FX/火焰.Star-V2 @Rain '
  await enter('textbox', '投射物 ID', key)
  const changed = await active()
  assert.equal(changed.steps.rock.projectile, key)
  assert.equal(changed.projectiles[key].motion, 'fall')
  await spin('前向偏移', -1.8)
  await spin('纵深偏移', 1)
  await spin('高度偏移 Y', 3.9)
  assert.equal((await read())[1], initial[1])
  const data = await active()
  const file = await exportFile()
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), data)
  const bytes = JSON.parse(gunzipSync(await readFile(await exportFile('运行时 .bytes'))))
  assert.equal(bytes.projectiles[key].motion, 'fall')
  assert.equal(bytes.projectiles.Meteor_Fire_01, undefined)
  assert.equal(bytes.steps.rock.offsetY, 3.9)
  await btn('编辑投射物定义').click()
  await enter('textbox', '投射物资源 ID', 'Sun@Sky.Rain ')
  assert.equal((await active()).steps.rock.projectile, 'Sun@Sky.Rain ')
  await reload(file)
  assert.deepEqual(await active(), data)
  const html = await exportFile('离线试玩 HTML')
  const player = await c.newPage()
  await player.goto(pathToFileURL(html).href)
  await player.locator('#slots button').first().waitFor()
  await player.locator('[data-action=attack]').click()
  await player.waitForFunction(() => document.querySelector('#damage').textContent === '684')
  await player.close()
  console.log('✓ 字符串资源 ID、定义重命名、JSON、bytes 及离线试玩')
  await storeDraft(ed)
  await btn('环身剑阵').click()
  await clip('cancel').click()
  await ed.getByRole('switch', { name: '移动可取消' }).waitFor()
  const game = await open()
  await game.locator('[data-action=attack]').click()
  await game.waitForFunction(() => document.querySelector('#prompt').innerText.startsWith('冷却'))
  await game.locator('[data-action=attack]').click()
  await game.waitForTimeout(95)
  assert.ok((await game.locator('#prompt').innerText()).startsWith('冷却'))
  await game.locator('#slots [data-skill-id="ember_dash"]').click()
  await game.locator('[data-action=attack]').click()
  await game
    .locator('#prompt')
    .filter({ hasText: /^施放中$/ })
    .waitFor()
  await game.locator('#cast-hud[data-cast-id="ember_dash"]').getByText('施放中', { exact: true }).waitFor()
  assert.equal(await game.locator('#skill-name').innerText(), '焰影突斩')
  await game.waitForFunction(() => Number(document.querySelector('#damage').textContent) >= 229)
  await game.close()
  console.log('✓ 出剑后自然收招，冷却中的重按不会阻断突斩')
  await ed.bringToFront()
  await btn('陨星坠落').click()
  await clip('rock').click()
  await ed.getByLabel('坐标原点', { exact: true }).selectOption('object')
  await enter('textbox', '对象 ID', '101')
  await enter('textbox', '挂点名称', 'head')
  await ed.getByLabel('落点原点', { exact: true }).selectOption('object')
  await enter('textbox', '落点对象 ID', '100')
  const point = await read()
  // The edited copy uses a 3.9 m offset. The built-in still uses 4.2 m.
  assert.equal((await active()).steps.rock.offsetY, 4.2)
  assert.match(point[0], /6\.02/)
  assert.match(point[1], /1\.5/)
  console.log('✓ 独立对象、头顶挂点与跨对象落点')
  await ed.getByRole('slider', { name: '播放帧', exact: true }).press('End')
  await btn('战斗日志').click()
  const boom = ed.locator('.trace.t-cue').filter({ hasText: 'boom' })
  assert.match(await boom.innerText(), /主角[\s\S]*burst[\s\S]*X 1\.5 Z 0 m/)
  const [logFile] = await Promise.all([ed.waitForEvent('download'), btn('导出当前战斗日志').click()])
  const { events } = JSON.parse(await readFile(await logFile.path(), 'utf8'))
  const landing = events.find((e) => e.kind === 'projectileEnd' && e.step === 'rock')
  const effect = events.find((e) => e.kind === 'cue' && e.step === 'boom')
  assert.deepEqual([effect.cueX, effect.cueZ], [landing.x, landing.z])
  assert.notEqual(effect.x, effect.cueX)
  await btn('时间轴').click()
  console.log('✓ 表现日志标出世界坐标，导出保留事件对象和真实落点')
  // Legacy author files had a self-relative warning and a fall with no end fields.
  const legacy = structuredClone(original)
  legacy.name = '旧版直落'
  legacy.id = 'legacy_fall'
  delete legacy.steps.aim
  delete legacy.steps.turn
  // Pre-capture drafts play these directly, without an aim.captured condition.
  delete legacy.steps.launch.when
  delete legacy.steps.eclipse.when
  // Pre-capture projects had no additional reticles anchored to the saved impact point.
  delete legacy.steps.aim_lock
  delete legacy.steps.landing_warn
  delete legacy.steps.descent
  const { warn, rock } = legacy.steps
  delete warn.on
  Object.assign(warn, { start: 0, anchor: 'self', forward: 5 })
  for (const k of ['point', 'endAnchor', 'endPoint', 'offsetZ', 'offsetY']) delete rock[k]
  Object.assign(rock, { anchor: 'self', forward: 5 })
  legacy.projectiles[rock.projectile].height = 3.8
  const legacyFile = resolve(output, 'legacy.json')
  await writeFile(legacyFile, JSON.stringify(legacy))
  await storeDraft(ed)
  await ed.locator('input[aria-label="选择技能文件"]').setInputFiles(legacyFile)
  await btn(legacy.name).waitFor()
  await clip('rock').click()
  const previous = await read()
  await btn('保留当前落点').click()
  assert.deepEqual(await read(), previous)
  await spin('前向偏移', 2.2)
  await spin('纵深偏移', -1.25)
  const after = await read()
  assert.notEqual(after[0], previous[0])
  assert.equal(after[1], previous[1])
  assert.equal((await active()).steps.rock.endForward, 5)
  const testPlayer = await open()
  await testPlayer.locator('[data-action=attack]').click()
  await testPlayer.waitForFunction(() => document.querySelector('#damage').textContent === '684')
  await testPlayer.close()
  await ed.bringToFront()
  await ed.getByLabel('落点原点', { exact: true }).selectOption('auto')
  await btn('改为落向原点').click()
  assert.match((await read())[1], /X -2.9/)
  console.log('✓ 导入旧稿，分离起终点，保持原有预警位置和 684 点伤害')
  await storeDraft(ed)
  await btn('新建技能').first().click()
  await ed.getByLabel('新技能名称', { exact: true }).fill('试作斜落')
  await ed.getByLabel('起始模板', { exact: true }).selectOption('')
  await btn('创建技能').click()
  await btn('添加事件').first().click()
  await ed.getByRole('searchbox', { name: '搜索命令' }).fill('SpawnProjectile')
  await ed.locator('.op-card').first().click()
  const freshId = 'FX/Star@2'
  await enter('textbox', '投射物 ID', freshId)
  const stepId = Object.entries((await active()).steps).find(([, s]) => s.op === 'SpawnProjectile')[0]
  await btn('编辑投射物定义').click()
  await ed.getByLabel('飞行模式', { exact: true }).selectOption('fall')
  await clip(stepId).click()
  const choice = (name, value) => ed.getByLabel(name, { exact: true }).selectOption(value)
  await choice('坐标原点', 'nearest')
  await choice('落点原点', 'origin')
  await spin('高度偏移 Y', 4.2)
  const ground = (await read())[1]
  await spin('前向偏移', -2.8)
  await spin('纵深偏移', -1.25)
  assert.equal((await read())[1], ground)
  const built = await active()
  assert.equal(built.projectiles[freshId].motion, 'fall')
  assert.equal(built.steps[stepId].projectile, freshId)
  assert.match(await ed.locator('.flight-check').innerText(), /53.87°/)
  assert.deepEqual(errors, [])
  console.log('✓ 空白技能手动添加投射物、新 ID、从最近敌人斜上方落下，离线无外部请求')
} finally {
  await browser.close()
}
