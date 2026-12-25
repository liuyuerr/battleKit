import type { Bullet, Cast } from './model'

type CancelReason = Exclude<Cast['endReason'], 'finish' | undefined>

/** The live count changes before any callbacks. Keep indices stable for the entire
 * traversal, including cancellation nested inside a hit or a trace listener. */
export class ProjectilePool {
  readonly items: Bullet[] = []
  private removed = 0
  private depth = 0

  constructor(private readonly finish: (b: Bullet, reason: string | undefined, forced: boolean) => void) {}

  get size() {
    return this.items.length - this.removed
  }

  private leave() {
    if (--this.depth || !this.removed) return
    let n = 0
    for (const b of this.items) if (!b.removed) this.items[n++] = b
    this.items.length = n
    this.removed = 0
  }

  advance(travel: (b: Bullet) => void) {
    if (!this.size) return
    this.depth++
    try {
      // Children emitted by a projectile start travelling on the next world tick.
      const count = this.items.length
      for (let i = 0; i < count; i++) {
        const b = this.items[i]
        if (!b.removed) travel(b)
      }
    } finally {
      this.leave()
    }
  }

  cancel(cast: Cast, reason: CancelReason) {
    if (!this.size) return
    const voluntary = reason === 'move' || reason === 'skill'
    this.depth++
    try {
      // Release every sibling before the first synchronous end notification.
      const cancelled: Bullet[] = []
      for (const b of this.items) {
        if (b.removed || b.cast !== cast) continue
        const rule =
          voluntary && b.def.onCancel && b.def.onCancel !== 'inherit' ? b.def.onCancel : b.def.onInterrupt
        if (rule !== 'destroy') continue
        b.removed = true
        this.removed++
        cancelled.push(b)
      }
      for (const b of cancelled) this.finish(b, reason, true)
    } finally {
      this.leave()
    }
  }

  /** May run from input, contact or a nested expiry callback, even outside advance(). */
  detonate(b: Bullet) {
    this.depth++
    try {
      this.end(b, 'detonate')
    } finally {
      this.leave()
    }
  }

  /** Inside a traversal only. A forced end never generates .expire. */
  end(b: Bullet, reason?: string, forced = false) {
    if (b.removed) return
    b.removed = true
    this.removed++
    this.finish(b, reason, forced)
  }
}
