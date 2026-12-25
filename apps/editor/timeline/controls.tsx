import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react'
import {
  AudioLines,
  Radio,
  Shield,
  CircleDot,
  Clapperboard,
  ClipboardPaste,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  Footprints,
  GitBranch,
  Layers3,
  Link2,
  LockKeyhole,
  Maximize,
  Minus,
  Pause,
  Camera,
  Moon,
  Search,
  Plus,
  Send,
  Sparkles,
  Target,
  Trash2,
  Zap,
} from 'lucide-react'
import { clamp, RULER, type TimelineItem } from './layout'
import type { TimelineProps } from './index'
import type { TimelineClock } from './clock'

const icons = {
  动画: Clapperboard,
  顿帧: Pause,
  震屏: Camera,
  暗化: Moon,
  状态结果: CircleDot,
  生命变化: Zap,
  控制结果: Shield,
  受击预演: Shield,
  命令信号: Radio,
  位移: Footprints,
  判定: Crosshair,
  投射物: Send,
  状态: CircleDot,
  连段: Link2,
  表现: Sparkles,
  逻辑: GitBranch,
  音效: AudioLines,
}

type ToolProps = Pick<
  TimelineProps,
  'duration' | 'durationLabel' | 'onDuration' | 'onAdd' | 'onCopy' | 'onPaste' | 'onDelete'
> & {
  minDuration: number
  frame: number
  active: boolean
  track?: string
  maxZoom: number
  zoom: number
  onZoom: (level: number) => void
  onFind: () => void
  links: number
}

export function Toolbar({
  duration,
  durationLabel,
  minDuration,
  frame,
  active,
  track,
  zoom,
  maxZoom,
  onZoom,
  onFind,
  links,
  onDuration,
  onAdd,
  onCopy,
  onPaste,
  onDelete,
}: ToolProps) {
  const progress = maxZoom > 1 ? (100 * Math.log(zoom)) / Math.log(maxZoom) : 0
  return (
    <div className="bktl-bar">
      <div className="bktl-tools" role="group" aria-label="事件编辑">
        <button
          type="button"
          className="bktl-add"
          title={frame >= duration ? '请先选择动作帧' : '添加事件'}
          disabled={frame >= duration}
          aria-label="添加事件"
          onClick={() => onAdd(track, frame)}
        >
          <Plus size={15} strokeWidth={2.3} />
          <span>添加事件</span>
        </button>
        <button
          type="button"
          className="bktl-find"
          title={'搜索时间轴事件 · ' + links + ' 个关联事件'}
          aria-label="搜索时间轴事件"
          onClick={onFind}
        >
          <Search size={14} />
          <span>查找事件</span>
        </button>
        <i className="bktl-divider" />
        <button
          type="button"
          disabled={!active}
          title="复制所选事件"
          aria-label="复制所选事件"
          onClick={onCopy}
        >
          <Copy size={14} />
        </button>
        <button
          type="button"
          title="粘贴至当前帧"
          aria-label="粘贴至当前帧"
          disabled={frame >= duration}
          onClick={() => onPaste(frame)}
        >
          <ClipboardPaste size={15} />
        </button>
        <button
          type="button"
          className="bktl-delete"
          disabled={!active}
          title="删除所选事件"
          aria-label="删除所选事件"
          onClick={onDelete}
        >
          <Trash2 size={15} />
        </button>
      </div>
      <div className="bktl-tools">
        <label className="bktl-duration">
          <span>动作</span>
          {onDuration ? (
            <input
              key={duration}
              type="number"
              inputMode="numeric"
              min={minDuration}
              max={1800}
              step={1}
              defaultValue={duration}
              title={`时长范围 ${minDuration}–1800 帧`}
              aria-label={durationLabel ?? '技能总帧数'}
              onFocus={(e) => e.currentTarget.select()}
              onKeyDown={(e) => {
                if (e.key === 'Escape') e.currentTarget.value = String(duration)
                if (e.key === 'Enter' || e.key === 'Escape') {
                  e.stopPropagation()
                  e.preventDefault()
                  e.currentTarget.blur()
                }
              }}
              onBlur={(e) => {
                const n = e.currentTarget.valueAsNumber
                const value = Number.isFinite(n) ? clamp(Math.round(n), minDuration, 1800) : duration
                e.currentTarget.value = String(duration)
                if (duration !== value) onDuration(value)
              }}
            />
          ) : (
            <b>{duration}</b>
          )}
          <span>帧</span>
        </label>
        <i className="bktl-divider" />
        <button
          type="button"
          disabled={zoom <= 1}
          title="缩小时间轴"
          aria-label="缩小时间轴"
          onClick={() => onZoom(zoom / 1.5)}
        >
          <Minus size={15} />
        </button>
        <input
          className="bktl-slider"
          type="range"
          min="0"
          max="100"
          value={progress}
          step="any"
          disabled={maxZoom <= 1}
          aria-label="时间轴缩放"
          aria-valuetext={Math.round(zoom * 100) + '%'}
          title={`时间轴缩放 ${Math.round(zoom * 100)}%`}
          style={{ '--bktl-progress': progress + '%' } as CSSProperties}
          onChange={(e) => onZoom(Math.pow(maxZoom, e.currentTarget.valueAsNumber / 100))}
        />
        <button
          type="button"
          disabled={zoom >= maxZoom}
          title="放大时间轴"
          aria-label="放大时间轴"
          onClick={() => onZoom(zoom * 1.5)}
        >
          <Plus size={15} />
        </button>
        <button
          type="button"
          title="适配完整时间轴"
          aria-label="适配完整时间轴"
          onClick={() => onZoom(1)}
          className="bktl-fit"
        >
          <Maximize size={14} />
        </button>
      </div>
    </div>
  )
}

type RulerProps = {
  clock: TimelineClock
  worldFrame?: number
  onSeekWorld?: TimelineProps['onSeekWorld']
  trackCount: number
  tail?: TimelineProps['tail']
  frame: number
  duration: number
  unit: number
  major: number
  scrollX: number
  width: number
  onPointerDown: (e: PointerEvent<HTMLDivElement>) => void
  onSeek: (frame: number) => void
}

export function Ruler({
  clock,
  worldFrame,
  onSeekWorld,
  trackCount,
  tail,
  frame,
  duration,
  unit,
  major,
  scrollX,
  width,
  onPointerDown,
  onSeek,
}: RulerProps) {
  const labels = []
  const start = Math.max(0, Math.floor((scrollX - 64) / unit / major)) * major
  const end = Math.min(duration, (scrollX + width + 64) / unit)
  const offset = frame * unit
  const actionLength = duration - (tail?.length ?? 0)
  const worldTick = (column: number) =>
    tail && column >= actionLength ? tail.worldStart + column - actionLength : clock.heldWorld(column)
  const text = (column: number) =>
    worldTick(column) === undefined ? String(clock.action(column)) : 'W' + worldTick(column)
  const labelWidth = text(frame).length >= 4 ? 44 : 32
  const badge = clamp(offset, labelWidth / 2 - 10, duration * unit - labelWidth / 2 + 10)
  for (let tick = start; tick <= end; tick += major) {
    if (Math.abs(tick * unit - badge) < labelWidth / 2 + 13) continue
    labels.push(
      <span
        key={tick}
        className="bktl-tick"
        data-tail={tick >= actionLength && !!tail}
        style={{ left: tick * unit }}
      >
        {text(tick)}
      </span>,
    )
  }
  const keyboard = (e: KeyboardEvent) => {
    const coarse = e.shiftKey ? major : 1
    const next = {
      ArrowLeft: frame - coarse,
      ArrowRight: frame + coarse,
      ArrowDown: frame - 1,
      ArrowUp: frame + 1,
      PageUp: frame + major,
      PageDown: frame - major,
      Home: 0,
      End: duration - 1,
    }[e.key]
    if (next !== undefined) {
      e.preventDefault()
      e.stopPropagation()
      // Multiple F columns can resolve to the same W. A single arrow step must
      // still leave that W in both directions, including after a fast sweep.
      if (worldFrame !== undefined && onSeekWorld && e.key.startsWith('Arrow'))
        onSeekWorld(worldFrame + next - frame)
      else onSeek(clamp(next, 0, duration - 1))
    }
  }
  return (
    <div className="bktl-ruler-row" style={{ height: RULER }}>
      <div className="bktl-caption">
        <Layers3 size={14} /> 轨道 <span>{trackCount}</span>
      </div>
      <div
        className="bktl-ruler"
        role="slider"
        aria-label="播放帧"
        aria-valuemin={0}
        aria-valuemax={duration - clock.extra - 1}
        aria-valuenow={clock.action(frame)}
        aria-valuetext={
          frame >= actionLength
            ? '动作结束后，世界帧 ' + worldTick(frame)
            : '动作帧 ' +
              clock.action(frame) +
              (clock.heldWorld(frame) !== undefined ? '，世界帧 ' + clock.heldWorld(frame) : '')
        }
        tabIndex={0}
        onKeyDown={keyboard}
        onPointerDown={onPointerDown}
      >
        <div className="bktl-ruler-scale">
          {clock.holds.map((h) => (
            <span
              key={h.column}
              className="bktl-hold"
              data-slow={h.slow}
              style={{ left: h.column * unit, width: h.ticks * unit }}
            />
          ))}
          {labels}
          <span className="bktl-cursor-tag" style={{ left: badge, width: labelWidth }}>
            {text(frame)}
          </span>
          <span className="bktl-cursor-tip" style={{ left: offset }} />
        </div>
      </div>
    </div>
  )
}

type CaptionProps = {
  name: string
  items: TimelineItem[]
  selected: boolean
  onToggle?: TimelineProps['onToggle']
}

export function TrackCaption({ name, items, selected, onToggle }: CaptionProps) {
  const Icon = Object.prototype.hasOwnProperty.call(icons, name) ? icons[name as keyof typeof icons] : Target
  const allOff = items.every((e) => e.disabled)
  const toggle = `${allOff ? '启用' : '停用'}「${name}」轨道`
  return (
    <div className="bktl-caption bktl-track-name" data-selected={selected} data-muted={allOff}>
      <Icon size={14} color={items[0].color} />
      <span
        title={
          name === '受击预演'
            ? '敌人的模拟来袭结果。可在训练参数里关闭模拟来袭。'
            : name === '生命变化'
              ? '根据当前训练站位和属性预演，移动目标会重新计算。只读，不写入技能。'
              : name
        }
      >
        {name === '生命变化' ? '血量预演' : name}
      </span>
      {items.every((k) => k.locked) ? (
        <LockKeyhole size={12} aria-label="模拟结果" />
      ) : (
        onToggle && (
          <button
            type="button"
            aria-label={toggle}
            title={toggle}
            aria-pressed={!allOff}
            onClick={() => onToggle(items.map((item) => item.id))}
          >
            {allOff ? <EyeOff size={13} /> : <Eye size={13} />}
          </button>
        )
      )}
    </div>
  )
}

export function ClipFace({
  item,
  width,
  labelRoom,
  labelLeft,
}: {
  item: TimelineItem
  width: number
  labelRoom: number
  labelLeft: boolean
}) {
  const point = item.endExclusive === undefined
  const outside = (point || width < 35) && labelRoom >= (point && !item.locked ? 6 : 22)
  return (
    <>
      {point ? (
        <i className="bktl-key" />
      ) : (
        <span className="bktl-fill">
          {!outside && width >= 19 && (
            <span className="bktl-label">
              {item.locked && <LockKeyhole size={10} />}
              {item.label}
            </span>
          )}
        </span>
      )}
      {outside && (
        <span className="bktl-outside" data-left={labelLeft} style={{ width: labelRoom }}>
          {item.locked && <LockKeyhole size={10} />}
          {item.label}
        </span>
      )}
      {!point && !item.locked && width >= 9 && (
        <>
          <span className="bktl-edge" data-edge="left" />
          <span className="bktl-edge" data-edge="right" />
        </>
      )}
    </>
  )
}
