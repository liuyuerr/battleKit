import type { ProjectileCommand } from '../compiler'
import { TICKS } from '../schema/model'
import { advancePath, isAirborneMotion } from './flight'
import { RAD, clamp, dist2, sweep } from './geometry'
import type {
  Actor,
  Bullet,
  Cast,
  Command,
  Context,
  FlightPath,
  Point,
  ProjectileState,
  WorldPoint,
} from './model'
import type { BattleOutput } from './output'
import { acquire, moveAction, validLock } from './projectileActions'
import { ProjectilePool } from './projectilePool'
import { candidates, queryFor } from './targeting'
import { waveInbound, waveRadius, sweepWave } from './wave'
import type { World } from './world'

interface ProjectileHooks {
  exhausted(): boolean
  spend(c: Cast): boolean
  warn(c: Cast, message: string): void
  opponents(actor: Actor): Actor[]
  nearest(from: Point, purpose: 'homing', c: Cast, s: Command<'SpawnProjectile'>): Actor | undefined
  hit(shot: Bullet, a: Actor, emitter?: Context['emitter'], ratio?: number): void
  requestHit(c: Cast, s: ProjectileCommand<'HitEvent'>, target: Actor, ctx: Context, shot: Bullet): void
}

/** One pool per world. The launcher resolves sockets and anchors before handing off the flight. */
export class ProjectileSystem {
  constructor(
    private readonly world: World,
    private readonly output: BattleOutput,
    private readonly hooks: ProjectileHooks,
  ) {}
  private shotSeq = 0
  readonly pool = new ProjectilePool((b, reason, forced) => {
    this.output.endProjectile(b, forced)
    this.output.log(
      b.cast,
      'projectileEnd',
      b.step.id,
      b.cast.actor,
      b.def.name,
      b.hits,
      b.def.element,
      { from: b, shot: b, forced },
      reason,
    )
    if (!forced) this.world.raise(b.cast, b.step.id + '.expire', { point: b })
  })

  advance() {
    this.pool.advance(this.travel)
  }

  launch(
    c: Cast,
    s: Command<'SpawnProjectile'>,
    p: WorldPoint,
    center?: Point,
    path?: FlightPath,
    target?: Point,
    mount?: Bullet['mount'],
  ) {
    const def = c.program.projectiles[s.projectile]
    // Fan angles are local to the launcher. Mirroring the stage flips X only, never depth.
    const facing = target && target.x !== p.x ? (target.x < p.x ? -1 : 1) : c.facing
    const aim = target ? Math.atan2(target.z - p.z, Math.abs(target.x - p.x)) : 0
    let n = 0
    for (let i = 0; i < s.count; i++) {
      if (this.pool.size >= this.world.options.spawnLimit) {
        this.hooks.warn(c, '投射物总数超限')
        break
      }
      const frac = s.count === 1 ? 0 : s.spread === 360 ? i / s.count : i / (s.count - 1) - 0.5
      const local = aim + frac * s.spread * RAD
      const angle = facing < 0 ? Math.PI - local : local
      const x = Math.cos(local) * facing,
        z = Math.sin(local)
      const b: Bullet = {
        id: ++this.shotSeq,
        cast: c,
        def,
        step: s,
        x: p.x,
        z: p.z,
        angle,
        launchFacing: facing,
        mount,
        start: this.world.time,
        age: 0,
        dx: (x * def.speed) / TICKS,
        dz: (z * def.speed) / TICKS,
        x0: p.x,
        z0: p.z,
        hits: 0,
        last: new Map(),
        removed: false,
      }
      if (path) {
        b.path = path
        b.y = p.y
        b.dx = 0
        b.dz = 0
      } else if (p.y !== 0 || (s.socket && s.anchor !== 'point' && s.anchor !== 'world')) b.y = p.y
      if (def.motion === 'wave') {
        const radius = waveRadius(def, 0)
        b.wave = { radius, previous: radius, inbound: waveInbound(def, 0), relative: new Map() }
        if (center && def.followCenter) b.orbit = { owner: center, x: p.x - center.x, z: p.z - center.z }
        b.dx = b.dz = 0
      }
      if (def.motion === 'orbit') {
        if (center) b.orbit = { owner: center, x: p.x - center.x, z: p.z - center.z }
        b.x = p.x + x * def.orbitRadius
        b.z = p.z + z * def.orbitRadius
      }
      if (def.actions) b.action = { id: def.startAction!, frame: -1 }
      this.pool.items.push(b)
      n++
    }
    this.world.stats.projectiles += n
    this.world.stats.peakProjectiles = Math.max(this.world.stats.peakProjectiles, this.pool.size)
    this.output.log(c, 'spawn', s.id, c.actor, def.name, n, def.element, path ?? { from: p })
  }
  private travelWave(b: Bullet, wave: NonNullable<Bullet['wave']>) {
    const { cast: c, def, orbit } = b
    if (orbit) {
      b.dx = orbit.owner.x + orbit.x - b.x
      b.dz = orbit.owner.z + orbit.z - b.z
    }
    wave.previous = wave.radius
    wave.radius = waveRadius(def, b.age)
    wave.inbound = waveInbound(def, b.age)
    if (def.contact === false) return
    const leg = wave.inbound ? 1 : 0,
      cx = b.x + b.dx,
      cz = b.z + b.dz
    const query =
      this.world.rules.target || this.world.rules.candidates
        ? queryFor(this.world, 'projectile', { origin: { x: cx, z: cz } }, c, b.step)
        : undefined
    let hits: { e: Actor; t: number; ratio: number }[] | undefined
    const sweep = this.world.rules.waveSweep ?? sweepWave
    for (const e of query ? candidates(this.world, query) : this.hooks.opponents(c.actor)) {
      if (!e.alive || (this.world.rules.target && !this.world.rules.target(e, query!))) continue
      const x = e.x - cx,
        z = e.z - cz
      const prev = wave.relative.get(e.id)
      const consecutive = prev && prev.age === b.age - 1
      const x0 = consecutive ? prev.x : x,
        z0 = consecutive ? prev.z : z
      if (!prev) wave.relative.set(e.id, { x, z, age: b.age })
      else {
        prev.x = x
        prev.z = z
        prev.age = b.age
      }
      // Even a target that was hit outbound needs its last position on the turnaround tick.
      if (b.last.get(e.id) === leg) continue
      const dx = x - x0,
        dz = z - z0
      const t = sweep(x0, z0, dx, dz, wave.previous, wave.radius, def.radius + e.radius)
      if (!(t >= 0 && t <= 1)) continue
      const ratio = clamp(
        (Math.hypot(x0 + dx * t, z0 + dz * t) - def.waveStart) / (def.waveEnd - def.waveStart),
        0,
        1,
      )
      ;(hits ??= []).push({ e, t, ratio })
    }
    if (!hits) return
    hits.sort((a, d) => a.t - d.t || a.e.id - d.e.id)
    for (const { e, ratio, t } of hits) {
      if (b.removed || this.hooks.exhausted()) break
      if (!e.alive || b.last.get(e.id) === leg) continue
      b.last.set(e.id, leg)
      b.hits++
      const x = b.x,
        z = b.z,
        dx = b.dx,
        dz = b.dz,
        radius = wave.radius
      // Expose the actual contact to synchronous cancellation and inspection.
      b.dx = dx * t
      b.dz = dz * t
      b.x = x + b.dx
      b.z = z + b.dz
      wave.radius = wave.previous + (radius - wave.previous) * t
      this.hooks.hit(b, e, { x: cx, z: cz }, ratio)
      if (b.removed) return
      b.x = x
      b.z = z
      b.dx = dx
      b.dz = dz
      wave.radius = radius
    }
  }

  private lockProjectile(b: Bullet, state: ProjectileState) {
    const target = acquire(this.world, b, state)
    if (this.output.observed)
      this.output.log(
        b.cast,
        'targets',
        b.step.id,
        target ?? b.cast.actor,
        target ? '投射物锁定' : '投射物未找到目标',
        Number(!!target),
        b.def.element,
        { targets: target ? [target] : [], shot: b },
      )
  }

  private projectileCommands(b: Bullet, state: ProjectileState, rows?: ProjectileCommand[]) {
    if (!rows) return
    const c = b.cast
    for (const s of rows) {
      if (b.removed || !this.hooks.spend(c)) return
      switch (s.op) {
        case 'FindTarget':
          state.search = s
          this.lockProjectile(b, state)
          break
        case 'MoveProjectile':
          state.move = s
          if (s.mode === 'return') {
            state.target = undefined
            state.search = undefined
          }
          break
        case 'HitEvent':
          if (state.target?.alive)
            this.hooks.requestHit(
              c,
              s,
              state.target,
              { target: state.target, point: state.target, emitter: b },
              b,
            )
          break
        case 'PlayCue': {
          const at = state.event === 'hit' && state.target ? state.target : b
          this.output.playCue(c, s, at, state.target ?? c.actor, undefined, b)
          break
        }
        case 'EmitSignal': {
          const signal = b.step.id + '.' + s.signal
          this.output.log(c, 'signal', b.step.id, state.target ?? c.actor, signal, 0, b.def.element, {
            from: b,
            shot: b,
          })
          if (!b.removed) this.world.raise(c, signal, { point: b, emitter: b, target: state.target })
          break
        }
      }
    }
  }
  private advanceProjectile(b: Bullet, state: ProjectileState) {
    const owner = b.cast.actor
    if (state.pending) {
      state.id = state.pending
      state.pending = undefined
      state.frame = -1
      state.move = undefined
    }
    state.frame++
    state.event = undefined
    const a = b.def.actions![state.id]
    if (!owner.alive || this.world.getActor(owner.id) !== owner) {
      state.event = 'ownerLost'
      b.dx = b.dz = 0
      this.pool.end(b, 'ownerLost', true)
      return
    }
    if (!state.frame)
      this.output.log(b.cast, 'projectileAction', b.step.id, owner, a.name, a.duration, b.def.element, {
        from: b,
        shot: b,
      })
    if (state.move && state.frame >= state.move.endExclusive) state.move = undefined
    const rows = a.schedule[state.frame]
    this.projectileCommands(b, state, rows)
    if (b.removed) return
    if (state.move?.mode === 'track' && !validLock(this.world, b, state)) {
      state.target = undefined
      // Don't issue a second identical search on the acquisition tick.
      if (state.search?.reacquire && !rows?.includes(state.search)) this.lockProjectile(b, state)
    }
    if (!b.removed) moveAction(b, state, owner)
  }
  private exitProjectile(b: Bullet, state: ProjectileState) {
    const a = b.def.actions![state.id]
    if (!state.event && state.frame + 1 >= a.duration) state.event = 'end'
    const event = state.event
    if (!event || event === 'ownerLost') return
    this.projectileCommands(b, state, a.schedule[event])
    if (b.removed) return
    state.pending =
      event === 'hit' ? a.onHit : event === 'lost' ? a.onLost : event === 'arrive' ? a.onArrive : a.next
    return !state.pending
  }

  private travel = (b: Bullet) => {
    const { def, cast: c } = b
    const dt = def.speed / TICKS
    const state = b.action
    if (state) {
      this.advanceProjectile(b, state)
      if (b.removed) return
    } else if (b.path) advancePath(b, b.path)
    else if (def.motion === 'homing') {
      const nearest = this.hooks.nearest(b, 'homing', c, b.step)
      if (nearest) {
        const desired = Math.atan2(nearest.z - b.z, nearest.x - b.x)
        const turn = (Math.abs(def.degreesPerSecond) * RAD) / TICKS
        b.angle += clamp(Math.atan2(Math.sin(desired - b.angle), Math.cos(desired - b.angle)), -turn, turn)
        b.dx = Math.cos(b.angle) * dt
        b.dz = Math.sin(b.angle) * dt
      }
    } else if (def.motion === 'orbit') {
      b.angle += ((b.launchFacing ?? 1) * def.degreesPerSecond * RAD) / TICKS
      const anchor = b.orbit
      b.dx = (anchor ? anchor.owner.x + anchor.x : b.x0) + Math.cos(b.angle) * def.orbitRadius - b.x
      b.dz = (anchor ? anchor.owner.z + anchor.z : b.z0) + Math.sin(b.angle) * def.orbitRadius - b.z
    }
    b.age++
    // Airborne projectiles contact the ground only at landing.
    const landing = isAirborneMotion(def.motion)
    let finished = false
    if (b.wave) this.travelWave(b, b.wave)
    else if (
      def.contact !== false &&
      (!state || (state.move?.contact && !state.event && !b.removed)) &&
      (!landing || b.age === def.lifetime)
    ) {
      let list: { e: Actor; t: number }[] | undefined
      // Conservative swept bounds. Keep custom collision providers in control of their own geometry.
      const filter = this.world.rules.target,
        custom = this.world.rules.sweep
      const cx = b.x + b.dx * 0.5,
        cz = b.z + b.dz * 0.5
      const halfX = Math.abs(b.dx) * 0.5 + def.radius + 0.00002,
        halfZ = Math.abs(b.dz) * 0.5 + def.radius + 0.00002
      const query =
        filter || this.world.rules.candidates
          ? queryFor(this.world, 'projectile', { origin: b }, c, b.step)
          : undefined
      const lock = state?.move?.mode === 'track' ? state.target : undefined
      const pool = query ? candidates(this.world, query) : this.hooks.opponents(c.actor)
      const size = lock ? (!this.world.rules.candidates || pool.includes(lock) ? 1 : 0) : pool.length
      for (let i = 0; i < size; i++) {
        const e = lock ?? pool[i]
        if (!e.alive || (filter && !filter(e, query!))) continue
        if (!custom && (Math.abs(e.x - cx) > halfX + e.radius || Math.abs(e.z - cz) > halfZ + e.radius))
          continue
        const prior = b.last.get(e.id)
        if (!state && prior !== undefined && (!def.rehit || this.world.time - prior < def.rehit)) continue
        const t = landing
          ? dist2(e, { x: b.x + b.dx, z: b.z + b.dz }) <= (e.radius + def.radius) ** 2
            ? 1
            : Infinity
          : (custom ?? sweep)(b.x, b.z, b.dx, b.dz, e, e.radius + def.radius)
        if (t >= 0 && t <= 1) (list ??= []).push({ e, t })
      }
      if (list) {
        list.sort((a, d) => a.t - d.t || a.e.id - d.e.id)
        for (const { e, t } of list) {
          if (b.removed || this.hooks.exhausted()) break
          if (!e.alive) continue
          b.hits++
          const x = b.x,
            z = b.z,
            dx = b.dx,
            dz = b.dz
          b.dx = dx * t
          b.dz = dz * t
          b.x = x + b.dx
          b.z = z + b.dz
          if (state) {
            state.event = 'hit'
            state.target = e
            state.targetLife = e.deadAt
            this.hooks.hit(b, e, { x: b.x, z: b.z })
            break
          }
          b.last.set(e.id, this.world.time)
          this.hooks.hit(b, e)
          if (b.removed) break
          if (b.hits > def.pierce) {
            finished = true
            break
          }
          b.x = x
          b.z = z
          b.dx = dx
          b.dz = dz
        }
      }
    }
    if (!finished && !b.removed && state?.event !== 'hit') {
      b.x += b.dx
      b.z += b.dz
    }
    // Inspection also needs the last partial segment of a destroyed projectile.
    this.world.inspection?.travelled.push(b)
    if (b.removed) return
    if (finished) {
      this.pool.end(b)
      return
    }
    // Moving pulses carry a point, never a stale target. Do not tick on destructive contact.
    if (def.interval && b.age % def.interval === 0) {
      this.world.raise(c, b.step.id + '.pulse', { point: b, emitter: b })
    }
    // F0 is this projectile's first travel tick. Use its own position even when
    // the original action has already finished. Expiration follows the last tick.
    const events = def.frames?.[b.age - 1]
    if (events && !b.removed) {
      for (const name of events) {
        if (b.removed) break
        const signal = b.step.id + '.' + name
        this.output.log(c, 'signal', b.step.id, c.actor, signal, 0, def.element, { from: b })
        if (!b.removed) this.world.raise(c, signal, { point: b, emitter: b })
      }
    }
    if (b.removed) return
    const actionEnded = state && this.exitProjectile(b, state)
    if (b.removed) return
    // Preserve the legacy out-of-play margin and never cull a shot inside a larger arena.
    const { bounds } = this.world.options
    const outside =
      !b.path && (Math.abs(b.x) > Math.max(28, 2 * bounds.x) || Math.abs(b.z) > Math.max(22, 2 * bounds.z))
    if (actionEnded || b.age >= def.lifetime || outside) {
      const reason = state && (actionEnded ? state.event : b.age >= def.lifetime ? 'lifetime' : 'boundary')
      this.pool.end(b, reason)
    }
  }
}
