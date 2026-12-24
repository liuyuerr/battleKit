// Portable example for a consumer. Uses no test framework or dependencies.
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { isDeepStrictEqual } from 'node:util'
import { existsSync } from 'node:fs'

const base = new URL(
  existsSync(new URL('../runtime/battlekit.mjs', import.meta.url)) ? '../' : '../dist/',
  import.meta.url,
)
const { Preview, loadProgram, stripEditorData, decodeSkill, linkProjectiles, validateBuffLibrary } = await import(
  new URL('runtime/battlekit.mjs', base)
)
const cases = JSON.parse(await readFile(new URL('../content/cases/local.json', import.meta.url), 'utf8'))
const pack = JSON.parse(await readFile(new URL('data/skills.json', base), 'utf8'))
const library = JSON.parse(await readFile(new URL('data/buffs.json', base), 'utf8'))
validateBuffLibrary(library)
const prototypes=JSON.parse(await readFile(new URL('data/projectiles.json',base),'utf8'))
assert.deepEqual(prototypes,JSON.parse(await readFile(new URL('../content/projectiles.json',import.meta.url),'utf8')))
const buffFolder = new URL('../content/buffs/', import.meta.url)
const files = (await readdir(buffFolder)).filter((file) => file.endsWith('.json')).sort()
assert.deepEqual(
  files,
  Object.keys(library)
    .map((id) => id + '.json')
    .sort(),
)
for (const file of files) {
  const definition = JSON.parse((await readFile(new URL(file, buffFolder), 'utf8')).replace(/^\uFEFF/, ''))
  assert.deepEqual(library[file.slice(0, -5)], definition)
}
const skillFolder = new URL('../content/skills/', import.meta.url)
const inputs = (await readdir(skillFolder)).filter((file) => file.endsWith('.json')).sort()
assert.deepEqual(inputs, pack.map((s) => s.id + '.json').sort())
const sources = new Map()
for (const data of pack) {
  const text = await readFile(new URL(data.id + '.json', skillFolder), 'utf8')
  const author = linkProjectiles(JSON.parse(text.replace(/^\uFEFF/, '')),prototypes, library)
  assert.ok(!Object.hasOwn(data, 'buffRefs'))
  assert.deepEqual(stripEditorData(author), data)
  const binary = await readFile(new URL('data/' + data.id + '.bytes', base))
  assert.deepEqual(await decodeSkill(binary), data)
  sources.set(data.id, { author, program: await loadProgram(binary) })
}

for (const test of cases) {
  const { author, program } = sources.get(test.skill)
  // The test supplies demo inputs and placement separately from the shipped program.
  const preview = new Preview(author, { ...test.options, visuals: false, trace: false }, program)
  const w = preview.world
  let i = 0
  w.onTrace((event) => {
    const wanted = test.events?.[i]
    if (wanted && Object.entries(wanted).every(([key, value]) => isDeepStrictEqual(event[key], value))) i++
  })
  preview.seek(test.frames - 1)
  const result = {
    ...w.stats,
    firstHp: w.enemies[0].hp,
    heroHp: w.hero.hp,
    remainingProjectiles: w.bullets.length,
    remainingEntities: w.entities.length,
  }
  for (const [key, value] of Object.entries(test.expect))
    assert.equal(result[key], value, test.id + ' ' + key)
  assert.equal(i, test.events?.length ?? 0, test.id + ' 事件序列')
}
console.log(
  files.length +
    ' 份公共状态、' +
    sources.size +
    ' 份独立技能数据和 ' +
    cases.length +
    ' 个行为用例均已通过。',
)
