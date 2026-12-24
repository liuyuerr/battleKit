import { describe, it, expect } from 'vitest'
import { runCLI } from '../packages/ai-tools/run'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import {
  readSkillFile,
  validateJson,
  fresh,
  restoreLibrary,
  storeLibrary,
  writeSkill,
} from '../apps/editor/doc'
import { projectilesIn, assignProjectile } from '../apps/editor/assetIndex'
import {
  validateShelf,
  parseProjectileFile,
  refreshLinks,
  updatedLinks,
  storeShelf,
  getShelf,
  SHELF_KEY,
} from '../apps/editor/projectileBank'
import { projectileLibrary } from '../content'
import { linkProjectiles, type Projectile } from '../packages/runtime'
const def: Projectile = { name: '追风', motion: 'line', speed: 10, lifetime: 60, appearance: 'fx/追风' }
const bank = { 'wind/01': def }
describe('independent projectile prototypes', () => {
  it('can be saved without a skill, read back and used from an unbound registry entry', () => {
    const saved = new Map<string, string>()
    const storage = {
      setItem: (k: string, v: string) => {
        saved.set(k, v)
      },
      getItem: (k: string) => saved.get(k) ?? null,
    }
    const v = storeShelf(bank, null, storage)
    expect([...saved.keys()]).toEqual([SHELF_KEY])
    const loaded = getShelf(storage)
    expect(loaded.raw).toBe(v)
    expect(loaded.data).toEqual(bank)
    expect(projectilesIn([], bank)[0]).toMatchObject({ id: 'wind/01', uses: 0, owners: [] })
    expect(() => storeShelf({}, null, storage)).toThrow(/更新/)
  })
  it('keeps built-ins read-only, rejects bad shapes, and supports single files or project banks', () => {
    expect(parseProjectileFile({ id: 'wind/01', definition: def })).toEqual(bank)
    expect(parseProjectileFile(bank)).toEqual(bank)
    expect(() => validateShelf({ Arc_Ring: def })).toThrow(/内置/)
    for (const row of [
      { ...def, lifetime: 0 },
      { ...def, timeline: { bad: { start: 61 } } },
      { ...def, motion: 'wave', waveEnd: 0 },
    ]) {
      expect(() => validateShelf({ wind: row })).toThrow()
    }
    expect(() => validateShelf(JSON.parse('{"__proto__":{}}'))).toThrow()
    expect(() => validateShelf([])).toThrow()
    expect(() => getShelf({ getItem: () => 'not json' })).toThrow()
  })
  it('refreshes only linked definitions, preserving independent drafts and surviving storage reload', () => {
    const a = fresh(),
      copy = structuredClone(a.list[0])
    assignProjectile(copy, { id: 'wind/01', def }, 0)
    let b = updatedLinks(a, writeSkill(a, copy), bank)
    expect(b.shotLinks?.[b.id]).toEqual(['wind/01'])
    expect(b.list[0]).toEqual(a.list[0])
    const bumped = { 'wind/01': { ...def, speed: 20 } }
    b = refreshLinks(restoreLibrary(storeLibrary(b)), bumped)
    const s = b.list.find((t) => t.id === b.id)!
    expect(s.projectiles?.['wind/01'].speed).toBe(20)
    const local = structuredClone(s)
    local.projectiles!['wind/01'].speed = 5
    const c = updatedLinks(b, writeSkill(b, local), bumped)
    expect(refreshLinks(c, bank).list.at(-1)?.projectiles?.['wind/01'].speed).toBe(5)
    expect(c.shotLinks?.[b.id]).toBeUndefined()
  })
  it('will not silently drop a marker used by a linked skill', () => {
    const item = { ...def, timeline: { charge: { start: 10 } } }
    const a = fresh(),
      s = structuredClone(a.list[0])
    const { launch } = assignProjectile(s, { id: 'wind/01', def: item }, 0)
    s.steps.flash = { op: 'PlayCue', cue: 'spark', on: launch + '.charge' }
    const b = updatedLinks(a, writeSkill(a, s), { 'wind/01': item })
    expect(() => refreshLinks(b, bank)).toThrow()
    expect(b.list.at(-1)?.projectiles?.['wind/01'].timeline?.charge).toBeDefined()
  })
  it('resolves both typed JSON and AI patches without changing the source draft', () => {
    const a = fresh().list[0]
    const launcher = { op: 'SpawnProjectile', start: 0, projectile: 'wind/01' }
    const result = validateJson(
      JSON.stringify([{ op: 'add', path: '/steps/wind', value: launcher }]),
      a,
      {},
      bank,
    )
    expect(result.data?.projectiles?.['wind/01']).toEqual(def)
    expect(a.projectiles?.['wind/01']).toBeUndefined()
  })
  it('source references resolve at build time and the runtime only receives used prototypes', () => {
    const skill = linkProjectiles(
      {
        version: 1,
        id: 'test',
        name: '试验',
        icon: 'fireball',
        element: 'fire',
        duration: 13,
        steps: { shot: { op: 'SpawnProjectile', projectile: 'Arc_Ring', start: 1 } },
      },
      projectileLibrary,
    )
    expect(Object.keys(skill.projectiles!)).toEqual(['Arc_Ring'])
    expect(skill.projectiles?.Arc_Ring.motion).toBe('wave')
  })
})

const source = {
  version: 1,
  id: 'from_bank',
  name: '外部引用',
  duration: 3,
  icon: 'fireball',
  element: 'fire',
  steps: { fire: { op: 'SpawnProjectile', projectile: 'wind/01', start: 0 } },
}
it('distinguishes registry authors from self-contained imports even with matching IDs and values', async () => {
  const links = new Map()
  const file = (value: unknown) => new File([JSON.stringify(value)], 'example.json')
  const [external, privateDoc] = await readSkillFile(
    file([source, { ...source, id: 'private', projectiles: bank }]),
    {},
    bank,
    links,
  )
  expect(links.get(external)).toEqual(['wind/01'])
  expect(links.has(privateDoc)).toBe(false)
  expect(privateDoc.projectiles).toEqual(bank)
})
it('reuses registry snapshots without shared mutable timelines', () => {
  const first = linkProjectiles(
    { ...source, steps: { fire: { op: 'SpawnProjectile', projectile: 'Arc_Ring', start: 0 } } },
    projectileLibrary,
  )
  first.projectiles!.Arc_Ring.timeline!.peak.start = 6
  expect(projectileLibrary.Arc_Ring.timeline!.peak.start).toEqual(47)
})
it('reads the same registry in discovery, validation, simulation, exports and a build-only override', () => {
  const cli = (args: string[]) => {
    const result = runCLI([...args, '--json'])
    expect(result.code, result.output).toBe(0)
    return JSON.parse(result.output)
  }
  const row = cli(['projectiles', 'Arc_Ring'])
  expect(row.skills).toEqual(['pulse_ring'])
  expect(row.definition.timeline.peak.start).toBe(47)
  const root = mkdtempSync(join(tmpdir(), 'battlekit-projectile-'))
  try {
    const path = join(root, 'bank.json'),
      file = join(root, 'source.json')
    writeFileSync(path, JSON.stringify(bank))
    writeFileSync(file, JSON.stringify(source))
    const args = ['--projectiles', path]
    expect(runCLI(['validate', file]).code).toBe(1)
    expect(cli(['validate', file, ...args]).ok).toBe(true)
    expect(cli(['projectiles', 'wind/01', ...args]).definition).toEqual(def)
    expect(cli(['inspect', file, '--linked', ...args]).projectiles).toEqual(bank)
    expect(cli(['inspect', file, ...args]).projectiles).toBeUndefined()
    expect(cli(['simulate', file, ...args]).projectiles).toBe(1)
    expect(cli(['export', file, '--out', join(root, 'shot.bytes'), ...args]).bytes).toBeGreaterThan(10)
    writeFileSync(path, JSON.stringify({ id: 'wind/01', definition: def }))
    expect(cli(['inspect', file, '--linked', ...args]).projectiles).toEqual(bank)
    writeFileSync(path, JSON.stringify({ foo: { ...def, lifetime: -1 } }))
    expect(runCLI(['validate', 'projectiles', ...args]).code).toBe(1)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
