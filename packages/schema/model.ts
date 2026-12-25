/** Authoring contract. Coordinates use metres on a horizontal X/Z plane. */
export const TICKS = 60
export const JOBS = ['swordsman', 'assassin', 'archer', 'mage'] as const
export type Job = (typeof JOBS)[number]
export const JOB_NAMES: Record<Job, string> = {
  swordsman: '剑士',
  assassin: '刺客',
  archer: '弓箭手',
  mage: '法师',
}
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
  'sword_basic',
  'wind_draw',
  'aegis_cut',
  'skyfall',
  'sword_echo',
  'knife_basic',
  'twin_fang',
  'shadow_pass',
  'veil_step',
  'hook_blade',
  'last_light',
  'venom_edge',
  'venom_burst',
  'shade_mark',
  'night_rush',
  'falling_knives',
  'phantom_dance',
  'bow_basic',
  'split_shot',
  'full_draw',
  'vault_shot',
  'pinning_arrow',
  'echo_arrow',
  'hawk_eye',
  'firing_line',
  'thorn_trap',
  'star_rain',
  'spiral_shot',
  'gale_quiver',
  'sun_arrow',
  'staff_basic',
  'frost_step',
  'star_familiar',
  'astral_gate',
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
export const TECHNIQUE_POSES = [
  'sword_command',
  'sword_rift',
  'sword_wall',
  'knife_sting',
  'wire_cast',
  'wire_snap',
  'knife_sheathe',
  'hook_cast',
  'bow_vault',
  'bow_solar',
  'bow_retreat',
  'staff_mirror',
  'staff_orbit',
  'staff_collapse',
  'staff_bloom',
  'staff_frost',
  'sword_guide',
  'sword_circle',
  'sword_decree',
  'knife_lob',
  'bow_kneel',
  'bow_listen',
  'bow_rack',
  'staff_conduct',
  'knife_flurry',
  'knife_pass',
  'knife_recoil',
  'knife_smoke',
  'knife_toss',
  'knife_dive',
  'knife_slide',
  'knife_reap',
  'knife_fan',
  'knife_wheel',
  'knife_land',
  'hook_reel',
  'staff_open',
  'staff_close',
  'sword_gather',
  'sword_drive',
  'sword_flare',
  'sword_riposte',
  'sword_vault',
  'sword_drop',
  'sword_turn',
  'sword_charge',
  'sword_break',
  'sword_chase',
  'sword_reverse',
  'bow_fork',
  'bow_anchor',
  'bow_punch',
  'bow_siege',
  'bow_rhythm',
  'bow_brace',
  'bow_spike',
  'bow_fuse',
  'bow_guide',
  'bow_snap',
  'staff_kindle',
  'staff_scribe',
  'staff_rune',
  'staff_stamp',
  'staff_crush',
  'staff_comet',
  'staff_cyclone',
  'staff_chime',
  'staff_zenith',
  'staff_beam',
  'staff_overload',
] as const
export const TECHNIQUE_CUES = [
  'sword_crown',
  'sword_seal',
  'sky_sword',
  'ice_ridge',
  'cross_scar',
  'thread',
  'ice_pin',
  'feather_wake',
  'wing_mark',
  'feather_fall',
  'sun_dial',
  'sun_aperture',
  'sun_trail',
  'prism_burst',
  'implosion',
  'grapple',
  'frost_shackle',
  'sonar',
  'knife_rake',
  'knife_lift',
  'smoke_bomb',
  'knife_spiral',
  'twin_drop',
  'toxin_edge',
  'harvest_blades',
  'shadow_fan',
  'frost_door',
  'frost_cage',
  'frost_fan',
  'draw_line',
  'ember_arc',
  'steel_wall',
  'sword_plunge',
  'turning_edge',
  'sword_wedge',
  'sword_oath',
  'upstroke',
  'fork_feathers',
  'bow_sight',
  'punch_wake',
  'armor_break',
  'thorn_jaws',
  'fuse_spark',
  'fuse_burst',
  'bolt_rack',
  'fire_coil',
  'brand_one',
  'brand_two',
  'brand_three',
  'cinder_pinch',
  'comet_sky',
  'ice_bloom',
  'cloud_spiral',
  'chime',
  'life_tree',
  'reaper_feather',
  'glass_spill',
  'muzzle',
  'corona_halo',
  'corona_sight',
  'corona_ray',
  'corona_flare',
  'corona_break',
  'corona_shard',
] as const
export const TECHNIQUE_APPEARANCES = [
  'snare',
  'fuse_arrow',
  'solar_arrow',
  'dark_star',
  'sky_arrow',
  'wind_plume',
  'prism_guard',
  'prism_star',
  'void_gate',
  'shadow_knives',
  'orbit_saber',
  'fall_saber',
  'steel_arrow',
  'crystal_arrow',
  'echo_arrow',
  'hawk_arrow',
  'briar_seed',
  'gale_bolt',
  'magma_rock',
  'poison_vial',
  'barbed_hook',
  'corona_lens',
  'corona_core',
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
  'draw_sword',
  'cross_cut',
  'reverse_cut',
  'knife_throw',
  'fade_step',
  'bow_draw',
  'bow_shot',
  'bow_release',
  'bow_high',
  'staff_bolt',
  'staff_ritual',
  'staff_strike',
  ...TECHNIQUE_POSES,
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
  ...TECHNIQUE_CUES,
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
  'arrow',
  'dagger',
  'comet',
  ...TECHNIQUE_APPEARANCES,
] as const
// Names are opaque registry keys. Never turn them into network or filesystem paths.
export const ART_ID_PATTERN =
  '^(?!(?:constructor|prototype|__proto__|damage|healNumber|shieldNumber|blocked|death|trail|arc|incoming)$)[A-Za-z0-9_\u3400-\u9fff][A-Za-z0-9_.:@/ \u3400-\u9fff-]{0,95}$'
export const INPUTS = ['attack', 'charge', 'dodge'] as const
export const SHAPES = ['box', 'circle', 'sector', 'segment'] as const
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
  'EndProjectile',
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
  'ActionSpeed',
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
  rate?: number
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
  aim?: 'facing' | 'event' | 'nearest'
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
  consumeTargets?: boolean
  side?: TargetSide
  sort?: TargetSort
  excludeSelf?: boolean
  onlyEventTarget?: boolean
  targetRule?: string
  rehit?: number
  projectile?: string
  launcher?: string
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
  /** Optional short cue for the arena when this character signal actually fires. */
  hudText?: string
  summonKind?: 'wisp' | 'totem' | 'ballista'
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
  /** Preferred character for previews. Does not restrict which actor can cast. */
  job?: Job
  /** HUD hint only. Input windows control how and when the cast ends. */
  castMode?: 'charge' | 'channel'
  ultimate?: boolean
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
