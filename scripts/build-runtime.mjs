import { build } from 'esbuild'
import { tsImport } from 'tsx/esm/api'
import { gzipSync } from 'node:zlib'
import { readFile, writeFile, mkdir, readdir, copyFile, rename, rm } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const { buildLabel, buildDefines } = await tsImport('./stamp.ts', import.meta.url)
const label = buildLabel()
const buildOptions = {
  bundle: true,
  write: false,
  minify: true,
  legalComments: 'eof',
  target: 'es2020',
  charset: 'utf8',
  define: { 'process.env.NODE_ENV': '"production"', ...buildDefines(label) },
  metafile: true,
}
const files = {}
const { version } = JSON.parse(await readFile('package.json', 'utf8'))
const notices =
  (
    await Promise.all(
      ['react', 'react-dom', 'scheduler', 'lucide-react'].map(async (name) => {
        const pkg = 'node_modules/' + name + '/'
        const info = JSON.parse(await readFile(pkg + 'package.json', 'utf8'))
        return name + ' ' + info.version + '\n\n' + (await readFile(pkg + 'LICENSE', 'utf8')).trim()
      }),
    )
  ).join('\n\n') + '\n'
assert.ok(!notices.includes('-->'))
await writeFile('dist/THIRD-PARTY-NOTICES.txt', notices)
const write = async (name, data) => {
  const bytes = Buffer.from(data)
  await writeFile('dist/' + name, bytes)
  files[name] = { bytes: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length }
}
await mkdir('dist/runtime', { recursive: true })
const run = await build({
  ...buildOptions,
  entryPoints: ['packages/runtime/index.ts'],
  format: 'esm',
  platform: 'neutral',
})
for (const name of Object.keys(run.metafile.inputs)) {
  assert.match(name, /^packages\/(compiler|schema|runtime)\//, '运行时意外引用 ' + name)
}
await write('runtime/battlekit.mjs', run.outputFiles[0].contents)
// Narrow game entry. Its dependency graph must stay independent of the reference battle and compiler.
const timeline = await build({
  ...buildOptions,
  entryPoints: ['packages/runtime/timeline.ts'],
  format: 'esm',
  platform: 'neutral',
})
for (const name of Object.keys(timeline.metafile.inputs)) {
  assert.match(
    name,
    /^packages\/(runtime\/(timeline|model)|schema\/model)\.ts$/,
    '独立时间轴意外引用 ' + name,
  )
}
await write('runtime/timeline.mjs', timeline.outputFiles[0].contents)
assert.ok(files['runtime/timeline.mjs'].gzip < 5 * 1024, '独立时间轴超过 5 KiB gzip')

await write(
  'runtime/package.json',
  JSON.stringify(
    {
      name: 'battlekit-runtime',
      version,
      private: true,
      type: 'module',
      sideEffects: false,
      main: './battlekit.mjs',
      types: './types/runtime/index.d.ts',
      exports: {
        '.': { types: './types/runtime/index.d.ts', import: './battlekit.mjs' },
        './timeline': { types: './types/runtime/timeline.d.ts', import: './timeline.mjs' },
      },
    },
    null,
    2,
  ) + '\n',
)
const runtime = await import(pathToFileURL(resolve('dist/runtime/battlekit.mjs')).href)
const { skills, buffLibrary, projectileLibrary } = await tsImport('../content/index.ts', import.meta.url)
const { readLibrary } = await tsImport('../packages/ai-tools/files.ts', import.meta.url)
const library = readLibrary()
runtime.validateBuffLibrary(library)
runtime.validateProjectileLibrary(projectileLibrary)
assert.deepEqual(library, buffLibrary, '公共状态文件与网页注册表不一致，请同步 content/index.ts')
const builtins = []
await mkdir('dist/data', { recursive: true })
await write('data/buffs.json', JSON.stringify(buffLibrary))
await write('data/projectiles.json', JSON.stringify(projectileLibrary))
for (const file of (await readdir('content/skills')).sort().filter((k) => k.endsWith('.json'))) {
  const source = JSON.parse((await readFile('content/skills/' + file, 'utf8')).replace(/^\uFEFF/, ''))
  const skill = runtime.linkProjectiles(source, projectileLibrary, library)
  assert.equal(file, skill.id + '.json', '内置技能源文件名应与技能 ID 相同')
  assert.deepEqual(
    skill,
    skills.find((s) => s.id === skill.id),
    '网页与离线技能不一致 ' + skill.id,
  )
  const s = runtime.stripEditorData(skill)
  assert.ok(!Object.hasOwn(s, 'buffRefs'), '发布数据中仍有未展开的公共状态引用')
  builtins.push(s)
  const bytes = gzipSync(JSON.stringify(s), { level: 9 })
  const test = await runtime.decodeSkill(bytes)
  assert.deepEqual(test, s)
  await write('data/' + s.id + '.bytes', bytes)
}
assert.equal(builtins.length, skills.length, '内置技能数量与网页注册表不一致')
await write('data/skills.json', JSON.stringify(builtins))
await write(
  'data/plans.json',
  JSON.stringify(builtins.map((skill) => runtime.makePlan(runtime.compile(skill)))),
)
const { runCLI } = await tsImport('../packages/ai-tools/run.ts', import.meta.url)
const catalog = runCLI(['commands', '--json'])
const schema = runCLI(['schema', '--json'])
assert.equal(catalog.code, 0)
assert.equal(schema.code, 0)
const jsonSchema = await readFile('docs/skill.schema.json')
assert.deepEqual(JSON.parse(jsonSchema), JSON.parse(schema.output), '请用 battle schema 更新 JSON Schema')
await write('runtime/skill.schema.json', jsonSchema)
await write('runtime/commands.json', JSON.stringify(JSON.parse(catalog.output), null, 2) + '\n')
await mkdir('dist/offline', { recursive: true })
const uri = async (path) =>
  'data:image/' +
  (path.endsWith('.svg') ? 'svg+xml' : 'webp') +
  ';base64,' +
  (await readFile('public/' + path)).toString('base64')
const assets = { 'temple.webp': await uri('temple.webp'), 'logo.svg': await uri('logo.svg') }
for (const k of await readdir('public/skills'))
  if (k.endsWith('.svg')) assets['skills/' + k] = await uri('skills/' + k)
const prelude = 'globalThis.__battleAssets=' + JSON.stringify(assets) + ';'
const marker = '/*INLINE_ASSETS*/'
async function page(source, entry, player) {
  const result = await build({
    ...buildOptions,
    entryPoints: [entry],
    outdir: resolve('dist/tmp'),
    platform: 'browser',
    jsx: 'automatic',
    format: 'iife',
  })
  const js = result.outputFiles.find((f) => f.path.endsWith('.js')).text
  const css = result.outputFiles.find((f) => f.path.endsWith('.css')).text
  if (player)
    for (const name of Object.keys(result.metafile.inputs)) {
      assert.doesNotMatch(name, /node_modules\/(react|react-dom|ajv)|apps\/editor/, '试玩页意外依赖编辑工具')
    }
  files[player ? 'play.js' : 'editor.js'] = {
    bytes: Buffer.byteLength(js),
    gzip: gzipSync(js, { level: 9 }).length,
  }
  files[player ? 'play.css' : 'editor.css'] = {
    bytes: Buffer.byteLength(css),
    gzip: gzipSync(css, { level: 9 }).length,
  }
  const raw = await readFile(source, 'utf8')
  const template = raw
    .replace(/<link rel="icon"[^>]*>/, '')
    .replace(
      '</head>',
      () =>
        '<link rel="icon" type="image/svg+xml" href="' +
        assets['logo.svg'] +
        '">\n<style>' +
        css +
        '</style></head>',
    )
  assert.match(template, /<script type="module"[^>]*><\/script>/)
  assert.ok(!js.toLowerCase().includes('</script>'))
  return template.replace(
    /<script type="module"[^>]*><\/script>/,
    () => '<script>' + marker + '\n' + js + '\n</script>',
  )
}
const play = await page('play.html', 'apps/playground/main.ts', true)
const editor = await page('index.html', 'apps/editor/main.tsx', false)
await write(
  'offline/BattleKit-Play.html',
  play.replace(marker, () => prelude),
)
// The offline editor can launch a separate tab even when the user copies just one file.
// Only one copy of the encoded art is stored. Reconstruct the player document on first use.
const chunks = play.split(marker)
const serialize = (v) => JSON.stringify(v).replaceAll('<', '\\u003c')
const launch =
  '(()=>{let url,last;globalThis.__battlePlay=(tag="")=>{if(url&&tag===last)return url;if(url)URL.revokeObjectURL(url);last=tag;return url=URL.createObjectURL(new Blob([' +
  serialize(chunks[0]) +
  '.replace("</head>",()=>tag+"</head>")' +
  ',"globalThis.__battleAssets="+JSON.stringify(globalThis.__battleAssets)+";",' +
  serialize(chunks[1]) +
  '],{type:"text/html"}))}})();'
await write(
  'offline/BattleKit.html',
  editor.replace(marker, () => prelude + launch) + '\n<!--\n' + notices + '-->\n',
)
for (const path of ['temple.webp', 'logo.svg']) {
  const bytes = await readFile('public/' + path)
  files[path] = { bytes: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length }
}
const icons = Object.keys(assets).filter((k) => k.startsWith('skills/'))
// Keep the player shell small and avoid twelve parallel icon requests during the first frame.
const symbols = {}
for (const name of icons) {
  const svg = await readFile('public/' + name, 'utf8')
  symbols[name] = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}
const head = async (file, markup) => {
  const raw = (await readFile('dist/' + file, 'utf8')).replace(/<!--bk-start-->[\s\S]*?<!--bk-end-->\n?/g, '')
  await write(
    '' + file,
    raw.replace('</head>', () => '<!--bk-start-->' + markup + '<!--bk-end-->\n</head>'),
  )
}
const preload = '<link rel="preload" as="image" href="./temple.webp" fetchpriority="high">'
await head('play.html', preload + '<script>globalThis.__battleAssets=' + serialize(symbols) + '</script>')
await head('index.html', preload + '<meta name="battlekit-player" content="./offline/BattleKit-Play.html">')
let iconBytes = 0,
  iconGzip = 0
for (const name of icons) {
  const bytes = await readFile('public/' + name)
  iconBytes += bytes.length
  iconGzip += gzipSync(bytes, { level: 9 }).length
}
files['skill-icons'] = { bytes: iconBytes, gzip: iconGzip }
await writeFile('dist/sizes.json', JSON.stringify(files, null, 2) + '\n')
console.table(Object.fromEntries(Object.entries(files).filter(([name]) => !name.endsWith('.bytes'))))
assert.ok(files['runtime/battlekit.mjs'].gzip < 100 * 1024, '核心包超过 100 KiB gzip 预算')

// Keep bookmarked file:// URLs stable. Replace each complete page only after the build checks pass.
await mkdir('releases', { recursive: true })
for (const name of ['BattleKit-Play.html', 'BattleKit.html']) {
  const dest = 'releases/' + name
  const temp = dest + '.' + process.pid + '.tmp'
  try {
    await copyFile('dist/offline/' + name, temp)
    await rename(temp, dest)
  } finally {
    await rm(temp, { force: true })
  }
}
console.log('已同步本地编辑器和演武场', label, '· releases/BattleKit.html · releases/BattleKit-Play.html')
