import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as Pointer,
} from 'react'
import { Plus } from 'lucide-react'
import { ClipFace, Ruler, Toolbar, TrackCaption } from './controls'
import { Finder, LinkedClip, matches, type Filter } from './linked'
import { actionOnly, projectTime, type TimelineClock } from './clock'
import { DurationClip } from './DurationClip'
import {
  after,
  bounds,
  boxBetween,
  clamp,
  editClips,
  intersects,
  layout,
  PAD,
  RULER,
  scaleSteps,
  type Edit,
  type Patch,
  type Rect,
  type TimelineItem,
  type TriggerPoint,
} from './layout'
import './timeline.css'
import './linked.css'
import './duration.css'

export type { TimelineItem }
export type TimelineProps = {
  title?: string
  durationLabel?: string
  resizeTail?: boolean
  items: TimelineItem[]
  duration: number
  tail?: { worldStart: number; length: number }
  frame: number
  clock?: TimelineClock
  worldFrame?: number
  onTicks?: (id: string, ticks: number) => void
  selection: string[]
  onSelect: (ids: string[]) => void
  onSeek: (frame: number) => void
  onSeekWorld?: (worldFrame: number) => void
  onResult?: (item: TimelineItem) => void
  onChange: (patches: Patch[]) => void
  onAdd: (track?: string, frame?: number) => void
  onDelete: () => void
  onCopy: () => void
  onPaste: (frame: number) => void
  onToggle?: (ids: string[]) => void
  onDuration?: (duration: number) => void
}

type Point = { x: number; y: number }
type Operation =
  | { mode: 'seek'; lastFrame: number }
  | { mode: 'ticks'; item: TimelineItem }
  | { mode: 'select'; additive: boolean; touch: boolean }
  | { mode: 'edit'; action: Edit; targets: TimelineItem[]; item: TimelineItem; click?: string[] }
type Gesture = Operation & {
  origin: Point
  pointer: number
  dx: number
  dy: number
  moved: boolean
  capture: HTMLElement
}
type Preview = {
  box?: Rect
  ids?: string[]
  edits?: Patch[]
  readout?: string
  duration?: { id: string; ticks: number }
}

function toggle(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter((k) => k !== id) : [...ids, id]
}

function caption(item: Pick<TimelineItem, 'start' | 'endExclusive'>) {
  return item.endExclusive === undefined
    ? `第 ${item.start} 帧`
    : `${item.start} – ${item.endExclusive - 1} 帧 · ${item.endExclusive - item.start} 帧`
}

export default function Timeline(props: TimelineProps) {
  const { items: sourceItems, selection, onSelect, onChange, onToggle, onAdd, clock = actionOnly } = props
  const items = useMemo(() => sourceItems.map((i) => projectTime(i, clock)), [sourceItems, clock])
  const sources = useMemo(() => new Map(sourceItems.map((i) => [i.id, i])), [sourceItems])
  const actionLength = Math.max(1, Math.trunc(props.duration))
  const duration = actionLength + clock.extra + (props.tail?.length ?? 0)
  const logical = clamp(Math.trunc(props.frame), 0, duration - clock.extra - 1)
  const frame = clock.column(logical, props.worldFrame)
  function onSeek(column: number) {
    const world = clock.heldWorld(column)
    if (world !== undefined && props.onSeekWorld) props.onSeekWorld(world)
    else props.onSeek(clock.action(column))
  }
  const viewport = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const scrolling = useRef(0)
  const [preview, setPreview] = useState<Preview>({})
  const [filter, setFilter] = useState<Filter>()
  const visible = useMemo(
    () => (filter ? items.filter((item) => matches(item, filter)) : items),
    [items, filter],
  )
  const [viewWidth, setViewWidth] = useState(760)
  const [scrollX, setScrollX] = useState(0)
  // A long status can outlast a short action by hundreds of frames. Keep the action editable.
  const [zoomSetting, setZoom] = useState(() => Math.max(1, duration / (actionLength * 2)))
  const anchor = useRef<{ time: number; offset: number } | null>(null)
  const previous = useRef(frame)
  const names = viewWidth < 460 ? 86 : viewWidth < 740 ? 104 : 116
  const fitWidth = Math.max(1, viewWidth - names - 2 * PAD)
  const maxZoom = Math.max(1, (48 * duration) / fitWidth)
  const zoom = Math.min(zoomSetting, maxZoom)
  const unit = (fitWidth * zoom) / duration
  const { major, minor } = scaleSteps(unit)
  const { tracks, height } = useMemo(() => layout(visible, unit, duration), [visible, unit, duration])
  const chosen = new Set(preview.ids ?? selection)
  const edits = new Map(preview.edits?.map((edit) => [edit.id, edit]))
  const selected = sourceItems.filter((item) => chosen.has(item.id))
  const track = selected.every((i) => i.track === selected[0].track) ? selected[0]?.track : undefined
  const minDuration = sourceItems.reduce(
    (last, item) =>
      item.locked || item.link
        ? last
        : Math.max(
            last,
            props.resizeTail && item.endExclusive === actionLength ? item.start + 1 : after(item),
          ),
    1,
  )

  useLayoutEffect(() => {
    const el = viewport.current!
    const measure = () => {
      if (el.clientWidth) setViewWidth(el.clientWidth)
    }
    const observer = new ResizeObserver(measure)
    measure()
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Keep the tick under the zoom anchor stationary. During playback only follow
  // when the playhead has actually left the visible interval.
  useLayoutEffect(() => {
    const el = viewport.current!
    if (anchor.current) {
      const { time, offset } = anchor.current
      el.scrollLeft = time * unit - offset
      anchor.current = null
    } else if (previous.current !== frame && !gesture.current) {
      const x = frame * unit - el.scrollLeft
      if (x < 0 || x > fitWidth) el.scrollLeft = frame * unit - fitWidth * 0.25
    }
    previous.current = frame
    setScrollX(el.scrollLeft)
  }, [zoomSetting, frame, unit, fitWidth])

  // A result, trigger search or the inspector can select a clip outside the current viewport.
  function reveal(item: TimelineItem, column = item.start) {
    const el = viewport.current
    if (!el) return
    const clip = tracks.find((row) => row.name === item.track)?.clips.find((c) => c.item.id === item.id)
    if (!clip) return
    if (clip.y < el.scrollTop || clip.y + clip.h + RULER > el.scrollTop + el.clientHeight)
      el.scrollTop = Math.max(0, clip.y - (el.clientHeight - RULER - clip.h) / 2)
    const x = column * unit
    if (x < el.scrollLeft || x > el.scrollLeft + fitWidth) el.scrollLeft = Math.max(0, x - fitWidth * 0.3)
  }
  // The default inspector selection is often a hit window. Open new skills at the top tracks.
  const previousSelection = useRef<string | undefined>(selected[0]?.link ? undefined : selection[0])
  const previousFilter = useRef<Filter | undefined>(undefined)
  useLayoutEffect(() => {
    const id = selection.length === 1 ? selection[0] : undefined
    const queryChanged = previousFilter.current !== filter
    const selectionChanged = previousSelection.current !== id
    previousSelection.current = id
    previousFilter.current = filter
    if (gesture.current || (!selectionChanged && !queryChanged)) return
    const item = id && visible.find((i) => i.id === id)
    if (item) reveal(item)
    // Following a link from the inspector should also reveal a source outside the current filter.
    else if (filter && !queryChanged && id && items.some((i) => i.id === id)) setFilter(undefined)
    else if (queryChanged && visible.length) reveal(visible[0])
  }, [selection, items, visible, filter, unit])
  function activate(item: TimelineItem, point?: TriggerPoint, additive = false) {
    onSelect(additive ? toggle(selection, item.id) : [item.id])
    if (additive) return
    previousSelection.current = item.id
    reveal(item, point?.column)
    if (point && props.onSeekWorld) props.onSeekWorld(point.worldFrame)
    else if (point || !item.link) onSeek(point?.column ?? item.start)
  }
  function find(next?: Filter) {
    if (viewport.current) viewport.current.scrollTop = 0
    setFilter(next)
  }

  function changeZoom(next: number, pointerOffset?: number) {
    const el = viewport.current
    const level = clamp(next, 1, maxZoom)
    if (!el || gesture.current || level === zoom) return
    const head = frame * unit - el.scrollLeft
    const offset = pointerOffset ?? (head >= 0 && head <= fitWidth ? head : fitWidth / 2)
    anchor.current = { time: (el.scrollLeft + offset) / unit, offset }
    setZoom(level)
  }

  useEffect(() => {
    const el = viewport.current!
    function wheel(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        const x = e.clientX - el.getBoundingClientRect().left - names - PAD
        changeZoom(zoom * Math.pow(1.15, -Math.sign(e.deltaY)), clamp(x, 0, fitWidth))
      } else if (e.shiftKey && !e.deltaX && zoom > 1) {
        e.preventDefault()
        el.scrollLeft += e.deltaY
      }
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [zoom, names, unit, fitWidth, maxZoom])

  function local(x: number, y: number) {
    const el = viewport.current!
    const rect = el.getBoundingClientRect()
    return {
      x: x - rect.left + el.scrollLeft - names - PAD,
      y: y - rect.top + el.scrollTop - RULER,
    }
  }

  function tick(point: Point) {
    return clamp(Math.round(point.x / unit), 0, duration - 1)
  }

  function start(e: Pointer<HTMLElement>, op: Operation) {
    if (e.button !== 0 || !e.isPrimary || gesture.current) return false
    const origin = local(e.clientX, e.clientY)
    e.currentTarget.setPointerCapture(e.pointerId)
    gesture.current = {
      ...op,
      origin,
      pointer: e.pointerId,
      capture: e.currentTarget,
      moved: false,
      dx: e.clientX,
      dy: e.clientY,
    }
    return true
  }

  function edit(e: Pointer<HTMLButtonElement>, displayed: TimelineItem) {
    e.stopPropagation()
    const item = sources.get(displayed.id)!
    if (item.locked && props.onResult) {
      props.onResult(item)
      return
    }
    const action = ((e.target as HTMLElement).dataset.edge ?? 'move') as Edit
    const additive = e.shiftKey || e.ctrlKey || e.metaKey
    const picked = chosen.has(item.id)
    const ids = additive ? toggle(selection, item.id) : [item.id]
    // A drag of a selected body preserves the group. A trim only edits its own clip.
    const group = picked ? selected : additive ? [...selected, item] : [item]
    const targets = item.locked ? [] : action === 'move' ? group : [item]
    // Re-select on click so the author can return from a linked resource to its event.
    const click = picked ? ids : undefined
    if (start(e, { mode: 'edit', action, targets, item, click }) && !picked) onSelect(ids)
  }

  function update(g: Gesture, x: number, y: number, commit: boolean) {
    const pos = local(x, y)
    if (!g.moved) g.moved = Math.hypot(x - g.dx, y - g.dy) > 3
    if (g.mode === 'seek') {
      const next = tick(pos)
      if (next !== g.lastFrame) {
        onSeek(next)
        g.lastFrame = next
      }
    } else if (g.mode === 'ticks') {
      const ticks = clamp(g.item.ticks! + Math.round((pos.x - g.origin.x) / unit), 1, 300)
      const id = g.item.id
      if (commit) {
        if (ticks !== g.item.ticks) props.onTicks?.(id, ticks)
        onSelect([id])
      } else
        setPreview({
          duration: { id, ticks },
          readout: '持续 ' + ticks + ' 帧 · ' + Math.round((ticks * 1000) / 60) + ' ms',
        })
    } else if (g.mode === 'edit') {
      if (g.moved && g.targets.length) {
        const from = Math.round(g.origin.x / unit)
        const to = from + Math.round((pos.x - g.origin.x) / unit)
        const patches = editClips(g.targets, g.action, clock.action(to) - clock.action(from), actionLength)
        if (commit) {
          if (patches.length) onChange(patches)
        } else {
          const focus = patches.find((p) => p.id === g.item.id) ?? g.item
          setPreview({ edits: patches, readout: caption(focus) })
        }
      } else if (commit && !g.moved && g.click) {
        onSelect(g.click)
      }
    } else if (g.moved && !g.touch) {
      const box = boxBetween(g.origin, {
        x: clamp(pos.x, -PAD, duration * unit + PAD),
        y: clamp(pos.y, 0, height),
      })
      const ids = new Set(g.additive ? selection : [])
      for (const row of tracks) {
        for (const clip of row.clips) {
          if (!clip.item.locked && intersects(box, clip)) ids.add(clip.item.id)
        }
      }
      if (commit) onSelect([...ids])
      else setPreview({ box, ids: [...ids] })
    } else if (commit && !g.moved) {
      if (!g.additive) onSelect([])
      onSeek(tick(pos))
    }
  }

  function move(e: Pointer<HTMLDivElement>) {
    const g = gesture.current
    if (!g || g.pointer !== e.pointerId) return
    const { clientX: x, clientY: y } = e
    update(g, x, y, false)
    cancelAnimationFrame(scrolling.current)
    if (!g.moved || (g.mode === 'select' && g.touch) || (g.mode === 'edit' && !g.targets.length)) return
    // Continue dragging when the pointer reaches a viewport edge.
    const el = viewport.current!
    const rect = el.getBoundingClientRect()
    const edge = (p: number, lo: number, hi: number) => clamp(p < lo ? p - lo : p > hi ? p - hi : 0, -14, 14)
    const dx = edge(x, rect.left + names + 8, rect.left + el.clientWidth - 8)
    const dy = g.mode === 'select' ? edge(y, rect.top + RULER + 8, rect.top + el.clientHeight - 8) : 0
    if (!dx && !dy) return
    function scroll() {
      if (!g || gesture.current !== g) return
      const oldX = el.scrollLeft,
        oldY = el.scrollTop
      el.scrollLeft += dx
      el.scrollTop += dy
      if (oldX === el.scrollLeft && oldY === el.scrollTop) return
      update(g, x, y, false)
      scrolling.current = requestAnimationFrame(scroll)
    }
    scrolling.current = requestAnimationFrame(scroll)
  }

  function reset() {
    const g = gesture.current
    if (!g) return
    gesture.current = null
    cancelAnimationFrame(scrolling.current)
    if (g.capture.hasPointerCapture(g.pointer)) g.capture.releasePointerCapture(g.pointer)
    setPreview({})
  }

  function cancelPointer(e: Pointer) {
    if (e.pointerId === gesture.current?.pointer) reset()
  }

  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') reset()
    }
    window.addEventListener('keydown', escape)
    window.addEventListener('blur', reset)
    return () => {
      cancelAnimationFrame(scrolling.current)
      window.removeEventListener('keydown', escape)
      window.removeEventListener('blur', reset)
    }
  }, [])

  const vars = {
    '--bktl-names': names + 'px',
    '--bktl-pad': PAD + 'px',
    '--bktl-major': major * unit + 'px',
    '--bktl-minor': minor * unit + 'px',
    '--bktl-cursor': frame * unit + 'px',
  } as CSSProperties

  return (
    <section className="bk-timeline" aria-label={props.title ?? '技能时间轴'} style={vars}>
      {filter ? (
        <Finder
          filter={filter}
          update={find}
          close={() => find()}
          total={visible.length}
          first={() => {
            const item = visible[0]
            if (item) activate(item, item.link?.points[0])
          }}
        />
      ) : (
        <Toolbar
          {...props}
          duration={actionLength}
          frame={logical}
          minDuration={minDuration}
          active={selected.length > 0}
          track={track}
          zoom={zoom}
          maxZoom={maxZoom}
          onZoom={changeZoom}
          onFind={() => find({ scope: '全部', query: '' })}
          links={items.filter((i) => i.link).length}
        />
      )}
      {preview.readout && <span className="bktl-readout">{preview.readout}</span>}
      <div
        ref={viewport}
        className="bktl-viewport"
        onScroll={(e) => setScrollX(e.currentTarget.scrollLeft)}
        onPointerMove={move}
        onPointerCancel={cancelPointer}
        onLostPointerCapture={cancelPointer}
        onPointerUp={(e) => {
          const g = gesture.current
          if (g?.pointer !== e.pointerId) return
          update(g, e.clientX, e.clientY, true)
          reset()
        }}
      >
        <div className="bktl-content" style={{ width: names + 2 * PAD + unit * duration }}>
          <Ruler
            clock={clock}
            worldFrame={props.worldFrame}
            onSeekWorld={props.onSeekWorld}
            trackCount={tracks.length}
            frame={frame}
            tail={props.tail}
            duration={duration}
            unit={unit}
            major={major}
            scrollX={scrollX}
            width={fitWidth}
            onSeek={onSeek}
            onPointerDown={(e) => {
              const current = tick(local(e.clientX, e.clientY))
              if (start(e, { mode: 'seek', lastFrame: current })) onSeek(current)
            }}
          />
          <div className="bktl-rows" style={{ minHeight: height }}>
            <div className="bktl-grid">
              {clock.holds.map((h) => (
                <div
                  key={h.column}
                  className="bktl-hold"
                  data-slow={h.slow}
                  style={{ left: h.column * unit, width: h.ticks * unit }}
                />
              ))}
              {props.tail && (
                <div className="bktl-tail" style={{ left: (actionLength + clock.extra) * unit }}>
                  {props.tail.length * unit > 98 && <span>动作结束 · 结算</span>}
                </div>
              )}
            </div>
            {tracks.map((row) => (
              <div className="bktl-row" key={row.name} style={{ height: row.height }}>
                <TrackCaption
                  name={row.name}
                  items={row.clips.map((c) => c.item)}
                  selected={row.clips.some((c) => chosen.has(c.item.id))}
                  onToggle={filter ? undefined : onToggle}
                />
                <div
                  className="bktl-lane"
                  data-track={row.name}
                  onPointerDown={(e) =>
                    start(e, {
                      mode: 'select',
                      additive: e.shiftKey || e.ctrlKey || e.metaKey,
                      touch: e.pointerType === 'touch',
                    })
                  }
                  onDoubleClick={(e) => {
                    const at = clock.action(tick(local(e.clientX, e.clientY)))
                    if (!row.clips[0]?.item.locked && at < actionLength) onAdd(row.name, at)
                  }}
                >
                  {row.clips.map((clip) => {
                    const item = clip.item
                    const patch = edits.get(item.id)
                    if (item.ticks && props.onTicks)
                      return (
                        <DurationClip
                          key={item.id}
                          clip={clip}
                          top={clip.y - row.top}
                          at={patch ? clock.column(patch.start) : item.start}
                          ticks={preview.duration?.id === item.id ? preview.duration.ticks : item.ticks}
                          duration={duration}
                          unit={unit}
                          selected={chosen.has(item.id)}
                          onActivate={(point, additive) => activate(item, point, additive)}
                          onEdit={(e) => edit(e, item)}
                          onTrim={(e) => {
                            e.stopPropagation()
                            start(e, { mode: 'ticks', item })
                          }}
                          onKeyboardTrim={(n) => props.onTicks?.(item.id, n)}
                        />
                      )
                    if (item.link)
                      return (
                        <LinkedClip
                          key={item.id}
                          clip={clip}
                          unit={unit}
                          width={unit * duration}
                          top={clip.y - row.top}
                          selected={chosen.has(item.id)}
                          onActivate={(point, additive) => activate(item, point, additive)}
                        />
                      )
                    const { x, w } = patch ? bounds(projectTime({ ...item, ...patch }, clock), unit) : clip
                    const source = sources.get(item.id)!
                    const moment =
                      item.worldFrame !== undefined ? '世界帧 ' + item.worldFrame : caption(patch ?? source)
                    const desc = `${item.label} · ${moment}${item.locked ? ' · 模拟结果，选择以查看来源' : ''}${item.disabled ? ' · 已停用' : ''}`
                    return (
                      <button
                        type="button"
                        key={item.id}
                        title={desc}
                        aria-label={desc}
                        aria-pressed={chosen.has(item.id)}
                        className="bktl-clip"
                        data-event-id={item.id}
                        data-locked={!!item.locked}
                        data-point={item.endExclusive === undefined}
                        data-muted={!!item.disabled}
                        data-moving={!!patch}
                        style={
                          {
                            '--bktl-tint': item.color,
                            left: x + PAD,
                            top: clip.y - row.top,
                            width: w,
                            height: clip.h,
                          } as CSSProperties
                        }
                        onPointerDown={(e) => edit(e, item)}
                        onClick={(e) => {
                          if (e.detail === 0) {
                            if (item.locked && props.onResult) {
                              props.onResult(item)
                              return
                            }
                            onSelect(
                              e.shiftKey || e.ctrlKey || e.metaKey ? toggle(selection, item.id) : [item.id],
                            )
                          }
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation()
                          onSeek(item.start)
                        }}
                      >
                        <ClipFace
                          item={item}
                          width={w}
                          labelRoom={patch ? 0 : clip.labelRoom}
                          labelLeft={clip.labelLeft}
                        />
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
            <div className="bktl-overlay">
              <i className="bktl-playhead" />
              {preview.box && (
                <div
                  className="bktl-marquee"
                  style={{
                    left: preview.box.x,
                    top: preview.box.y,
                    width: preview.box.w,
                    height: preview.box.h,
                  }}
                />
              )}
            </div>
          </div>
        </div>
      </div>
      {tracks.length === 0 && filter && <div className="bktl-none">没有匹配的事件</div>}
      {tracks.length === 0 && !filter && (
        <button className="bktl-first" type="button" onClick={() => onAdd(undefined, logical)}>
          <Plus size={15} /> 添加第一个事件
        </button>
      )}
    </section>
  )
}
