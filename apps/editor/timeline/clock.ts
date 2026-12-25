import type { TimelineItem } from './layout'

type Hold = { action: number; column: number; world: number; ticks: number; slow: boolean }

/** Keep skipped branches editable. Only a repeated pose adds columns, each at its own world tick. */
export class TimelineClock {
  readonly holds: Hold[] = []
  extra = 0

  hold(action: number, world: number, slow = false) {
    const current = this.holds.at(-1)
    // The same F can receive hit stop and later resume at a slow rate.
    if (current && current.action === action && current.slow === slow) current.ticks++
    else this.holds.push({ action, column: action + this.extra, world: world - 1, ticks: 1, slow })
    this.extra++
  }

  column(action: number, world?: number) {
    let column = action
    for (const hold of this.holds) {
      if (action < hold.action) break
      if (action === hold.action) {
        if (world === undefined || world <= hold.world) break
        column += Math.min(hold.ticks, world - hold.world)
        continue
      }
      column += hold.ticks
    }
    return column
  }

  action(column: number) {
    let frame = column
    for (const hold of this.holds) {
      if (column <= hold.column) break
      frame -= Math.min(hold.ticks, column - hold.column)
    }
    return frame
  }

  heldWorld(column: number) {
    for (const hold of this.holds) {
      if (column <= hold.column) break
      if (column <= hold.column + hold.ticks) return hold.world + column - hold.column
    }
  }

  /** A hold starts after the original pose. Only the repeated ticks count towards its duration. */
  holdAt(world: number) {
    return this.holds.find((h) => !h.slow && world > h.world && world <= h.world + h.ticks)
  }
}

export const actionOnly = new TimelineClock()

/** Display copies never become editing targets. A physical duration is already in world frames. */
export function projectTime(item: TimelineItem, clock: TimelineClock): TimelineItem {
  if (!clock.extra) return item
  const link = item.link
  return {
    ...item,
    actionStart: item.start,
    start: clock.column(item.start, item.worldFrame),
    endExclusive: item.endExclusive === undefined ? undefined : clock.column(item.endExclusive),
    link: link && {
      ...link,
      points: link.points.map((p) => ({ ...p, column: clock.column(p.column, p.worldFrame) })),
    },
  }
}
