import {
  PROJECTILE_CATALOG,
  BUFF_FIELDS,
  CATALOG,
  ID_PATTERN,
  PROJECTILE_FIELDS,
  PROJECTILE_ID_PATTERN,
} from './catalog'
import {
  PROJECTILE_OPS,
  PROJECTILE_EVENTS,
  type ProjectileOp,
  ELEMENTS,
  JOBS,
  ART_ID_PATTERN,
  INPUTS,
  MAX_DURATION,
  MAX_STEPS,
  OPS,
  type Field,
  type Op,
} from './model'
import { isExtension, onCommandsChanged } from '../runtime/commands'

type Schema = Record<string, any>
const int = (minimum: number, maximum: number) => ({ type: 'integer', minimum, maximum })
const text = (maxLength: number, minLength = 1) => ({ type: 'string', minLength, maxLength })
const en = (values: readonly string[]) => ({ type: 'string', enum: values })
const obj = (properties: Schema, required: string[] = []) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
})
const record = (items: Schema, maxProperties: number, pattern = ID_PATTERN) => ({
  type: 'object',
  propertyNames: { pattern, not: { enum: ['constructor', 'prototype', '__proto__'] } },
  additionalProperties: items,
  maxProperties,
})
function fieldRule(f: Field, custom: boolean): Schema {
  const base: Schema = {
    title: f.title,
    description: f.hint || f.title + (f.unit ? ' (' + f.unit + ')' : ''),
  }
  if (!custom && f.key === 'element')
    base.description = '公共状态省略时为 physical，私有状态和技能步骤省略时继承技能元素'
  else if (!f.required && f.default !== '') base.default = f.default
  if (f.type === 'number')
    return { ...base, type: f.step === 1 ? 'integer' : 'number', minimum: f.min, maximum: f.max }
  if (f.type === 'choice') return { ...base, ...en(f.options!.map((o) => o[0])) }
  if (f.type === 'boolean') return { ...base, type: 'boolean' }
  return {
    ...base,
    ...text(f.pattern === PROJECTILE_ID_PATTERN || f.pattern === ART_ID_PATTERN ? 96 : 48),
    ...(f.pattern ? { pattern: f.pattern } : {}),
  }
}
const fields = (list: Field[], custom = false) =>
  Object.fromEntries(list.map((f) => [f.key, fieldRule(f, custom)]))
const required = (list: Field[]) => list.filter((f) => f.required).map((f) => f.key)
function stepSchema(op: Op) {
  const d = CATALOG[op]
  const props: Schema = {
    op: { const: op },
    label: text(48, 0),
    disabled: { type: 'boolean' },
    start: int(0, MAX_DURATION - 1),
    order: int(-999, 999),
    when: {
      ...text(512),
      description:
        '前置事件 e.hit，状态 target:burn>=2，变量 var:count>=1。按 !、&&、|| 的顺序判断，可用括号分组。',
    },
    ...fields(d.fields, isExtension(op)),
  }
  const req = ['op', ...required(d.fields)]
  if (d.span) {
    props.endExclusive = int(1, MAX_DURATION)
    req.push('endExclusive')
  }
  if (d.triggerable) {
    props.on = { ...text(100), description: '事件信号，如 cut.hit、cloud.strike 或 buff.burn.applied' }
    props.repeat = int(1, 64)
    props.every = int(1, MAX_DURATION)
  } else req.push('start')
  const s: Schema = { title: d.name, description: d.hint, ...obj(props, req) }
  if (d.triggerable) s.oneOf = [{ required: ['start'] }, { required: ['on'] }]
  return s
}
function projectileCommand(op: ProjectileOp) {
  const d = PROJECTILE_CATALOG[op]
  const timed = op === 'MoveProjectile' || op === 'FindTarget'
  const s: Schema = obj(
    {
      op: { const: op },
      label: text(48, 0),
      disabled: { type: 'boolean' },
      ...(op === 'HitEvent' ? {} : { start: int(0, MAX_DURATION - 1) }),
      ...(op === 'MoveProjectile' ? { endExclusive: int(1, MAX_DURATION) } : {}),
      ...(timed ? {} : { on: en(op === 'HitEvent' ? ['hit'] : PROJECTILE_EVENTS) }),
      ...fields(d.fields),
    },
    [
      'op',
      ...required(d.fields),
      ...(timed ? ['start'] : op === 'HitEvent' ? ['on'] : []),
      ...(op === 'MoveProjectile' ? ['endExclusive'] : []),
    ],
  )
  if (!timed && op !== 'HitEvent') s.oneOf = [{ required: ['start'] }, { required: ['on'] }]
  return { title: d.name, description: d.hint, ...s }
}
const actionId = { ...text(48), pattern: ID_PATTERN, not: { enum: ['constructor', 'prototype'] } }
const projectileAction = obj(
  {
    name: text(48),
    duration: int(1, MAX_DURATION),
    next: actionId,
    onLost: actionId,
    onArrive: actionId,
    onHit: actionId,
    steps: record({ oneOf: PROJECTILE_OPS.map(projectileCommand) }, 32),
  },
  ['name', 'duration', 'steps'],
)
function def(fieldsList: Field[]) {
  return obj(fields(fieldsList), required(fieldsList))
}
const root = obj(
  {
    version: { const: 1 },
    id: { ...text(48), pattern: ID_PATTERN, not: { enum: ['constructor', 'prototype'] } },
    name: text(48),
    description: text(500, 0),
    design: text(800, 0),
    category: text(32, 0),
    job: en(JOBS),
    castMode: en(['charge', 'channel']),
    ultimate: { type: 'boolean' },
    actionType: en(['skill', 'basic', 'dodge']),
    variantOf: { ...text(48), pattern: ID_PATTERN },
    element: en(ELEMENTS),
    icon: { ...text(96), pattern: ART_ID_PATTERN, description: '图标资源 ID，允许项目自定义' },
    duration: int(1, MAX_DURATION),
    cooldown: int(0, 3600),
    steps: record({ oneOf: [] }, MAX_STEPS),
    buffs: record({ $ref: '#/definitions/Buff' }, 32),
    buffRefs: {
      type: 'array',
      maxItems: 32,
      uniqueItems: true,
      items: { ...text(48), pattern: ID_PATTERN, not: { enum: ['constructor', 'prototype'] } },
    },
    projectiles: record({ $ref: '#/definitions/Projectile' }, 32, PROJECTILE_ID_PATTERN),
    demo: obj({
      frame: {
        ...int(0, MAX_DURATION - 1),
        description: '预览初始世界帧，必须小于 duration。收招后的效果可在时间轴上继续查看。',
      },
      distance: { type: 'number', minimum: 0.5, maximum: 12 },
      targets: int(1, 50),
      inputs: {
        type: 'array',
        description: '按相对起手的世界帧输入，0 ≤ start < endExclusive ≤ duration。',
        items: obj({ key: en(INPUTS), start: int(0, MAX_DURATION - 1), endExclusive: int(1, MAX_DURATION) }, [
          'key',
          'start',
          'endExclusive',
        ]),
        maxItems: 32,
      },
      incomingAt: { ...int(0, MAX_DURATION - 1), description: '演示来袭的世界帧，必须小于 duration。' },
    }),
  },
  ['version', 'id', 'name', 'icon', 'element', 'duration', 'steps'],
)
export const skillSchema: Schema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  title: 'BattleKit • Skill v1',
  ...root,
}
function refreshCommands() {
  skillSchema.properties.steps.additionalProperties.oneOf = OPS.map((op) => ({ $ref: '#/definitions/' + op }))
  const projectile: Schema = def(PROJECTILE_FIELDS)
  projectile.properties.actions = { ...record(projectileAction, 32), minProperties: 1 }
  projectile.properties.startAction = actionId
  projectile.if = { properties: { motion: { const: 'actions' } } }
  projectile.then = { required: ['actions', 'startAction'] }
  projectile.else = { not: { anyOf: [{ required: ['actions'] }, { required: ['startAction'] }] } }
  projectile.properties.timeline = {
    ...record(
      obj(
        {
          start: int(0, MAX_DURATION - 1),
          repeat: int(1, 64),
          every: int(1, MAX_DURATION),
          label: text(48, 0),
        },
        ['start'],
      ),
      32,
    ),
    description: '以投射物自己的首个飞行帧为 F0，每个时间点产生 发射步骤ID.时间点ID 信号。',
  }
  skillSchema.definitions = {
    ...Object.fromEntries(OPS.map((op) => [op, stepSchema(op)])),
    Buff: def(BUFF_FIELDS),
    Projectile: projectile,
  }
}
refreshCommands()
onCommandsChanged(refreshCommands)
