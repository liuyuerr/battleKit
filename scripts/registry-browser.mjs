import { chromium } from 'playwright'
import { tsImport } from 'tsx/esm/api'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mkdir, readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { activeSkill, storeDraft } from './editor-test-helpers.mjs'

const browser = await chromium.launch({ channel: process.env.PW_BROWSER || 'chrome', headless: true })
const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } })
const output = resolve('artifacts/browser/registry')
await mkdir(output, { recursive: true })
page.setDefaultTimeout(6500)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const loc = (q) => page.locator(q),
  btn = (name) => page.getByRole('button', { name, exact: true }),
  field = (name) => page.getByLabel(name, { exact: true })
const shot = async (key) => {
  if (key !== 'failure') await page.locator('.toast').waitFor({ state: 'hidden' })
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: resolve(output, key + '.png'), animations: 'disabled' })
}
const edit = async (name, v) => {
  await field(name).fill(String(v))
  await field(name).press('Enter')
}
const close = () => btn('关闭弹窗').click()
const art = (id) => loc('[data-art="' + id + '"]')
const shots = (id) => loc('[data-shot="' + id + '"]')
const buff = (id) => loc('button[data-buff="' + id + '"]')
const check = async () =>
  assert.deepEqual(
    await page.evaluate(() =>
      Array.from(
        document.querySelectorAll(
          '.topbar,.catalog-layout,.catalog-tabs,.catalog-list,.catalog-detail,.catalog-bar,.modal,.modal footer,.buff-grid,.buff-form',
        ),
      )
        .filter((n) => n.clientWidth > 0 && n.scrollWidth > n.clientWidth + 2)
        .map((n) => [n.className, n.scrollWidth, n.clientWidth]),
    ),
    [],
  )
try {
  await page.goto(pathToFileURL(resolve('dist/offline/BattleKit.html')).href)
  await btn('陨星坠落').waitFor()
  assert.equal(await loc('.skill-main').filter({ hasText: '陨星坠落' }).count(), 1)
  await btn('蚀骨毒雾').click()
  await field('当前世界帧').fill('107')
  await field('当前世界帧').press('Enter')
  await shot('mist')
  await btn('投射物库').click()
  await shots('Storm_Cloud').click()
  const ids = Object.keys(JSON.parse(await readFile('content/projectiles.json', 'utf8'))).sort()
  assert.deepEqual(
    await loc('[data-shot]').evaluateAll((rows) => rows.map((r) => r.dataset.shot).sort()),
    ids,
  )
  assert.ok((await loc('.catalog-bar').innerText()).includes(ids.length + ' 个定义'))
  await check()
  await shot('shots')
  const download = page.waitForEvent('download')
  await btn('导出投射物定义').click()
  const file = await (await download).path()
  const data = JSON.parse(await readFile(file, 'utf8'))
  assert.equal(data.id, 'Storm_Cloud')
  assert.equal(data.definition.timeline.strike.repeat, 6)
  await field('搜索投射物').fill('闪电风暴')
  assert.equal(await loc('[data-shot]').count(), 1)
  await loc('.shot-owner .owner-row').click()
  assert.equal(await field('投射物资源 ID').inputValue(), 'Storm_Cloud')
  assert.equal(await field('投射物名称').inputValue(), '游走雷云')
  await btn('焰影突斩').click()
  await btn('投射物库').click()
  await field('选择投射物文件').setInputFiles(file)
  await btn('保存投射物').waitFor()
  assert.equal(await field('投射物资源 ID').inputValue(), 'Storm_Cloud_2')
  await btn('保存投射物').click()
  await shots('Storm_Cloud_2').waitFor()
  assert.equal(await loc('.shot-owner').count(), 0)
  await close()
  assert.equal((await activeSkill(page)).id, 'ember_dash')
  await page.reload()
  await btn('投射物库').click()
  await shots('Storm_Cloud_2').click()
  page.once('dialog', async (d) => d.accept())
  await btn('删除独立投射物').click()
  await shots('Storm_Cloud_2').waitFor({ state: 'detached' })
  await btn('关闭弹窗').click()
  await btn('焰影突斩').click()
  await btn('投射物库').click()
  await shots('Storm_Cloud').click()
  await btn('复制到当前技能').click()
  const copy = await activeSkill(page)
  assert.equal(copy.id, 'ember_dash_copy')
  assert.deepEqual(copy.projectiles.Storm_Cloud, data.definition)
  await storeDraft(page)
  await page.reload()
  await btn('投射物库').click()
  assert.equal(await shots('Storm_Cloud').count(), 1)
  await shots('Storm_Cloud').click()
  assert.equal(await loc('.shot-owner').count(), 2)
  await btn('插入发射事件').click()
  assert.equal(await field('事件名称').inputValue(), '发射游走雷云')
  assert.equal(await loc('.shot-dots i').count(), 6)
  await btn('投射物库').click()
  await shots('Meteor_Fire_01').click()
  await loc('.shot-owner button').filter({ hasText: '流星斜落' }).click()
  await btn('否').click()
  assert.equal(await field('事件名称').inputValue(), '流星斜落')
  await btn('投射物库').click()
  await btn('新建投射物').click()
  await field('投射物名称').fill('新星')
  await btn('保存投射物').click()
  await shots('shot').waitFor()
  await loc('.catalog-tabs button').filter({ hasText: '未发射' }).click()
  assert.equal(await loc('[data-shot]').count(), 1)
  await btn('编辑投射物').click()
  assert.equal(await field('投射物名称').inputValue(), '新星')
  await btn('取消').click()
  await btn('链接到当前技能').click()
  assert.equal(await field('投射物名称').inputValue(), '新星')
  await btn('移除此定义').click()
  await storeDraft(page)
  console.log('✓ 投射物总数、按所属技能过滤、独立导出与导入、直接编辑、插入发射、定位引用、无引用定义移除')
  await btn('特效库').click()
  // The selected projectile can open the library on the last page.
  const { CUES, APPEARANCES } = await tsImport('../packages/schema/model.ts', import.meta.url)
  const previous = btn('特效上一页')
  const next = btn('特效下一页')
  const expected = [...CUES, ...APPEARANCES].sort()
  const seen = []
  while (await previous.isEnabled()) await previous.click()
  for (;;) {
    const visible = await loc('[data-art]').evaluateAll((rows) => rows.map((r) => r.dataset.art))
    assert.equal(visible.length, Math.min(36, expected.length - seen.length))
    seen.push(...visible)
    if (await next.isDisabled()) break
    await next.click()
  }
  assert.deepEqual(seen.sort(), expected)
  while (await previous.isEnabled()) await previous.click()
  await art('lightning').click()
  await btn('暂停特效').click()
  await field('特效进度').fill('15')
  await shot('effects')
  await field('搜索特效').fill('火花')
  assert.ok(await art('spark').count())
  await art('spark').click()
  await btn('插入特效').click()
  assert.equal(await field('特效 ID').inputValue(), 'spark')
  await edit('特效 ID', 'fx/青莲_01')
  await btn('特效库').click()
  await loc('.catalog-tabs button').filter({ hasText: '待补图' }).click()
  assert.equal(await loc('[data-art]').count(), 1)
  await loc('.modal-art .art-empty').filter({ hasText: '为此 ID 补图' }).waitFor()
  await shot('missing')
  const dataUrl = JSON.parse(await readFile(resolve('examples/art/lotus.art.json'), 'utf8')).sprites[0].src
  const chooser = page.waitForEvent('filechooser')
  await loc('.modal-art .art-empty').click()
  await (
    await chooser
  ).setFiles({
    name: 'different-file.png',
    mimeType: 'image/png',
    buffer: Buffer.from(dataUrl.split(',')[1], 'base64'),
  })
  await btn('保存资源').waitFor()
  assert.equal(await field('资源 ID').inputValue(), 'fx/青莲_01')
  await btn('保存资源').click()
  await btn('复制 ID fx/青莲_01').waitFor()
  page.once('dialog', async (d) => d.accept())
  await btn('删除资源 fx/青莲_01').click()
  await loc('.catalog-tabs button').filter({ hasText: '待补图' }).click()
  await loc('.modal-art .art-empty').filter({ hasText: '为此 ID 补图' }).waitFor()
  await field('选择特效包').setInputFiles(resolve('examples/art/lotus.art.json'))
  await btn('复制 ID fx/青莲_01').waitFor()
  await field('资源 ID').focus()
  await field('资源 ID').press('End')
  await field('资源 ID').pressSequentially('_copy')
  assert.equal(await field('资源 ID').inputValue(), 'fx/青莲_01_copy')
  await btn('另存为新 ID').click()
  await btn('复制 ID fx/青莲_01_copy').waitFor()
  page.once('dialog', async (d) => d.accept())
  await btn('删除资源 fx/青莲_01_copy').click()
  await art('fx/青莲_01_copy').waitFor({ state: 'detached' })
  await art('fx/青莲_01').click()
  await loc('.catalog-links button').first().click()
  assert.equal(await field('特效 ID').inputValue(), 'fx/青莲_01')
  await btn('特效库').click()
  await field('搜索特效').fill('lightning')
  await art('lightning').click()
  await btn('替换当前特效').click()
  assert.equal(await field('特效 ID').inputValue(), 'lightning')
  await storeDraft(page)
  console.log('✓ 内置和未绑定特效、导入与另存、删除、引用定位和一键插入或替换')
  await btn('裂地重击').click()
  await btn('公共 Buff 库').click()
  assert.equal(await loc('.buff-items button').count(), 18)
  await buff('bleed').click()
  await btn('定位已添加事件').click()
  assert.equal(await field('事件名称').inputValue(), '重击流血')
  assert.equal((await activeSkill(page)).id, 'heavy_strike')
  await btn('公共 Buff 库').click()
  await buff('stun').click()
  await shot('stun')
  assert.match(await loc('.state-card').innerText(), /打断当前动作/)
  assert.equal(await field('施加时机').inputValue(), 'hit:massive')
  const uuid = await loc('.state-card canvas').evaluate((el) => el.toDataURL())
  await buff('freeze').click()
  assert.notEqual(await loc('.state-card canvas').evaluate((el) => el.toDataURL()), uuid)
  for (const id of [
    'weakness',
    'vulnerable',
    'shock',
    'bleed',
    'root',
    'silence',
    'armor',
    'invulnerable',
    'protection',
    'slow',
    'haste',
    'rage',
    'wound',
    'shield',
    'burn',
    'poison',
  ]) {
    await buff(id).click()
    await loc('.state-card canvas').waitFor()
    assert.ok((await loc('.state-card p').innerText()).length > 6)
  }
  await field('查找公共 Buff').fill('出血')
  assert.equal(await loc('.buff-items button').count(), 1)
  await field('查找公共 Buff').fill('')
  await buff('poison').click()
  assert.equal(await loc('.modal-buffs [aria-label="元素"]').inputValue(), 'poison')
  await buff('stun').click()
  await btn('添加至当前技能').click()
  assert.equal(await field('事件名称').inputValue(), '施加眩晕')
  const heavy = await activeSkill(page)
  assert.equal(heavy.buffs.stun.kind, 'stun')
  assert.equal(heavy.steps.apply_stun.on, 'massive.applied')
  await edit('当前世界帧', 56)
  await shot('stun-action')
  await storeDraft(page)
  await btn('裂地重击').click()
  assert.equal((await activeSkill(page)).buffs.stun, undefined)
  await btn('公共 Buff 库').click()
  await buff('rage').click()
  assert.equal(await field('施加时机').inputValue(), 'self')
  await btn('添加至当前技能').click()
  assert.equal((await activeSkill(page)).steps.apply_rage.target, 'self')
  await storeDraft(page)
  console.log('✓ 状态说明和角色外观、通过扣血事件挂眩晕、按帧给自己狂暴、内置技能保持不变')
  for (const width of [1440, 1110, 1030, 960, 835, 768, 560, 390, 360, 320]) {
    await page.setViewportSize({ width, height: width > 620 ? 860 : 780 })
    for (const type of ['投射物库', '特效库']) {
      await btn(type).click()
      await check()
      if (width === 390) await shot(type === '投射物库' ? 'shots-mobile' : 'effects-mobile')
      await close()
    }
  }
  console.log('✓ 18 个公共状态与 320～1440 宽度的资源库布局')
  await page.setViewportSize({ width: 1440, height: 900 })
  await btn('特效库').click()
  const [sheet] = JSON.parse(await readFile('examples/art/lotus.art.json', 'utf8')).sprites
  const oldPack = {
    name: 'legacy.art.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        sprites: [
          { ...sheet, id: 'impact' },
          { ...sheet, id: 'fx/sibling' },
        ],
      }),
    ),
  }
  const restore = async (accept) => {
    const dialog = page.waitForEvent('dialog')
    const loading = field('选择特效包').setInputFiles(oldPack)
    const message = await dialog
    const text = message.message()
    if (accept) await message.accept()
    else await message.dismiss()
    await loading
    assert.match(text, /impact.*内置表现/)
  }
  await restore(false)
  await field('搜索特效').fill('fx/sibling')
  assert.equal(await art('fx/sibling').count(), 0)
  await restore(true)
  await btn('删除资源 impact').waitFor()
  await page.reload()
  await btn('特效库').click()
  await field('搜索特效').fill('impact')
  await art('impact').click()
  await btn('删除资源 impact').waitFor()
  await loc('.modal-art')
    .getByText(/旧图片优先/)
    .waitFor()
  assert.ok(await btn('保存资源').isDisabled())
  await edit('绘制缩放', 1.25)
  await btn('保存资源').click()
  await loc('.modal-art')
    .getByText(/已保存 1 个资源/)
    .waitFor()
  assert.equal(Number(await field('绘制缩放').inputValue()), 1.25)
  page.once('dialog', (dialog) => dialog.accept())
  await btn('删除资源 impact').click()
  await btn('删除资源 impact').waitFor({ state: 'detached' })
  await field('搜索特效').fill('impact')
  await art('impact').click()
  assert.equal(await field('资源 ID').count(), 0)
  await field('搜索特效').fill('fx/sibling')
  await art('fx/sibling').click()
  await btn('删除资源 fx/sibling').waitFor()
  console.log('✓ 同名旧图片可取消导入、重载、修改和移除，内置表现恢复，同包其他图片保留')
  assert.deepEqual(errors, [])
} catch (error) {
  console.error(errors)
  await shot('failure')
  throw error
} finally {
  await browser.close()
}
