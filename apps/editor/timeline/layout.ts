export type TriggerPoint = { column: number; worldFrame: number; count: number }
export type TimelineLink = {
  signal: string
  source: string
  points: TriggerPoint[]
  incomplete?: boolean
  unanchored?: boolean
  local?: boolean
}
export type TimelineItem = {
  id: string
  label: string
  track: string
  start: number
  actionStart?: number
  endExclusive?: number
  /** Presentation time measured by the world clock. Never persisted as an action interval. */
  ticks?: number
  color: string
  disabled?: boolean
  kind?: 'cue' | 'event' | 'region'
  locked?: boolean
  owner?: string
  buff?: string
  worldFrame?: number
  op?: string
  commandName?: string
  /** Timing follows the source. Authoring actions still address the original id. */
  link?: TimelineLink
}

export type Patch = Pick<TimelineItem, 'id' | 'start' | 'endExclusive'>
export type Edit = 'move' | 'left' | 'right'
export type Rect = { x: number; y: number; w: number; h: number }
export type Clip = Rect & { item: TimelineItem; labelRoom: number; labelLeft: boolean }

export const ROW = 32
export const RULER = 28
export const PAD = 14
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
export const after = (item: TimelineItem) => item.endExclusive ?? item.start + 1

export function linkStatus(item: TimelineItem) {
  const link = item.link
  if (!link) return ''
  if (item.disabled) return '已停用'
  if (!link.points.length) return link.incomplete ? '未预演' : '未触发'
  const prefix = link.local ? 'F' : 'W'
  return (
    prefix +
    link.points[0].worldFrame +
    (link.points.length > 1 ? ' ×' + link.points.length : '') +
    (link.incomplete ? '…' : '')
  )
}

/** All times are integer ticks. The right edge is an exclusive boundary, never a playable tick. */
export function editClips(items: TimelineItem[], mode: Edit, delta: number, duration: number): Patch[] {
  if (!Number.isFinite(delta)) return []
  const editable = items.filter((item) => !item.locked && !item.link)
  if (editable.length === 0) return []
  const ticks = Math.round(delta)
  if (mode !== 'move') {
    const { id, start, endExclusive } = editable[0]
    if (endExclusive === undefined) return []
    if (mode === 'left') {
      const next = clamp(start + ticks, 0, endExclusive - 1)
      return next === start ? [] : [{ id, start: next, endExclusive }]
    }
    const next = clamp(endExclusive + ticks, start + 1, duration)
    return next === endExclusive ? [] : [{ id, start, endExclusive: next }]
  }

  // Clamp once for the entire selection, preserving its spacing at either boundary.
  let offset = ticks
  for (const item of editable) offset = clamp(offset, -item.start, duration - after(item))
  if (offset === 0) return []
  return editable.map(({ id, start, endExclusive }) =>
    endExclusive === undefined
      ? { id, start: start + offset }
      : { id, start: start + offset, endExclusive: endExclusive + offset },
  )
}

export function bounds(item: Pick<TimelineItem, 'start' | 'endExclusive' | 'ticks'>, unit: number) {
  if (item.ticks !== undefined) return { x: item.start * unit, w: item.ticks * unit }
  if (item.endExclusive === undefined) return { x: item.start * unit - 6, w: 12 }
  return { x: item.start * unit + 0.5, w: Math.max(4, (item.endExclusive - item.start) * unit - 1) }
}

// Estimate the caption in CSS pixels. Bound the reservation for long custom names.
export function labelWidth(label: string) {
  let width = 0
  for (const char of label) width += char.charCodeAt(0) > 255 ? 12 : 6
  return width
}
function captionSpace(item: TimelineItem, w: number) {
  if (item.endExclusive !== undefined || item.link || item.locked) return 0
  const width = labelWidth(item.label)
  if (item.ticks && w >= width + 28) return 0
  return Math.min(width + (item.ticks ? 26 : 6), 186)
}

/** Pack rows by painted width. Keep the draggable bounds aligned with the original tick. */
export function layout(items: TimelineItem[], unit: number, duration: number) {
  const groups = new Map<string, TimelineItem[]>()
  for (const item of items) {
    const rows = groups.get(item.track)
    if (rows) rows.push(item)
    else groups.set(item.track, [item])
  }
  let y = 0
  const tracks = Array.from(groups, ([name, group]) => {
    const top = y
    const lanes: Clip[][] = []
    const ends: number[] = []
    const clips: Clip[] = []
    group.sort((a, b) => a.start - b.start || after(b) - after(a))
    for (const item of group) {
      const { x, w } = bounds(item, unit)
      const space = captionSpace(item, w)
      const remaining = duration * unit - x - w
      const labelLeft = space > 0 && remaining < space && remaining < x
      const begin = labelLeft ? x - space : x
      // A signal can fire repeatedly. Reserve its lane for the label and later ticks.
      let row = item.link
        ? -1
        : lanes.findIndex((lane, index) => {
            const last = lane[lane.length - 1]
            return !last.item.link && ends[index] <= begin && after(last.item) <= item.start
          })
      if (row < 0) {
        row = lanes.length
        lanes.push([])
      }
      ends[row] = x + w + (labelLeft ? 0 : space)
      const labelRoom = labelLeft ? Math.max(0, Math.min(x, space) - 6) : 0
      const clip = { item, x, w, y: top + row * ROW + 5, h: ROW - 10, labelRoom, labelLeft }
      lanes[row].push(clip)
      clips.push(clip)
    }
    // Narrow clips can label themselves in the free space before the next clip.
    for (const lane of lanes) {
      lane.forEach((clip, i) => {
        if (clip.labelLeft) return
        const next = lane[i + 1]
        const edge = next ? next.x - (next.labelLeft ? next.labelRoom + 6 : 0) : duration * unit
        clip.labelRoom = Math.max(0, edge - clip.x - clip.w - 6)
      })
    }
    const height = lanes.length * ROW
    y += height
    return { name, clips, top, height }
  })
  return { tracks, height: y }
}

export function boxBetween(a: { x: number; y: number }, b: { x: number; y: number }): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }
}

export function intersects(a: Rect, b: Rect) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

export function scaleSteps(unit: number) {
  const minTicks = 43 / unit
  const major =
    [1, 2, 5, 10, 15, 20, 30, 60, 120, 300, 600, 1200, 1800, 3600, 7200].find((n) => n >= minTicks) ??
    Math.ceil(minTicks / 3600) * 3600
  const parts = [5, 4, 3, 2].find((n) => major % n === 0 && (major * unit) / n >= 5) ?? 1
  return { major, minor: major / parts }
}
