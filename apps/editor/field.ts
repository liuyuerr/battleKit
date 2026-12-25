import { Scene, type SceneOptions } from '../../packages/renderer/scene'
import { type Point, clamp, type Actor, type World } from '../../packages/runtime'
import { mapProjection, type Camera, type Display, type Layer, type Overlay, type Shot } from './collision'

export type FieldOptions = SceneOptions & {
  camera: Camera
  display: Display
  ranges: Overlay
}
type Pixel = { x: number; y: number }
const TAU = Math.PI * 2
const amber = '#ffac64',
  cyan = '#56dcf0',
  faint = '#c1a6ff'
const colors = { hero: '#44e6c4', target: '#ff7178', hit: '#ffda61' }

/** Orthographic tooling lives entirely in the editor. The standalone game only imports Scene. */
export class EditorScene extends Scene {
  private overhead = false

  override actorAt(x: number, y: number) {
    if (!this.overhead) return super.actorAt(x, y)
    let nearest: Actor | undefined
    let best = Infinity
    for (const a of this.lastWorld?.actors ?? []) {
      const p = this.project(a)
      const d = Math.hypot(x - p.x, y - p.y)
      if (d <= Math.max(10, a.radius * this.scale) && d < best) {
        nearest = a
        best = d
      }
    }
    return nearest
  }

  protected override paint(w: World, opts: FieldOptions) {
    const { display: cfg, camera, ranges } = opts
    this.overhead = cfg.top
    if (this.overhead) {
      const { cx, base, scale } = mapProjection(this.width, this.height, camera)
      this.cx = cx
      this.base = base
      this.zScale = this.scale = scale
      this.board(!!opts.grid, w.options.bounds)
    } else {
      // Paint collision layers over decorative effects to keep measurements readable.
      super.paint(w, { ...opts, boxes: false })
    }
    if (cfg.boxes) {
      for (const layer of ranges.ghost) this.shapes(layer, true, opts)
      this.shapes(ranges.live, false, opts)
    }
    if (this.overhead) {
      for (const b of w.bullets) {
        if (b.removed) continue
        const p = this.project(b)
        this.circle(
          p,
          Math.max(2, Math.min(5, b.def.radius * this.scale * 0.4)),
          '#c3f8ff',
          1,
          b.def.motion === 'arc' || b.def.motion === 'fall' ? '#253b54' : '#41bad6',
        )
      }
    }
    for (const a of w.actors) {
      const hit = ranges.hits.has(a.id)
      if (!this.overhead && !cfg.boxes) break
      if (!a.alive && !hit && w.time - a.deadAt > 50) continue
      this.unit(a, w, hit, opts)
    }
    if (this.overhead && this.handles.length) this.freeCenters(w)
  }

  /** Leave room for dragging a unit when its centre is also the origin of an attack. */
  private freeCenters(world: World) {
    const g = this.g
    for (const h of this.handles) {
      if (h.field !== 'offset' && !('facing' in h)) continue
      const a = world.actors.find((a) => {
        const p = this.project(a)
        return Math.hypot(h.x - p.x, h.y - p.y) < Math.max(a.radius * this.scale, 11) + 7
      })
      if (!a) continue
      const dir = 'facing' in h ? h.facing : h.area.facing
      const p = this.project(a)
      const gap = Math.max(22, a.radius * this.scale + 10)
      const endX = p.x - gap * dir * 0.84,
        endY = p.y + gap * 0.65
      g.save()
      g.strokeStyle = '#ffab6c'
      g.lineWidth = 1.2
      g.beginPath()
      g.moveTo(h.x, h.y)
      g.lineTo(endX, endY)
      g.stroke()
      g.restore()
      h.x = endX
      h.y = endY
    }
  }

  private board(grid: boolean, bounds: Point) {
    const { g, width: W, height: H, cx, base, scale } = this
    g.save()
    g.fillStyle = '#0c1320'
    g.fillRect(0, 0, W, H)
    const left = cx - bounds.x * scale,
      top = base - bounds.z * scale
    const right = cx + bounds.x * scale,
      bottom = base + bounds.z * scale
    const backdrop = g.createRadialGradient(cx, base, 0, cx, base, scale * 9)
    backdrop.addColorStop(0, '#1a3143')
    backdrop.addColorStop(1, '#121f30')
    g.fillStyle = backdrop
    g.fillRect(left, top, right - left, bottom - top)
    if (grid) {
      const stride = scale < 6 ? 10 : scale < 11 ? 5 : scale < 17 ? 2 : 1
      const interval = scale > 38 ? 0.5 : stride
      const labels = scale < 33 ? Math.ceil(30 / scale / stride) * stride : 1
      const line = (x: number, y: number, dx: number, dy: number, color: string, weight = 1) => {
        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(x + dx, y + dy)
        g.lineWidth = weight
        g.strokeStyle = color
        g.stroke()
      }
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.font = '11px Consolas, monospace'
      g.fillStyle = '#849db3'
      const tint = (i: number) => (i % 1 ? '#637e961e' : '#718ca63d')
      const row = clamp(bottom + 14, 59, H - 33),
        col = clamp(left - 16, 17, W - 22)
      for (let k = Math.ceil(-cx / scale / interval); k <= (W - cx) / scale / interval; k++) {
        const i = k * interval,
          x = cx + i * scale
        if (i !== 0) line(x, 0, 0, H, tint(i))
        if (i % labels === 0 && x >= 18 && x <= W - 18 && Math.abs(x - col) > 16)
          g.fillText(String(i), x, row)
      }
      for (let k = Math.ceil(-base / scale / interval); k <= (H - base) / scale / interval; k++) {
        const i = k * interval,
          y = base + i * scale
        if (i !== 0) line(0, y, W, 0, tint(i))
        if (i % labels === 0 && y >= 57 && y <= H - 40 && Math.abs(y - row) > 10)
          g.fillText(String(i), col, y)
      }
      const xTip = H > 260 && Math.abs(base - H / 2) < 75 ? W - (W < 423 ? 49 : 65) : W - 16
      const zTip = H - ((cx < 305 || H <= 260) && H >= 215 ? 52 : 18)
      if (base > 0 && base < H) {
        line(0, base, xTip, 0, '#ec797b98', 1.2)
        line(xTip - 5, base - 3, 5, 3, '#f49892', 1.4)
        line(xTip - 5, base + 3, 5, -3, '#f49892', 1.4)
        g.fillStyle = '#ff9b93'
        g.fillText('+X', xTip - 8, base - 13)
      }
      if (cx > 0 && cx < W) {
        line(cx, 0, 0, zTip, '#64b7ff99', 1.2)
        line(cx - 3, zTip - 5, 3, 5, '#86cdff', 1.4)
        line(cx + 3, zTip - 5, -3, 5, '#86cdff', 1.4)
        g.fillStyle = '#85d1ff'
        g.fillText('+Z', cx + 15, zTip - 4)
      }
      this.circle({ x: cx, y: base }, 3, '#c4d6ea', 1, '#182333')
      if (W > 520 && H > 265) {
        const distance =
          scale > 275 ? 0.2 : scale > 98 ? 0.5 : scale < 2 ? 50 : scale < 10 ? 10 : scale < 22 ? 3 : 1
        const x = W - 24 - distance * scale,
          y = H - 24
        line(x, y, distance * scale, 0, '#acbfd5')
        for (const px of [x, W - 24]) line(px, y - 3, 0, 6, '#acbfd5')
        g.fillStyle = '#b8cee0'
        g.fillText(distance + ' m', (W - 24 + x) * 0.5, y - 11)
      }
    }
    g.lineWidth = 1
    g.strokeStyle = '#799ab25c'
    g.strokeRect(left, top, right - left, bottom - top)
    g.strokeStyle = '#89b4ccaf'
    g.lineWidth = 1.6
    for (const [x, dx] of [
      [left, 1],
      [right, -1],
    ])
      for (const [y, dy] of [
        [top, 1],
        [bottom, -1],
      ]) {
        g.beginPath()
        g.moveTo(x + dx * 10, y)
        g.lineTo(x, y)
        g.lineTo(x, y + dy * 10)
        g.stroke()
      }
    g.restore()
  }

  private shapes(layer: Layer, ghost: boolean, opts: FieldOptions) {
    const { display: cfg } = opts
    for (const area of layer.areas) this.region(area, area.id === opts.selected, ghost, cfg.fill)
    const g = this.g
    g.save()
    g.lineJoin = 'round'
    for (const hop of layer.chains) {
      const from = this.project(hop.from)
      const color = ghost ? faint : amber
      g.setLineDash(ghost ? [6, 5] : [])
      g.strokeStyle = color
      g.globalAlpha = 0.62
      g.beginPath()
      g.ellipse(from.x, from.y, hop.range * this.scale, hop.range * this.zScale, 0, 0, TAU)
      g.fillStyle = color
      g.globalAlpha = (cfg.fill * (ghost ? 0.005 : 0.01)) / layer.chains.length
      g.fill()
      g.globalAlpha = 0.75
      g.lineWidth = 1.2
      g.stroke()
      if (hop.to) {
        const to = this.project(hop.to)
        g.globalAlpha = 1
        g.lineWidth = 2
        g.beginPath()
        g.moveTo(from.x, from.y)
        g.lineTo(to.x, to.y)
        g.stroke()
      }
    }
    g.restore()
    let guide = false
    for (const b of layer.shots) {
      if (!b.guideOnly) this.sweep(b, ghost, cfg.fill)
      if (!guide && b.path && b.id === opts.selected) {
        this.flightGuide(b, !!opts.handles)
        guide = true
      }
    }
  }

  /** The trajectory is read from the same immutable world points as the actual shot. */
  private flightGuide(b: Shot, interactive: boolean) {
    if (!b.path) return
    const { from, to, auto, forwardSign, landingSign, landingStep } = b.path
    const a = this.project(from),
      z = this.project(to)
    const lift = this.overhead ? 0 : (b.lift ?? 0)
    if (!this.overhead) a.y -= from.y * this.scale
    const g = this.g
    g.save()
    g.lineWidth = 1.6
    g.lineCap = 'round'
    g.setLineDash([5, 5])
    g.beginPath()
    g.moveTo(a.x, a.y)
    g.quadraticCurveTo((a.x + z.x) * 0.5, (a.y + z.y) * 0.5 - lift * 2 * this.scale, z.x, z.y)
    g.strokeStyle = '#75e8ffd9'
    g.stroke()
    g.setLineDash([])
    this.circle(a, 5, cyan, 1.6, '#0e2332da')
    this.circle(z, 6, amber, 1.6, '#2a1c14c9')
    if (this.overhead) {
      const distance = Math.hypot(a.x - z.x, a.y - z.y)
      if (distance > 40) {
        const angle = Math.atan2(z.y - a.y, z.x - a.x)
        g.save()
        g.translate((a.x + z.x) / 2, (a.y + z.y) / 2)
        g.rotate(angle)
        g.beginPath()
        g.moveTo(-4, -4)
        g.lineTo(3, 0)
        g.lineTo(-4, 4)
        g.stroke()
        g.restore()
      }
      g.font = 'bold 11px "Microsoft YaHei", sans-serif'
      g.textBaseline = 'middle'
      const tag = (p: Pixel, label: string, color: string, dy: number) => {
        const x = clamp(p.x + 10, 3, this.width - 41),
          y = clamp(p.y + dy, 24, this.height - 6)
        g.fillStyle = '#0a1829e8'
        g.fillRect(x - 3, y - 9, 32, 18)
        g.fillStyle = color
        g.fillText(label, x, y)
      }
      tag(a, '起点', cyan, -14)
      tag(z, '落点', amber, 15)
      if (interactive) {
        this.handles.push({ ...a, field: 'shotStart', id: b.id, facing: forwardSign })
        if (!auto && distance > 12)
          this.handles.push({
            ...z,
            field: 'shotEnd',
            id: landingStep ?? b.id,
            facing: landingSign,
            moveLock: !!landingStep,
          })
      }
    }
    g.restore()
  }

  /** The capsule follows the exact displacement from the collision step, including clamped impacts. */
  private sweep(b: Shot, ghost: boolean, fill: number) {
    const g = this.g,
      p = this.project(b)
    const color = ghost ? faint : cyan
    if (b.wave) {
      const { radius, previous } = b.wave
      const outer = Math.max(radius, previous) + b.radius,
        inner = Math.max(0, Math.min(radius, previous) - b.radius)
      g.save()
      g.beginPath()
      g.ellipse(p.x, p.y, outer * this.scale, outer * this.zScale, 0, 0, TAU)
      if (inner > 0) {
        g.moveTo(p.x + inner * this.scale, p.y)
        g.ellipse(p.x, p.y, inner * this.scale, inner * this.zScale, 0, 0, TAU)
      }
      g.fillStyle = g.strokeStyle = color
      g.globalAlpha = fill * (ghost ? 0.005 : 0.01)
      g.fill('evenodd')
      g.globalAlpha = ghost ? 0.55 : 1
      g.lineWidth = 1.35
      if (ghost) g.setLineDash([4, 3])
      g.stroke()
      if (b.dx || b.dz) {
        const q = this.project({ x: b.x - b.dx, z: b.z - b.dz })
        g.globalAlpha = 0.55
        g.setLineDash([3, 5])
        g.beginPath()
        g.ellipse(q.x, q.y, previous * this.scale, previous * this.zScale, 0, 0, TAU)
        g.stroke()
      }
      g.restore()
      return
    }
    const dx = b.arc ? 0 : b.dx,
      dz = b.arc ? 0 : b.dz
    const length = Math.hypot(dx, dz)
    const r = b.radius
    const gap = (r + length) * this.scale
    if (p.x + gap < 0 || p.y + gap < 0 || p.x - gap > this.width || p.y - gap > this.height) return
    g.save()
    g.beginPath()
    g.save()
    g.translate(p.x, p.y)
    g.scale(this.scale, this.zScale)
    g.rotate(Math.atan2(dz, dx))
    if (length > 1e-6) {
      g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2)
      g.arc(-length, 0, r, Math.PI / 2, Math.PI * 1.5)
      g.closePath()
    } else g.arc(0, 0, r, 0, TAU)
    g.restore()
    if (ghost || b.airborne) g.setLineDash([4, 3])
    g.fillStyle = color
    g.globalAlpha = b.airborne ? 0 : fill * (ghost ? 0.005 : 0.01)
    g.fill()
    g.globalAlpha = b.airborne ? 0.68 : 1
    g.strokeStyle = color
    g.lineWidth = 1.45
    g.stroke()
    g.restore()
  }

  private circle(p: Pixel, r: number, color: string, line: number, fill?: string) {
    const g = this.g
    g.beginPath()
    g.arc(p.x, p.y, r, 0, TAU)
    if (fill) {
      g.fillStyle = fill
      g.fill()
    }
    g.strokeStyle = color
    g.lineWidth = line
    g.stroke()
  }

  private unit(a: Actor, w: World, hit: boolean, opts: FieldOptions) {
    const { g, scale, zScale } = this
    const p = this.project(a),
      hero = a.team === 'player'
    const color = hero ? colors.hero : colors.target
    const outer = a.radius * scale
    g.save()
    if (!a.alive && !hit) g.globalAlpha = 0.3
    if (opts.boxes && opts.display.bodies && (a.alive || hit)) {
      g.beginPath()
      g.ellipse(p.x, p.y, outer, a.radius * zScale, 0, 0, TAU)
      const opacity = g.globalAlpha
      g.globalAlpha = opacity * opts.display.fill * 0.008
      g.fillStyle = color
      g.fill()
      g.globalAlpha = opacity
      g.strokeStyle = color
      g.lineWidth = this.overhead ? 1.8 : 1.45
      g.stroke()
    }
    if (hit) {
      g.beginPath()
      g.ellipse(p.x, p.y, outer + 4, a.radius * zScale + 4, 0, 0, TAU)
      g.strokeStyle = colors.hit
      g.lineWidth = 2.5
      g.stroke()
    }
    if (this.overhead) {
      const r = clamp(outer * 0.7, 4, 12)
      this.circle(p, r, '#08131e', 1.3, hero ? '#157461' : '#a33d50')
      g.save()
      g.translate(p.x, p.y)
      g.scale(a.facing, 1)
      g.beginPath()
      if (hero) {
        g.moveTo(0.74 * r, 0)
        g.lineTo(-0.52 * r, -0.59 * r)
        g.lineTo(-0.3 * r, 0)
        g.lineTo(-0.52 * r, 0.59 * r)
      } else {
        const dist = opts.boxes && opts.display.bodies ? Math.max(r + 2, outer) : r + 2
        g.moveTo(dist + 5, 0)
        g.lineTo(dist - 1, 3.3)
        g.lineTo(dist - 1, -3.3)
      }
      g.fillStyle = hero ? '#d6fff8' : color
      g.fill()
      g.restore()
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      if (!hero && r > 6) {
        g.fillStyle = '#fff5ef'
        g.font = 'bold ' + Math.min(12, Math.round(1.22 * r)) + 'px Consolas,monospace'
        g.fillText(String(a.id - 99), p.x, p.y + 0.5)
      }
      if (w.actors.length <= 14 && scale >= 16) {
        const hh = Math.max(outer, r) + 7,
          width = clamp(scale * 0.7, 21, 52)
        if (opts.health !== false && a.alive) {
          g.fillStyle = '#070e19'
          g.fillRect(p.x - width * 0.5 - 1, p.y - hh - 4, width + 2, 5)
          this.fillHealth(a, p.x - width * 0.5, p.y - hh - 3, width, 3, color)
        }
        const rank = opts.ranges.targets?.indexOf(a.id) ?? -1
        if (rank >= 0 && a.alive) {
          const label = '第 ' + (rank + 1)
          const y = p.y + hh + 8
          g.fillStyle = '#09252e'
          g.fillRect(p.x - 16, y - 8, 32, 16)
          g.fillStyle = '#89f4df'
          g.font = '600 11px "Microsoft YaHei UI",sans-serif'
          g.fillText(label, p.x, y)
        }
        const title = hit ? '命中' : hero ? '主角' : r <= 6 ? String(a.id - 99) : ''
        if (title) {
          g.font = '600 11px "Microsoft YaHei UI",sans-serif'
          g.fillStyle = hit ? colors.hit : hero ? colors.hero : '#ffd2d0'
          g.strokeStyle = '#0e1628'
          g.lineWidth = 3
          g.strokeText(title, p.x, p.y - hh - 12)
          g.fillText(title, p.x, p.y - hh - 12)
        }
      }
    }
    g.restore()
  }
}
