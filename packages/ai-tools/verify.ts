import { isDeepStrictEqual } from 'node:util'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Preview, type Drill, type Skill, type Projectile, type Trace } from '../runtime'
import { INPUTS } from '../schema/model'
import { isId } from '../schema/catalog'
import { displayPath, locate, readSource } from './files'

const builtins = fileURLToPath(new URL('../../content/cases/local.json', import.meta.url))
const fields = [
  'hits',
  'damage',
  'healed',
  'kills',
  'casts',
  'projectiles',
  'peakProjectiles',
  'blocked',
  'warnings',
  'firstHp',
  'heroHp',
  'remainingProjectiles',
  'remainingEntities',
]
const numbers: Record<string, [number, number, boolean]> = {
  targets: [1, 100, true],
  players: [1, 10, true],
  defense: [0, 100000, false],
  attack: [0, 100000, false],
  playerHp: [1, 1e8, true],
  targetHp: [1, 1e8, true],
  distance: [0.5, 12, false],
  walkSpeed: [0, 1e5, false],
  knockbackDecay: [0, 0.9999, false],
  respawnTicks: [1, 1e5, true],
  playerRadius: [0, 1e5, false],
  targetRadius: [0, 1e5, false],
  enemyAttack: [0, 1e5, false],
  incomingAt: [-1, 35999, true],
  interruptAt: [0, 35999, true],
}
const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && !!v && !Array.isArray(v)
function drill(raw: unknown): Drill {
  if (!obj(raw)) throw new Error('options 应为对象')
  for (const [k, v] of Object.entries(raw)) {
    if (Object.hasOwn(numbers, k)) {
      const [min, max, int] = numbers[k]
      if (
        typeof v === 'number' &&
        Number.isFinite(v) &&
        v >= min &&
        v <= max &&
        (!int || Number.isInteger(v))
      )
        continue
    } else if ((k === 'autoInput' || k === 'visuals' || k === 'respawn') && typeof v === 'boolean') continue
    else if (
      k === 'bounds' &&
      obj(v) &&
      Object.keys(v).length === 2 &&
      [v.x, v.z].every((x) => typeof x === 'number' && x >= 0.1 && x <= 1e5)
    )
      continue
    else if (k === 'face' && (v === 1 || v === -1)) continue
    else if (
      k === 'keys' &&
      obj(v) &&
      Object.entries(v).every(
        ([tick, keys]) =>
          /^(0|[1-9]\d{0,4})$/.test(tick) && Array.isArray(keys) && keys.every((key) => INPUTS.includes(key)),
      )
    )
      continue
    else if (
      k === 'positions' &&
      Array.isArray(v) &&
      v.every((p) => obj(p) && Number.isInteger(p.id) && Number.isFinite(p.x) && Number.isFinite(p.z))
    )
      continue
    throw new Error('未知或无效的演示参数 ' + k)
  }
  return raw
}
export function verify(file = builtins, bank?: Record<string, Projectile>) {
  const list: unknown = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  if (!Array.isArray(list) || list.length === 0 || list.length > 512)
    throw new Error('请输入 1～512 个验收用例')
  const cache = new Map<string, Skill>(),
    ids = new Set<string>()
  const cases = list.map((row, n) => {
    const id = row?.id ?? '#' + (n + 1)
    try {
      if (typeof id !== 'string' || !id.length || ids.has(id) || typeof row.skill !== 'string' || !row.skill)
        throw new Error('用例需要不重复的 id 和技能 skill')
      ids.add(id)
      if (!Number.isInteger(row.frames) || row.frames <= 0 || row.frames > 36000)
        throw new Error('frames 应在 1～36000 之间')
      if (
        !obj(row.expect) ||
        !Object.keys(row.expect).length ||
        Object.keys(row.expect).some((k) => !fields.includes(k) || !Number.isFinite(row.expect[k]))
      )
        throw new Error('expect 缺少合法预期值，可选 ' + fields.join('、'))
      const input = row.skill as string
      if (!cache.has(input)) {
        const source = readSource(isId(input) ? locate(input) : resolve(dirname(resolve(file)), input), bank)
        if (!source.skill) throw new Error('技能源无效 ' + source.issues[0]?.message)
        cache.set(input, source.skill)
      }
      const preview = new Preview(cache.get(input)!, {
        ...drill(row.options ?? {}),
        visuals: row.options?.visuals ?? true,
        trace: false,
      })
      const events: Partial<Trace>[] = row.events ?? []
      if (!Array.isArray(events) || !events.every((e) => obj(e) && Object.keys(e).length > 0))
        throw new Error('events 应为事件子序列')
      let cursor = 0
      preview.world.onTrace((t) => {
        const expected = events[cursor]
        if (
          expected &&
          Object.entries(expected).every(
            ([k, v]) => Object.hasOwn(t, k) && isDeepStrictEqual(t[k as keyof Trace], v),
          )
        )
          cursor++
      })
      preview.seek(row.frames - 1)
      const w = preview.world
      const values: Record<string, number> = {
        ...w.stats,
        heroHp: w.hero.hp,
        firstHp: w.enemies[0].hp,
        remainingProjectiles: w.activeProjectiles,
        remainingEntities: w.entities.length,
      }
      const errors = Object.entries(row.expect).flatMap(([k, v]) =>
        v === values[k] ? [] : [k + ' 预期 ' + v + '，实际 ' + values[k]],
      )
      if (cursor < events.length) errors.push('没有按顺序观察到 ' + JSON.stringify(events[cursor]))
      if (w.stats.warnings && !Object.hasOwn(row.expect, 'warnings'))
        errors.push('触发运行预算保护，请检查技能')
      return { id, ok: !errors.length, errors, values }
    } catch (error) {
      return { id, ok: false, errors: [error instanceof Error ? error.message : String(error)] }
    }
  })
  const failed = cases.filter((t) => !t.ok)
  const summary =
    '验收 ' +
    cases.length +
    ' 个用例，通过 ' +
    (cases.length - failed.length) +
    ' 个，失败 ' +
    failed.length +
    ' 个'
  return {
    code: failed.length ? 1 : 0,
    data: {
      ok: !failed.length,
      file: displayPath(file),
      checked: cases.length,
      failures: failed.length,
      cases,
    },
    text: [...failed.map((t) => t.id + '  ' + t.errors.join(' · ')), summary].join('\n'),
  }
}
