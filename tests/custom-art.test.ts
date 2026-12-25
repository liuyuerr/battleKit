import { expect, it, describe } from 'vitest'
import { atlasLayout } from '../apps/editor/frameImport'
import { playable } from '../packages/ai-tools/playable'
import { skills } from '../content'
import { Preview, stripEditorData, validate } from '../packages/runtime'
import { parsePack, artTag, spriteFrame, type Sprite } from '../packages/renderer/art'
import { effectsIn } from '../apps/editor/assetIndex'
const src =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAEAQH/XKHdvwAAAABJRU5ErkJggg=='
const sprite: Sprite = { id: 'fx/赤羽 01', src, cols: 1, rows: 1, fps: 12, scale: 1 }
const example = () => {
  const s = structuredClone(skills.find((s) => s.id === 'fireball')!)
  s.icon = 'icon_rune'
  s.steps.cast.pose = 'pose/Fire_Alt'
  s.steps.gather.cue = 'fx/赤羽 01'
  s.buffs!.burn.tickCue = 'spark:alt'
  s.projectiles!.orb.appearance = 'Fx/Bomb_01'
  return s
}
describe('open visual identifiers', () => {
  it('restores pre-existing pose and cue names without making them available for new uploads', () => {
    const pack = { version: 1, sprites: [sprite, { ...sprite, id: 'impact' }, { ...sprite, id: 'slam' }] }
    expect(() => parsePack(pack)).toThrow()
    const restored = parsePack(pack, 'restore')
    expect(restored.sprites).toEqual(pack.sprites)
    // Restore a legacy user-authored variant, even when the current kit uses its own sword motion.
    const heavy = structuredClone(skills.find((s) => s.id === 'heavy_strike')!)
    heavy.steps.raise.pose = 'slam'
    const rows = effectsIn([heavy], restored.sprites, {})
    for (const id of ['impact', 'slam']) {
      const items = rows.filter((row) => row.id === id)
      expect(items).toHaveLength(1)
      expect(items[0].origin).toBe('local')
      expect(items[0].links.some((u) => u.skill === heavy)).toBe(true)
      expect(artTag(restored, [heavy])).toContain('"id":"' + id + '"')
    }
    for (const id of ['slash', 'orb', 'damage', 'constructor', '../unsafe'])
      expect(() => parsePack({ version: 1, sprites: [{ ...sprite, id }] }, 'restore')).toThrow()
    expect(() =>
      parsePack({ version: 1, sprites: [{ ...sprite, id: 'impact', src: 'x' }] }, 'restore'),
    ).toThrow()
  })
  it('keeps arbitrary art IDs through validation, packing and a deterministic simulation', () => {
    const s = example()
    const data = stripEditorData(s)
    expect(data.steps.gather.cue).toBe(sprite.id)
    expect(data.projectiles!.orb.appearance).toBe('Fx/Bomb_01')
    const w = new Preview(s).seek(6).world
    expect(w.hero.pose).toBe('pose/Fire_Alt')
    expect(w.effects.some((e) => e.cue === sprite.id)).toBe(true)
    expect(new Preview(s).seek(150).world.stats.damage).toBe(
      new Preview(skills.find((s) => s.id === 'fireball')!).seek(150).world.stats.damage,
    )
  })
  it.each(['damage', '__proto__', 'constructor', 'prototype', 'blocked', 'file?test', '</script>'])(
    'reserves unsafe/engine ID %s',
    (cue) => {
      const s = example()
      s.steps.gather.cue = cue
      expect(() => validate(s)).toThrow()
    },
  )
  it('does not turn operation, movement or shape choices into arbitrary strings', () => {
    const s = example()
    Object.assign(s.projectiles!.orb, { motion: 'unimplemented' })
    expect(() => validate(s)).toThrow()
  })
  it('uses exact tick sampling in row-major order and loops without real-time drift', () => {
    const spec = { ...sprite, cols: 3, rows: 2, fps: 30 }
    expect([0, 1, 2, 7, 8, 11, 12, 15].map((t) => spriteFrame(spec, t))).toEqual([0, 0, 1, 3, 4, 5, 0, 1])
  })
  it('handles incomplete last rows without flashing blank cells, also in standalone packs', () => {
    const sheet = { ...sprite, cols: 3, rows: 2, frames: 5, fps: 60 }
    const packed = parsePack({ version: 1, sprites: [sheet] }).sprites[0]
    expect([4, 5, 6, 10].map((t) => spriteFrame(packed, t))).toEqual([4, 0, 1, 0])
    for (const frames of [0, 7, -1, 1.1])
      expect(() => parsePack({ version: 1, sprites: [{ ...sheet, frames }] })).toThrow()
    expect(atlasLayout(5, 128, 128)).toMatchObject({ cols: 3, rows: 2 })
    expect(() => atlasLayout(2, 4096, 4096)).toThrow()
    expect(() => atlasLayout(513, 1, 1)).toThrow()
    const many = Array.from({ length: 271 }, (_, i) => ({ ...sprite, id: 'fx/' + i }))
    expect(parsePack({ version: 1, sprites: many }).sprites).toHaveLength(271)
  })
  it('embeds only referenced raster assets and never changes the runtime document', () => {
    const data = parsePack({
      version: 1,
      sprites: [sprite, { ...sprite, id: 'icon_rune' }, { ...sprite, id: 'unused' }],
    })
    const html = playable('<head></head><main id="arena">__battleAssets</main>', example(), data)
    expect(html).toContain('battlekit-art')
    expect(html).toContain(sprite.id)
    expect(html).not.toContain('unused')
    expect(artTag(data, [skills[0]])).toBe('')
    expect(JSON.stringify(stripEditorData(example()))).not.toContain('data:image')
  })
  it('rejects active formats, reserved IDs, duplicate keys and impossible sheets', () => {
    for (const override of [
      { id: 'slash' },
      { id: 'orb' },
      { id: 'constructor' },
      { src: 'https://host/file.png' },
      { src: 'data:image/svg+xml;base64,AAAA' },
      { src: 'data:image/png;base64,AAAA' },
      { cols: 0 },
      { fps: 80 },
      { rows: 1.1 },
      { id: '<img>' },
      { scale: NaN },
    ])
      expect(() => parsePack({ version: 1, sprites: [{ ...sprite, ...override }] })).toThrow()
    expect(() => parsePack({ version: 1, sprites: [sprite, sprite] })).toThrow()
  })
})
