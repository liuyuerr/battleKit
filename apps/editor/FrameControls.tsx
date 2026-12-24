import { useEffect, useRef, useState, type ReactNode } from 'react'
import { StepBack, StepForward, Play, Pause } from 'lucide-react'
import { Tool } from './widgets'

/** Only the focused preview animates. Seeking always stops on the frame the author chose. */
export function usePlayback(total: number, fps: number, source: string, editing = false) {
  const [at, move] = useState(0)
  const autoplay = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const [active, start] = useState(() => !editing && autoplay())
  const frame = Math.min(at, Math.max(0, total - 1))
  const current = useRef(frame)
  current.current = frame
  useEffect(() => {
    if (!editing) {
      move(0)
      start(autoplay())
    }
  }, [source, total, editing])
  const playing = active && total > 1
  useEffect(() => {
    if (!playing) return
    const initial = current.current,
      time = performance.now()
    let raf = 0,
      previous = initial
    function tick(now: number) {
      const next = (initial + Math.floor((Math.max(0, now - time) * fps) / 1000)) % total
      if (next !== previous) {
        previous = next
        move(next)
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, source, total, fps])
  return {
    frame,
    total,
    playing,
    toggle: () => start(!playing),
    seek: (f: number) => {
      start(false)
      move((f + total) % total)
    },
  }
}
export function FrameControls({
  clock,
  title,
  children,
}: {
  clock: ReturnType<typeof usePlayback>
  title: string
  children?: ReactNode
}) {
  const { frame, total, playing, toggle, seek } = clock
  return (
    <div className="frame-deck">
      <Tool label={title + '上一帧'} icon={StepBack} disabled={total <= 1} onClick={() => seek(frame - 1)} />
      <Tool
        label={(playing ? '暂停' : '播放') + title}
        icon={playing ? Pause : Play}
        active={playing}
        disabled={total <= 1}
        onClick={toggle}
      />
      <Tool
        label={title + '下一帧'}
        icon={StepForward}
        disabled={total <= 1}
        onClick={() => seek(frame + 1)}
      />
      <input
        type="range"
        min={0}
        max={Math.max(0, total - 1)}
        value={frame}
        aria-label={title + '进度'}
        disabled={total <= 1}
        onChange={(e) => seek(+e.currentTarget.value)}
      />
      <output>{children ?? frame + 1 + ' / ' + total}</output>
    </div>
  )
}
