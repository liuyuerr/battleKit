import { activeSkill, storeDraft } from './editor-test-helpers.mjs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { join, resolve } from 'node:path'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { preview } from 'vite'

const output = resolve('artifacts/browser')
await mkdir(output, { recursive: true })
const file = (path) => pathToFileURL(resolve('dist/offline/' + path)).href
const browser = await chromium.launch({ channel: process.env.PW_BROWSER || 'chrome', headless: true })
let page
let host
const results = []
const problems = []
const requests = []
function success(msg) {
  results.push(msg)
  console.log('  ✓ ' + msg)
}
function track(p, offline = true) {
  p.setDefaultTimeout(5500)
  p.on('pageerror', (e) => problems.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') problems.push(m.text().slice(0, 250) + ' ' + m.location().url.slice(0, 130))
  })
  p.on('request', (r) => {
    if (/^https?:/i.test(r.url())) {
      if (offline || !r.url().startsWith('http://127.0.0.1:')) problems.push('意外外链 ' + r.url())
      requests.push(r.url())
    }
  })
}
const loc = (s) => page.locator(s)
const button = (name) => page.getByRole('button', { name, exact: true })
const shot = (name) => page.screenshot({ path: join(output, name + '.png'), animations: 'disabled' })
const field = (name) => page.getByRole('spinbutton', { name, exact: true })
const active = () => activeSkill(page)
const change = async (name, val) => {
  const input = field(name)
  await input.fill(String(val))
  await input.press('Enter')
}
const sizes = () =>
  page.evaluate(() =>
    ['.workspace', '.center', '.canvas-wrap', '.playback', '.bench', '.bk-timeline'].map((sel) => {
      const el = document.querySelector(sel)
      if (!el) return [sel, 'absent']
      return [sel, el.clientWidth, el.scrollWidth, el.getBoundingClientRect().right]
    }),
  )
async function download(label) {
  const get = page.waitForEvent('download')
  await button(label).click()
  const object = await get
  const path = join(output, object.suggestedFilename())
  await object.saveAs(path)
  return { path, buf: await readFile(path) }
}
async function importFile(path) {
  await storeDraft(page)
  await loc('input[aria-label="选择技能文件"]').setInputFiles(path)
  await button('确认导入').click()
}
const drag = async (x, y, dx, dy = 0) => {
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y + dy, { steps: 8 })
  await page.mouse.up()
}
try {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
    offline: true,
  })
  page = await ctx.newPage()
  track(page)
  await page.goto(file('BattleKit.html'))
  await loc('.skill-main').last().waitFor()
  await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0))
  assert.equal(await loc('.skill-main').count(), 19)
  assert.equal(await loc('.bktl-clip[data-locked=true]').count(), 5)
  assert.equal(await field('当前世界帧').inputValue(), '23')
  assert.equal(await loc('.bktl-ruler').getAttribute('aria-valuenow'), '21')
  await shot('editor')
  await button('公共 Buff 库').click()
  await loc('.buff-items [data-buff="burn"]').waitFor()
  assert.equal(await loc('.buff-users .buff-link[aria-pressed="true"]').count(), 3)
  await page.mouse.move(8, 8)
  await shot('buff-library')
  await loc('.buff-tools').getByRole('button', { name: '连招验证' }).click()
  assert.equal(await loc('.combo-total strong').innerText(), '645')
  const traceRow = (kind, frame) => loc('.combo tr[data-kind="' + kind + '"][data-frame="' + frame + '"]')
  assert.equal(await traceRow('add', 54).locator('td').nth(4).innerText(), '2')
  assert.deepEqual(await traceRow('damage', 86).locator('td:nth-child(7)').allTextContents(), ['140', '72'])
  await page.mouse.move(8, 8)
  await shot('buff-combo')
  await button('定义与引用').click()
  await change('每层周期倍率', 0.25)
  await loc('.buff-tools').getByRole('button', { name: '连招验证' }).click()
  assert.equal(await loc('.combo-total strong').innerText(), '708')
  await button('撤销修改').click()
  assert.equal(await loc('.combo-total strong').innerText(), '645')
  await page.keyboard.press('Escape')
  success('公共灼烧被三招引用，逐帧两层引爆，编辑倍率和撤销同步所有技能')
  const meter = () => loc('.meters b').allTextContents()
  assert.deepEqual(await meter(), ['1', '186'])
  const ruler = loc('.bktl-ruler')
  await ruler.focus()
  await ruler.press('ArrowRight')
  assert.equal(await field('当前世界帧').inputValue(), '24')
  assert.equal(await ruler.getAttribute('aria-valuenow'), '22')
  await ruler.press('End')
  assert.deepEqual(await meter(), ['1', '240'])
  assert.equal(await field('当前世界帧').inputValue(), '77')
  assert.equal(await field('技能总帧数').inputValue(), '38')
  assert.equal(await loc('.bktl-cursor-tag').innerText(), 'W77')
  assert.ok(await button('添加事件').first().isDisabled())
  await loc('.bktl-clip[data-locked=true]').last().click()
  assert.equal(await field('当前世界帧').inputValue(), '62')
  assert.equal(await field('每层周期倍率').inputValue(), '0.18')
  assert.equal(await loc('.bktl-cursor-tag').innerText(), 'W62')
  await loc('.bktl-clip[aria-label*="世界帧 47"]').click()
  assert.equal(await field('当前世界帧').inputValue(), '47')
  assert.deepEqual(await meter(), ['1', '222'])
  await change('当前世界帧', 40)
  await ruler.focus()
  await ruler.press('ArrowLeft')
  assert.equal(await field('当前世界帧').inputValue(), '39')
  assert.equal(await loc('.bktl-cursor-tag').innerText(), '37')
  await ruler.press('ArrowRight')
  assert.equal(await field('当前世界帧').inputValue(), '40')
  assert.equal(await loc('.bktl-cursor-tag').innerText(), 'W40')
  success('世界帧与动作帧映射，灼烧时间和来源定位')
  const oldSkill = await active()
  await change('当前世界帧', 47)
  await button('资源').click()
  await button('返回资源列表').click()
  await loc('.resource-row').filter({ hasText: '灼烧' }).click()
  assert.equal(await field('层数上限').inputValue(), '3')
  assert.equal(await field('持续时间').inputValue(), '60')
  await button('连放验证').click()
  assert.match(await loc('.stack-count').innerText(), /1 → 2 → 3/)
  const burns = loc('.buff-history tr[data-kind=tick]')
  assert.deepEqual(await burns.nth(5).locator('td').allTextContents(), ['107', '周期', '3', '54'])
  assert.deepEqual(await meter(), ['1', '222'])
  assert.equal(await field('当前世界帧').inputValue(), '47')
  await page.mouse.move(8, 8)
  await shot('burn')
  await page.getByLabel('验证对象', { exact: true }).selectOption('102')
  assert.match(await loc('.stack-count').innerText(), /1 → 2$/)
  assert.deepEqual(await active(), oldSkill)
  await change('层数上限', 1)
  assert.equal(await loc('.stack-count').count(), 0)
  await button('连放验证').click()
  assert.match(await loc('.stack-count').innerText(), /1 → 1 → 1/)
  await button('撤销 (Ctrl+Z)').click()
  assert.deepEqual(await active(), oldSkill)
  success('动作结束后的跳伤逐帧定位，三次连续施放按目标叠层，修改层数上限后重新模拟')
  const viewport = loc('.canvas-wrap')
  const surface = loc('.canvas-wrap canvas')
  const grid = button('显示地面网格 (G)')
  const viewMode = () => viewport.getAttribute('data-view')
  const switchLayer = (name) => page.getByRole('switch', { name, exact: true })
  // Chrome may switch Canvas backends after readback. Compare layer colours and unit bounds,
  // allowing for differences in antialiasing on the grid and the edge of each circle.
  const mapPixels = () =>
    surface.evaluate((el) => {
      const pixels = el.getContext('2d').getImageData(0, 0, el.width, el.height).data
      let attacks = 0,
        bodies = 0,
        shots = 0,
        hits = 0,
        fill = 0
      let left = el.width,
        right = 0,
        top = el.height,
        bottom = 0
      for (let i = 0; i < pixels.length; i += 4) {
        const r = pixels[i],
          g = pixels[i + 1],
          b = pixels[i + 2]
        if (r > 205 && g > 113 && g < 199 && b < 126) attacks++
        if (r > 203 && g >= 200 && b < 135) hits++
        if (r > 181 && g < 140 && b < 145 && Math.abs(g - b) < 24) bodies++
        if (r < 125 && g >= 174 && b > 195 && b > g) shots++
        if (r > 50 && r > g + 3 && r > b + 3 && g >= 50 && b >= 45 && r < 100) fill++
        if (Math.abs(r - 163) < 3 && Math.abs(g - 61) < 3 && Math.abs(b - 80) < 3) {
          const x = (i >> 2) % el.width,
            y = Math.floor((i >> 2) / el.width)
          left = Math.min(x, left)
          right = Math.max(x, right)
          top = Math.min(y, top)
          bottom = Math.max(y, bottom)
        }
      }
      return { attacks, bodies, shots, hits, fill, units: [left, top, right, bottom] }
    })
  const checkLayer = async (name, key) => {
    const before = (await mapPixels())[key]
    await switchLayer(name).click()
    assert.ok((await mapPixels())[key] < before * 0.75, name + ' 应隐藏对应轮廓')
    await switchLayer(name).click()
    assert.ok(Math.abs((await mapPixels())[key] - before) < before * 0.15, name + ' 可单独复原')
  }
  await button('焰影突斩').click()
  const cleanSkill = await active()
  assert.equal(await viewMode(), 'game')
  await button('XZ 顶视图 (T)').click()
  assert.equal(await viewMode(), 'xz')
  assert.equal(await grid.getAttribute('aria-pressed'), 'true')
  assert.match(await loc('.range-active').innerText(), /扇形 2.68 m · 108°/)
  await button('定位').click()
  assert.equal(await field('当前世界帧').inputValue(), '17')
  await page.mouse.move(5, 5)
  await shot('xz')
  const activePixels = await mapPixels()
  await page.keyboard.press('b')
  assert.ok((await mapPixels()).attacks < activePixels.attacks * 0.1)
  assert.equal(await loc('.range-active').count(), 0)
  await page.keyboard.press('b')
  assert.ok((await mapPixels()).attacks > activePixels.attacks * 0.9)
  await button('碰撞显示设置').click()
  await shot('collision')
  await checkLayer('技能判定范围', 'attacks')
  await checkLayer('角色受击圈', 'bodies')
  await checkLayer('本帧命中标记', 'hits')
  const opacity = page.getByRole('slider', { name: '范围填充不透明度' })
  await opacity.press('Home')
  assert.equal(await opacity.inputValue(), '0')
  assert.ok((await mapPixels()).fill < activePixels.fill * 0.25)
  await button('仅当前帧').click()
  await page.keyboard.press('Escape')
  await change('当前世界帧', 0)
  assert.equal(await loc('.range-reference').count(), 0)
  await button('显示设置').click()
  await loc('.open-layers').click()
  await button('选中常显').click()
  await page.keyboard.press('Escape')
  await button('定位参考范围 cut').click()
  assert.equal(await field('当前世界帧').inputValue(), '17')
  assert.deepEqual(await meter(), ['1', '186'])
  await page.keyboard.press('g')
  assert.equal(await grid.getAttribute('aria-pressed'), 'false')
  await page.keyboard.press('t')
  assert.equal(await viewMode(), 'game')
  await page.keyboard.press('g')
  assert.equal(await grid.getAttribute('aria-pressed'), 'true')
  await page.keyboard.press('t')
  assert.equal(await grid.getAttribute('aria-pressed'), 'false')
  await page.reload({ waitUntil: 'load' })
  await viewport.waitFor()
  assert.equal(await viewMode(), 'xz')
  assert.equal(await grid.getAttribute('aria-pressed'), 'false')
  await button('碰撞显示设置').click()
  assert.equal(await opacity.inputValue(), '0')
  await button('恢复默认').click()
  await page.keyboard.press('Escape')
  await page.keyboard.press('g')
  assert.equal(await grid.getAttribute('aria-pressed'), 'true')
  assert.deepEqual(await active(), cleanSkill)
  success('XZ 正交顶视、判定图层独立显隐、透明度、参考帧定位和两套网格偏好持久化')

  const area = await surface.boundingBox()
  const s = Math.min((area.width - 36) / 15.6, (area.height - 94) / 7.8)
  const cx = area.x + area.width / 2,
    cz = area.y + area.height / 2 + 4
  const units = async () => (await mapPixels()).units
  const startUnits = await units()
  const displacement = async () => Math.max(...(await units()).map((n, i) => Math.abs(n - startUnits[i])))
  await drag(cx - 4 * s, cz + 1.5 * s, 52, -20)
  assert.ok(Math.abs((await displacement()) - 52) <= 2)
  await page.mouse.dblclick(cx - 4 * s, cz + 1.5 * s)
  assert.ok((await displacement()) <= 2)
  await page.mouse.move(cx - 3 * s, cz + s)
  await page.mouse.wheel(0, -180)
  await page.waitForFunction(() => document.querySelector('.zoom-level').textContent !== '100%')
  await button('重置顶视图').click()
  assert.ok((await displacement()) <= 2)
  await button('适配可见判定范围').click()
  assert.ok((await displacement()) > 10)
  await button('重置顶视图').click()
  assert.deepEqual(await active(), cleanSkill)
  await drag(cx + (2.68 - 0.8) * s, cz, 1.42 * s)
  assert.ok(Math.abs((await active()).steps.cut.radius - 4.1) < 0.06)
  assert.deepEqual(await meter(), ['2', '372'])
  await button('撤销 (Ctrl+Z)').click()
  assert.deepEqual(await meter(), ['1', '186'])
  await drag(cx - 0.8 * s, cz, 0, 3.2 * s)
  assert.deepEqual(await meter(), ['0', '0'])
  await button('复位站位').click()
  assert.deepEqual(await meter(), ['1', '186'])
  assert.deepEqual(await active(), cleanSkill)
  success('顶视平移、滚轮缩放、自动适配和复位，扇形半径拖动与仅沿 Z 轴移出范围')
  await button('陨星坠落').click()
  await button('定位参考范围 impact').click()
  assert.equal(await field('当前世界帧').inputValue(), '58')
  assert.match(await loc('.range-active').innerText(), /圆形 2.45 m/)
  assert.deepEqual(await meter(), ['4', '684'])
  await change('当前世界帧', 57)
  assert.match(await loc('.range-active').innerText(), /空中/)
  assert.deepEqual(await meter(), ['0', '0'])
  await button('追焰火球').click()
  await button('碰撞显示设置').click()
  await checkLayer('投射物碰撞范围', 'shots')
  await page.keyboard.press('Escape')
  await button('定位参考范围 blast').click()
  assert.equal(await field('当前世界帧').inputValue(), '38')
  await button('奔雷连锁').click()
  await button('定位参考范围 chain').click()
  assert.equal(await field('当前世界帧').inputValue(), '22')
  assert.match(await loc('.range-active').innerText(), /连锁/)
  await button('破空三连').click()
  await button('碰撞显示设置').click()
  await button('全部常显').click()
  await page.keyboard.press('Escape')
  assert.match(await loc('.range-active').innerText(), /矩形/)
  await page.getByLabel('其他参考帧', { exact: true }).selectOption('c')
  assert.equal(await field('当前世界帧').inputValue(), '62')
  await button('碰撞显示设置').click()
  await button('恢复默认').click()
  await page.keyboard.press('Escape')
  await button('游戏视角').click()
  assert.equal(await grid.getAttribute('aria-pressed'), 'true')
  await grid.click()
  success('落地范围、弹道末段与爆炸、五跳连锁及三连击多参考帧选择')
  await button('焰影突斩').click()
  await change('半径', 0.3)
  assert.deepEqual(await meter(), ['0', '0'])
  await button('撤销 (Ctrl+Z)').click()
  assert.deepEqual(await meter(), ['1', '186'])
  await button('重做 (Ctrl+Y)').click()
  assert.deepEqual(await meter(), ['0', '0'])
  await button('撤销 (Ctrl+Z)').click()
  await change('半径', 4.1)
  assert.deepEqual(await meter(), ['2', '372'])
  await storeDraft(page)
  await page.reload({ waitUntil: 'load' })
  assert.equal(await field('半径').inputValue(), '4.1')
  await change('半径', 2.68)
  const box = await loc('.canvas-wrap canvas').boundingBox()
  const xScale = box.width / 13.3
  const pivot = (4.16 - 2.9) / 2 + 0.672
  const x = box.x + box.width * 0.5 + (-0.8 + 2.68 - pivot) * xScale,
    y = box.y + box.height * 0.752
  await drag(x, y, xScale * 1.46)
  const radius = (await active()).steps.cut.radius
  assert.ok(radius >= 4.05 && radius <= 4.2, '拖动扇形半径 ' + radius)
  assert.deepEqual(await meter(), ['2', '372'])
  await button('撤销 (Ctrl+Z)').click()
  assert.equal((await active()).steps.cut.radius, 2.68)
  await drag(
    x + xScale * (4.16 + 0.02 - 1.88),
    y + 0.76 * Math.min(box.height * 0.051, xScale * 0.41) - 30,
    -xScale * 0.48,
    12,
  )
  await button('复位站位').click()
  success('命中、未命中、多人命中，撤销重做、场景拖动和刷新持久化')
  const chip = loc('[data-event-id="cut"]')
  const clip = await chip.boundingBox()
  // The eight action ticks include two extra world ticks at impact. Drag three ruler columns.
  const hold = await loc('[data-event-id="stop"]').boundingBox()
  const pixelsPerTick = hold.width / 2
  assert.ok(Math.abs(clip.width + 1 - pixelsPerTick * 10) < 0.2)
  await drag(clip.x + clip.width * 0.5, clip.y + clip.height * 0.5, Math.round(pixelsPerTick * 3))
  assert.equal((await active()).steps.cut.start, 20)
  assert.equal((await active()).steps.cut.endExclusive, 28)
  await button('撤销 (Ctrl+Z)').click()
  await button('停用「判定」轨道').click()
  assert.deepEqual(await meter(), ['0', '0'])
  await button('启用「判定」轨道').click()
  assert.deepEqual(await meter(), ['1', '186'])
  await chip.click()
  await page.keyboard.press('Control+c')
  await page.keyboard.press('Control+v')
  const copied = (await active()).steps
  assert.equal(copied.cut_2.start, 21)
  assert.equal(copied.strike_2.on, 'cut_2.hit')
  await page.keyboard.press('Control+z')
  assert.equal((await active()).steps.cut_2, undefined)
  success('时间轴拖动、轨道禁用、粘贴时重连引用')
  await button('训练参数').click()
  await change('起始间距', 8.1)
  await button('应用参数').click()
  assert.deepEqual(await meter(), ['0', '0'])
  await button('训练参数').click()
  await button('恢复技能预设').click()
  await change('目标防御', 100)
  await button('应用参数').click()
  assert.deepEqual(await meter(), ['1', '93'])
  await button('焰影突斩').click()
  await button('否').click()
  await page
    .getByRole('button', { name: /触发逻辑/ })
    .first()
    .click()
  await shot('triggers')
  await loc('.logic-targets .link-row').filter({ hasText: '斩击伤害' }).first().click()
  await change('攻击倍率', 3.2)
  const edited = await active()
  assert.equal(edited.steps.strike.power, 3.2)
  assert.deepEqual(await meter(), ['1', '320'])
  await button('战斗日志').click()
  assert.match(await loc('.t-damage').first().innerText(), /320/)
  const trace = JSON.parse((await download('导出当前战斗日志')).buf.toString())
  assert.equal(trace.summary.damage, 320)
  await shot('log')
  success('距离与防御参数、下游伤害调整、战斗日志及下载')
  const popup = page.waitForEvent('popup')
  await button('试玩').click()
  const game = await popup
  track(game)
  await game.waitForSelector('#slots button')
  assert.equal(await game.locator('#skill-name').innerText(), edited.name)
  await game.locator('[data-action=attack]').click()
  await game.waitForFunction(() => Number(document.querySelector('#damage').textContent) >= 320)
  await game.waitForFunction(() => Number(document.querySelector('#damage').textContent) === 374)
  assert.equal(await game.locator('#hits').innerText(), '1')
  await game.close()
  success('单文件断网打开试玩，实际传递修改后技能并得到 374 点总伤害')
  await button('导出').click()
  const source = await download('下载文件')
  assert.deepEqual(JSON.parse(source.buf.toString()), await active())
  await button('导出').click()
  await loc('.format-options button').filter({ hasText: '运行时 .bytes' }).click()
  const bytes = await download('下载文件')
  const packed = JSON.parse(gunzipSync(bytes.buf))
  assert.equal(packed.steps.strike.power, 3.2)
  assert.equal(packed.demo, undefined)
  assert.equal(packed.steps.cut.label, undefined)
  await button('导出').click()
  await loc('.format-options button').filter({ hasText: '整个技能库' }).click()
  const library = await download('下载文件')
  assert.equal(JSON.parse(library.buf).length, 21)
  await button('导出').click()
  await loc('.format-options button').filter({ hasText: '离线试玩 HTML' }).click()
  const playable = await download('下载文件')
  const independent = await ctx.newPage()
  track(independent)
  await independent.goto(pathToFileURL(playable.path).href)
  await independent.locator('#slots button').first().waitFor()
  assert.equal(await independent.locator('#origin').textContent(), '自定义')
  await independent.locator('[data-action=attack]').click()
  await independent.waitForFunction(() => Number(document.querySelector('#damage').textContent) === 374)
  await independent.close()
  success('导出的单文件技能试玩页独立打开，携带作者已修改的技能')
  await importFile(bytes.path)
  assert.equal((await active()).steps.strike.power, 3.2)
  assert.equal((await active()).demo, undefined)
  await importFile(source.path)
  assert.deepEqual(await active(), JSON.parse(source.buf))
  success('JSON、gzip bytes 和整个技能库的下载与文件恢复')
  await button('JSON').click()
  const editor = loc('.source-code textarea')
  const value = JSON.parse(await editor.inputValue())
  value.steps.strike.on = 'missing.hit'
  await editor.fill(JSON.stringify(value))
  assert.equal(await button('应用 JSON').isDisabled(), true)
  assert.match(await loc('.code-error').innerText(), /missing.hit/)
  await button('时间轴').click()
  await button('取消').click()
  assert.match(await editor.inputValue(), /missing.hit/)
  value.steps.strike.on = 'cut.hit'
  value.steps.strike.power = 2.1
  await editor.fill(JSON.stringify(value, null, 2))
  await editor.press('Control+Enter')
  assert.deepEqual(await meter(), ['1', '210'])
  await editor.fill(
    JSON.stringify([
      { op: 'test', path: '/steps/strike/power', value: 2.1 },
      { op: 'replace', path: '/steps/cut/radius', value: 4.1 },
    ]),
  )
  assert.match(await loc('.patch-preview').innerText(), /steps\/cut\/radius/)
  await button('应用 JSON').click()
  assert.deepEqual(await meter(), ['2', '420'])
  await editor.fill(JSON.stringify([{ op: 'test', path: '/steps/strike/power', value: 9 }]))
  assert.equal(await button('应用 JSON').isDisabled(), true)
  assert.match(await loc('.code-error').innerText(), /原值/)
  await button('还原').click()
  await button('撤销 (Ctrl+Z)').click()
  assert.deepEqual(await meter(), ['1', '210'])
  success('粘贴增量补丁，显示修改路径、原值冲突保护和一次撤销')
  const gate = (value) => JSON.stringify([{ op: 'add', path: '/steps/strike/when', value }])
  await editor.fill(gate('cut.hit && (!target:burn || missing.hit)'))
  assert.equal(await button('应用 JSON').isDisabled(), true)
  assert.match(await loc('.code-error').innerText(), /missing.hit/)
  await editor.fill(gate('cut.hit && (target:burn || !cut.hit)'))
  await button('应用 JSON').click()
  assert.deepEqual(await meter(), ['1', '0'])
  await button('撤销 (Ctrl+Z)').click()
  assert.deepEqual(await meter(), ['1', '210'])
  success('组合条件检查未执行分支的无效引用，命中后按条件跳过伤害并可撤销')
  await button('资源').click()
  await loc('.resource-row').first().click()
  await change('周期时间', 12)
  assert.equal((await active()).buffs.burn.interval, 12)
  await button('技能设置').click()
  await change('冷却时间', 70)
  assert.equal((await active()).cooldown, 70)
  await button('时间轴').click()
  await button('添加事件').click()
  await shot('commands')
  await page.getByRole('searchbox', { name: '搜索命令' }).fill('heAL')
  await loc('.op-card').first().click()
  assert.equal((await active()).steps.heal.op, 'Heal')
  await button('删除所选事件').last().click()
  assert.equal((await active()).steps.heal, undefined)
  success('非法 JSON 拦截、放弃保护、应用与撤销，资源、技能和事件增删')
  await storeDraft(page)
  await button('新建技能').first().click()
  await loc('input[aria-label="新技能名称"]').fill('试作冰雨')
  await loc('[aria-label="起始模板"]').selectOption('frost_nova')
  await button('创建技能').click()
  const made = await active()
  assert.equal(made.name, '试作冰雨')
  assert.ok(made.buffs.frozen)
  await storeDraft(page)
  await button('试作冰雨 更多操作').click()
  await button('复制技能').click()
  assert.equal((await active()).name, '试作冰雨 副本')
  await button('试作冰雨 副本 更多操作').click()
  await button('删除技能').click()
  await button('删除').click()
  assert.equal((await active()).name, '试作冰雨')
  await loc('input[aria-label="搜索技能"]').fill('counter')
  assert.equal(await loc('.skill-main').count(), 1)
  await button('影遁反击').click()
  assert.deepEqual(await meter(), ['1', '248'])
  await loc('input[aria-label="搜索技能"]').fill('')
  await button('训练参数').click()
  await loc('[aria-label="按演示脚本自动输入"]').click()
  await button('应用参数').click()
  assert.deepEqual(await meter(), ['1', '248'])
  await button('训练参数').click()
  await loc('[aria-label="模拟来袭"]').click()
  await button('应用参数').click()
  assert.deepEqual(await meter(), ['0', '0'])
  await button('战斗日志').click()
  assert.equal(await loc('.t-damage').count(), 0)
  await button('训练参数').click()
  await loc('[aria-label="模拟来袭"]').click()
  const timing = loc('input[aria-label="遭受攻击帧"]')
  await timing.fill('0')
  await timing.press('Enter')
  await button('应用参数').click()
  assert.deepEqual(await meter(), ['1', '248'])
  await button('训练参数').click()
  await timing.fill('30')
  await timing.press('Enter')
  await button('应用参数').click()
  assert.deepEqual(await meter(), ['0', '0'])
  // The log only includes events up to the preview playhead (F23 on this skill).
  await change('当前世界帧', 30)
  assert.match(await loc('.t-damage').innerText(), /敌方来袭.*85/)
  success('从模板新建、复制、搜索、删除、模拟输入与模拟来袭独立，反击三种结果')
  await button('焰影突斩').click()
  await button('视频参考').click()
  await page.bringToFront()
  const avi = await page.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 240
    c.height = 120
    const g = c.getContext('2d')
    const stream = c.captureStream(0)
    const [video] = stream.getVideoTracks()
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' }),
      data = []
    recorder.ondataavailable = (e) => data.push(e.data)
    const complete = new Promise((done) => (recorder.onstop = done))
    // Request the synthetic frames explicitly. A busy renderer can leave
    // an offscreen canvas recorder with only a WebM header at a fixed deadline.
    recorder.start(200)
    for (let i = 0; i < 72; i++) {
      g.fillStyle = '#17212e'
      g.fillRect(0, 0, 240, 120)
      g.fillStyle = '#ff8744'
      g.fillRect((i % 18) * 10, 44, 32, 32)
      video.requestFrame()
      await new Promise((done) => requestAnimationFrame(done))
      await new Promise((done) => setTimeout(done, 41))
      if (i >= 17 && data.some((chunk) => chunk.size > 300)) break
    }
    recorder.stop()
    await complete
    stream.getTracks().forEach((t) => t.stop())
    return Array.from(new Uint8Array(await new Blob(data).arrayBuffer()))
  })
  await loc('.video-panel input[type=file]').setInputFiles({
    name: 'timing.webm',
    mimeType: 'video/webm',
    buffer: Buffer.from(avi),
  })
  assert.ok(avi.length > 300, '参考视频录制未取得有效帧')
  await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
  await button('设为 0 帧').click()
  await button('视频前进 1/60 秒').click()
  await page.waitForFunction(() => document.querySelector('video').currentTime > 0)
  await loc('input[aria-label="标记动作"]').fill('开始挥击')
  await button('标记').click()
  const marks = JSON.parse((await download('下载标记')).buf)
  assert.equal(marks.marks[0].label, '开始挥击')
  assert.ok(marks.marks[0].frame >= 1)
  await button('生成 AI 上下文').click()
  await loc('textarea[aria-label="技能修改描述"]').fill(
    '调整剑刃范围。自定义经验包只覆盖镜头，取消所有震屏。',
  )
  const prompt = await loc('textarea[aria-label="AI 上下文预览"]').inputValue()
  for (const phrase of ['开始挥击', '调整剑刃范围', 'ember_dash', 'AddBuff', 'buffs'])
    assert.ok(prompt.includes(phrase))
  await loc('summary').filter({ hasText: '打击感制作指引' }).click()
  const guide = await loc('.impact-guide[open] p').allTextContents()
  const levels = await loc('.impact-guide tbody tr').evaluateAll((rows) =>
    rows.map((r) => Array.from(r.cells, (c) => c.textContent)),
  )
  assert.deepEqual(levels[2], ['重砸、反击', '0.30～0.42', '11～16', '0.015～0.03', '4～5'])
  assert.ok(guide.some((s) => s.includes('CameraShake') && s.includes('.applied')))
  assert.ok(guide.some((s) => s.includes('后坐') && s.includes('.start') && s.includes('minGap')))
  assert.ok(guide.some((s) => s.includes('BeginStage') && s.includes('自身结果')))
  assert.ok(
    guide.every((s) => !/[FW]\d+/.test(s)),
    '通用制作指引不应夹带具体动作帧表',
  )
  assert.ok(guide.some((s) => s.includes('afterimage') && s.includes('独立攻击')))
  assert.ok(guide.some((s) => s.includes('SceneDim') && s.includes('0.50～0.70')))
  assert.ok(guide.some((s) => s.includes('HitStop') && s.includes('poseHold')))
  assert.ok(prompt.includes('只返回 JSON Patch 数组'))
  await button('返回完整技能').click()
  const full = await loc('textarea[aria-label="AI 上下文预览"]').inputValue()
  const craft = await readFile('docs/skill-craft-guide.md', 'utf8')
  const brief = craft.match(/<!-- battlekit:brief -->([\s\S]*?)<!-- \/battlekit:brief -->/)?.[1].trim()
  assert.ok(brief)
  for (const context of [prompt, full]) {
    assert.ok(context.includes(brief) && !context.includes('<!-- battlekit:brief -->'))
    assert.ok(
      context.includes('自定义经验包只覆盖镜头，取消所有震屏。') && context.includes('按指定范围替换'),
    )
  }
  assert.ok(full.includes('仅输出一份完整的 JSON 技能对象'))
  assert.ok(guide.every((s) => prompt.includes(s) && full.includes(s)))
  for (const [name, ...values] of levels) {
    for (const text of [prompt, full]) {
      const row = text.split('\n').find((line) => line.startsWith(name))
      assert.ok(values.every((value) => row?.includes(value)))
    }
  }
  success('补丁和完整技能两种 AI 上下文均带有可见的打击感选用条件和参数')
  await button('关闭弹窗').click()
  success('本地 WebM 视频载入、1/60 秒标记、AI 提示词与标记下载')
  await importFile(library.path)
  await loc('.skill-main').first().waitFor()
  await storeDraft(page)
  const ids = await loc('.builtin-library .skill-main').evaluateAll((list) =>
    list.map((el) => el.getAttribute('aria-label')),
  )
  assert.equal(ids.length, 19)
  for (const name of ids) {
    await button(name).first().click()
    await ruler.focus()
    await ruler.press('End')
    if (name === '回春结界') {
      assert.equal(Number(await loc('.heal-total').innerText()), 25)
      assert.equal(Number((await meter())[1]), 0)
    } else assert.ok(Number((await meter())[1]) > 0, '样例验证 ' + name)
  }
  success('逐个打开技能并跳至末帧，核对攻击技能的实际伤害和回春结界的治疗效果')
  for (const [width, height] of [
    [1920, 1080],
    [1440, 900],
    [1280, 720],
    [1024, 768],
    [900, 700],
    [768, 1024],
    [390, 844],
    [375, 667],
    [360, 740],
    [320, 640],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(90)
    const sample = await sizes()
    for (const [sel, client, scroll, right] of sample) {
      assert.ok(
        right <= width + 0.6 && client >= 70,
        sel + ' 发生横向裁切 ' + width + ' ' + JSON.stringify(sample),
      )
    }
    if ([390, 1280].includes(width)) await shot('viewport-' + width)
    await button('XZ 顶视图 (T)').click()
    await button('碰撞显示设置').click()
    const bounds = await viewport.boundingBox()
    for (const selector of ['.projection', '.collision-tools', '.collision-menu', '.field-zoom']) {
      const rect = await loc(selector).boundingBox()
      assert.ok(
        rect.x >= bounds.x - 0.5 &&
          rect.y >= bounds.y - 0.5 &&
          rect.x + rect.width <= bounds.x + bounds.width + 0.5 &&
          rect.y + rect.height <= bounds.y + bounds.height + 0.5,
        '顶视工具超出视口 ' + width + ' ' + selector,
      )
    }
    await button('游戏视角').click()
  }
  await button('打开技能库').click()
  await button('焰影突斩').click()
  await button('打开属性面板').click()
  await change('半径', 0.5)
  await button('关闭属性').click()
  assert.deepEqual(await meter(), ['0', '0'])
  success('10 组视窗无核心区域溢出，小屏抽屉可修改属性')
  await page.goto(file('BattleKit-Play.html') + '#id=fireball')
  await loc('#slots button').last().waitFor()
  assert.equal(await loc('#skill-name').innerText(), '追焰火球')
  await page.keyboard.press('1')
  await page.waitForFunction(() => Number(document.querySelector('#damage').textContent) === 422)
  assert.equal(await loc('#damage').innerText(), '422')
  await page.goto(file('BattleKit-Play.html') + '#id=detonate')
  await loc('#fire-combo').waitFor()
  await page.keyboard.press('g')
  await page.waitForFunction(() => document.querySelector('#damage').textContent === '645')
  assert.equal(await loc('#detonate-damage').innerText(), '212')
  assert.match(await loc('#detonate-split').innerText(), /140.*72/)
  await shot('buff-game')
  success('演武场 G 键从内置单目标预设完成跨技能灼烧、引爆和分项显示')
  assert.equal(requests.length, 0)
  success('单文件试玩页断网冷开，独立启动，离线测试期间没有 HTTP 请求')
  await ctx.close()
  host = await preview({ preview: { host: '127.0.0.1', port: 0, open: false }, logLevel: 'error' })
  const root = host.resolvedUrls.local[0]
  const web = await browser.newContext({ viewport: { width: 1366, height: 768 } })
  page = await web.newPage()
  track(page, false)
  await page.goto(root + 'play.html', { waitUntil: 'networkidle' })
  await loc('#slots button').last().waitFor()
  assert.ok(requests.every((k) => !k.includes('/editor-')))
  assert.equal(
    await page.evaluate(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0)),
    true,
  )
  assert.ok(requests.every((k) => !k.includes('/skills/')))
  const net = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .map((t) => [t.name.split('/').pop(), t.encodedBodySize, t.duration]),
  )
  await writeFile(join(output, 'play-network.json'), JSON.stringify(net, null, 2))
  await page.keyboard.press('2')
  await page.waitForFunction(() => Number(document.querySelector('#damage').textContent) >= 186)
  await shot('game')
  await page.goto(root, { waitUntil: 'networkidle' })
  await loc('.bktl-clip').last().waitFor()
  assert.deepEqual(await meter(), ['1', '186'])
  await button('播放 (空格)').click()
  await page.waitForFunction(() => Number(document.querySelector('.frame-display input').value) > 30)
  await button('暂停 (空格)').click()
  success('静态网站试玩分包不含编辑器，网页编辑器播放与暂停')
  assert.deepEqual(problems, [])
  await writeFile(
    join(output, 'checks.json'),
    JSON.stringify({ browser: browser.version(), results, problems, requests }, null, 2),
  )
  console.log('Chrome ' + browser.version() + ' verification passed')
} catch (e) {
  console.error('Browser issues:', problems)
  if (page && !page.isClosed()) await shot('failure').catch(() => {})
  throw e
} finally {
  await browser.close()
  await host?.close()
}
