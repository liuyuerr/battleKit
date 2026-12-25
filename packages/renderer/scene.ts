import { drawSprite } from './sprites'
import { drawActor } from './actors'
import { flightHeight } from './actors/motion'
import { ballista, companion } from './actors/companion'
import { HealthTrails } from './health'
import { CombatAudio } from './audio'
import { mountScale, samplePresentation, shakeTravel, stageFraming, stagePan } from './presentation'
import { asset } from './assets'
import { drawStatus, stateColor, statusLabel } from './statusFx'
import { BattleLabels, defenseLabel, drawBullet, drawNumber, effect, glow, palettes, rand } from './fx'
import { clamp, RAD, touches, type Point, type Volume } from '../runtime/geometry'
import type { Actor, Effect } from '../runtime/model'
import type { World } from '../runtime/world'

type G = CanvasRenderingContext2D
type Pt = { x: number; y: number }
export type SceneOptions = {
  game?: boolean
  /** Host-supplied forecasts are rendered separately from live collisions. */
  warnings?: readonly { area: Volume; progress: number; source: number; label: string }[]
  boxes?: boolean
  grid?: boolean
  health?: boolean
  numbers?: boolean
  sound?: boolean
  selected?: string
  zoom?: number
  handles?: boolean
  effects?: boolean
  /** Follow the system preference by default. The editor can explicitly opt in or out. */
  motion?: boolean
  /** One editor audition, without changing the world clock or emitting commands. */
  cameraPreview?: { x: number; y: number; punch: number }
  /** Optional top-right HUD bounds, local CSS pixels. */
  statusPanel?: Pick<DOMRectReadOnly, 'left' | 'bottom'>
  /** Room for a left-hand overlay alongside the player, in local CSS pixels. */
  leftInset?: number
}
type AreaHandle = { field: 'offset' | 'radius' | 'angle' | 'width' | 'depth'; area: Volume }
type FlightHandle = { field: 'shotStart' | 'shotEnd'; facing: number; moveLock?: boolean }
export type Handle = Pt & { id: string } & (AreaHandle | FlightHandle)
const tau = Math.PI * 2
const isNumber = (e: Effect) => ['damage', 'healNumber', 'blocked', 'shieldNumber'].includes(e.cue)
const isBehind = (e: Effect) =>
  [
    'warning',
    'dash',
    'trail',
    'charge',
    'guard',
    'vortex',
    'ice_bloom',
    'life_tree',
    'sword_plunge',
    'cloud_spiral',
    'cinder_pinch',
    'shockwave',
    'pulse',
    'meteor',
    'afterimage',
    'fracture',
    'miasma',
    'reticle',
    'wing_mark',
    'sword_seal',
    'sword_crown',
    'prism_burst',
    'corona_halo',
    'corona_sight',
    'ice_ridge',
    'feather_wake',
    'petals',
    'focus',
    'crescent',
  ].includes(e.cue)
const isField = (appearance: string) => ['sanctuary', 'snare', 'void_gate'].includes(appearance)
const clamp01 = (x: number) => clamp(x, 0, 1)
// During heavy bursts, combine visible labels by target and damage type.
// Cloning the first label prevents any mutation of the simulation's visual queue during a seek.
function reduceNumbers(numbers: Effect[]) {
  if (numbers.length <= 16) return numbers
  const map = new Map<string, Effect>()
  for (const e of numbers) {
    const key = e.cue + '_' + (e.target ?? e.seq)
    const label = map.get(key)
    if (label) {
      label.value += e.value
      label.t = e.t
      label.x = e.x
      label.z = e.z
    } else map.set(key, { ...e })
  }
  return [...map.values()]
}

export class Scene {
  readonly g: G
  readonly image = new Image()
  readonly audio = new CombatAudio()
  readonly healthTrails = new HealthTrails()
  readonly handles: Handle[] = []
  protected lastWorld?: World
  private lastSound = 0
  private reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  private options: SceneOptions = {}
  private off = false
  private bulletPixels = new Set<number>()
  private gameLabels = new BattleLabels()
  width = 0
  height = 0
  scale = 0
  zScale = 0
  base = 0
  cx = 0
  actorSize = 0
  constructor(public canvas: HTMLCanvasElement) {
    const g = canvas.getContext('2d', { alpha: false })
    if (!g) throw new Error('请使用支持 Canvas 2D 的浏览器')
    this.g = g
    this.image.onload = () => {
      if (!this.off && this.lastWorld) this.render(this.lastWorld, this.options)
    }
    this.image.src = asset('temple.webp')
  }
  dispose() {
    this.off = true
    this.image.onload = null
    this.audio.dispose()
    this.lastWorld = undefined
  }
  project(p: Point): Pt {
    return { x: this.cx + p.x * this.scale, y: this.base + p.z * this.zScale }
  }
  worldPoint(x: number, y: number): Point {
    return { x: (x - this.cx) / this.scale, z: (y - this.base) / this.zScale }
  }
  hitHandle(x: number, y: number) {
    let picked: Handle | undefined
    let distance = Infinity
    for (const h of this.handles) {
      const dx = Math.abs(h.x - x),
        dy = Math.abs(h.y - y)
      if (dx > 10 || dy > 10 || dx * dx + dy * dy >= distance) continue
      picked = h
      distance = dx * dx + dy * dy
    }
    return picked
  }
  size(a: Actor) {
    const factor = a.team === 'player' ? 1.04 : a.id === 102 ? 1.12 : 0.91 + (a.id % 3) * 0.024
    return this.actorSize * factor * (1 + a.z * 0.03)
  }
  actorAt(x: number, y: number) {
    return this.lastWorld?.actors
      .slice()
      .sort((a, b) => b.z - a.z)
      .find((a) => {
        const p = this.project(a),
          h = this.size(a)
        return Math.abs(x - p.x) < h * 0.37 && y >= p.y - h && y <= p.y + h * 0.12
      })
  }
  render(w: World, opts: SceneOptions = {}) {
    if (this.off) return
    const { canvas, g } = this
    const W = canvas.clientWidth,
      H = canvas.clientHeight
    if (W <= 0 || H <= 0) return
    const dpr = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(4500000 / (W * H)))
    const dw = Math.round(W * dpr),
      dh = Math.round(H * dpr)
    if (canvas.width !== dw || canvas.height !== dh) {
      canvas.width = dw
      canvas.height = dh
    }
    g.setTransform(dw / W, 0, 0, dh / H, 0, 0)
    this.width = W
    this.height = H
    if (this.lastWorld !== w) this.lastSound = 0
    this.lastWorld = w
    this.options = opts
    this.handles.length = 0
    if (opts.sound) {
      for (const e of w.effects) {
        if (e.seq <= this.lastSound || !e.sound || w.time - e.t > 2) continue
        const sound = e.presentation
        if (sound?.op === 'PlaySound') this.audio.playSound(sound.soundId, sound.gain)
        else this.audio.play(e.cue)
      }
    }
    if (w.effects.length) this.lastSound = w.effects[w.effects.length - 1].seq
    if (opts.health !== false) this.healthTrails.sample(w.time, w.effects)
    this.paint(w, opts)
    if (opts.boxes && opts.handles) this.drawHandles()
  }
  protected paint(w: World, opts: SceneOptions) {
    const { g, width: W, height: H } = this
    const game = !!opts.game
    const zoom = opts.zoom ?? 1
    const framing = stageFraming(W, H, game, zoom)
    const inset = opts.leftInset ? opts.leftInset + framing.actorSize * 0.48 : 0
    const pan = stagePan(w.hero.x * framing.scale, W, w.hero.x < 0 ? inset : 0)
    const show = opts.effects !== false
    const motion = opts.motion ?? !this.reducedMotion?.matches
    const presentation = samplePresentation(w.effects, w.time, !motion)
    const camera = motion && opts.cameraPreview ? opts.cameraPreview : presentation
    const travel = shakeTravel(W, H)
    const shiftX = camera.x * travel.x
    const magnify = 1 + camera.punch
    const base = H * (game ? (W / H < 1.12 ? 0.614 : 0.675) : 0.752)
    this.actorSize = framing.actorSize * magnify
    this.scale = framing.scale * magnify
    this.zScale = framing.zScale * magnify
    this.base = base + camera.y * travel.y
    this.cx = W * 0.5 + shiftX - pan * magnify
    // The middle of the courtyard and projected world X=0 share one screen position.
    g.save()
    g.translate(this.cx, this.base)
    g.scale(magnify, magnify)
    g.translate(-W / 2, -base)
    this.paintBackground(
      game,
      base,
      framing.zScale,
      travel.pad,
      w.options.bounds.x * framing.scale,
      zoom,
      inset,
    )
    g.translate(pan, 0)
    this.atmosphere(w.time)
    g.restore()
    if (show && presentation.opacity) {
      g.save()
      g.globalAlpha = presentation.opacity
      g.fillStyle = '#06081b'
      g.fillRect(0, 0, W, H)
      g.restore()
    }
    if (opts.grid) this.grid()
    const units = w.actors.slice().sort((a, b) => a.z - b.z || b.id - a.id)
    for (const a of units) {
      const p = this.project(a),
        h = this.size(a)
      if (!a.alive && w.time - a.deadAt > 56) continue
      g.fillStyle = '#03081584'
      g.beginPath()
      g.ellipse(p.x, p.y + 1, h * 0.4, h * 0.073, 0, 0, tau)
      g.fill()
      g.fillStyle = '#01040c95'
      g.beginPath()
      g.ellipse(p.x, p.y + 1, h * 0.25, h * 0.037, 0, 0, tau)
      g.fill()
    }
    if (opts.warnings)
      for (const warning of opts.warnings)
        this.region(warning.area, false, false, undefined, warning.progress)
    if (opts.boxes) {
      for (const v of w.areas) this.region(v, v.id === opts.selected)
      for (const a of units)
        if (a.alive) {
          const p = this.project(a)
          const hit = w.areas.some(
            (k) => !k.selection && !!k.hostile === (a.team === 'player') && touches(k, a, a.radius),
          )
          g.beginPath()
          g.ellipse(p.x, p.y, a.radius * this.scale, a.radius * this.zScale, 0, 0, tau)
          g.strokeStyle = hit ? '#ffc169' : a.team === 'player' ? '#60eddcba' : '#ff727995'
          g.lineWidth = 1.25
          g.stroke()
          if (hit) {
            g.fillStyle = '#ffa74144'
            g.fill()
          }
        }
    }
    const numbers: Effect[] = []
    for (const e of w.effects) {
      if (isNumber(e)) numbers.push(e)
      else if (show && isBehind(e)) this.effect(e, w)
    }
    for (const b of w.bullets)
      if (!b.removed && (b.wave || isField(b.def.appearance))) {
        const p = this.project(b)
        drawBullet(
          g,
          b,
          p.x,
          p.y,
          this.actorSize,
          this.scale,
          opts.boxes ? this.zScale : 0,
          w.activeProjectiles > 96,
          this.zScale,
        )
      }
    const height = w.hero.alive ? flightHeight(w.hero) : 0
    const airborne = height > 1.04
    for (const a of units) if (!airborne || a !== w.hero) this.paintUnit(a, w)
    if (airborne) this.paintUnit(w.hero, w)
    const count = w.activeProjectiles
    const dense = count > 96
    const variants = dense ? new Map<object, number>() : undefined
    for (const ent of w.entities) {
      const p = this.project(ent),
        size = this.actorSize * 0.12
      const color = palettes[ent.step.element]
      const phase = (w.time - ent.start) / 10
      g.save()
      g.translate(p.x, p.y)
      g.fillStyle = '#04081680'
      g.beginPath()
      g.ellipse(0, 0, size * 1.2, size * 0.32, 0, 0, tau)
      g.fill()
      if (ent.kind === 'ballista') {
        const target = ent.target?.alive ? ent.target : undefined
        const dx = target ? (target.x - ent.x) * this.scale : 0
        const facing = dx ? Math.sign(dx) : ent.cast.facing
        const elevation = target ? Math.atan2((target.z - ent.z) * this.zScale, Math.abs(dx)) : 0
        ballista(g, size * 1.15, color, w.time - ent.start, ent.interval, facing, elevation)
      } else companion(g, size, color, phase, ent.kind === 'totem')
      g.restore()
    }
    this.bulletPixels.clear()
    for (const b of w.bullets) {
      if (b.removed || b.wave || isField(b.def.appearance)) continue
      const p = this.project(b)
      if (p.x < -64 || p.x > W + 64) continue
      if (dense && !opts.boxes && b.def.motion !== 'arc' && b.def.motion !== 'fall') {
        let variant = variants!.get(b.def)
        if (variant === undefined) {
          variant = variants!.size
          variants!.set(b.def, variant)
        }
        const key = (Math.round(p.x / 3) * 8192 + Math.round(p.y / 3)) * 2048 + variant
        if (this.bulletPixels.has(key)) continue
        this.bulletPixels.add(key)
      }
      drawBullet(g, b, p.x, p.y, this.actorSize, this.scale, opts.boxes ? this.zScale : 0, dense, this.zScale)
    }
    if (show) for (const e of w.effects) if (!isNumber(e) && !isBehind(e)) this.effect(e, w)
    // Keep the same collision rules through takeoff and landing. A strike at
    // touchdown must not paint its damage over the health bars in the editor.
    this.gameLabels.reset(W, H, game ? opts.statusPanel : undefined)
    if (!game) this.gameLabels.top = 2
    if (airborne) {
      const p = this.project(w.hero)
      const h = this.size(w.hero)
      this.gameLabels.reserve(p.x, p.y - h * height, p.y - h * 0.54, h * 0.44)
    }
    if (opts.health !== false) for (const a of units) if (a.alive) this.health(a, w)
    const labels = reduceNumbers(numbers)
    if (game && labels === numbers && labels.length > 1) {
      // Packed damage waves may run out of room. Prioritize large hits from the latest tick.
      labels.sort((a, b) => a.t - b.t || a.value - b.value)
    }
    if (opts.numbers !== false && labels !== numbers) this.totals(labels, w.time)
    else if (opts.numbers !== false)
      for (let j = 0; j < labels.length; j++) {
        const i = game ? labels.length - 1 - j : j
        const e = labels[i],
          age = w.time - e.t,
          p = this.project(e)
        let offset = 0
        for (let k = i - 1; k >= 0 && k > i - 12; k--) {
          const prev = labels[k]
          if (Math.abs(e.x - prev.x) < 0.7 && Math.abs(e.z - prev.z) < 1.1 && e.t - prev.t < 23) offset++
        }
        drawNumber(g, e, age, p.x, p.y, this.actorSize, offset, this.gameLabels)
      }
  }
  private drawHandles() {
    const g = this.g
    for (const h of this.handles) {
      g.save()
      g.translate(h.x, h.y)
      g.beginPath()
      if (h.field === 'shotStart' || h.field === 'shotEnd') g.arc(0, 0, 5, 0, tau)
      else if (h.field === 'offset') g.arc(0, 0, 4, 0, tau)
      else if (h.field === 'angle') {
        g.rotate(Math.PI * 0.25)
        g.rect(-3.25, -3.25, 6.5, 6.5)
      } else g.rect(-3.5, -3.5, 7, 7)
      g.fillStyle =
        h.field === 'shotStart'
          ? '#47eaff'
          : h.field === 'shotEnd'
            ? '#ffc04f'
            : h.field === 'offset'
              ? '#ff8b3e'
              : '#fff2de'
      g.fill()
      g.strokeStyle = h.field === 'shotStart' ? '#164357' : '#a54416'
      g.lineWidth = 1.35
      g.stroke()
      g.restore()
    }
  }
  private totals(labels: Effect[], time: number) {
    const g = this.g
    const font = clamp(this.actorSize * 0.115, 11, 21)
    const used: { x: number; y: number; half: number }[] = []
    g.save()
    g.font = 'bold ' + font + 'px Arial,"Microsoft YaHei",sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.lineWidth = 3
    g.lineJoin = 'round'
    // Prefer the latest event if every slot in the same screen column is occupied.
    for (const e of labels.sort((a, b) => b.t - a.t)) {
      const value = e.cue === 'blocked' ? defenseLabel(e) : (e.cue === 'healNumber' ? '+' : 'Σ ') + e.value
      const half = g.measureText(value).width * 0.5 + 5
      const p = this.project(e)
      const x = clamp(p.x, half, this.width - half)
      let y = p.y - this.actorSize * 1.32 - font * 0.36
      while (y > font && used.some((a) => Math.abs(a.x - x) < a.half + half && Math.abs(a.y - y) < font + 4))
        y -= font + 5
      if (y < font) continue
      used.push({ x, y, half })
      g.globalAlpha = clamp01((1 - (time - e.t) / e.ticks) * 2.55)
      g.strokeStyle = '#1d1527'
      g.strokeText(value, x, y)
      g.fillStyle = e.cue === 'healNumber' ? '#89ffc2' : palettes[e.element][2]
      g.fillText(value, x, y)
    }
    g.restore()
  }
  private effect(e: Effect, w: World) {
    if (e.presentation) return
    const rope = e.cue === 'grapple' && e.target !== undefined
    const from = rope ? w.getActor(e.source) : undefined
    const to = rope ? w.getActor(e.target!) : undefined
    const p = this.project(from ?? w.effectOrigin(e))
    const lift = e.mount ? mountScale(this.actorSize, e.mount.depth) : this.scale
    if (e.mount && e.cue === 'muzzle') p.x += e.mount.offsetX * (lift - this.scale)
    // Wide additive bursts can otherwise obscure every target in a packed group.
    const crowded = this.options.game && w.enemies.length > 1 && e.cue === 'burst' && e.scale > 1
    effect(
      this.g,
      e,
      w.time,
      p.x,
      p.y - (e.y ?? 0) * lift,
      this.actorSize,
      (from && to ? to.x - from.x : e.x2 - e.x) * this.scale,
      (from && to ? to.z - from.z : e.z2 - e.z) * this.zScale - (e.y2 ?? 0) * this.scale,
      crowded ? 0.46 : 1,
    )
  }
  private paintBackground(
    game: boolean,
    base: number,
    zScale: number,
    pad: number,
    boundary: number,
    zoom: number,
    inset: number,
  ) {
    const { g, image: img, width: W, height: H } = this
    const padX = pad + stagePan(boundary, W, inset)
    if (!img.naturalWidth) {
      g.fillStyle = '#193144'
      g.fillRect(-padX, -pad, W + 2 * padX, H + 2 * pad)
      return
    }
    // Size the artwork for both ends of the arena at 100%. Keep it attached to the
    // world during zoom, extending the crop only when a wider view needs more cover.
    const fullWidth = Math.max(W + 2 * (pad + stagePan(boundary / zoom, W, inset / zoom)), H * 1.7)
    const w = Math.max(W + 2 * padX, fullWidth * zoom)
    const depth = Math.min(zScale * 3.2, (game ? H * 0.151 : W * 0.09) * zoom)
    const plateau = base - depth
    const h = Math.max((plateau + pad) / 0.614, H * zoom, (w * img.naturalHeight) / img.naturalWidth)
    const dx = (W - w) * 0.5,
      dy = plateau - h * 0.614
    g.drawImage(img, dx, dy, w, h)
    if (h + dy < H + pad) {
      const dh = H + pad - h - dy + 1
      g.drawImage(
        img,
        0,
        img.naturalHeight * 0.86,
        img.naturalWidth,
        img.naturalHeight * 0.14,
        dx,
        h + dy - 1,
        w,
        dh,
      )
    }
    const shade = g.createLinearGradient(0, 0, 0, H)
    shade.addColorStop(0, game ? '#04091886' : '#070b1654')
    shade.addColorStop(0.28, '#050e1803')
    shade.addColorStop(0.75, '#08112507')
    shade.addColorStop(1, game ? '#080c19dc' : '#06091170')
    g.fillStyle = shade
    g.fillRect(-padX, -pad, W + 2 * padX, H + 2 * pad)
  }
  private atmosphere(t: number) {
    const g = this.g
    for (let i = 0; i < 29; i++) {
      const x = ((rand(i + 1) * this.width + t * 0.18) % (this.width + 30)) - 15,
        y = this.height * (0.29 + rand(i + 31) * 0.53) + Math.sin(t * 0.028 + i) * 6
      const k = (0.5 + 0.5 * Math.sin(t * 0.09 + i * 51)) * 0.52 + 0.18
      g.globalAlpha = k
      if (i % 4 === 0) glow(g, x, y, 4, '#ffb365', 0.67)
      g.fillStyle = '#ffe2a2'
      g.fillRect(x, y, 1.25, 1.25)
    }
    g.globalAlpha = 1
  }
  private grid() {
    const g = this.g
    g.save()
    g.lineWidth = 0.7
    for (let i = -14; i <= 14; i++) {
      const x = this.cx + i * this.scale
      g.strokeStyle = i ? '#c1deff3d' : '#c1deff85'
      g.beginPath()
      g.moveTo(x, this.base - 3.5 * this.zScale)
      g.lineTo(x, this.base + 3.5 * this.zScale)
      g.stroke()
      if (i % 2 === 0) {
        g.fillStyle = '#d6eaffb3'
        g.font = '10px Consolas,monospace'
        g.textAlign = 'center'
        g.fillText(i + 'm', x, this.base + 3.5 * this.zScale + 11)
      }
    }
    for (let i = -3; i <= 3; i++) {
      const y = this.base + this.zScale * i
      g.beginPath()
      g.moveTo(0, y)
      g.lineTo(this.width, y)
      g.strokeStyle = i ? '#c1deff47' : '#c1deff90'
      g.stroke()
    }
    g.restore()
  }
  protected region(v: Volume, selected: boolean, ghost = false, fill?: number, windup?: number) {
    const g = this.g,
      p = this.project(v)
    const at = (x: number, z: number) => ({ x: p.x + x * this.scale * v.facing, y: p.y + z * this.zScale })
    const handle = (field: AreaHandle['field'], x: number, z: number) => {
      if (selected) this.handles.push({ ...at(x, z), field, area: v, id: v.id })
    }
    g.save()
    g.beginPath()
    if (v.shape === 'segment' && v.end) {
      const dx = v.end.x - v.x,
        dz = v.end.z - v.z
      const angle = Math.atan2(dz, dx) - Math.PI / 2
      // Draw in metres before projecting. A depth-scaled screen stroke has the wrong radius.
      g.save()
      g.translate(p.x, p.y)
      g.scale(this.scale, this.zScale)
      g.arc(dx, dz, v.radius, angle, angle + Math.PI)
      g.arc(0, 0, v.radius, angle + Math.PI, angle + tau)
      g.closePath()
      g.restore()
      handle('radius', v.facing * Math.cos(angle) * v.radius, Math.sin(angle) * v.radius)
    } else if (v.shape === 'box') {
      g.rect(
        p.x - v.width * this.scale * 0.5,
        p.y - v.depth * this.zScale * 0.5,
        v.width * this.scale,
        v.depth * this.zScale,
      )
      handle('width', v.width / 2, 0)
      handle('depth', 0, v.depth / 2)
    } else if (v.shape === 'circle' || v.angle === 360) {
      g.ellipse(p.x, p.y, v.radius * this.scale, v.radius * this.zScale, 0, 0, tau)
      handle('radius', v.radius, 0)
      if (v.shape === 'sector') handle('angle', -v.radius, 0)
    } else {
      const half = v.angle * RAD * 0.5,
        center = v.facing > 0 ? 0 : Math.PI
      g.moveTo(p.x, p.y)
      g.ellipse(p.x, p.y, v.radius * this.scale, v.radius * this.zScale, 0, center - half, center + half)
      g.closePath()
      handle('radius', v.radius, 0)
      handle('angle', Math.cos(half) * v.radius, Math.sin(half) * v.radius)
      handle('angle', Math.cos(half) * v.radius, -Math.sin(half) * v.radius)
    }
    handle('offset', 0, 0)
    if (windup !== undefined) {
      // The outside line stays on the actual hit boundary as the windup fills in.
      g.fillStyle = '#ff40432e'
      g.fill()
      g.lineWidth = 2
      g.strokeStyle = windup > 0.8 ? '#fff1ad' : '#ff7274'
      g.stroke()
      g.clip()
      const r = (v.shape === 'box' ? Math.hypot(v.width, v.depth) * 0.5 : v.radius) * clamp01(windup)
      g.beginPath()
      g.ellipse(p.x, p.y, r * this.scale, r * this.zScale, 0, 0, tau)
      g.fillStyle = '#ff3b4259'
      g.fill()
      g.lineWidth = 1.5
      g.strokeStyle = '#ffb499df'
      g.stroke()
      g.restore()
      return
    }
    g.fillStyle = ghost ? '#ac9cfc' : v.hostile ? '#ff4043' : '#ff802c'
    g.globalAlpha = (fill ?? (selected ? 20 : 12)) * (ghost ? 0.005 : 0.01)
    g.fill()
    g.globalAlpha = 1
    g.setLineDash(ghost ? [6, 5] : [])
    g.strokeStyle = ghost ? '#c7aeff' : v.hostile ? '#ff7274' : selected ? '#ffb066' : '#ff915c'
    g.lineWidth = selected ? 2 : 1.4
    g.stroke()
    g.restore()
  }
  private paintUnit(a: Actor, w: World) {
    const p = this.project(a),
      h = this.size(a),
      age = w.time - a.hurtAt
    const hit =
      age >= 0 && age < 13 && a.alive && (a.team === 'enemy' || (!a.cast?.active && a.pose !== 'run'))
    const frozen = a.has('freeze')
    if (!a.alive && w.time - a.deadAt >= 56) return
    const g = this.g
    if (!a.alive) g.globalAlpha = clamp01(1 - (w.time - a.deadAt - 34) / 22)
    if (hit || !drawSprite(g, a.pose, 0, h, p.x, p.y, a.facing, a.progress))
      drawActor(g, {
        kind: a.team === 'player' ? 'hero' : a.id === 102 ? 'elite' : 'enemy',
        job: a.job,
        x: p.x,
        y: p.y,
        height: h,
        facing: a.facing,
        pose: hit ? 'hit' : a.pose,
        progress: hit ? age / 13 : a.progress,
        time: w.time / 60,
        hurt: clamp01(1 - (w.time - a.flashAt) / 8) * 0.84,
        frozen,
        variant: a.id,
      })
    g.globalAlpha = 1
    for (const b of a.statuses) drawStatus(g, b, p.x, p.y, h, w.time)
  }
  protected fillHealth(a: Actor, x: number, y: number, width: number, height: number, color: string) {
    const g = this.g
    const edge = this.healthTrails.edge(a)
    const actual = (width * a.hp) / a.maxHp
    if (edge > a.hp) {
      g.fillStyle = '#ffb989'
      g.fillRect(x + actual, y, (width * (edge - a.hp)) / a.maxHp, height)
    }
    g.fillStyle = color
    g.fillRect(x, y, actual, height)
    return actual
  }
  private health(a: Actor, w: World) {
    const g = this.g,
      p = this.project(a),
      h = this.size(a)
    const hero = a.team === 'player',
      compact = w.actors.length > 12
    if (hero && this.options.game) return
    const width = Math.round(clamp(this.scale * (hero ? 1.13 : 1.02), compact ? 16 : 35, compact ? 31 : 92))
    const clearance = !hero ? 1 : a.job === 'mage' ? 1.26 : a.job === 'archer' ? 1.06 : 1
    let x = Math.round(p.x - width * 0.5),
      y = Math.round(p.y - h * clearance - 13)
    const hh = compact ? 3 : 5
    const game = this.options.game
    const status = (game && a.statuses.find((s) => s.id === 'burn')) || a.statuses.at(-1)
    const other =
      !compact && a.statuses.length > 1 ? a.statuses.at(status === a.statuses.at(-1) ? -2 : -1) : undefined
    if (!compact && a.has('stun')) y -= Math.round(h * 0.24)
    const warning = a.cast?.active ? this.options.warnings?.find((item) => item.source === a.id) : undefined
    const statuses = other ? 30 : status ? 16 : 0
    if (hero && status && !compact) y -= 14
    if (!compact) {
      if (p.x < 0 || p.x > this.width) return
      const label = statuses + (warning ? 21 : 0)
      const slot = this.gameLabels.place(
        p.x,
        y + (hh - label) / 2,
        Math.max(width / 2 + 3, warning ? 34 : label ? 28 : 0),
        hh + label + 6,
      )
      if (!slot) return
      x = Math.round(slot.x - width / 2)
      y = Math.round(slot.y + (label - hh) / 2)
    }
    if (warning) {
      const mid = x + width / 2,
        top = y - (compact ? 0 : statuses) - 23
      const size = compact ? 10 : this.width >= 720 ? 12 : 11
      const text = warning.label.slice(0, 5)
      const length = text.length * size + 12
      g.save()
      g.fillStyle = '#341320ed'
      g.fillRect(mid - length * 0.5, top, length, 19)
      g.fillStyle = warning.progress > 0.8 ? '#ffe4a5' : '#ff665c'
      g.fillRect(mid - length * 0.5, top + 17, length * warning.progress, 2)
      g.font = 'bold ' + size + 'px "Microsoft YaHei",sans-serif'
      g.fillStyle = '#fff0cf'
      g.textAlign = 'center'
      g.fillText(text, mid, top + 13)
      g.restore()
    }
    g.fillStyle = '#101322d9'
    g.fillRect(x - 2, y - 2, width + 4, hh + 4)
    g.fillStyle = hero ? '#1c4951' : '#53333f'
    g.fillRect(x, y, width, hh)
    const actual = this.fillHealth(a, x, y, width, hh, hero ? '#57ddb0' : '#fa6462')
    g.fillStyle = '#ffffff42'
    g.fillRect(x, y, actual, 1)
    if (!compact) {
      g.fillStyle = '#11213c6b'
      for (let i = 1; i < 5; i++) g.fillRect(Math.floor(x + (width * i) / 5), y, 1, hh)
      for (let row = 0; row < (other ? 2 : 1); row++) {
        const current = row === 0 ? status : other
        if (!current) break
        const text = statusLabel(current)
        g.font = '600 ' + (this.width >= 720 ? 12 : 10) + 'px "Microsoft YaHei",sans-serif'
        g.fillStyle = stateColor(current)
        g.textAlign = 'center'
        g.strokeStyle = '#102031'
        g.lineWidth = 2.5
        g.lineJoin = 'round'
        const baseline = game ? y - 5 - 14 * row : row ? y - 5 : y + hh + 13
        g.strokeText(text, x + width * 0.5, baseline)
        g.fillText(text, x + width * 0.5, baseline)
      }
    }
  }
}
