import { glow, line, oval, spark, type Palette } from '../paint'

/** Use world pulse timing to reload the bowstring, then kick the rail back on release. */
export function ballista(
  g: CanvasRenderingContext2D,
  size: number,
  p: Palette,
  age: number,
  interval: number,
  facing: number,
  elevation = 0,
) {
  const tick = age % interval
  const kick = age < interval ? 0 : Math.max(0, 1 - tick / 5) ** 2
  const draw = Math.min(1, tick / Math.max(1, interval - 4))
  const deploy = Math.min(1, age / 9)
  const gold = '#ffe1a2',
    edge = '#100f21',
    metal = '#24696c'
  g.scale(size * facing, size)
  g.lineJoin = 'round'
  oval(g, 0, -0.12, 1.38, 0.36, 0.09, gold, edge)
  for (const side of [-1, 1]) {
    line(g, 1.16 * side, -0.18, 0, -3.09, 0.49, edge)
    line(g, 1.16 * side, -0.18, 0, -3.09, 0.31, metal)
    line(g, 1.22 * side, -0.25, 0.1 * side, -2.93, 0.078, gold)
  }
  g.translate(0, -3.14)
  g.rotate(elevation)
  g.translate(-0.44 * kick, 0.16 * kick)
  const nock = -0.19 - draw * 1.54
  for (const side of [-1, 1]) {
    const y = (0.55 + deploy * 1.24) * side
    for (const [w, ink] of [
      [0.42, edge],
      [0.29, metal],
      [0.062, gold],
    ] as const) {
      g.beginPath()
      g.moveTo(1, 0)
      g.quadraticCurveTo(1.14, y * 0.64, 0.21 - draw * 0.62, y)
      g.lineWidth = w
      g.strokeStyle = ink
      g.stroke()
    }
    line(g, 0.21 - draw * 0.62, y, nock, 0, 0.06, p[2])
    spark(g, 0.21 - draw * 0.62, y, -0.31, y * 0.18, 0.15, gold)
  }
  line(g, -1.64, 0, 1.3, 0, 0.54, edge)
  line(g, -1.64, 0, 1.3, 0, 0.32, gold)
  line(g, -1.55, 0, 1.38, 0, 0.2, metal)
  if (tick > 3 || age < interval) {
    line(g, nock, 0, 1.86, 0, 0.09, p[2])
    spark(g, 1.34, 0, 0.88, 0, 0.23, p[1])
    spark(g, 1.34, 0, 0.76, 0, 0.09, p[3])
  }
  oval(g, 0, 0, 0.49, 0.49, 0.095, gold, edge)
  spark(g, 0, -0.3, 0, 0.68, 0.29, p[1])
  glow(g, 0, 0, 1 + kick, p[0], 0.48)
}

/** Local units are the width of the crystal. Keep the pivot on the summon's world origin. */
export function companion(
  g: CanvasRenderingContext2D,
  size: number,
  p: Palette,
  phase: number,
  totem: boolean,
) {
  g.scale(size, size)
  const pulse = Math.cos(phase * 2) * 0.09
  const trim = '#ffdc91'
  const dark = '#16172f'
  g.lineJoin = 'round'
  if (totem) {
    oval(g, 0, -0.14, 1.06, 0.3, 0.075, trim, '#173742')
    for (const s of [-1, 1]) {
      line(g, s * 0.76, -0.24, s * 0.11, -2.8, 0.44, dark)
      line(g, s * 0.76, -0.24, s * 0.11, -2.8, 0.29, '#a65533')
      line(g, s * 0.69, -0.31, s * 0.1, -2.7, 0.084, trim)
      spark(g, s * 0.51, -0.77, s * 0.56, -1.66, 0.23, p[1])
    }
    g.translate(0, -3.15)
  } else {
    g.translate(0, -(4.3 + Math.sin(phase) * 0.55))
    for (let i = 0; i < 3; i++) {
      const a = phase * 1.45 + i * 2.094
      const x = 1.47 * Math.cos(a),
        y = 0.6 * Math.sin(a) + x * 0.24
      spark(g, x, y, 0, -0.32, 0.114, p[2])
      spark(g, x, y, 0, 0.32, 0.114, p[2])
    }
    g.rotate(Math.sin(phase) * 0.21)
    oval(g, 0, 0, 0.88, 1.16, 0.116, trim, dark)
    line(g, 0, 1.15, 0, 1.69, 0.087, trim)
    spark(g, 0, 1.62, 0, 0.55, 0.16, p[1])
    spark(g, 0, -1, 0, -0.83, 0.29, trim)
  }
  for (const side of [-1, 1]) {
    g.save()
    g.scale(side, 1)
    g.beginPath()
    g.moveTo(0.12, 0.51)
    g.lineTo(0.62, -0.56)
    g.lineTo(1.46, -1.15 - pulse)
    g.lineTo(1.19, -0.34)
    g.lineTo(0.84, 0.02)
    g.lineTo(1.12, -0.05)
    g.lineTo(0.55, 0.67)
    g.closePath()
    g.fillStyle = totem ? '#215b4e' : '#423299'
    g.fill()
    g.strokeStyle = trim
    g.lineWidth = 0.11
    g.stroke()
    line(g, 0.52, 0.26, 1.24, -0.81, 0.081, p[2])
    g.restore()
  }
  glow(g, 0, 0, 1.84, p[0], 0.8)
  for (const s of [-1, 1]) {
    spark(g, 0, 0, 0, s * (1.11 + pulse), 0.62, p[1])
    spark(g, 0, 0, 0, s * (0.75 + pulse), 0.4, p[2])
    spark(g, 0, 0, s * 0.84, 0, 0.19, p[3])
  }
  oval(g, 0, 0, 0.26, 0.26, 0, '', p[3])
}
