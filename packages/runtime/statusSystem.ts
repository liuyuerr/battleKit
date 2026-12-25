import type { Actor, Cast, Command, Status } from './model'
import type { BattleOutput } from './output'
import type { HitEvent } from './combat'
import type { World } from './world'
import { statusControl, type Control } from './rules'
import { matchesOwner, eligible, grant, expireLayers, takeLayers, tickLayers } from './status'

interface StatusHooks {
  resists(kind: Control, target: Actor, c: Cast, step: Command<'AddBuff'>): string | undefined
  rejected(c: Cast, step: Command<'AddBuff'>, target: Actor, reason: string): void
  resolveHit(event: HitEvent, label: string, signal: boolean): void
  stopCast(target: Actor, reason: 'interrupt'): void
  warn(c: Cast, message: string): void
}

/** Status callbacks can reenter combat, remove layers and interrupt the caster. */
export class StatusSystem {
  constructor(
    private readonly world: World,
    private readonly output: BattleOutput,
    private readonly hooks: StatusHooks,
  ) {}
  apply(c: Cast, s: Command<'AddBuff'>, target: Actor, rangeRatio?: number) {
    const id = s.buff,
      def = c.program.buffs[id]
    const control = statusControl(def)
    const reason =
      (control && this.hooks.resists(control, target, c, s)) || this.world.rules.buff?.(def, target, c, s)
    if (reason) return this.hooks.rejected(c, s, target, reason)
    let state = target.statuses.find((b) => matchesOwner(b, c, id))
    if (
      (target.team !== c.actor.team && target.has('invulnerable')) ||
      (state && (def.refresh === 'ignore' || (state.stacks === def.maxStacks && def.overflow === 'ignore')))
    ) {
      this.output.log(c, 'blocked', s.id, target, '状态未生效')
      this.world.raise(c, s.id + '.blocked', { target })
      return
    }
    if (!state) {
      if (target.statuses.length >= 96) {
        this.hooks.warn(c, '目标状态数量超限')
        return
      }
      state = {
        id,
        owner: target,
        cast: c,
        def,
        stacks: 0,
        expires: 0,
        nextTick: def.interval ? this.world.time + def.interval : Infinity,
        layers: [],
        amount: 0,
        shield: 0,
      }
      target.statuses.push(state)
    }
    const prev = state.stacks
    grant(state, c, s, this.world.time, this.world.battle.snapshot(c, s, target, def))
    if (def.moveRate && def.maxStacks === 1)
      state.moveScale =
        rangeRatio !== undefined && s.nearMoveScale !== undefined
          ? s.nearMoveScale + (1 - s.nearMoveScale) * rangeRatio
          : 1
    const crossed = prev < def.maxStacks && state.stacks === def.maxStacks
    this.output.log(c, 'add', s.id, target, def.name, state.stacks, def.element, state)
    if (def.kind === 'stun' || def.kind === 'freeze') target.vx = target.vz = 0
    if (def.kind === 'stun' && target.cast?.active) this.hooks.stopCast(target, 'interrupt')
    if ((def.kind === 'root' || def.kind === 'stun' || def.kind === 'freeze') && target.pose === 'run')
      target.pose = 'idle'
    const context = { target, buff: state }
    this.world.raise(c, s.id + '.applied', context)
    this.world.raise(c, 'buff.' + id + '.applied', context)
    if (!crossed || state.stacks !== def.maxStacks || !target.statuses.includes(state)) return
    if (def.scope === 'skill') this.world.raise(c, 'buff.' + id + '.full', context)
    if (!target.statuses.includes(state)) return
    if (def.consumeOnFull) this.drop(state, 'remove', 'full')
    if (def.fullPower)
      this.hooks.resolveHit(
        {
          time: this.world.time,
          cast: c,
          step: s,
          stepId: 'full',
          target,
          caster: c.actor,
          element: def.element,
          source: 'full',
          power: def.fullPower,
          flat: 0,
          scale: 1,
          buff: state,
        },
        def.name + '满层',
        false,
      )
  }

  update(a: Actor) {
    // Timers normally have no work. Copy only the potentially due suffix before callbacks mutate it.
    let first = 0
    while (first < a.statuses.length) {
      const b = a.statuses[first]
      if (this.world.time >= b.expires || this.world.time >= b.nextTick) break
      first++
    }
    if (first === a.statuses.length) return
    for (const b of a.statuses.slice(first)) {
      if (!a.statuses.includes(b)) continue
      const d = b.def
      if (this.world.time >= b.expires) {
        const previous = b.stacks
        const count = expireLayers(b, this.world.time)
        if (count === previous) {
          this.drop(b, 'expire')
          continue
        }
        if (d.scope !== 'skill')
          this.output.log(b.cast, 'expire', b.id, a, d.name, count, d.element, b, 'partial')
      }
      if (this.world.time < b.nextTick) continue
      for (const hit of tickLayers(b, this.world.time)) {
        if (!a.alive || !a.statuses.includes(b)) break
        this.output.log(hit.cast, 'tick', b.id, a, d.name, hit.count, d.element, b, 'tick')
        if (d.tickCue !== 'none') this.output.fx(hit.cast, d.tickCue, a, d.element, 13, 0.4)
        if (d.dotPower || d.dotFlat)
          this.hooks.resolveHit(
            {
              time: this.world.time,
              cast: hit.cast,
              stepId: 'dot',
              caster: hit.cast.actor,
              target: a,
              element: d.element,
              source: 'tick',
              power: d.dotPower,
              flat: d.dotFlat,
              scale: hit.count,
              amount: hit.damage,
              buff: b,
            },
            d.name,
            false,
          )
        if (d.scope === 'skill' && a.statuses.includes(b))
          this.world.raise(b.cast, 'buff.' + b.id + '.tick', { target: a, point: a, buff: b, source: 'tick' })
      }
    }
  }

  consume(c: Cast, s: Command<'RemoveBuff' | 'SettleBuff'>, target: Actor) {
    const settle = s.op === 'SettleBuff'
    if (settle && target.has('invulnerable')) {
      this.output.log(c, 'blocked', s.id, target, '无敌')
      this.world.raise(c, s.id + '.blocked', { target })
      return
    }
    const changes: Array<{ b: Status; count: number; removed: boolean }> = []
    let damage = 0,
      count = 0
    const max = s.stacks || Infinity
    // Reserve every selected layer before calling any external listener, including remove callbacks.
    for (const b of target.statuses.slice()) {
      if (!eligible(b, c, s) || (settle && !b.def.dotPower && !b.def.dotFlat)) continue
      const part = takeLayers(b, c, max - count, s.source === 'all')
      if (!part.count) continue
      if (part.removed) target.statuses.splice(target.statuses.indexOf(b), 1)
      damage += part.damage
      count += part.count
      changes.push({ b, ...part })
      if (count === max) break
    }
    if (!count) return
    for (const { b, count: n, removed } of changes) {
      this.output.log(
        c,
        'remove',
        b.id,
        target,
        b.def.name,
        n,
        b.def.element,
        b,
        settle ? 'settle' : s.stacks ? 'consume' : 'remove',
        removed,
      )
    }
    if (settle) {
      damage = Math.round(damage * s.factor)
      const first = changes[0].b
      this.output.log(
        c,
        'settle',
        s.id,
        target,
        '提前结算',
        damage,
        first.def.element,
        first,
        'settle',
        changes[0].removed,
        count,
      )
      if (damage > 0)
        this.hooks.resolveHit(
          {
            time: this.world.time,
            cast: c,
            step: s,
            stepId: s.id,
            caster: c.actor,
            target,
            element: first.def.element,
            source: 'settle',
            power: 0,
            flat: 0,
            scale: 1,
            amount: damage,
            buff: first,
          },
          '提前结算',
          true,
        )
      this.world.raise(c, s.id + '.settled', { target, point: target })
    }
    for (const { b, removed } of changes) {
      if (removed && b.def.scope === 'skill')
        this.world.raise(b.cast, 'buff.' + b.id + '.remove', { target, buff: b })
    }
    if (!settle) this.world.raise(c, s.id + '.removed', { target })
  }
  drop(b: Status, kind: 'expire' | 'remove', reason: string = kind) {
    const index = b.owner.statuses.indexOf(b)
    if (index < 0) return
    b.owner.statuses.splice(index, 1)
    this.output.log(b.cast, kind, b.id, b.owner, b.def.name, b.stacks, b.def.element, b, reason, true)
    if (b.def.scope === 'skill')
      this.world.raise(b.cast, 'buff.' + b.id + '.' + kind, { target: b.owner, buff: b })
  }
}
