import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Copy, Plus, Trash2, Flag, CornerDownRight, X, Undo2, Redo2 } from 'lucide-react'
import { isId, PROJECTILE_CATALOG } from '../../packages/schema/catalog'
import {
  PROJECTILE_EVENTS,
  PROJECTILE_OPS,
  type Projectile,
  type ProjectileAction,
  type ProjectileOp,
  type ProjectileStep,
  type Skill,
} from '../../packages/schema/model'
import { validateProjectileLibrary } from '../../packages/compiler'
import Timeline from './timeline'
import { Fields, Row, TextBox, Choice, NumberBox, Tool } from './widgets'
import { clean, issueText, unique } from './doc'
import {
  clips,
  events,
  exits,
  caption,
  renameAction,
  removeAction,
  resizeAction,
  newCommand,
  insertCommands,
} from './authorActions'
import { ShotPlayer, useShot } from './ShotFigure'
import type { ShotTest } from './shotSampling'
import './projectileActions.css'

type Pin = { id: string; frame: number }
type Revision = { def: Projectile; pin: Pin }
interface Props {
  def: Projectile
  skill: Skill
  patch: (p: Partial<Projectile>) => boolean
  fail: (message: string) => void
}
export function ProjectileActions({ def, skill, patch, fail }: Props) {
  const [test, setTest] = useState<ShotTest>('still')
  const [pinned, pin] = useState<Pin>()
  const [picked, select] = useState<string[]>([])
  const [adding, show] = useState<number>()
  const [note, message] = useState('')
  const copies = useRef<ProjectileStep[]>([])
  const prev = useRef<Revision[]>([]),
    future = useRef<Revision[]>([])
  const player = useShot(def, test, true)
  const { result, current, clock } = player
  const samples = typeof result === 'string' ? [] : result.samples
  const actions = def.actions!
  const ids = Object.keys(actions)
  const id = (pinned && actions[pinned.id] ? pinned.id : current?.action?.id) ?? def.startAction!
  const act = actions[id]
  const frame = Math.min(act.duration - 1, pinned?.frame ?? current?.action?.frame ?? 0)
  const active = clock.playing ? [] : picked.filter((k) => Object.hasOwn(act.steps, k))
  const key = active.at(-1)
  const step = key ? act.steps[key] : undefined
  const tabs = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const root = tabs.current,
      selected = root?.querySelector<HTMLElement>('[aria-pressed=true]')
    if (!root || !selected) return
    const edge = root.getBoundingClientRect(),
      box = selected.getBoundingClientRect()
    if (box.right > edge.right) root.scrollLeft += box.right - edge.right
    else if (box.left < edge.left) root.scrollLeft -= edge.left - box.left
  }, [id])
  const actual = useMemo(
    () => (typeof result === 'string' ? [] : result.samples.filter((s) => s.action?.id === id)),
    [result, id],
  )
  const items = useMemo(
    () => clips(act, typeof result === 'string' ? undefined : actual),
    [act, actual, result],
  )
  const hasFrame = actual.some((s) => s.action?.frame === frame)
  // Retiming an earlier stage changes all subsequent global frames. Re-anchor
  // the viewer to the selected local tick, including after undo and redo.
  useLayoutEffect(() => {
    if (!pinned || clock.playing || typeof result === 'string') return
    const focus = actual.find((s) => s.action?.frame === frame) ?? actual.at(-1)
    if (focus && focus.age - 1 !== clock.frame) clock.seek(focus.age - 1)
  }, [pinned, result, clock.frame, clock.playing, frame])
  const options = ids.map((k) => [k, actions[k].name + '  ·  ' + k] as const)
  const startOptions = [['', '结束投射物'] as const, ...options]
  const transient = Object.entries(act.steps).filter(([, s]) => s.on)
  function freeze() {
    if (clock.playing) {
      clock.seek(clock.frame)
      pin({ id, frame })
    }
  }
  function seek(id: string, at = 0) {
    const seen = samples.findIndex((s) => s.action?.id === id && s.action.frame === at)
    const last = samples.map((s) => s.action?.id).lastIndexOf(id)
    clock.seek(seen < 0 ? Math.max(0, last) : seen)
    pin({ id, frame: at })
    show(undefined)
    message('')
  }
  function choose(k: string) {
    select([])
    seek(k)
    fail('')
  }
  function play(seekTo?: number) {
    pin(undefined)
    show(undefined)
    select([])
    message('')
    if (seekTo === undefined) clock.toggle()
    else clock.seek(seekTo)
  }
  function safe(fn: () => void) {
    try {
      fn()
      return true
    } catch (e) {
      fail(issueText(e))
      return false
    }
  }
  function change(data: Partial<Projectile>, nextPin: Pin = { id, frame }) {
    const next = clean({ ...def, ...data })
    validateProjectileLibrary({ draft: next })
    prev.current.push({ def, pin: { id, frame } })
    if (prev.current.length > 60) prev.current.shift()
    future.current = []
    pin(nextPin)
    clock.seek(clock.frame)
    show(undefined)
    message('')
    patch(data)
  }
  function undo(redo = false) {
    const from = redo ? future : prev,
      to = redo ? prev : future
    const snap = from.current.pop()
    if (!snap) return
    to.current.push({ def, pin: { id, frame } })
    select([])
    seek(snap.pin.id, snap.pin.frame)
    patch(snap.def)
  }
  function changeAct(data: Partial<ProjectileAction>) {
    change({ actions: { ...actions, [id]: { ...act, ...data } } })
  }
  function setStep(data: Partial<ProjectileStep>) {
    return safe(() => {
      if (!key || !step) return
      const next = { ...step, ...data }
      if (next.op === 'MoveProjectile') {
        if (next.mode === 'return') delete next.contact
        if (next.mode === 'hover') delete next.speed
        if (next.mode === 'line' || next.mode === 'hover') delete next.degreesPerSecond
      }
      changeAct({ steps: { ...act.steps, [key]: next } })
    })
  }
  function duplicate(copy: boolean) {
    safe(() => {
      const name = unique(copy ? id.slice(0, 43) + '_copy' : 'action', ids)
      const a: ProjectileAction = copy
        ? { ...structuredClone(act), name: act.name.slice(0, 44) + ' 副本' }
        : { name: '新动作', duration: 24, steps: {} }
      change({ actions: { ...actions, [name]: a } }, { id: name, frame: 0 })
      select([])
      message('可在其他动作的跳转条件中连接此动作')
    })
  }
  function erase() {
    if (!window.confirm('删除「' + act.name + '」？指向此动作的跳转会改为结束。')) return
    safe(() => {
      const update = removeAction(def, id)
      change(update, { id: update.startAction!, frame: 0 })
      select([])
    })
  }
  function duration(n: number) {
    return safe(() => changeAct(resizeAction(act, n)))
  }
  function insert(cmds: ProjectileStep[], at: number) {
    return safe(() => {
      const v = insertCommands(act, cmds, at)
      changeAct({ steps: v.steps })
      select(v.ids)
      if (!cmds[0].on) seek(id, at)
    })
  }
  function add(op: ProjectileOp) {
    const at = adding ?? frame
    insert([newCommand(op, at, act.duration)], at)
  }
  function copy() {
    if (!active.length) return
    copies.current = active.map((k) => act.steps[k])
    message('已复制 ' + active.length + ' 条命令')
  }
  function paste(at: number) {
    if (!copies.current.length) {
      message('请先复制命令')
      return
    }
    insert(copies.current, at)
  }
  function discard() {
    safe(() => {
      const steps = { ...act.steps }
      for (const k of active) delete steps[k]
      changeAct({ steps })
      select([])
    })
  }
  function mute(keys: string[]) {
    safe(() => {
      const steps = { ...act.steps }
      const off = keys.some((k) => !steps[k].disabled)
      for (const k of keys) steps[k] = { ...steps[k], disabled: off || undefined }
      changeAct({ steps })
    })
  }
  function rename(next: string) {
    return safe(() => {
      const update = renameAction(def, id, next)
      change(update, { id: next, frame })
      select([])
    })
  }
  function renameStep(next: string) {
    return safe(() => {
      if (!isId(next) || Object.hasOwn(act.steps, next)) throw new Error('命令 ID 需要小写字母开头且不能重复')
      changeAct({
        steps: Object.fromEntries(Object.entries(act.steps).map(([k, s]) => [k === key ? next : k, s])),
      })
      select([next])
    })
  }
  const stageLabel = actual.length ? '本次执行 ' + actual.length + ' 帧' : '本次未进入'
  return (
    <div
      className="shot-actions"
      onKeyDown={(e) => {
        if ((e.target as HTMLElement).matches('input,textarea,select')) return
        const mod = e.ctrlKey || e.metaKey,
          k = e.key.toLowerCase()
        if (mod && k === 'z') undo(e.shiftKey)
        else if (mod && k === 'y') undo(true)
        else if (mod && k === 'c') copy()
        else if (mod && k === 'v') paste(frame)
        else if (e.key === 'Delete' && active.length) discard()
        else if (e.key === ' ' && !(e.target as HTMLElement).closest('button')) play()
        else return
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      <nav aria-label="投射物动作列表" className="shot-action-list">
        <div className="custom-scroll" ref={tabs}>
          {ids.map((k, i) => (
            <button
              type="button"
              key={k}
              data-action-id={k}
              title={k}
              aria-pressed={k === id}
              onClick={() => choose(k)}
            >
              {def.startAction === k ? <Flag size={13} /> : <span>{String(i + 1).padStart(2, '0')}</span>}
              <b>{actions[k].name}</b>
              <small>{actions[k].duration}f</small>
            </button>
          ))}
        </div>
        <button className="secondary" onClick={() => duplicate(false)} disabled={ids.length >= 32}>
          <Plus size={14} />
          新增动作
        </button>
        <Tool label="撤销动作修改" icon={Undo2} disabled={!prev.current.length} onClick={() => undo()} />
        <Tool
          label="重做动作修改"
          icon={Redo2}
          disabled={!future.current.length}
          onClick={() => undo(true)}
        />
      </nav>
      <div className="shot-action-body">
        <div className="shot-action-left custom-scroll">
          <div className="shot-simulation">
            <ShotPlayer
              def={def}
              player={{ ...player, clock: { ...clock, seek: (f) => play(f), toggle: () => play() } }}
            />
            <div className="shot-tests">
              <h4>预览场景</h4>
              {(
                [
                  ['still', '固定目标'],
                  ['moving', '双方移动'],
                  ['empty', '无目标'],
                ] as const
              ).map(([value, name]) => (
                <button
                  key={value}
                  aria-pressed={test === value}
                  onClick={() => {
                    setTest(value)
                    play(0)
                  }}
                >
                  {name}
                </button>
              ))}
              <small>
                {test === 'empty'
                  ? '验证失锁分支'
                  : test === 'moving'
                    ? '目标横移，角色后撤'
                    : '目标正前方 6 m，纵深 −1 m'}
              </small>
            </div>
          </div>
          <div className="shot-lane-title" onPointerDownCapture={freeze}>
            <strong>{act.name}</strong>
            <code>
              F{frame} / {act.duration - 1}
            </code>
            <span className="spacer" />
            <small className={!hasFrame ? 'out-of-range' : ''}>
              {note ||
                (hasFrame
                  ? stageLabel
                  : !actual.length
                    ? '该场景未进入此动作'
                    : stageLabel + ' · 此帧已跳转')}
            </small>
          </div>
          <div className="shot-editor-timeline" onPointerDownCapture={freeze}>
            <Timeline
              title="投射物动作时间轴"
              durationLabel="投射物动作总帧数"
              resizeTail
              key={id}
              items={items}
              duration={act.duration}
              frame={frame}
              selection={active}
              onSelect={(keys) => {
                select(keys)
                show(undefined)
                message('')
              }}
              onSeek={(f) => seek(id, f)}
              onChange={(patches) =>
                safe(() => {
                  const steps = { ...act.steps }
                  for (const { id, start, endExclusive } of patches)
                    steps[id] = { ...steps[id], start, endExclusive }
                  changeAct({ steps })
                })
              }
              onToggle={mute}
              onCopy={copy}
              onPaste={paste}
              onDelete={discard}
              onDuration={duration}
              onAdd={(_, f) => {
                freeze()
                show(f ?? frame)
                fail('')
              }}
            />
            {adding !== undefined && (
              <div className="shot-commands">
                <div className="spread">
                  <strong>添加事件 · F{adding}</strong>
                  <Tool label="收起命令" icon={X} onClick={() => show(undefined)} />
                </div>
                {PROJECTILE_OPS.map((op) => (
                  <button key={op} data-op={op} title={PROJECTILE_CATALOG[op].hint} onClick={() => add(op)}>
                    <i style={{ background: PROJECTILE_CATALOG[op].color }} />
                    {PROJECTILE_CATALOG[op].name}
                    <code>{op}</code>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="shot-triggers" onPointerDownCapture={freeze}>
            <span>事件触发</span>
            {transient.map(([k, s]) => (
              <button
                key={k}
                title={k}
                data-trigger={k}
                aria-pressed={active.includes(k)}
                data-muted={!!s.disabled}
                onClick={() => {
                  show(undefined)
                  select([k])
                }}
              >
                {events[s.on!]}
                <CornerDownRight size={12} />
                {caption(s)}
              </button>
            ))}
            {!transient.length && <small>命中、失锁、抵达或到期时执行</small>}
            {!transient.some(([, s]) => s.op === 'HitEvent') && (
              <button className="text-link" onClick={() => add('HitEvent')}>
                <Plus size={13} />
                命中事件
              </button>
            )}
          </div>
        </div>
        <section className="shot-action-side custom-scroll" onPointerDownCapture={freeze}>
          <div className="spread">
            <h4>{step ? '命令参数' : '动作设置'}</h4>
            {step ? (
              <button className="text-link" onClick={() => select([])}>
                返回动作设置
              </button>
            ) : (
              <div className="wrap">
                <Tool
                  label="复制动作"
                  icon={Copy}
                  disabled={ids.length >= 32}
                  onClick={() => duplicate(true)}
                />
                <Tool label="删除动作" icon={Trash2} disabled={ids.length < 2} onClick={erase} />
              </div>
            )}
          </div>
          {step && key ? (
            <div key={id + '-' + key}>
              <div className="shot-command-title">
                <span>{PROJECTILE_CATALOG[step.op].name}</span>
                <code>{step.op}</code>
                <span className="spacer" />
                <Tool label="删除命令" icon={Trash2} onClick={discard} />
              </div>
              <Row title="命令 ID">
                <TextBox mono name="命令 ID" value={key} onChange={renameStep} />
              </Row>
              <Row title="命令名称">
                <TextBox
                  name="命令名称"
                  value={step.label ?? ''}
                  placeholder={caption(step)}
                  onChange={(label) => setStep({ label: label || undefined })}
                />
              </Row>
              {(step.op === 'PlayCue' || step.op === 'EmitSignal') && (
                <Row title="执行时机">
                  <Choice
                    name="执行时机"
                    value={step.on ?? ''}
                    options={[
                      ['', '指定帧'],
                      ...PROJECTILE_EVENTS.map((k) => [k, events[k] + '时'] as const),
                    ]}
                    onChange={(v) =>
                      setStep({ on: (v || undefined) as ProjectileStep['on'], start: v ? undefined : frame })
                    }
                  />
                </Row>
              )}
              {step.start !== undefined && (
                <Row title="开始帧">
                  <NumberBox
                    name="命令开始帧"
                    min={0}
                    max={(step.endExclusive ?? act.duration) - 1}
                    value={step.start}
                    onChange={(start) => setStep({ start })}
                  />
                </Row>
              )}
              {step.endExclusive !== undefined && (
                <Row title="结束帧（含）">
                  <NumberBox
                    name="命令结束帧"
                    min={step.start!}
                    max={act.duration - 1}
                    value={step.endExclusive - 1}
                    onChange={(last) => setStep({ endExclusive: last + 1 })}
                  />
                </Row>
              )}
              <Fields
                skill={skill}
                data={{ ...step, element: step.element ?? def.element ?? skill.element }}
                fields={PROJECTILE_CATALOG[step.op].fields.filter((f) => {
                  if (step.op !== 'MoveProjectile') return true
                  if (f.key === 'contact') return step.mode !== 'return'
                  if (f.key === 'speed') return step.mode !== 'hover'
                  if (f.key === 'degreesPerSecond') return step.mode === 'track' || step.mode === 'return'
                  return true
                })}
                onChange={(k, value) => setStep({ [k]: value })}
              />
              <p className="note">{PROJECTILE_CATALOG[step.op].hint}</p>
              <div className="spread">
                <button className="text-link" onClick={() => mute([key])}>
                  {step.disabled ? '启用命令' : '停用命令'}
                </button>
                <button className="text-link" onClick={copy}>
                  复制命令
                </button>
              </div>
            </div>
          ) : (
            <>
              <Row title="起始动作">
                <Choice
                  name="起始动作"
                  value={def.startAction!}
                  options={options}
                  onChange={(startAction) => safe(() => change({ startAction }))}
                />
              </Row>
              <Row title="动作 ID">
                <TextBox mono name="动作 ID" value={id} onChange={rename} />
              </Row>
              <Row title="动作名称">
                <TextBox
                  name="动作名称"
                  value={act.name}
                  onChange={(name) => safe(() => changeAct({ name }))}
                />
              </Row>
              <Row title="动作时长">
                <NumberBox
                  name="动作时长"
                  min={1}
                  max={1800}
                  unit="帧"
                  value={act.duration}
                  onChange={duration}
                />
              </Row>
              <h4>动作跳转</h4>
              {(['next', 'onHit', 'onLost', 'onArrive'] as const).map((k) => (
                <Row key={k} title={exits[k]}>
                  <Choice
                    name={exits[k]}
                    value={act[k] ?? ''}
                    options={startOptions}
                    onChange={(v) => safe(() => changeAct({ [k]: v || undefined }))}
                  />
                </Row>
              ))}
              <p className="note">
                每段从 F0 开始。命中、失锁或抵达可提前离开，下一帧进入新动作。总寿命 {def.lifetime} 帧。
              </p>
            </>
          )}
          {Object.values(act.steps).some((s) => s.mode === 'track' && !s.disabled) &&
            !Object.values(actions).some((a) =>
              Object.values(a.steps).some((s) => s.op === 'FindTarget' && !s.disabled),
            ) && (
              <p className="catalog-warning">
                当前投射物没有锁定命令。请先用「添加事件 → 锁定敌人」指定目标，否则追踪会走失锁分支。
              </p>
            )}
          {def.contact === false && <p className="catalog-warning">接触总开关已关闭。请在基础设置中开启。</p>}
          {Object.values(act.steps).some((s) => s.on === 'hit' && !s.disabled) &&
            !Object.values(act.steps).some((s) => s.contact && !s.disabled) && (
              <p className="catalog-warning">本动作没有开启接触的飞行区间，命中事件不会执行。</p>
            )}
        </section>
      </div>
    </div>
  )
}
