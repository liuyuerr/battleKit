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
  sword_crown: 'wind',
  sword_seal: 'wind',
  sky_sword: 'wind',
  ice_ridge: 'ice',
  cross_scar: 'shadow',
  thread: 'ice',
  grapple: 'wind',
  sonar: 'lightning',
  frost_shackle: 'ice',
  ice_pin: 'ice',
  feather_wake: 'wind',
  wing_mark: 'wind',
  feather_fall: 'wind',
  sun_dial: 'fire',
  sun_aperture: 'fire',
  sun_trail: 'fire',
  prism_burst: 'lightning',
  implosion: 'shadow',
  snare: 'poison',
  fuse_arrow: 'lightning',
  solar_arrow: 'fire',
  dark_star: 'shadow',
  sky_arrow: 'wind',
  wind_plume: 'wind',
  prism_guard: 'lightning',
  prism_star: 'lightning',
  muzzle: 'wind',
  corona_halo: 'fire',
  corona_sight: 'fire',
  corona_ray: 'fire',
  corona_flare: 'fire',
  corona_break: 'fire',
  corona_shard: 'fire',
  corona_lens: 'fire',
  corona_core: 'fire',
  void_gate: 'shadow',
  knife_rake: 'shadow',
  knife_lift: 'shadow',
  smoke_bomb: 'shadow',
  knife_spiral: 'shadow',
  twin_drop: 'shadow',
  shadow_fan: 'shadow',
  shadow_knives: 'shadow',
  reaper_feather: 'shadow',
  toxin_edge: 'poison',
  harvest_blades: 'poison',
  thorn_jaws: 'poison',
  briar_seed: 'poison',
  glass_spill: 'poison',
  poison_vial: 'poison',
  frost_door: 'ice',
  frost_cage: 'ice',
  frost_fan: 'ice',
  ice_bloom: 'ice',
  orbit_saber: 'ice',
  fall_saber: 'ice',
  sword_oath: 'ice',
  crystal_arrow: 'ice',
  draw_line: 'wind',
  turning_edge: 'wind',
  fork_feathers: 'wind',
  gale_bolt: 'wind',
  bolt_rack: 'wind',
  barbed_hook: 'wind',
  life_tree: 'wind',
  steel_wall: 'physical',
  sword_plunge: 'physical',
  sword_wedge: 'physical',
  upstroke: 'physical',
  bow_sight: 'physical',
  punch_wake: 'physical',
  armor_break: 'physical',
  steel_arrow: 'physical',
  hawk_arrow: 'physical',
  fire_coil: 'fire',
  brand_one: 'fire',
  brand_two: 'fire',
  brand_three: 'fire',
  cinder_pinch: 'fire',
  comet_sky: 'fire',
  magma_rock: 'fire',
  ember_arc: 'fire',
  echo_arrow: 'lightning',
  fuse_spark: 'lightning',
  fuse_burst: 'lightning',
  cloud_spiral: 'lightning',
  chime: 'lightning',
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
    const radius = ['mist', 'sanctuary', 'snare', 'void_gate'].includes(id) ? 2.25 : 0.42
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
    const field = ['mist', 'sanctuary', 'snare', 'void_gate'].includes(id) || wave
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
        const tall = ['meteor', 'lightning', 'sky_sword', 'ice_pin', 'prism_burst', 'sword_crown'].includes(
          id,
        )
        const link = [
          'thread',
          'sun_trail',
          'ice_ridge',
          'grapple',
          'corona_sight',
          'corona_ray',
          'corona_break',
        ].includes(id)
        effect(
          ctx,
          e,
          age % 56,
          link ? -82 : 0,
          tall ? 52 : 24,
          link ? 44 : tall ? 43 : 66,
          link ? 164 : 60,
          0,
        )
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
