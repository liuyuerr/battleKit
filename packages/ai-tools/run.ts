import { isDeepStrictEqual, parseArgs } from 'node:util'
import { readFileSync, statSync } from 'node:fs'
import { MAX_ART_PACK, parsePack } from '../renderer/art'
import { playable } from './playable'
import { changes, patchSkill } from './patch'
import { verify } from './verify'
import { gzipSync } from 'node:zlib'
import { compile, stripEditorData } from '../compiler'
import { LIMITS, Preview, makePlan, type Drill } from '../runtime'
import {
  projectileCommandInfo,
  BUFF_FIELDS,
  BUFF_SIGNALS,
  CATALOG,
  commandTiming,
  PROJECTILE_FIELDS,
  isExtension,
} from '../schema/catalog'
import { skillSchema } from '../schema/json'
import { OPS, TICKS, type Buff, type Field, type Skill, type Projectile } from '../schema/model'
import {
  displayPath,
  isBuffInput,
  locate,
  readBatch,
  readBuffs,
  readLibrary,
  readProjectiles,
  projectileFile,
  readSource,
  writeArtifact,
  type Diagnostic,
} from './files'

const help = `BattleKit · 本地技能工具
npm run -s battle -- <命令> [参数] [--json]

  list                            列出内置技能和源文件
  buffs [ID]                      查看公共状态、定义文件和引用技能
  projectiles [ID]                查看独立投射物、局部动作、时间点和引用技能
    [--projectiles 文件]          读取网页导出的库或独立定义，支持验证、模拟、补丁及导出
  commands [名称]                 查看角色命令、Buff 或 Projectile。弹体动作查 commands Projectile --json
  validate [文件|目录|ID|all|buffs|projectiles]  校验结构和引用，默认校验内置技能、公共状态和投射物
  verify [用例文件]               核对统计和事件顺序。精确输入、强制打断用 options.keys、options.interruptAt
  inspect <文件|ID>               阅读时间轴，--json 将作者稿写到标准输出
  patch <文件|ID> --patch 补丁    原子应用 JSON 补丁，可选 --out 保存为新作者稿
  diff <文件|ID> --to 文件或ID    输出可直接用于 patch 的改动列表
    [--linked]                    inspect、patch 和 diff 使用已展开公共状态和投射物的快照，默认保留引用
  simulate <文件|ID>              按 60 Hz 运行一次本地演练
    [--frames N]                  执行世界帧 0 到 N-1，省略时等现有动作和后续效果结束
    [--targets N] [--distance 米] [--attack N] [--defense N]
    [--incoming 帧]               覆盖来袭帧，--incoming=-1 关闭来袭
    [--trace] [--no-input]        记录事件、忽略演示按键（保留来袭）
    [--then 文件或ID]             收招后尝试下一招，可重复。保留现场，不测试提前取消
  export <文件|ID> --out 路径     导出精简 JSON，--bytes 或 .bytes/.gz 输出 gzip
  plan <文件|ID> --out 路径       导出宿主可读取的时间轴计划 JSON，包含定时表和信号订阅
  play <文件|ID> --out 页面.html  使用 npm run build 的离线模板，可用 --art battlekit.art.json 嵌入特效
  schema [--out 路径]             输出 JSON Schema，默认写到标准输出
  help                            查看帮助

示例  npm run -s battle -- simulate ember_dash --targets 1 --trace --json`

const numbers = {
  frames: [1, 36000, true],
  targets: [1, LIMITS.maxTargets, true],
  distance: [0.5, 12, false],
  incoming: [-1, 35999, true],
  attack: [0, 100000, false],
  defense: [0, 100000, false],
} as const

const allowed = new Map<string, string[]>([
  ['list', []],
  ['buffs', []],
  ['projectiles', []],
  ['commands', []],
  ['validate', []],
  ['inspect', ['linked']],
  ['patch', ['patch', 'out', 'linked']],
  ['diff', ['to', 'linked']],
  ['verify', []],
  ['simulate', [...Object.keys(numbers), 'trace', 'no-input', 'then']],
  ['export', ['out', 'bytes']],
  ['plan', ['out']],
  ['play', ['out', 'art']],
  ['schema', ['out']],
  ['help', []],
])

class UsageError extends Error {}

function parse(args: string[]) {
  // parseArgs treats a separate negative value as another option.
  const skip = args.indexOf('--incoming')
  if (skip >= 0 && args[skip + 1] === '-1' && (args.indexOf('--') < 0 || skip < args.indexOf('--')))
    args = [...args.slice(0, skip), '--incoming=-1', ...args.slice(skip + 2)]
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      json: { type: 'boolean' },
      out: { type: 'string' },
      art: { type: 'string' },
      projectiles: { type: 'string' },
      bytes: { type: 'boolean' },
      linked: { type: 'boolean' },
      then: { type: 'string', multiple: true },
      patch: { type: 'string' },
      to: { type: 'string' },
      frames: { type: 'string' },
      targets: { type: 'string' },
      distance: { type: 'string' },
      incoming: { type: 'string' },
      attack: { type: 'string' },
      defense: { type: 'string' },
      trace: { type: 'boolean' },
      'no-input': { type: 'boolean' },
    },
  })
  const [command = 'help', input] = positionals
  if (values.help) return { command: 'help', input: undefined, values }
  const flags = allowed.get(command)
  if (!flags) throw new UsageError('未知命令 ' + command + '，请运行 help')
  for (const key of Object.keys(values)) {
    if (
      key === 'projectiles' &&
      [
        'projectiles',
        'validate',
        'inspect',
        'patch',
        'diff',
        'verify',
        'simulate',
        'export',
        'plan',
        'play',
      ].includes(command)
    )
      continue
    if (key !== 'json' && !flags.includes(key)) throw new UsageError(command + ' 不支持 --' + key)
  }
  if (positionals.length > 2 || (input !== undefined && ['list', 'schema', 'help'].includes(command)))
    throw new UsageError('多余参数 ' + positionals.at(-1))
  if (!input && ['inspect', 'export', 'simulate', 'patch', 'diff', 'play', 'plan'].includes(command))
    throw new UsageError(command + ' 需要技能文件或内置 ID')
  if (command === 'play' && !values.out?.toLowerCase().endsWith('.html'))
    throw new UsageError('需要 --out 指定要保存的 .html 文件')
  if (command === 'patch' && !values.patch?.trim()) throw new UsageError('需要 --patch 补丁文件')
  if (command === 'diff' && !values.to?.trim()) throw new UsageError('需要 --to 另一份技能')
  if ((command === 'export' || command === 'plan' || values.out !== undefined) && !values.out?.trim())
    throw new UsageError('需要 --out 输出路径')
  return { command, input, values }
}

function report(sources: Diagnostic[], publicBuffs: Diagnostic[] = []) {
  const files = sources.map((s) => ({
    file: s.file,
    id: s.id,
    schemaValid: s.schemaValid,
    issues: s.issues,
  }))
  const definitions = publicBuffs.map(({ file, id, schemaValid, issues }) => ({
    file,
    id,
    schemaValid,
    issues,
  }))
  const all = [...files, ...definitions]
  const issues = all.flatMap((f) => f.issues)
  const errors = issues.filter((i) => i.level === 'error').length
  const warnings = issues.length - errors
  const lines = all.flatMap((f) => [
    f.file + (f.id ? '  ' + f.id : ''),
    ...f.issues.map((i) => `  ${i.level} ${i.path || '/'}  ${i.message}`),
  ])
  lines.push(`检查 ${all.length} 个文件，${errors} 个错误，${warnings} 个警告`)
  return {
    data: {
      ok: !errors,
      checked: files.length,
      errors,
      warnings,
      files,
      ...(definitions.length ? { definitions } : {}),
    },
    text: lines.join('\n'),
    code: errors ? 1 : 0,
  }
}

function buffs(id?: string) {
  const entries = readBuffs().filter((entry) => !id || entry.id === id)
  if (id && !entries.length) throw new Error('找不到公共状态 ' + id)
  if (entries.some((entry) => !entry.definition)) return report(entries)
  const skills = readBatch()
  const data = entries.map(({ id, file, definition }) => ({
    id,
    file,
    definition,
    skills: skills.flatMap((s) => (s.author?.buffRefs?.includes(id) ? [s.author.id] : [])),
  }))
  const text = data
    .map((row) =>
      [
        row.id + '  ' + row.file,
        JSON.stringify(row.definition, null, 2),
        '引用技能  ' + (row.skills.join('、') || '无'),
      ].join('\n'),
    )
    .join('\n')
  return { data: id ? data[0] : data, text }
}

function projectiles(bank: Record<string, Projectile>, id?: string) {
  const docs = readBatch('all', bank)
  const rows = Object.entries(bank)
    .filter(([key]) => !id || id === key)
    .map(([id, definition]) => ({
      id,
      definition,
      skills: docs.flatMap(({ skill, author }) =>
        skill && Object.hasOwn(skill.projectiles ?? {}, id) && !Object.hasOwn(author?.projectiles ?? {}, id)
          ? [skill.id]
          : [],
      ),
    }))
  if (id && !rows.length) throw new Error('找不到独立投射物 ' + id)
  return {
    data: id ? rows[0] : rows,
    text: rows
      .map((row) =>
        [
          row.id + '  ' + row.definition.name,
          JSON.stringify(row.definition, null, 2),
          '引用技能  ' + (row.skills.join('、') || '无'),
        ].join('\n'),
      )
      .join('\n'),
  }
}

function fieldText(f: Omit<Field, 'default'> & { default?: Field['default']; inherit?: string }, op: string) {
  const range =
    (f.type === 'text' && f.options
      ? '资源 ID，可选示例 ' + f.options.map((o) => o[0]).join('|')
      : f.options?.map((o) => o[0]).join('|')) ??
    (f.min !== undefined ? f.min + '…' + f.max + (f.unit ?? '') : f.type)
  return (
    '  ' +
    f.key +
    '  ' +
    f.title +
    '  ' +
    range +
    '  ' +
    (f.required
      ? '必填'
      : f.default === ''
        ? '可省略'
        : '默认 ' +
          (f.key === 'element' && !isExtension(op)
            ? f.inherit
              ? '继承投射物元素，缺省继承技能元素'
              : op === 'Buff'
                ? '私有继承技能元素，公共为 physical'
                : '继承技能元素'
            : f.default))
  )
}

function commands(name?: string) {
  const catalog = [
    ...OPS.map((op) => {
      const { name, track, hint, signals, fields } = CATALOG[op]
      return {
        op,
        name,
        track,
        hint,
        timing: commandTiming(op),
        signals,
        fields,
        ...(isExtension(op) ? { extension: true } : {}),
        ...(op === 'Damage' ? { aliasOf: 'HitEvent' } : {}),
      }
    }),
    {
      op: 'Buff',
      name: '状态定义',
      hint: '私有状态在 buffs 中声明。公共状态在 content/buffs 中定义，技能用 buffRefs 引用。公共状态仅发出 applied，周期伤害由 dotPower / dotFlat 驱动。',
      timing: '',
      signals: BUFF_SIGNALS,
      publicSignals: ['applied'],
      fields: BUFF_FIELDS,
    },
    {
      op: 'Projectile',
      name: '投射物定义',
      hint: '公共定义在 content/projectiles.json，技能按 ID 引用，私有 projectiles 优先。独立动作 motion=actions，startAction 指向 actions 中的起始动作，各段由 name、duration 和 steps 构成。next/onHit/onLost/onArrive 跳转到期、命中、失锁、抵达后的动作，省略即结束。示例 Returning_Sword。运动 wave 表示向外、向内或往返的波环。斜落用 fall，分别指定 SpawnProjectile 的 anchor 和 endAnchor。',
      timing: '',
      signals: [],
      fields: PROJECTILE_FIELDS,
      actions: projectileCommandInfo().map((cmd) => ({
        ...cmd,
        fields: cmd.fields.map((f) =>
          f.key === 'element'
            ? { ...f, default: undefined, inherit: 'projectile.element ?? skill.element' }
            : f,
        ),
      })),
    },
  ]
  const items = name ? catalog.filter((c) => c.op.toLowerCase() === name.toLowerCase()) : catalog
  if (!items.length) throw new UsageError('没有此命令或定义 ' + name)
  const text = items
    .map((c) =>
      [
        [c.op, c.name, c.timing, c.hint, c.signals.join('/')].filter(Boolean).join('  '),
        ...(name ? c.fields.map((f) => fieldText(f, c.op)) : []),
        ...(name && 'actions' in c && c.actions
          ? c.actions.flatMap((a) => [
              '  ' + a.op + ' · ' + a.name + '  ' + a.timing + '  ' + a.hint,
              ...a.fields.map((f) => fieldText(f, a.op)),
            ])
          : []),
      ].join('\n'),
    )
    .join('\n')
  // A missing element inherits the skill element at compile time. The catalog
  // also has a physical preset used for new fields in the editor.
  const data = items.map((item) => ({
    ...item,
    fields: item.fields.map((f) =>
      f.key === 'element' && !isExtension(item.op)
        ? {
            ...f,
            default: undefined,
            inherit: 'skill.element',
            ...(item.op === 'Buff' ? { publicDefault: 'physical' } : {}),
          }
        : f.default === ''
          ? { ...f, default: undefined }
          : f,
    ),
  }))
  return { data: name ? data[0] : data, text }
}

function inspect(skill: Skill) {
  const lines = [`${skill.id}  ${skill.name}  ${skill.element}  ${skill.duration} 帧 @ ${TICKS} Hz`]
  if (skill.description) lines.push(skill.description)
  if (skill.buffRefs?.length) lines.push('公共状态  ' + skill.buffRefs.join('、'))
  const steps = Object.entries(skill.steps).sort(
    ([a, x], [b, y]) =>
      (x.start ?? Infinity) - (y.start ?? Infinity) ||
      (x.on ?? '').localeCompare(y.on ?? '', 'en') ||
      (x.order ?? 0) - (y.order ?? 0) ||
      (a < b ? -1 : a > b ? 1 : 0),
  )
  for (const [id, { start, endExclusive, on, op, label, disabled, ...rest }] of steps) {
    const time = on ? '@' + on : endExclusive ? '[' + start + ',' + endExclusive + ')' : 'F' + start
    const params = Object.entries(rest)
      .map(([k, v]) => k + '=' + v)
      .join(' ')
    lines.push([time, id, op, label, disabled && '已禁用', params].filter(Boolean).join('  '))
  }
  for (const [key, defs] of Object.entries({ buffs: skill.buffs, projectiles: skill.projectiles })) {
    for (const [id, def] of Object.entries(defs ?? {}))
      lines.push(key + '.' + id + '  ' + JSON.stringify(def))
  }
  return { data: skill, text: lines.join('\n') }
}

function simulate(
  skill: Skill,
  flags: ReturnType<typeof parse>['values'],
  bank?: Record<string, Projectile>,
) {
  // The renderer is never loaded. Enable visual events in traces so cue timings
  // can be compared with video annotations alongside gameplay outcomes.
  const drill: Drill = { autoInput: !flags['no-input'], visuals: !!flags.trace, trace: !!flags.trace }
  let frames: number | undefined
  for (const key of Object.keys(numbers) as (keyof typeof numbers)[]) {
    const raw = flags[key]
    if (raw === undefined) continue
    const n = Number(raw)
    const [lo, hi, integer] = numbers[key]
    if (!raw.trim() || !Number.isFinite(n) || n < lo || n > hi || (integer && !Number.isInteger(n)))
      throw new UsageError(`--${key} 需要 ${lo}～${hi} 的${integer ? '整数' : '数值'}`)
    if (key === 'frames') frames = n
    else if (key === 'incoming') drill.incomingAt = n
    else drill[key] = n
  }
  const preview = new Preview(skill, drill)
  const world = preview.world
  const next = (flags.then ?? []).map((input) => {
    const source = readSource(locate(input), bank)
    if (!source.skill) throw new Error(source.file + ' ' + source.issues[0]?.message)
    return { skill: source.skill, program: compile(source.skill) }
  })
  // An imported snapshot and a live author file can have drifted apart. Their
  // public states must agree, including defaults, before sharing one world.
  if (next.length) {
    const definitions = new Map<string, Buff>()
    for (const { program } of [preview, ...next]) {
      for (const [id, def] of Object.entries(program.buffs)) {
        if (def.scope === 'skill') continue
        const previous = definitions.get(id)
        if (previous && !isDeepStrictEqual(previous, def))
          throw new Error(program.id + ' 的公共状态 ' + id + ' 与连招中的其他定义冲突')
        definitions.set(id, def)
      }
    }
  }
  const sequence = [{ skill: skill.id, t: 0 }]
  let cursor = 0,
    inputStart = 0
  while (world.time + 1 < (frames ?? numbers.frames[1])) {
    // A following cast starts as soon as the actor is free and the cooldown allows.
    // Projectiles and status ticks keep their own world clocks.
    if (cursor < next.length && !world.hero.cast?.active && world.hero.alive) {
      const item = next[cursor]
      if (world.cast(item.program)) {
        cursor++
        preview.skill = item.skill
        inputStart = world.time + 1
        sequence.push({ skill: item.skill.id, t: inputStart })
      }
    }
    preview.step(inputStart)
    if (!frames && !world.pending && (cursor === next.length || !world.hero.alive)) break
  }
  const { targets, distance, attack, defense } = world.options
  const options = {
    targets,
    distance,
    attack,
    defense,
    autoInput: drill.autoInput,
    incomingAt: drill.incomingAt ?? skill.demo?.incomingAt,
  }
  const summary = preview.summary()
  const dropped = (world.traces[0]?.seq ?? 1) - 1
  const data = {
    ...summary,
    skill: skill.id,
    remainingEntities: world.entities.length,
    options,
    finished: !world.pending && cursor === next.length,
    ...(next.length ? { sequence, uncast: next.slice(cursor).map((s) => s.skill.id) } : {}),
    ...(flags.trace ? { trace: world.traces, traceDropped: dropped } : {}),
  }
  if (flags.json) return { data, text: '' }
  const lines = [
    `${skill.id}  ${summary.frames} 帧  目标 ${targets}  距离 ${distance} m  攻击 ${attack}  防御 ${defense}`,
    `命中 ${data.hits}  伤害 ${data.damage}  击倒 ${data.kills}  格挡 ${data.blocked}  警告 ${data.warnings}`,
    '剩余生命  ' + data.units.map((u) => '#' + u.id + ' ' + u.hp).join('  '),
  ]
  if (next.length) lines.push('施放顺序  ' + sequence.map((s) => s.skill + '@' + s.t).join(' → '))
  if (!data.finished) lines.push('仍有待施放的技能或未结束的动作、投射物、状态、临时实体')
  if (dropped) lines.push('较早的 ' + dropped + ' 条事件已从运行时日志移除')
  for (const e of world.traces)
    lines.push(
      e.targets
        ? `t=${e.t} f=${e.frame}  targets  ${e.step}  ${e.note}  [${e.targets.join(', ')}]`
        : `t=${e.t} f=${e.frame}  ${e.kind}  ${next.length && e.skill ? e.skill + '.' : ''}${e.step} → #${e.target}  ${e.note} ${e.amount}  HP=${e.hp}` +
            (e.cueX !== undefined ? `  cueX=${e.cueX} cueZ=${e.cueZ}` : ''),
    )
  return { data, text: lines.join('\n') }
}

function execute(args: string[]): { data: unknown; text: string; code?: number } {
  const { command, input, values } = parse(args)
  if (command === 'help') return { data: { help }, text: help }
  const bank = values.projectiles ? readProjectiles(values.projectiles) : undefined
  if (command === 'projectiles') return projectiles(bank ?? readProjectiles(), input)
  if (command === 'buffs') return buffs(input)
  if (command === 'commands') return commands(input)
  if (command === 'schema') {
    const text = JSON.stringify(skillSchema, null, 2)
    if (!values.out) return { data: skillSchema, text }
    writeArtifact(values.out, Buffer.from(text + '\n'))
    return { data: { out: displayPath(values.out) }, text: '已生成 ' + displayPath(values.out) }
  }
  if (command === 'validate') {
    if (isBuffInput(input)) return report(readBuffs(input))
    const all = !input || input === 'all'
    if (input === 'projectiles' || all) {
      const prototypes = bank ?? readProjectiles()
      if (input === 'projectiles')
        return report([
          { file: displayPath(values.projectiles ?? projectileFile), schemaValid: true, issues: [] },
        ])
      return report(readBatch(input, prototypes), readBuffs())
    }
    return report(readBatch(input, bank))
  }
  if (command === 'verify') return verify(input, bank)
  if (command === 'list') {
    const sources = readBatch()
    const validation = report(sources)
    if (validation.code) return validation
    const data = sources.map((s) => {
      const { id, name, duration, element } = s.skill!
      return { id, name, duration, element, file: s.file, buffRefs: s.author?.buffRefs ?? [] }
    })
    return {
      data,
      text: data.map((s) => `${s.id}  ${s.name}  ${s.duration} 帧  ${s.element}  ${s.file}`).join('\n'),
    }
  }
  const path = locate(input!)
  const source = readSource(path, bank)
  if (!source.skill) return report([source])
  const author = values.linked ? source.skill : source.author!
  if (command === 'inspect') return inspect(author)
  if (command === 'patch') {
    const edits = JSON.parse(readFileSync(values.patch!, 'utf8').replace(/^\uFEFF/, ''))
    const skill = patchSkill(author, edits, readLibrary(), bank ?? readProjectiles())
    const text = JSON.stringify(skill, null, 2)
    if (!values.out) return { data: skill, text }
    writeArtifact(values.out, Buffer.from(text + '\n'), path)
    return {
      data: { out: displayPath(values.out), changes: changes(author, skill) },
      text: '已保存新作者稿 ' + displayPath(values.out),
    }
  }
  if (command === 'diff') {
    const target = readSource(locate(values.to!), bank)
    if (!target.skill) return report([target])
    const edits = changes(author, values.linked ? target.skill : target.author!)
    return { data: edits, text: JSON.stringify(edits, null, 2) }
  }
  if (command === 'simulate') return simulate(source.skill, values, bank)
  if (command === 'plan') {
    const plan = makePlan(compile(stripEditorData(source.skill)))
    const bytes = Buffer.from(JSON.stringify(plan))
    writeArtifact(values.out!, bytes, path)
    const data = {
      id: plan.id,
      format: plan.format,
      out: displayPath(values.out!),
      bytes: bytes.length,
      commands: plan.ops.length,
    }
    return { data, text: `已导出时间轴 ${data.out}  ${data.commands} 条命令  ${data.bytes} B` }
  }
  if (command === 'play') {
    const template = new URL('../../dist/offline/BattleKit-Play.html', import.meta.url)
    let html = ''
    try {
      html = readFileSync(template, 'utf8')
    } catch {
      throw new Error('离线模板不存在，请先运行 npm run build')
    }
    if (values.art && statSync(values.art).size > MAX_ART_PACK) throw new Error('特效包过大')
    const art = values.art
      ? parsePack(JSON.parse(readFileSync(values.art, 'utf8').replace(/^\uFEFF/, '')), 'restore')
      : undefined
    const packed = Buffer.from(playable(html, source.skill, art))
    writeArtifact(values.out!, packed, path)
    return {
      data: { out: displayPath(values.out!), bytes: packed.length },
      text: '已生成离线试玩页 ' + displayPath(values.out!),
    }
  }
  const out = values.out!
  const raw = Buffer.from(JSON.stringify(stripEditorData(source.skill)))
  const gzip = values.bytes || /\.(?:bytes|gz)$/i.test(out)
  const payload = gzip ? gzipSync(raw, { level: 9 }) : raw
  writeArtifact(out, payload, path)
  const data = {
    id: source.skill.id,
    out: displayPath(out),
    format: gzip ? 'gzip+json' : 'json',
    bytes: payload.length,
    jsonBytes: raw.length,
  }
  return { data, text: `已导出 ${data.out}  ${data.format}  ${data.bytes} B` }
}

export function runCLI(args: string[]) {
  const json = args.includes('--json')
  try {
    const { code = 0, data, text } = execute(args)
    return { code, output: json ? JSON.stringify(data) : text }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const usage =
      error instanceof UsageError ||
      String((error as NodeJS.ErrnoException)?.code).startsWith('ERR_PARSE_ARGS')
    return { code: usage ? 2 : 1, output: json ? JSON.stringify({ ok: false, error: message }) : message }
  }
}
