import { readFile, writeFile, mkdir, mkdtemp, realpath, rm, cp, stat } from 'node:fs/promises'
import { join, resolve, dirname, basename, sep, extname } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { unzipSync } from 'fflate'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const temp = await realpath(tmpdir())
const root = await mkdtemp(join(temp, 'battlekit-smoke-'))
const run = (cwd, ...args) =>
  execFileSync(process.execPath, args, { cwd, stdio: 'inherit', windowsHide: true })
const report = []
const ok = (s) => {
  console.log('✓ ' + s)
  report.push(s)
}
const out = resolve('artifacts/verification')
await mkdir(out, { recursive: true })

async function extract(name, folder) {
  const contents = unzipSync(await readFile('releases/BattleKit-' + name + '.zip'))
  const dest = join(root, folder)
  for (const [key, data] of Object.entries(contents)) {
    const path = resolve(dest, key)
    assert.ok(path.startsWith(dest + sep))
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, data)
  }
  for (const path of Object.keys(contents).filter((k) => k.endsWith('.md'))) {
    const file = join(dest, path)
    for (const match of (await readFile(file, 'utf8')).matchAll(/\]\(([^)\r\n]+)\)/g)) {
      const href = decodeURIComponent(match[1].trim().split('#')[0])
      if (!href || /^https?:\/\//i.test(href)) continue
      assert.doesNotMatch(href, /^(?:[a-z]+:|[\\/])/i, '文档含绝对路径 ' + path + ' ' + href)
      const target = resolve(dirname(file), href)
      assert.ok(target.startsWith(dest + sep), '文档引用包外路径 ' + path + ' ' + href)
      await stat(target)
    }
  }
  return { dir: dest, contents }
}

async function smoke() {
  const pkg = await extract('Runtime', 'runtime-demo')
  const count = JSON.parse(await readFile(join(pkg.dir, 'data/skills.json'), 'utf8')).length
  const cases = JSON.parse(await readFile(join(pkg.dir, 'content/cases/local.json'), 'utf8')).length
  assert.equal(count, 53)
  assert.ok(cases >= 68)
  assert.ok(pkg.contents['content/buffs/burn.json'] && pkg.contents['data/buffs.json'])
  for (const path of ['docs/ai.md', 'docs/skill-craft-guide.md', 'docs/cli.md'])
    assert.ok(pkg.contents[path], path)
  const ai = await extract('AI-Skills', 'ai')
  for (const name of ['battlekit-design', 'battlekit-extend']) {
    for (const file of ['SKILL.md', 'agents/openai.yaml'])
      assert.ok(ai.contents['.agents/skills/' + name + '/' + file])
  }
  run(pkg.dir, 'examples/local.mjs')
  run(pkg.dir, 'examples/integration.mjs')
  run(pkg.dir, 'examples/timeline.mjs')
  run(pkg.dir, 'examples/host/demo.mjs')
  run(pkg.dir, '--test', 'examples/host/verify.mjs')
  run(pkg.dir, 'examples/combo.mjs')
  run(pkg.dir, 'examples/conformance.mjs')
  run(pkg.dir, 'examples/targeting.mjs')
  run(pkg.dir, 'examples/projectile-actions.mjs')
  run(pkg.dir, 'examples/projectile-actions.mjs', resolve('releases/Returning_Sword.projectile.json'))
  ok(
    `独立运行时包在空目录执行，无需安装第三方包，${count} 个技能和 ${cases} 个用例均通过，火球连招结算 645 伤害`,
  )
  const consumer = join(root, 'ts-consumer')
  await mkdir(join(consumer, 'node_modules'), { recursive: true })
  await cp(join(pkg.dir, 'runtime'), join(consumer, 'node_modules', 'battlekit-runtime'), { recursive: true })
  await writeFile(
    join(consumer, 'index.ts'),
    `import { World, decodeSkill, loadProgram, compile, Preview, linkProjectiles,validateProjectileLibrary,validateBuffLibrary, type Skill, type Trace, type InputKey } from 'battlekit-runtime'
import { Timeline, loadPlan, type TimelinePlan } from 'battlekit-runtime/timeline'
import { type BattleRules, type HitEvent, type HitResult } from 'battlekit-runtime'
export function noDamage(e:HitEvent):HitResult {return e.target.alive?{status:'ignored'}:{status:'blocked',reason:'dead'}}
export const rules:BattleRules={
  hit:noDamage,
  interrupt:(victim,event,amount,suggested)=>suggested && amount>10 && !!victim.actor && !!event.target,
  candidates:(q, actors)=> q.side==='enemy'? actors : undefined,
  target:(a,q)=> q.caster!==a,
  compareTargets:(a,b,q)=> q.targetRule==='threat'? b.attack-a.attack : undefined,
}
export function targetList(w:World,skill:Skill){
 const near=w.selectTargets({sort:'lowestHpRatio',maxTargets:2})
 const c=w.cast(compile(skill))
 w.step()
 return c ? w.getTargetList(c,'marks') : near
}
export function standalone(plan:TimelinePlan, host:Timeline<{id:number;facing:1|-1}>){
  return host.createCast(loadPlan(plan,['HitEvent']),{id:12,facing:1})
}
export function loadAuthor(skill: unknown, library: unknown,registry:unknown) {
 validateBuffLibrary(library)
 validateProjectileLibrary(registry)
 return compile(linkProjectiles(skill, registry, library))
}
export async function use(data: ArrayBuffer) {
 const w = new World({targets:3,attack:100})
 const s: Skill = await decodeSkill(data)
 const keys: InputKey[]=['attack']
 const traces: Trace[] = []
 const off=w.onTrace(t=>traces.push(t))
 w.cast(await loadProgram(data))
 w.step(keys)
 off()
 const p = new Preview(s, {}, compile(s)).seek(23)
 return {summary:p.summary(), pending:w.pending, traces}
}
`,
  )
  run(
    consumer,
    resolve('node_modules/typescript/bin/tsc'),
    '--strict',
    '--module',
    'esnext',
    '--moduleResolution',
    'bundler',
    '--target',
    'es2022',
    '--noEmit',
    'index.ts',
  )
  ok('空白 TypeScript 工程只安装已打包目录，公开声明在 strict 模式通过')
  const full = await extract('v' + version, 'source')
  for (const path of ['docs/buff-review.md', 'docs/buff-probe.mjs'])
    assert.ok(!Object.hasOwn(full.contents, 'BattleKit/' + path), path + ' 不应进入源码包')
  assert.ok(full.contents['BattleKit/content/buffs/burn.json'])
  for (const [path, data] of Object.entries(ai.contents))
    assert.deepEqual(full.contents['BattleKit/' + path], data)
  const site = await extract('Web-Play', 'site')
  assert.ok(Object.keys(site.contents).every((f) => !f.includes('editor')))
  const complete = join(full.dir, 'BattleKit')
  assert.equal(await readFile(join(complete, 'package.json'), 'utf8'), await readFile('package.json', 'utf8'))
  run(complete, 'examples/conformance.mjs')
  run(complete, 'examples/combo.mjs')
  ok('源码包及运行时包的本地文档链接有效，随包模块与行为样例一致')

  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css',
    '.js': 'text/javascript',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
  }
  const served = new Set()
  const errors = []
  const server = createServer((req, res) => {
    const path = req.url === '/' ? 'index.html' : req.url.slice(1)
    if (!Object.hasOwn(site.contents, path)) {
      res.writeHead(404)
      res.end()
      errors.push('Missing ' + path)
      return
    }
    served.add(path)
    res.writeHead(200, { 'Content-Type': mime[extname(path)] })
    res.end(site.contents[path])
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  let browser
  try {
    browser = await chromium.launch({ channel: process.env.PW_BROWSER || 'chrome', headless: true })
    const desktop = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } })
    desktop.setDefaultTimeout(9000)
    desktop.on('pageerror', (e) => errors.push(e.message))
    desktop.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url())
    })
    await desktop.goto(pathToFileURL(join(complete, 'dist/offline/BattleKit.html')).href)
    await desktop.locator('.bktl-clip').last().waitFor()
    assert.equal(await desktop.locator('.skill-main').count(), count)
    assert.deepEqual(await desktop.locator('.meters b').allTextContents(), ['1', '186'])
    await desktop.keyboard.press('t')
    await desktop.locator('[data-view=xz] .range-active').waitFor()
    await desktop.getByRole('button', { name: '定位', exact: true }).click()
    assert.equal(await desktop.getByRole('spinbutton', { name: '当前世界帧' }).inputValue(), '17')
    await desktop.getByRole('button', { name: '碰撞显示设置', exact: true }).click()
    assert.equal(await desktop.locator('.collision-menu .range-row').count(), 4)
    await desktop.goto(pathToFileURL(resolve('releases/ember_dash-wide.play.html')).href)
    await desktop.locator('#slots button').first().waitFor()
    await desktop.locator('[data-action=attack]').click()
    await desktop.waitForFunction(() => document.getElementById('damage').textContent === '528')
    assert.equal(await desktop.locator('#hits').innerText(), '2')
    await desktop.goto(pathToFileURL(resolve('releases/meteor_rain.play.html')).href)
    await desktop.locator('#slots button').first().waitFor()
    await desktop.keyboard.press('4')
    await desktop.waitForFunction(() => document.getElementById('damage').textContent === '684')
    assert.equal(await desktop.locator('#hits').innerText(), '4')
    ok('斜落陨星独立 HTML 离线实按 4，4 次接触，3 个目标共扣 684 点')
    for (const [id, damage, hits] of [
      ['pulse_ring', '750', '6'],
      ['returning_sword', '180', '1'],
      ['marked_blades', '360', '3'],
      ['orbit_blades', '258', '6'],
      ['poison_mist', '750', '15'],
      ['detonate', '100', '1'],
      ['ignition', '510', '6'],
      ['chain_lightning', '945', '5'],
      ['whirlwind', '546', '13'],
      ['heavy_strike', '130', '1'],
      ['lightning_storm', '552', '12'],
      ['triple_slash_horizontal', '72', '1'],
      ['triple_slash_thrust', '94', '1'],
      ['triple_slash_finisher', '165', '1'],
    ]) {
      await desktop.goto(pathToFileURL(resolve('releases/' + id + '.play.html')).href)
      await desktop.locator('#skill-name[data-current="' + id + '"]').waitFor()
      await desktop.locator('[data-action=attack]').click()
      await desktop.waitForFunction((n) => document.getElementById('damage').textContent === n, damage, {
        timeout: id === 'chain_lightning' ? 16000 : 9000,
      })
      assert.equal(await desktop.locator('#hits').innerText(), hits)
    }
    ok(
      '回澜电环、归锋飞剑、剑雨、剑阵、毒雾、烈焰引爆、三重烬印、连锁感电、旋斩、轻击流血、风暴和三份独立剑招的离线页面点击施放键，命中数与伤害匹配',
    )
    // Use the real input handlers and drive time with the browser clock to hit both sides of F10.
    const sword = await browser.newPage({ offline: true, viewport: { width: 1280, height: 760 } })
    sword.on('pageerror', (e) => errors.push(e.message))
    sword.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url())
    })
    const start = new Date('2026-01-01T00:00:00Z')
    await sword.clock.install({ time: start })
    await sword.clock.pauseAt(new Date(+start + 4000))
    await sword.goto(pathToFileURL(resolve('releases/returning_sword.play.html')).href)
    await sword.locator('#skill-name[data-current="returning_sword"]').waitFor({ state: 'attached' })
    const key = (k) => sword.keyboard.press(k)
    for (const attempt of ['early', 'late', 'walking', 'dodge']) {
      await key('r')
      await sword.clock.runFor(48)
      await sword.locator('[data-action=attack]').dispatchEvent('click')
      await sword.clock.runFor(80)
      assert.equal(await sword.locator('#prompt').innerText(), '施放中')
      if (attempt === 'early') await key('h')
      await sword.clock.runFor(144)
      if (attempt !== 'early') assert.match(await sword.locator('#prompt').innerText(), /可移动或接招/)
      if (attempt === 'late') await key('h')
      if (attempt === 'walking') await sword.keyboard.down('w')
      if (attempt === 'dodge') await key('k')
      await sword.clock.runFor(448)
      if (attempt === 'walking') await sword.keyboard.up('w')
      assert.equal(await sword.locator('#hits').innerText(), '0')
      await sword.clock.runFor(2080)
      assert.equal(await sword.locator('#hits').innerText(), attempt === 'early' ? '0' : '1')
      assert.equal(await sword.locator('#damage').innerText(), attempt === 'early' ? '0' : '180')
      if (attempt === 'early' || attempt === 'late')
        assert.notEqual(await sword.locator('#hp').innerText(), '1000 / 1000')
    }
    await sword.close()
    ok('归锋飞剑离线点击施放出剑，F10 前 H 受击中止，出剑后 H 受击、W 移动和 K 闪避均只命中一次，伤害 180')
    await desktop.goto(pathToFileURL(resolve('releases/counter.play.html')).href)
    await desktop.locator('#skill-name[data-current="counter"]').waitFor()
    assert.equal(await desktop.locator('[data-action="charge"]').count(), 0)
    const waitForPrompt = async (text) =>
      desktop.waitForFunction((text) => document.getElementById('prompt').textContent.includes(text), text)
    await desktop.keyboard.press('l')
    await waitForPrompt('格挡中')
    await waitForPrompt('冷却')
    assert.equal(await desktop.locator('#hp').innerText(), '1000 / 1000')
    assert.equal(await desktop.locator('#damage').innerText(), '0')
    await desktop.keyboard.press('r')
    await desktop.keyboard.press('l')
    await waitForPrompt('格挡中')
    await desktop.keyboard.press('h')
    await desktop.waitForFunction(() => document.getElementById('damage').textContent === '248')
    assert.equal(await desktop.locator('#hp').innerText(), '1000 / 1000')
    ok('影遁反击无来袭则双方无伤，在格挡窗口按 H 仅对攻击者反斩 248')
    await desktop.goto(pathToFileURL(resolve('releases/meteor_rain.play.html')).href)
    await desktop.locator('#enemy-ai [data-mode="normal"]').click()
    await desktop.waitForFunction(() => document.getElementById('hp').textContent !== '1000 / 1000', null, {
      timeout: 8000,
    })
    assert.equal(await desktop.locator('#damage').innerText(), '0')
    await desktop.locator('#enemy-ai [data-mode="off"]').click()
    ok('单技能 HTML 可切换中级，接近后敌方出刀，受伤不计入玩家输出')
    await desktop.addInitScript(() => {
      const draw = CanvasRenderingContext2D.prototype.drawImage
      window.cells = new Set()
      CanvasRenderingContext2D.prototype.drawImage = function (img, ...args) {
        if (
          this.canvas.id === 'scene' &&
          img.naturalWidth === 640 &&
          img.naturalHeight === 320 &&
          args.length === 8
        )
          window.cells.add(args[0] + ',' + args[1])
        return draw.call(this, img, ...args)
      }
    })
    for (const id of ['sanctuary', 'lotus']) {
      await desktop.goto(pathToFileURL(resolve('releases/' + id + '.play.html')).href)
      await desktop.locator('#skill-name[data-current="' + id + '"]').waitFor()
      await desktop.locator('#settings').click()
      assert.equal(await desktop.locator('#auto-incoming').isChecked(), false)
      await desktop.locator('#auto-incoming').check()
      await desktop.locator('#setup [type=submit]').click()
      await desktop.locator('[data-action=attack]').click()
      await desktop.waitForFunction(() => document.getElementById('hp').textContent === '975 / 1000')
      await desktop.waitForFunction(() => document.getElementById('hp').textContent === '1000 / 1000')
      assert.equal(await desktop.locator('#damage').innerText(), '0')
      if (id === 'lotus') {
        await desktop.waitForFunction(() => window.cells.size >= 4)
        assert.equal(await desktop.locator('#battlekit-art').count(), 1)
      } else assert.equal(await desktop.locator('#battlekit-art').count(), 0)
    }
    ok('勾选演示来袭后，回春与青莲的离线实测均为 1000 → 975 → 1000，只有青莲独立包内嵌并绘制外部图集')
    await desktop.close()
    ok('解压后的编辑器离线切换顶视并定位第 17 帧，修改版技能独立 HTML 离线点击施放键命中 2 人合计 528')

    const phone = await browser.newPage({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    })
    phone.setDefaultTimeout(9000)
    phone.on('pageerror', (e) => errors.push(e.message))
    phone.on('request', (r) => {
      if (/^https?:/.test(r.url()) && !r.url().startsWith('http://127.0.0.1:')) errors.push(r.url())
    })
    await phone.goto(pathToFileURL(join(complete, 'dist/offline/BattleKit.html')).href)
    const tap = async (name) => phone.getByRole('button', { name, exact: true }).tap()
    await tap('XZ 顶视图 (T)')
    await tap('放大顶视图')
    assert.equal(await phone.locator('.zoom-level').innerText(), '120%')
    await tap('碰撞显示设置')
    const circles = phone.getByRole('switch', { name: '角色受击圈' })
    await circles.tap()
    assert.equal(await circles.getAttribute('aria-checked'), 'false')
    await tap('碰撞显示设置')
    await tap('游戏视角')
    assert.equal(await phone.locator('.canvas-wrap').getAttribute('data-view'), 'game')
    ok('解压后的离线编辑器通过 390 × 844 触屏模拟，切换视角、放大、隐藏受击圈')
    await phone.goto('http://127.0.0.1:' + server.address().port + '/', { waitUntil: 'networkidle' })
    assert.equal(await phone.locator('#slots button').count(), 12)
    assert.equal(await phone.locator('[data-action="charge"]').count(), 0)
    await phone.locator('#slots button[data-skill-id=heavy_strike]').tap()
    await phone.locator('#reset').tap()
    const attackButton = phone.locator('button[data-action="attack"]')
    const area = await attackButton.boundingBox()
    assert.ok(area && area.x >= 0 && area.y + area.height <= 844 && area.x + area.width <= 390)
    const touches = await phone.context().newCDPSession(phone)
    await touches.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: area.x + area.width / 2, y: area.y + area.height / 2 }],
    })
    await phone.waitForFunction(() => document.getElementById('damage').textContent === '1,083')
    await touches.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await touches.detach()
    ok('触屏模拟按住攻击完成蓄力，重击和流血累计伤害 1083，独立蓄力按钮已移除')
    await phone.locator('#slots button[data-skill-id=ember_dash]').tap()
    await phone.locator('#reset').tap()
    await phone.locator('button[data-action="attack"]').tap()
    await phone.waitForFunction(() => Number(document.getElementById('damage').textContent) >= 186)
    await phone.screenshot({ path: join(out, 'touch.png') })
    await phone.waitForFunction(() => document.getElementById('damage').textContent === '240')
    await phone.locator('#reset').tap()
    await phone.locator('#job-open').tap()
    await phone.locator('#job-list [data-profile=mixed]').tap()
    await phone.locator('#slots button[data-skill-id=fireball]').tap()
    await phone.locator('#reset').tap()
    await phone.locator('button[data-action="attack"]').tap()
    await phone.waitForFunction(() => document.getElementById('damage').textContent === '314')
    await phone.waitForFunction(() => document.getElementById('damage').textContent === '422')
    await phone.locator('#slots button[data-skill-id=detonate]').tap()
    await phone.locator('#reset').tap()
    await phone.locator('#fire-combo').tap()
    await phone.waitForFunction(() => document.getElementById('damage').textContent === '645')
    assert.equal(await phone.locator('#detonate-damage').innerText(), '212')
    assert.match(await phone.locator('#detonate-split').innerText(), /140.*72/)
    assert.deepEqual(errors, [])
    assert.ok(served.size >= 5)
    ok(
      '演武场精简 ZIP 单独托管，390 × 844 触屏模拟突斩伤害 240，火球初伤 314，灼烧后 422，三招连用 645，引爆明细 140 + 72',
    )
  } finally {
    await browser?.close()
    await new Promise((done) => server.close(done))
  }

  if (process.env.npm_execpath) {
    const npm = process.env.npm_execpath
    run(complete, npm, 'ci', '--prefer-offline', '--no-audit', '--no-fund')
    run(complete, npm, 'run', 'build')
    run(complete, npm, 'test')
    run(complete, 'examples/conformance.mjs')
    run(complete, 'examples/combo.mjs')
    for (const file of [
      'dist/runtime/battlekit.mjs',
      'dist/runtime/timeline.mjs',
      'dist/data/plans.json',
      'dist/data/skills.json',
      'dist/data/buffs.json',
      'dist/data/projectiles.json',
      'dist/offline/BattleKit-Play.html',
      'dist/offline/BattleKit.html',
    ]) {
      assert.ok(
        (await readFile(join(complete, file))).equals(await readFile(file)),
        file + ' does not reproduce',
      )
    }
    ok('源码包在临时目录重新安装、测试和构建，ESM、技能集合与两个离线 HTML 逐字节一致')
  }
  await writeFile(join(out, 'archives.json'), JSON.stringify(report, null, 2) + '\n')
}

try {
  await smoke()
} finally {
  // Only remove this test's fresh, private directory, never any configured project path.
  const owned = await realpath(root)
  assert.ok(owned === root && dirname(owned) === temp && basename(owned).startsWith('battlekit-smoke-'))
  await rm(owned, { recursive: true, force: true, maxRetries: 3 })
}
