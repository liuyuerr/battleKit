import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { chromium } from 'playwright'

// Drive the real training loop and canvas. Measure foot positions separately in world and CSS pixels.
const script = (
  await build({
    stdin: {
      contents: `
      import { Training } from './apps/playground/training'
      import { EditorScene } from './apps/editor/field'
      import { DEFAULT_DISPLAY, home, overlayFor } from './apps/editor/collision'
      import { Scene } from './packages/renderer/scene'
      import { Preview } from './packages/runtime/preview'
      const scene = new Scene(document.querySelector('canvas'))
      const editor = new EditorScene(scene.canvas)
      window.ready = Promise.all([scene.image.decode(), editor.image.decode()])
      // Measure the actual artwork, including the extra strip of paving on tall canvases.
      const ground = []
      const draw = scene.g.drawImage
      scene.g.drawImage = function (img, ...args) {
        if (img === scene.image || img === editor.image) {
          const [x, y, w, h] = args.slice(-4)
          const m = this.getTransform()
          ground.push({ left: m.a * x + m.e, width: m.a * w, top: m.d * y + m.f, bottom: m.d * (y+h) + m.f })
        }
        return draw.call(this, img, ...args)
      }
      window.checkStage = (zoom) => {
        const game = new Training('#id=ember_dash', () => {})
        const skill = game.current.skill
        const preview = new Preview(skill)
        const read = (view, w, motion = false, cameraPreview) => {
          ground.length = 0
          const options = { motion, zoom, cameraPreview }
          if (view === editor) {
            const ranges = overlayFor(w, skill, 'cut', new Map(), DEFAULT_DISPLAY)
            view.render(w, { ...options, display: DEFAULT_DISPLAY, camera: home, ranges })
          } else view.render(w, { ...options, game: true })
          const hero = view.project(w.hero)
          const point = view.worldPoint(hero.x, hero.y)
          if (Math.hypot(point.x - w.hero.x, point.z - w.hero.z) > 1e-6) throw Error('bad picking')
          if (!ground.length || ground.some(g => g.left > 0 || g.left + g.width < view.width) ||
              ground[0].top > 0 || ground.at(-1).bottom < view.height)
            throw Error('uncovered ground at ' + w.hero.x)
          if (ground.some(g => Math.abs(g.left + g.width / 2 - view.cx) > 0.001))
            throw Error('ground detached from world at ' + w.hero.x)
          return { x: hero.x, enemy: view.project(w.enemies[0]).x, cx: view.cx, scale: view.scale, width: ground[0].width }
        }
        const dash = []
        for (let t = 0; t <= 16; t++) {
          game.tick({ x: 0, z: 0 }, t ? [] : ['attack'], new Set(t ? [] : ['attack']))
          if (t === 6 || t === 16) dash.push([read(editor, preview.seek(t).world), read(scene, game.world)])
        }
        const w = preview.seek(6).world
        const repeat = read(editor, w)
        const edges = []
        for (const sign of [-1, 1]) {
          w.hero.x = sign * w.options.bounds.x
          edges.push([read(editor, w), read(scene, w)])
          read(editor, w, true, { x: -sign, y: sign, punch: 0 })
          read(scene, w, true, { x: sign, y: -sign, punch: 0.12 })
        }
        w.hero.x = 0
        w.enemies[0].x = -w.options.bounds.x
        const middle = read(scene, w)
        w.enemies[0].x *= -1
        return { dash, repeat, edges, middle, movedEnemy: read(scene, w) }
      }
      window.checkSounds = () => {
        const p = new Preview({version:1,id:'sound_test',name:'音效测试',icon:'heavy_strike',element:'physical',duration:15,steps:{
          project:{op:'PlaySound',start:2,soundId:'spark',gain:0.35},
          builtin:{op:'PlaySound',start:4,soundId:'impact',gain:0.7},
          paired:{op:'PlayCue',start:5,cue:'spark',sound:true}
        }})
        const calls = []
        const play = scene.audio.playSound
        scene.audio.playSound = (id,gain) => calls.push([id,gain])
        try {
          for (const t of [2,2,4,5,5]) scene.render(p.seek(t).world,{sound:true})
          scene.render(p.seek(2).world,{sound:false})
          scene.render(p.world,{sound:true})
          return calls
        } finally {
          scene.audio.playSound = play
        }
      }
      window.run = (mode) => {
        const game = new Training('#id=orbit_blades', () => {})
        const w = game.world
        const hero = w.hero
        const enemy = w.enemies[0]
        if (mode === 'auto') enemy.x = hero.x + 1
        let peak = 0, maxStep = 0, excess = 0, crossings = 0, peakAt = -1, swords = 0
        const start = hero.x
        let shaken = 0, maxKick = 0
        const sample = () => {
          // Keep the original follow-camera bound, then test authored kicks against that projection.
          scene.render(w, { game: true })
          const view = { cx: scene.cx, base: scene.base, scale: scene.scale }
          scene.render(w, { game: true, motion: false })
          const zoom = view.scale / scene.scale
          const dx = view.cx - scene.width / 2 - (scene.cx - scene.width / 2) * zoom
          const dy = view.base - scene.base
          const kick = Math.hypot(dx, dy)
          const active = w.effects.some(e => e.presentation?.op === 'CameraShake')
          if (!active && (kick > 1e-6 || zoom !== 1)) throw Error('camera drift without a live shake')
          if (active) {
            if (Math.abs(dy) > 1e-6 || zoom > 1.010001 || zoom < 1) throw Error('unexpected dash axis or zoom')
            if (kick > Math.min(34, scene.width * 0.036) * 0.24 + 1e-6)
              throw Error('dash exceeded authored displacement')
            shaken++
            maxKick = Math.max(maxKick, kick)
          }
          return { x: hero.x, enemy: enemy.x, pixel: scene.project(hero).x, pivot: scene.cx }
        }
        let prev = sample()
        for (let i = 0; i < (mode === 'auto' ? 132 : 96); i++) {
          const chain = mode === 'chain' && i === 42
          if (chain) game.pick(game.book.entries.findIndex(e => e.skill.id === 'ember_dash'))
          const move = mode !== 'auto' && i >= 15 && (mode !== 'chain' || i < 42)
          const keys = i === 0 || chain ? ['attack'] : []
          game.tick({ x: move ? (i < 65 ? 1 : -1) : 0, z: 0 }, keys, new Set(keys))
          if (i === 43) swords = w.bullets.length
          if (game.world !== w) throw new Error('switching skills reset the world')
          const now = sample()
          if ((prev.x < prev.enemy) !== (now.x < now.enemy)) crossings++
          const step = Math.abs(now.x - prev.x)
          const possible = step + Math.abs(now.enemy - prev.enemy)
          const pixel = Math.abs(now.pixel - prev.pixel)
          const pan = Math.abs(now.pivot - prev.pivot)
          if (pixel > peak) { peak = pixel; peakAt = i }
          maxStep = Math.max(maxStep, step)
          excess = Math.max(excess, Math.max(pixel, pan) - possible * scene.scale)
          prev = now
        }
        return { mode, casts: w.stats.casts, swords, moved: hero.x - start, crossings, maxStep, peak, peakAt, excess, shaken, maxKick }
      }
      `,
      resolveDir: process.cwd(),
    },
    bundle: true,
    write: false,
  })
).outputFiles[0].text
const browser = await chromium.launch({ channel: process.env.PW_BROWSER || 'chrome', headless: true })
try {
  const page = await browser.newPage()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const uri = 'data:image/webp;base64,' + (await readFile('public/temple.webp')).toString('base64')
  await page.evaluate((uri) => (globalThis.__battleAssets = { 'temple.webp': uri }), uri)
  await page.setContent('<style>body{margin:0}canvas{width:100vw;height:100vh}</style><canvas></canvas>')
  await page.addScriptTag({ content: script })
  await page.evaluate(() => window.ready)
  assert.deepEqual(await page.evaluate(() => window.checkSounds()), [
    ['spark', 0.35],
    ['impact', 0.7],
    ['hit', 1],
  ])
  const runs = []
  for (const [width, height] of [
    [390, 844],
    [886, 461],
    [1366, 768],
  ]) {
    await page.setViewportSize({ width, height })
    let baseline
    for (const zoom of [1, 1.1, 1.6, 0.6]) {
      const { dash, repeat, edges, middle, movedEnemy } = await page.evaluate(
        (z) => window.checkStage(z),
        zoom,
      )
      const [[start], [end]] = dash
      for (const [preview, live] of [...dash, ...edges]) assert.deepEqual(preview, live)
      assert.deepEqual(repeat, start, 'seeking back must restore the shot')
      assert.equal(middle.cx, movedEnemy.cx)
      assert.equal(middle.cx, width / 2)
      if (width >= 520 || zoom <= 1.1) {
        assert.equal(start.enemy, end.enemy, 'the target must stay still before contact')
        assert.ok(Math.abs(end.x - start.x - 2.1 * start.scale) < 1e-6)
      }
      const [[left], [right]] = edges
      if (zoom === 1) {
        baseline = middle.width
        assert.ok(left.x >= 1.6 * left.scale, 'leave room for the idle weapon at the arena boundary')
      }
      if (zoom >= 1) {
        assert.ok(Math.abs(middle.width - baseline * zoom) < 0.001, 'ground must zoom with the actors')
        assert.ok(left.cx > middle.cx && right.cx < middle.cx)
      }
      assert.ok(left.x > 0 && left.x < width / 4 && right.x > width * 0.75 && right.x < width)
      assert.equal(left.width, middle.width)
      assert.equal(right.width, middle.width)
    }
  }
  for (const [width, height] of [
    [390, 844],
    [900, 850],
    [1366, 768],
  ]) {
    await page.setViewportSize({ width, height })
    for (const mode of ['walk', 'chain', 'auto']) {
      const run = await page.evaluate((mode) => window.run(mode), mode)
      runs.push({ width, ...run })
    }
  }
  console.table(runs)
  for (const r of runs) {
    assert.equal(r.swords, 4)
    assert.equal(r.casts, r.mode === 'chain' ? 2 : 1)
    if (r.mode === 'chain') {
      assert.equal(r.shaken, 9)
      assert.ok(Math.abs(r.maxKick - Math.min(34, r.width * 0.036) * 0.24) < 1e-6)
    } else assert.equal(r.shaken, 0)
    if (r.mode === 'auto') {
      assert.equal(r.moved, 0)
      assert.equal(r.maxStep, 0)
      assert.equal(r.crossings, 0)
    } else assert.ok(r.crossings >= (r.mode === 'walk' ? 2 : 1), 'must cross the first enemy')
    if (r.mode === 'walk') assert.ok(r.maxStep < 0.0691)
    assert.ok(r.excess < 1e-6, 'camera or screen movement exceeds actor motion ' + JSON.stringify(r))
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const reduced = await page.evaluate(() => window.run('chain'))
  assert.equal(reduced.shaken, 9)
  assert.ok(reduced.maxKick < 1e-6)
} finally {
  await browser.close()
}
