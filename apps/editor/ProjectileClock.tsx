import { useState } from 'react'
import { ChevronDown, Plus, Trash2 } from 'lucide-react'
import type { ProjectileMarker } from '../../packages/schema/model'
import { clamp, nameOf, unique } from './doc'
import { moveMarker } from './projectileTimeline'
import type { Desk } from './useDesk'
import { NumberBox, Row, Section, TextBox, Tool } from './widgets'

/** Author in local frames, scrub the first instance from the actual rehearsal.
 * The same resource can be launched by multiple steps, each with its own listeners. */
export function ProjectileClock({ d, launcher }: { d: Desk; launcher: string }) {
  const projectile = d.skill.steps[launcher].projectile!
  const def = d.skill.projectiles![projectile]
  const max = def.lifetime - 1
  const rows = Object.entries(def.timeline ?? {}).sort(
    ([ka, a], [kb, b]) => a.start - b.start || ka.localeCompare(kb),
  )
  const frames = d.preview.program.projectiles[projectile].frames
  const shot = d.rehearsal.flights.get(launcher)
  const end = shot?.actions ? shot.end - shot.start : max
  const [editing, choose] = useState<string>()
  const [cursor, move] = useState<number>()
  const here = shot ? d.frame - shot.start : -1
  const inFlight = shot && here >= 0 && d.frame <= shot.end
  const pos = clamp(cursor ?? (shot?.actions ? Math.min(here, end) : inFlight ? here : 0), 0, max)
  const go = (frame: number) => {
    if (shot && shot.start + frame <= shot.end) {
      move(undefined)
      d.seek(shot.start + frame)
    } else move(frame)
  }
  const fraction = (frame: number) => (frame * 100) / Math.max(end, 1) + '%'
  function create() {
    const id = unique('point', Object.keys(def.timeline ?? {}))
    if (
      d.edit((s) => {
        const p = s.projectiles![projectile]
        ;(p.timeline ??= {})[id] = { start: pos }
      })
    )
      choose(id)
  }
  function patch(id: string, changes: Partial<ProjectileMarker>) {
    return d.edit(
      (s) => {
        const row = s.projectiles![projectile].timeline![id]
        Object.assign(row, changes)
        if ((row.repeat ?? 1) > 1) row.every ??= 1
        else if (changes.repeat === 1) {
          delete row.repeat
          delete row.every
        }
      },
      'shot-' + id + '-' + Object.keys(changes)[0],
    )
  }
  const owners = Object.values(d.skill.steps).filter(
    (s) => s.op === 'SpawnProjectile' && s.projectile === projectile,
  ).length
  return (
    <Section
      title="投射物时间轴"
      extra={
        <button className="text-link" onClick={create} disabled={rows.length >= 32}>
          <Plus size={13} />
          添加时间点
        </button>
      }
    >
      {def.actions && (
        <div className="shot-at-launch">
          <button
            className="secondary"
            onClick={() => d.open({ kind: 'projectiles', id: projectile, snapshot: true })}
          >
            编辑投射物动作 · {Object.keys(def.actions).length}
          </button>
          {shot?.actions ? (
            <div className="shot-runs">
              {shot.actions.map(({ id, frame }, i) => (
                <button
                  key={frame}
                  data-phase={id}
                  title={'世界 F' + (shot.start + frame)}
                  onClick={() => go(frame)}
                  aria-pressed={
                    !!inFlight && here >= frame && here < (shot.actions![i + 1]?.frame ?? end + 1)
                  }
                >
                  {def.actions![id]?.name} <code>F{frame}</code>
                </button>
              ))}
            </div>
          ) : (
            <small>
              {Object.values(def.actions)
                .map((a) => a.name)
                .join(' · ')}
            </small>
          )}
        </div>
      )}
      <div className="shot-clock">
        <div className="shot-line">
          <span title={projectile}>{def.name}</span>
          <small>
            F{pos} / {pos > end ? max : end}
          </small>
        </div>
        <div className="shot-scrub">
          <input
            type="range"
            aria-label="投射物本地帧"
            min={0}
            max={end}
            value={Math.min(pos, end)}
            onChange={(e) => go(Number(e.currentTarget.value))}
          />
          <div className="shot-dots">
            {Object.keys(frames ?? {})
              .filter((k) => Number(k) <= end)
              .map((key) => (
                <i key={key} style={{ left: fraction(Number(key)) }} />
              ))}
          </div>
        </div>
        <small className="note">
          {!shot
            ? '未生成弹体，可在本地帧上编辑'
            : shot.start + pos > shot.end
              ? '首枚已结束，此帧仅用于编辑'
              : shot.actions
                ? '世界 F' +
                  shot.start +
                  '～' +
                  shot.end +
                  ' · 实际 ' +
                  (end + 1) +
                  ' 帧 · 上限 ' +
                  def.lifetime +
                  ' 帧'
                : '首枚 F0 对应世界 F' + shot.start + ' · 共 ' + def.lifetime + ' 帧'}
          {owners > 1 ? ' · ' + owners + ' 处共用' : ''}
        </small>
        {def.interval ? <small className="note">兼容脉冲每 {def.interval} 帧一次，独立计时</small> : null}
      </div>
      {rows.map(([id, row]) => {
        const opened = editing === id
        const signal = launcher + '.' + id
        const links = Object.entries(d.skill.steps).filter(([, s]) => s.on === signal)
        const repeats = row.repeat ?? 1
        const every = row.every ?? 1
        return (
          <div className="shot-row" key={id} data-marker={id}>
            <div className="shot-line">
              <button
                className="shot-toggle"
                aria-expanded={opened}
                onClick={() => choose(opened ? undefined : id)}
                title={signal}
              >
                <ChevronDown size={13} />
                <span>{row.label || id}</span>
              </button>
              <button className="shot-frame" title="定位到首次触发帧" onClick={() => go(row.start)}>
                F{row.start}
                {repeats > 1 ? ' ×' + repeats : ''}
              </button>
              <Tool
                icon={Plus}
                label={'关联时间点 ' + id}
                onClick={() => d.add(undefined, d.frame, signal)}
                size={14}
              />
            </div>
            {opened && (
              <div className="shot-edit">
                <Row title="时间点 ID">
                  <TextBox
                    name="时间点 ID"
                    mono
                    value={id}
                    onChange={(value) => {
                      if (d.edit((s) => moveMarker(s, projectile, id, value))) choose(value)
                    }}
                  />
                </Row>
                <Row title="名称">
                  <TextBox
                    name="时间点名称"
                    placeholder={id}
                    value={row.label ?? ''}
                    onChange={(label) => patch(id, { label: label || undefined })}
                  />
                </Row>
                <div className="shot-numbers">
                  <label>
                    首帧
                    <NumberBox
                      small
                      name="时间点首帧"
                      min={0}
                      max={max}
                      value={row.start}
                      onChange={(start) => patch(id, { start })}
                    />
                  </label>
                  <label>
                    间隔
                    <NumberBox
                      small
                      name="时间点间隔"
                      min={1}
                      max={Math.max(1, max)}
                      value={every}
                      onChange={(every) => patch(id, { every })}
                    />
                  </label>
                  <label>
                    次数
                    <NumberBox
                      small
                      name="时间点次数"
                      min={1}
                      max={64}
                      value={repeats}
                      onChange={(repeat) => patch(id, { repeat })}
                    />
                  </label>
                </div>
                <div className="shot-line">
                  <button className="text-link" onClick={() => d.add(undefined, d.frame, signal)}>
                    <Plus size={13} />
                    关联事件
                  </button>
                  <Tool
                    icon={Trash2}
                    className="danger-hover"
                    label={'删除时间点 ' + id}
                    onClick={() => {
                      if (d.edit((s) => moveMarker(s, projectile, id))) choose(undefined)
                    }}
                    size={14}
                  />
                </div>
                <small className="note">F0 是第一帧飞行。每枚投射物独立计时，提前销毁会停止触发。</small>
              </div>
            )}
            {links.length > 0 && (
              <div className="shot-links">
                {links.map(([key, step]) => (
                  <button key={key} title={key} onClick={() => d.jump(key)}>
                    ↳ {nameOf(step)}
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </Section>
  )
}
