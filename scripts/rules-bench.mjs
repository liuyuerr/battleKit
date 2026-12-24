// Compare two built, self-contained ESM runtimes. Neither source nor the renderer is bundled here.
// node scripts/rules-bench.mjs --baseline /path/to/old.mjs --engine both
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { cpus } from 'node:os'
import { dirname, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { gzipSync } from 'node:zlib'

const frozen = 'artifacts/verification/'
const { values: args } = parseArgs({
  options: {
    baseline: { type: 'string', default: frozen + 'battlekit-v0.3.0.mjs' },
    current: { type: 'string', default: 'dist/runtime/battlekit.mjs' },
    skills: { type: 'string' },
    engine: { type: 'string', default: 'node' },
    rounds: { type: 'string', default: '12' },
    out: { type: 'string' },
    self: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
})
if (args.help) {
  console.log(`node scripts/rules-bench.mjs [--baseline old.mjs] [--current new.mjs] [--skills skills.json]
  [--engine node|chrome|both] [--rounds 12] [--out report.json] [--self]
Run from the project root. --self compares two independent imports of the baseline only.
Use only skills exported by the old runtime. The frozen module and data live in artifacts/verification
and are intentionally excluded from releases.`)
  process.exit(0)
}
const rounds = Number(args.rounds)
assert(['node', 'chrome', 'both'].includes(args.engine), 'Expected --engine node, chrome or both')
assert(
  Number.isSafeInteger(rounds) && rounds > 0 && rounds % 6 === 0,
  '--rounds must be a positive multiple of 6',
)
const output = args.out ?? 'artifacts/bench/rules' + (args.self ? '-self' : '') + '.json'
const current = args.self ? args.baseline : args.current
const dataPath = args.skills ?? frozen + 'skills-v0.3.0.json'
for (const input of [args.baseline, current, dataPath])
  assert.notEqual(resolve(output), resolve(input), 'Output would overwrite an input')
const [a, b, data] = await Promise.all([args.baseline, current, dataPath].map((path) => readFile(path)))
const hash = (buf) => createHash('sha256').update(buf).digest('hex')
const size = (path, buf) => ({
  path,
  bytes: buf.length,
  gzip: gzipSync(buf, { level: 9 }).length,
  sha256: hash(buf),
})
const variants = args.self ? ['baseline', 'repeat'] : ['baseline', 'current', 'training']
const options = { armor: true, multiplier: 1 }
// Distinct URLs prevent sharing a module's static state or specializing a single World class for two modes.
const urls = variants.map(
  (id, i) => 'data:text/javascript;base64,' + (i ? b : a).toString('base64') + '#' + id,
)
const skills = JSON.parse(data.toString('utf8'))
const combo = ['fireball', 'ember_dash', 'detonate'].map((id) => skills.find((s) => s.id === id))
assert(
  combo.every(
    (s) =>
      s &&
      Object.values(s.steps).some((step) => step.op === 'Damage') &&
      !Object.values(s.steps).some((step) => step.op === 'HitEvent'),
  ),
  'Expected an old Damage-based skill export',
)
const burn = combo[1].buffs.burn
const melee = {
  version: 1,
  id: 'crowd',
  name: 'Melee',
  icon: 'ember_dash',
  element: 'fire',
  duration: 119,
  buffs: { burn },
  steps: {
    area: {
      op: 'HitWindow',
      start: 0,
      endExclusive: 119,
      shape: 'circle',
      radius: 3.8,
      forward: 1.2,
      rehit: 12,
      maxTargets: 12,
    },
    hit: { op: 'Damage', on: 'area.hit', power: 0.45 },
    dot: { op: 'AddBuff', on: 'hit.applied', buff: 'burn' },
  },
}
function barrage(shots) {
  const steps = {},
    projectiles = {}
  for (let i = 0; i < shots; i += 64) {
    const id = 'wave_' + i
    projectiles[id] = {
      name: id,
      motion: 'orbit',
      lifetime: 1800,
      pierce: 9999,
      orbitRadius: 1.15 + (i / 64) * 0.32,
      rehit: 18,
      degreesPerSecond: 123 + (i / 64) * 11,
      radius: 0.12,
    }
    steps[id] = {
      op: 'SpawnProjectile',
      start: 0,
      projectile: id,
      count: Math.min(shots - i, 64),
      spread: 360,
    }
    steps['hit_' + i] = { op: 'Damage', on: id + '.hit', power: 0.15 }
  }
  return {
    version: 1,
    id: 'barrage',
    name: 'Barrage',
    icon: 'fireball',
    element: 'fire',
    duration: 1800,
    steps,
    projectiles,
  }
}
const loads = [
  { name: 'combo', players: 1, targets: 3, distance: 4.1, programs: combo, ticks: 24000 },
  { name: 'melee+DoT', players: 10, targets: 50, distance: 2.1, programs: [melee], ticks: 480 },
  {
    name: 'barrage',
    players: 1,
    targets: 20,
    distance: 2.6,
    shots: 1000,
    programs: [barrage(1000)],
    ticks: 240,
  },
]
const worldOptions = { trace: false, visuals: false, inspectCollisions: false, targetHp: 1e8, defense: 50 }
const warmup = 6
const cfg = { variants, urls, options, rounds, warmup, loads, worldOptions }

// This function also runs unchanged inside Chrome. Compilation, world setup, validation and
// per-step profiling all stay outside the elapsed-time loop used for throughput.
async function benchmark({ variants, urls, options, rounds, warmup, loads, worldOptions }) {
  const kits = await Promise.all(urls.map((url) => import(url)))
  if (kits[2] && typeof kits[2].rulesForTraining !== 'function')
    throw new Error('The current build lacks rulesForTraining. Pass --self to measure the old build twice.')
  const orders =
    kits.length === 2
      ? [
          [0, 1],
          [1, 0],
        ]
      : [
          [0, 1, 2],
          [2, 1, 0],
          [1, 2, 0],
          [0, 2, 1],
          [2, 0, 1],
          [1, 0, 2],
        ]
  const mean = (xs) => xs.reduce((sum, x) => sum + x, 0) / xs.length
  const percentile = (xs, q) => {
    const sorted = [...xs].sort((x, y) => x - y)
    const index = (xs.length - 1) * q,
      lo = Math.floor(index)
    return sorted[lo] + (sorted[Math.ceil(index)] - sorted[lo]) * (index - lo)
  }
  let clockMs = Infinity
  for (let i = 0, prev = performance.now(); i < 20000; i++) {
    const now = performance.now()
    if (now > prev) clockMs = Math.min(clockMs, now - prev)
    prev = now
  }
  const fail = (msg) => {
    throw new Error(msg)
  }
  const results = []
  for (const { name, players, targets, distance, shots, programs, ticks } of loads) {
    const factories = kits.map((kit, i) => {
      const compiled = programs.map((s) => kit.compile(structuredClone(s)))
      const opts = { ...worldOptions, players, targets, distance }
      if (variants[i] === 'training') opts.rules = kit.rulesForTraining(options)
      return () => {
        const w = new kit.World(opts)
        let tick
        if (shots) {
          w.cast(compiled[0])
          tick = () => w.step()
        } else if (name === 'combo') {
          // Every 120 ticks the actors return to the initial positions. HP and clocks continue.
          tick = () => {
            const frame = (w.time + 1) % 120
            if (!frame) {
              for (const actor of w.actors) {
                actor.x = actor.origin.x
                actor.z = actor.origin.z
                actor.vx = actor.vz = 0
              }
              w.cast(compiled[0])
            } else if (frame === 37) w.cast(compiled[1])
            else if (frame === 78) w.cast(compiled[2])
            w.step()
          }
        } else {
          tick = () => {
            if ((w.time + 1) % 120 === 0) for (const player of w.players) w.cast(compiled[0], player)
            w.step()
          }
        }
        for (let f = 0; f < 120; f++) {
          tick()
          if (f === 54 && !shots) {
            const stacks = w.enemies.flatMap((a) => a.statuses).filter((s) => s.id === 'burn')
            if (!stacks.some((s) => s.stacks >= 2)) fail(name + ' did not stack burn')
          }
        }
        return { w, tick, initial: { ...w.stats } }
      }
    })

    const averages = variants.map(() => [])
    const samples = variants.map(() => new Float64Array(ticks * rounds))
    let reference, positions, outcomes
    function check(i, { w, initial }) {
      const s = w.stats
      const outcome = {
        hits: s.hits - initial.hits,
        damage: s.damage - initial.damage,
        casts: s.casts - initial.casts,
        peakProjectiles: s.peakProjectiles,
        warnings: s.warnings,
      }
      const expectedCasts = shots ? 0 : (ticks / 120) * players * programs.length
      if (
        s.warnings ||
        s.kills ||
        !outcome.hits ||
        !outcome.damage ||
        w.traces.length ||
        w.effects.length ||
        outcome.casts !== expectedCasts ||
        w.bullets.length !== (shots ?? 0) ||
        w.time !== ticks + 119
      )
        fail(name + ' invalid load: ' + JSON.stringify(outcome))
      // Armor intentionally rejects knockback. Verify it separately while requiring identical
      // damage, HP, status clocks, projectile positions, and casts across all variants.
      const movement = JSON.stringify([s.blocked, w.actors.map((a) => [a.x, a.z, a.vx, a.vz])])
      if (variants[i] === 'training') {
        if (w.enemies.some((a) => a.x !== a.origin.x || a.z !== a.origin.z || a.vx || a.vz))
          fail(name + ' armor allowed displacement')
      } else if (positions === undefined) positions = movement
      else if (positions !== movement) fail(name + ' default movement or blocked count differs')
      const state = JSON.stringify({
        outcome,
        damage: s.damage,
        hits: s.hits,
        healed: s.healed,
        projectiles: s.projectiles,
        actors: w.actors.map((a) => [
          a.id,
          a.hp,
          a.statuses.map((b) => [b.id, b.stacks, b.expires, b.nextTick, b.cast.actor.id]),
        ]),
        bullets: w.bullets.map((b) => [b.id, b.x, b.z, b.age, b.hits]),
      })
      if (reference === undefined) {
        reference = state
        outcomes = outcome
      } else if (reference !== state)
        fail(
          name +
            ' differs in ' +
            variants[i] +
            ': ' +
            JSON.stringify(outcome) +
            ' vs ' +
            JSON.stringify(outcomes),
        )
    }

    // Every six rounds each variant occupies first/middle/last equally, in both directions.
    for (let r = -warmup; r < rounds; r++) {
      for (const i of orders[(r + warmup) % orders.length]) {
        const run = factories[i]()
        const tick = run.tick
        const start = performance.now()
        for (let n = 0; n < ticks; n++) tick()
        const elapsed = performance.now() - start
        if (r >= 0) averages[i].push(elapsed / ticks)
        check(i, run)
      }
    }
    // Separate identical replays give a per-tick P95, without per-tick timer overhead in the means.
    for (let r = 0; r < rounds; r++) {
      for (const i of orders[r % orders.length]) {
        const run = factories[i]()
        const tick = run.tick,
          sample = samples[i]
        for (let n = 0; n < ticks; n++) {
          const start = performance.now()
          tick()
          sample[r * ticks + n] = performance.now() - start
        }
        check(i, run)
      }
    }
    const pairedChange = (ms, reference) => {
      const paired = ms.map((v, k) => 100 * (v / reference[k] - 1))
      return {
        p25: percentile(paired, 0.25),
        p50: percentile(paired, 0.5),
        p75: percentile(paired, 0.75),
      }
    }
    const rows = variants.map((variant, i) => {
      const ms = averages[i]
      const sorted = samples[i].sort()
      const p95Ms = sorted[Math.ceil(sorted.length * 0.95) - 1]
      return {
        variant,
        meanMs: mean(ms),
        p95Ms,
        p95AtTimerFloor: p95Ms <= clockMs * 1.01,
        sampleCount: sorted.length,
        roundMeanMs: ms,
        meanDeltaPct: (mean(ms) / mean(averages[0]) - 1) * 100,
        pairedDeltaPct: pairedChange(ms, averages[0]),
        pairedVsCurrentPct: variant === 'training' ? pairedChange(ms, averages[1]) : undefined,
      }
    })
    results.push({
      name,
      players,
      targets,
      distance,
      shots: shots ?? 0,
      ticks,
      outcomes,
      sameResult: true,
      rows,
    })
  }
  return { clockMs, cases: results }
}

async function inChrome() {
  const { chromium } = await import('playwright')
  const browser = await chromium.launch({ channel: process.env.PW_BROWSER || 'chrome', headless: true })
  try {
    const page = await browser.newPage()
    // Intercept the only page request locally. Isolation allows Chrome's finer performance clock.
    const url = 'http://127.0.0.1/bench'
    await page.route('**/*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<!doctype html><title>Benchmark</title>',
        headers: {
          'Cross-Origin-Opener-Policy': 'same-origin',
          'Cross-Origin-Embedder-Policy': 'require-corp',
        },
      }),
    )
    await page.goto(url)
    assert(await page.evaluate(() => crossOriginIsolated), 'Chrome cross-origin isolation failed')
    return { version: browser.version(), ...(await page.evaluate(benchmark, cfg)) }
  } finally {
    await browser.close()
  }
}

const report = {
  at: new Date().toISOString(),
  platform: process.platform,
  arch: process.arch,
  cpu: cpus()[0]?.model,
  rounds,
  warmup,
  self: args.self,
  trainingRules: args.self ? null : options,
  verification:
    'Same casts, hits, damage, HP, statuses and projectiles. Default movement must match. Armor must prevent enemy displacement.',
  worldOptions,
  baseline: size(args.baseline, a),
  current: size(current, b),
  skills: { path: dataPath, sha256: hash(data) },
  gzipDeltaBytes: gzipSync(b, { level: 9 }).length - gzipSync(a, { level: 9 }).length,
  units:
    'Milliseconds per world tick. Mean uses timed loops. P95 profiles single steps in a separate replay.',
  engines: {},
}
console.table([report.baseline, report.current].map(({ path, bytes, gzip }) => ({ path, bytes, gzip })))
for (const engine of args.engine === 'both' ? ['node', 'chrome'] : [args.engine]) {
  const run = engine === 'node' ? { version: process.version, ...(await benchmark(cfg)) } : await inChrome()
  report.engines[engine] = run
  console.log(engine, run.version, 'Results verified. Mean and P95 in microseconds per world tick.')
  if (run.cases.some((t) => t.rows.some((row) => row.p95AtTimerFloor)))
    console.log('* P95 is at the clock resolution (' + (run.clockMs * 1000).toFixed(2) + ' microseconds).')
  console.table(
    run.cases.flatMap((t) =>
      t.rows.map((row) => ({
        load: t.name,
        mode: row.variant,
        meanUs: +(row.meanMs * 1000).toFixed(3),
        p95Us: row.p95AtTimerFloor ? (row.p95Ms * 1000).toFixed(2) + '*' : +(row.p95Ms * 1000).toFixed(3),
        meanDeltaPct: +row.meanDeltaPct.toFixed(2),
        pairedMedianPct: +row.pairedDeltaPct.p50.toFixed(2),
        vsCurrentPct: row.pairedVsCurrentPct?.p50.toFixed(2) ?? '',
        hits: t.outcomes.hits,
        damage: t.outcomes.damage,
      })),
    ),
  )
}
if (args.engine === 'both') {
  const outcomes = (run) => run.cases.map((t) => t.outcomes)
  assert.deepEqual(outcomes(report.engines.node), outcomes(report.engines.chrome), 'Engine outcomes differ')
}
await mkdir(dirname(output), { recursive: true })
await writeFile(output, JSON.stringify(report, null, 2) + '\n')
console.log(output)
