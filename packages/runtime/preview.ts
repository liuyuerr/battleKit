import { compile } from '../compiler'
import { World } from './world'
import type { InputKey, Program, WorldOptions } from './model'
import type { Skill } from '../schema/model'

export interface Drill extends WorldOptions {
  autoInput?: boolean
  interruptAt?: number
  face?: 1 | -1
  positions?: { id: number; x: number; z: number }[]
  keys?: Record<number, InputKey[]>
  incomingAt?: number
}

/** Each seek replays actual local ticks from the same state. No state interpolation. */
export class Preview {
  program: Program
  world!: World
  constructor(
    public skill: Skill,
    public drill: Drill = {},
    program = compile(skill),
  ) {
    this.program = program
    this.reset()
  }
  reset() {
    const { skill, drill } = this
    const w = (this.world = new World({
      targets: skill.demo?.targets,
      distance: skill.demo?.distance,
      ...drill,
    }))
    for (const p of drill.positions ?? []) {
      const actor = w.actors.find((a) => a.id === p.id)
      if (actor) {
        actor.x = p.x
        actor.z = p.z
      }
    }
    for (const p of w.players) {
      p.facing = drill.face ?? 1
      w.cast(this.program, p)
    }
    return this
  }
  /** Replaying the same inputs for a subsequent cast does not reset the world clock. */
  step(inputStart = 0) {
    const t = this.world.time + 1 - inputStart
    const keys: InputKey[] = this.drill.keys?.[t]?.slice() ?? []
    if (this.drill.autoInput !== false) {
      for (const i of this.skill.demo?.inputs ?? [])
        if (t >= i.start && t < i.endExclusive && !keys.includes(i.key)) keys.push(i.key)
    }
    this.world.step(
      keys,
      t === (this.drill.incomingAt ?? this.skill.demo?.incomingAt),
      t === this.drill.interruptAt,
    )
    return this
  }
  seek(frame: number) {
    if (!Number.isSafeInteger(frame) || frame < 0 || frame > 36000)
      throw new RangeError('预览帧应为 0～36000 的整数')
    if (frame < this.world.time) this.reset()
    while (this.world.time < frame) this.step()
    return this
  }
  summary() {
    const w = this.world
    return {
      skill: this.skill.id,
      frames: w.time + 1,
      ...w.stats,
      remainingProjectiles: w.activeProjectiles,
      units: w.actors.map((a) => ({
        id: a.id,
        hp: a.hp,
        x: +a.x.toFixed(4),
        z: +a.z.toFixed(4),
        buffs: a.statuses.map((b) => ({ id: b.id, stacks: b.stacks, expires: b.expires })),
      })),
    }
  }
}
