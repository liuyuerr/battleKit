import { useEffect, useRef, useState, type ReactNode, type CSSProperties, type KeyboardEvent } from 'react'
import {
  ArrowRight,
  Circle,
  Fan,
  RectangleHorizontal,
  ChevronDown,
  type LucideIcon,
  Footprints,
  Clapperboard,
  Crosshair,
  Send,
  CircleDot,
  Link2,
  GitBranch,
  Sparkles,
  AudioLines,
  Zap,
} from 'lucide-react'
import { hasSprite } from '../../packages/renderer/sprites'
import {
  ART_ID_PATTERN,
  type Field,
  type JsonPrimitive,
  type Skill,
  type Step,
} from '../../packages/schema/model'
import { CATALOG, isExtension, INPUT_LABELS } from '../../packages/schema/catalog'
import { clamp, nameOf, summary } from './doc'
const trackIcons: Record<string, LucideIcon> = {
  动画: Clapperboard,
  位移: Footprints,
  判定: Crosshair,
  投射物: Send,
  状态: CircleDot,
  连段: Link2,
  逻辑: GitBranch,
  表现: Sparkles,
  音效: AudioLines,
}
export function trackIcon(track: string) {
  return Object.hasOwn(trackIcons, track) ? trackIcons[track] : Zap
}
export function trackStyle(color: string) {
  return { '--tag': color } as CSSProperties
}
export function Tool({
  icon: Icon,
  label,
  onClick,
  active,
  disabled = false,
  className = '',
  size = 16,
  children,
}: {
  icon: LucideIcon
  label: string
  onClick: () => void
  active?: boolean
  disabled?: boolean
  className?: string
  size?: number
  children?: ReactNode
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      aria-pressed={active}
      onClick={onClick}
      className={'tool ' + className + (active ? ' active' : '')}
    >
      <Icon size={size} />
      {children}
    </button>
  )
}
export function Row({
  title,
  hint,
  children,
  className = '',
}: {
  title: string
  hint?: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={'field-row ' + className}>
      <span className="f-label" title={hint}>
        {title}
      </span>
      <div className="f-content">{children}</div>
    </div>
  )
}
export function Section({
  title,
  children,
  extra,
  fold = false,
  open = true,
}: {
  title: string
  children: ReactNode
  extra?: ReactNode
  fold?: boolean
  open?: boolean
}) {
  const [expanded, set] = useState(open)
  return (
    <section className="section">
      <div className="section-title">
        {fold ? (
          <button onClick={() => set((x) => !x)} className="fold" aria-expanded={expanded}>
            <ChevronDown size={14} className={expanded ? '' : 'closed'} />
            {title}
          </button>
        ) : (
          <strong>{title}</strong>
        )}
        {extra}
      </div>
      {(!fold || expanded) && <div className="section-content">{children}</div>}
    </section>
  )
}
export function Switch({
  checked,
  label,
  onChange,
}: {
  checked: boolean
  label: string
  onChange: (next: boolean) => void
}) {
  return (
    <button
      className="switch"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  )
}
type Commit<T> = (value: T) => boolean | void
export function NumberBox({
  name,
  value,
  onChange,
  min = -100000,
  max = 100000,
  step = 1,
  unit,
  prefix,
  small,
  integer = step === 1,
}: {
  name: string
  value: number
  onChange: Commit<number>
  min?: number
  max?: number
  step?: number
  unit?: string
  prefix?: string
  small?: boolean
  integer?: boolean
}) {
  const [raw, setRaw] = useState<string | null>(null)
  const cancel = useRef(false)
  useEffect(() => setRaw(null), [value])
  function save(n: number) {
    if (!Number.isFinite(n)) return
    const next = clamp(integer ? Math.round(n) : Number(n.toFixed(5)), min, max)
    if (value !== next) onChange(next)
  }
  function commit() {
    if (!cancel.current && raw?.trim()) save(Number(raw))
    cancel.current = false
    setRaw(null)
  }
  function key(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      cancel.current = true
      e.currentTarget.blur()
      e.stopPropagation()
    }
    if (e.key === 'Enter') e.currentTarget.blur()
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      setRaw(null)
      save(Number(raw ?? value) + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1))
    }
  }
  return (
    <div className={'number-box' + (small ? ' small' : '')}>
      {prefix && <span className="prefix">{prefix}</span>}
      <input
        type="text"
        role="spinbutton"
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-label={name}
        inputMode={integer ? 'numeric' : 'decimal'}
        value={raw ?? String(value)}
        onFocus={(e) => e.target.select()}
        onBlur={commit}
        onChange={(e) => setRaw(e.target.value)}
        onKeyDown={key}
      />
      {unit && <span className="unit">{unit}</span>}
      <div className="spin">
        <button
          title={name + ' 增加'}
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setRaw(null)
            save(value + step)
          }}
        >
          ▴
        </button>
        <button
          title={name + ' 减少'}
          tabIndex={-1}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setRaw(null)
            save(value - step)
          }}
        >
          ▾
        </button>
      </div>
    </div>
  )
}
export function TextBox({
  name,
  value,
  onChange,
  placeholder,
  max = 48,
  multi = false,
  mono = false,
  preserveSpace = false,
  readOnly = false,
}: {
  name: string
  value: string
  onChange: Commit<string>
  placeholder?: string
  max?: number
  multi?: boolean
  preserveSpace?: boolean
  readOnly?: boolean
  mono?: boolean
}) {
  const [raw, setRaw] = useState<string | null>(null)
  const cancel = useRef(false)
  useEffect(() => setRaw(null), [value])
  const common = {
    'aria-label': name,
    readOnly,
    className: 'text-box' + (mono ? ' mono' : ''),
    value: raw ?? value,
    placeholder,
    maxLength: max,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setRaw(e.target.value),
    onKeyDown: (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.key === 'Escape') {
        cancel.current = true
        e.currentTarget.blur()
        e.stopPropagation()
      }
      if (e.key === 'Enter' && !e.nativeEvent.isComposing && (!multi || e.ctrlKey)) e.currentTarget.blur()
    },
    onBlur: () => {
      const next = raw !== null && !preserveSpace ? raw.trim() : raw
      if (!cancel.current && next !== null && next !== value) onChange(next)
      cancel.current = false
      setRaw(null)
    },
  }
  return multi ? (
    <textarea rows={3} {...common} />
  ) : (
    <input type="text" autoComplete="off" spellCheck={mono ? false : undefined} {...common} />
  )
}
export function Choice({
  name,
  value,
  options,
  onChange,
  disabled,
}: {
  name: string
  value: string
  options: readonly (readonly [string, string])[]
  onChange: (str: string) => void
  disabled?: boolean
}) {
  return (
    <div className="choice">
      <select aria-label={name} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, k]) =>
          options === INPUT_LABELS && v === 'charge' && value !== 'charge' ? null : (
            <option key={v} value={v}>
              {k}
            </option>
          ),
        )}
      </select>
      <ChevronDown size={13} />
    </div>
  )
}
const shapes: Record<string, LucideIcon> = {
  box: RectangleHorizontal,
  sector: Fan,
  circle: Circle,
  segment: ArrowRight,
}
export function Fields({
  skill,
  data,
  fields,
  onChange,
}: {
  skill: Skill
  data: object
  fields: Field[]
  onChange: (key: string, value: JsonPrimitive | undefined) => boolean
}) {
  const obj = data as Record<string, JsonPrimitive>
  const custom = typeof obj.op === 'string' && isExtension(obj.op)
  const spawn = obj.op === 'SpawnProjectile'
  const proto = spawn ? skill.projectiles?.[String(obj.projectile)] : undefined
  const flight = proto?.motion === 'fall' || proto?.motion === 'arc'
  const manualEnd = !!obj.endAnchor && obj.endAnchor !== 'auto'
  const fromWave = (on: string): boolean => {
    const source = skill.steps[on?.split('.')[0]]
    if (!source) return false
    const launcher =
      source.op === 'HitEvent' || source.op === 'Damage'
        ? skill.steps[source.on?.split('.')[0] ?? '']
        : source
    return (
      launcher?.op === 'SpawnProjectile' && skill.projectiles?.[launcher.projectile ?? '']?.motion === 'wave'
    )
  }
  function include(k: string) {
    if (custom) return true
    if (k === 'positiveOnly') return !!obj.on || !!obj.positiveOnly
    if (k === 'bindLanding') return obj.anchor === 'object' || !!obj.bindLanding
    if (k === 'poseHold') return !!obj.accentAt || !!obj.poseHold
    if (k === 'edgePower' || k === 'nearMoveScale') return fromWave(String(obj.on ?? ''))
    if (k === 'excludeSelf') return obj.side === 'all' || obj.side === 'ally'
    if (k === 'point') return obj.anchor === 'point'
    if (k === 'endPoint' && !spawn)
      return (
        obj.shape === 'segment' ||
        (obj.op === 'PlayCue' &&
          (!!obj.endPoint || ['thread', 'lightning', 'sun_trail', 'ice_ridge'].includes(String(obj.cue))))
      )
    if (k === 'object') return obj.anchor === 'object'
    if (k === 'socket') return obj.anchor !== 'world' && obj.anchor !== 'point'
    if (spawn) {
      if ((k === 'spread' || k === 'count') && proto?.motion === 'wave' && Number(obj.count ?? 1) === 1)
        return false
      if (k === 'endAnchor') return flight
      if (k === 'endPoint') return flight && obj.endAnchor === 'point'
      if (k === 'endObject') return flight && obj.endAnchor === 'object'
      if (k === 'endForward' || k === 'endOffsetZ')
        return flight && manualEnd && (obj.endAnchor !== 'point' || !!obj.endForward || !!obj.endOffsetZ)
      if (k === 'spread' && (proto?.motion === 'fall' || (proto?.motion === 'arc' && manualEnd))) return false
    }
    if (k === 'holdTicks' && (obj.mode ?? 'hold') !== 'hold') return false
    if (k === 'bufferTicks' && (obj.mode ?? 'hold') === 'hold') return false
    if (fields.some((f) => f.key === 'shape')) {
      if ((k === 'width' || k === 'depth') && (obj.shape ?? 'box') !== 'box') return false
      if (k === 'angle' && obj.shape !== 'sector') return false
      if (k === 'radius' && (obj.shape ?? 'box') === 'box') return false
    }
    if (fields.some((f) => f.key === 'motion')) {
      const wave = obj.motion === 'wave'
      if (obj.motion === 'actions' && ['speed', 'pierce', 'rehit'].includes(k)) return false
      if (['waveMode', 'waveStart', 'waveEnd', 'followCenter'].includes(k)) return wave
      if (k === 'turnFrame') return wave && (obj.waveMode ?? 'return') === 'return'
      if (wave && ['speed', 'pierce', 'rehit'].includes(k)) return false
      if (wave && k === 'radius') return obj.contact !== false
      if (
        obj.contact === false &&
        (['pierce', 'rehit'].includes(k) ||
          (k === 'radius' && !['sanctuary', 'mist', 'snare', 'void_gate'].includes(String(obj.appearance))))
      )
        return false
      if (k === 'degreesPerSecond' && !['homing', 'orbit'].includes(String(obj.motion))) return false
      if (k === 'height' && obj.motion !== 'arc' && obj.motion !== 'fall') return false
      if (k === 'speed' && (obj.motion === 'orbit' || obj.motion === 'fall')) return false
      if (k === 'orbitRadius' && obj.motion !== 'orbit') return false
    }
    if (k === 'value' && obj.kind && !['power', 'shield', 'vulnerable'].includes(String(obj.kind)))
      return false
    return true
  }
  return (
    <>
      {fields.map((base) => {
        const k = base.key
        let f = base
        if (!custom && k === 'radius' && obj.shape === 'segment') f = { ...base, title: '连线半宽' }
        if (!custom && k === 'force' && Number(obj.force) < 0) f = { ...base, title: '牵引距离' }
        if (!custom && k === 'contact' && obj.motion === 'actions')
          f = { ...base, title: '接触总开关', hint: '开启后，只在指定动作的飞行区间执行接触判定。' }
        if (!custom && k === 'radius' && obj.contact === false)
          f = { ...base, title: '法阵外观半径', hint: '仅用于表现，实际范围由脉冲触发的查询决定。' }
        if (!custom && k === 'radius' && obj.motion === 'wave')
          f = {
            ...base,
            title: '环带半宽',
            hint: '沿半径方向向内外各延伸的距离，中心留空。每个方向每个目标只命中一次。',
          }
        if (!custom && k === 'height' && obj.motion === 'fall')
          f = { ...base, title: '默认生成高度', hint: '发射事件未填高度偏移 Y 时使用。' }
        if (
          !custom &&
          ((k === 'forward' && obj.anchor === 'world') || (k === 'endForward' && obj.endAnchor === 'world'))
        )
          f = { ...base, title: k === 'forward' ? '世界坐标 X' : '落点坐标 X' }
        if (
          !custom &&
          k === 'offsetY' &&
          proto?.motion === 'fall' &&
          (!obj.socket || obj.anchor === 'point' || obj.anchor === 'world')
        )
          f = { ...base, default: proto.height ?? 2, hint: '起点相对高度。未填写时使用原型的默认生成高度。' }
        const value =
          obj[k] ??
          (!custom && k === 'element' && (!obj.scope || obj.scope === 'skill') ? skill.element : f.default)
        const change = (v: JsonPrimitive) => onChange(k, !f.required && v === '' ? undefined : v)
        if (!include(k)) return null
        if (!custom && k === 'shape')
          return (
            <div className="shape-group" role="group" aria-label="区域形状" key={k}>
              {f.options!.map(([key, title]) => {
                const Icon = shapes[key]
                return (
                  <button key={key} onClick={() => change(key)} aria-pressed={value === key}>
                    <Icon size={15} />
                    {title}
                  </button>
                )
              })}
            </div>
          )
        let elem: ReactNode
        if (f.type === 'number')
          elem = (
            <NumberBox
              value={Number(value)}
              name={f.title}
              min={f.min ?? (custom ? -Number.MAX_SAFE_INTEGER : undefined)}
              max={f.max ?? (custom ? Number.MAX_SAFE_INTEGER : undefined)}
              step={f.step}
              integer={custom ? f.step === 1 : undefined}
              unit={f.unit}
              onChange={change}
            />
          )
        else if (f.type === 'boolean')
          elem = <Switch label={f.title} checked={Boolean(value)} onChange={change} />
        else if (k === 'launcher' && obj.op === 'EndProjectile') {
          const shots = Object.entries(skill.steps).filter(([, step]) => step.op === 'SpawnProjectile')
          elem = (
            <Choice
              name={f.title}
              value={String(value)}
              options={[
                ...(shots.some(([id]) => id === value) ? [] : [[String(value), '请选择发射步骤'] as const]),
                ...shots.map(([id, step]) => [id, (step.label || step.projectile) + ' · ' + id] as const),
              ]}
              onChange={change}
            />
          )
        } else if (k === 'soundId' && obj.op === 'PlaySound') {
          const known = f.options?.some(([id]) => id === value)
          elem = (
            <div className="resource-entry">
              <Choice
                name="内置音效"
                value={known ? String(value) : ''}
                options={[['', '选择内置短音'], ...(f.options ?? [])]}
                onChange={(id) => {
                  if (id) change(id)
                }}
              />
              <TextBox
                name={f.title}
                value={String(value)}
                mono
                preserveSpace
                max={96}
                onChange={change}
                placeholder="内置或项目音效 ID"
              />
              {!known && <small>项目音效 · 网页静音，导出保留 ID</small>}
            </div>
          )
        } else if (f.pattern === ART_ID_PATTERN || (!custom && f.type === 'buff')) {
          const buff = f.type === 'buff'
          const missing =
            !buff && value && !f.options?.some(([id]) => id === value) && !hasSprite(String(value))
          elem = (
            <div className="resource-entry">
              <TextBox
                name={f.title}
                value={String(value)}
                onChange={change}
                mono
                preserveSpace={!buff}
                max={buff ? 48 : 96}
                placeholder={buff && !f.required ? '不限状态' : '填写 ID'}
              />
              {missing ? (
                <small title="可由项目实现，或在特效库导入同名图片">未绑定图片 · 使用替代表现</small>
              ) : null}
            </div>
          )
        } else if (
          f.type === 'projectile' ||
          (!custom && ['socket', 'point', 'endPoint', 'slot', 'list', 'object', 'endObject'].includes(k))
        ) {
          elem = (
            <TextBox
              name={f.title}
              value={String(value)}
              onChange={change}
              max={f.type === 'projectile' && !custom ? 96 : 48}
              mono
              preserveSpace={f.type === 'projectile'}
              placeholder={k === 'socket' ? '默认原点' : '输入 ID'}
            />
          )
        } else if (f.type === 'text')
          elem = (
            <TextBox
              name={f.title}
              value={String(value)}
              onChange={change}
              mono={!!f.pattern}
              placeholder={!custom && k === 'targetRule' ? '可选，由项目实现' : undefined}
            />
          )
        else {
          const choices =
            f.options ??
            Object.entries((f.type === 'buff' ? skill.buffs : skill.projectiles) ?? {}).map(
              ([id, b]) => [id, b.name] as const,
            )
          const options =
            !f.required && f.type === 'buff'
              ? [['', custom ? '使用默认值' : '不限状态'] as const, ...choices]
              : choices
          elem = <Choice name={f.title} options={options} value={String(value)} onChange={change} />
        }
        return (
          <Row title={f.title} key={k} hint={f.hint} className={'field-' + k}>
            {elem}
          </Row>
        )
      })}
    </>
  )
}
export function LinkRow({
  step,
  id,
  onClick,
  selected = false,
}: {
  step: Step
  id: string
  onClick: () => void
  selected?: boolean
}) {
  const d = CATALOG[step.op],
    Icon = trackIcon(d.track)
  return (
    <button
      onClick={onClick}
      className={'link-row' + (selected ? ' chosen' : '') + (step.disabled ? ' disabled' : '')}
      title={id + ' · ' + d.name}
      style={trackStyle(d.color)}
    >
      <Icon size={14} />
      <span>{nameOf(step)}</span>
      <small>{summary(step)}</small>
      <ArrowRight size={13} />
    </button>
  )
}
