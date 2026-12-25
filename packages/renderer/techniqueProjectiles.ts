import type { ProjectilePaint } from './fx'
import { flyingSword } from './swordFx'
import { ammunition } from './bowFx'
import { moltenRock } from './staffFx'
import { sunOptics } from './corona'
import { TICKS } from '../schema/model'
import { glow, line, oval, rand, sat, spark, tau, type Palette } from './paint'

type G = CanvasRenderingContext2D
const { sin, cos, PI } = Math

function snare(g: G, p: Palette, age: number, low: boolean) {
  const open = sat(age / 12)
  const angle = age * 0.017
  const r = 0.3 + open * 0.7
  g.globalAlpha = 0.47 + 0.43 * open
  oval(g, 0, 0, r, r, 0.029, p[1], '#192912b8')
  oval(g, 0, 0, 0.79 * r, 0.79 * r, 0.023, p[0])
  g.rotate(angle)
  for (let i = 0; i < 12; i++) {
    g.rotate(PI / 6)
    const d = (i % 2 ? 0.43 : 0.29) * r
    g.beginPath()
    g.moveTo(-0.11 * r, -r)
    g.lineTo(0, -0.94 * r + d)
    g.lineTo(0.14 * r, -r)
    g.closePath()
    g.fillStyle = p[1]
    g.fill()
    line(g, 0, -0.96 * r, 0, -0.94 * r + d, 0.034, p[2])
  }
  g.globalCompositeOperation = 'lighter'
  const pulse = (sin(age * 0.22) + 1) * 0.5
  if (!low) glow(g, 0, 0, 0.65, p[1], 0.38 + 0.3 * pulse)
  oval(g, 0, 0, 0.19, 0.19, 0.04, p[2])
  spark(g, 0, 0, 0, -0.3 * (0.65 + 0.35 * pulse), 0.116, p[2])
}
function vortex(g: G, p: Palette, t: number, low: boolean, aspect: number) {
  const r = 0.198 + 0.024 * cos(t * 0.15)
  const a = t * 0.061
  // The hollow throat occludes the far side of the bands. The near arcs are drawn last.
  const haze = g.createRadialGradient(0, 0, 0, 0, 0, 1)
  haze.addColorStop(0, '#090412ec')
  haze.addColorStop(0.36, '#240e54c6')
  haze.addColorStop(0.72, p[0] + '58')
  haze.addColorStop(1, p[1] + '05')
  oval(g, 0, 0, 1, 1, 0.01, p[1] + '7e')
  g.fillStyle = haze
  g.fill()
  g.globalCompositeOperation = 'lighter'
  for (let j = 0; j < 5; j++) {
    const angle = a * 1.2 + (j * tau) / 5
    g.beginPath()
    for (let k = 0; k <= 24; k++) {
      const f = k / 24,
        d = 0.96 - 0.73 * f,
        q = angle + f * 2.58
      g.lineTo(cos(q) * d, sin(q) * d)
    }
    g.lineWidth = 0.013 + 0.008 * sin(a + j)
    g.strokeStyle = p[1] + '98'
    g.stroke()
  }
  for (let i = 0; i < (low ? 12 : 42); i++) {
    const f = (rand(i * 3 + 10) + t * 0.0125) % 1,
      q = i * 2.4 + f * 4.81
    const d = 1 - f * 0.84
    spark(g, d * cos(q), d * sin(q), -0.076 * sin(q), 0.076 * cos(q), 0.005 + rand(i + 33) * 0.009, p[i % 3])
  }
  g.save()
  g.scale(1, aspect)
  // Raise the throat above enemies gathered at the centre. Particles curve up from the floor.
  const lift = 0.735
  for (let i = 0; i < (low ? 4 : 10); i++) {
    const sign = i % 2 === 0 ? 1 : -1
    const x = sign * (0.55 + rand(i + 6) * 0.36)
    const y = (rand(i + 11) - 0.5) * 0.25
    const drift = sin(a + i) * 0.2
    g.beginPath()
    g.moveTo(x, y)
    g.bezierCurveTo(0.25 * x, y - 0.28, x * 0.67 + drift, -lift + 0.08, 0, -lift)
    g.strokeStyle = i % 3 ? p[1] + '50' : p[2] + '70'
    g.lineWidth = 0.006
    g.stroke()
    const u = (rand(i * 13) + t * 0.021) % 1,
      v = 1 - u
    const px = x * v ** 3 + 0.75 * x * v * v * u + 3 * (x * 0.67 + drift) * v * u * u
    const py = y * v ** 3 + 3 * (y - 0.28) * v * v * u + 3 * (-lift + 0.08) * v * u * u - lift * u ** 3
    spark(g, px, py, sign * -0.031, -0.053, 0.012, p[2])
  }
  g.translate(0, -lift)
  glow(g, 0, 0, r * 2.1, p[1], 0.64)
  g.rotate(-0.18)
  oval(g, 0, 0, 0.52, 0.07, 0.008, p[2] + 'bb')
  g.globalCompositeOperation = 'source-over'
  oval(g, 0, 0, r, r, 0.018, '#f2ceff', '#0a061d')
  g.globalCompositeOperation = 'lighter'
  oval(g, 0, 0, r + 0.021, r + 0.021, 0.021, p[0])
  for (let j = 0; j < 3; j++) {
    g.beginPath()
    g.ellipse(0, 0, 0.53 - j * 0.028, 0.083 + j * 0.012, 0, 0.12, PI - 0.12)
    g.strokeStyle = j === 0 ? '#ffdcad' : p[1]
    g.lineWidth = 0.012
    g.stroke()
  }
  g.restore()
}

export function techniqueField(
  g: G,
  b: ProjectilePaint,
  h: number,
  scale: number,
  zScale: number,
  p: Palette,
  low: boolean,
) {
  const id = b.def.appearance,
    t = b.age
  if (id === 'corona_lens' || id === 'corona_core') {
    sunOptics(g, id === 'corona_lens', t, h)
  } else if (id === 'shadow_knives') {
    g.scale(h, h)
    g.translate(0, -0.51)
    const life = sat(t / b.def.lifetime)
    const radius = (0.52 + 0.16 * sat(life * 3)) * sat((1 - life) * 3.54)
    g.globalAlpha *= sat(life * 8)
    for (let i = 0; i < 3; i++) {
      const a = (i * tau) / 3 + 0.62 * life - 0.2
      g.save()
      g.rotate(a)
      g.translate(0, -radius)
      g.rotate((1 - sat(life * 2.16)) * PI)
      line(g, 0, -0.24, 0, -0.09, 0.051, '#3c1942')
      line(g, 0, -0.24, 0, -0.09, 0.016, '#ff9fc6')
      line(g, -0.094, -0.111, 0.094, -0.111, 0.024, '#ffe994')
      g.beginPath()
      g.moveTo(-0.04, -0.095)
      g.quadraticCurveTo(-0.106, 0.08, 0.056, 0.27)
      g.quadraticCurveTo(0.012, 0.05, 0.054, -0.095)
      g.closePath()
      g.fillStyle = '#51236f'
      g.strokeStyle = '#83ffe2'
      g.lineWidth = 0.017
      g.fill()
      g.stroke()
      spark(g, 0, -0.12, 0, -0.08, 0.03, '#fff9e7')
      g.restore()
    }
  } else if (id === 'snare' || id === 'void_gate') {
    g.scale(scale * b.def.radius, zScale * b.def.radius)
    if (id === 'snare') snare(g, p, t, low)
    else vortex(g, p, t, low, scale / zScale)
  } else if (id === 'prism_guard') {
    g.scale(h, h)
    g.translate(0, -0.56)
    g.globalCompositeOperation = 'lighter'
    const angle = t * 0.07
    for (let i = 0; i < 4; i++) {
      const a = angle + (PI / 2) * i,
        x = 0.48 * cos(a),
        y = 0.126 * sin(a) + 0.06 * cos(a)
      g.save()
      g.translate(x, y)
      g.rotate(0.21 * cos(a))
      g.globalAlpha = 0.48 + sin(a) * 0.3
      const w = 0.075 + 0.071 * Math.abs(sin(a))
      for (const side of [-1, 1]) {
        g.beginPath()
        g.moveTo(0, -0.39)
        g.lineTo(w * side, -0.23)
        g.lineTo(w * side, 0.23)
        g.lineTo(0, 0.39)
        g.closePath()
        g.lineWidth = 0.008
        g.strokeStyle = '#b3eaff'
        g.fillStyle = side < 0 ? '#658aff78' : '#bfebff30'
        g.fill()
        g.stroke()
      }
      spark(g, 0, 0, 0, -0.28, 0.028, p[2])
      g.restore()
    }
  } else if (id === 'wind_plume') {
    g.scale(h, h)
    g.globalCompositeOperation = 'lighter'
    g.translate(0, -0.18)
    for (const side of [-1, 1]) {
      g.beginPath()
      g.moveTo(-1.05, 0.33 * side)
      g.quadraticCurveTo(-0.19, 0.29 * side, 0.18, 0)
      g.lineWidth = 0.017
      g.strokeStyle = p[1]
      g.stroke()
      for (let j = 0; j < 4; j++)
        spark(g, -j * 0.15, 0.067 * j * side, -0.29, 0.095 * side, 0.021, p[1 + (j % 2)])
    }
    glow(g, 0, 0, 0.18, p[1])
  } else return false
  return true
}

export function techniqueShot(g: G, b: ProjectilePaint, h: number, p: Palette, low: boolean, scale: number) {
  const id = b.def.appearance
  if (ammunition(g, b, h, p, low)) return true
  if (id === 'poison_vial') {
    g.scale(h, h)
    g.rotate(0.24 * b.age)
    g.globalCompositeOperation = 'source-over'
    oval(g, 0, 0, 0.143, 0.143, 0.026, '#1e3527', '#335341')
    oval(g, 0, 0.012, 0.118, 0.11, 0.013, '#d7ffe2', '#79d91e')
    line(g, 0, -0.086, 0, -0.21, 0.098, '#ecfbd5')
    line(g, -0.073, -0.202, 0.073, -0.202, 0.056, '#965629')
    spark(g, -0.057, -0.017, 0.034, -0.084, 0.018, '#fff')
    g.globalCompositeOperation = 'lighter'
    glow(g, 0, 0.033, 0.248, p[1], 0.48)
    return true
  }
  if (id === 'barbed_hook') {
    g.scale(h, h)
    const distance = Math.min(4, (b.age * b.def.speed * scale) / (TICKS * h))
    for (let i = 0; i < distance; i += 0.095) oval(g, -i, 0, 0.058, 0.028, 0.013, '#ffda85')
    g.globalCompositeOperation = 'source-over'
    line(g, -0.27, 0, 0.038, 0, 0.046, '#334767')
    for (const d of [-1, 1]) {
      g.beginPath()
      g.moveTo(-0.25, 0)
      g.quadraticCurveTo(0.23, d * 0.104, -0.16, d * 0.173)
      g.lineTo(-0.086, d * 0.065)
      g.closePath()
      g.fillStyle = '#43d4c5'
      g.fill()
      g.strokeStyle = '#c3ffff'
      g.lineWidth = 0.013
      g.stroke()
    }
    return true
  }
  if (id === 'magma_rock') {
    moltenRock(g, h, b.age, p, low)
    return true
  }
  if (id === 'fall_saber' || id === 'orbit_saber') {
    const falling = id === 'fall_saber'
    g.scale(h, h)
    g.globalCompositeOperation = 'lighter'
    if (!low) {
      glow(g, 0, 0, 0.3, p[1], 0.3)
      if (falling) spark(g, 0, 0, -0.9, 0, 0.049, p[1])
    }
    if (falling) {
      // Bodies collide at the foot of the sword, not halfway down its blade.
      g.translate(-0.46, 0)
      g.scale(1.03, 1.09)
    } else g.scale(0.81, 0.93)
    flyingSword(g, p, falling)
    return true
  }
  if (id === 'sky_arrow') {
    g.scale(h, h)
    g.globalCompositeOperation = 'lighter'
    const tail = Math.min(1.8, 0.18 * b.age)
    spark(g, 0, 0, -tail, 0, 0.054, p[0] + 'ae')
    spark(g, 0, 0, -tail * 0.96, 0, 0.018, p[2])
    for (let j = -1; j <= 1; j += 2) {
      spark(g, -0.29, 0.075 * j, -tail * 0.72, 0.014 * j, 0.009, p[1])
      spark(g, -0.33, 0, -0.15, 0.07 * j, 0.024, p[1])
      spark(g, 0.02, 0, -0.15, 0.059 * j, 0.025, p[2])
    }
    line(g, -0.52, 0, 0, 0, 0.016, '#fff7c4')
    return true
  }
  if (!['solar_arrow', 'fuse_arrow', 'prism_star', 'dark_star'].includes(id)) return false
  const t = b.age
  g.scale(h, h)
  g.globalCompositeOperation = 'lighter'
  if (id === 'solar_arrow' || id === 'fuse_arrow') {
    const sun = id === 'solar_arrow'
    const len = sun ? 1.03 : 0.49
    const tail = Math.min(sun ? 2.6 : 0.86, t * 0.18)
    spark(g, -0.15, 0, -tail, 0, sun ? 0.112 : 0.064, p[0] + 'ab')
    spark(g, -0.25, 0, -tail * 0.75, 0, 0.034, p[2] + 'bb')
    if (!low) glow(g, 0, 0, sun ? 0.42 : 0.24, p[0], 0.86)
    g.globalCompositeOperation = 'source-over'
    line(g, -len, 0, 0.05, 0, 0.042, '#261831')
    line(g, -len, 0, 0.05, 0, 0.022, sun ? '#ffd865' : '#daeaff')
    for (const side of [-1, 1]) {
      spark(g, -len * 0.91, 0, -len * 0.27, 0.068 * side, 0.031, p[1])
      spark(g, -0.13, 0, -0.23, 0.098 * side, 0.018, p[2])
    }
    spark(g, -0.115, 0, 0.27, 0, 0.088, p[1])
    spark(g, -0.105, 0, 0.24, 0, 0.044, p[3])
    g.globalCompositeOperation = 'lighter'
    if (sun) {
      for (let j = 0; j < 3; j++) oval(g, -0.64 + j * 0.17, 0, 0.08, 0.26 - 0.048 * j, 0.011, p[2] + 'ba')
    } else {
      g.translate(-0.056, 0)
      g.rotate(t * 0.09)
      oval(g, 0, 0, 0.21, 0.21, 0.012, p[2] + 'ae')
      for (let j = 0; j < 4; j++) {
        g.rotate(PI / 2)
        spark(g, 0.22, 0, 0.084, 0, 0.021, p[2])
      }
    }
  } else {
    const dark = id === 'dark_star'
    const radius = dark ? 0.32 : 0.204
    spark(g, 0, 0, -radius * 4.8, 0, radius * 0.91, p[0] + 'b8')
    glow(g, 0, 0, radius * 1.7, p[1], 0.61)
    g.rotate(t * 0.11)
    for (let j = 0; j < 8; j++) {
      g.rotate(tau / 8)
      spark(g, radius * 0.76, 0, (j % 2 ? 0.42 : 1.08) * radius, 0, radius * 0.34, p[j % 3])
    }
    g.globalCompositeOperation = 'source-over'
    oval(g, 0, 0, radius, radius, 0.016, p[2], dark ? '#190e33' : p[1])
    if (!dark)
      for (let j = 0; j < 4; j++) {
        g.rotate(PI / 2)
        spark(g, 0, 0, radius * 0.94, 0, 0.042, '#fff2e7')
      }
  }
  return true
}
