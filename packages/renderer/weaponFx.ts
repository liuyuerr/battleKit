import type { Effect } from '../runtime/model'
import { glow, line, oval, rand, sat, spark, tau, type Palette } from './paint'
type G = CanvasRenderingContext2D
const { sin, cos, PI } = Math

// At the leading edge the two contours meet. Most of the cutting surface trails
// the tip. A narrow white bevel remains legible against bright floor effects.
export function edge(g: G, r: number, start: number, sweep: number, width: number, color: string) {
  g.beginPath()
  g.arc(0, 0, r, start, start + sweep, sweep < 0)
  for (let j = 18; j >= 0; j--) {
    const u = j / 18,
      a = start + sweep * u
    const d = r - width * sin(PI * u) * (0.53 + u * 0.74)
    g.lineTo(cos(a) * d, sin(a) * d)
  }
  g.closePath()
  g.fillStyle = color
  g.fill()
}
function talon(g: G, r: number, a: number, length: number, w: number, shade: string, light: string) {
  g.globalCompositeOperation = 'source-over'
  edge(g, r, a - length, length, w, shade + 'bd')
  g.globalCompositeOperation = 'lighter'
  edge(g, r * 0.992, a - length, length, w * 0.35, light)
  edge(g, r * 1.06, a - length * 0.8, length * 0.82, w * 0.1, light)
  spark(g, cos(a) * r, sin(a) * r, -0.14 * sin(a), 0.14 * cos(a), 0.028, '#fff5fb')
}

export function daggerEffect(g: G, e: Effect, p: Palette, t: number, key: number) {
  const u = 1 - (1 - t) ** 3
  switch (e.cue) {
    case 'reaper_feather': {
      g.translate(0.29, -0.49)
      // Scythe hooks down and in. The dark feather silhouettes linger after contact.
      g.rotate(-0.63)
      const a = -1.84 + sat(t * 2.43) * 2.67
      g.globalCompositeOperation = 'source-over'
      edge(g, 0.68, a - 2.16, 2.16, 0.27, '#200d30ee')
      edge(g, 0.69, a - 2.16, 2.16, 0.077, '#ff3275')
      edge(g, 0.7, a - 2.16, 2.16, 0.018, '#fff3c9')
      for (let j = 0; j < 12; j++) {
        const b = t * 1.17 + (j * tau) / 12,
          r = (0.38 + rand(key + j * 6) * 0.63) * u
        const x = r * cos(b),
          y = r * sin(b) + t * t * 0.23
        const dx = sin(b) * 0.23,
          dy = -cos(b) * 0.23
        spark(g, x, y, dx, dy, 0.05, '#241234')
        line(g, x, y, x + dx, y + dy, 0.008, '#ff77a0')
      }
      break
    }
    case 'glass_spill':
      for (let j = 0; j < 14; j++) {
        const a = (tau * j) / 14
        const x = cos(a) * u * 0.86,
          y = -0.12 - sin(PI * t) * (0.18 + 0.51 * rand(key + 17 * j))
        spark(g, x, y, 0.095 * sin(a + t), 0.12 * cos(a + t), 0.036, j % 2 ? p[1] : p[3])
      }
      break
    case 'knife_rake':
      for (let i = 0; i < 2; i++) {
        if (i && t < 0.36) continue
        const q = sat((t - i * 0.36) * 1.53)
        g.save()
        g.translate(0.52, -0.56 + i * 0.23)
        g.rotate(i ? 0.23 : -0.28)
        const reach = 0.7 * sat(0.45 + q * 3)
        g.scale(i ? -1 : 1, 1)
        g.globalAlpha *= sat((1 - q) * 2)
        const x = -0.2 + 0.77 * sat(q * 2.5)
        for (const side of [-1, 1])
          spark(g, x - 0.12, side * 0.076, -reach, 0, 0.01, i ? '#fcaaff' : '#82ffde')
        spark(g, x, 0, -reach * 1.15, 0.03, 0.068, i ? '#fc5a96' : '#2abbaa')
        spark(g, x, 0, -reach * 1.11, 0.03, 0.021, '#f7fffc')
        g.restore()
      }
      break
    case 'knife_lift':
      g.translate(0.21, -0.58)
      g.rotate(-0.29)
      g.scale(1.23, 1)
      talon(g, 0.66, 1.49 - u * 2.56, -1.85 * sat(0.23 + 5 * t), 0.112, '#c02766', '#ffb9cc')
      break
    case 'smoke_bomb':
      g.globalCompositeOperation = 'source-over'
      for (let i = 0; i < 14; i++) {
        const d = 2 * rand(key + i * 13) - 1
        const r = (0.14 + 0.19 * rand(key + i * 2)) * sat(t * 8 + 0.2)
        const x = 0.22 + 0.88 * d * u
        const y = -r * 0.55 - (1 - Math.abs(d) * 0.83) * u * (0.14 + 0.85 * rand(key + 19 * i))
        oval(g, x, y, r, r * 0.87, 0.011, '#c692ee40', i % 3 === 0 ? '#63286e9f' : '#251537b0')
      }
      g.globalCompositeOperation = 'lighter'
      for (let j = 0; j < 17; j++) {
        const a = (0.12 + 0.8 * rand(key + 9 * j)) * PI,
          x = cos(a) * u,
          y = -sin(a) * u + 0.45 * t * t
        spark(g, 0.19 + x, y, 0.12 * cos(a + 0.8), -0.1 * sin(a + 0.8), 0.017, j % 3 ? '#fb72bb' : '#87f0dc')
      }
      break
    case 'shadow_fan':
      g.translate(0.22, -0.63)
      for (let i = -2; i <= 2; i++) {
        const a = i * 0.24,
          r = 0.19 + u * 0.84
        spark(g, r * cos(a), r * sin(a), -0.51 * cos(a), -0.51 * sin(a), 0.041, '#9245b8')
        spark(g, r * cos(a), r * sin(a), -0.43 * cos(a), -0.43 * sin(a), 0.013, '#afffdb')
      }
      break
    case 'knife_spiral': {
      g.translate(0, -0.82 - 0.13 * sin(t * PI))
      const a = t * tau * 1.42 - 0.84,
        r = 0.64 + 0.08 * sin(t * PI)
      g.rotate(0.25 * sin(PI * t))
      g.scale(1, 0.94)
      for (let i = 0; i < 2; i++) {
        const angle = a + i * PI
        talon(g, r, angle, 2.39, 0.122, i ? '#ef3066' : '#297eab', i ? '#ff9cc8' : '#6ffbdb')
        for (let j = 0; j < 8; j++) {
          const d = r + 0.04 + rand(key + j) * 0.13,
            b = angle - j * 0.28
          spark(g, d * cos(b), d * sin(b), -0.064 * sin(b), 0.064 * cos(b), 0.015, i ? '#ffa3cf' : '#b7ffea')
        }
      }
      break
    }
    case 'twin_drop':
      for (const side of [-1, 1]) {
        const x = 0.23 + side * 0.23,
          y = -1.25 + sat(t * 4) * 1.21
        spark(g, x, y, side * 0.12, -1.05, 0.092, side < 0 ? '#3ed7bf' : '#e23075')
        spark(g, x, y, side * 0.12, -1.02, 0.027, '#fff8ff')
        if (t > 0.21)
          for (let j = 0; j < 5; j++) {
            const width = 0.16 + j * 0.12
            spark(
              g,
              x + side * (t - 0.21) * width,
              -0.09,
              side * width,
              -0.04 - j * 0.067,
              0.017,
              j % 2 ? p[2] : p[1],
            )
          }
      }
      break
    case 'toxin_edge':
      g.translate(0.13, -0.19)
      for (const d of [-1, 1]) {
        g.save()
        g.translate(0, d * 0.13)
        g.rotate(-d * 0.14)
        spark(g, 0.86 * u, 0, -0.78, 0, 0.091, '#4eb126')
        spark(g, 0.9 * u, 0, -0.81, 0, 0.024, '#e1ffbd')
        for (let j = 0; j < 7; j++) {
          const dx = rand(key + 7 * j)
          oval(g, u * dx, -0.28 * sin(t * PI) * dx + d * 0.1 * rand(key + j), 0.023, 0.031, 0.006, p[3], p[1])
        }
        g.restore()
      }
      break
    case 'harvest_blades':
      g.translate(0.14, -0.44)
      g.rotate(-0.36 + 0.71 * t)
      g.scale(1.14, 0.52)
      for (let i = 0; i < 2; i++) {
        const q = 1.05 - 0.5 * sat((t - 0.57) * 2.4)
        const a = i * PI + tau * (t * 0.88 - 0.21)
        talon(g, q, a, 2.85, 0.16, '#369660', i ? '#c9ff59' : '#9affd3')
        for (let j = 0; j < 5; j++) {
          const d = a - 0.31 * j
          spark(g, q * cos(d), q * sin(d), -0.19 * sin(d), 0.19 * cos(d), 0.04, p[2])
        }
      }
      break
    default:
      return false
  }
  return true
}

// Crystals grow from a broad dark base to a faceted, translucent tip.
export function crystal(g: G, w: number, h: number, p: Palette) {
  g.beginPath()
  g.moveTo(-w, 0)
  g.lineTo(-w * 0.61, -h * 0.73)
  g.lineTo(0, -h)
  g.lineTo(w * 0.93, -h * 0.61)
  g.lineTo(w, 0)
  g.closePath()
  g.fillStyle = p[0] + 'bc'
  g.fill()
  g.lineWidth = 0.012
  g.strokeStyle = p[2]
  g.stroke()
  g.beginPath()
  g.moveTo(0, -h)
  g.lineTo(w * 0.93, -h * 0.61)
  g.lineTo(-w * 0.3, -h * 0.05)
  g.fillStyle = p[2] + 'b8'
  g.fill()
  line(g, -w, -h * 0.39, w * 0.93, -h * 0.61, 0.012, p[3])
}
export function mirrorEffect(g: G, e: Effect, p: Palette, t: number, key: number) {
  switch (e.cue) {
    case 'frost_door': {
      const q = sat((1 - t) * 5)
      const width = sat(0.04 + t * 3.7) * q
      g.translate(0, -0.62)
      g.scale(width, 0.2 + 0.8 * sat(t * 6 + 0.12))
      g.globalCompositeOperation = 'source-over'
      g.beginPath()
      for (let i = 0; i < 6; i++) {
        const a = (i * tau) / 6
        g.lineTo(0.47 * sin(a), 0.73 * cos(a))
      }
      g.closePath()
      g.fillStyle = '#1e60c669'
      g.fill()
      g.lineWidth = 0.034
      g.strokeStyle = '#72f8ff'
      g.stroke()
      g.globalCompositeOperation = 'lighter'
      for (const d of [-1, 1]) {
        line(g, 0.31 * d, 0.31, 0.31 * d, -0.31, 0.012, p[2])
        line(g, 0.31 * d, 0.31, 0, 0.58, 0.017, p[1])
        line(g, 0.31 * d, -0.31, 0, -0.58, 0.017, p[1])
        spark(g, 0.41 * d, -0.38, 0, -0.36, 0.035, p[2])
      }
      const y = 0.36 - 0.72 * ((t * 2) % 1)
      spark(g, 0.02, y, 0.3, -0.19, 0.049, '#bcfaff9a')
      spark(g, -0.07, y + 0.14, 0.17, -0.12, 0.015, p[2])
      glow(g, 0, 0.57, 0.48, p[0], 0.49)
      break
    }
    case 'frost_cage':
      g.globalCompositeOperation = 'source-over'
      for (let i = 0; i < 5; i++) {
        const d = i - 2,
          rise = sat(6 * t - 0.24 * Math.abs(d) + 0.15)
        g.save()
        g.translate(d * 0.185, -0.036)
        g.rotate(d * (0.14 - 0.24 * rise))
        crystal(g, 0.097, rise * (0.63 + Math.abs(d) * 0.18), p)
        g.restore()
      }
      g.globalCompositeOperation = 'lighter'
      spark(g, 0, -0.83, 0.39, 0.05, 0.039, p[2])
      break
    case 'frost_fan': {
      const q = 1 - (1 - t) ** 2
      for (let i = 0; i < 17; i++) {
        const length = 0.46 + 0.96 * rand(key + 7 * i)
        const a = (rand(key + 19 * i) - 0.5) * 1.14
        const x = length * q * cos(a),
          y = -0.46 + length * q * sin(a)
        g.save()
        g.translate(x, y)
        g.rotate(a + PI / 2)
        g.globalCompositeOperation = 'source-over'
        crystal(g, 0.026 + 0.026 * rand(i + key), 0.14 + 0.25 * rand(i + 81), p)
        g.restore()
        line(g, x, y, x - 0.3 * cos(a), y - 0.3 * sin(a), 0.014, p[1] + 'ad')
      }
      break
    }
    default:
      return false
  }
  return true
}
