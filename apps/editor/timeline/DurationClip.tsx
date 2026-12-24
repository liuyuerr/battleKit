import { Fragment, type CSSProperties, type PointerEvent } from 'react'
import { Link2 } from 'lucide-react'
import { clamp, labelWidth, linkStatus, PAD, type Clip, type TriggerPoint } from './layout'

type Props = {
  clip: Clip
  top: number
  at: number
  ticks: number
  duration: number
  unit: number
  selected: boolean
  onActivate: (point: TriggerPoint | undefined, additive: boolean) => void
  onEdit: (event: PointerEvent<HTMLButtonElement>) => void
  onTrim: (event: PointerEvent<HTMLButtonElement>) => void
  onKeyboardTrim: (ticks: number) => void
}

/** World-frame effects have an editable duration even when the start depends on a hit. */
export function DurationClip({
  clip,
  top,
  at,
  ticks,
  duration,
  unit,
  selected,
  onActivate,
  onEdit,
  onTrim,
  onKeyboardTrim,
}: Props) {
  const { item } = clip
  const link = item.link
  const points = link?.points ?? []
  // Only replace the generated suffix. Authors can use frame numbers in their own names.
  const caption = (includeTicks: boolean) =>
    item.op === 'PlayCue'
      ? item.label
      : item.label.replace(/ · \d+ 帧(?= ×\d+$|$)/, includeTicks ? ' · ' + ticks + ' 帧' : '')
  const label = caption(true)
  const active = points.length > 0
  let previousEnd = 0
  return (
    <>
      {(active ? points : [undefined]).map((point, i) => {
        const start = point?.column ?? at
        const x = start * unit
        const end = (points[i + 1]?.column ?? duration) * unit
        // A new occurrence can start before the previous one is finished.
        // Keep each bar and its trim handle at the true length, reserving label space only up to the next start.
        const w = Math.max(3, Math.min(ticks, duration - start) * unit)
        const visible = Math.min(w, end - x)
        const primary = i === 0
        const status = point && !primary ? 'W' + point.worldFrame : linkStatus(item)
        const right = link ? end - x - w - 9 : clip.labelLeft ? 0 : clip.labelRoom
        const left = link ? x - previousEnd - 9 : clip.labelLeft ? clip.labelRoom : 0
        previousEnd = x + w
        const needed = labelWidth(label) + (link ? labelWidth(status) + 45 : 28)
        const inside = visible >= needed || (visible >= Math.max(left, right) && visible > 32)
        const showTicks = !inside && visible >= 64
        const side = inside ? 'inside' : left > right && right < needed ? 'left' : 'right'
        const available = inside ? visible - 12 : Math.max(0, side === 'left' ? left : right)
        const when = point
          ? '世界帧 ' + point.worldFrame + (point.count > 1 ? ' · 同帧 ' + point.count + ' 次' : '')
          : link
            ? status + (link.unanchored ? ' · 无固定帧' : ' · 仅参考来源位置')
            : '动作帧 ' + (item.actionStart ?? item.start)
        const desc = [
          label,
          link?.source,
          link?.signal,
          when,
          '持续 ' + ticks + ' 帧 · ' + Math.round((ticks * 1000) / 60) + ' ms',
          points.length > 1 ? '共 ' + points.length + ' 个触发帧' : '',
          link?.incomplete ? '预演记录不完整' : '',
          link ? '起点跟随触发源' : '拖动主体调整起点',
          '拖右端调整时长',
        ]
          .filter(Boolean)
          .join(' · ')
        const style = {
          '--bktl-tint': item.color,
          top,
          left: PAD + x,
          width: w,
          height: clip.h,
        } as CSSProperties
        return (
          <Fragment key={i}>
            <button
              type="button"
              className={
                'bktl-duration-clip ' +
                (primary ? 'bktl-clip' : 'bktl-effect-repeat') +
                (link ? ' bktl-linked' : '')
              }
              aria-pressed={selected}
              data-event-id={primary ? item.id : undefined}
              data-repeat-of={primary ? undefined : item.id}
              data-link={link?.signal}
              data-fired={link ? active : undefined}
              data-side={side}
              data-world-frame={point?.worldFrame}
              data-ticks={ticks}
              data-muted={!!item.disabled}
              data-locked="false"
              data-point="false"
              data-op={item.op}
              title={desc}
              aria-label={desc}
              style={style}
              onPointerDown={(e) => (link ? e.stopPropagation() : onEdit(e))}
              onClick={(e) => {
                e.stopPropagation()
                if (link || e.detail === 0) onActivate(point, e.shiftKey || e.ctrlKey || e.metaKey)
              }}
              onDoubleClick={(e) => {
                e.stopPropagation()
                if (!link) onActivate(undefined, false)
              }}
            >
              <span className="bktl-effect-fill">
                {link && !inside && visible >= 23 && <Link2 size={13} />}
                {showTicks && <small>{ticks} 帧</small>}
              </span>
              {available >= 16 && (
                <span className="bktl-linked-label" style={{ maxWidth: available }}>
                  {link && (inside || visible < 23) && available > 62 && <Link2 size={12} />}
                  <span>{showTicks ? caption(false) : label}</span>
                  {status && available > 72 && <small>{status}</small>}
                </span>
              )}
            </button>
            {primary && (
              <button
                type="button"
                role="slider"
                className="bktl-duration-grip"
                data-trim-id={item.id}
                aria-label={item.label + ' · 调整持续帧数'}
                aria-valuemin={1}
                aria-valuemax={300}
                aria-valuenow={ticks}
                title={'拖动调整持续帧数 · ' + ticks + ' 帧'}
                style={{ ...style, left: PAD + x + w - Math.min(6, w * 0.28), width: 9 }}
                onPointerDown={onTrim}
                onClick={(e) => e.stopPropagation()}
                onDoubleClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  const direction = ['ArrowUp', 'ArrowRight'].includes(e.key)
                    ? 1
                    : ['ArrowDown', 'ArrowLeft'].includes(e.key)
                      ? -1
                      : 0
                  if (!direction) return
                  e.preventDefault()
                  e.stopPropagation()
                  onKeyboardTrim(clamp(ticks + direction * (e.shiftKey ? 10 : 1), 1, 300))
                }}
              />
            )}
          </Fragment>
        )
      })}
    </>
  )
}
