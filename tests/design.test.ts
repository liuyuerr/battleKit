import { readFileSync } from 'node:fs'
import { it, expect } from 'vitest'
import { skills } from '../content'
import { Preview, stripEditorData, validate } from '../packages/runtime'
import { stagesOf, extractStage } from '../packages/compiler/stages'
it('links the lotus example to a standalone image resource and validates its opening frame', () => {
  const skill = JSON.parse(readFileSync('examples/art/lotus.skill.json', 'utf8'))
  const pack = JSON.parse(readFileSync('examples/art/lotus.art.json', 'utf8'))
  validate(skill)
  expect(pack.sprites[0].id).toBe(skill.steps.restore.cue)
  expect(Buffer.from(pack.sprites[0].src.split(',')[1], 'base64')).toEqual(
    readFileSync('examples/art/lotus.png'),
  )
  const frame = skill.demo?.frame
  if (frame === undefined) throw Error('The example needs a visible opening effect')
  expect(new Preview(skill).seek(frame).world.effects.some((e) => e.cue === pack.sprites[0].id)).toBe(true)
})

it('keeps design intent and base/variant links in authoring data only', () => {
  for (const s of skills) {
    expect(s.design?.length).toBeGreaterThan(20)
    expect(s.description?.length).toBeGreaterThan(12)
    expect(s.category).toBeTruthy()
    if (s.variantOf) expect(skills.find((t) => t.id === s.variantOf && !t.variantOf)).toBeTruthy()
    const packed = stripEditorData(s)
    for (const k of ['category', 'design', 'variantOf']) expect(packed).not.toHaveProperty(k)
  }
})
it('extracts three self-contained skills with local frames and no implicit auto-chain', () => {
  const s = skills.find((x) => x.id === 'triple_slash')!
  const before = JSON.stringify(s)
  const stages = stagesOf(s)
  expect(stages.map((x) => [x.start, x.end])).toEqual([
    [0, 24],
    [24, 51],
    [51, 96],
  ])
  for (const [i, part] of stages.entries()) {
    const p = extractStage(s, part.id)
    validate(p)
    expect(JSON.parse(readFileSync('examples/stages/' + p.id + '.json', 'utf8'))).toEqual(p)
    expect(p.duration).toBe(part.end - part.start)
    expect(
      Object.values(p.steps)
        .filter((t) => t.op === 'AddCancelPoint')
        .map((t) => [t.start, t.allowMove, t.allowSkill, t.when]),
    ).toEqual([
      [[12, 14, 17][i], false, true, undefined],
      [[16, 18, 20][i], true, true, undefined],
    ])
    expect(Object.values(p.steps).some((t) => t.op === 'InputWindow')).toBe(false)
    expect(Object.values(p.steps).filter((t) => t.op === 'HitWindow')).toHaveLength(1)
    const world = new Preview(p, { autoInput: false }).seek(120).world
    expect(world.stats.hits).toBeGreaterThan(0)
    expect(world.traces.find((t) => t.kind === 'hit')?.t).toBe([8, 8, 11][i])
    expect(
      world.traces.filter((t) => t.kind === 'damage').every((t) => t.step === ['one', 'two', 'three'][i]),
    ).toBe(true)
    expect(world.stats.warnings).toBe(0)
  }
  expect(JSON.stringify(s)).toBe(before)
})
