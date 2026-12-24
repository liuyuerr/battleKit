import { Fragment, type CSSProperties, type MouseEvent } from 'react'
import { Link2, Search, X } from 'lucide-react'
import { linkStatus, type TimelineItem, type TriggerPoint, type Clip, PAD } from './layout'

type Scope = '全部' | '关联' | '未触发'
export type Filter = { query: string; scope: Scope }
export function matches(item: TimelineItem, filter: Filter) {
  if (item.locked) return false
  if (filter.scope !== '全部' && !item.link) return false
  if (filter.scope === '未触发' && linkStatus(item) !== '未触发') return false
  const text = [
    item.label,
    item.id,
    item.track,
    item.op,
    item.commandName,
    item.link?.source,
    item.link?.signal,
    linkStatus(item),
  ]
    .join(' ')
    .toLowerCase()
  return filter.query
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .every((word) => text.includes(word))
}
export function Finder({
  filter,
  update,
  close,
  first,
  total,
}: {
  filter: Filter
  update: (filter: Filter) => void
  close: () => void
  first: () => void
  total: number
}) {
  return (
    <div className="bktl-bar bktl-search">
      <label>
        <Search size={14} />
        <input
          autoFocus
          type="search"
          aria-label="查找时间轴事件"
          placeholder="名称、ID、命令或触发源"
          value={filter.query}
          onChange={(e) => update({ ...filter, query: e.target.value })}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Escape') {
              e.preventDefault()
              close()
            }
            if (e.key === 'Enter') {
              e.preventDefault()
              first()
            }
          }}
        />
        <small aria-live="polite">{total} 项</small>
      </label>
      <div className="bktl-scopes">
        {(['全部', '关联', '未触发'] as const).map((scope) => (
          <button
            type="button"
            key={scope}
            aria-pressed={scope === filter.scope}
            onClick={() => update({ ...filter, scope })}
          >
            {scope}
          </button>
        ))}
      </div>
      <button type="button" aria-label="退出时间轴搜索" title="返回完整时间轴" onClick={close}>
        <X size={16} />
      </button>
    </div>
  )
}

type Props = {
  clip: Clip
  unit: number
  width: number
  top: number
  selected: boolean
  onActivate: (point: TriggerPoint | undefined, additive: boolean) => void
}
export function LinkedClip({ clip, unit, width, top, selected, onActivate }: Props) {
  const { item } = clip
  const link = item.link!
  const { points, signal, source } = link
  const status = linkStatus(item)
  const at = item.start * unit
  const left = width - at < Math.min(250, at)
  // Keep the name readable at low zoom. Closely spaced occurrences are dots below it.
  const next = points.slice(1).find((p) => p.column * unit - at >= 136)
  const right = next ? next.column * unit - 10 : width
  const room = Math.max(0, (left ? at : right - at) - 10)
  const active = points.length > 0
  const label = link.local ? '局部帧' : '世界帧'
  const describe = (point?: TriggerPoint) =>
    [
      item.label,
      source,
      signal,
      point
        ? label + ' ' + point.worldFrame + (point.count > 1 ? ' · 同帧 ' + point.count + ' 次' : '')
        : status + (link.unanchored ? ' · 无固定帧' : ' · 位置仅参考触发源'),
      points.length > 1 ? '共 ' + points.length + ' 个触发帧' : '',
      link.incomplete ? '预演记录不完整' : '',
      '点击编辑，时间跟随触发源',
    ]
      .filter(Boolean)
      .join(' · ')
  const activate = (e: MouseEvent, point?: TriggerPoint) => {
    e.stopPropagation()
    onActivate(point, e.shiftKey || e.ctrlKey || e.metaKey)
  }
  // Retain every occurrence in the data. At low zoom omit overlapping hit targets.
  let last = at
  return (
    <Fragment>
      <button
        type="button"
        className="bktl-clip bktl-linked"
        aria-pressed={selected}
        data-event-id={item.id}
        data-link={signal}
        data-fired={active}
        data-muted={!!item.disabled}
        data-locked="false"
        data-side={left ? 'left' : 'right'}
        data-point="true"
        data-world-frame={link.local ? undefined : item.worldFrame}
        title={describe(points[0])}
        aria-label={describe(points[0])}
        style={
          { '--bktl-tint': item.color, top, left: at + PAD - 7, width: 14, height: clip.h } as CSSProperties
        }
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => activate(e, points[0])}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <i className="bktl-link-pin" data-anchor={!link.unanchored}>
          <Link2 size={12} />
        </i>
        <span className="bktl-linked-label" style={{ maxWidth: room }}>
          <span>{item.label}</span>
          <small>{status}</small>
        </span>
      </button>
      {points.slice(1).map((point, index) => {
        const x = point.column * unit
        if (x - last < 12) return null
        last = x
        const free = (points[index + 2]?.column * unit || width) - x - 20
        const show = free >= 56 && (left || x - at >= 136)
        return (
          <button
            type="button"
            key={point.worldFrame}
            data-repeat-of={item.id}
            className="bktl-occurrence"
            data-detail={show}
            title={describe(point)}
            aria-label={describe(point)}
            style={
              {
                '--bktl-tint': item.color,
                top: show ? top : top + clip.h - 5,
                height: show ? clip.h : 10,
                left: x + PAD - 6,
              } as CSSProperties
            }
            onPointerDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            onClick={(e) => activate(e, point)}
          >
            {show && (
              <span className="bktl-linked-label" style={{ maxWidth: free }}>
                {free >= 92 && <span>{item.label.split(' · ')[0]}</span>}
                <small>
                  {link.local ? 'F' : 'W'}
                  {point.worldFrame}
                </small>
              </span>
            )}
          </button>
        )
      })}
    </Fragment>
  )
}
