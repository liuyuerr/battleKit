import type { Effect } from '../runtime/model'
import { daggerEffect, mirrorEffect } from './weaponFx'
import { swordEffect } from './swordFx'
import { bowEffect } from './bowFx'
import { staffEffect } from './staffFx'
import { corona } from './corona'
import { burst, glow, line, oval, rand, sat, spark, tau, type Palette } from './paint'

type G = CanvasRenderingContext2D
const { sin, cos, PI } = Math

// Tapered, faceted blades. The local tip is at (0,0) so the last frame pins it to the ground.
function blade(g: G, p: Palette, width: number, length: number) {
  g.save()
  g.scale(width, length)
  g.globalCompositeOperation = 'source-over'
  for (const side of [-1, 1]) {
    g.beginPath()
    g.moveTo(0, 0)
    g.lineTo(side * 0.94, -0.23)
    g.lineTo(side * 0.73, -0.73)
    g.lineTo(0, -0.78)
    g.closePath()
    g.fillStyle = side > 0 ? p[0] + 'cc' : p[2] + 'ee'
    g.fill()
    g.beginPath()
    g.moveTo(0, -0.71)
    g.lineTo(2.28 * side, -0.81)
    g.lineTo(1.62 * side, -0.695)
    g.lineTo(0.48 * side, -0.657)
    g.fillStyle = '#ffe8ae'
    g.fill()
  }
  g.fillStyle = '#3b304c'
  g.fillRect(-0.28, -0.95, 0.56, 0.23)
  g.fillStyle = '#fff5c8'
  g.fillRect(-0.1, -0.94, 0.2, 0.21)
  g.globalCompositeOperation = 'lighter'
  line(g, 0, -0.66, 0, -0.07, 0.1, p[2])
  spark(g, 0, -0.738, 0, -0.092, 0.57, p[1])
  spark(g, 0, -0.95, 0, -0.054, 0.43, '#ffd482')
  g.restore()
}
function pinwheel(g: G, n: number, radius: number, size: number, phase: number, color: string) {
  for (let i = 0; i < n; i++) {
    const a = phase + (tau * i) / n,
      x = cos(a),
      y = sin(a)
    spark(g, x * radius, y * radius, x * size, y * size, size * 0.29, color)
  }
}
function wing(g: G, p: Palette, t: number, dir: number) {
  g.save()
  g.scale(dir, 1)
  const f = sat(t * 4)
  for (let i = 0; i < 10; i++) {
    const u = i / 9,
      a = -0.5 - u * 0.88 + 0.24 * t
    const r = (0.97 - 0.31 * u) * (0.54 + 0.46 * f)
    const x = 0.04 + 0.46 * u,
      y = -0.53 - u * 0.13
    const dx = cos(a) * r,
      dy = sin(a) * r
    g.beginPath()
    g.moveTo(x, y)
    g.quadraticCurveTo(x + dx * 0.62, y + dy * 0.39, x + dx, y + dy)
    g.quadraticCurveTo(x + dx * 0.48, y + dy * 0.36 - 0.14, x, y)
    g.fillStyle = p[i % 2] + '8c'
    g.fill()
    line(g, x, y, x + dx, y + dy, 0.008, p[2] + 'cf')
    spark(g, x + dx * (1 + t * 0.28), y + dy * (1 + t * 0.28), -0.08, 0.065, 0.014, p[2])
  }
  g.restore()
}
function filaments(g: G, p: Palette, t: number, dx: number, dy: number, fire: boolean, key: number) {
  const d = Math.hypot(dx, dy)
  if (!d) return
  g.save()
  g.translate(0, fire ? -0.33 : -0.26)
  g.rotate(Math.atan2(dy, dx))
  const a = fire ? 1 : sin((sat((t + 0.065) * 5) * PI) / 2)
  const width = fire ? 0.068 : 0.016
  line(g, 0, 0, d * a, 0, width * 3, p[0] + '45')
  line(g, 0, 0, d * a, 0, width, p[1] + 'af')
  line(g, 0, 0, d * a, 0, width * 0.36, p[3])
  const n = fire ? 44 : 13
  for (let j = 0; j < n; j++) {
    const q = (j + rand(key + j)) / n
    if (q > a) continue
    const dist = q * d,
      phase = (rand(j + key + 3) + t * 1.75) % 1
    const size = fire ? 0.23 + rand(j + 1) * 0.39 : 0.027
    const y = fire ? -phase * size : 0
    if (fire) {
      const flicker = sin(t * 9 + j * 5) * 0.135
      const top = -size * (1 - phase ** 2)
      g.beginPath()
      g.moveTo(dist - 0.095, 0.036)
      g.bezierCurveTo(dist - 0.075, -0.17, dist + 0.145, top * 0.55, dist + flicker, top)
      g.quadraticCurveTo(dist + 0.085, top * 0.57, dist + 0.07, 0.017)
      g.fillStyle = j % 2 ? p[0] + 'ad' : p[1] + '99'
      g.fill()
      spark(g, dist + 0.02, y, 0.008, -0.082 * (1 - phase), 0.008, p[2])
    } else spark(g, dist, 0, 0, -size * (1 - phase), 0.02, p[1 + (j % 2)])
  }
  glow(g, d * a, 0, fire ? 0.53 : 0.14, p[1])
  g.restore()
}

// Cue space is normalised by the hero's height. Endpoints come from captured world
// coordinates and deliberately keep their span when the artist changes effect scale.
export function techniqueEffect(g: G, e: Effect, p: Palette, t: number, key: number, dx: number, dy: number) {
  const u = 1 - (1 - t) ** 3
  switch (e.cue) {
    case 'grapple': {
      // The camera provides both live endpoints, so retracting links follow a moving victim.
      const hand = dx < 0 ? -0.19 : 0.23
      g.translate(hand, -0.49)
      const len = Math.hypot(dx - hand, dy)
      if (len < 0.04) break
      g.rotate(Math.atan2(dy, dx - hand))
      const n = Math.min(48, Math.max(2, Math.round(len / 0.105)))
      g.globalCompositeOperation = 'source-over'
      for (let i = 0; i < n; i++) {
        const a = (i + 0.5) / n
        const sag = Math.sin(a * PI) * (0.012 + t * t * 0.23)
        const r = i % 2 ? 0.015 : 0.033
        oval(g, len * a, sag, (len / n) * 0.72, r, 0.026, '#111b27')
        oval(g, len * a, sag, (len / n) * 0.72, r, 0.012, i % 2 ? '#ffda8a' : p[2])
      }
      g.translate(len, 0)
      g.rotate(0.9 * t)
      g.beginPath()
      g.moveTo(-0.15, 0.01)
      g.quadraticCurveTo(0.27, 0.12, 0.08, -0.19)
      g.lineTo(0.01, -0.09)
      g.strokeStyle = p[2]
      g.lineWidth = 0.032
      g.stroke()
      glow(g, 0, 0, 0.21, p[0])
      break
    }
    case 'frost_shackle': {
      const a = sat(t * 5)
      oval(g, 0, -0.02, 0.57, 0.15, 0.014, p[2], p[0] + '39')
      for (const side of [-1, 1]) {
        g.save()
        g.translate(side * 0.36, -0.03)
        g.rotate(0.61 * side)
        blade(g, p, 0.045, 0.64 * a)
        g.restore()
      }
      g.translate(0, -0.1)
      oval(g, 0, 0, 0.37, 0.097, 0.034, p[0])
      oval(g, 0, -0.014, 0.37, 0.097, 0.015, p[2])
      for (let j = 0; j < 9; j++) {
        const b = j / 8
        const x = (b - 0.5) * 0.85
        oval(g, x, 0.13 * sin(PI * b), 0.069, j % 2 ? 0.016 : 0.036, 0.013, p[2])
      }
      glow(g, 0, 0.12, 0.18, p[1], 0.8)
      spark(g, 0, 0.12, 0, -0.27, 0.068, p[2])
      break
    }
    case 'sonar': {
      g.translate(0, -0.58)
      for (let side = -1; side <= 1; side += 2)
        for (let i = 0; i < 3; i++) {
          const r = 0.19 + (i + t) * 0.17
          const a = side === 1 ? 0 : PI
          g.beginPath()
          g.arc(0, 0, r, a - 0.68, a + 0.68)
          g.lineWidth = 0.029 - i * 0.005
          g.strokeStyle = i === 0 ? p[2] : p[1] + 'c2'
          g.stroke()
        }
      for (let i = -3; i <= 3; i++) {
        const amp = (0.12 - 0.02 * Math.abs(i)) * (0.4 + Math.abs(Math.sin(t * PI * 3 + i)))
        line(g, i * 0.051, -amp, i * 0.051, amp, 0.02, p[2])
      }
      break
    }
    case 'sword_crown': {
      const f = sat(t * 3)
      for (let i = -3; i <= 3; i++) {
        g.save()
        g.translate(0.05, -0.55)
        g.rotate(i * (0.04 + 0.29 * f))
        g.translate(0, -0.21 - u * 0.08)
        blade(g, p, 0.042, 0.68 - 0.063 * Math.abs(i))
        g.restore()
      }
      glow(g, 0, -0.67, 0.61, p[0], 0.43)
      break
    }
    case 'sword_seal': {
      g.scale(1, 0.36)
      g.rotate(0.54 * t)
      const r = 1.14 - 0.19 * t
      oval(g, 0, 0, r, r, 0.009, p[1] + 'ca', p[1] + '0e')
      oval(g, 0, 0, r - 0.074, r - 0.074, 0.015, p[0] + '8d')
      pinwheel(g, 7, r, 0.144, t, p[2])
      g.beginPath()
      for (let i = 0; i < 8; i++) {
        const a = t + (tau * i * 3) / 7
        g.lineTo(cos(a) * r, sin(a) * r)
      }
      g.lineWidth = 0.009
      g.strokeStyle = p[1] + 'ad'
      g.stroke()
      break
    }
    case 'sky_sword':
    case 'ice_pin': {
      const great = e.cue === 'sky_sword'
      const enter = great ? sat((t * 46) / 17) : 1
      const y = great ? -1.85 * (1 - enter ** 3) : 0
      g.translate(0, y)
      g.rotate(great ? 0.065 : -0.23)
      glow(g, 0, -0.59, great ? 0.72 : 0.32, p[0], 0.59)
      for (let i = -3; i <= 3; i++)
        spark(g, i * 0.044, -0.21, 0, -(0.66 + rand(i + 2) * 0.66) * (1 - u), 0.013, p[1])
      blade(g, p, great ? 0.119 : 0.064, great ? 1.62 : 1)
      if (great) {
        for (let j = 0; j < 5; j++) {
          const y = -0.35 - j * 0.13
          spark(g, 0, y, 0, -0.067, 0.044, '#ffda8c')
          spark(g, 0, y, 0, -0.04, 0.021, p[3])
        }
        if (enter < 1) break
      }
      oval(g, 0, 0, u * (great ? 1.21 : 0.45), 0.24 * u, 0.019, p[2] + 'aa')
      if (great) burst(g, p, t, 24, key, 0.73)
      break
    }
    case 'ice_ridge': {
      const len = Math.abs(dx) || 3.3
      const reach = sat((t + 0.08) * 8)
      g.beginPath()
      g.moveTo(-0.15, -0.31)
      g.quadraticCurveTo(len * 0.64, -0.17, len * reach, -0.44)
      g.quadraticCurveTo(len * 0.64, -0.27, -0.15, -0.31)
      g.fillStyle = p[2] + 'b4'
      g.fill()
      for (let i = 0; i < 29; i++) {
        const k = (i + rand(key + i) * 0.89) / 29,
          age = sat(t * 1.5 - k * 0.33)
        if (age <= 0) continue
        const size = (1 - (1 - age) ** 6) * (1 - age ** 3)
        const h = (i % 4 === 0 ? 0.53 + rand(key + i) * 0.56 : 0.12 + rand(i + 19) * 0.37) * size
        const x = k * len,
          y = (rand(key + i + 9) - 0.5) * 0.33
        const r = (0.046 + 0.091 * rand(i + 222)) * size
        g.save()
        g.translate(x, y)
        g.rotate(-0.28 + rand(i + key) * 1.29)
        g.globalCompositeOperation = 'source-over'
        const tint = g.createLinearGradient(0, 0, 0, -h)
        tint.addColorStop(0, '#1b3e99a0')
        tint.addColorStop(0.58, '#3cd9fbb8')
        tint.addColorStop(1, '#c5fdffec')
        g.beginPath()
        g.moveTo(-r, 0.015)
        g.lineTo(-r * 0.64, -h * 0.64)
        g.lineTo(r * 0.65, -h)
        g.lineTo(r, -h * 0.4)
        g.lineTo(r * 0.72, 0)
        g.closePath()
        g.fillStyle = tint
        g.fill()
        g.lineWidth = 0.006
        g.strokeStyle = p[2] + 'a7'
        g.stroke()
        g.beginPath()
        g.moveTo(-r * 0.66, -h * 0.64)
        g.lineTo(r * 0.64, -h)
        g.lineTo(r * 0.24, -h * 0.3)
        g.fillStyle = '#e1ffffb5'
        g.fill()
        g.globalCompositeOperation = 'lighter'
        line(g, -r * 0.55, -h * 0.07, r * 0.65, -h, 0.007, p[2])
        spark(g, 0, -h - 0.09 * size, 0, -0.12 * size, 0.016, p[2])
        g.restore()
      }
      break
    }
    case 'cross_scar': {
      g.translate(0, -0.5)
      for (let j = 0; j < 2; j++) {
        if (j && t < 0.12) continue
        const size = (j ? 0.48 : 0.62) * (0.76 + u * 0.35),
          thick = 0.052 * (1 - t) + 0.006
        g.save()
        g.rotate(j ? -0.88 : 0.58)
        g.globalCompositeOperation = 'source-over'
        spark(g, -size * 0.36, 0, size * 1.34, 0, thick * 1.8, '#210d38d1')
        g.globalCompositeOperation = 'lighter'
        spark(g, -size * 0.36, 0, size * 1.34, 0, thick, p[1])
        spark(g, 0, 0, -size * 0.81, 0.006, thick * 0.39, p[3])
        g.restore()
      }
      glow(g, 0, 0, 0.2, p[2])
      burst(g, p, t, 8, key, 0.52)
      break
    }
    case 'thread':
      filaments(g, p, t, dx, dy, false, key)
      break
    case 'sun_trail':
      filaments(g, p, t, dx, dy, true, key)
      break
    case 'feather_wake':
      wing(g, p, t, -1)
      wing(g, p, t, 1)
      break
    case 'wing_mark':
      for (const z of [-0.268, 0, 0.268]) {
        oval(g, 0, z, 0.49, 0.157, 0.009, p[1] + 'bf', p[1] + '17')
        line(g, -0.17, z, -0.04, z + 0.044, 0.015, p[2])
        line(g, -0.04, z + 0.044, 0.16, z - 0.03, 0.015, p[2])
      }
      break
    case 'feather_fall': {
      oval(g, 0, 0, 0.66 * u, 0.21 * u, 0.012, p[2] + 'a6', p[1] + '2b')
      g.rotate(-0.36)
      line(g, 0, 0, 0, -0.66, 0.013, p[2])
      for (const side of [-1, 1]) spark(g, 0, -0.48, 0.077 * side, -0.23, 0.027, p[1])
      for (let i = 0; i < 6; i++) {
        const x = (rand(i + key) - 0.5) * 0.83
        spark(g, u * x, -Math.sin(t * PI) * rand(i + 6) * 0.5, x * 0.14, -0.11, 0.017, p[2])
      }
      break
    }
    case 'sun_dial':
    case 'sun_aperture': {
      g.translate(0.32, -0.63)
      const hot = e.cue === 'sun_aperture'
      const r = hot ? 0.49 - 0.14 * t : 0.26 + 0.25 * u
      if (hot) g.globalAlpha = 0.8 + 0.2 * sin(PI * t)
      const gold = hot ? '#ffe487' : p[1]
      glow(g, 0, 0, 0.49, p[0], 0.4)
      oval(g, 0, 0, r, r, hot ? 0.021 : 0.009, gold)
      oval(g, 0, 0, r * 0.79, r * 0.79, 0.007, gold + 'bb')
      pinwheel(g, 20, r, hot ? 0.085 : 0.046, t * 0.54, gold)
      if (hot) {
        pinwheel(g, 4, r, 0.19, 0, '#fff7a2')
        line(g, -0.13, 0, 1, 0, 0.009, '#ffe298')
        spark(g, 0, 0, 0.38, 0, 0.026, p[2])
      }
      break
    }
    case 'prism_burst': {
      g.translate(0, -0.54)
      g.rotate(-0.22 + 0.45 * t)
      for (let i = 0; i < 12; i++) {
        g.rotate(PI / 6)
        const r = (i % 2 ? 0.65 : 0.94) * (0.33 + 0.67 * u)
        g.globalCompositeOperation = 'source-over'
        spark(g, 0, -0.31 * r, 0, -0.8 * r, 0.116, p[0] + 'ba')
        spark(g, 0.034, -0.31 * r, -0.034, -0.8 * r, 0.061, '#85edffd6')
        g.globalCompositeOperation = 'lighter'
        spark(g, 0, -0.38 * r, 0, -0.57 * r, 0.028, p[2])
        line(g, 0, -0.6 * r, 0, -1.21 * r, 0.01, p[2])
      }
      glow(g, 0, 0, 0.45, p[1])
      pinwheel(g, 6, 0.23, 0.18, -t, p[3])
      break
    }
    case 'implosion': {
      g.translate(0, -0.47)
      const r = 0.94 * (1 - sat(t * 2.6)) ** 2 + 0.045
      g.globalCompositeOperation = 'source-over'
      oval(g, 0, 0, r, r, 0.019, '#f9d3ff', '#100d28eb')
      g.globalCompositeOperation = 'lighter'
      oval(g, 0, 0, r + 0.03, r + 0.03, 0.03, p[0])
      const shock = sat((t - 0.26) * 2)
      if (shock) {
        oval(g, 0, 0, 1.55 * shock, 0.49 * shock, 0.022, p[2] + 'cf')
        glow(g, 0, 0, 0.73, p[1], 1 - shock)
        burst(g, p, shock, 32, key, 1.29)
      }
      for (let i = 0; i < 16; i++) {
        const a = t * 1.7 + (tau * i) / 16
        spark(g, r * cos(a) * 1.3, r * sin(a) * 1.3, cos(a) * 0.28, sin(a) * 0.28, 0.016, p[1])
      }
      break
    }
    default:
      return (
        daggerEffect(g, e, p, t, key) ||
        mirrorEffect(g, e, p, t, key) ||
        swordEffect(g, e, p, t, key) ||
        bowEffect(g, e, p, t, key) ||
        staffEffect(g, e, p, t, key) ||
        corona(g, e, t, key, dx, dy)
      )
  }
  return true
}
