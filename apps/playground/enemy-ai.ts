import {
  compile,
  clamp,
  dist2,
  type Actor,
  type BattleRules,
  type Cast,
  type World,
  type Volume,
  type Point,
  type Program,
} from '../../packages/runtime'
import slash from './enemies/slash.json'
import bolt from './enemies/bolt.json'
import { directions, dodgeRange, escapeDirection, readThreats, type Threat } from './threats'

export const enemyModes = [
  { id: 'off', name: '木桩', help: '保持站位，按 H 可模拟受击' },
  { id: 'easy', name: '简单', help: '原地警戒，靠近才会挥刀' },
  { id: 'normal', name: '中级', help: '主动追击，近身后挥刀' },
  { id: 'hard', name: '高级', help: '远近交替，落雷、近斩和侧步闪避' },
] as const
export type EnemyMode = (typeof enemyModes)[number]['id']

export const protectionModes = [
  { id: 'none', name: '原规则', help: '按技能自身的格挡、霸体等规则处理打断。' },
  { id: 'first', name: '首刀保护', help: '每次施法能扛一刀。第二刀和落雷仍可打断。' },
  { id: 'practice', name: '练招保护', help: '技能可扛连续斩击和落雷。普攻、闪避仍可被打断。' },
] as const
export type ProtectionMode = (typeof protectionModes)[number]['id']

/** Only the arena host grants extra protection. All stages of a cast share
 * one allowance. Armor, a block or a fully absorbed hit never spends it. */
export function sparringRules(
  protection: () => ProtectionMode,
  onBrace: (amount: number) => void,
): BattleRules {
  const spent = new WeakSet<Cast>()
  function canBrace(victim: Cast | undefined, attack: Cast) {
    const mode = protection()
    return (
      mode !== 'none' &&
      victim?.active &&
      victim.actor.team === 'player' &&
      (victim.program.actionType ?? 'skill') === 'skill' &&
      attack.actor.team === 'enemy' &&
      (mode === 'practice' || (attack.program.actionType === 'basic' && !spent.has(victim)))
    )
  }
  return {
    reaction(source, target, _from, attack) {
      if (source === 'direct' && target.alive && canBrace(target.cast, attack)) return 'flash'
    },
    interrupt(victim, event, amount, suggested) {
      if (!suggested || event.source !== 'direct' || !canBrace(victim, event.cast)) return suggested
      if (event.cast.program.actionType === 'basic') spent.add(victim)
      onBrace(amount)
      return false
    },
  }
}

export type AttackWarning = {
  area: Volume
  progress: number
  remaining: number
  source: number
  label: string
}

/** Host contract. The default controller belongs to this playable demo only. */
export interface Opponents {
  tick(): void
  stop(): void
  warnings(): readonly AttackWarning[]
}
export type OpponentFactory = (world: World, mode: Exclude<EnemyMode, 'off'>) => Opponents

// IDs, motion and hit events are ordinary authored skills. Share read-only programs across actors.
function loadMoves() {
  const basic = compile(slash)
  const spell = compile(bolt)
  const stride = directions.map(({ x, z }) =>
    compile({
      version: 1,
      id: 'sparring_step',
      name: '侧步',
      icon: 'counter',
      element: 'wind',
      actionType: 'dodge',
      duration: 16,
      cooldown: 96,
      steps: {
        dodge: { op: 'Pose', pose: 'dash', start: 0, endExclusive: 14 },
        move: {
          op: 'Move',
          distance: x * dodgeRange,
          depth: z * dodgeRange,
          curve: 'out',
          start: 0,
          endExclusive: 14,
        },
        trail: { op: 'PlayCue', start: 0, cue: 'dash', ticks: 12, scale: 0.72, bindCast: true },
      },
    }),
  )
  return { basic, spell, stride }
}
let shared: ReturnType<typeof loadMoves> | undefined

const reach = 1.62
const spacing = 43
const recovery = 13
const spellRange = 6.5
const scanEvery = 4
// Fractions of normal walk speed. Disengagement is ordinary movement, never a teleport.
const pursuitPace = { normal: 0.42, hard: 0.48 }
const supportRange = 3.4
const regroup = 32
const stepBack = 26

export const createOpponents: OpponentFactory = (w, mode) => {
  const { basic, spell, stride } = (shared ??= loadMoves())
  const telegraphs: AttackWarning[] = []
  const threats: Threat[] = []
  const units = w.enemies.map((actor) => ({ actor, avoidUntil: -1, flee: undefined as Point | undefined }))
  let nextAttack = w.time + (mode === 'hard' ? 14 : 1)
  let nextSpell = w.time + 37
  let advanceAt = nextSpell
  let nextScan = w.time + 1
  const observed = { x: w.hero.x, z: w.hero.z }
  let turn = 0
  let resting = false

  function halt() {
    for (const unit of units) {
      unit.flee = undefined
      unit.avoidUntil = -1
      const a = unit.actor
      if (a.cast?.active) w.interrupt(a)
      if (a.alive && a.pose === 'run') a.pose = 'idle'
    }
    telegraphs.length = threats.length = 0
  }
  function dodge(a: Actor, exit: Point) {
    // Move.distance is relative to facing, Move.depth is world Z.
    const index = directions.findIndex((d) => d.x * a.facing === exit.x && d.z === exit.z)
    if (w.cast(stride[index], a)) return
    w.walk(exit.x, exit.z, a)
  }
  function ready(a: Actor, p: Program, now: number) {
    return (a.cooldowns.get(p.id) ?? 0) <= now && !w.locked(a, 'cast', p)
  }
  // Only one opponent closes to melee. A flank already in range can still strike.
  function closestFighter(now: number) {
    let chosen: Actor | undefined
    let best = Infinity
    for (const { actor: a, avoidUntil } of units) {
      if (
        !a.alive ||
        a.cast?.active ||
        now < avoidUntil ||
        now - a.hurtAt < recovery ||
        (a.deadAt >= 0 && now - a.deadAt < 105) ||
        w.locked(a, 'walk') ||
        !ready(a, basic, now)
      )
        continue
      const d = dist2(a, w.hero)
      if (d < best) {
        chosen = a
        best = d
      }
    }
    return chosen
  }
  function tick() {
    const now = w.time + 1,
      hero = w.hero
    if (!hero.alive || (hero.deadAt >= 0 && now - hero.deadAt < 130)) {
      if (!resting) halt()
      resting = true
      return
    }
    const expert = mode === 'hard'
    const scan = expert && now >= nextScan
    if (scan) {
      // Observe motion instead of inspecting future Move commands or pending inputs.
      const elapsed = resting || now !== nextScan ? 0 : scanEvery
      readThreats(
        w,
        threats,
        elapsed ? (hero.x - observed.x) / elapsed : 0,
        elapsed ? (hero.z - observed.z) / elapsed : 0,
      )
      observed.x = hero.x
      observed.z = hero.z
      nextScan = now + scanEvery
    }
    resting = false
    const fighter = expert && now >= advanceAt ? closestFighter(now) : undefined
    let right = 0,
      left = 0
    let candidate = -1,
      move: Program | undefined,
      priority = Infinity
    for (let i = 0; i < units.length; i++) {
      const unit = units[i],
        a = unit.actor
      // Carry a walking response only between observations, never through an action or a stun.
      if (scan) unit.flee = undefined
      if (!a.alive) continue
      const sign = a.x >= hero.x ? 1 : -1
      const rank = sign === 1 ? right++ : left++
      const active = a.cast?.active ? a.cast : undefined
      if (active && !(scan && active.frame < 12 && active.cancelPoint?.allowSkill)) continue
      if (!active && a.pose === 'run') a.pose = 'idle'
      if (now - a.hurtAt < recovery || (a.deadAt >= 0 && now - a.deadAt < 105) || w.locked(a, 'advance'))
        continue
      if (expert) {
        if (scan && threats.length) unit.flee = escapeDirection(a, threats, hero, w.options.bounds)
        if (unit.flee && !w.locked(a, 'walk')) {
          if (scan) dodge(a, unit.flee)
          else w.walk(unit.flee.x, unit.flee.z, a)
          unit.avoidUntil = now + 20
          continue
        }
        // Let the sidestep finish and leave a short clear interval before committing to a new windup.
        if (active || now < unit.avoidUntil) continue
      }
      const distance = dist2(a, hero)
      const near = distance <= reach * reach
      const canSpell =
        expert && now >= nextSpell && distance <= spellRange * spellRange && ready(a, spell, now)
      if (now >= nextAttack && (canSpell || (near && ready(a, basic, now)))) {
        // Rotate eligible attackers and stagger commitments, even with 50 targets.
        const score = (canSpell ? 0 : units.length) + ((i + units.length - turn) % units.length)
        if (score < priority) {
          priority = score
          candidate = i
          move = canSpell ? spell : basic
        }
      }
      if (mode === 'easy') continue
      if (expert) {
        // After a swing, give the player space. A missed slash cannot turn into a chase.
        const last = a.cast
        if (
          last?.program === basic &&
          last.endReason === 'finish' &&
          now - last.started < basic.duration + stepBack
        ) {
          if (distance < 2.4 ** 2) w.walk(a.x - hero.x || sign * 0.01, a.z - hero.z, a, 0.42)
          continue
        }
        if (
          distance <= spellRange ** 2 &&
          (now < advanceAt || (a !== fighter && distance <= supportRange ** 2))
        )
          continue
      }
      if (near) continue
      if (a === fighter) {
        // A reserve taking over the lead must be able to reach the target from any row.
        if (!(candidate === i && canSpell)) w.walk(hero.x - a.x, hero.z - a.z, a, pursuitPace.hard)
        continue
      }
      // Form short rows at distinct Z offsets rather than piling every actor onto one point.
      const lane = rank % 3
      const x = clamp(
        hero.x + sign * (1.16 + Math.floor(rank / 3) * 0.87),
        -w.options.bounds.x,
        w.options.bounds.x,
      )
      const z = clamp(
        hero.z + (lane === 0 ? 0 : lane === 1 ? -0.96 : 0.96),
        -w.options.bounds.z,
        w.options.bounds.z,
      )
      if (Math.abs(x - a.x) > 0.04 || Math.abs(z - a.z) > 0.04) {
        if (!(candidate === i && canSpell)) w.walk(x - a.x, z - a.z, a, pursuitPace[mode])
      }
    }
    if (move && candidate >= 0) {
      const a = units[candidate].actor
      a.facing = hero.x < a.x ? -1 : 1
      if (w.cast(move, a)) {
        turn = (candidate + 1) % units.length
        nextAttack = now + (expert ? move.duration + regroup : spacing)
        if (expert) advanceAt = nextAttack
        if (move === spell) nextSpell = now + 178
      }
    }
  }
  function warnings() {
    telegraphs.length = 0
    for (const { actor } of units) {
      const cast = actor.cast
      if (!cast?.active || cast.frame < 0) continue
      for (const step of cast.program.ops) {
        if (
          step.signals ||
          (step.op !== 'AreaQuery' && step.op !== 'HitWindow') ||
          step.start === undefined ||
          step.start <= cast.frame
        )
          continue
        const area = w.projectArea(cast, step)
        if (area)
          telegraphs.push({
            area,
            progress: (cast.frame + 1) / step.start,
            remaining: step.start - cast.frame,
            source: actor.id,
            label: cast.program.name,
          })
      }
    }
    return telegraphs
  }
  return { tick, stop: halt, warnings }
}
