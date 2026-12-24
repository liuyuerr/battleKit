import { performance } from 'node:perf_hooks'
import { mkdir, writeFile } from 'node:fs/promises'
import { cpus, platform, arch } from 'node:os'
import { scenarios, runCase, stats } from './load'
import { skills } from '../content'
import { compile, decodeSkill } from '../packages/runtime'
import { stripEditorData } from '../packages/compiler'
import { gzipSync } from 'node:zlib'

async function formats() {
  const pack = skills.map(stripEditorData)
  const source = JSON.stringify(skills),
    plain = JSON.stringify(pack)
  const compressed = gzipSync(plain, { level: 9 })
  const separated = pack.map((s) => gzipSync(JSON.stringify(s), { level: 9 }))
  const samples: number[] = [],
    build: number[] = [],
    gunzip: number[] = []
  for (let i = 0; i < 110; i++) {
    const t = performance.now()
    const input = JSON.parse(plain)
    const p = performance.now()
    input.map(compile)
    const end = performance.now()
    await Promise.all(separated.map((b) => decodeSkill(b)))
    if (i >= 10) {
      samples.push(p - t)
      build.push(end - p)
      gunzip.push(performance.now() - end)
    }
  }
  return {
    n: pack.length,
    source: Buffer.byteLength(source),
    plain: Buffer.byteLength(plain),
    compressed: compressed.byteLength,
    individualGzip: separated.reduce((a, b) => a + b.byteLength, 0),
    parseMs: stats(samples),
    validateAndCompileMs: stats(build),
    concurrentDecodeAndValidateGzipMs: stats(gunzip),
  }
}
console.log('Node local battle simulation, milliseconds per world tick, render and log disabled')
const cases = scenarios.map((s) => runCase(s))
const data = {
  engine: process.version,
  cpu: cpus()[0].model,
  platform: platform(),
  arch: arch(),
  cases,
  formats: await formats(),
}
console.table(cases)
console.log('Skill storage and cold loader', data.formats)
await mkdir('artifacts/bench', { recursive: true })
await writeFile('artifacts/bench/node.json', JSON.stringify(data, null, 2) + '\n')
