import type { Effect, Presentation } from '../runtime/model'

const NARROW_WIDTH = 520
const ACTOR_HEIGHT = 2.06

/** World metres keep their XZ projection. Only model-relative sockets follow
 * the height cap of a landscape arena and the perspective at release. */
export function mountScale(height: number, depth: number) {
  return (height / ACTOR_HEIGHT) * (1 + depth * 0.03)
}

/** Keep the wider landscape view on small phones so the arena HUD leaves room for weapons. */
export function stageFraming(width: number, height: number, game: boolean, zoom: number) {
  const narrow = width < NARROW_WIDTH && (!game || width <= height)
  const fit = Math.max(16, (height - 72) / 2.8)
  const scale = Math.min(width / (narrow ? 11 : 13.3), fit) * zoom
  const actorSize = scale * ACTOR_HEIGHT
  const zScale = scale * (narrow ? 0.41 : 0.355)
  return {
    scale,
    actorSize: game ? Math.min(actorSize, height * 0.266) : actorSize,
    zScale: game ? Math.min(zScale, height * 0.051) : zScale,
  }
}

/** CSS pixels relative to the stage centre, before shake and punch. Leave extra room
 * for weapons on small screens. No history so a timeline seek matches live play. */
export function stagePan(x: number, width: number, inset = 0) {
  const ease = width * 0.035
  const edge = width * (width < NARROW_WIDTH ? 0.3 : 0.35)
  // At full travel the eased pan leaves at most one extra ease length on screen.
  const over = Math.abs(x) - Math.min(edge, Math.max(0, width / 2 - inset - ease))
  if (over <= 0) return 0
  // Ease into the pan with a slope between zero and one, never overtaking the actor.
  return (Math.sign(x) * over * over) / (over + ease)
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
