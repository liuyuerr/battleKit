import { describe, expect, it } from 'vitest'
import { clearProgramCaches, refreshedAddress } from '../apps/reload'
import {
  fresh,
  restoreLibrary,
  storeLibrary,
  writeSkill,
  customCopy,
  isBuiltin,
  protectExamples,
} from '../apps/editor/doc'
import { skills } from '../content'
import { editBuff, setReference, updateBuffs } from '../apps/editor/buffs'

describe('clean reload', () => {
  it('invalidates only application caches on this origin', async () => {
    const removed: string[] = []
    const keys = async () => [
      'battlekit-v2',
      'battlekit.assets.6',
      'BattleKit:offline',
      'mygame',
      'battlekitchen',
      'battlekit-other-assets',
    ]
    await clearProgramCaches({
      keys,
      delete: async (name) => {
        removed.push(name)
        return true
      },
    })
    expect(removed).toEqual([
      'battlekit-v2',
      'battlekit.assets.6',
      'BattleKit:offline',
      'battlekit-other-assets',
    ])
  })
  it('changes the web entry URL without dropping query params or the skill fragment', () => {
    expect(refreshedAddress('https://test.local/editor?a=42&bkReload=2#book=%7B%7D', 7)).toBe(
      'https://test.local/editor?a=42&bkReload=7#book=%7B%7D',
    )
    for (const url of ['file:///editor.html#id=fireball', 'blob:null/test#book=data'])
      expect(refreshedAddress(url, 7)).toBe(url)
  })
  it('keeps built-ins immutable, forks only on a real edit and never stores the bundled list', () => {
    const parent = fresh()
    const original = parent.list[0]
    expect(writeSkill(parent, structuredClone(original))).toBe(parent)
    const changed = writeSkill(parent, { ...original, cooldown: 900 })
    expect(changed.list[0]).toEqual(skills[0])
    expect(changed.list.length).toBe(skills.length + 1)
    expect(isBuiltin(changed.id)).toBe(false)
    const copy = changed.list.at(-1)!
    expect(copy.category).toBeUndefined()
    expect(copy.variantOf).toBeUndefined()
    expect(copy.cooldown).toBe(900)
    expect(copy.id).toBe(changed.id)
    const revised = writeSkill(changed, { ...copy, description: '可编辑' })
    expect(revised.list).toHaveLength(changed.list.length)
    expect(revised.list.at(-1)?.description).toBe('可编辑')
    const data = storeLibrary(revised)
    expect(JSON.parse(data).list).toHaveLength(1)
    expect(restoreLibrary(data)).toEqual(revised)
    expect(() => writeSkill(revised, original)).toThrow(/重复/)
    expect(customCopy(original, revised.list).id).not.toBe(copy.id)
  })
  it('forks added references and inspector edits without replacing a built-in or losing the shared definition', () => {
    const book = fresh()
    const defs = updateBuffs(book, {
      bonus: { name: '命中记数', kind: 'mark', scope: 'caster', duration: 30 },
    })
    const changed = protectExamples(defs, setReference(defs, book.id, 'bonus', true))
    expect(changed.id).not.toBe(book.id)
    expect(changed.list[0].buffs?.bonus).toBeUndefined()
    expect(changed.list.at(-1)?.buffs?.bonus).toEqual(defs.buffLibrary.bonus)
    const buff = editBuff(book, 'burn', 'duration', 120)
    expect(protectExamples(book, buff).list.length).toBe(book.list.length)
    const fromSkill = protectExamples(book, buff, true)
    expect(fromSkill.list.length).toBe(book.list.length + 1)
    expect(fromSkill.list.at(-1)?.buffs?.burn.duration).toBe(120)
    expect(restoreLibrary(storeLibrary(fromSkill))).toEqual(fromSkill)
    expect(fresh()).toEqual(book)
  })
  it('migrates modified 0.8 demos to normal custom skills once, leaving untouched templates up to date', () => {
    const old = fresh()
    const original = old.list[0]
    original.name = '自制火球'
    delete original.steps.cancel
    old.list.splice(1, 1)
    old.id = original.id
    const inherited = old.list.slice(1).map((s) => s.id)
    old.list[1].description = '老版本'
    old.list.push({ ...original, id: 'fireball_copy', name: '旧自定义' })
    const loaded = restoreLibrary(JSON.stringify({ ...old, inherited, builtinIds: skills.map((s) => s.id) }))
    expect(loaded.list.slice(0, skills.length)).toEqual(skills)
    expect(loaded.list).toHaveLength(skills.length + 2)
    expect(loaded.list.find((s) => s.id === loaded.id)?.name).toBe('自制火球')
    expect(loaded.id).not.toBe('fireball_copy')
    expect(loaded.list.find((s) => s.id === 'fireball_copy')?.name).toBe('旧自定义')
    expect(restoreLibrary(storeLibrary(loaded))).toEqual(loaded)
  })
})
