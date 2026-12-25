import { ArrowUpRight, Copy, SlidersHorizontal } from 'lucide-react'
import { useMemo } from 'react'
import { stagesOf, extractStage } from '../../packages/compiler/stages'
import { iconUrl } from '../../packages/renderer/sprites'
import { CATALOG } from '../../packages/schema/catalog'
import { nameOf, unique } from './doc'
import type { Desk } from './useDesk'
import { compareLesson, comparisonEnd, experiment, lessons, parameter, type Lesson } from './lessons'
import { runtimeDrill } from './training'

const cueNames = new Map(CATALOG.PlayCue.fields.find((f) => f.key === 'cue')?.options)

function Assembly({ d, plan, jump }: { d: Desk; plan: Lesson; jump: (id: string) => void }) {
  const { skill, drill } = d
  const diff = useMemo(() => compareLesson(skill, plan, runtimeDrill(drill)), [skill, plan, drill])
  const focus = skill.steps[plan.step]
  return (
    <section className="assembly" aria-label="组装实验">
      <h4>
        组装拆解 <span>{plan.topic}</span>
      </h4>
      <div className="design-links" aria-label="组装步骤">
        {plan.path.map((id) => {
          const step = skill.steps[id]
          return (
            <button
              key={id}
              data-step={id}
              onClick={() => jump(id)}
              title={id + ' · ' + (step.on ?? 'F' + step.start) + ' · ' + step.op + ' · 点击定位'}
            >
              <code>{CATALOG[step.op].name}</code>
              {nameOf(step)}
            </button>
          )
        })}
      </div>
      <div className="assembly-trial">
        <div className="trial-heading">
          <button className="text-link" onClick={() => jump(plan.step)}>
            {nameOf(focus)} · {parameter(skill, plan)}
            <ArrowUpRight size={13} />
          </button>
          <button
            className="trial-copy"
            title="创建可撤销的自定义副本，定位到改动步骤"
            onClick={() => {
              if (d.edit((draft) => experiment(draft, plan))) jump(plan.step)
            }}
          >
            <Copy size={13} />
            复制试改
          </button>
        </div>
        <p>{plan.prediction}</p>
        <div className="trial-results" aria-label="试改对照">
          <span>当前演练 · W0–{comparisonEnd}</span>
          {diff.length ? (
            diff.map(({ key, from, to }) => (
              <span key={key}>
                {key} {from} → <b>{to}</b>
              </span>
            ))
          ) : (
            <span>本次演练数值相同，试试恢复默认站位与输入。</span>
          )}
        </div>
      </div>
    </section>
  )
}

export default function Design({ d }: { d: Desk }) {
  const skill = d.skill
  const steps = Object.entries(skill.steps)
    .filter(([, x]) => !x.disabled)
    .sort((a, b) => (a[1].start ?? Infinity) - (b[1].start ?? Infinity))
  const points = steps.filter(
    ([, s]) => s.op === 'AddCancelPoint' || s.op === 'ArmorWindow' || s.op === 'GuardWindow',
  )
  const projectiles = steps.filter(([, s]) => s.op === 'SpawnProjectile')
  const stages = stagesOf(skill)
  const cues = [...d.rehearsal.cues.values()].filter((t) => skill.steps[t.launcher ?? t.step])
  function jump(id: string) {
    d.setTab('timeline')
    d.jump(id, true)
  }
  function extract(id: string) {
    try {
      const doc = extractStage(skill, id)
      doc.id = unique(
        doc.id,
        d.list.map((s) => s.id),
      )
      d.addDoc(doc)
    } catch (e) {
      d.fail(e)
    }
  }
  return (
    <div className="design-panel custom-scroll">
      <div className="design-title">
        <img src={iconUrl(skill.icon)} alt="" />
        <div>
          <strong>{skill.name}</strong>
          <small>
            {skill.category || '我的技能'} · {skill.id}
          </small>
        </div>
        <span className="spacer" />
        <button
          className="text-link"
          onClick={() => {
            d.setInspect('skill')
            if (innerWidth <= 960) d.setOverlay('inspector')
          }}
        >
          编辑说明
          <ArrowUpRight size={14} />
        </button>
      </div>
      <h4>技能效果</h4>
      <p>{skill.description || '在技能设置中填写效果说明。'}</p>
      {d.builtin && lessons[skill.id] && <Assembly d={d} plan={lessons[skill.id]} jump={jump} />}
      <div className="design-intent">
        <b>设计逻辑</b>
        <p>{skill.design || '建议写明命中时机、目标选择和打断后的行为，便于复用。'}</p>
      </div>
      {stages.length > 0 && (
        <section>
          <h4>动作分段</h4>
          <div className="parts">
            {stages.map((part) => (
              <div key={part.id} className="part">
                <button onClick={() => jump(part.id)}>
                  <strong>{part.label}</strong>
                  <code>
                    F{part.start}–{part.end - 1}
                  </code>
                </button>
                <button
                  className="text-link"
                  onClick={() => extract(part.id)}
                  title={'另存为独立技能 ' + part.label}
                >
                  <Copy size={13} />
                  提取单段
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
      {!!cues.length && (
        <section>
          <h4>表现节奏</h4>
          <p className="note">按当前预演的首次触发排列，点击定位到对应世界帧。多目标和重复触发仅列一次。</p>
          <div className="design-links" aria-label="表现节奏">
            {cues.map((t) => {
              const id = t.launcher ?? t.step
              const step = skill.steps[id]
              const action =
                t.projectile && t.action ? skill.projectiles?.[t.projectile]?.actions?.[t.action] : undefined
              const label = t.launcher
                ? [action?.name ?? t.action, cueNames.get(t.note) ?? t.note].filter(Boolean).join(' · ')
                : nameOf(step)
              return (
                <button
                  key={t.step}
                  title={t.step + ' · ' + (step.on ?? CATALOG[step.op].name)}
                  aria-pressed={d.frame === t.t && d.selection.includes(id)}
                  onClick={() => {
                    d.select([id])
                    d.seek(t.t)
                  }}
                >
                  <code>W{t.t}</code>
                  {label}
                </button>
              )
            })}
          </div>
        </section>
      )}
      <section>
        <h4>取消与打断</h4>
        <div className="design-links">
          {points.map(([id, s]) => (
            <button key={id} onClick={() => jump(id)} title={nameOf(s)}>
              <code>
                {s.start === undefined
                  ? s.on
                  : 'F' + s.start + (s.endExclusive ? '–' + (s.endExclusive - 1) : '')}
              </code>
              {s.op === 'ArmorWindow'
                ? '霸体'
                : s.op === 'GuardWindow'
                  ? '格挡'
                  : [s.allowMove !== false && '移动', s.allowSkill !== false && '接招']
                      .filter(Boolean)
                      .join(' / ') || '锁定'}
              {s.when && <small>{s.when}</small>}
              <ArrowUpRight size={13} />
            </button>
          ))}
        </div>
        {!points.some(([, s]) => s.op === 'AddCancelPoint') && (
          <p className="note">全程锁定移动和接招，动作结束或被打断后恢复操作。</p>
        )}
        <div className="design-hint">
          <p>可走和可换招分别判定。默认直击扣血会打断动作，霸体期间只扣血。格挡成功可触发反击。</p>
          <button className="text-link" onClick={() => d.open({ kind: 'drill' })}>
            <SlidersHorizontal size={13} />
            模拟来袭
          </button>
        </div>
      </section>
      {!!projectiles.length && (
        <section>
          <h4>飞行物去留</h4>
          {projectiles.map(([id, s]) => {
            const p = skill.projectiles![s.projectile!]
            const forced = p.onInterrupt ?? 'keep'
            const voluntary = !p.onCancel || p.onCancel === 'inherit' ? forced : p.onCancel
            return (
              <button className="design-projectile" key={id} onClick={() => jump(id)}>
                <span>{p.name}</span>
                <small>
                  {p.interval ? '每 ' + p.interval + ' 帧触发脉冲 · ' : ''}主动取消
                  {voluntary === 'keep' ? '保留' : '销毁'} · 被打断{forced === 'keep' ? '保留' : '销毁'}
                </small>
                <ArrowUpRight size={14} />
              </button>
            )
          })}
        </section>
      )}
    </div>
  )
}
