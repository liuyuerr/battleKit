import { useRef, useEffect } from 'react'
import { FrameControls, usePlayback } from './FrameControls'
import { Volume2 } from 'lucide-react'
import { type Element, type Projectile } from '../../packages/schema/model'
import { PROJECTILE_FIELDS, defaults } from '../../packages/schema/catalog'
import { effect, drawBullet } from '../../packages/renderer/fx'
import type { ProjectilePlan } from '../../packages/compiler'
import type { Effect } from '../../packages/runtime/model'

const previewColors: Record<string, Element> = {
  lightning: 'lightning',
  frost: 'ice',
  storm: 'lightning',
  sanctuary: 'wind',
  mist: 'poison',
  heal: 'wind',
  guard: 'ice',
  vortex: 'wind',
  shard: 'ice',
  blade: 'physical',
  arc_ring: 'lightning',
  pulse: 'shadow',
  petals: 'wind',
  miasma: 'poison',
  shatter: 'ice',
  reticle: 'ice',
  crescent: 'wind',
  fan: 'wind',
  pierce: 'physical',
  afterimage: 'shadow',
}
type Props = {
  id: string
  appearance?: boolean
  def?: Projectile
  element?: Element
  thumb?: boolean
  frame?: number
}

/** Use the same drawing code as the arena. List thumbnails sample one tick only. */
export function AssetPreview({ id, appearance, def, element, thumb, frame }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const g = canvas.current?.getContext('2d')
    if (!g) return
    const color = def?.element ?? element ?? previewColors[id] ?? 'fire'
    const e: Effect = {
      cue: id,
      element: color,
      scale: 1,
      facing: 1,
      x: 0,
      z: 0,
      x2: 0,
      z2: 0,
      t: 0,
      seq: 6,
      value: 0,
      ticks: 48,
      sound: false,
      source: 1,
    }
    const radius = id === 'mist' || id === 'sanctuary' ? 2.25 : 0.42
    const projectile = {
      ...defaults(PROJECTILE_FIELDS),
      lifetime: 96,
      ...(id === 'arc_ring' ? { motion: 'wave', radius: 0.14 } : {}),
      radius,
      appearance: id,
      element: color,
      ...def,
    } as ProjectilePlan
    const wave = projectile.motion === 'wave'
    const field = id === 'mist' || id === 'sanctuary' || wave
    function paint(age: number) {
      const ctx = g!
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
      ctx.save()
      ctx.translate(ctx.canvas.width / 2, ctx.canvas.height / 2)
      const scale = thumb ? 0.36 : 1.85
      ctx.scale(scale, scale)
      if (appearance) {
        const life = projectile.lifetime
        const tick = 1 + (age % life)
        const b = {
          age: tick,
          id: 1,
          dx: 1,
          dz: 0,
          dy: projectile.motion === 'fall' ? -1 : 0,
          def: projectile,
        }
        drawBullet(
          ctx,
          b,
          0,
          field ? 9 : 31,
          66,
          wave
            ? 95 / projectile.waveEnd
            : field
              ? 95 / projectile.radius
              : Math.min(58, 38 / projectile.radius),
          0,
        )
      } else {
        const tall = id === 'meteor' || id === 'lightning'
        effect(ctx, e, age % 56, 0, tall ? 52 : 24, tall ? 43 : 66, 60, 0)
      }
      ctx.restore()
    }
    if (id === 'sound') return
    paint(
      frame ??
        (wave
          ? Math.floor(projectile.lifetime * 0.38)
          : appearance
            ? Math.min(12, Math.floor(projectile.lifetime / 2))
            : 12),
    )
  }, [id, appearance, def, element, thumb, frame])
  if (id === 'sound')
    return (
      <div className={'asset-audio' + (thumb ? ' tiny' : '')}>
        <Volume2 size={thumb ? 17 : 31} />
        {!thumb && <span>仅播放音效，无画面</span>}
      </div>
    )
  return (
    <canvas
      ref={canvas}
      className={thumb ? 'asset-thumb' : 'asset-preview'}
      width={thumb ? 80 : 480}
      height={thumb ? 80 : 240}
      aria-hidden={thumb}
      aria-label={thumb ? undefined : '外观预览 ' + id}
    />
  )
}

export function PresetPlayer({ id, appearance }: { id: string; appearance: boolean }) {
  const clock = usePlayback(id === 'sound' ? 1 : appearance ? 96 : 56, 60, id)
  return (
    <div className="preset-player">
      <AssetPreview id={id} appearance={appearance} frame={clock.frame} />
      {id !== 'sound' && <FrameControls title="特效" clock={clock} />}
    </div>
  )
}
