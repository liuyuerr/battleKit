import type { Bullet, CollisionFrame, Point, Volume, World } from '../../packages/runtime'
import type { Skill } from '../../packages/schema/model'

export const DEFAULT_DISPLAY = {
  top: false,
  // Authored camera motion is part of the skill being inspected, including when stepping one frame.
  motion: true,
  gameGrid: false,
  topGrid: true,
  boxes: true,
  attacks: true,
  bodies: true,
  shots: true,
  contacts: true,
  fill: 20,
  references: 'selected' as 'current' | 'selected' | 'all',
}
export type Display = typeof DEFAULT_DISPLAY
export const DISPLAY_KEY = 'battlekit.scene-display.1'

export function readDisplay(): Display {
  const display = { ...DEFAULT_DISPLAY }
  try {
    const data = JSON.parse(localStorage.getItem(DISPLAY_KEY) ?? 'null')
    for (const key of Object.keys(display) as (keyof Display)[]) {
      if (typeof display[key] === 'boolean' && typeof data?.[key] === 'boolean')
        Object.assign(display, { [key]: data[key] })
    }
    if (Number.isFinite(data?.fill)) display.fill = Math.max(0, Math.min(60, Math.round(data.fill)))
    if (['selected', 'all', 'current'].includes(data?.references)) display.references = data.references
  } catch {
    /* Storage is optional in local files. */
  }
  return display
}
export function writeDisplay(value: Display) {
  try {
    localStorage.setItem(DISPLAY_KEY, JSON.stringify(value))
  } catch {
    /* Keep session state. */
  }
}

export type ChainHop = CollisionFrame['chains'][number]
export type Shot = Point & {
  id: string
  dx: number
  dz: number
  radius: number
  airborne: boolean
  guideOnly?: boolean
  arc: boolean
  wave?: { radius: number; previous: number; inbound: boolean; limit: number }
  path?: Bullet['path']
  lift?: number
  start?: number
}
export type Sample = { id: string; tick: number; areas: Volume[]; chains: ChainHop[]; shots: Shot[] }
export type Samples = Map<string, Sample>
export type Layer = { areas: Volume[]; chains: ChainHop[]; shots: Shot[] }
export type Overlay = { live: Layer; ghost: Sample[]; hits: Set<number>; owner?: string; targets?: number[] }

function shot(b: Bullet): Shot {
  const arc = b.def.motion === 'arc' || b.def.motion === 'fall'
  return {
    id: b.step.id,
    x: b.x,
    z: b.z,
    dx: b.dx,
    dz: b.dz,
    radius: b.def.radius,
    wave: b.wave
      ? { radius: b.wave.radius, previous: b.wave.previous, inbound: b.wave.inbound, limit: b.def.waveEnd }
      : undefined,
    arc,
    ...(b.def.contact === false ? { guideOnly: true } : {}),
    airborne: arc && b.age < b.def.lifetime,
    ...(b.path ? { path: b.path, lift: b.def.motion === 'arc' ? b.def.height : 0, start: b.start } : {}),
  }
}

/** One real snapshot per step. Never predict a conditional branch or an impact origin. */
export function recordRanges(world: World, samples: Samples, first: Map<string, number>) {
  const tick = world.time
  const take = (id: string) => {
    let s = samples.get(id)
    if (!s) {
      s = { id, tick, areas: [], chains: [], shots: [] }
      samples.set(id, s)
      if (!first.has(id)) first.set(id, tick)
    }
    return s.tick === tick ? s : undefined
  }
  for (const v of world.areas) take(v.id)?.areas.push(v)
  if (!world.inspection) return
  for (const link of world.inspection.chains) take(link.id)?.chains.push(link)
  for (const b of world.inspection.travelled) {
    // A throw can deliver an effect without having a hitbox of its own.
    if ((!b.path && b.def.contact === false) || (b.action && !b.action.move?.contact)) continue
    // An airborne projection is useful during playback but has no ground contact yet.
    if ((b.def.motion === 'arc' || b.def.motion === 'fall') && b.age < b.def.lifetime) continue
    take(b.step.id)?.shots.push(shot(b))
  }
}

export const isRange = (op?: string) =>
  op === 'HitWindow' ||
  op === 'AreaQuery' ||
  op === 'FindTarget' ||
  op === 'Chain' ||
  op === 'SpawnProjectile'

export function rangeOwner(skill: Skill, selected?: string) {
  let id = selected
  const visited = new Set<string>()
  while (id && skill.steps[id] && !visited.has(id)) {
    visited.add(id)
    const step = skill.steps[id]
    if (isRange(step.op)) return id
    if (step.op === 'TargetOperation') {
      const writers = Object.entries(skill.steps).filter(
        ([, w]) => w.op === 'FindTarget' && !w.disabled && (w.list ?? 'targets') === (step.list ?? 'targets'),
      )
      if (writers.length === 1) return writers[0][0]
    }
    id = step.on?.split('.')[0]
  }
}

/** Only show results already observed at this world frame, including a recorded miss. */
export function lastSelection(w: World, step: string) {
  for (let i = w.traces.length - 1; i >= 0; i--) {
    const t = w.traces[i]
    if (t.kind === 'targets' && t.step === step) return t
  }
}

export function overlayFor(
  w: World,
  skill: Skill,
  selected: string | undefined,
  refs: Samples,
  cfg: Display,
): Overlay {
  const owner = rangeOwner(skill, selected)
  const live: Layer = { areas: [], chains: [], shots: [] }
  const ghost: Sample[] = []
  const hits = new Set<number>(cfg.boxes && cfg.contacts ? w.inspection?.hitTargets : undefined)
  const result: Overlay = { live, ghost, hits, owner }
  if (!cfg.boxes) return result
  const current = new Set<string>()
  if (cfg.attacks) {
    if (cfg.top && selected && ['FindTarget', 'TargetOperation'].includes(skill.steps[selected]?.op)) {
      result.targets = lastSelection(w, selected)?.targets
    }
    live.areas = w.areas
    live.chains = w.inspection?.chains ?? []
    for (const v of live.areas) current.add(v.id)
    for (const c of live.chains) current.add(c.id)
  }
  if (cfg.shots && w.inspection) {
    for (const b of w.inspection.travelled) {
      if (
        (b.def.contact === false && !(b.path && b.step.id === selected)) ||
        (b.action && !b.action.move?.contact)
      )
        continue
      live.shots.push(shot(b))
      current.add(b.step.id)
    }
  }
  if (cfg.shots && w.inspection)
    for (const b of w.inspection.travelled) {
      if (b.action) current.add(b.step.id)
      if (cfg.top && b.step.id === selected && b.action?.move?.mode === 'track' && b.action.target)
        result.targets = [b.action.target.id]
    }
  if (cfg.references === 'current') return result
  for (const r of refs.values()) {
    if (current.has(r.id)) continue
    if (r.shots.length ? !cfg.shots : !cfg.attacks) continue
    const step = skill.steps[r.id]
    // A shot may leave a stationary field on landing. Show the real area from the child too.
    const emitter = step?.on && skill.steps[step.on.split('.')[0]]
    const impact =
      owner &&
      skill.steps[owner]?.op === 'SpawnProjectile' &&
      !!r.areas.length &&
      (step?.on?.startsWith(owner + '.') ||
        (emitter &&
          emitter.op === 'SpawnProjectile' &&
          emitter.anchor === 'hit' &&
          emitter.on === owner + '.expire'))
    if (cfg.references === 'all' || r.id === owner || impact) ghost.push(r)
  }
  return result
}

export type Camera = { x: number; z: number; zoom: number }
export const home: Camera = { x: 0, z: 0, zoom: 1 }
export const MIN_ZOOM = 0.02,
  MAX_ZOOM = 5
export function mapProjection(width: number, height: number, camera: Camera) {
  const gutter = height < 245 ? 52 : height < 340 ? 70 : 94
  const scale = Math.max(1, Math.min((width - 36) / 15.6, (height - gutter) / 7.8)) * camera.zoom
  return { scale, cx: width / 2 - camera.x * scale, base: height / 2 + 4 - camera.z * scale }
}
export function zoomAt(camera: Camera, anchor: Point, requested: number): Camera {
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, requested))
  const ratio = camera.zoom / zoom
  return { x: anchor.x + (camera.x - anchor.x) * ratio, z: anchor.z + (camera.z - anchor.z) * ratio, zoom }
}

/** Reserve the toolbar, status strip and a small gutter around every visible footprint. */
export function fitProjection(width: number, height: number, w: World, ranges: Overlay): Camera {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity
  function extend(p: Point, rx: number, rz = rx) {
    left = Math.min(left, p.x - rx)
    right = Math.max(right, p.x + rx)
    top = Math.min(top, p.z - rz)
    bottom = Math.max(bottom, p.z + rz)
  }
  for (const a of w.actors) extend(a, a.radius)
  for (const layer of [ranges.live, ...ranges.ghost]) {
    for (const area of layer.areas) {
      if (area.shape === 'segment' && area.end) {
        extend(area, area.radius)
        extend(area.end, area.radius)
      } else if (area.shape === 'box') extend(area, area.width / 2, area.depth / 2)
      else if (area.shape === 'sector') {
        const half = (area.angle * Math.PI) / 360
        const min = Math.min(0, Math.cos(half)) * area.radius
        const dz = half >= Math.PI / 2 ? area.radius : area.radius * Math.sin(half)
        extend(
          { x: area.x + (area.facing * (area.radius + min)) / 2, z: area.z },
          (area.radius - min) / 2,
          dz,
        )
      } else extend(area, area.radius)
    }
    for (const c of layer.chains) extend(c.from, c.range)
    for (const b of layer.shots) {
      extend(b, b.radius + (b.wave?.limit ?? 0))
      if (b.path) {
        extend(b.path.from, b.radius)
        extend(b.path.to, b.radius)
      }
      if (!b.arc) extend({ x: b.x - b.dx, z: b.z - b.dz }, b.radius)
    }
  }
  const base = mapProjection(width, height, home).scale
  const margin = height < 245 ? 88 : 116
  const scale = Math.min(
    Math.max(24, width - 120) / (right - left),
    Math.max(24, height - margin) / (bottom - top),
  )
  return {
    x: (left + right) / 2,
    z: (top + bottom) / 2,
    zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale / base)),
  }
}
