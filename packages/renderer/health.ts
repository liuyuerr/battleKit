import type { Actor, Effect } from '../runtime/model'

const trailTicks = 12
const holdTicks = 3
type HealthEvent = Pick<Effect, 't' | 'target' | 'cue' | 'value'>

// Rebuild from the same chronological, post-mitigation events on every draw.
// A seek, a skipped render or a new world must give the same edge as continuous play.
export class HealthTrails {
  private readonly pending = new Map<number, number>()

  sample(time: number, effects: readonly HealthEvent[]) {
    if (this.pending.size) this.pending.clear()
    for (const e of effects) {
      if (e.target === undefined || e.value <= 0) continue
      const age = time - e.t
      if (age < 0 || age >= trailTicks) continue
      if (e.cue === 'damage') {
        // Each hit fades on its own clock. A later hit must not restart the older loss.
        const remaining = Math.min(1, (trailTicks - age) / (trailTicks - holdTicks))
        const loss = this.pending.get(e.target) ?? 0
        this.pending.set(e.target, loss + e.value * remaining)
      } else if (e.cue === 'healNumber') {
        const loss = this.pending.get(e.target)
        if (loss) this.pending.set(e.target, Math.max(0, loss - e.value))
      }
    }
  }

  edge(a: Pick<Actor, 'id' | 'hp' | 'maxHp'>) {
    return Math.min(a.maxHp, a.hp + (this.pending.get(a.id) ?? 0))
  }
}
