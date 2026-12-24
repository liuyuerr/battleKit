import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import Ajv, { type ValidateFunction } from 'ajv'
import {
  diagnose,
  InvalidSkill,
  linkProjectiles,
  validateProjectileLibrary,
  validateBuffLibrary,
  type Issue,
} from '../compiler'
import { CATALOG, isId } from '../schema/catalog'
import { skillSchema } from '../schema/json'
import { commandRevision } from '../runtime/commands'
import type { Buff, Skill, Projectile } from '../schema/model'

// Read the original files independently. A single syntax error must not break help,
// schema export, or diagnostics for the remaining skills.
const builtins = fileURLToPath(new URL('../../content/skills/', import.meta.url))
const buffDir = resolve(builtins, '../buffs')
let check: ValidateFunction<Skill> | undefined
let checkedRevision = -1
let checkBuff: ValidateFunction<Buff> | undefined

export function locate(input: string) {
  const path = isId(input) ? join(builtins, input + '.json') : ''
  if (path && existsSync(path)) return path
  if (existsSync(input)) return resolve(input)
  throw new Error('找不到文件或内置技能 ' + input + '。可用 list 查看内置 ID。')
}

export const displayPath = (path: string) => relative(process.cwd(), path).replaceAll('\\', '/')

export interface Diagnostic {
  file: string
  id?: string
  schemaValid: boolean
  issues: Issue[]
}

export interface Source extends Diagnostic {
  /** Exact editable document. Never replace shared references with snapshots during patch/diff. */
  author?: Skill
  /** Resolved, self-contained data for simulation, play, and export. */
  skill?: Skill
}

interface BuffSource extends Diagnostic {
  id: string
  definition?: Buff
}

function problems(error: unknown): Issue[] {
  return error instanceof InvalidSkill ? error.issues : [{ path: '', level: 'error', message: String(error) }]
}

export function isBuffInput(input?: string) {
  return !!input && (input === 'buffs' || resolve(input) === buffDir || dirname(resolve(input)) === buffDir)
}

export function readBuffs(input = 'buffs'): BuffSource[] {
  const path = input === 'buffs' ? buffDir : resolve(input)
  const files = statSync(path).isDirectory()
    ? readdirSync(path)
        .filter((file) => file.endsWith('.json'))
        .sort((a, b) => Number(b === 'burn.json') - Number(a === 'burn.json') || a.localeCompare(b, 'en'))
        .map((file) => join(path, file))
    : [path]
  checkBuff ??= new Ajv({ strict: true, strictRequired: false }).compile<Buff>(skillSchema.definitions.Buff)
  const validate = checkBuff
  return files.map((path) => {
    const file = displayPath(path)
    const id = basename(path, '.json')
    let schemaValid = false
    try {
      const value: unknown = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''))
      schemaValid = validate(value)
      const library = { [id]: value }
      validateBuffLibrary(library)
      if (!schemaValid) throw new Error('JSON Schema ' + validate.errors?.[0]?.message)
      return { file, id, schemaValid, issues: [], definition: library[id] }
    } catch (error) {
      return { file, id, schemaValid, issues: problems(error) }
    }
  })
}

export function readLibrary(): Record<string, Buff> {
  const entries = readBuffs()
  const issues = entries.flatMap((e) => e.issues.map((i) => ({ ...i, message: e.file + ' ' + i.message })))
  if (issues.length) throw new InvalidSkill(issues)
  return Object.fromEntries(entries.map((row) => [row.id, row.definition!]))
}

export const projectileFile = resolve(builtins, '../projectiles.json')
export function readProjectiles(extra?: string): Record<string, Projectile> {
  const bank: unknown = JSON.parse(readFileSync(projectileFile, 'utf8').replace(/^\uFEFF/, ''))
  validateProjectileLibrary(bank)
  if (!extra) return bank
  if (statSync(extra).size > 2 * 1024 * 1024) throw new Error('投射物文件超过 2 MiB')
  const doc = JSON.parse(readFileSync(extra, 'utf8').replace(/^\uFEFF/, ''))
  const more: unknown =
    typeof doc?.id === 'string' && Object.hasOwn(doc, 'definition') ? { [doc.id]: doc.definition } : doc
  validateProjectileLibrary(more)
  return { ...bank, ...more }
}

export function readSource(path: string, bank?: Record<string, Projectile>): Source {
  const file = displayPath(path)
  let data: unknown
  try {
    const bytes = readFileSync(path)
    // Accept compressed exports by signature, including custom --bytes suffixes.
    const raw =
      bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes, { maxOutputLength: 16 << 20 }) : bytes
    data = JSON.parse(raw.toString('utf8').replace(/^\uFEFF/, ''))
  } catch (error) {
    return { file, schemaValid: false, issues: problems(error) }
  }
  // start/on are properties on the parent object of the oneOf alternatives.
  if (!check || checkedRevision !== commandRevision) {
    check = new Ajv({ strict: true, strictRequired: false }).compile<Skill>(skillSchema)
    checkedRevision = commandRevision
  }
  const schemaValid = check(data)
  const author = schemaValid ? (data as Skill) : undefined
  const source = { file, id: author?.id, schemaValid, author }
  try {
    const hasRefs = data && typeof data === 'object' && Object.hasOwn(data, 'buffRefs')
    const linked =
      author &&
      Object.values(author.steps).some((s) =>
        CATALOG[s.op].fields.some((f) => {
          const value = s[f.key] ?? f.default
          return (
            f.type === 'projectile' &&
            typeof value === 'string' &&
            value &&
            !Object.hasOwn(author.projectiles ?? {}, value)
          )
        }),
      )
        ? linkProjectiles(data, bank ?? readProjectiles(), hasRefs ? readLibrary() : {})
        : hasRefs
          ? linkProjectiles(data, {}, readLibrary())
          : data
    const issues = diagnose(linked)
    if (issues.some((i) => i.level === 'error')) return { ...source, issues }
    if (schemaValid) return { ...source, issues, skill: linked as Skill }
    // Prefer targeted diagnostics over the entire oneOf failure list.
    const problem = check.errors?.[0]
    issues.push({
      level: 'error',
      path: problem?.instancePath ?? '',
      message: 'JSON Schema ' + problem?.message,
    })
    return { ...source, issues }
  } catch (error) {
    return { ...source, issues: problems(error) }
  }
}

function jsonFiles(path: string): string[] {
  if (!statSync(path).isDirectory()) return [path]
  const paths: string[] = []
  for (const item of readdirSync(path, { withFileTypes: true })) {
    const child = join(path, item.name)
    if (item.isDirectory()) paths.push(...jsonFiles(child))
    else if (item.isFile() && /\.json$/i.test(item.name)) paths.push(child)
  }
  return paths
}

export function readBatch(input = 'all', bank?: Record<string, Projectile>): Source[] {
  const files = jsonFiles(input === 'all' ? builtins : locate(input)).sort()
  if (!files.length) throw new Error('目录中没有技能 JSON 文件')
  const sources = files.map((path) => readSource(path, bank))
  const first = new Map<string, string>()
  for (const { file, skill, issues } of sources) {
    if (!skill) continue
    const other = first.get(skill.id)
    if (other) issues.push({ level: 'error', path: '/id', message: '技能 ID 与 ' + other + ' 重复' })
    else first.set(skill.id, file)
  }
  return sources
}

export function writeArtifact(path: string, payload: Uint8Array, source?: string) {
  if (source && existsSync(path)) {
    const a = statSync(source, { bigint: true })
    const b = statSync(path, { bigint: true })
    if (a.dev === b.dev && a.ino === b.ino) throw new Error('导出会覆盖技能源文件，请更换 --out 路径')
  }
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, payload)
}
