import { readFile, writeFile, readdir, mkdir, copyFile } from 'node:fs/promises'
import { zipSync, unzipSync } from 'fflate'
import { tsImport } from 'tsx/esm/api'
import assert from 'node:assert/strict'
import { report } from './report.mjs'

const dir = 'releases/'
await mkdir(dir, { recursive: true })
const { version } = JSON.parse(await readFile('package.json', 'utf8'))

async function include(files, source, root = source) {
  for (const item of await readdir(source, { withFileTypes: true })) {
    if (item.name.startsWith('.') || item.name === 'node_modules') continue
    const next = source + '/' + item.name
    const name = root + '/' + item.name
    if (item.isDirectory()) await include(files, next, name)
    if (item.isFile()) files[name] = await readFile(next)
  }
}

async function zip(name, files) {
  const raw = Object.values(files).reduce((n, e) => n + e.length, 0)
  const data = zipSync(files, { level: 8 })
  const filepath = dir + name + '.zip'
  await writeFile(filepath, data)
  const output = unzipSync(await readFile(filepath))
  assert.deepEqual(Object.keys(output).sort(), Object.keys(files).sort())
  for (const [key, v] of Object.entries(files))
    assert.ok(Buffer.from(output[key]).equals(v), '打包后文件不一致 ' + key)
  console.log(filepath, Object.keys(files).length + ' files', raw + ' B → ' + data.length + ' B')
  return { raw, size: data.length }
}

// Follow only the exact entry document's relative assets, including shared module preloads.
const entry = await readFile('dist/play.html')
assert.equal(entry.toString().split('<!--bk-start-->').length, 2, '请用 npm run build 构建一次再打包')
const web = { 'index.html': entry }
for (const match of entry.toString().matchAll(/(?:src|href)="\.\/([^"]+)"/g)) {
  const name = match[1]
  assert.ok(!name.includes('..') && !name.includes('editor') && /^[\w./-]+$/.test(name))
  web[name] = await readFile('dist/' + name)
}
assert.ok(web['temple.webp'] && Object.keys(web).some((n) => n.endsWith('.js')))
const player = await zip('BattleKit-Web-Play', web)
const reportFiles = await report(player.size, player.raw)

const runtime = {}
for (const part of ['runtime', 'data']) await include(runtime, 'dist/' + part, part)
await include(runtime, 'content')
delete runtime['content/index.ts']
// Package only the published guides and samples, even in a working copy with local drafts.
const sharedFiles = [
  'examples/art/lotus.art.json',
  'examples/art/lotus.png',
  'examples/art/lotus.skill.json',
  'examples/combo.mjs',
  'examples/conformance.mjs',
  'examples/host/demo.mjs',
  'examples/host/load.mjs',
  'examples/host/project.mjs',
  'examples/host/verify.mjs',
  'examples/integration.mjs',
  'examples/local.mjs',
  'examples/projectile-actions.mjs',
  'examples/scorch_thrust.json',
  'examples/stages/triple_slash_finisher.json',
  'examples/stages/triple_slash_horizontal.json',
  'examples/stages/triple_slash_thrust.json',
  'examples/targeting.mjs',
  'examples/timeline.mjs',
  'examples/wisp.json',
  'docs/runtime.md',
  'docs/integration.md',
  'docs/projectiles.md',
  'docs/targeting.md',
  'docs/skills.md',
  'docs/statuses.md',
  'docs/resources.md',
  'docs/ai.md',
  'docs/skill-craft-guide.md',
  'docs/cli.md',
  'docs/skill.schema.json',
]
for (const path of sharedFiles) runtime[path] = await readFile(path)
runtime['LICENSE'] = await readFile('LICENSE')
runtime['README.md'] = Buffer.from(
  `# BattleKit ${version} · 独立运行时

从本目录运行 §node examples/local.mjs§ 可以直接验证一次焰影突斩。运行 §node examples/combo.mjs§ 查看追焰火球、焰影突斩共享两层灼烧，随后烈焰引爆一次性结算的全过程。运行 §node examples/conformance.mjs§ 可验证所有示例和行为用例。三个示例只用 Node.js 22.12 以上内置模块。

- [逐招说明、取消与受击](docs/skills.md) · [公共状态](docs/statuses.md) · [特效资源包](docs/resources.md) · [拆出的三段技能](examples/stages)。
- [目标列表与排序](docs/targeting.md) · [锁敌剑雨](content/skills/marked_blades.json)。运行 §node examples/targeting.mjs§ 查看同一份技能的三种项目选敌规则。
- 用 §node examples/projectile-actions.mjs§ 验证单帧发射、追踪和移动回收。也可在命令后加上独立投射物 JSON 文件路径。
- [投射物与位置](docs/projectiles.md) · [御剑归锋](content/skills/returning_sword.json) · [回澜电环](content/skills/pulse_ring.json) · [斜落陨星](content/skills/meteor_rain.json)。
- [选择接入方式](docs/integration.md)。已有战斗系统可执行 §node examples/timeline.mjs§，网页战斗接管和免控对照可执行 §node examples/integration.mjs§。
- [接入与行为约定](docs/runtime.md) · [AI 技能制作指南](docs/ai.md) · [命令行手册](docs/cli.md)。手册中的 npm 命令需在完整源码中运行。
- [ESM 模块](runtime/battlekit.mjs)、[类型入口](runtime/types/runtime/index.d.ts)、[命令字段与默认值](runtime/commands.json)、[JSON Schema](runtime/skill.schema.json)。
- [可编辑示例](content/skills)、[公共状态](content/buffs)、[压缩数据](data)、[行为用例](content/cases/local.json)。作者稿通过 §linkProjectiles(skill, projectiles, buffs)§ 展开引用，字典见 [projectiles.json](data/projectiles.json) 和 [buffs.json](data/buffs.json)。发布版的每个 §.bytes§ 已内联所需状态和投射物，可单独运行。压缩版不含演示按键，行为测试从源稿单独读取这些参数。

浏览器可以直接导入 ESM 模块，也可以将 §runtime§ 目录作为本地包交给已有的打包器。核心没有 React、渲染器、网络或平台 SDK 依赖。
`.replaceAll('§', '\u0060'),
)
await zip('BattleKit-Runtime', runtime)

const { runCLI } = await tsImport('../packages/ai-tools/run.ts', import.meta.url)
for (const args of [
  [
    'patch',
    'ember_dash',
    '--linked',
    '--patch',
    'content/patches/ember_dash.patch.json',
    '--out',
    dir + 'ember_dash-wide.json',
  ],
  ['play', dir + 'ember_dash-wide.json', '--out', dir + 'ember_dash-wide.play.html'],
  ['export', dir + 'ember_dash-wide.json', '--out', dir + 'ember_dash-wide.bytes'],
]) {
  const result = runCLI(args)
  assert.equal(result.code, 0, result.output)
}
const simulation = JSON.parse(runCLI(['simulate', dir + 'ember_dash-wide.json', '--json']).output)
assert.equal(simulation.hits, 2)
assert.equal(simulation.damage, 528)
const standalone = JSON.parse(await readFile(dir + 'ember_dash-wide.json', 'utf8'))
assert.equal(standalone.buffs.burn.scope, 'caster')
assert.ok(!Object.hasOwn(standalone, 'buffRefs'))

for (const name of ['wisp', 'scorch_thrust']) {
  const source = 'examples/' + name + '.json'
  for (const args of [
    ['play', source, '--out', dir + name + '.play.html'],
    ['plan', source, '--out', dir + name + '.plan.json'],
    ['export', source, '--out', dir + name + '.json'],
  ]) {
    const r = runCLI(args)
    assert.equal(r.code, 0, r.output)
  }
}
const sword = JSON.parse(await readFile('content/projectiles.json', 'utf8')).Returning_Sword
await writeFile(
  dir + 'Returning_Sword.projectile.json',
  JSON.stringify({ id: 'Returning_Sword', definition: sword }, null, 2) + '\n',
)
for (const name of [
  'meteor_rain',
  'pulse_ring',
  'returning_sword',
  'marked_blades',
  'orbit_blades',
  'poison_mist',
  'detonate',
  'ignition',
  'chain_lightning',
  'counter',
  'heavy_strike',
  'whirlwind',
  'lightning_storm',
  'sanctuary',
  'triple_slash',
]) {
  const source = 'content/skills/' + name + '.json'
  {
    const linked = runCLI(['inspect', source, '--linked', '--json'])
    assert.equal(linked.code, 0, linked.output)
    await writeFile(dir + name + '.json', JSON.stringify(JSON.parse(linked.output), null, 2) + '\n')
  }
  for (const [command, extension] of [
    ['play', 'play.html'],
    ['plan', 'plan.json'],
    ['export', 'bytes'],
  ]) {
    const result = runCLI([command, dir + name + '.json', '--out', dir + name + '.' + extension])
    assert.equal(result.code, 0, result.output)
  }
}
for (const part of ['horizontal', 'thrust', 'finisher']) {
  const key = 'triple_slash_' + part
  const source = 'examples/stages/' + key + '.json'
  await copyFile(source, dir + key + '.json')
  for (const [cmd, ext] of [
    ['play', 'play.html'],
    ['export', 'bytes'],
  ]) {
    const r = runCLI([cmd, source, '--out', dir + key + '.' + ext])
    assert.equal(r.code, 0, r.output)
  }
}
for (const file of ['lotus.art.json', 'lotus.skill.json']) await copyFile('examples/art/' + file, dir + file)
const lotus = runCLI([
  'play',
  'examples/art/lotus.skill.json',
  '--art',
  'examples/art/lotus.art.json',
  '--out',
  dir + 'lotus.play.html',
])
assert.equal(lotus.code, 0, lotus.output)
assert.ok((await readFile(dir + 'lotus.play.html', 'utf8')).includes('fx/青莲_01'))
const assistants = {}
for (const name of ['battlekit-design', 'battlekit-extend']) {
  const folder = '.agents/skills/' + name
  for (const file of ['SKILL.md', 'agents/openai.yaml']) {
    const path = folder + '/' + file
    assistants[path] = await readFile(path)
  }
}
await zip('BattleKit-AI-Skills', assistants)
const complete = Object.fromEntries(
  Object.entries(assistants).map(([path, data]) => ['BattleKit/' + path, data]),
)
for (const root of ['apps', 'packages', 'content', 'public', 'scripts', 'tests', 'dist'])
  await include(complete, root, 'BattleKit/' + root)
for (const path of sharedFiles) complete['BattleKit/' + path] = runtime[path]
for (const path of [
  'docs/art.md',
  'docs/images/jobs.webp',
  'docs/opponents.md',
  'docs/performance.md',
  ...reportFiles,
  'LICENSE',
  '.gitignore',
  '.gitattributes',
  '.prettierrc.json',
  'README.md',
  'package.json',
  'package-lock.json',
  'index.html',
  'play.html',
  'tsconfig.json',
  'tsconfig.runtime.json',
  'vite.config.ts',
])
  complete['BattleKit/' + path] = await readFile(path)
await zip('BattleKit-v' + version, complete)
