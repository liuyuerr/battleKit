import type { Attributes } from './attributes'
import type { BattleRules, DamageSource } from './rules'
import type {
  ProjectileMove,
  ProjectileSearch,
  Condition,
  Instruction,
  Command,
  ExtensionInstruction,
  SpanCommand,
  Program,
  ProjectilePlan,
} from '../compiler'
import type { Buff, Cue, Element, InputKey, Job, Pose } from '../schema/model'
import type { Facing, Point, Volume } from './geometry'

export interface WorldOptions {
  rules?: BattleRules
  targets?: number
  distance?: number
  /** Drill actors share step(input). The first actor receives simulated incoming hits and interrupts. */
  players?: number
  /** Positive XZ half-extents around (0,0), in metres. */
  bounds?: Readonly<Point>
  /** Metres per tick, before moveRate, host rules and input scaling. */
  walkSpeed?: number
  /** Velocity retained on the next tick. Zero delivers the entire distance at once. */
  knockbackDecay?: number
  respawnTicks?: number
  playerRadius?: number
  targetRadius?: number
  enemyAttack?: number
  /** Permit the host to cast on behalf of opposing actors. Does not install a controller. */
  enemyCasts?: boolean
  targetHp?: number
  playerHp?: number
  attack?: number
  defense?: number
  /** Suppress trace allocation when benchmarking simulation. */
  trace?: boolean
  visuals?: boolean
  /** Collect transient XZ query data only when a tool is inspecting the current frame. */
  inspectCollisions?: boolean
  respawn?: boolean
  /** Deliberately override the regular per-frame cap for a controlled benchmark. */
  budget?: number
  spawnLimit?: number
}
export type TraceKind =
  | 'cast'
  | 'finish'
  | 'interrupt'
  | 'hit'
  | 'damage'
  | 'heal'
  | 'blocked'
  | 'death'
  | 'shield'
  | 'add'
  | 'remove'
  | 'settle'
  | 'expire'
  | 'tick'
  | 'move'
  | 'spawn'
  | 'projectileEnd'
  | 'projectileAction'
  | 'point'
  | 'targets'
  | 'input'
  | 'miss'
  | 'signal'
  | 'branch'
  | 'cue'
  | 'warn'
  | 'counter'
  | 'knockback'
export interface Trace extends Point {
  /** World XZ at PlayCue creation. Existing x/z describe the event, not necessarily its visual. */
  cueX?: number
  cueZ?: number
  shot?: number
  launcher?: string
  projectile?: string
  action?: string
  localFrame?: number
  y?: number
  endX?: number
  endZ?: number
  skill?: string
  buff?: string
  /** Forced projectile destruction suppresses the .expire signal. */
  forced?: boolean
  reason?: string
  remaining?: number
  consumed?: number
  expires?: number
  nextTick?: number
  stacks?: number
  targets?: number[]
  seq: number
  t: number
  frame: number
  caster: number
  target: number
  kind: TraceKind
  step: string
  note: string
  amount: number
  hp: number
  element: Element
}
/** One request per cast, step and sampled world tick. Short sounds are edge-triggered. */
export type Presentation =
  | { op: 'SceneDim'; opacity: number; fadeIn: number; fadeOut: number }
  | { op: 'CameraShake'; strength: number; axis: 'horizontal' | 'vertical' | 'both'; punch: number }
  | { op: 'PlaySound'; soundId: string; gain: number }
export interface Effect extends Point {
  /** Snapshot of a shot's height for muzzle and impact effects. */
  y?: number
  mount?: LaunchMount
  seq: number
  presentation?: Presentation
  afterimage?: { pose: Pose; progress: number; team: Actor['team']; job?: Job }
  cast?: number
  step?: string
  target?: number
  t: number
  boundCast?: number
  boundProjectile?: number
  /** Different defenses can prevent a hit. Give renderers the actual outcome. */
  defense?: 'guard' | 'invulnerable' | 'absorbed'
  cue: Cue | 'damage' | 'healNumber' | 'shieldNumber' | 'blocked' | 'death' | 'trail' | 'arc' | 'incoming'
  ticks: number
  x2: number
  y2?: number
  z2: number
  facing: Facing
  element: Element
  scale: number
  value: number
  sound: boolean
  source: number
}
export interface StatusLayer {
  cast: Cast
  expires: number
  nextTick: number
  amount: number
}
export interface Status {
  id: string
  cast: Cast
  owner: Actor
  def: Required<Buff>
  stacks: number
  expires: number
  nextTick: number
  layers: number[]
  /** Fast path for identical, simultaneous contributions. */
  amount: number
  parts?: StatusLayer[]
  shield: number
  moveScale?: number
}
export const DEFAULT_RADII = { player: 0.32, enemy: 0.38 } as const
export class Actor implements Point, Attributes {
  id: number
  x: number
  z: number
  origin: Point
  team: 'player' | 'enemy'
  maxHp: number
  hp: number
  defense: number
  attack: number
  radius: number
  facing: Facing
  statuses: Status[] = []
  job?: Job
  pose: Pose = 'idle'
  progress = 0
  /** These clocks are independent. Only the first tracks every loss of HP. */
  damagedAt = -100
  flashAt = -100
  hurtAt = -100
  deadAt = -100
  vx = 0
  vz = 0
  cooldowns = new Map<string, number>()
  cast?: Cast
  constructor(
    id: number,
    team: 'player' | 'enemy',
    x: number,
    z: number,
    hp: number,
    attack: number,
    defense: number,
    radius: number = team === 'player' ? DEFAULT_RADII.player : DEFAULT_RADII.enemy,
  ) {
    this.id = id
    this.team = team
    this.x = x
    this.z = z
    this.origin = { x, z }
    this.maxHp = this.hp = hp
    this.attack = attack
    this.defense = defense
    this.facing = team === 'player' ? 1 : -1
    this.radius = radius
  }
  has(kind: Buff['kind']) {
    for (const b of this.statuses) if (b.def.kind === kind) return true
    return false
  }
  strength(kind: Buff['kind']) {
    let n = 0
    for (const b of this.statuses) if (b.def.kind === kind) n += b.def.value * b.stacks
    return n
  }
  /** Old exported plans omit the rate fields, which means no adjustment. */
  rate(field: 'moveRate' | 'dealtRate' | 'takenRate' | 'healRate') {
    let sum = 0
    for (const b of this.statuses)
      sum += (b.def[field] ?? 0) * b.stacks * (field === 'moveRate' ? (b.moveScale ?? 1) : 1)
    return sum
  }
  get alive() {
    return this.hp > 0
  }
}
export interface Span {
  step: SpanCommand
  start: number
  hold: number
  accepted: boolean
  touched?: Map<number, number>
}
export class Cast<T = Actor> {
  frame = -1
  next = 0
  /** Fraction of the current frame already consumed. The next boundary uses the active rate. */
  phase = 0
  rate = 1
  observeFrame?: (frame: number) => void
  paused = 0
  active = true
  interrupted = false
  endReason?: 'finish' | 'interrupt' | 'move' | 'skill' | 'hit' | 'death'
  stage?: Command<'BeginStage'>
  /** Only the reference world needs to prune bound visuals at the end of this cast. */
  hasBoundCues?: boolean
  presentationAt?: Map<number, number>
  /** Optional per-cast instrumentation after condition and budget checks. Does not emit combat events. */
  observeStep?: (step: Instruction) => void
  /** The latest permission marker in this cast. Input acceptance remains up to the game. */
  cancelPoint?: Command<'AddCancelPoint'>
  flagged = new Set<string>()
  vars = new Map<string, number>()
  points?: Map<string, WorldPoint & { stepId: string; facing: number }>
  spans: Span[] = []
  jump?: number
  heldMask = 0
  pressed: Record<InputKey, number> = { attack: -Infinity, charge: -Infinity, dodge: -Infinity }
  released: Record<InputKey, number> = { attack: -Infinity, charge: -Infinity, dodge: -Infinity }
  constructor(
    public program: Program,
    public actor: T,
    public started: number,
    public facing: Facing,
    public serial: number,
  ) {}
}
export interface WorldPoint extends Point {
  y: number
}
/** Reference artwork only. World-space collision and host sockets never use this adjustment. */
export interface LaunchMount {
  offsetX: number
  depth: number
}
export interface FlightPath {
  readonly from: WorldPoint
  readonly to: Point
  readonly forwardSign: number
  readonly landingSign: number
  readonly landingStep?: string
  readonly auto: boolean
}
export interface ProjectileState {
  id: string
  frame: number
  pending?: string
  event?: import('../schema/model').ProjectileEvent | 'ownerLost'
  target?: Actor
  targetLife?: number
  search?: ProjectileSearch
  move?: ProjectileMove
}
export interface Bullet extends Point {
  action?: ProjectileState
  hasBoundCues?: boolean
  /** Height is for display only. All contact tests stay on XZ. */
  y?: number
  dy?: number
  path?: FlightPath
  wave?: {
    radius: number
    previous: number
    inbound: boolean
    relative: Map<number, Point & { age: number }>
  }
  orbit?: { owner: Point; x: number; z: number }

  id: number
  x0: number
  z0: number
  /** Orientation at release. The owner can turn after firing. */
  launchFacing?: Facing
  mount?: LaunchMount
  dx: number
  dz: number
  angle: number
  cast: Cast
  def: ProjectilePlan
  step: Command<'SpawnProjectile'>
  start: number
  age: number
  hits: number
  last: Map<number, number>
  removed: boolean
}
export interface Entity extends Point {
  kind: string
  step: ExtensionInstruction
  cast: Cast
  target?: Actor
  start: number
  expires: number
  interval: number
}
export interface Context<T = Actor> {
  /** The exact member of a volley during synchronous hit and damage callbacks. */
  shot?: Bullet
  rangeRatio?: number
  source?: DamageSource
  reason?: string
  amount?: number
  target?: T
  point?: Point
  /** Optional event emitter, independent of the contact point. Borrowed during dispatch only. */
  emitter?: Point & { y?: number }
  buff?: Status
}
/** Read-only for consumers. Valid until the next call to World.step. */
export interface CollisionFrame {
  hitTargets: Set<number>
  chains: { id: string; from: Point; to?: Point; range: number }[]
  travelled: Bullet[]
}
export type {
  Command,
  ExtensionInstruction,
  SpanCommand,
  Condition,
  Instruction,
  Program,
  Element,
  Pose,
  InputKey,
  Point,
  Volume,
  Cue,
}
