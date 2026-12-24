import { useMemo, useEffect, useRef } from 'react'
import { sampleShot, type ShotTest } from './shotSampling'
import type { Projectile } from '../../packages/schema/model'
import { waveRadius, waveInbound } from '../../packages/runtime/wave'
import { issueText } from './doc'
import { FrameControls, usePlayback } from './FrameControls'

export function useShot(def: Projectile, test: ShotTest = 'still', editing = false) {
  const result = useMemo(() => {
    try {
      return sampleShot(def, test)
    } catch (e) {
      return issueText(e)
    }
  }, [def, test])
  const clock = usePlayback(
    typeof result === 'string' ? 1 : result.samples.length,
    60,
    def.motion + test,
    editing,
  )
  const current = typeof result === 'string' ? undefined : result.samples[clock.frame]
  return { clock, result, current }
}

export function ShotFigure({ def, add }: { def: Projectile; add?: (n: number) => void }) {
  const player = useShot(def)
  return <ShotPlayer player={player} add={add} def={def} />
}
export function ShotPlayer({
  player,
  add,
  def,
}: {
  player: ReturnType<typeof useShot>
  add?: (n: number) => void
  def: Projectile
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const { result, clock } = player
  const { frame } = clock
  useEffect(() => {
    const g = canvas.current?.getContext('2d')
    if (g && typeof result !== 'string') result.draw(g, frame, true)
  }, [result, frame])
  if (typeof result === 'string')
    return (
      <div className="catalog-error" role="alert">
        {result}
      </div>
    )
  const p = result.plan,
    sample = result.samples[frame],
    marks = p.frames?.[frame]
  return (
    <div className="shot-figure">
      <div className="shot-stage">
        <canvas width={600} height={320} aria-label="投射物轨迹预览" ref={canvas} />
        <div>
          <span>
            {sample.action
              ? '投射物 · ' + p.actions![sample.action.id].name + ' · F' + sample.action.frame
              : '轨迹预览'}
          </span>
          <b>
            {p.motion === 'wave'
              ? (waveInbound(p, frame + 1) ? '回收' : '扩散') +
                ' · ' +
                waveRadius(p, frame + 1).toFixed(2) +
                ' m'
              : 'X ' +
                (sample.x - result.samples[0].x).toFixed(2) +
                '　Y ' +
                (sample.y ?? 0).toFixed(2) +
                '　Z ' +
                (sample.z - result.samples[0].z).toFixed(2)}
          </b>
        </div>
        {marks && <em>{marks.join(' · ')}</em>}
      </div>
      <FrameControls title="投射物" clock={clock}>
        F{frame} / {clock.total - 1}
      </FrameControls>
      <div className="spread">
        <small>
          {sample.action
            ? '实际轨迹 · ' +
              sample.hits +
              ' 次命中 · ' +
              (sample.action.move?.contact && p.contact ? '接触开启' : '不判定接触')
            : clock.total < p.lifetime
              ? '到达场地边界 · 提前结束'
              : '标准发射 · 忽略提前碰撞'}
        </small>
        {add && (
          <button
            className="text-link"
            disabled={Object.keys(def.timeline ?? {}).length >= 32}
            onClick={() => {
              clock.seek(frame)
              add(frame)
            }}
          >
            在 F{frame} 添加时间点
          </button>
        )}
      </div>
    </div>
  )
}
