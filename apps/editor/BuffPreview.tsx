import { useEffect, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { drawActor } from '../../packages/renderer/actors'
import { drawStatus } from '../../packages/renderer/statusFx'
import { BUFF_FIELDS, defaults, ELEMENT_LABELS } from '../../packages/schema/catalog'
import { isHitEvent, type Buff } from '../../packages/schema/model'
import { isPublic } from '../../packages/compiler'
import { unique } from './doc'
import type { Desk } from './useDesk'

const percent = (n: number) => Math.round(n * 10000) / 100 + '%'
export function describeState(b: Buff) {
  const value = b.value ?? 0.25
  const rule = {
    freeze: '冰封目标并暂停当前动作，解冻后继续。',
    stun: '打断当前动作，期间无法移动、普攻和施法。',
    root: '禁止行走、闪避和自身位移，仍可原地出招。',
    silence: '禁止新施放技能。普攻、闪避和移动不受影响。',
    armor: '免受击打断和控制，仍会扣血。',
    invulnerable: '免疫伤害与敌方施加的状态。',
    power: '每层提高 ' + percent(value) + ' 造成的伤害。',
    vulnerable: '每层额外承受 ' + percent(value) + ' 伤害。',
    shield: '每层吸收 ' + Math.round(value) + ' 点伤害。',
    stats: '',
    mark: '',
  }[b.kind]
  let text = rule
  for (const [key, label] of [
    ['moveRate', '移动速度'],
    ['dealtRate', '造成伤害'],
    ['takenRate', '受到伤害'],
    ['healRate', '受到治疗'],
  ] as const) {
    const n = b[key] ?? 0
    if (n) text += label + (n < 0 ? '降低' : '提高') + percent(Math.abs(n)) + '。'
  }
  if (b.interval && (b.dotPower || b.dotFlat)) {
    const count = Math.floor((b.duration - 1) / b.interval)
    const value = [
      b.dotPower ? percent(b.dotPower) + ' 攻击力' : '',
      b.dotFlat ? b.dotFlat + ' 点固定值' : '',
    ]
      .filter(Boolean)
      .join(' + ')
    text +=
      '每 ' +
      b.interval +
      ' 帧造成 ' +
      value +
      ' 的' +
      ELEMENT_LABELS.find(([e]) => e === (b.element ?? 'physical'))![1] +
      '伤害。单层持续期间共 ' +
      count +
      ' 次。'
  }
  if (b.fullPower) text += '满层追加 ' + percent(b.fullPower) + ' 攻击力的伤害。'
  return text || '为技能条件、计数和事件提供状态标记。'
}
function Sample({ def }: { def: Buff }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const g = ref.current?.getContext('2d')
    if (!g) return
    const b = { ...defaults(BUFF_FIELDS), ...def } as Required<Buff>
    const start = performance.now()
    const paint = () => {
      const t = 12 + Math.floor((performance.now() - start) * 0.06)
      g.setTransform(2, 0, 0, 2, 0, 0)
      g.clearRect(0, 0, 102, 108)
      drawActor(g, {
        x: 51,
        y: 95,
        height: 72,
        kind: def.tag === 'buff' ? 'hero' : 'enemy',
        pose: 'idle',
        facing: 1,
        time: t / 60,
        hurt: 0,
        progress: 0,
        frozen: b.kind === 'freeze',
        variant: 1,
      })
      drawStatus(g, { def: b }, 51, 95, 72, t)
    }
    paint()
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setInterval(paint, 1000 / 24)
    return () => clearInterval(timer)
  }, [def])
  return <canvas aria-label={'状态外观 ' + def.name} width={204} height={216} ref={ref} />
}
export function BuffPreview({ d, id }: { d: Desk; id: string }) {
  const def = d.buffLibrary[id]
  const hits = Object.entries(d.skill.steps).filter(
    ([, s]) => !s.disabled && isHitEvent(s.op) && s.target !== 'self',
  )
  const best = hits.find(([k]) => k === d.selection[0]) ?? hits[0]
  const [target, pick] = useState(def.tag === 'buff' ? 'self' : best ? 'hit:' + best[0] : 'nearest')
  const own = d.skill.buffs?.[id]
  const conflict = own && !isPublic(own)
  const frame = Math.max(0, Math.min(d.actionFrame, d.skill.duration - 1))
  const existing = Object.entries(d.skill.steps).find(
    ([, s]) =>
      s.op === 'AddBuff' &&
      !s.disabled &&
      s.buff === id &&
      (target.startsWith('hit:')
        ? s.on === target.slice(4) + '.applied' && (s.target ?? 'hit') === 'hit'
        : !s.on && (s.start ?? 0) === frame && s.target === target),
  )?.[0]
  const attach = () => {
    if (conflict) return
    if (existing) {
      d.dismiss()
      d.select([existing], true)
      return
    }
    const key = unique(('apply_' + id).slice(0, 48), Object.keys(d.skill.steps))
    const ok = d.edit((s) => {
      ;(s.buffs ??= {})[id] = { ...def }
      const when = target.startsWith('hit:')
        ? { on: target.slice(4) + '.applied', target: 'hit' as const }
        : { start: frame, target: target as 'self' | 'nearest' }
      s.steps[key] = {
        op: 'AddBuff',
        buff: id,
        label: '施加' + Array.from(def.name).slice(0, 39).join(''),
        ...when,
      }
    })
    if (ok) {
      d.dismiss()
      d.select([key], true)
    }
  }
  return (
    <div className="state-card">
      <Sample def={def} />
      <div>
        <b>
          {+(def.duration / 60).toFixed(2)} 秒 · 最多 {def.maxStacks ?? 3} 层
        </b>
        <p>{describeState(def)}</p>
      </div>
      <div className="state-insert">
        <select aria-label="施加时机" value={target} onChange={(e) => pick(e.target.value)}>
          {hits.map(([k, s]) => (
            <option value={'hit:' + k} key={k}>
              {s.label || k} · 扣血后
            </option>
          ))}
          <option value="self">F{frame} · 自身</option>
          <option value="nearest">F{frame} · 最近敌人</option>
        </select>
        <button
          className="secondary compact"
          disabled={!!conflict}
          onClick={attach}
          title={existing ? '此时机已有同一状态，点击定位' : '在「' + d.skill.name + '」中添加施加状态事件'}
        >
          {existing ? (
            '定位已添加事件'
          ) : (
            <>
              <Plus size={13} />
              添加至当前技能
            </>
          )}
        </button>
      </div>
      {conflict && <p className="catalog-warning">此技能已有同名私有状态，请先调整 ID。</p>}
    </div>
  )
}
