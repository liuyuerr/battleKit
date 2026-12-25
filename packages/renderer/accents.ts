import { drawActor } from './actors'
import { drawSprite } from './sprites'
import type { Effect } from '../runtime/model'
import { burst, glow, line, oval, rand, sat, spark, tau, type Palette } from './paint'

type G = CanvasRenderingContext2D
const { sin, cos } = Math

// Sweep a tapered strip along an ellipse. The bright edge leads the translucent ribbon.
function ribbon(g: G, radius: number, thickness: number, start: number, end: number, color: string) {
  const segments = 28
  g.beginPath()
  g.arc(0, 0, radius, start, end)
  for (let i = segments; i >= 0; i--) {
    const u = i / segments
    const a = start + (end - start) * u
    const r = radius - thickness * Math.sin(Math.PI * u) * (0.44 + u)
    g.lineTo(cos(a) * r, sin(a) * r)
  }
  g.fillStyle = color
  g.fill()
}

function cleave(g: G, p: Palette, t: number, key: number) {
  const swing = sat(t * 2.55)
  const head = -2.15 + 2.72 * swing ** 1.8
  const tail = -2.48 + 2.94 * sat((t - 0.21) / 0.74)
  g.translate(0, -0.52)
  g.globalCompositeOperation = 'source-over'
  ribbon(g, 1.11, 0.39, tail, head, p[0] + '76')
  ribbon(g, 1.09, 0.22, tail, head, p[1] + 'ca')
  g.globalCompositeOperation = 'lighter'
  ribbon(g, 1.1, 0.067, tail, head, p[3])
  ribbon(g, 0.96, 0.039, tail - 0.03, head - 0.02, p[2])
  ribbon(g, 1.16, 0.014, tail - 0.15, head, p[1])
  glow(g, cos(head) * 1.05, sin(head) * 1.05, 0.31, p[1], 0.87)
  for (let i = 0; i < 18; i++) {
    const a = tail + (head - tail) * rand(key + i)
    const d = 0.75 + 0.52 * rand(i * 33)
    spark(g, cos(a) * d, sin(a) * d, -sin(a) * 0.12, cos(a) * 0.12, 0.01, p[i % 3])
  }
}

function fracture(g: G, p: Palette, t: number, key: number) {
  const reach = 0.19 + 0.81 * (1 - (1 - sat(t * 3.9)) ** 2)
  const alpha = g.globalAlpha
  g.save()
  g.scale(1, 0.29)
  g.lineJoin = 'bevel'
  glow(g, 0, 0, 1.86 * reach, p[0], 0.56)
  for (let i = 0; i < 12; i++) {
    const a = ((i + rand(i + key) * 0.6) / 12) * tau
    const len = (1.27 + rand(i * 49 + key) * 0.72) * reach
    g.save()
    g.rotate(a)
    g.beginPath()
    g.moveTo(0, 0)
    for (let j = 1; j < 7; j++) {
      const x = (len * j) / 6
      const y = (rand(i * 91 + key + j) - 0.5) * 0.29 * reach
      g.lineTo(x, y)
      if (j === 3 || j === 4) {
        g.lineTo(x + 0.23 * reach, y + (j === 3 ? 0.24 : -0.25) * reach)
        g.moveTo(x, y)
      }
    }
    g.globalCompositeOperation = 'source-over'
    g.strokeStyle = '#160f24'
    g.lineWidth = 0.105
    g.stroke()
    g.strokeStyle = p[0]
    g.lineWidth = 0.052
    g.stroke()
    g.globalCompositeOperation = 'lighter'
    g.strokeStyle = p[2]
    g.lineWidth = 0.022
    g.globalAlpha *= 1 - t
    g.stroke()
    g.restore()
  }
  g.restore()
  // Distinct take-off speeds and gravity keep the fragments anchored to their landing plane.
  for (let i = 0; i < 29; i++) {
    const seed = key + i * 31
    const x0 = rand(seed) * 2 - 1
    const air = sat(t / (0.46 + 0.5 * rand(seed + 1)))
    const x = x0 * (0.38 + air * 1.54)
    const y = x0 * sin(i) * 0.23 - 4 * air * (1 - air) * (0.16 + rand(seed + 2) * 0.75)
    const r = (0.018 + rand(seed + 3) * 0.044) * (1 - 0.56 * air)
    g.save()
    g.translate(x, y)
    g.rotate(i + air * 5)
    g.globalAlpha = alpha * (1 - 0.55 * air)
    g.globalCompositeOperation = 'source-over'
    g.beginPath()
    g.moveTo(-r, -r * 0.4)
    g.lineTo(r * 0.24, -r * 1.38)
    g.lineTo(r, r * 0.26)
    g.lineTo(-r * 0.39, r)
    g.closePath()
    g.fillStyle = '#302539'
    g.fill()
    line(g, -r, -r * 0.4, r * 0.24, -r * 1.38, r * 0.35, p[1])
    g.restore()
  }
}

function focus(g: G, p: Palette, t: number) {
  const r = 0.68 - 0.47 * sat(t * 1.38)
  const flash = sin(Math.PI * t) ** 2
  glow(g, 0, 0, r + 0.28, p[0], 0.31)
  const x = 0.12 + r * 0.84
  spark(g, x, -0.15, 0.45 * flash, 0, 0.031, p[3])
  spark(g, x, -0.15, 0, 0.32 * flash, 0.02, p[2])
  g.rotate(t * 1.58)
  for (let i = 0; i < 4; i++) {
    g.rotate(tau / 4)
    ribbon(g, r, 0.05, -0.53, 0.52, p[2])
    ribbon(g, r + 0.06, 0.013, -0.81, 0.2, p[1])
    spark(g, r + 0.08, 0, 0.23, 0, 0.041, p[2])
    spark(g, r + 0.09, 0, 0.14, 0, 0.013, p[3])
  }
}

function impact(g: G, p: Palette, t: number, key: number) {
  // The first flash belongs to contact. The two cuts open over the following ticks.
  const rise = sat((t - 0.04) * 5.8)
  const k = rise * (1 - t)
  glow(g, 0, 0, 0.17 + 0.33 * k, p[0], 0.67)
  if (!rise) return
  g.rotate((rand(key) - 0.5) * 0.52)
  for (const sign of [-1, 1]) {
    const n = sign > 0 ? 0.75 : 1
    const dx = 0.66 * rise * n,
      dy = sign * 0.72 * rise * n
    g.globalCompositeOperation = 'source-over'
    line(g, -dx * 0.58, -dy * 0.58, dx * 0.79, dy * 0.79, 0.13 * k, p[0] + 'c0')
    g.globalCompositeOperation = 'lighter'
    spark(g, -dx * 0.21, -dy * 0.21, dx, dy, 0.064 * k, p[2])
    spark(g, dx * 0.24, dy * 0.24, -dx, -dy, 0.027 * k, p[3])
  }
  burst(g, p, t, 11, key, 0.78)
}

function crescent(g: G, p: Palette, t: number) {
  g.translate(0, -0.18)
  g.scale(1, 0.31)
  g.rotate(t * 4.8)
  const radius = 0.65 + 0.62 * (1 - (1 - t) ** 3)
  for (let i = 0; i < 3; i++) {
    g.rotate(tau / 3)
    ribbon(g, radius + 0.08, 0.024, -1.03, 0.85, p[1])
    ribbon(g, radius, 0.17, -1.19, 0.87, p[1] + 'af')
    ribbon(g, radius, 0.06, -0.81, 0.87, p[3])
    spark(g, radius * 0.72, radius * 0.71, -0.12, 0.1, 0.043, p[2])
  }
}

function jets(g: G, p: Palette, t: number, fan: boolean) {
  const extent = (0.35 + 1.42 * (1 - (1 - t) ** 3)) * (fan ? 0.78 : 1)
  const tail = 0.07 + t * 0.75
  const spread = fan ? 3 : 1
  for (let i = -spread; i <= spread; i++) {
    g.save()
    g.rotate(i * (fan ? 0.146 : 0.08))
    const x = tail + (extent - tail) * 0.35
    const y = fan ? 0 : i * 0.055
    const w = fan ? 0.034 : i ? 0.012 : 0.064
    spark(g, x, y, extent - x, -0.015, w, p[1])
    spark(g, x + 0.04, y - 0.01, extent - x, -0.015, w * 0.42, p[3])
    g.restore()
  }
  if (!fan) {
    oval(g, extent * 0.58, 0, 0.085, 0.35 * (1 - t), 0.017, p[2])
    glow(g, extent * 0.67, 0, 0.23, p[1], 0.62)
  }
}

function crystals(g: G, p: Palette, t: number, key: number) {
  const u = 1 - (1 - t) ** 2
  for (let i = 0; i < 13; i++) {
    const a = (i * tau) / 13
    const seed = key + i * 29
    const d = 0.14 + u * (0.45 + rand(seed) * 0.55)
    const x = cos(a) * d,
      y = sin(a) * d * 0.7 - t * 0.39 + t ** 2 * 0.85
    const h = (0.075 + rand(seed + 1) * 0.14) * (1 - t * 0.56)
    const angle = a + t * (rand(seed + 2) - 0.5) * 9
    g.globalCompositeOperation = 'source-over'
    spark(g, x, y, cos(angle) * h, sin(angle) * h, h * 0.37, p[1] + 'e8')
    g.globalCompositeOperation = 'lighter'
    spark(g, x, y, cos(angle + 0.16) * h, sin(angle + 0.16) * h, h * 0.18, p[2])
  }
}

function field(g: G, p: Palette, t: number, key: number, mist: boolean) {
  const alpha = g.globalAlpha
  for (let i = 0; i < (mist ? 26 : 25); i++) {
    const seed = i * 51 + key
    const u = (rand(seed) + t * (mist ? 2.7 : 1)) % 1
    const a = rand(seed + 1) * tau + t * 1.2
    const r = (0.22 + 0.8 * rand(seed + 4)) * (mist ? 1 : 1.14 - u * 0.25)
    const x = cos(a) * r,
      y = sin(a) * r * 0.25 - u * (mist ? 0.69 : 1.12)
    g.globalAlpha = alpha * sin(u * Math.PI)
    if (mist) {
      glow(g, x, y, 0.19 + 0.27 * rand(seed + 2), p[0], 0.58)
      const b = 0.018 + rand(seed + 3) * 0.04
      oval(g, x, y, b, b, 0.008, p[1], p[0] + '35')
      oval(g, x - b * 0.37, y - b * 0.39, 0.008, 0.008, 0, '', p[3])
    } else {
      g.save()
      g.translate(x, y)
      g.rotate(a + t * 4.2)
      g.scale(1.35, 1.48)
      glow(g, 0, 0, 0.115, p[1], 0.45)
      g.beginPath()
      g.moveTo(-0.06, 0)
      g.quadraticCurveTo(-0.03, -0.061, 0.065, -0.018)
      g.quadraticCurveTo(0.012, 0.047, -0.06, 0)
      g.fillStyle = i % 3 ? p[2] : '#ffe596'
      g.fill()
      g.restore()
    }
  }
}

function sigil(g: G, p: Palette, t: number) {
  const grow = sat((t + 0.11) * 3)
  g.translate(0, -t * 0.26)
  g.scale(grow, grow)
  glow(g, 0, 0, 0.41, p[0], 0.65)
  for (let i = -1; i <= 1; i++) {
    const x = i * 0.16
    const d = i ? 0.22 : 0.39
    spark(g, x, 0, i * 0.07, -d, 0.077, p[1])
    spark(g, x, 0, i * 0.07, -d * 0.81, 0.025, p[3])
  }
  g.rotate(Math.PI / 4)
  g.lineWidth = 0.017
  g.strokeStyle = p[2]
  g.strokeRect(-0.24, -0.24, 0.48, 0.48)
}

/** All shapes are sampled in actor heights relative to the cue's ground anchor. */
export function accent(g: G, e: Effect, p: Palette, t: number, key: number) {
  const center = -0.54 / e.scale
  switch (e.cue) {
    case 'afterimage': {
      const { pose = 'dash', progress = 0.47, team = 'player' } = e.afterimage ?? {}
      const player = team === 'player'
      const height =
        (player ? 1.04 : e.source === 102 ? 1.12 : 0.91 + (e.source % 3) * 0.024) * (1 + e.z * 0.03)
      g.globalAlpha *= 0.56 * (1 - t)
      glow(g, 0, -0.49, 0.56, p[0], 0.68)
      if (!drawSprite(g, pose, 0, height, 0, 0, 1, progress)) {
        drawActor(g, {
          kind: player ? 'hero' : e.source === 102 ? 'elite' : 'enemy',
          job: e.afterimage?.job,
          x: 0,
          y: 0,
          height,
          facing: 1,
          pose,
          progress,
          time: e.t / 60,
          hurt: 0.57,
          frozen: false,
          variant: e.source,
        })
      }
      break
    }
    case 'focus':
      g.translate(0, center)
      focus(g, p, t)
      break
    case 'cleave':
      cleave(g, p, t, key)
      break
    case 'fracture':
      fracture(g, p, t, key)
      break
    case 'impact':
      g.translate(0, center)
      impact(g, p, t, key)
      break
    case 'pierce':
    case 'fan':
      g.translate(0, center)
      jets(g, p, t, e.cue === 'fan')
      break
    case 'reticle': {
      const r = 0.26 + 0.52 * (1 - t) ** 2
      g.save()
      g.translate(0, center)
      for (const side of [-1, 1]) {
        const x = side * (r * 0.55 + 0.34)
        spark(g, x, 0, -side * 0.21, 0, 0.045, p[2])
        line(g, x, -0.14, x, 0.14, 0.015, p[1])
      }
      g.restore()
      g.translate(0, -0.04)
      g.scale(1, 0.36)
      oval(g, 0, 0, r, r, 0.017, p[1])
      for (let i = 0; i < 4; i++) {
        g.rotate(tau / 4)
        spark(g, r, 0, -0.23, 0, 0.047, p[2])
        ribbon(g, r + 0.09, 0.03, 0.21, 1.33, p[2])
      }
      break
    }
    case 'shatter':
      g.translate(0, center)
      crystals(g, p, t, key)
      break
    case 'miasma':
    case 'petals':
      field(g, p, t, key, e.cue === 'miasma')
      break
    case 'sigil':
      g.translate(0, center)
      sigil(g, p, t)
      break
    case 'crescent':
      crescent(g, p, t)
      break
    default:
      return false
  }
  return true
}
