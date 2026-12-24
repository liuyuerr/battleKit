import { Preview, type Effect, type Point, type Projectile } from '../../packages/runtime'
import { drawBullet, effect, type ProjectilePaint } from '../../packages/renderer/fx'

export type ShotTest = 'still' | 'moving' | 'empty'
type Sample = ProjectilePaint &
  Point & { owner?: Point; enemy?: Point; locked?: boolean; hits: number; effects?: Effect[] }
const point = ({ x, z }: Point) => ({ x, z })

/** Exactly one frame of owner action. Scripted projectiles use real contacts
 * and real projectile-local commands in the same World as the arena. */
export function sampleShot(def: Projectile, test: ShotTest = 'still') {
  const samples: Sample[] = []
  const scripted = def.motion === 'actions'
  const p = new Preview(
    {
      version: 1,
      id: 'preview',
      name: '轨迹',
      icon: 'fireball',
      element: 'lightning',
      duration: 1,
      steps: { fire: { op: 'SpawnProjectile', start: 0, projectile: 'shot' } },
      projectiles: { shot: scripted ? def : { ...def, contact: false } },
    },
    { targets: 1, distance: scripted ? 6 : 4, inspectCollisions: true, visuals: scripted, trace: false },
  )
  const plan = { ...p.program.projectiles.shot, contact: def.contact !== false }
  const { hero, enemies } = p.world
  const enemy = enemies[0]
  if (test === 'empty') enemy.hp = 0
  if (scripted) enemy.z = -1
  for (let i = 0; i < def.lifetime; i++) {
    if (test === 'moving') {
      if (i > 12) p.world.walk(-0.45, Math.cos(i / 30), hero)
      enemy.z = 1.7 * Math.sin(i / 13)
    }
    p.step()
    const b = p.world.inspection?.travelled[0]
    if (!b) break
    const { id, x, z, y, dx, dz, dy, path, age, angle, action, hits } = b
    samples.push({
      id,
      x,
      z,
      y,
      dx,
      dz,
      dy,
      path,
      age,
      angle,
      hits,
      def: plan,
      ...(action
        ? {
            action: {
              id: action.id,
              frame: action.frame,
              move: action.move,
              event: action.event,
              pending: action.pending,
            },
            owner: point(hero),
            enemy: test !== 'empty' ? point(enemy) : undefined,
            locked: !!action.target && action.move?.mode === 'track',
            effects: p.world.effects.filter((e) => !['damage', 'blocked', 'death'].includes(e.cue)),
          }
        : {}),
    })
  }
  if (!samples.length) throw new Error('没有可预览的轨迹')
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity
  const field = def.motion === 'wave',
    depth = field ? 0.62 : scripted ? 0.72 : 0.48
  const height = (b: Sample) =>
    b.y ??
    (def.motion === 'arc' ? 4 * (b.age / plan.lifetime) * (1 - b.age / plan.lifetime) * plan.height : 0)
  const edge = field ? plan.waveEnd + plan.radius : Math.max(plan.radius, 0.5)
  function fit(p: Point, r: number, h: number) {
    left = Math.min(left, p.x - r)
    right = Math.max(right, p.x + r)
    top = Math.min(top, p.z * depth - h - r * depth)
    bottom = Math.max(bottom, p.z * depth + r * depth)
  }
  for (const b of samples) {
    fit(b, edge, height(b))
    if (b.owner) fit(b.owner, 0.55, 0.65)
    if (b.enemy) fit(b.enemy, 0.55, 0.65)
  }
  const scale = Math.min(90, 498 / (right - left), (scripted ? 201 : 244) / Math.max(0.5, bottom - top))
  const x = (b: Point) => 300 + (b.x - (left + right) / 2) * scale
  const y = (b: Point) => 172 + (b.z * depth - (top + bottom) / 2) * scale
  const h = Math.min(110, Math.max(48, scale * 1.75))
  const fly = (s: Sample) => y(s) - height(s) * scale - (s.y === undefined ? h * 0.48 : 0)
  function draw(g: CanvasRenderingContext2D, frame: number, debug: boolean) {
    const b = samples[Math.min(frame, samples.length - 1)]
    g.clearRect(0, 0, 600, 320)
    g.save()
    if (!field && samples.length > 1) {
      g.lineWidth = 2
      g.strokeStyle = '#8eb3cc80'
      g.setLineDash([5, 6])
      g.beginPath()
      for (const s of samples) g.lineTo(x(s), fly(s))
      g.stroke()
      g.setLineDash([])
    }
    if (b.action) {
      g.lineWidth = 2.5
      g.strokeStyle = b.action.move?.mode === 'return' ? '#ffc47e' : '#65e5cb'
      g.beginPath()
      for (let i = Math.max(0, frame - 14); i <= frame; i++) g.lineTo(x(samples[i]), fly(samples[i]))
      g.stroke()
      function actor(a: Point, label: string, color: string) {
        const u = x(a),
          v = y(a)
        g.fillStyle = color + '22'
        g.strokeStyle = color
        g.lineWidth = 1.7
        g.beginPath()
        g.ellipse(u, v, 18, 9, 0, 0, Math.PI * 2)
        g.fill()
        g.stroke()
        g.fillStyle = color
        g.beginPath()
        g.arc(u, v - 9, 5, 0, Math.PI * 2)
        g.fill()
        g.font = 'bold 14px system-ui'
        g.textAlign = 'center'
        g.fillText(label, u, Math.min(v + 32, 303))
      }
      actor(b.owner!, '施法者', '#92c9ff')
      if (b.enemy) {
        actor(b.enemy, b.hits ? '命中 × ' + b.hits : b.locked ? '已锁定' : '敌人', '#ff947e')
        if (b.locked) {
          g.strokeStyle = '#ffb987'
          g.setLineDash([4, 4])
          g.lineWidth = 1.5
          g.beginPath()
          g.moveTo(x(b), fly(b))
          g.lineTo(x(b.enemy), y(b.enemy) - h * 0.48)
          g.stroke()
          g.setLineDash([])
          g.beginPath()
          g.arc(x(b.enemy), y(b.enemy) - h * 0.48, 12, 0, 2 * Math.PI)
          g.stroke()
        }
      }
      for (const e of b.effects ?? []) effect(g, e, frame, x(e), y(e), h, 0, 0)
    }
    drawBullet(g, b, x(b), y(b), h, scale, debug ? scale * depth : 0, false, scale * depth)
    g.restore()
  }
  return { samples, draw, plan }
}
