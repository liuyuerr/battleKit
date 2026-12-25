/** Authoring contract. Coordinates use metres on a horizontal X/Z plane. */
export const TICKS = 60
export const MAX_DURATION = 1800
export const MAX_STEPS = 192
export const ICONS = [
  'ember_dash',
  'triple_slash',
  'heavy_strike',
  'blade_fan',
  'fireball',
  'chain_lightning',
  'whirlwind',
  'meteor',
  'orbit_blades',
  'frost_nova',
  'ignition',
  'counter',
  'lightning_storm',
  'sanctuary',
  'detonate',
  'marked_blades',
  'meteor_rain',
  'poison_mist',
  'pulse_ring',
  'returning_sword',
] as const
export const ELEMENTS = ['fire', 'ice', 'lightning', 'wind', 'physical', 'shadow', 'poison'] as const
// These IDs were available to custom v1 art packs before the presentation update.
export const ACCENT_POSES = ['slam', 'sweep'] as const
export const ACCENT_CUES = [
  'focus',
  'cleave',
  'fracture',
  'pierce',
  'reticle',
  'shatter',
  'miasma',
  'petals',
  'sigil',
  'afterimage',
  'impact',
  'crescent',
  'fan',
] as const
export const POSES = [
  'idle',
  'run',
  'dash',
  'slash',
  'thrust',
  'cast',
  'charge',
  'hit',
  'fall',
  'guard',
  'jump',
  ...ACCENT_POSES,
] as const
export const CUES = [
  'slash',
  'dash',
  'burst',
  'spark',
  'charge',
  'shockwave',
  'lightning',
  'frost',
  'vortex',
  'guard',
  'heal',
  'warning',
  'meteor',
  'pulse',
  'sound',
  ...ACCENT_CUES,
] as const
export const APPEARANCES = [
  'blade',
  'orb',
  'shard',
  'storm',
  'sanctuary',
  'mist',
  'arc_ring',
  'jade_sword',
] as const
// Names are opaque registry keys. Never turn them into network or filesystem paths.
export const ART_ID_PATTERN =
  '^(?!(?:constructor|prototype|__proto__|damage|healNumber|shieldNumber|blocked|death|trail|arc|incoming)$)[A-Za-z0-9_\u3400-\u9fff][A-Za-z0-9_.:@/ \u3400-\u9fff-]{0,95}$'
export const INPUTS = ['attack', 'charge', 'dodge'] as const
export const SHAPES = ['box', 'circle', 'sector'] as const
export const STATUSES = [
  'mark',
  'freeze',
  'invulnerable',
  'power',
  'vulnerable',
  'shield',
  'stun',
  'root',
  'silence',
  'armor',
  'stats',
] as const
export const FLIGHTS = ['line', 'homing', 'orbit', 'arc', 'fall', 'wave', 'actions'] as const
export const TARGETS = ['self', 'hit', 'nearest'] as const
export const TARGET_SIDES = ['enemy', 'ally', 'all'] as const
export const TARGET_SORTS = [
  'nearest',
  'farthest',
  'lowestHp',
  'highestHp',
  'lowestHpRatio',
  'highestHpRatio',
  'source',
] as const
export type TargetSide = (typeof TARGET_SIDES)[number]
export type TargetSort = (typeof TARGET_SORTS)[number]
const builtins = [
  'Pose',
  'Move',
  'Teleport',
  'FaceTarget',
  'HitWindow',
  'AreaQuery',
  'FindTarget',
  'TargetOperation',
  'CapturePoint',
  'SpawnProjectile',
  'Chain',
  'HitEvent',
  'Damage',
  'Heal',
  'Knockback',
  'AddBuff',
  'RemoveBuff',
  'SettleBuff',
  'BeginStage',
  'ArmorWindow',
  'GuardWindow',
  'AddCancelPoint',
  'InputWindow',
  'Transition',
  'SetVariable',
  'HitStop',
  'PlayCue',
  'SceneDim',
  'CameraShake',
  'PlaySound',
  'EmitSignal',
] as const

export type BuiltinOp = (typeof builtins)[number]
/** Known names retain completion, while registered project commands may add more. */
export type Op = BuiltinOp | 'Summon' | (string & {})
export const isHitEvent = (op: Op) => op === 'HitEvent' || op === 'Damage'
export const OPS: Op[] = [...builtins]
export const TRACKS = ['动画', '位移', '判定', '投射物', '状态', '连段', '逻辑', '表现', '音效']
export type Pose = (typeof POSES)[number] | (string & {})
export type Element = (typeof ELEMENTS)[number]
export type Cue = (typeof CUES)[number] | (string & {})
export type InputKey = (typeof INPUTS)[number]
export type Shape = (typeof SHAPES)[number]
export type Target = (typeof TARGETS)[number]
export type Anchor = Target | 'point' | 'world' | 'object'
export type BuffKind = (typeof STATUSES)[number]
export type Motion = (typeof FLIGHTS)[number]

/** Only fields belonging to the selected op are legal. See catalog.ts for field constraints. */
export interface Step extends StepFields {
  [field: string]: JsonPrimitive | undefined
}

export interface StepFields {
  op: Op
  label?: string
  disabled?: boolean
  start?: number
  endExclusive?: number
  on?: string
  when?: string
  order?: number
  repeat?: number
  every?: number
  pose?: Pose
  distance?: number
  depth?: number
  curve?: 'linear' | 'out' | 'in' | 'smooth'
  shape?: Shape
  anchor?: Anchor
  point?: string
  object?: string
  endObject?: string
  slot?: string
  socket?: string
  offsetY?: number
  endAnchor?: 'auto' | 'origin' | Anchor
  endPoint?: string
  endForward?: number
  endOffsetZ?: number
  forward?: number
  offsetZ?: number
  width?: number
  radius?: number
  angle?: number
  maxTargets?: number
  list?: string
  side?: TargetSide
  sort?: TargetSort
  excludeSelf?: boolean
  onlyEventTarget?: boolean
  targetRule?: string
  rehit?: number
  projectile?: string
  count?: number
  spread?: number
  range?: number
  target?: Target
  power?: number
  edgePower?: number
  nearMoveScale?: number
  flat?: number
  element?: Element
  force?: number
  buff?: string
  stacks?: number
  factor?: number
  metric?: 'none' | 'stacks' | 'instances' | 'types'
  source?: 'own' | 'all'
  tag?: string
  perUnit?: number
  cap?: number
  input?: InputKey
  mode?: 'hold' | 'press' | 'release'
  allowMove?: boolean
  allowSkill?: boolean
  bufferTicks?: number
  holdTicks?: number
  to?: number
  variable?: string
  change?: 'add' | 'set'
  value?: number
  ticks?: number
  cue?: Cue
  bindCast?: boolean
  bindLanding?: boolean
  positiveOnly?: boolean
  accentAt?: number
  poseHold?: number
  opacity?: number
  fadeIn?: number
  fadeOut?: number
  strength?: number
  axis?: 'vertical' | 'horizontal' | 'both'
  punch?: number
  minGap?: number
  soundId?: string
  gain?: number
  scale?: number
  sound?: boolean
  signal?: string
  summonKind?: 'wisp' | 'totem'
  interval?: number
  offset?: number
}

export interface Buff {
  name: string
  kind: BuffKind
  duration: number
  maxStacks?: number
  /** Omitted on legacy inline definitions. */
  scope?: 'skill' | 'caster' | 'target'
  refresh?: 'refresh' | 'independent' | 'ignore' | 'extend'
  overflow?: 'refresh' | 'ignore'
  timing?: 'shared' | 'perLayer'
  tag?: string
  category?: string
  /** Additive rate per stack (+0.2 means 20% more). Snapshot damage at grant time. */
  moveRate?: number
  dealtRate?: number
  takenRate?: number
  healRate?: number
  dotPower?: number
  dotFlat?: number
  tickCue?: Cue | 'none'
  fullPower?: number
  consumeOnFull?: boolean
  interval?: number
  value?: number
  element?: Element
}
export interface ProjectileMarker {
  /** Zero-based local flight tick. The last legal tick is lifetime - 1. */
  start: number
  repeat?: number
  every?: number
  label?: string
}
export const PROJECTILE_OPS = ['MoveProjectile', 'FindTarget', 'HitEvent', 'PlayCue', 'EmitSignal'] as const
export const PROJECTILE_EVENTS = ['hit', 'lost', 'arrive', 'end'] as const
export const PROJECTILE_EXITS = ['onHit', 'onLost', 'onArrive', 'next'] as const
export type ProjectileEvent = (typeof PROJECTILE_EVENTS)[number]
export type ProjectileOp = (typeof PROJECTILE_OPS)[number]
export interface ProjectileStep {
  op: ProjectileOp
  label?: string
  disabled?: boolean
  start?: number
  endExclusive?: number
  on?: ProjectileEvent
  mode?: 'line' | 'hover' | 'track' | 'return'
  speed?: number
  degreesPerSecond?: number
  contact?: boolean
  range?: number
  sort?: TargetSort
  targetRule?: string
  reacquire?: boolean
  power?: number
  flat?: number
  element?: Element
  cue?: Cue
  sound?: boolean
  ticks?: number
  scale?: number
  signal?: string
}
/** Only one exit is taken at the end of a tick. An omitted edge ends the shot. */
export interface ProjectileAction {
  name: string
  duration: number
  next?: string
  onHit?: string
  onLost?: string
  onArrive?: string
  steps: Record<string, ProjectileStep>
}
export interface Projectile {
  startAction?: string
  actions?: Record<string, ProjectileAction>
  timeline?: Record<string, ProjectileMarker>
  name: string
  motion: Motion
  waveMode?: 'return' | 'out' | 'in'
  waveStart?: number
  waveEnd?: number
  turnFrame?: number
  followCenter?: boolean
  contact?: boolean
  interval?: number
  lifetime: number
  speed?: number
  radius?: number
  pierce?: number
  rehit?: number
  orbitRadius?: number
  degreesPerSecond?: number
  height?: number
  element?: Element
  appearance?: (typeof APPEARANCES)[number] | (string & {})
  onInterrupt?: 'keep' | 'destroy'
  onCancel?: 'inherit' | 'keep' | 'destroy'
}
export interface DemoInput {
  key: InputKey
  start: number
  endExclusive: number
}
export interface Demo {
  frame?: number
  distance?: number
  targets?: number
  inputs?: DemoInput[]
  incomingAt?: number
}
export interface Skill {
  version: 1
  id: string
  name: string
  icon: (typeof ICONS)[number] | (string & {})
  element: Element
  description?: string
  design?: string
  category?: string
  variantOf?: string
  actionType?: 'skill' | 'basic' | 'dodge'
  duration: number
  cooldown?: number
  steps: Record<string, Step>
  buffs?: Record<string, Buff>
  /** Authoring only. Resolve via linkBuffs before running or exporting a standalone skill. */
  buffRefs?: string[]
  projectiles?: Record<string, Projectile>
  demo?: Demo
}
export type JsonPrimitive = number | string | boolean
export type Field = {
  key: string
  title: string
  type: 'text' | 'choice' | 'number' | 'boolean' | 'buff' | 'projectile'
  default: JsonPrimitive
  options?: readonly (readonly [string, string])[]
  min?: number
  max?: number
  step?: number
  unit?: string
  required?: boolean
  pattern?: string
  hint?: string
}
export interface Operation {
  name: string
  track: string
  color: string
  hint: string
  span?: number
  triggerable?: boolean
  fields: Field[]
  signals: string[]
}
