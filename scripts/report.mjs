import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

const load = async (path) => JSON.parse(await readFile(path, 'utf8'))
const kib = (n) => (n / 1024).toFixed(2)
const median = (values) => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
  if (!sorted.length) return '无记录'
  return Number(
    ((sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2).toFixed(2),
  )
}

export async function report(playZipBytes, playRawBytes) {
  const sizes = await load('dist/sizes.json')
  const chrome = await load('artifacts/bench/chrome.json')
  const node = await load('artifacts/bench/node.json')
  const checks = await load('artifacts/browser/checks.json')
  const startup = await load('artifacts/bench/startup.json')
  const cases = await load('content/cases/local.json')
  const formats = node.formats
  const decodeTime = formats.concurrentDecodeAndValidateGzipMs
  assert.equal(formats.n, (await load('dist/data/skills.json')).length)
  const web = startup.samples.filter((k) => !k.offline)
  const offline = startup.samples.filter((k) => k.offline)
  const bar = (set, k) => median(set.map((s) => s[k]))
  assert.equal(chrome.cases.length, 7)
  assert.ok(chrome.render.length >= 9 && checks.results.length >= 15 && !checks.problems.length)
  assert.ok(
    chrome.cases.every(
      (c, i) => c.hits === node.cases[i].hits && c.damage === node.cases[i].damage && !c.warnings,
    ),
  )
  assert.ok(web.length === 5 && offline.length === 5 && offline.every((s) => s.requests === 0))
  assert.ok(web.every((x) => x.responseBytes > 0))
  await mkdir('docs/images', { recursive: true })
  await mkdir('docs/verification', { recursive: true })
  const images = []
  for (const [from, to] of [
    ['browser/editor', 'editor'],
    ['browser/controls/guard', 'counter'],
    ['browser/controls/shortcuts', 'shortcuts'],
    ['browser/loadout/panel', 'loadout'],
    ['browser/registry/effects', 'effects-catalog'],
    ['browser/registry/shots', 'projectile-catalog'],
    ['browser/workshop/shot-form', 'projectile-editor'],
    ['browser/actions/sword-moving', 'projectile-actions'],
    ['browser/actions/sword-chase', 'returning-sword'],
    ['browser/actions/sword-top', 'returning-sword-xz'],
    ['browser/workshop/grid', 'art-grid'],
    ['browser/workshop/cells', 'art-cells'],
    ['browser/workshop/sheet', 'art-play'],
    ['browser/workshop/ring-44', 'ring'],
    ['browser/workshop/ring-top', 'ring-xz'],
    ['browser/registry/stun', 'status-preview'],
    ['browser/registry/mist', 'poison-mist'],
    ['browser/enemies/bolt', 'opponent-bolt'],
    ['browser/enemies/swing', 'opponent-slash'],
    ['browser/enemies/evade', 'opponent-evade'],
    ['browser/status/toss', 'poison-throw'],
    ['browser/status/detonate', 'detonate'],
    ['browser/status/ember-library', 'ember-library'],
    ['browser/status/ember-two', 'ember-two'],
    ['browser/controls/meteor_rain', 'meteor-hit'],
    ['browser/controls/combo', 'triple-hit'],
    ['browser/design/stages', 'stages'],
    ['browser/design/skill-panel', 'skill-panel'],
    ['browser/design/cue-text', 'cue-text'],
    ['browser/design/copy-draft', 'copy-draft'],
    ['browser/projectile-clock/meteor-return', 'meteor-return'],
    ['browser/projectile-clock/clock', 'projectile-clock'],
    ['browser/projectile-clock/author', 'projectile-author'],
    ['browser/library/ask', 'save-dialog'],
    ['browser/library/mobile', 'library-mobile'],
    ['browser/design/lotus-bank', 'lotus-bank'],
    ['browser/design/lotus', 'lotus'],
    ['browser/design/arena-storm', 'storm'],
    ['browser/flight/rain', 'rain'],
    ['browser/targets/original', 'targets'],
    ['browser/targets/top', 'targets-xz'],
    ['browser/flight/top', 'rain-xz'],
    ['browser/xz', 'xz'],
    ['browser/collision', 'collision'],
    ['browser/burn', 'burn'],
    ['browser/buff-library', 'buff-library'],
    ['browser/buff-combo', 'buff-combo'],
    ['browser/buff-game', 'buff-game'],
    ['browser/game', 'game'],
    ['gallery/all', 'gallery'],
    ['bench/pressure-6', 'pressure'],
  ]) {
    const path = 'docs/images/' + to + '.png'
    await copyFile('artifacts/' + from + '.png', path)
    images.push(path)
  }
  for (const name of ['node', 'chrome', 'startup'])
    await copyFile('artifacts/bench/' + name + '.json', 'docs/verification/' + name + '.json')
  await copyFile('artifacts/browser/checks.json', 'docs/verification/checks.json')
  await copyFile('dist/sizes.json', 'docs/verification/sizes.json')
  let comparison = ''
  const ab = await load('docs/verification/rules.json').catch(() => null)
  if (
    ab?.engines?.chrome &&
    ab.current.sha256 ===
      createHash('sha256')
        .update(await readFile('dist/runtime/battlekit.mjs'))
        .digest('hex')
  ) {
    const us = (value) => (value * 1000).toFixed(3)
    comparison = [
      '## 升级前后的纯逻辑对照',
      '',
      '同机 Chrome ' +
        ab.engines.chrome.version +
        '，对照运行时 ' +
        ab.baseline.path.split('/').at(-1) +
        '，使用同一组 ' +
        ab.skills.path.split('/').at(-1) +
        ' 技能数据。预热 ' +
        ab.warmup +
        ' 轮，交错测量 ' +
        ab.rounds +
        ' 轮。关闭表现、日志和碰撞调试。每一轮均核对命中、伤害、生命、状态、弹体及位移。霸体列只启用免控策略，单独验证目标没有被推开。',
      '',
      '| 场景 | 旧版平均 µs/步 | 新版平均 µs/步 | 霸体平均 µs/步 | 平均变化 | 旧版 / 新版 P95 µs |',
      '| --- | ---: | ---: | ---: | ---: | ---: |',
      ...ab.engines.chrome.cases.map(({ name, rows }) => {
        const [a, b, c] = rows
        const p95 = (x) => (x.p95AtTimerFloor ? '低于计时分辨率' : us(x.p95Ms))
        const label =
          {
            combo: '1 人连招 · 3 目标',
            'melee+DoT': '10 人近战与持续伤害 · 50 目标',
            barrage: '1000 环绕弹 · 20 目标',
          }[name] ?? name
        return (
          '| ' +
          [
            label,
            us(a.meanMs),
            us(b.meanMs),
            us(c.meanMs),
            b.meanDeltaPct.toFixed(2) + '%',
            p95(a) + ' / ' + p95(b),
          ].join(' | ') +
          ' |'
        )
      }),
      '',
      '参考运行时 gzip 从 ' +
        kib(ab.baseline.gzip) +
        ' KiB 增至 ' +
        kib(ab.current.gzip) +
        ' KiB。独立时间轴 gzip ' +
        kib(sizes['runtime/timeline.mjs'].gzip) +
        ' KiB，不含游戏自有实现和预编译数据。均值通过整段计时获得，单步 P95 另跑一遍，极短帧受计时精度限制。[Node 与 Chrome 的逐轮记录](verification/rules.json)',
      '',
    ].join('\n')
  }
  const report = `# BattleKit · 本地验证与性能

这组结果来自 ${chrome.cpu}，${node.platform} ${node.arch}，Node.js ${node.engine}，无头 Chrome ${chrome.browser}。全部为本机实测。测量不包括公网传输、平台容器或真实手机。复现用 §npm run verify§、§npm run measure§，完整刷新用 §npm run release§。

## 包体与加载

| 对象 | 文件大小 KiB | 单独 gzip 后 KiB |
| --- | ---: | ---: |
${[
  ['runtime/timeline.mjs', '独立时间轴 ESM，项目自行处理命中'],
  ['runtime/battlekit.mjs', '完整网页参考运行时 ESM，含编译器和本地结算'],
  ['data/plans.json', formats.n + ' 个技能预编译时间轴，独立入口按需取用'],
  ['data/skills.json', formats.n + ' 个技能运行数据合集'],
  ['data/buffs.json', '公共状态字典，独立技能已内联所需定义'],
  ['play.js', '独立试玩脚本，包括技能、渲染与交互'],
  ['play.css', '独立试玩样式'],
  ['temple.webp', '场景 WebP'],
  ['offline/BattleKit-Play.html', '单文件试玩，含图标与场景'],
  ['offline/BattleKit.html', '单文件编辑器，含离线试玩'],
]
  .map(([k, label]) => '| ' + label + ' | ' + kib(sizes[k].bytes) + ' | ' + kib(sizes[k].gzip) + ' |')
  .join('\n')}

独立静态网站共 ${kib(playRawBytes)} KiB，交付 ZIP 为 **${kib(playZipBytes)} KiB**。HTTP 首次载入中位为 ${bar(web, 'requests')} 次请求，响应体共 ${bar(web, 'responseBytes')} B，约 ${kib(bar(web, 'responseBytes'))} KiB，按浏览器 §encodedBodySize§ 求和。图标内联在静态入口，页面预加载场景。这里的请求体积与 ZIP、离线 HTML 分别测量。表中脚本来自离线 IIFE 打包，静态网站由 Vite 分块构建。

技能合集已展开公共状态引用并去除演示配置，保留版本和行为语义。按演示顺序，Node 的 ${formats.n} 份已展开作者稿去空白后 ${formats.source} B，精简数据 ${formats.plain} B，整组 gzip ${formats.compressed} B，单独 gzip 后合计 ${formats.individualGzip} B。§dist/data/skills.json§ 按文件名排序，压缩结果略有区别。Node 预热 10 轮后测 100 轮，整组 JSON 解析 P95 为 ${formats.parseMs.p95} ms，另做校验和编译 P95 为 ${formats.validateAndCompileMs.p95} ms。${formats.n} 个单独压缩流并行解压、解析和校验 P95 为 ${decodeTime.p95} ms。后者不包括编译。首版按项目规模选择 UTF-8 JSON 与可选 gzip，没有做 FlatBuffers 性能对比。

### 同一浏览器进程逐次新建空缓存上下文

| 入口 | 次数 | 初始化中位 ms | 场景就绪中位 ms | 首次内容绘制中位 ms | 首次内容绘制最慢 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
${[
  [web, '本地 HTTP'],
  [offline, '离线 file'],
]
  .map(
    ([set, name]) =>
      '| ' +
      [
        name,
        set.length,
        bar(set, 'interactive'),
        bar(set, 'sceneReady'),
        bar(set, 'fcp'),
        Math.max(...set.map((s) => s.fcp || 0)),
      ].join(' | ') +
      ' |',
  )
  .join('\n')}

先测 HTTP 5 次，再测离线 5 次。离线均为零 HTTP 请求。每次加载后在剑士初始站位按 2，确认焰影突斩命中 3 人，累计造成 720 点伤害。初始化是交互绑定和首次提交绘制后的标记，场景就绪是背景解码后的动画帧回调，首次内容绘制由浏览器记录。前两项不能代表像素已显示。首个 HTTP 样本首次内容绘制为 ${web[0].fcp ?? '无记录'} ms，超过 25 ms 的动画帧间隔有 ${web[0].slowIntervals.length} 次。首个样本有明显波动，未从记录中剔除，后续空缓存也会复用浏览器进程。应另做低端设备和平台冷启动验证。

## 固定步长逻辑

不开渲染和日志，浏览器计时使用独立源环境。表中每行跨 Chrome 和 Node 核对命中总数及伤害一致。耗时为单个世界帧的毫秒数。低于计时分辨率的样本可能记录为 0。

| 场景 | 帧数 | 命中 | 峰值弹数 | Chrome P95 | Chrome P99 | Node P95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
${chrome.cases.map((k, i) => '| ' + [k.name, k.ticks, k.hits, k.peak, k.p95, k.p99, node.cases[i].p95].join(' | ') + ' |').join('\n')}

第一组为玩家数 × 靶子数，每 156 帧依次轮换技能。§shots§ 是相同轨道上重叠的环绕弹，§spread§ 在 16 条不同半径及速度的轨道上分散。预热各 ${156 * formats.n} 或 220 帧，靶子有足够生命持续受击。

## 演武场敌方 AI

Chrome 中以同一套移动输入轮换陨星、电环、旋斩、火球、毒雾和雷云。每组先预热 720 帧，重置后记录 3600 帧。含双方战斗、决策、状态、特效数据和预警范围计算，未计入 DOM 更新、Canvas 绘制和真实设备的帧间隔。耗时为整场每个逻辑帧的毫秒数。攻击、施法和侧步按起手统计，包含被打断的动作。

| 模式 | 敌人数 | 平均 ms | P95 ms | P99 ms | 普攻 | 落雷 | 侧步 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${chrome.opponents.map((r) => '| ' + [{ off: '木桩', easy: '简单', normal: '中级', hard: '高级' }[r.mode], r.targets, r.mean, r.p95, r.p99, r.attacks, r.spells, r.dodges].join(' | ') + ' |').join('\n')}

[对手策略、操作和自定义方式](opponents.md) · [原始结果](verification/chrome.json)

## 逻辑和 Canvas 绘制

每个场景先预热 18 帧，随后每次 requestAnimationFrame 推进一帧、绘制一帧。关闭音效与调试框。前七行的 CSS 视窗为 1366 × 768，DPR 1，后两行为 390 × 844，DPR 2。测量包含场景和角色渲染，不包括编辑器、完整演武场 HUD 或 GPU 完成时间。

| 场景 | 画布像素 | 逻辑 P95 ms | 绘制指令 P95 ms | 同帧总计 P95 ms | 回调间隔 P95 ms | 超过 25 ms 帧数 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
${chrome.render.map((k) => '| ' + [k.name, k.width + ' × ' + k.height, k.sim.p95, k.commands.p95, k.combined.p95, k.raf.p95, k.over25ms + ' / ' + k.frames].join(' | ') + ' |').join('\n')}

各列独立取百分位。高负载下将同原型的重叠弹体合并绘制，飘字密集时按目标汇总，保留每一次碰撞与扣血。绘制指令提交与浏览器实际调度可能相差较大，不根据 JavaScript 时长倒推 FPS。

[1000 枚分散环绕弹截图](images/pressure.png) · [Chrome 明细](verification/chrome.json) · [Node 明细](verification/node.json) · [启动样本](verification/startup.json) · [构建尺寸](verification/sizes.json)

${comparison}
## 行为检查

[行为文件](../content/cases/local.json) 含 ${cases.length} 个固定场景，包括打空、多人、致死、防御、提前输入、打断前后、冻结到期、叠层引爆和反击。Chrome 端到端共 ${checks.results.length} 组，原始检查清单在 [checks.json](verification/checks.json)。

[目标列表](images/targets.png) · [顶视选取顺序](images/targets-xz.png) · [斜落起点与落点](images/rain.png) · [顶视编辑](images/rain-xz.png) · [公共状态库](images/buff-library.png) · [跨技能结算记录](images/buff-combo.png) · [演武场引爆明细](images/buff-game.png)

${checks.results.map((s) => '- ' + s + '。').join('\n')}
`.replaceAll('§', '\u0060')
  await writeFile('docs/performance.md', report)
  const records = ['checks', 'chrome', 'node', 'sizes', 'startup']
  if (ab) records.push('rules')
  return [...images, ...records.map((name) => 'docs/verification/' + name + '.json')]
}
