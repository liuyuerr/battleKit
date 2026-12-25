import { conditionAtoms } from './conditions'
export { parseCondition, type Condition } from './conditions'
import {
  BUFF_SIGNALS,
  CATALOG,
  ID_PATTERN,
  PROJECTILE_ID_PATTERN,
  isId,
  isProjectileId,
} from '../schema/catalog'
import { skillSchema } from '../schema/json'
import {
  PROJECTILE_EXITS,
  type ProjectileStep,
  OPS,
  isHitEvent,
  type Skill,
  type Step,
  type Op,
  type Buff,
  type Projectile,
} from '../schema/model'

export type Issue = { path: string; message: string; level: 'error' | 'warning' }
export class InvalidSkill extends Error {
  constructor(readonly issues: Issue[]) {
    super(issues.map((x) => x.path + ' ' + x.message).join('\n'))
    this.name = 'InvalidSkill'
  }
}
export function stepSignals(skill: Skill, step: Step): readonly string[] {
  const events = CATALOG[step.op].signals
  if (step.op !== 'SpawnProjectile' || !step.projectile) return events
  const def = skill.projectiles?.[step.projectile]
  if (!def?.timeline && !def?.actions) return events
  const signals = new Set(Object.keys(def.timeline ?? {}))
  for (const action of Object.values(def.actions ?? {}))
    for (const cmd of Object.values(action.steps))
      if (cmd.op === 'EmitSignal' && cmd.signal) signals.add(cmd.signal)
  return [...events, ...[...signals].sort()]
}
export function signals(skill: Skill) {
  return [
    ...Object.entries(skill.steps).flatMap(([id, s]) => stepSignals(skill, s).map((sig) => id + '.' + sig)),
    ...Object.entries(skill.buffs ?? {}).flatMap(([id, b]) =>
      (isPublic(b) ? ['applied'] : BUFF_SIGNALS).map((sig) => 'buff.' + id + '.' + sig),
    ),
    'combat.incoming',
    'combat.blocked',
    'combat.damaged',
  ]
}
const has = (obj: object | undefined, k: string) => !!obj && Object.hasOwn(obj, k)

/** A landing binding requires an actual launcher, unlike a host-resolved object key. */
export function landingLauncher(step: Step) {
  if (
    step.op === 'PlayCue' &&
    step.bindLanding &&
    step.anchor === 'object' &&
    step.object?.startsWith('shot:')
  )
    return step.object.slice(5)
}

/** Runtime validator for exactly the closed schema emitted in schema/json.ts. Avoids bundling
 * a dynamic JS compiler in the player. The CLI additionally checks the draft with Ajv. */
export function diagnose(value: unknown): Issue[] {
  const issues: Issue[] = []
  // Warnings cannot consume all diagnostic slots and hide an error in a later step.
  const err = (path: string, message: string) => {
    if (issues.length < 60) issues.push({ path, message, level: 'error' })
  }
  const warn = (path: string, message: string) => {
    if (issues.length < 40) issues.push({ path, message, level: 'warning' })
  }
  function typecheck(v: any, rule: Record<string, any>, path: string) {
    if (issues.length >= 60) return
    if (rule.$ref) rule = skillSchema.definitions[rule.$ref.slice(14)]
    if (!rule) return err(path, '未知类型')
    if (rule.oneOf?.[0]?.properties?.op) {
      const d = rule.oneOf.find((r: Record<string, any>) => r.properties.op.const === v?.op)
      if (!d) return err(path + '/op', '投射物动作不支持该命令')
      return typecheck(v, d, path)
    }
    if ('const' in rule && v !== rule.const) return err(path, '应为 ' + rule.const)
    if (rule.enum && !rule.enum.includes(v)) return err(path, '可选值为 ' + rule.enum.join('、'))
    if (rule.not?.enum.includes(v)) return err(path, '保留名称，请换用其他 ID')
    if (rule.type === 'number' || rule.type === 'integer') {
      if (!Number.isFinite(v) || (rule.type === 'integer' && !Number.isInteger(v)))
        return err(path, rule.type === 'integer' ? '需要整数' : '需要有限数值')
      if (v < rule.minimum || v > rule.maximum)
        err(path, '应在 ' + rule.minimum + ' 与 ' + rule.maximum + ' 之间')
    } else if (rule.type === 'string') {
      if (typeof v !== 'string' || (rule.minLength && !v.trim()) || Array.from(v).length > rule.maxLength)
        return err(path, '需要长度 ' + rule.minLength + '～' + rule.maxLength + ' 的文本')
      if (rule.pattern === ID_PATTERN && !isId(v)) err(path, '使用小写字母开头的英文 ID，可包含数字和下划线')
      else if (rule.pattern && rule.pattern !== ID_PATTERN && !new RegExp(rule.pattern, 'u').test(v))
        err(path, '不符合字段格式 ' + rule.pattern)
    } else if (rule.type === 'boolean') {
      if (typeof v !== 'boolean') err(path, '需要布尔值')
    } else if (rule.type === 'array') {
      if (!Array.isArray(v) || v.length > rule.maxItems)
        return err(path, '需要不超过 ' + rule.maxItems + ' 项的数组')
      // The only unique arrays in the author schema contain primitive IDs.
      if (rule.uniqueItems && new Set(v).size !== v.length) err(path, '数组元素不能重复')
      v.forEach((item, i) => typecheck(item, rule.items, path + '/' + i))
    } else if (rule.type === 'object') {
      if (!v || Array.isArray(v) || typeof v !== 'object') return err(path, '需要对象')
      if (rule.minProperties && Object.keys(v).length < rule.minProperties)
        return err(path, '至少需要 ' + rule.minProperties + ' 项')
      if (rule.maxProperties && Object.keys(v).length > rule.maxProperties)
        return err(path, '数量上限为 ' + rule.maxProperties)
      for (const k of rule.required ?? []) if (!has(v, k)) err(path + '/' + k, '缺少必填字段')
      // Generated conditional subset: constant discriminators, required keys and forbidden alternatives.
      if (rule.if) {
        const matches = Object.keys(rule.if.properties).every(
          (k) => !has(v, k) || v[k] === rule.if.properties[k].const,
        )
        const branch = matches ? rule.then : rule.else
        for (const k of branch?.required ?? []) if (!has(v, k)) err(path + '/' + k, '当前模式缺少必填字段')
        for (const alternative of branch?.not?.anyOf ?? [])
          if (alternative.required.every((k: string) => has(v, k)))
            err(path + '/' + alternative.required[0], '当前模式不支持此字段')
      }
      if (rule.oneOf && has(v, 'on') === has(v, 'start')) err(path, '需要选择一种执行时机，填写 start 或 on')
      for (const k of Object.keys(v)) {
        const p = path + '/' + k.replaceAll('~', '~0').replaceAll('/', '~1')
        if (rule.propertyNames?.pattern === PROJECTILE_ID_PATTERN) {
          if (!isProjectileId(k)) {
            err(p, '投射物 ID 需为 1～96 位资源名，允许中英文、数字、下划线和路径分隔符')
            continue
          }
        } else if (rule.propertyNames && !isId(k)) {
          err(p, 'ID 必须由小写字母、数字和下划线组成，以字母开头，最长 48 位')
          continue
        }
        if (has(rule.properties, k)) typecheck(v[k], rule.properties[k], p)
        else if (rule.additionalProperties === false) err(p, '该类型不支持此字段')
        else if (path === '/steps') {
          const op = v[k]?.op
          if (!OPS.includes(op)) err(p + '/op', '未知命令，请从命令库选择')
          else typecheck(v[k], skillSchema.definitions[op], p)
        } else typecheck(v[k], rule.additionalProperties, p)
      }
    }
  }
  typecheck(value, skillSchema, '')
  if (issues.length) return issues
  const s = value as Skill
  if (s.buffRefs !== undefined) err('/buffRefs', '请先调用 linkBuffs 解析公共状态引用')
  for (const [id, b] of Object.entries(s.buffs ?? {})) {
    if ((b.dotPower || b.dotFlat || (b.tickCue && b.tickCue !== 'none')) && !b.interval)
      err('/buffs/' + id + '/interval', '周期伤害和特效需要正数周期时间')
    if (b.timing === 'perLayer' && !isPublic(b)) err('/buffs/' + id + '/timing', '每层独立跳伤需要公共状态')
  }
  let markerCount = 0,
    actionSteps = 0
  for (const [id, def] of Object.entries(s.projectiles ?? {})) {
    const path = '/projectiles/' + id.replaceAll('~', '~0').replaceAll('/', '~1')
    if (def.motion === 'actions') {
      if (!def.startAction || !has(def.actions, def.startAction))
        err(path + '/startAction', '请选择存在的起始动作')
      for (const [key, act] of Object.entries(def.actions ?? {})) {
        const where = path + '/actions/' + key
        for (const edge of PROJECTILE_EXITS)
          if (act[edge] && !has(def.actions, act[edge]!))
            err(where + '/' + edge, '跳转动作不存在 · ' + act[edge])
        const flights: ProjectileStep[] = []
        for (const [sid, cmd] of Object.entries(act.steps)) {
          const at = where + '/steps/' + sid
          actionSteps++
          if (cmd.start !== undefined && cmd.start >= act.duration)
            err(at + '/start', '命令超出投射物动作时长')
          if (cmd.op === 'MoveProjectile') {
            if (cmd.endExclusive! <= cmd.start! || cmd.endExclusive! > act.duration)
              err(at + '/endExclusive', '飞行区间应在动作内且至少持续一帧')
            if (cmd.mode === 'return' && cmd.contact) err(at + '/contact', '返程不执行接触判定')
            if (!cmd.disabled) {
              if (flights.some((v) => v.start! < cmd.endExclusive! && cmd.start! < v.endExclusive!))
                err(at, '同一投射物的飞行区间不能重叠')
              flights.push(cmd)
            }
          }
          if (
            cmd.op === 'EmitSignal' &&
            (CATALOG.SpawnProjectile.signals.includes(cmd.signal!) || has(def.timeline, cmd.signal!))
          )
            err(at + '/signal', '动作信号不能与发射内置事件或时间点重名')
        }
      }
    }
    if (def.motion === 'wave') {
      const path = '/projectiles/' + id.replaceAll('~', '~0').replaceAll('/', '~1')
      if ((def.waveEnd ?? 4.5) <= (def.waveStart ?? 0)) err(path + '/waveEnd', '外端半径必须大于内端半径')
      if (
        (def.waveMode ?? 'return') === 'return' &&
        (def.lifetime < 2 || (def.turnFrame ?? 0) >= def.lifetime)
      )
        err(path + '/turnFrame', '往返波环的扩散和回收各至少一帧')
    }
    for (const [name, row] of Object.entries(def.timeline ?? {})) {
      const path = '/projectiles/' + id.replaceAll('~', '~0').replaceAll('/', '~1') + '/timeline/' + name
      if (CATALOG.SpawnProjectile.signals.includes(name)) err(path, '时间点不能与投射物内置事件重名')
      const count = row.repeat ?? 1
      if (count > 1 && row.every === undefined) err(path + '/every', '重复触发需要指定间隔')
      if (row.start + (count - 1) * (row.every ?? 1) >= def.lifetime)
        err(path, '时间点超出投射物寿命，最后可用帧为 F' + (def.lifetime - 1))
      markerCount += count
    }
  }
  if (actionSteps > 1024) err('/projectiles', '投射物动作命令总数上限为 1024')
  if (markerCount > 1024) err('/projectiles', '投射物时间轴展开后超过 1024 个时间点')
  const slots = new Set(
    Object.values(s.steps)
      .filter((step) => step.op === 'CapturePoint' && !step.disabled)
      .map((step) => step.slot ?? 'aim'),
  )
  const lists = new Set(
    Object.values(s.steps)
      .filter((step) => step.op === 'FindTarget' && !step.disabled)
      .map((step) => step.list ?? 'targets'),
  )
  const sig = new Set(signals(s))
  const vars = new Set(
    Object.values(s.steps)
      .filter((a) => a.op === 'SetVariable')
      .map((a) => a.variable),
  )
  const linked: Record<string, string[]> = Object.create(null)
  const stages = new Set<number>()
  let scheduleSize = 0
  let maxShots = 0
  for (const [id, a] of Object.entries(s.steps)) {
    const path = '/steps/' + id
    if (a.start !== undefined) {
      if (a.op === 'BeginStage' && !a.disabled) {
        if (stages.has(a.start)) err(path + '/start', '同一帧只能有一个连段入口')
        stages.add(a.start)
      }
      if (a.start >= s.duration) err(path + '/start', '开始帧必须在动作内')
      if (a.endExclusive !== undefined && (a.endExclusive <= a.start || a.endExclusive > s.duration))
        err(path + '/endExclusive', '结束帧必须晚于开始帧且不超过技能长度')
      const lastStart = a.start + ((a.repeat ?? 1) - 1) * (a.every ?? 1)
      if (
        a.op === 'Transition' &&
        a.to !== undefined &&
        a.to !== -1 &&
        (a.to <= lastStart || a.to >= s.duration)
      )
        err(path + '/to', '只允许跳转到当前步之后、技能长度以内的帧，或 -1 结束')
      if ((a.repeat ?? 1) > 1 && a.every === undefined) err(path + '/every', '重复执行时需要指定间隔')
      if (lastStart >= s.duration) err(path + '/repeat', '最后一次执行超出技能长度')
      scheduleSize += a.repeat ?? 1
      if (a.op === 'SpawnProjectile') maxShots += (a.count ?? 1) * (a.repeat ?? 1)
    } else if (a.on !== undefined) {
      if (a.on.endsWith('.pulse')) {
        const fire = s.steps[a.on.split('.')[0]]
        const prototype = fire?.projectile && s.projectiles?.[fire.projectile]
        if (
          fire?.op === 'SpawnProjectile' &&
          prototype &&
          (!prototype.interval || prototype.interval > prototype.lifetime)
        )
          warn(path + '/on', '投射物未启用脉冲，或间隔超过存活时间')
      }
      if (!sig.has(a.on)) err(path + '/on', '不存在的触发信号 ' + a.on)
      if (a.repeat !== undefined || a.every !== undefined)
        err(path, '触发式操作按信号次数执行，不支持 repeat 或 every')
      if (a.on.startsWith('buff.') && a.on.endsWith('.tick') && !s.buffs?.[a.on.split('.')[1]]?.interval)
        warn(path + '/on', '该状态尚未设置周期时间')
      if (!a.disabled) (linked[a.on] ??= []).push(id)
    }
    if (a.op === 'Transition' && a.to !== undefined && a.to >= s.duration)
      err(path + '/to', '跳转帧超出技能长度')
    if (
      a.op === 'InputWindow' &&
      (a.mode ?? 'hold') === 'hold' &&
      a.holdTicks !== undefined &&
      a.holdTicks > a.endExclusive! - a.start!
    )
      warn(path + '/holdTicks', '要求按住的帧数大于窗口长度')
    for (const field of CATALOG[a.op].fields) {
      if (field.type !== 'buff' && field.type !== 'projectile') continue
      const ref = a[field.key] ?? field.default
      if (!ref && !field.required) continue
      const buff = field.type === 'buff'
      if (typeof ref !== 'string' || !has(buff ? s.buffs : s.projectiles, ref))
        err(path + '/' + field.key, (buff ? '缺少状态定义 ' : '缺少投射物定义 ') + ref)
    }
    if (a.op === 'SettleBuff') {
      if (!a.buff && !a.tag) err(path, '结算需指定状态或标签')
      const def = a.buff ? s.buffs?.[a.buff] : undefined
      if (def && !(def.dotPower || def.dotFlat)) err(path + '/buff', '该状态没有可结算的周期伤害')
    }
    if (isHitEvent(a.op) && (a.metric ?? 'none') === 'none' && a.perUnit)
      err(path + '/metric', '增伤需要选择状态计数方式')
    if (a.when) {
      try {
        for (const c of conditionAtoms(a.when)) {
          if (c.kind === 'signal' && !sig.has(c.name))
            err(path + '/when', '条件应为现有信号，或 self:状态、target:状态、var:计数。请检查 ' + c.name)
          if ((c.kind === 'target' || c.kind === 'self') && !has(s.buffs, c.name))
            err(path + '/when', '条件引用的状态不存在 ' + c.name)
          if (c.kind === 'var' && !vars.has(c.name)) err(path + '/when', '条件引用的计数不存在 ' + c.name)
        }
      } catch (error) {
        err(path + '/when', error instanceof Error ? error.message : '条件语法错误')
      }
    }
    if (isHitEvent(a.op) && a.start !== undefined && (a.target ?? 'hit') === 'hit')
      warn(path + '/target', '定时命中事件需要选择施法者或最近敌人，事件目标来自命中信号')
    if (
      a.start !== undefined &&
      !isHitEvent(a.op) &&
      CATALOG[a.op].fields.some((f) => f.key === 'target') &&
      (a.target ?? CATALOG[a.op].fields.find((f) => f.key === 'target')?.default) === 'hit'
    )
      warn(path + '/target', '定时事件没有命中对象，请指定施法者或最近敌人')
    for (const [k, v] of [
      ['object', a.anchor === 'object' ? a.object : undefined],
      ['endObject', a.endAnchor === 'object' ? a.endObject : undefined],
    ] as const) {
      if (v?.startsWith('shot:') && s.steps[v.slice(5)]?.op !== 'SpawnProjectile')
        warn(path + '/' + k, '找不到指定的投射物发射事件')
    }
    if (a.op === 'SpawnProjectile') {
      const proto = s.projectiles?.[a.projectile!]
      if (a.aim === 'event' && a.start !== undefined)
        warn(path + '/aim', '定时发射没有事件目标，请选施法朝向或瞄准最近敌人')
      if (a.endAnchor === 'hit' && a.start !== undefined)
        warn(path + '/endAnchor', '定时发射没有事件位置，请选择最近敌人或已记录位置')
      if (a.endAnchor === 'point' && !slots.has(a.endPoint ?? 'aim'))
        warn(path + '/endPoint', '没有对应的记录位置，发射会跳过')
      if (a.endAnchor && a.endAnchor !== 'auto' && proto && proto.motion !== 'arc' && proto.motion !== 'fall')
        warn(path + '/endAnchor', '当前飞行模式不使用指定落点')
      if ((!a.endAnchor || a.endAnchor === 'auto') && (a.endForward || a.endOffsetZ))
        warn(path + '/endAnchor', '要使用落点偏移，请先选择落点原点')
      if (
        a.count &&
        a.count > 1 &&
        a.spread &&
        (proto?.motion === 'fall' || (proto?.motion === 'arc' && a.endAnchor && a.endAnchor !== 'auto'))
      )
        warn(path + '/spread', '指定落点的投射物共用轨迹，按不同目标发射请监听查找目标的 each')
    }
    if (a.op === 'EndProjectile' && !a.disabled && s.steps[a.launcher!]?.op !== 'SpawnProjectile')
      warn(path + '/launcher', '需要本技能的投射物发射步骤，否则只会触发 empty')
    if (a.op === 'TargetOperation' && !a.disabled && !lists.has(a.list ?? 'targets'))
      warn(path + '/list', '没有启用的查找目标写入此列表，遍历时将触发 empty')
    if (a.shape === 'segment' && !slots.has(a.endPoint ?? 'aim'))
      warn(path + '/endPoint', '没有对应的连线终点，判定会跳过')
    if (a.op === 'PlayCue' && a.endPoint && !slots.has(a.endPoint))
      warn(path + '/endPoint', '没有对应的特效终点，表现会跳过')
    if (a.anchor === 'point' && !slots.has(a.point ?? 'aim'))
      warn(path + '/point', '没有对应的记录位置，执行时会跳过')
    if (a.op === 'PlayCue' && a.bindLanding) {
      const launcher = landingLauncher(a)
      const fire = launcher && s.steps[launcher]
      if (!fire || fire.op !== 'SpawnProjectile')
        err(path + '/bindLanding', '绑定落点需要指定对象 shot:发射事件ID')
      else {
        const def = s.projectiles?.[fire.projectile!]
        if (
          def &&
          def.motion !== 'fall' &&
          !(def.motion === 'arc' && fire.endAnchor && fire.endAnchor !== 'auto')
        )
          warn(path + '/bindLanding', '弹体没有固定落点，表现会跳过')
      }
    }
    if (
      (a.op === 'SpawnProjectile' || a.op === 'CapturePoint') &&
      a.socket &&
      (a.anchor === 'point' || a.anchor === 'world')
    )
      warn(path + '/socket', '世界坐标和已记录位置没有挂点，挂点名称会被忽略')
    if (a.start !== undefined && a.anchor === 'hit')
      warn(path + '/anchor', '定时事件无法获取命中坐标，请修改坐标原点')
  }
  if (scheduleSize > 1024) err('/steps', '展开后超过 1024 个定时事件，请减少重复次数')
  if (maxShots > 2048) err('/steps', '单次施放超过 2048 枚定时投射物，请拆分技能')
  if (!Object.keys(s.steps).length) warn('/steps', '空技能，请添加事件')
  const done = new Set<string>(),
    path = new Set<string>()
  function visit(id: string) {
    if (path.has(id)) {
      err('/steps/' + id + '/on', '存在循环触发 ' + [...path, id].join(' → '))
      return
    }
    if (done.has(id)) return
    path.add(id)
    const a = s.steps[id]
    const outgoing = stepSignals(s, a).map((x) => id + '.' + x)
    if (a.op === 'EndProjectile') outgoing.push(a.launcher + '.expire')
    if (a.op === 'AddBuff') outgoing.push('buff.' + a.buff + '.applied', 'buff.' + a.buff + '.full')
    if (a.op === 'RemoveBuff' || a.op === 'SettleBuff') {
      for (const [name, def] of Object.entries(s.buffs ?? {}))
        if ((!a.buff || a.buff === name) && (!a.tag || a.tag === def.tag))
          outgoing.push('buff.' + name + '.remove')
    }
    for (const e of outgoing) for (const next of linked[e] ?? []) visit(next)
    path.delete(id)
    done.add(id)
  }
  for (const id of Object.keys(s.steps)) visit(id)
  if (s.demo) {
    for (const key of ['frame', 'incomingAt'] as const)
      if ((s.demo[key] ?? 0) >= s.duration) err('/demo/' + key, '演示帧必须落在技能内')
    s.demo.inputs?.forEach((i, k) => {
      if (i.start >= i.endExclusive || i.endExclusive > s.duration)
        err('/demo/inputs/' + k, '演示输入区间无效')
    })
  }
  return issues
}
export function validate(skill: unknown): asserts skill is Skill {
  const issues = diagnose(skill).filter((x) => x.level === 'error')
  if (issues.length) throw new InvalidSkill(issues)
}
export function isTimed(op: Op) {
  return Boolean(CATALOG[op].span)
}
export function stepEnd(s: Step) {
  return s.endExclusive ?? (s.start ?? 0) + 1
}

export function isPublic(b: Buff) {
  return b.scope === 'caster' || b.scope === 'target'
}

function invalid(path: string, message: string): never {
  throw new InvalidSkill([{ path, message, level: 'error' }])
}
/** Validate standalone library entries with exactly the same rules as a linked skill. */
export function validateBuffLibrary(library: unknown): asserts library is Record<string, Buff> {
  if (!library || typeof library !== 'object' || Array.isArray(library))
    invalid('/buffs', '公共状态库需要 ID 到定义的映射')
  for (const [key, b] of Object.entries(library)) {
    validate({
      version: 1,
      id: 'check',
      name: '状态校验',
      icon: 'ember_dash',
      element: 'physical',
      duration: 1,
      steps: {},
      buffs: { [key]: b },
    })
    if (!isPublic(b)) invalid('/buffs/' + key + '/scope', '公共状态必须指定 caster 或 target')
  }
}

/** Validate unreferenced projectile assets too. No skill, scene or renderer needs to be loaded. */
export function validateProjectileLibrary(library: unknown): asserts library is Record<string, Projectile> {
  if (!library || typeof library !== 'object' || Array.isArray(library))
    invalid('/projectiles', '投射物库需要 ID 到定义的映射')
  for (const [key, def] of Object.entries(library)) {
    validate({
      version: 1,
      id: 'check',
      name: '投射物校验',
      icon: 'ember_dash',
      element: 'physical',
      duration: 1,
      steps: {},
      projectiles: { [key]: def },
    })
  }
}

/** Resolve only explicit dependencies. Keep private v1 definitions and reject name collisions. */
export function linkBuffs(value: unknown, library: Record<string, Buff>): Skill {
  if (!value || typeof value !== 'object' || !Object.hasOwn(value, 'buffRefs')) {
    validate(value)
    return value
  }
  const { buffRefs, ...out } = value as Skill
  if (!Array.isArray(buffRefs) || buffRefs.length > 32)
    invalid('/buffRefs', '应为至多 32 个公共状态 ID 的数组')
  if (out.buffs !== undefined && (!out.buffs || Array.isArray(out.buffs) || typeof out.buffs !== 'object'))
    invalid('/buffs', '需要状态映射')
  const defs = { ...out.buffs }
  for (const key of buffRefs) {
    if (
      typeof key !== 'string' ||
      !isId(key) ||
      !has(library, key) ||
      !library[key] ||
      !isPublic(library[key])
    )
      invalid('/buffRefs', '无效或缺少公共状态 ' + String(key))
    if (has(defs, key)) invalid('/buffRefs', '状态 ID 重复或与内联定义冲突 ' + key)
    defs[key] = { ...library[key] }
  }
  if (buffRefs.length) out.buffs = defs
  validate(out)
  return out
}

/** Link only referenced registry entries at load time. Local definitions take precedence.
 * Keep author input immutable and validate the final portable object before use. */
export function linkProjectiles(
  value: unknown,
  library: Readonly<Record<string, Projectile>>,
  buffs: Record<string, Buff> = {},
): Skill {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return linkBuffs(value, buffs)
  const skill = value as Skill
  if (
    !skill.steps ||
    typeof skill.steps !== 'object' ||
    (skill.projectiles !== undefined &&
      (!skill.projectiles || typeof skill.projectiles !== 'object' || Array.isArray(skill.projectiles)))
  )
    return linkBuffs(value, buffs)
  const defs = { ...skill.projectiles }
  let changed = false
  for (const step of Object.values(skill.steps)) {
    if (!step || !Object.hasOwn(CATALOG, step.op)) continue
    for (const field of CATALOG[step.op].fields) {
      if (field.type !== 'projectile') continue
      const id = step[field.key] ?? field.default
      if (
        typeof id !== 'string' ||
        !isProjectileId(id) ||
        Object.hasOwn(defs, id) ||
        !Object.hasOwn(library, id)
      )
        continue
      defs[id] = structuredClone(library[id])
      changed = true
    }
  }
  return linkBuffs(changed ? { ...skill, projectiles: defs } : skill, buffs)
}
