import type { Effect, Presentation } from '../runtime/model'

/** The editor's vertical splitter crops scenery. A short canvas fits the whole stage as one unit. */
export function stageFraming(width: number, height: number, game: boolean, zoom: number) {
  const portrait = game ? width / height < 1.12 : width < 520
  if (!game) {
    const fit = Math.max(16, (height - 72) / 2.8)
    const scale = Math.min(width / (portrait ? 11 : 13.3), fit) * zoom
    return { portrait, scale, actorSize: scale * 2.06, zScale: scale * (portrait ? 0.41 : 0.355) }
  }
  const scale = (width / (portrait ? 9.9 : 15.9)) * zoom
  const refH = Math.min(height, width / (portrait ? 1.2 : 1.58))
  const actorSize = Math.max(22, Math.min(height * 0.266, scale * 2.06)) * Math.min(zoom, 1.25)
  return { portrait, scale, actorSize, zScale: Math.min(refH * 0.051, scale * 0.41) * zoom }
}

/** Full-strength travel in CSS pixels. The vertical splitter must not reduce horizontal recoil. */
export function shakeTravel(width: number, height: number) {
  const x = Math.min(34, width * 0.036)
  const y = Math.min(30, width * 0.04, height * 0.09)
  return { x, y, pad: Math.ceil(Math.max(x, y)) + 1 }
}

type Shake = Extract<Presentation, { op: 'CameraShake' }>
export function sampleShake(
  p: Pick<Shake, 'strength' | 'punch' | 'axis'>,
  ticks: number,
  age: number,
  facing: number,
) {
  if (age < 0 || age >= ticks) return { x: 0, y: 0, punch: 0, weight: 0 }
  // Preserve a distinct return stroke after the impact, even if the display misses the first tick.
  // Push-in falls away separately, so the zoom cannot mask the reversal.
  const t = age / ticks
  const weight = p.strength * (1 - t) * (1 + 0.4 * t)
  const amplitude = weight * (p.axis === 'both' ? Math.SQRT1_2 : 1)
  const x = p.axis === 'vertical' ? 0 : -facing * amplitude * Math.cos(Math.max(0, age * 1.12 - 0.13))
  const y = p.axis === 'horizontal' ? 0 : amplitude * Math.cos(Math.max(0, age * 1.18 - 0.2))
  return { x, y, punch: p.punch * (1 - t) ** 1.35, weight }
}

/** Sample once per viewport. A seek must give the same projection as a play-through. */
export function samplePresentation(effects: readonly Effect[], frame: number, reducedMotion = false) {
  let opacity = 0,
    punch = 0,
    shake = 0,
    x = 0,
    y = 0
  for (const e of effects) {
    const p = e.presentation
    if (!p) continue
    const age = frame - e.t
    if (age < 0 || age >= e.ticks) continue
    if (p.op === 'SceneDim') {
      const fade = Math.min(1, (age + 1) / Math.max(1, p.fadeIn), (e.ticks - age) / Math.max(1, p.fadeOut))
      opacity = Math.max(opacity, p.opacity * fade)
    } else if (p.op === 'CameraShake' && !reducedMotion) {
      const kick = sampleShake(p, e.ticks, age, e.facing)
      punch = Math.max(punch, kick.punch)
      if (kick.weight <= shake) continue
      shake = kick.weight
      x = kick.x
      y = kick.y
    }
  }
  return { x, y, punch, opacity }
}
