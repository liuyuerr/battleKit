import { useState, useEffect } from 'react'
import { clamp } from './doc'

export function usePlayback(initialFrame: number, duration: number) {
  const [frame, setFrame] = useState(initialFrame)
  // A one-shot review shares the real playhead. Pause, seek or switch skill to leave it.
  const [playback, setPlaying] = useState<boolean | { until: number }>(false)
  const playing = !!playback
  const reviewing = typeof playback === 'object'
  const [loop, setLoop] = useState(true)
  const [normalRate, setRate] = useState(1)
  const rate = reviewing ? 0.25 : normalRate
  const lastFrame = reviewing ? Math.min(duration - 1, playback.until) : duration - 1
  const repeat = loop && !reviewing
  const current = clamp(frame, 0, duration - 1)
  useEffect(() => {
    if (!playing) return
    let animation = 0,
      then = performance.now(),
      acc = 0
    function tick(now: number) {
      acc += Math.min(Math.max(0, now - then), 150) * 0.06 * rate
      then = now
      const elapsed = Math.floor(acc)
      if (elapsed > 0) {
        acc -= elapsed
        setFrame((n) => (repeat ? (n + elapsed) % duration : Math.min(n + elapsed, lastFrame)))
      }
      animation = requestAnimationFrame(tick)
    }
    animation = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(animation)
  }, [playing, repeat, rate, duration, lastFrame])
  useEffect(() => {
    if (!repeat && current >= lastFrame) setPlaying(false)
  }, [repeat, current, lastFrame])
  useEffect(() => {
    function hide() {
      if (document.hidden) setPlaying(false)
    }
    document.addEventListener('visibilitychange', hide)
    return () => document.removeEventListener('visibilitychange', hide)
  }, [])
  function seek(n: number) {
    setPlaying(false)
    setFrame(clamp(Math.round(n), 0, duration - 1))
  }
  function start(fromStart = false) {
    if (fromStart || current >= duration - 1) setFrame(0)
    setPlaying(fromStart || !playing)
  }
  return { current, playing, reviewing, setPlaying, setFrame, repeat, setLoop, rate, setRate, seek, start }
}
