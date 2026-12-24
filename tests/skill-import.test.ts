import { describe, expect, it } from 'vitest'
import { fresh, MAX_BYTES, MAX_LIBRARY, prepareSkillImport, readSkillFile } from '../apps/editor/doc'
import heavy from '../content/skills/heavy_strike.json'

describe('new skill from JSON', () => {
  it('preserves timing, author inputs and public references, allocating a copy for each occupied ID', () => {
    const book = fresh()
    const text = '\uFEFF```JSON\r\n' + JSON.stringify(heavy) + '\r\n```\r\n'
    const { skill, copy } = prepareSkillImport(text, book)
    expect(copy).toBe(true)
    expect(skill.id).toBe('heavy_strike_copy')
    expect(skill.steps).toEqual(heavy.steps)
    expect(skill.demo).toEqual(heavy.demo)
    expect(skill.buffs?.bleed).toEqual(book.buffLibrary.bleed)
    expect(skill.category).toBeUndefined()
    const again = prepareSkillImport(text, { ...book, list: [...book.list, skill] })
    expect(again.skill.id).toBe('heavy_strike_copy_2')
    expect(book).toEqual(fresh())
  })

  it('keeps existing public definitions and reports conflicting embedded values before adding', () => {
    const book = fresh()
    const original = book.list.find((s) => s.id === heavy.id)!
    const data = structuredClone(original)
    data.id = 'new_heavy'
    data.buffs!.bleed.dotPower = 0.47
    const result = prepareSkillImport(JSON.stringify(data), book)
    expect(result.copy).toBe(false)
    expect(result.shared).toEqual(['bleed'])
    expect(result.skill.buffs).toEqual(original.buffs)
    expect(book).toEqual(fresh())
  })

  it('matches the file importer for external and private projectile definitions, including copies', async () => {
    const book = fresh()
    const bank = {
      dart: { name: '飞镖', motion: 'line', speed: 12, lifetime: 60, appearance: 'spark' },
    } as const
    const data = {
      ...heavy,
      steps: { shot: { op: 'SpawnProjectile', projectile: 'dart', start: 0 } },
    }
    const text = JSON.stringify(data)
    const links = new Map()
    const [fromFile] = await readSkillFile(new File([text], 'dart.json'), book.buffLibrary, bank, links)
    const pasted = prepareSkillImport(text, book, bank)
    expect(pasted.links).toEqual(['dart'])
    expect(pasted.links).toEqual(links.get(fromFile))
    expect(pasted.skill.projectiles).toEqual(fromFile.projectiles)
    expect(prepareSkillImport(JSON.stringify({ ...data, projectiles: bank }), book, bank).links).toEqual([])
  })

  it('rejects patches, batches, missing references, oversized UTF-8 and a full library', () => {
    const book = fresh()
    const text = JSON.stringify(heavy)
    expect(() => prepareSkillImport('[{"op":"remove","path":"/demo"}]', book)).toThrow(/补丁/)
    expect(() => prepareSkillImport(JSON.stringify([heavy, heavy]), book)).toThrow(/批量/)
    expect(() => prepareSkillImport(text, { ...book, buffLibrary: {} })).toThrow(/bleed/)
    expect(() => prepareSkillImport('重'.repeat(Math.ceil(MAX_BYTES / 3)), book)).toThrow(/2 MiB/)
    expect(() => prepareSkillImport(text, { ...book, list: Array(MAX_LIBRARY).fill(book.list[0]) })).toThrow(
      /技能库已满/,
    )
  })
})
