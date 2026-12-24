import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mkdir, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { activeSkill, storeDraft } from './editor-test-helpers.mjs'

const output = resolve('artifacts/browser/actions')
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
const openLibrary = async () => {
  await btn('投射物库').click()
  await modal.waitFor()
}
const close = () => btn('关闭弹窗').click()
const tab = (name) => loc('.catalog-tabs button').filter({ hasText: name }).click()
const editor = pathToFileURL(resolve('dist/offline/BattleKit.html')).href
try {
  await p.goto(editor)
  const sid = 'Returning_Sword',
    copied = sid + '_copy'
  const stage = (k) => modal.locator('[data-action-id="' + k + '"]')
  const clip = (k) => modal.locator('[data-event-id="' + k + '"]')
  const trigger = (k) => modal.locator('[data-trigger="' + k + '"]')
  const field = (name, v) => value(name, v, modal)
  const launchAction = () => btn('编辑投射物动作 · 4').click()
  const snap = () => modal.locator('canvas[aria-label="投射物轨迹预览"]').evaluate((c) => c.toDataURL())
  const add = async (op) => {
    await btn('添加事件', modal).click()
    await modal.locator('.shot-commands button[data-op="' + op + '"]').click()
  }
  await btn('御剑归锋').click()
  const base = await activeSkill(p)
  assert.deepEqual(
    Object.values(base.steps)
      .map((s) => s.op)
      .sort(),
    [
      'AddCancelPoint',
      'CameraShake',
      'PlayCue',
      'PlayCue',
      'PlaySound',
      'PlaySound',
      'Pose',
      'SpawnProjectile',
    ],
  )
  assert.equal(base.projectiles[sid].actions.strike.steps.cut.power, 1.8)
  const time = label('当前世界帧')
  await loc('[data-phase=wait]').click()
  assert.equal(await time.inputValue(), '28')
  await value('当前世界帧', 42)
  await screenshot('sword-stage')
  await loc('[data-phase=strike]').click()
  assert.equal(await time.inputValue(), '58')
  assert.match(await loc('.shot-clock').innerText(), /实际 82 帧/)
  await value('当前世界帧', 65)
  await screenshot('sword-chase')
  await btn('XZ 顶视图 (T)').click()
  await screenshot('sword-top')
  await btn('游戏视角').click()
  await value('当前世界帧', 110)
  assert.deepEqual(await loc('.meters b').allTextContents(), ['1', '180'])
  await launchAction()
  await stage('wait').click()
  await field('动作时长', 16)
  await input('投射物动作总帧数').fill('26')
  await input('投射物动作总帧数').press('Enter')
  assert.equal(await input('动作时长').inputValue(), '26')
  await btn('撤销动作修改').click()
  assert.equal(await input('动作时长').inputValue(), '16')
  p.once('dialog', (d) => d.accept())
  await btn('返回技能').click()
  assert.deepEqual(await activeSkill(p), base)
  console.log('✓ 御剑归锋独立结算 1 次 / 180 点，按首枚实际飞行帧定位，放弃技能内编辑不污染模板')
  await openLibrary()
  await row(sid).click()
  await btn('暂停投射物').click()
  await screenshot('sword-desk')
  await btn('复制并编辑动作').click()
  await screenshot('sword-actions')
  assert.equal(await loc('.modal .bk-timeline').count(), 1)
  await stage('strike').click()
  await screenshot('sword-strike')
  assert.match(await loc('.shot-stage').innerText(), /索敌追击 · F0/)
  const still = await snap()
  await btn('双方移动').click()
  await stage('strike').click()
  assert.notEqual(await snap(), still)
  await screenshot('sword-moving')
  await btn('无目标').click()
  await stage('strike').click()
  assert.equal(await clip('cut').getAttribute('data-fired'), 'false')
  assert.equal(await clip('flash').getAttribute('data-link'), 'hit')
  await stage('recall').click()
  assert.match(await modal.locator('.frame-deck output').innerText(), /F49/)
  assert.match(await loc('.shot-figure .spread').innerText(), /0 次命中/)
  await btn('固定目标').click()
  await stage('strike').click()
  await clip('cut').click()
  const hit = (await clip('cut').innerText()).match(/F(\d+)/)
  assert.ok(hit, '命中指令标注实际局部帧')
  assert.match(await loc('.shot-lane-title').innerText(), new RegExp('F' + hit[1] + ' /'))
  assert.equal(await input('命令 ID').inputValue(), 'cut')
  await clip('flash').click()
  assert.equal(await input('执行时机').inputValue(), 'hit')
  await clip('chase').click()
  assert.equal(await input('运动方式').inputValue(), 'track')
  await screenshot('sword-seek')
  for (const [w, h] of [
    [1280, 720],
    [960, 720],
    [390, 844],
    [320, 690],
  ]) {
    await view(w, h)
    await screenshot('sword-' + w)
    const spill = await modal.evaluate((m) =>
      [
        m,
        ...m.querySelectorAll(
          '.shot-actions,.shot-action-body,.shot-action-side,.shot-action-left,.shot-action-list,.shot-simulation,.shot-figure,.frame-deck,footer',
        ),
      ]
        .filter((e) => e.scrollWidth > e.clientWidth + 2)
        .map((e) => [e.className, e.scrollWidth, e.clientWidth]),
    )
    assert.deepEqual(spill, [])
  }
  await view(1440)
  await clip('seek').click()
  await input('目标排序').selectOption('farthest')
  await field('搜索半径', 9)
  await trigger('cut').click()
  await field('攻击倍率', 2.35)
  await trigger('flash').click()
  await field('特效 ID', 'Fx/剑花.01')
  assert.equal(await input('特效 ID').getAttribute('list'), null)
  await stage('wait').click()
  await field('动作 ID', 'pause')
  await field('动作时长', 40)
  await stage('launch').click()
  assert.equal(await input('到期时').inputValue(), 'pause')
  await stage('pause').click()
  await clip('focus').click()
  const r = await clip('focus').boundingBox()
  const lane = await loc('.modal .bktl-lane[data-track=表现]').boundingBox()
  await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2)
  await p.mouse.down()
  await p.mouse.move(r.x + r.width / 2 + lane.width * 0.175, r.y + r.height / 2, { steps: 9 })
  await p.mouse.up()
  const moved = Number(await input('命令开始帧').inputValue())
  assert.ok(moved >= 12 && moved <= 14, '拖动后的焦点帧 ' + moved)
  await btn('撤销动作修改').click()
  await clip('focus').click()
  assert.equal(await input('命令开始帧').inputValue(), '6')
  await btn('重做动作修改').click()
  await clip('focus').click()
  assert.equal(+(await input('命令开始帧').inputValue()), moved)
  await btn('复制所选事件', modal).click()
  await btn('粘贴至当前帧', modal).click()
  assert.equal(await modal.locator('.bktl-clip').count(), 3)
  await btn('删除命令', modal).click()
  await stage('recall').click()
  await add('EmitSignal')
  await field('信号名', 'caught')
  await input('执行时机').selectOption('arrive')
  assert.ok(await trigger('emitsignal').isVisible())
  assert.equal(await clip('emitsignal').getAttribute('data-link'), 'arrive')
  await btn('保存投射物').click()
  await row(copied).waitFor()
  const saved = (await bank())[copied]
  assert.equal(saved.actions.strike.steps.cut.power, 2.35)
  assert.equal(saved.actions.strike.steps.seek.sort, 'farthest')
  assert.equal(saved.actions.strike.steps.seek.range, 9)
  assert.equal(saved.actions.strike.steps.flash.cue, 'Fx/剑花.01')
  assert.equal(saved.actions.pause.steps.stay.endExclusive, 40)
  assert.equal(saved.actions.pause.steps.focus.start, moved)
  assert.equal(saved.actions.recall.steps.emitsignal.on, 'arrive')
  assert.equal(saved.actions.launch.next, 'pause')
  assert.equal(await book(), null)
  await close()
  assert.deepEqual(await activeSkill(p), base)
  console.log('✓ 独立动作编辑，实拖时间点、重命名、缩放时长、复制粘贴、撤销重做、失锁分支及自定义信号')
  await p.reload()
  await openLibrary()
  await tab('自定义')
  await row(copied).click()
  const dl = p.waitForEvent('download')
  await btn('导出投射物定义').click()
  const out = JSON.parse(await readFile(await (await dl).path(), 'utf8'))
  assert.equal(out.id, copied)
  assert.deepEqual(out.definition, saved)
  await btn('编辑动作', modal).click()
  await stage('pause').click()
  assert.equal(await input('动作时长').inputValue(), '40')
  await btn('返回投射物库').click()
  await btn('插入发射事件').click()
  const s = await activeSkill(p)
  assert.deepEqual(s.projectiles[copied], saved)
  await storeDraft(p)
  assert.deepEqual((await book()).shotLinks[s.id], [copied])
  await openLibrary()
  await row(copied).click()
  await btn('编辑动作', modal).click()
  await stage('strike').click()
  await trigger('cut').click()
  await field('攻击倍率', 1.23)
  await btn('保存投射物').click()
  await row(copied).waitFor()
  await close()
  assert.equal((await activeSkill(p)).projectiles[copied].actions.strike.steps.cut.power, 1.23)
  await storeDraft(p)
  console.log('✓ 导出重开、插入发射、独立投射物更新已链接技能')
  await btn('御剑归锋').click()
  await launchAction()
  await stage('wait').click()
  await field('动作时长', 15)
  await stage('strike').click()
  await trigger('cut').click()
  await field('攻击倍率', 2.5)
  await btn('应用到当前技能').click()
  const custom = await activeSkill(p)
  assert.notEqual(custom.id, base.id)
  assert.equal(custom.projectiles[sid].actions.strike.steps.cut.power, 2.5)
  await storeDraft(p)
  await value('当前世界帧', 109)
  assert.deepEqual(await loc('.meters b').allTextContents(), ['1', '250'])
  await btn('御剑归锋').click()
  assert.deepEqual(await activeSkill(p), base)
  await openLibrary()
  await btn('新建投射物', modal).click()
  await input('投射物资源 ID').fill('free/Sword_01')
  await input('飞行模式').selectOption('actions')
  await btn('动作编辑 · 1').click()
  await btn('新增动作').click()
  await field('动作 ID', 'come_back')
  await field('动作名称', '回到主人')
  await add('MoveProjectile')
  await input('运动方式').selectOption('return')
  await stage('launch').click()
  await input('到期时').selectOption('come_back')
  await stage('come_back').click()
  assert.match(await loc('.shot-stage').innerText(), /回到主人/)
  await btn('复制动作').click()
  p.once('dialog', (d) => d.accept())
  await btn('删除动作').click()
  assert.equal(await modal.locator('[data-action-id]').count(), 2)
  await btn('保存投射物').click()
  await row('free/Sword_01').waitFor()
  const fresh = (await bank())['free/Sword_01']
  assert.equal(fresh.actions.launch.next, 'come_back')
  assert.equal(fresh.actions.come_back.steps.moveprojectile.mode, 'return')
  await close()
  assert.deepEqual(await activeSkill(p), base)
  console.log(
    '✓ 从技能发射器进入动作编辑，修改自动建技能副本，空白新建动作、配置返回、复制和删除均可独立保存',
  )

  assert.deepEqual(errors, [])
} catch (e) {
  await screenshot('failure')
  console.error(errors)
  throw e
} finally {
  await browser.close()
}
