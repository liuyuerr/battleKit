import { describe, expect, it } from 'vitest'
import { buffLibrary, skills } from '../content'
import {
  collectBuffs,
  deleteBuff,
  editBuff,
  linked,
  references,
  renameBuff,
  setReference,
  updateBuffs,
} from '../apps/editor/buffs'
import { fresh, makeStep, restoreLibrary, storeLibrary, validateJson } from '../apps/editor/doc'
import { comboIds, trialCombo } from '../apps/editor/combo'
import { validate } from '../packages/compiler'
import type { Buff } from '../packages/schema/model'

const free: Buff = { name: '未使用的公共状态', scope: 'caster', kind: 'mark', duration: 36 }

describe('editor shared Buff library', () => {
  it('preserves unused presets on first load and upgrade, including edits and explicit deletions', () => {
    const first = fresh()
    expect(first.buffLibrary).toEqual(buffLibrary)
    const previous = { id: first.id, list: first.list, buffLibrary: collectBuffs(first.list) }
    const upgraded = restoreLibrary(storeLibrary(previous, structuredClone(skills)))
    expect(upgraded.buffLibrary).toEqual(buffLibrary)
    expect(restoreLibrary(storeLibrary({ id: first.id, list: first.list })).buffLibrary).toEqual(buffLibrary)
    for (const key of Object.keys(buffLibrary).filter((id) => !previous.buffLibrary[id])) {
      const edited = editBuff(upgraded, key, 'name', '修改后的预设')
      expect(restoreLibrary(storeLibrary(edited)).buffLibrary[key].name).toBe('修改后的预设')
      const removed = deleteBuff(edited, key)
      expect(restoreLibrary(storeLibrary(removed)).buffLibrary[key]).toBeUndefined()
    }
  })

  it('updates all linked definitions as a new document, retaining legacy private definitions', () => {
    const old = fresh()
    const local = old.list.find((s) => s.id === 'triple_slash')!
    local.buffs = { burn: { name: '私有灼烧', kind: 'mark', duration: 17 } }
    const next = editBuff(old, 'burn', 'duration', 105)
    for (const id of comboIds) {
      expect(next.list.find((s) => s.id === id)!.buffs!.burn.duration).toBe(105)
      expect(old.list.find((s) => s.id === id)!.buffs!.burn.duration).toBe(60)
    }
    expect(next.list.find((s) => s.id === local.id)).toEqual(local)
    expect(() => setReference(next, local.id, 'burn', true)).toThrow(/私有/)
    expect(() => setReference(next, 'detonate', 'burn', false)).toThrow(/引用/)
    expect(() => deleteBuff(next, 'burn')).toThrow(/引用/)
    expect(() => updateBuffs(old, { burn: free })).toThrow(/周期伤害/)
    expect(old.buffLibrary.burn.duration).toBe(60)
  })

  it('round-trips unreferenced definitions, resolves source references and supports unlinking', () => {
    const base = fresh()
    const old = updateBuffs(base, { new_effect: free })
    const loaded = restoreLibrary(storeLibrary(old))
    expect(loaded.buffLibrary.new_effect).toEqual(free)
    const next = setReference(loaded, 'triple_slash', 'new_effect', true)
    const doc = next.list.find((s) => s.id === 'triple_slash')!
    expect(linked(doc, 'new_effect')).toBe(true)
    const raw = JSON.stringify({ ...doc, buffs: undefined, buffRefs: ['new_effect'] })
    const result = validateJson(raw, doc, next.buffLibrary)
    expect(result.data).toEqual(doc)
    expect(result.data!.buffRefs).toBeUndefined()
    const unused = setReference(next, doc.id, 'new_effect', false)
    expect(deleteBuff(unused, 'new_effect').buffLibrary.new_effect).toBeUndefined()
    expect(unused.buffLibrary.new_effect).toEqual(free)
  })

  it('renames only exact matching events and conditions and rejects collisions', () => {
    const base = fresh()
    const s = base.list.find((x) => x.id === 'ember_dash')!
    s.steps.test = { op: 'EmitSignal', signal: 'charged', on: 'buff.burn.applied', when: '!target:burn>=3' }
    expect(references(s, 'burn').map(([key]) => key)).toContain('test')
    const book = renameBuff(base, 'burn', 'ember')
    const doc = book.list.find((x) => x.id === s.id)!
    expect(doc.steps.test).toMatchObject({ on: 'buff.ember.applied', when: '!target:ember>=3' })
    expect(book.list.find((x) => x.id === 'detonate')!.steps.settle.buff).toBe('ember')
    expect(() => renameBuff(book, 'ember', 'bad-key')).toThrow()
    expect(() => renameBuff(updateBuffs(book, { other: free }), 'ember', 'other')).toThrow()
    expect(() => collectBuffs([doc], { ember: free })).toThrow(/冲突/)
  })

  it('fails closed on conflicting old drafts and keeps non-inherited private skills on upgrade', () => {
    const book = fresh()
    const draft = structuredClone(book)
    draft.list[0].buffs!.burn.duration = 1
    expect(() => restoreLibrary(JSON.stringify(draft))).toThrow(/冲突/)
    const old = structuredClone(skills[0])
    old.buffs!.burn = { name: '私有灼烧', kind: 'mark', duration: 20 }
    const upgraded = restoreLibrary(JSON.stringify({ list: [old], id: old.id }))
    expect(upgraded.list.find((s) => s.id === upgraded.id)!.buffs!.burn).toEqual(old.buffs!.burn)
    expect(upgraded.list[0]).toEqual(skills[0])
    expect(upgraded.buffLibrary.burn.scope).toBe('caster')
    const event = makeStep(old, 'SettleBuff', 0)
    expect(old.steps[event].tag).toBe('dot')
    expect(() => validate(old)).not.toThrow()
  })
})

describe('one-world editor combo drill', () => {
  it('preserves the fireball across casts and settles exactly the remaining burn damage', () => {
    const result = trialCombo(comboIds.map((id) => skills.find((s) => s.id === id)!))
    expect(result.truncated).toBe(false)
    expect(result.casts).toEqual([0, 37, 78])
    expect(result.events.filter((t) => t.kind === 'add').map((t) => [t.t, t.skill, t.stacks])).toEqual([
      [38, 'fireball', 1],
      [54, 'ember_dash', 2],
    ])
    expect(result.events.find((t) => t.t === 86 && t.step === 'strike')).toMatchObject({
      amount: 140,
      stacks: 2,
      remaining: 72,
    })
    expect(result.events.find((t) => t.kind === 'remove')).toMatchObject({
      reason: 'settle',
      stacks: 0,
      remaining: 0,
    })
    expect(result.damageBySkill).toEqual({ fireball: 175, ember_dash: 258, detonate: 212 })
    expect(result).toMatchObject({ hp: 355, damage: 645, remaining: 0 })
  })
})
