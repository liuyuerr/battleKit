import { useEffect, useRef, useState } from 'react'
import {
  Plus,
  Trash2,
  ArrowRight,
  CornerUpLeft,
  Link2,
  Copy,
  ChevronRight,
  X,
  CircleDot,
  BookOpenText,
  MousePointer2,
  Send,
  Crosshair,
  PenLine,
  Zap,
  Play,
} from 'lucide-react'
import type { Desk } from './useDesk'
import {
  Choice,
  Fields,
  LinkRow,
  NumberBox,
  Row,
  Section,
  Switch,
  TextBox,
  Tool,
  trackIcon,
  trackStyle,
} from './widgets'
import {
  CATALOG,
  PROJECTILE_FIELDS,
  ELEMENT_LABELS,
  INPUT_LABELS,
  isExtension,
  isId,
} from '../../packages/schema/catalog'
import {
  ICONS,
  JOBS,
  JOB_NAMES,
  isHitEvent,
  type InputKey,
  type Step,
  type Skill,
} from '../../packages/schema/model'
import { asset } from '../../packages/renderer/assets'
import { hasSprite } from '../../packages/renderer/sprites'
import { signals, stepSignals } from '../../packages/compiler'
import { changeMotion } from './authorActions'
import { ProjectileClock } from './ProjectileClock'
import { projectileOwner } from './projectileTimeline'
import { rename, nameOf, unique, outcome, signalText, type Resource } from './doc'
import {
  bindProjectile,
  renamePoint,
  renameTargetList,
  renameProjectile,
  resourceRefs,
  timedTarget,
} from './commands'
import { isRange, lastSelection } from './collision'
import { trialBuff } from './rehearse'
import { editBuff, linked as isLinked, privateFields, publicFields, references, setReference } from './buffs'

export function Inspector({ d }: { d: Desk }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = 0
    if (d.inspect === 'resources' && d.resource?.focus)
      ref.current?.querySelector('.field-' + d.resource.focus)?.scrollIntoView({ block: 'center' })
  }, [d.inspect, d.selection[0], d.documentSession, d.resource])
  return (
    <aside className={'right-column pane ' + (d.overlay === 'inspector' ? 'drawer' : '')}>
      <div className="tabs side-tabs">
        <button aria-pressed={d.inspect === 'step'} onClick={() => d.setInspect('step')}>
          事件属性
        </button>
        <button aria-pressed={d.inspect === 'skill'} onClick={() => d.setInspect('skill')}>
          技能设置
        </button>
        <button aria-pressed={d.inspect === 'resources'} onClick={() => d.setInspect('resources')}>
          资源
        </button>
        <Tool label="关闭属性" icon={X} className="only-drawer" onClick={() => d.setOverlay(null)} />
      </div>
      <div className="inspector-scroll custom-scroll" ref={ref}>
        {d.inspect === 'step' ? (
          d.command ? (
            <StepEditor
              key={d.documentSession + ':' + d.selection[0]}
              d={d}
              s={d.command}
              id={d.selection[0]}
            />
          ) : (
            <StepList d={d} />
          )
        ) : d.inspect === 'skill' ? (
          <SkillEditor d={d} />
        ) : (
          <Resources d={d} />
        )}
      </div>
    </aside>
  )
}
function StepList({ d }: { d: Desk }) {
  return (
    <Section title="全部事件" extra={<Tool label="添加新事件" icon={Plus} onClick={() => d.add()} />}>
      {!Object.keys(d.skill.steps).length && (
        <div className="empty">
          <MousePointer2 />
          <p>从角色动作或攻击判定开始</p>
          <button className="primary" onClick={() => d.add()}>
            <Plus size={15} />
            添加事件
          </button>
        </div>
      )}
      {Object.entries(d.skill.steps).map(([k, s]) => (
        <LinkRow key={k} step={s} id={k} onClick={() => d.jump(k)} />
      ))}
    </Section>
  )
}
function FlightReadout({ d, id, step }: { d: Desk; id: string; step: Step }) {
  const key = step.projectile!
  const def = d.skill.projectiles![key]
  const sample = d.rehearsal.ranges.get(id)
  const shot = sample?.shots[0],
    path = shot?.path
  const mode = PROJECTILE_FIELDS.find((field) => field.key === 'motion')!.options!.find(
    ([v]) => v === def.motion,
  )?.[1]
  const go = (tick: number, top = false) => {
    d.configure({ boxes: true, shots: true, ...(top ? { top: true } : {}) })
    d.setOverlay(null)
    d.seek(tick)
  }
  const fmt = (value: number) => Number(value.toFixed(2))
  const dist = path ? Math.hypot(path.to.x - path.from.x, path.to.z - path.from.z) : 0
  return (
    <div className="flight-check">
      <div className="spread">
        <span title={def.name}>
          {mode} · {def.lifetime} 帧
        </span>
        <button
          type="button"
          className="text-link"
          onClick={() => d.seeResource({ type: 'projectiles', id: key })}
        >
          <PenLine size={12} />
          编辑投射物定义
        </button>
      </div>
      <div className="spread">
        <button
          type="button"
          className="text-link"
          onClick={() => d.open({ kind: 'projectiles', replace: id, id: key })}
        >
          从投射物库选择
        </button>
        {d.shotLinks[d.skill.id]?.includes(key) && (
          <small title="编辑本技能内的定义后将不再跟随库更新">已链接 · 本地修改会独立</small>
        )}
      </div>
      {sample && shot && path ? (
        <>
          <button className="path-point" onClick={() => go(shot.start!)} title="定位第一枚投射物的生成帧">
            <strong>起点 F{shot.start}</strong>
            <span>
              X {fmt(path.from.x)}　Y {fmt(path.from.y)}　Z {fmt(path.from.z)}
            </span>
          </button>
          <button className="path-point end" onClick={() => go(sample.tick)} title="定位落地帧">
            <strong>落点 F{sample.tick}</strong>
            <span>
              X {fmt(path.to.x)}　Y 0　Z {fmt(path.to.z)}
            </span>
          </button>
          <div className="spread">
            <span>
              {def.motion === 'fall'
                ? '俯角 ' + fmt((Math.atan2(path.from.y, dist) * 180) / Math.PI) + '°'
                : '抛物线'}{' '}
              · 水平 {fmt(dist)} m
            </span>
            <button type="button" className="text-link" onClick={() => go(shot.start!, true)}>
              顶视调整
            </button>
          </div>
          {path.auto && (
            <div className="flight-hint">
              起点和落点当前一起平移。先分离，再调起点。
              <div className="spread">
                <button
                  type="button"
                  className="text-link"
                  title="保留原点和当前水平偏移，后续调整发射偏移不会改变落点"
                  onClick={() =>
                    d.patchStep(id, {
                      endAnchor: 'origin',
                      endForward: step.forward ?? 0,
                      endOffsetZ: step.offsetZ ?? 0,
                    })
                  }
                >
                  保留当前落点
                </button>
                {!!(step.forward || step.offsetZ) && (
                  <button
                    type="button"
                    className="text-link"
                    title="忽略发射偏移，落在所选坐标原点"
                    onClick={() => d.patchStep(id, { endAnchor: 'origin', endForward: 0, endOffsetZ: 0 })}
                  >
                    改为落向原点
                  </button>
                )}
              </div>
            </div>
          )}
          {path.landingStep && (
            <button className="text-link" onClick={() => d.jump(path.landingStep!)}>
              <Crosshair size={12} /> 编辑共享落点 · {step.endPoint ?? 'aim'}
            </button>
          )}
        </>
      ) : (
        (def.motion === 'fall' || (def.motion === 'arc' && step.endAnchor && step.endAnchor !== 'auto')) && (
          <small className="note">这次预演没有落地记录。请检查原点、触发条件或是否被打断。</small>
        )
      )}
    </div>
  )
}
function TargetReadout({ d, id, step }: { d: Desk; id: string; step: Step }) {
  const searching = step.op === 'FindTarget'
  const list = step.list ?? 'targets'
  const event = lastSelection(d.world, id)
  const ids = event?.targets
  const tick = event?.t ?? d.rehearsal.first.get(id)
  const max = step.maxTargets ?? 100
  const related = Object.entries(d.skill.steps).filter(
    ([, s]) => s.op === (searching ? 'TargetOperation' : 'FindTarget') && (s.list ?? 'targets') === list,
  )
  const format = (target: number) =>
    target >= 100 ? '敌' + (target - 99) : target === 1 ? '主角' : '友' + target
  return (
    <div className="target-check" aria-label="目标列表详情">
      <div className="spread">
        <strong>
          {searching ? '选取顺序' : '遍历顺序'}
          {ids && ' · ' + ids.length + ' 人'}
        </strong>
        {tick !== undefined && (
          <button className="text-link" onClick={() => d.seek(tick)}>
            查看 F{tick}
          </button>
        )}
      </div>
      {!ids ? (
        <span>当前帧尚未执行</span>
      ) : !ids.length ? (
        <span>空列表 · empty</span>
      ) : (
        <div className="target-order">
          {ids.map((target, i) => (
            <span
              key={target}
              className={i >= max ? 'rest' : ''}
              title={i >= max ? '其余目标 · rest' : '逐个目标 · each'}
            >
              {format(target)} <code>#{target}</code>
            </span>
          ))}
        </div>
      )}
      {!searching && ids && ids.length > max && (
        <span>
          前 {max} 人触发 each，余下 {ids.length - max} 人触发 rest
        </span>
      )}
      {related.map(([key, other]) => (
        <button className="text-link" key={key} onClick={() => d.jump(key)}>
          <Link2 size={12} />
          {searching ? '读取' : '写入'} · {nameOf(other)}
        </button>
      ))}
    </div>
  )
}

function Listener({ d, id, signal, options }: { d: Desk; id: string; signal: string; options: string[] }) {
  const [search, setSearch] = useState('')
  const panel = useRef<HTMLDetailsElement>(null)
  const link = (on: string) => {
    if (d.patchStep(id, { on })) {
      if (panel.current) panel.current.open = false
      setSearch('')
    }
  }
  const filtered = options.filter((k) =>
    (k + ' ' + signalText(d.skill, k)).toLowerCase().includes(search.trim().toLowerCase()),
  )
  return (
    <>
      <Row title="监听事件">
        <TextBox name="监听事件" max={100} mono value={signal} onChange={link} />
      </Row>
      <details ref={panel} className="listener-list">
        <summary title="查看并搜索当前技能的事件">{signalText(d.skill, signal)}</summary>
        <input
          type="search"
          className="text-box"
          aria-label="筛选监听事件"
          placeholder="输入名称或事件 ID"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="custom-scroll">
          {filtered.map((k) => (
            <button key={k} aria-pressed={signal === k} onClick={() => link(k)}>
              <span>{signalText(d.skill, k)}</span>
              <code>{k}</code>
            </button>
          ))}
          {!filtered.length && <small className="note">未匹配到事件。可在投射物时间轴新增命名时间点。</small>}
        </div>
      </details>
    </>
  )
}
function TriggerTimes({ d, id }: { d: Desk; id: string }) {
  const { triggers, incomplete, limited } = d.rehearsal
  const points = triggers.get(id) ?? []
  const partial = incomplete || limited.has(id)
  if (d.skill.steps[id].disabled) return <small className="note">已禁用，本次预演不执行。</small>
  if (!points.length)
    return (
      <small className="note">
        {partial ? '预演未完成，触发帧未知。' : '本次预演未触发，虚线标记不代表执行帧。'}
      </small>
    )
  return (
    <div className="trigger-times custom-scroll" role="group" aria-label="预演触发帧">
      <span>触发帧</span>
      {points.map(({ worldFrame, count }) => (
        <button
          type="button"
          key={worldFrame}
          title={'定位世界帧 ' + worldFrame + (count > 1 ? ' · 同帧触发 ' + count + ' 次' : '')}
          aria-pressed={d.frame === worldFrame}
          onClick={() => d.seek(worldFrame)}
        >
          W{worldFrame}
        </button>
      ))}
      {partial && <span>仅显示部分记录</span>}
    </div>
  )
}
function HitStopReadout({ d, id, step }: { d: Desk; id: string; step: Step }) {
  const { clock, frames, triggers, incomplete } = d.rehearsal
  const points = triggers.get(id) ?? []
  let event = points[0]
  for (const point of points) {
    if (point.worldFrame > d.frame) break
    event = point
  }
  // Measure the uninterrupted hold in the actual run. Overlaps may extend it and interrupts can cut it short.
  const hold = event && (clock.holdAt(event.worldFrame + 1) ?? clock.holdAt(event.worldFrame))
  const ticks = step.ticks ?? 3
  const end = hold && hold.world + hold.ticks
  const resume = end !== undefined ? frames.indexOf(end + 1) : -1
  const jump = (frame: number, label: string) => (
    <button type="button" aria-pressed={d.frame === frame} onClick={() => d.seek(frame)}>
      {label} W{frame}
    </button>
  )
  return (
    <>
      <small className="note">
        原速 {ticks} 帧约 {Math.round((ticks * 1000) / 60)} 毫秒。慢看时临时隐藏震屏、特效和判定。
      </small>
      {hold && end !== undefined ? (
        <>
          <small className="note">
            实测 F{hold.action} 停留 {hold.ticks} 帧{resume >= 0 ? '，随后进入 F' + resume : ''}。
          </small>
          <div className="trigger-times" role="group" aria-label="顿帧逐帧核对">
            {jump(hold.world + 1, '停住')}
            {hold.ticks > 1 && jump(end, '末帧')}
            {resume >= 0 && jump(end + 1, '恢复')}
            <button
              type="button"
              aria-pressed={d.reviewing}
              title="只慢放这次停顿前后的动作，结束时恢复显示和播放速度"
              onClick={() => (d.reviewing ? d.setPlaying(false) : d.reviewHitStop(hold.world, end))}
            >
              {d.reviewing ? '停止慢看' : '0.25× 慢看'}
            </button>
          </div>
        </>
      ) : event || !step.on ? (
        <small className="note">{incomplete ? '预演未完成。' : '本次预演未观察到动作停留。'}</small>
      ) : null}
    </>
  )
}
function StepEditor({ d, id, s }: { d: Desk; id: string; s: Step }) {
  const def = CATALOG[s.op],
    Icon = trackIcon(def.track)
  const update = (patch: Partial<Step>, group = '') => d.patchStep(id, patch, group)
  const events = signals(d.skill).filter((k) => !k.startsWith(id + '.'))
  const emitted = stepSignals(d.skill, s)
  const projectile = projectileOwner(d.skill, id)
  const direct = s.on?.split('.')[0]
  const [trigger, setTrigger] = useState(
    emitted.includes('each')
      ? 'each'
      : emitted.includes('hit')
        ? 'hit'
        : emitted.includes('applied')
          ? 'applied'
          : emitted[0],
  )
  const selected = trigger && emitted.includes(trigger) ? trigger : emitted[0]
  const first = Object.keys(d.skill.steps).length > 0 && d.selection.length > 1
  const refs = [...resourceRefs(s, 'buff'), ...resourceRefs(s, 'projectile')]
  const buffRef = refs.find((r) => r.type === 'buffs')?.id
  const privateRef = buffRef && d.skill.buffs?.[buffRef] && !isLinked(d.skill, buffRef)
  const range = ['HitWindow', 'AreaQuery', 'FindTarget'].includes(s.op)
  const linked = Object.entries(d.skill.steps).filter(([, v]) => v.on?.startsWith(id + '.'))
  const start = s.start ?? 0
  return (
    <>
      {first && <div className="hint-strip">已选择 {d.selection.length} 个事件，下面编辑第一项</div>}
      <div className="step-title" style={trackStyle(def.color)}>
        <div className="op-icon">
          <Icon size={20} strokeWidth={1.8} />
        </div>
        <div className="op-label">
          <TextBox
            name="事件名称"
            value={nameOf(s)}
            onChange={(label) => update({ label: label || undefined })}
          />
          <small>{s.op}</small>
        </div>
        <Tool icon={Copy} label="复制所选事件" onClick={() => d.copy()} />
        <Tool icon={Trash2} className="danger-hover" label="删除所选事件" onClick={() => d.remove()} />
      </div>

      {projectile && (
        <div className="return-projectile">
          <button
            className="text-link"
            onClick={() => d.jump(projectile)}
            title={nameOf(d.skill.steps[projectile])}
          >
            <CornerUpLeft size={14} />
            返回投射物
          </button>
          {direct && direct !== projectile ? (
            <button className="parent-step" title={direct} onClick={() => d.jump(direct)}>
              上级 · {nameOf(d.skill.steps[direct])}
            </button>
          ) : (
            <small>{nameOf(d.skill.steps[projectile])}</small>
          )}
        </div>
      )}
      <Section
        title={s.on ? '事件触发' : '执行时机'}
        extra={
          <span className="enabled">
            {s.disabled ? '已禁用' : '已启用'}
            <Switch
              checked={!s.disabled}
              label="启用事件"
              onChange={(yes) => update({ disabled: yes ? undefined : true })}
            />
          </span>
        }
      >
        {s.on ? (
          <>
            <Listener d={d} id={id} signal={s.on} options={events} />
            <TriggerTimes d={d} id={id} />
          </>
        ) : s.endExclusive !== undefined ? (
          <div className="two">
            <label>
              <span>开始帧</span>
              <NumberBox
                name="事件开始帧"
                value={start}
                min={0}
                max={s.endExclusive - 1}
                onChange={(x) => update({ start: x }, 'start')}
                unit="帧"
              />
            </label>
            <label>
              <span title="区间左闭右开，结束帧不执行">
                结束帧 <small>不含</small>
              </span>
              <NumberBox
                name="事件结束帧"
                value={s.endExclusive}
                min={start + 1}
                max={d.skill.duration}
                onChange={(x) => update({ endExclusive: x }, 'end')}
                unit="帧"
              />
            </label>
          </div>
        ) : (
          <Row title="执行帧">
            <NumberBox
              name="执行帧"
              value={start}
              min={0}
              max={d.skill.duration - 1}
              unit="帧"
              onChange={(x) => update({ start: x }, 'start')}
            />
          </Row>
        )}
        {!projectile && s.on && d.skill.steps[s.on.split('.')[0]] && (
          <button className="text-link" onClick={() => d.jump(s.on!.split('.')[0])}>
            <Link2 size={13} />
            查看触发源 <ChevronRight size={13} />
          </button>
        )}
        {(s.when || s.repeat) && (
          <div className="info-msg">
            {s.when ? '条件　' + s.when : ''}
            {s.repeat ? '重复 ' + s.repeat + ' 次，间隔 ' + s.every + ' 帧' : ''}
          </div>
        )}
      </Section>
      {s.op === 'SpawnProjectile' && <ProjectileClock d={d} launcher={id} key={s.projectile} />}
      <Section
        title={s.op === 'FindTarget' ? '查找目标' : range ? '判定区域' : def.name}
        extra={
          s.op === 'CameraShake' ? (
            <button
              className="text-link"
              title={
                d.motion
                  ? '暂停战斗，仅用当前参数预览一次镜头，保持当前帧'
                  : '开启编辑器的震屏与推近，立即预览一次'
              }
              onClick={() => d.auditionShake(id)}
            >
              <Play size={13} />
              {d.motion ? '试震' : '开启并试震'}
            </button>
          ) : isRange(s.op) ? (
            <button className="text-link" onClick={() => d.locateRange(id)}>
              <Crosshair size={13} />
              定位
            </button>
          ) : null
        }
      >
        {s.op === 'HitStop' && !s.disabled && <HitStopReadout d={d} id={id} step={s} />}
        {s.op === 'CameraShake' && (
          <small className="note">
            {!d.motion ? (
              <>
                编辑器已关闭震屏，试玩也会沿用。
                <button className="text-link" onClick={() => d.setMotion(true)}>
                  开启震屏与推近
                </button>
              </>
            ) : d.display.top ? (
              '顶视图固定镜头，试震时切换到游戏视角。'
            ) : s.strength === 0 && !s.punch ? (
              '震动强度和推近比例均为 0，镜头保持静止。'
            ) : s.disabled ? (
              '此事件已停用，试震只预览当前参数。'
            ) : !d.rehearsal.cues.has(id) ? (
              '本次预演未记录到此震屏。试震可单独检查参数。'
            ) : s.strength === 0 ? (
              '震动强度为 0，仅推近镜头。'
            ) : (
              '调整强度、方向、推近或时长后，自动在当前帧试震。'
            )}
          </small>
        )}
        {(s.op === 'FindTarget' || s.op === 'TargetOperation') && <TargetReadout d={d} id={id} step={s} />}
        {s.op === 'SpawnProjectile' && <FlightReadout d={d} id={id} step={s} />}
        <Fields
          skill={d.skill}
          data={s}
          fields={def.fields}
          onChange={(key, value) => {
            if (
              typeof value === 'string' &&
              value &&
              !isExtension(s.op) &&
              def.fields.some((f) => f.type === 'buff' && f.key === key) &&
              !Object.hasOwn(d.skill.buffs ?? {}, value)
            ) {
              if (!isId(value)) {
                d.notify('状态 ID 请用小写字母开头，可含数字和下划线', 'error')
                return false
              }
              const shared = Object.hasOwn(d.buffLibrary, value)
              if (!shared && s.op !== 'AddBuff') {
                d.notify('未找到状态 ' + value + '，请先在资源页定义或引用公共 Buff', 'error')
                return false
              }
              const ok = d.edit((doc) => {
                ;(doc.buffs ??= {})[value] = shared
                  ? { ...d.buffLibrary[value] }
                  : { name: value, kind: 'mark', duration: 90, maxStacks: 1 }
                doc.steps[id][key] = value
              })
              if (ok)
                d.notify(
                  shared ? '已引用公共状态 ' + value : '已创建私有印记 ' + value + '，请在资源页配置',
                  'success',
                )
              return ok
            }
            if (s.op === 'FindTarget' && key === 'list')
              return d.edit((skill) =>
                renameTargetList(skill, id, typeof value === 'string' ? value : 'targets'),
              )
            if (s.op === 'CapturePoint' && key === 'slot')
              return d.edit((skill) => renamePoint(skill, id, typeof value === 'string' ? value : 'aim'))
            if (
              typeof value === 'string' &&
              value &&
              def.fields.some((f) => f.key === key && f.type === 'projectile')
            ) {
              let message = ''
              const ok = d.edit((skill) => {
                message = bindProjectile(skill, id, key, value, d.list, d.prototypes)
              })
              if (ok && message) d.notify(message, 'success')
              return ok
            }
            return update(
              isHitEvent(s.op) && key === 'metric' && value === 'none'
                ? { metric: 'none', perUnit: undefined }
                : { [key]: value },
              key,
            )
          }}
        />
        {def.fields.some((f) => f.type === 'buff') && (
          <button className="text-link" onClick={() => d.openBuffs(buffRef)}>
            <BookOpenText size={14} /> {privateRef ? '查看技能专属状态' : '引用公共 Buff'}
          </button>
        )}
        {s.op !== 'SpawnProjectile' &&
          refs.map((ref) => (
            <button className="text-link" key={ref.key} onClick={() => d.seeResource(ref)}>
              <PenLine size={13} />
              编辑{ref.type === 'buffs' ? '状态' : '投射物'}定义{refs.length > 1 ? ' · ' + ref.id : ''}
              <ChevronRight size={13} />
            </button>
          ))}
        {range && (
          <small className="note">
            按 T 切换顶视图。拖动方块改尺寸，菱形改夹角，橙点改偏移。紫色虚线只作参考。
          </small>
        )}
        {s.op === 'SpawnProjectile' ? (
          <small className="note">
            先匹配技能内定义，再匹配独立投射物库。全新 ID 会复制当前定义，可单独编辑。
            {['fall', 'arc'].includes(d.skill.projectiles![s.projectile!].motion)
              ? '指定落点后，顶视图可拖蓝点调起点、拖橙点调落点。'
              : ''}
          </small>
        ) : (
          (!range || s.op === 'FindTarget') && <small className="note">{def.hint}</small>
        )}
        {(s.anchor === 'object' || s.endAnchor === 'object') && (
          <small className="note">
            演武场主角为 1，敌人从 100 开始。用 shot:发射事件ID 可引用同一次施法中该事件最新的存活弹体。
          </small>
        )}
        {(s.op === 'SpawnProjectile' || s.op === 'CapturePoint') &&
          s.anchor !== 'point' &&
          s.anchor !== 'world' && (
            <small className="note">
              参考挂点可填 head、chest、hand 或 feet。高度使用米，碰撞按 XZ 计算。
            </small>
          )}
      </Section>
      <Section
        title={'关联事件' + (linked.length ? '  ' + linked.length : '')}
        extra={
          <Tool
            icon={Plus}
            label="添加下游事件"
            onClick={() => d.add(undefined, d.frame, id + '.' + selected)}
          />
        }
      >
        {linked.map(([k, a]) => (
          <div key={k} className="trigger-link">
            <span>{outcome(d.skill, s, a.on!.split('.')[1])}</span>
            <LinkRow step={a} id={k} onClick={() => d.jump(k)} />
          </div>
        ))}
        <div className="inline-choose">
          <Choice
            name="新增事件的触发点"
            options={emitted.map((k) => {
              const label = outcome(d.skill, s, k)
              return [k, isExtension(s.op) && label !== k ? label + ' · ' + k : label]
            })}
            value={selected}
            onChange={setTrigger}
          />
          <button
            className="secondary compact"
            onClick={() => d.add(undefined, d.frame, id + '.' + selected)}
          >
            <Plus size={14} />
            关联事件
          </button>
        </div>
      </Section>
      <Section title="高级设置" fold open={!!(s.when || s.repeat)}>
        <Row title="事件 ID">
          <TextBox
            name="事件 ID"
            value={id}
            mono
            onChange={(k) => {
              if (d.edit((draft) => rename(draft, id, k))) d.select([k])
            }}
          />
        </Row>
        {def.triggerable && (
          <Row title="触发方式">
            <Choice
              name="触发方式"
              options={[
                ['time', '定时执行'],
                ['event', '监听信号'],
              ]}
              value={s.on ? 'event' : 'time'}
              onChange={(k) => {
                if (k === 'time')
                  update({
                    on: undefined,
                    start: Math.min(d.frame, d.skill.duration - 1),
                    ...timedTarget(s),
                  })
                else
                  update({
                    start: undefined,
                    on: events.find((e) => e.endsWith('.hit')) ?? events[0],
                    repeat: undefined,
                    every: undefined,
                  })
              }}
            />
          </Row>
        )}
        {def.triggerable && !s.on && (
          <>
            <Row title="执行次数">
              <NumberBox
                name="执行次数"
                value={s.repeat ?? 1}
                min={1}
                max={64}
                onChange={(repeat) =>
                  update({
                    repeat: repeat > 1 ? repeat : undefined,
                    every: repeat > 1 ? (s.every ?? 1) : undefined,
                  })
                }
              />
            </Row>
            {(s.repeat ?? 1) > 1 && (
              <Row title="重复间隔">
                <NumberBox
                  name="重复间隔"
                  min={1}
                  max={d.skill.duration}
                  value={s.every ?? 1}
                  unit="帧"
                  onChange={(every) => update({ every })}
                />
              </Row>
            )}
          </>
        )}
        <Row title="执行顺序">
          <NumberBox
            name="执行顺序"
            min={-999}
            max={999}
            value={s.order ?? 0}
            onChange={(order) => update({ order })}
          />
        </Row>
        <Row title="生效条件">
          <TextBox
            name="生效条件"
            value={s.when ?? ''}
            max={512}
            placeholder="始终执行"
            mono
            onChange={(v) => update({ when: v || undefined })}
          />
        </Row>
        <small className="note">
          可组合事件、状态和计数，如 target:burn &amp;&amp; (!self:slow || var:combo&gt;=2)。 先判断 !，再判断
          &amp;&amp;、||。同帧先检查连段入口，再按顺序和 ID 执行。
        </small>
      </Section>
    </>
  )
}
function SkillEditor({ d }: { d: Desk }) {
  const s = d.skill
  const patch = (p: Partial<Skill>) => d.edit((t) => Object.assign(t, p))
  const demo = (p: Partial<Skill['demo']>) => patch({ demo: { ...s.demo, ...p } })
  const inputs = s.demo?.inputs ?? []
  return (
    <>
      <Section
        title="基础信息"
        extra={
          d.builtin ? (
            <button className="text-link" onClick={() => d.copyDoc(s, true)}>
              复制编辑
            </button>
          ) : null
        }
      >
        <Row title="技能名称">
          <TextBox name="技能名称" value={s.name} onChange={(name) => patch({ name })} />
        </Row>
        <Row title="技能 ID">
          <TextBox name="技能 ID" mono value={s.id} onChange={(id) => patch({ id })} />
        </Row>
        <Row title="角色" hint="选择演示角色及武器。通用技能沿用当前角色。">
          <Choice
            name="角色"
            options={[['', '通用'], ...JOBS.map((job) => [job, JOB_NAMES[job]] as const)]}
            value={s.job ?? ''}
            onChange={(job) => patch({ job: (job || undefined) as Skill['job'] })}
          />
        </Row>
        <Row title="职业奥义" hint="标识大招，伤害、冷却和施法规则仍由技能配置决定。">
          <Switch
            label="职业奥义"
            checked={!!s.ultimate}
            onChange={(enabled) => patch({ ultimate: enabled || undefined })}
          />
        </Row>
        <Row title="施法提示" hint="控制演武场图标和进度提示。按住、松开和提前收招仍由输入窗口和跳转控制。">
          <Choice
            name="施法提示"
            options={[
              ['', '自动识别'],
              ['charge', '蓄力'],
              ['channel', '持续施法'],
            ]}
            value={s.castMode ?? ''}
            onChange={(mode) => patch({ castMode: (mode || undefined) as Skill['castMode'] })}
          />
        </Row>
        <Row title="动作类型" hint="沉默仅限制技能，定身限制闪避及自身位移。">
          <Choice
            name="动作类型"
            options={[
              ['skill', '技能'],
              ['basic', '普通攻击'],
              ['dodge', '闪避'],
            ]}
            value={s.actionType ?? 'skill'}
            onChange={(actionType) => patch({ actionType: actionType as Skill['actionType'] })}
          />
        </Row>
        <Row title="默认元素">
          <Choice
            name="默认元素"
            options={ELEMENT_LABELS}
            value={s.element}
            onChange={(element) => patch({ element: element as Skill['element'] })}
          />
        </Row>
        <Row title="动作时长">
          <NumberBox name="技能时长" min={1} max={1800} value={s.duration} unit="帧" onChange={d.length} />
        </Row>
        <Row title="冷却时间">
          <NumberBox
            name="冷却时间"
            min={0}
            max={3600}
            value={s.cooldown ?? 0}
            unit="帧"
            onChange={(cooldown) => patch({ cooldown })}
          />
        </Row>
        <label className="effect-description">
          {d.builtin ? '技能效果 · 只读' : '技能效果'}
          <TextBox
            name="技能说明"
            readOnly={d.builtin}
            multi
            max={500}
            value={s.description ?? ''}
            placeholder="说明操作方式和技能效果"
            onChange={(description) => patch({ description })}
          />
        </label>
        <Row title="图标 ID">
          <TextBox name="图标 ID" value={s.icon} max={96} mono onChange={(icon) => patch({ icon })} />
        </Row>
        {!ICONS.some((k) => k === s.icon) && !hasSprite(s.icon) && (
          <small className="note">未绑定图标，目前使用默认图标。</small>
        )}
        <div className="icon-grid">
          {ICONS.map((icon) => (
            <button key={icon} title={icon} aria-pressed={icon === s.icon} onClick={() => patch({ icon })}>
              <img alt={icon} src={asset('skills/' + icon + '.svg')} />
            </button>
          ))}
        </div>
      </Section>
      <Section title="设计逻辑" key={d.documentSession} fold open={false}>
        <small className="note">
          {d.builtin
            ? '内置说明只读，复制后可以编辑。'
            : '给策划和 AI 的设计笔记。可记录命中条件、收招和受击规则。'}
        </small>
        <div className="design-editor">
          <TextBox
            name="设计逻辑"
            readOnly={d.builtin}
            multi
            max={800}
            value={s.design ?? ''}
            placeholder="填写设计思路"
            onChange={(design) => patch({ design })}
          />
        </div>
      </Section>
      <Section
        title="演示预设"
        extra={
          <button className="text-link" onClick={() => d.setOptions({})}>
            使用预设
          </button>
        }
      >
        <Row title="封面帧">
          <NumberBox
            name="封面帧"
            value={s.demo?.frame ?? 0}
            min={0}
            max={s.duration - 1}
            onChange={(frame) => demo({ frame })}
            unit="帧"
          />
        </Row>
        <Row title="初始距离">
          <NumberBox
            name="初始距离"
            value={s.demo?.distance ?? 3.7}
            min={0.5}
            max={12}
            step={0.1}
            onChange={(distance) => demo({ distance })}
            unit="m"
          />
        </Row>
        <Row title="目标数量">
          <NumberBox
            name="预设目标数量"
            value={s.demo?.targets ?? 3}
            min={1}
            max={50}
            onChange={(targets) => demo({ targets })}
          />
        </Row>
        <Row title="模拟受击">
          <Switch
            checked={s.demo?.incomingAt !== undefined}
            label="模拟受击"
            onChange={(v) => demo({ incomingAt: v ? Math.min(d.frame, s.duration - 1) : undefined })}
          />
        </Row>
        {s.demo?.incomingAt !== undefined && (
          <Row title="来袭帧">
            <NumberBox
              name="来袭帧"
              value={s.demo.incomingAt}
              min={0}
              max={s.duration - 1}
              onChange={(incomingAt) => demo({ incomingAt })}
            />
          </Row>
        )}
        <small className="note">预设随源文件保存。临时训练参数优先，点击「使用预设」可清空临时设置。</small>
      </Section>
      <Section
        title="演示输入"
        extra={
          <Tool
            icon={Plus}
            label="添加演示输入"
            onClick={() => {
              const start = Math.min(d.frame, s.duration - 1)
              demo({ inputs: [...inputs, { key: 'attack', start, endExclusive: start + 1 }] })
            }}
          />
        }
      >
        {inputs.map((i, k) => {
          const change = (p: Partial<typeof i>) =>
            demo({ inputs: inputs.map((j, l) => (l === k ? { ...j, ...p } : j)) })
          return (
            <div key={k} className="demo-key">
              <div className="inline-choose">
                <Choice
                  name={'按键 ' + (k + 1)}
                  options={INPUT_LABELS}
                  value={i.key}
                  onChange={(key) => change({ key: key as InputKey })}
                />
                <Tool
                  icon={Trash2}
                  label="移除输入"
                  onClick={() => demo({ inputs: inputs.filter((_, j) => j !== k) })}
                />
              </div>
              <div className="inline-choose">
                <NumberBox
                  name="输入起点"
                  value={i.start}
                  min={0}
                  max={i.endExclusive - 1}
                  unit="帧"
                  onChange={(start) => change({ start })}
                />
                <ArrowRight size={13} />
                <NumberBox
                  name="输入终点"
                  value={i.endExclusive}
                  min={i.start + 1}
                  max={s.duration}
                  unit="帧"
                  onChange={(endExclusive) => change({ endExclusive })}
                />
              </div>
            </div>
          )
        })}
        {!inputs.length && (
          <small className="note">还没有按键脚本。可设置攻击或闪避的按住区间。长按攻击可验证蓄力分支。</small>
        )}
      </Section>
    </>
  )
}
function StackingNote({ d, id }: { d: Desk; id: string }) {
  const [review, setReview] = useState<{ preview: Desk['preview']; run: ReturnType<typeof trialBuff> }>()
  const [target, pick] = useState(100)
  const trial = review?.preview === d.preview ? review.run : undefined
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (trial) panel.current?.scrollIntoView({ block: 'nearest' })
  }, [trial])
  const ids = trial ? [...trial.targets.keys()].sort((a, b) => a - b) : []
  const chosen = ids.includes(target) ? target : ids[0]
  const rows = trial?.targets.get(chosen) ?? []
  const def = d.preview.program.buffs[id]
  const end = d.rehearsal.finishedAt
  const gap = end === undefined ? undefined : Math.max(d.skill.cooldown ?? 0, end + 1)
  const hint =
    def.refresh === 'ignore'
      ? '重复施加会被忽略。'
      : def.refresh === 'extend'
        ? '重复施加会延长已有状态的有效时间。'
        : def.maxStacks === 1
          ? '只保留 1 层，重复施加会刷新时长。'
          : def.refresh === 'independent'
            ? '每层分别到期。'
            : '重复施加时叠层并刷新时长，已有的周期计时继续。'
  const kindLabels = {
    add: '施加',
    tick: '周期',
    expire: '到期',
    remove: '移除',
    death: '击倒',
    blocked: '未生效',
  }
  const stacks = rows.filter((t) => t.kind === 'add').map((t) => t.stacks)
  return (
    <>
      <div className="note stacking-note">
        <div>{hint}</div>
        {gap !== undefined && def.maxStacks > 1 && def.refresh !== 'ignore' && (
          <div>
            本次演练的再施放间隔至少为 {gap} 帧。
            {gap >= def.duration
              ? '下次施放到同一轮时，旧层已到期。一次施放内多轮命中仍可叠层。'
              : '两次命中同一目标须间隔小于 ' + def.duration + ' 帧才能续层。'}
          </div>
        )}
        {!!def.interval && (
          <div>
            {def.timing === 'perLayer'
              ? '每层独立计时，每 ' + def.interval + ' 帧结算一次。同一帧到点的层一起扣血。'
              : '每 ' + def.interval + ' 帧按当前层数结算一次。'}
          </div>
        )}
        {def.interval >= def.duration && (
          <div className="warning">状态先到期，单次施加无法触发周期事件。</div>
        )}
        {def.kind === 'shield' && <div>护盾值按生命值填写。</div>}
        {(def.kind === 'power' || def.kind === 'vulnerable') && <div>数值按倍率增量填写。</div>}
      </div>
      <div className="spread">
        <button
          className="secondary compact"
          title="在同一战场按冷却连续施放 3 次，保留角色站位、生命和状态"
          onClick={() => {
            if (trial) {
              setReview(undefined)
              return
            }
            d.setPlaying(false)
            pick(100)
            setReview({ preview: d.preview, run: trialBuff(d.skill, d.drill, d.preview.program, id) })
          }}
        >
          <Zap size={13} />
          {trial ? '收起验证' : '连放验证'}
        </button>
        <small className="muted">{trial ? '施放帧 ' + trial.casts.join(' / ') : '连续施放 3 次'}</small>
      </div>
      {trial && (
        <div className="buff-trial" ref={panel}>
          {ids.length ? (
            <>
              <Row title="验证对象">
                <Choice
                  name="验证对象"
                  value={String(chosen)}
                  options={ids.map((n) => [String(n), n < 100 ? '主角' : '目标 ' + (n - 99)])}
                  onChange={(v) => pick(Number(v))}
                />
              </Row>
              {stacks.length > 0 && (
                <div className="stack-count">
                  施加后层数　{stacks.slice(0, 8).join(' → ')}
                  {stacks.length > 8 ? ' …' : ''}
                </div>
              )}
              <div className="custom-scroll buff-history" key={chosen}>
                <table>
                  <thead>
                    <tr>
                      <th>世界帧</th>
                      <th>事件</th>
                      <th>当前层数</th>
                      <th>周期扣血</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={i} data-kind={r.kind}>
                        <td>{r.tick}</td>
                        <td>
                          {r.reason === 'control_immune'
                            ? '霸体免控'
                            : r.kind === 'expire' && r.stacks
                              ? '部分到期'
                              : r.due !== undefined && r.due !== r.stacks
                                ? '结算 ' + r.due + ' 层'
                                : kindLabels[r.kind]}
                        </td>
                        <td>{r.stacks ?? '—'}</td>
                        <td>{r.damage ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="note">没有施加记录，请检查命中距离和触发条件。</div>
          )}
          {trial.truncated && <small className="warning">达到演练或记录上限，结果不完整。</small>}
        </div>
      )}
    </>
  )
}
function Resources({ d }: { d: Desk }) {
  function add(type: Resource['type']) {
    if (type === 'projectiles') {
      d.open({ kind: 'projectiles', create: true })
      return
    }
    const id = unique('status', Object.keys(d.skill.buffs ?? {}))
    if (
      d.edit((s) => {
        ;(s.buffs ??= {})[id] = { name: '新状态', kind: 'mark', duration: 90 }
      })
    )
      d.seeResource({ type, id })
  }
  if (d.resource && d.skill[d.resource.type]?.[d.resource.id]) {
    const { type, id } = d.resource,
      defs = d.skill[type]!,
      isBuff = type === 'buffs'
    const shared = isBuff && isLinked(d.skill, id)
    const shots = Object.values(d.skill.steps).filter(
      (step) => step.op === 'SpawnProjectile' && step.projectile === id,
    )
    const motion = d.skill.projectiles?.[id]?.motion
    const override =
      shots.length > 0 &&
      shots.every(
        (step) =>
          step.offsetY !== undefined || (step.socket && step.anchor !== 'world' && step.anchor !== 'point'),
      )
    const pinned = shots.length > 0 && shots.every((step) => step.endAnchor && step.endAnchor !== 'auto')
    const ownFields = PROJECTILE_FIELDS.filter(
      (f) =>
        !(f.key === 'height' && motion === 'fall' && override) &&
        !(f.key === 'speed' && motion === 'arc' && pinned),
    )
    const linked = isBuff
      ? references(d.skill, id)
      : Object.entries(d.skill.steps).filter(([, v]) =>
          resourceRefs(v, 'projectile').some((ref) => ref.id === id),
        )
    return (
      <>
        <Section
          title={isBuff ? '状态定义' : '投射物定义'}
          extra={
            <button className="text-link" onClick={() => d.setResource(undefined)}>
              返回资源列表
            </button>
          }
        >
          <Row title="资源 ID">
            {isBuff ? (
              <code>{id}</code>
            ) : (
              <TextBox
                mono
                max={96}
                name="投射物资源 ID"
                preserveSpace
                value={id}
                onChange={(value) => {
                  const ok = d.edit((skill) => renameProjectile(skill, id, value))
                  if (ok) d.setResource({ type: 'projectiles', id: value })
                  return ok
                }}
              />
            )}
          </Row>
          {isBuff && !shared && (
            <div className="shared-note">
              <button className="text-link" onClick={() => d.openBuffs(id)}>
                <BookOpenText size={14} /> 技能专属 · 查看触发事件
              </button>
              <div>仅「{d.skill.name}」使用，随本技能保存。</div>
            </div>
          )}
          {shared && (
            <div className="shared-note">
              <button className="text-link" onClick={() => d.openBuffs(id)}>
                <BookOpenText size={14} /> 管理公共 Buff
              </button>
              <div>此处修改会同步到 {d.list.filter((s) => isLinked(s, id)).length} 个引用技能。</div>
              <button className="text-link" onClick={() => d.openBuffs(id, true)}>
                <Zap size={14} /> 连招验证
              </button>
            </div>
          )}
          <Fields
            skill={d.skill}
            data={defs[id]}
            fields={isBuff ? (shared ? publicFields : privateFields) : ownFields}
            onChange={(k, v) =>
              shared
                ? d.editLibrary((book) => editBuff(book, id, k, v), 'shared:' + id + ':' + k, true)
                : !isBuff && k === 'motion'
                  ? (() => {
                      const update = changeMotion(
                        d.skill.projectiles![id],
                        v as import('../../packages/schema/model').Projectile['motion'],
                      )
                      return !!update && d.edit((s) => Object.assign(s.projectiles![id], update))
                    })()
                  : d.edit((s) => Object.assign(s[type]![id], { [k]: v }), type + id + k)
            }
          />
          {!isBuff && motion === 'actions' && (
            <button
              className="secondary open-shot-actions"
              onClick={() => d.open({ kind: 'projectiles', id, snapshot: true })}
            >
              编辑投射物动作
            </button>
          )}
          {!isBuff && (motion === 'fall' || motion === 'arc') && (
            <small className="note">
              在发射事件里分别设置起点、落点和高度偏移。
              {motion === 'fall' || pinned
                ? '飞行时间由生存时间决定。'
                : '指定落点后将按生存时间到达，忽略飞行速度。'}
            </small>
          )}
          {isBuff && <StackingNote d={d} id={id} key={id} />}
          <button
            className="text-link danger-hover"
            onClick={() => {
              if (shared) {
                if (d.editLibrary((book) => setReference(book, d.skill.id, id, false)))
                  d.setResource(undefined)
              } else if (
                d.edit((s) => {
                  delete s[type]![id]
                })
              )
                d.setResource(undefined)
            }}
          >
            <Trash2 size={13} />
            {shared ? '解除此技能的引用' : '移除此定义'}
          </button>
        </Section>
        {isBuff && (
          <Section title="状态触发">
            <div className="wrap">
              {(shared ? ['applied'] : ['applied', 'tick', 'full', 'expire', 'remove']).map((sig) => (
                <button
                  key={sig}
                  className="secondary compact"
                  onClick={() => d.add(undefined, d.frame, 'buff.' + id + '.' + sig)}
                >
                  <Plus size={12} />
                  {outcome(d.skill, undefined, sig)}
                </button>
              ))}
            </div>
          </Section>
        )}
        {!isBuff && shots.length > 0 && (
          <Section title="投射物时间轴">
            <small className="note">
              该定义有 {Object.keys(d.skill.projectiles![id].timeline ?? {}).length}{' '}
              个时间点。以下发射事件共用节奏，分别配置响应。
            </small>
            {linked
              .filter(([, s]) => s.op === 'SpawnProjectile')
              .map(([k, s]) => (
                <button key={k} className="text-link" onClick={() => d.jump(k)}>
                  编辑时间轴 · {nameOf(s)} <ChevronRight size={13} />
                </button>
              ))}
          </Section>
        )}
        <Section title="引用事件">
          {linked.map(([k, s]) => (
            <LinkRow key={k} step={s} id={k} onClick={() => d.jump(k)} />
          ))}
          {!linked.length && <small className="note">暂无引用</small>}
        </Section>
      </>
    )
  }
  return (
    <>
      <Section title="公共 Buff">
        <div className="wrap">
          <button className="secondary compact" onClick={() => d.openBuffs()}>
            <BookOpenText size={13} /> 管理公共 Buff
          </button>
          <button className="secondary compact" onClick={() => d.openBuffs(undefined, true)}>
            <Zap size={13} /> 连招验证
          </button>
        </div>
      </Section>
      {(['buffs', 'projectiles'] as const).map((type) => {
        const isBuff = type === 'buffs',
          title = isBuff ? '状态' : '投射物',
          Icon = isBuff ? CircleDot : Send
        return (
          <Section
            key={type}
            title={title + '定义'}
            extra={<Tool label={'新建' + title} icon={Plus} onClick={() => add(type)} />}
          >
            {Object.entries(d.skill[type] ?? {}).map(([id, def]) => (
              <button key={id} className="resource-row" onClick={() => d.seeResource({ type, id })}>
                <Icon size={18} />
                <div>
                  <strong>{def.name}</strong>
                  <code>{id}</code>
                </div>
                {!isBuff && (
                  <small className="muted">
                    {d.shotLinks[d.skill.id]?.includes(id) ? '已链接' : '技能内'}
                  </small>
                )}
                {isBuff && <small className="muted">{isLinked(d.skill, id) ? '公共' : '技能专属'}</small>}
                <ChevronRight size={14} />
              </button>
            ))}
            {!Object.keys(d.skill[type] ?? {}).length && (
              <button className="dashed" onClick={() => add(type)}>
                <Plus size={13} />
                新建{title}
              </button>
            )}
          </Section>
        )
      })}
      <Section title="资源范围">
        <small className="note">
          <button className="text-link" onClick={() => d.open({ kind: 'projectiles' })}>
            浏览全部投射物
          </button>
          新建状态默认仅当前技能可用。公共 Buff 的修改会同步所有引用技能，导出技能时会同时携带引用的定义。
        </small>
      </Section>
    </>
  )
}
