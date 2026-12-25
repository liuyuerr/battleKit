import { atlasFor, makeSurface, part, type Atlas, type PaintContext, type Surface } from './actors/atlas'
import { sampleMotion, type Key } from './actors/motion'

import type { Pose, Job } from '../schema/model'
export type { Pose }

export interface ActorPose {
  kind: 'hero' | 'enemy' | 'elite'
  job?: Job
  /** Feet position and standing height in canvas user space. */
  x: number
  y: number
  height: number
  facing: 1 | -1
  pose: Pose
  /** Normalized local action progress, including recovery. */
  progress: number
  /** Simulation time in seconds. Used for idle breathing, gait and cloth. */
  time: number
  /** Brief hit highlight, from zero to one. */
  hurt: number
  frozen: boolean
  variant: number
}

const deg = Math.PI / 180
const staffColors: Partial<Record<Pose, string>> = {
  staff_bolt: '#868aff',
  staff_zenith: '#ffae42',
  staff_beam: '#ff722a',
  staff_overload: '#ffb93b',
  staff_scribe: '#ff9146',
  staff_rune: '#ff753f',
  staff_stamp: '#ffcc62',
  staff_comet: '#ff923b',
  staff_kindle: '#ff9c35',
  staff_crush: '#ff762e',
  staff_open: '#62eaff',
  staff_close: '#85f2ff',
  staff_frost: '#62c8ff',
  staff_conduct: '#94a0ff',
  staff_chime: '#968dff',
  staff_cyclone: '#94affe',
  staff_bloom: '#97ff8f',
}

// Two-link solve in screen coordinates. Keep the boot planted on its target
// while letting the knee and elbow follow the changing root position.
function leg(
  g: PaintContext,
  a: Atlas,
  x: number,
  y: number,
  tx: number,
  ty: number,
  spread: number,
  fall: number,
) {
  const dx = tx - x,
    dy = ty - y
  const distance = Math.max(1, Math.hypot(dx, dy))
  const knee = Math.sqrt(Math.max(0, 23.45 * 23.45 - distance * distance * 0.25))
  const bend = knee / distance
  const kx = (x + tx) * 0.5 + dy * bend,
    ky = (y + ty) * 0.5 - dx * bend
  const calf = Math.atan2(kx - tx, ty - ky)
  const bootAngle = Math.max(0, Math.min(0.82, (-ty - 4) * 0.065)) * (1 - fall) - 0.75 * fall
  part(g, a, 'trousers', x, y, Math.atan2(x - kx, ky - y), spread, Math.hypot(kx - x, ky - y) / 23)
  part(g, a, 'shin', kx, ky, calf, spread, Math.hypot(tx - kx, ty - ky) / 22)
  part(g, a, 'boot', tx, ty, bootAngle, spread, 1)
}

// Work in bow space. Both tips stay on the limbs while the nock follows the string hand.
function drawString(g: PaintContext, p: ActorPose, k: Key, x: number, y: number, angle: number) {
  const pulled =
    p.pose === 'bow_draw' ||
    p.pose === 'bow_anchor' ||
    (p.pose.startsWith('bow_') && p.pose !== 'bow_guide' && p.pose !== 'bow_snap' && p.progress < 0.48)
  const dx = k[1] + k[5] - x,
    dy = k[2] + k[6] - y
  const c = Math.cos(angle),
    s = Math.sin(angle)
  const u = pulled ? Math.min(-18, dx * c + dy * s) : -19
  const v = pulled ? dy * c - dx * s : 0
  g.save()
  g.translate(x, y)
  g.rotate(angle)
  g.beginPath()
  g.moveTo(-19, -43)
  g.lineTo(u, v)
  g.lineTo(-19, 43)
  g.lineWidth = 1.6
  g.strokeStyle = '#101e33a6'
  g.stroke()
  g.lineWidth = 0.74
  g.strokeStyle = '#f5ffc7'
  g.stroke()
  if (pulled) {
    g.translate(u, v)
    g.rotate(Math.atan2(-v - 2, -u))
    g.beginPath()
    g.moveTo(0, 0)
    g.lineTo(55, 0)
    g.lineWidth = 2
    g.strokeStyle = '#63313c'
    g.stroke()
    g.lineWidth = 0.88
    g.strokeStyle = '#fcffce'
    g.stroke()
    g.beginPath()
    g.moveTo(57, 0)
    g.lineTo(48, -3.6)
    g.lineTo(50, 0)
    g.lineTo(48, 3.6)
    g.closePath()
    g.fillStyle = '#9affdb'
    g.fill()
    g.strokeStyle = '#155866'
    g.stroke()
    if (p.pose === 'bow_anchor' || p.pose === 'bow_punch' || p.pose === 'bow_brace') {
      g.strokeStyle = '#f9d88a'
      g.lineWidth = 1.6
      g.beginPath()
      g.moveTo(40, -5)
      g.lineTo(56, 0)
      g.lineTo(40, 5)
      g.stroke()
    }
  } else if (p.pose === 'bow_guide' || (p.pose === 'bow_snap' && p.progress < 0.48)) {
    // The fired arrow is already in flight. Keep only a thin electric wire
    // between the empty string and the directing hand until the second press.
    g.strokeStyle = '#a5ddff'
    g.lineWidth = 1.45
    g.beginPath()
    g.moveTo(u, v)
    const tx = dx * c + dy * s,
      ty = dy * c - dx * s
    for (let i = 1; i <= 6; i++) {
      const q = i / 6
      g.lineTo(u + (tx - u) * q, ty * q + (i < 6 ? 3 * Math.sin(i * 5 + p.time * 37) : 0))
    }
    g.stroke()
  }
  g.restore()
}

// The grip has already been constrained by arm reach. Use that same transform
// for the blade, flame and staff crystal so they stay together at full reach.
function weapon(
  g: PaintContext,
  atlas: Atlas,
  tx: number,
  ty: number,
  blade: number,
  spread: number,
  p?: ActorPose,
  key?: Key,
) {
  const job = p?.kind === 'hero' ? (p.job ?? 'swordsman') : undefined
  const time = p && !p.frozen ? p.time + p.variant * 0.351 : 0
  let length = 1
  if (p && job === 'archer' && key) drawString(g, p, key, tx, ty, blade)
  if (
    p &&
    job === 'swordsman' &&
    p.pose.startsWith('sword_') &&
    p.pose !== 'sword_drop' &&
    p.pose !== 'sword_break'
  ) {
    // Sweeps travel towards/away from the camera. Project the path as an
    // ellipse through the wrist. Only the two ground strikes bury the point.
    const turn = p.pose === 'sword_turn'
    const y = Math.sin(blade)
    if (turn || y > 0) {
      const depth = turn ? 0.27 : Math.min(1, Math.max(0.15, (-ty - 8) / 66))
      const x = Math.cos(blade)
      blade = Math.atan2(y * depth, x)
      length = Math.hypot(x, y * depth)
    }
  }
  if (p && job === 'swordsman' && (p.pose === 'sword_drive' || p.pose === 'sword_flare')) {
    g.save()
    g.translate(tx, ty)
    g.rotate(blade)
    g.scale(length, 1)
    const heat = p.pose === 'sword_drive' ? p.progress : 1 - p.progress
    for (let j = 0; j < 8; j++) {
      const x = 10 + j * 7
      const flame = heat * (11 + 6 * Math.sin(2 * j + time * 35))
      g.beginPath()
      g.moveTo(x - 5, 0)
      g.quadraticCurveTo(x + 4, -6, x + 10, -5 - flame)
      g.lineTo(x + 8, -1)
      g.fillStyle = j % 2 ? '#ff8621df' : '#ff4316ef'
      g.fill()
    }
    g.restore()
  }
  part(g, atlas, 'weapon', tx, ty, blade, length)
  part(g, atlas, 'grip', tx, ty, blade, spread, spread)
  const light = p && job === 'mage' && staffColors[p.pose]
  if (light) {
    // Attached to the actual crystal, independent of the projectile's logical mount.
    g.save()
    g.translate(tx, ty)
    g.rotate(blade)
    g.translate(41, 0)
    const radius =
      p.pose === 'staff_bolt'
        ? 4 + 12 * Math.max(0, 1 - Math.abs(p.progress - 0.4) * 4)
        : 19 + 11 * Math.sin(p.progress * Math.PI)
    const core = g.createRadialGradient(0, 0, 1, 0, 0, radius)
    core.addColorStop(0, '#fffef7')
    core.addColorStop(0.24, light + 'd9')
    core.addColorStop(1, light + '00')
    g.globalCompositeOperation = 'lighter'
    g.fillStyle = core
    g.fillRect(-radius, -radius, 2 * radius, 2 * radius)
    g.rotate(time * 5)
    for (let i = 0; i < 3; i++) {
      g.rotate((Math.PI * 2) / 3)
      g.fillStyle = light
      g.fillRect(radius * 0.61, -1, 4, 2)
    }
    g.restore()
  }
}

function arm(
  g: PaintContext,
  atlas: Atlas,
  x: number,
  y: number,
  tx: number,
  ty: number,
  spread: number,
  blade: number | null,
  drop: number,
  actor?: ActorPose,
  key?: Key,
) {
  let dx = tx - x,
    dy = ty - y
  const d = Math.max(0.5, Math.hypot(dx, dy))
  const reach = Math.min(1, 32.6 / d)
  dx *= reach
  dy *= reach
  tx = x + dx
  ty = y + dy
  // The sword elbow bends back. The other elbow passes below the palm.
  const offset = Math.sqrt(Math.max(0, 16.5 * 16.5 - d * d * 0.25)) / (reach * d)
  const angle = Math.atan2(-dx, dy)
  let curl = 1
  if (blade !== null) curl = (1 - 2 * Math.min(1, Math.max(0, (-dy - 1) / 9))) * (1 - 0.8 * drop)
  const ex = x + dx * 0.5 - dy * offset * curl
  const ey = y + dy * 0.5 + dx * offset * curl
  const upper = Math.atan2(x - ex, ey - y)
  const lower = Math.atan2(ex - tx, ty - ey)
  part(g, atlas, 'sleeve', x, y, upper, spread, Math.hypot(ex - x, ey - y) / 15.5)
  part(g, atlas, 'gauntlet', ex, ey, lower, spread, Math.hypot(ex - tx, ey - ty) / 15.8)
  if (blade !== null) {
    part(g, atlas, 'shoulder', x, y, Math.sin(angle) * 0.32 - 0.35 * drop, spread, spread)
    weapon(g, atlas, tx, ty, blade, spread, actor, key)
  } else {
    part(g, atlas, 'hand', tx, ty, lower + Math.PI * 0.5, spread, spread)
  }
}

function scarf(
  g: PaintContext,
  hero: boolean,
  neckX: number,
  neckY: number,
  time: number,
  wind: number,
  drop: number,
  shadow: boolean,
) {
  const a = Math.sin(time * 5.8),
    b = Math.cos(time * 4.9 + 0.45)
  const rise = wind * 15 + drop * 8
  const top = -7 + b * 2.8 - rise
  const mid = -4 + a * 3.5 - rise * 0.75
  const bottom = 15 + b * 4.3 - rise
  g.save()
  g.translate(neckX - 5, neckY)
  g.scale((hero ? 1 : 0.69) * (1 + wind * 0.23), (1 - drop * 0.45) * (shadow ? 0.68 : 1))
  g.beginPath()
  g.moveTo(0, 0)
  g.bezierCurveTo(-16, 0, -24, bottom, -48, bottom - 5)
  g.lineTo(-41, bottom + 0.5)
  g.lineTo(-47, bottom + 3.5)
  g.quadraticCurveTo(-29, bottom + 8, 0, 6)
  g.closePath()
  g.fillStyle = shadow ? '#972253' : hero ? '#d2491c' : '#9b223c'
  g.fill()
  g.lineWidth = 1
  g.strokeStyle = '#240e21'
  g.stroke()
  g.beginPath()
  g.moveTo(-47, bottom - 4)
  g.quadraticCurveTo(-27, bottom + 2, -4, 2)
  g.quadraticCurveTo(-20, bottom + 6, -43, bottom - 1)
  g.fillStyle = shadow ? '#ff5f92' : hero ? '#ff9436' : '#ec3544'
  g.fill()

  g.beginPath()
  g.moveTo(-1, 4)
  g.bezierCurveTo(-18, mid - 12, -32, top + 12, -54, top - 2)
  g.lineTo(-49, top + 5)
  g.lineTo(-54, top + 5)
  g.bezierCurveTo(-35, top + 20, -22, mid - 6, -1, 9)
  g.closePath()
  g.fillStyle = shadow ? '#df297e' : hero ? '#f9881d' : '#d42c44'
  g.fill()
  g.stroke()
  g.beginPath()
  g.moveTo(-1, 5)
  g.bezierCurveTo(-21, mid - 9, -30, top + 13, -53, top - 1)
  g.bezierCurveTo(-33, top + 19, -18, mid - 9, -1, 8)
  g.fillStyle = shadow ? '#ff9ec6' : hero ? '#ffe170' : '#ff7460'
  g.fill()
  g.beginPath()
  g.moveTo(-19, mid)
  g.bezierCurveTo(-33, mid + 4, -40, top + 10, -49, top + 6)
  g.bezierCurveTo(-39, top + 15, -29, mid + 4, -19, mid)
  g.fillStyle = shadow ? '#802770' : hero ? '#c33522' : '#78152d'
  g.fill()
  g.restore()
}

function daggerAngle(p: ActorPose, key: Key, wave: number) {
  const t = p.progress
  switch (p.pose) {
    case 'knife_wheel':
      return 166 - 103 * Math.max(0, Math.min(1, (t - 0.63) * 4))
    case 'knife_dive':
    case 'knife_land':
      return 98 - 117 * Math.max(0, Math.min(1, (t - 0.6) * 3.1))
    case 'knife_slide':
      return -19 + 29 * Math.sin(t * Math.PI)
    case 'knife_recoil':
      return -19 + 30 * Math.sin(t * Math.PI)
    case 'knife_reap':
      return -19 - 149 * Math.sin(t * Math.PI) ** 4
    case 'knife_fan':
      if (t >= 0.48 && t < 0.79) return null
      break
  }
  return key[8] < 0 ? 166 : p.pose === 'cross_cut' ? -32 : -19 + 7 * wave
}

function drawRig(g: PaintContext, p: ActorPose) {
  const hero = p.kind === 'hero',
    elite = p.kind === 'elite'
  const job = hero ? (p.job ?? 'swordsman') : undefined
  const archer = job === 'archer',
    dual = job === 'assassin'
  const spread = hero ? (dual ? 0.87 : archer ? 0.92 : 1) : elite ? 1.24 : 1.1
  const time = p.frozen ? 0 : p.time
  const t = time + p.variant * 0.351
  const k = sampleMotion(p, time)
  const rx = k[1],
    ry = k[2],
    lean = k[3] * deg,
    head = k[4] * deg
  const cos = Math.cos(lean),
    sin = Math.sin(lean)
  const neckX = rx + 30 * sin,
    neckY = ry - 30 * cos
  const shouldersX = rx + 23 * sin,
    shouldersY = ry - 23 * cos
  const wind = k[14]
  const fall = p.pose === 'fall' ? Math.min(1, Math.max(0, (p.progress - 0.26) / 0.38)) : 0
  const shoulder = 6.5 * spread * (1 - 0.88 * fall)
  const a = atlasFor(p.kind, job)
  const wave = Math.sin(t * 4) * (1 - fall)
  // Spin around the hips only during flight. Tuck, extension, takeoff and landing
  // use separately keyed joints, so neither planted foot pivots through the floor.
  const wheel = p.pose === 'knife_wheel' && p.progress > 0.16 && p.progress < 0.91
  if (wheel) {
    const phase = (p.progress - 0.16) / 0.75
    g.save()
    g.translate(rx, ry)
    g.rotate((phase - 0.048 * Math.sin(phase * 2 * Math.PI)) * Math.PI * 2)
    g.translate(-rx, -ry)
  }
  // Loose cloth follows the torso while the feet are positioned in world space.
  if (!archer && job !== 'mage') scarf(g, hero, neckX, neckY, t, wind, fall, dual)
  const hairX = neckX - 7 * Math.cos(head) + 14 * Math.sin(head)
  const hairY = neckY - 7 * Math.sin(head) - 14 * Math.cos(head)
  part(
    g,
    a,
    'mane',
    hairX,
    hairY,
    head * 0.45 + 0.13 + wave * 0.09 + wind * 0.33 + fall * 0.57,
    hero ? 0.91 : elite ? 1 : 0.66,
    (hero ? 0.75 : 0.86) * (1 - 0.47 * fall),
  )
  const offHand = archer
    ? p.pose.startsWith('bow_') || p.pose === 'idle' || p.pose === 'run'
      ? k[7]
      : p.pose === 'fall'
        ? -85 * fall
        : 10 + lean * 18
    : dual
      ? daggerAngle(p, k, wave)
      : null
  arm(
    g,
    a,
    shouldersX + shoulder * cos,
    shouldersY + shoulder * sin,
    rx + k[8],
    ry + k[9],
    spread,
    offHand === null ? null : offHand * deg,
    fall,
    archer ? p : undefined,
    k,
  )
  part(g, a, 'coat', rx, ry, (lean * 0.46 + wind * 0.6 + 0.055 * wave) * (1 - fall), spread, 1 - 0.7 * fall)
  leg(g, a, rx + 4, ry, k[12], k[13], spread, fall)
  part(g, a, 'chest', rx, ry, lean, spread)
  leg(g, a, rx - 4, ry, k[10], k[11], spread, fall)
  part(g, a, 'belt', rx, ry, lean * 0.25 + fall * -1, spread)
  part(g, a, 'head', neckX, neckY, head, elite ? 1.05 : 1, 1)
  part(g, a, 'collar', neckX, neckY, lean * 0.65, spread)
  arm(
    g,
    a,
    shouldersX - shoulder * cos,
    shouldersY - shoulder * sin,
    rx + k[5],
    ry + k[6],
    spread,
    archer ||
      (job === 'swordsman' && p.pose === 'sword_guide' && p.progress >= 0.48) ||
      (dual &&
        ['knife_throw', 'knife_fan', 'knife_toss', 'hook_cast', 'wire_cast'].includes(p.pose) &&
        p.progress >= 0.48 &&
        p.progress < 0.8)
      ? null
      : k[7] * deg,
    fall,
    p,
  )
  if (wheel) g.restore()
}

// Tint the full silhouette rather than individual pieces so there are no
// hard seams where two translucent armor segments overlap. A single scratch
// surface is shared across all actors and is allocated only on demand.
let scratch: Surface | undefined
function highlighted(g: CanvasRenderingContext2D, p: ActorPose, scale: number) {
  const poseScale = Math.min(3, Math.max(1, scale * 2))
  const resolution = 3
  const canvas = (scratch ??= makeSurface(244 * resolution, 168 * resolution))
  const h = canvas.getContext('2d') as PaintContext
  const w = Math.ceil(244 * poseScale),
    height = Math.ceil(168 * poseScale)
  h.clearRect(0, 0, w, height)
  h.save()
  h.setTransform(poseScale, 0, 0, poseScale, 122 * poseScale, 151 * poseScale)
  drawRig(h, p)
  h.globalCompositeOperation = 'source-atop'
  if (p.frozen) {
    h.fillStyle = 'rgba(70,190,255,.57)'
    h.fillRect(-122, -151, 244, 168)
  }
  if (p.hurt > 0) {
    h.fillStyle = '#fffbe5'
    h.globalAlpha = Math.min(1, p.hurt) * 0.92
    h.fillRect(-122, -151, 244, 168)
  }
  h.restore()
  g.drawImage(canvas, 0, 0, w, height, -122, -151, w / poseScale, height / poseScale)
}

/** Draw a single fighter, without scene shadows, damage labels or combat FX. */
export function drawActor(ctx: CanvasRenderingContext2D, p: ActorPose): void {
  if (!(p.height > 0)) return
  const scale = p.height / 100
  ctx.save()
  try {
    ctx.translate(p.x, p.y)
    ctx.scale(p.facing * scale, scale)
    ctx.imageSmoothingEnabled = true
    if (p.frozen || p.hurt > 0) highlighted(ctx, p, scale)
    else drawRig(ctx, p)
  } finally {
    ctx.restore()
  }
}
