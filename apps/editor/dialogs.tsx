import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  Copy,
  Download,
  FileArchive,
  FileCode2,
  FileJson,
  Gamepad2,
  Layers,
  Plus,
  Search,
  X,
} from 'lucide-react'
import { buildVersion } from '../reload'
import { skills } from '../../content'
import { iconUrl } from '../../packages/renderer/sprites'
import { signals, stripEditorData } from '../../packages/compiler'
import {
  CATALOG,
  ELEMENT_LABELS,
  ID_PATTERN,
  BUFF_FIELDS,
  PROJECTILE_FIELDS,
  projectileCommandInfo,
  TRACKS,
} from '../../packages/schema/catalog'
import { INPUTS, MAX_DURATION, MAX_STEPS, type Skill } from '../../packages/schema/model'
import { describeCommand, describeFields, editorCommands } from './commands'
import { skillSchema } from '../../packages/schema/json'
import { playable } from '../../packages/ai-tools/playable'
import {
  download,
  feedbackRows,
  issueText,
  jsonFile,
  MAX_BYTES,
  prepareSkillImport,
  signalText,
  unique,
  type DrillSetup,
} from './doc'
import { copyText } from './workbench'
import { Choice, NumberBox, Row, Switch, Tool, trackIcon, trackStyle } from './widgets'
import type { Desk } from './useDesk'
import { ProjectileDesk } from './ProjectileDesk'
import { ArtDesk } from './ArtDesk'
import { BuffDesk } from './BuffDesk'

const titles = {
  buffs: '公共 Buff 库',
  art: '特效库',
  projectiles: '投射物库',
  command: '添加事件',
  new: '新建技能',
  export: '导出技能',
  drill: '训练参数',
  help: '使用指南 · ' + buildVersion,
  assistant: 'AI 上下文',
  confirm: '',
}
export function Dialogs({ d }: { d: Desk }) {
  const dialog = d.dialog
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!dialog) return
    const el = document.activeElement as HTMLElement
    const panel = body.current!
    const focus = panel.querySelector<HTMLElement>('[data-default]') ?? panel
    focus.focus()
    function trap(e: KeyboardEvent) {
      if (e.key !== 'Tab') return
      const list = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:not([disabled]),input:not([disabled]),textarea,select,[tabindex="0"]',
        ),
      ).filter((t) => t.tabIndex >= 0)
      if (!list.length) return
      if (e.shiftKey && (document.activeElement === list[0] || document.activeElement === panel)) {
        e.preventDefault()
        list.at(-1)!.focus()
      }
      if (!e.shiftKey && document.activeElement === list.at(-1)) {
        e.preventDefault()
        list[0].focus()
      }
    }
    document.addEventListener('keydown', trap)
    return () => {
      document.removeEventListener('keydown', trap)
      if (el?.isConnected) el.focus({ preventScroll: true })
    }
  }, [dialog])
  if (!dialog) return null
  const title = dialog.kind === 'confirm' ? dialog.title : titles[dialog.kind]
  return (
    <div
      className="veil"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) d.dismiss()
      }}
    >
      <div
        className={'modal modal-' + dialog.kind}
        tabIndex={-1}
        ref={body}
        role="dialog"
        aria-label={title}
        aria-modal
      >
        <header>
          <h2>{title}</h2>
          <Tool label="关闭弹窗" icon={X} size={18} onClick={d.dismiss} />
        </header>
        {dialog.kind === 'confirm' ? (
          <>
            <div className="modal-body">
              <p className="confirm-note">{dialog.note}</p>
            </div>
            <footer>
              {dialog.decline ? (
                <>
                  <button
                    className="primary"
                    data-default
                    onClick={() => {
                      d.dismiss()
                      dialog.action()
                    }}
                  >
                    是
                  </button>
                  <button
                    className="secondary"
                    onClick={() => {
                      d.dismiss()
                      dialog.decline?.()
                    }}
                  >
                    否
                  </button>
                </>
              ) : (
                <>
                  <button className="secondary" onClick={d.dismiss}>
                    取消
                  </button>
                  <button
                    className="primary"
                    onClick={() => {
                      d.dismiss()
                      dialog.action()
                    }}
                  >
                    {dialog.label}
                  </button>
                </>
              )}
            </footer>
          </>
        ) : dialog.kind === 'art' ? (
          <ArtDesk d={d} />
        ) : dialog.kind === 'projectiles' ? (
          <ProjectileDesk d={d} />
        ) : dialog.kind === 'buffs' ? (
          <BuffDesk d={d} initial={dialog.id} combo={dialog.combo} />
        ) : dialog.kind === 'command' ? (
          <Commands d={d} at={dialog.frame} track={dialog.track} on={dialog.on} />
        ) : dialog.kind === 'new' ? (
          <New d={d} />
        ) : dialog.kind === 'export' ? (
          <ExportSkill d={d} />
        ) : dialog.kind === 'drill' ? (
          <Training d={d} />
        ) : dialog.kind === 'assistant' ? (
          <Assistant d={d} />
        ) : (
          <Help d={d} />
        )}
      </div>
    </div>
  )
}
function Commands({ d, at, on, track }: { d: Desk; at: number; on?: string; track?: string }) {
  const feedback = track && Object.values(feedbackRows).includes(track)
  const [search, set] = useState(feedback ? track : '')
  const [filter, pick] = useState(feedback ? '全部' : (track ?? '全部'))
  const available = editorCommands(on)
  const tracks = ['全部', ...TRACKS.filter((k) => available.some((op) => CATALOG[op].track === k))]
  const list = available.filter((op) => {
    const v = CATALOG[op]
    return (
      (filter === '全部' || filter === v.track) &&
      [op, v.name, feedbackRows[op], v.hint, ...v.signals, ...v.fields.flatMap((f) => [f.key, f.title])]
        .join(' ')
        .toLowerCase()
        .includes(search.toLowerCase().trim())
    )
  })
  return (
    <div className="modal-body">
      <div className="spread">
        <div className="input-icon">
          <Search size={15} />
          <input
            data-default
            type="search"
            aria-label="搜索命令"
            placeholder="搜索命令、字段或信号"
            value={search}
            onChange={(e) => {
              set(e.target.value)
              if (e.target.value) pick('全部')
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing && list.length) d.addStep(list[0], at, on)
            }}
          />
        </div>
        <span className="tag">{on ? signalText(d.skill, on) : '第 ' + at + ' 帧'}</span>
      </div>
      <div className="chips">
        {tracks.map((k) => (
          <button key={k} aria-pressed={filter === k} onClick={() => pick(k)}>
            {k}
          </button>
        ))}
      </div>
      <div className="command-grid custom-scroll">
        {list.map((op) => {
          const info = CATALOG[op],
            Icon = trackIcon(info.track)
          return (
            <button
              className="op-card"
              style={trackStyle(info.color)}
              key={op}
              title={info.hint}
              onClick={() => d.addStep(op, at, on)}
            >
              <span className="op-icon">
                <Icon size={17} />
              </span>
              <div>
                <strong>{info.name}</strong>
                <code>{op}</code>
              </div>
              <Plus size={15} />
            </button>
          )
        })}
        {!list.length && <p className="note">没有匹配的命令。</p>}
      </div>
      <p className="note">
        {on
          ? '监听信号时仅显示可以立即执行的事件。'
          : '持续事件可在时间轴两端拖动以调整区间，命中后的效果可从属性面板关联。'}
      </p>
    </div>
  )
}
function New({ d }: { d: Desk }) {
  const [importing, setImporting] = useState(false)
  const [json, setJson] = useState('')
  const [id, setId] = useState(() =>
    unique(
      'new_skill',
      d.list.map((s) => s.id),
    ),
  )
  const [name, setName] = useState('新技能')
  const [base, set] = useState('')
  const [element, setElement] = useState<Skill['element']>(d.skill.element)
  const template = skills.find((s) => s.id === base)
  function create() {
    const data: Skill = template
      ? structuredClone(template)
      : { version: 1, name, id, icon: d.skill.icon, element, duration: 60, cooldown: 60, steps: {} }
    data.name = name.trim()
    data.id = id.trim()
    data.element = element
    d.addDoc(data)
  }
  const methods = (
    <div className="chips new-methods" role="group" aria-label="新建方式">
      <button aria-pressed={!importing} onClick={() => setImporting(false)}>
        <Layers size={15} />
        空白或模板
      </button>
      <button aria-pressed={importing} onClick={() => setImporting(true)}>
        <FileJson size={15} />
        导入 JSON
      </button>
    </div>
  )
  if (importing)
    return (
      <>
        {methods}
        <ImportSkill d={d} text={json} onChange={setJson} />
      </>
    )
  return (
    <>
      {methods}
      <div className="modal-body vertical">
        <Row title="技能名称">
          <input
            data-default
            aria-label="新技能名称"
            type="text"
            maxLength={48}
            value={name}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setName(e.target.value)}
          />
        </Row>
        <Row title="技能 ID">
          <input
            aria-label="新技能 ID"
            className="mono"
            type="text"
            maxLength={48}
            value={id}
            onChange={(e) => setId(e.target.value)}
          />
        </Row>
        <Row title="起始模板">
          <Choice
            name="起始模板"
            options={[['', '空白技能'], ...skills.map((s) => [s.id, s.name] as const)]}
            value={base}
            onChange={(v) => {
              set(v)
              const src = skills.find((s) => s.id === v)
              if (src) setElement(src.element)
            }}
          />
        </Row>
        <Row title="默认元素">
          <Choice
            name="默认元素"
            value={element}
            options={ELEMENT_LABELS}
            onChange={(k) => setElement(k as Skill['element'])}
          />
        </Row>
        {template && (
          <div className="template-info">
            <img alt="" src={iconUrl(template.icon)} />
            <p>{template.description}</p>
          </div>
        )}
        <p className="note">ID 必须以小写字母开头，可用数字和下划线。模板复制后可独立编辑。</p>
      </div>
      <footer>
        <button className="secondary" onClick={d.dismiss}>
          取消
        </button>
        <button className="primary" onClick={create} disabled={!id.trim() || !name.trim()}>
          <Plus size={15} />
          创建技能
        </button>
      </footer>
    </>
  )
}
function ImportSkill({ d, text, onChange }: { d: Desk; text: string; onChange: (s: string) => void }) {
  const file = useRef<HTMLInputElement>(null)
  const [reading, setReading] = useState(false)
  const [fileError, setFileError] = useState('')
  const { list, buffLibrary, prototypes } = d
  const { result, error } = useMemo(() => {
    if (fileError || reading || !text.trim()) return { error: fileError }
    try {
      return { result: prepareSkillImport(text, { list, buffLibrary }, prototypes) }
    } catch (err) {
      return { error: issueText(err) }
    }
  }, [text, list, buffLibrary, prototypes, reading, fileError])
  async function read(source: File) {
    setReading(true)
    setFileError('')
    try {
      if (source.size > MAX_BYTES) throw new Error('技能 JSON 不应超过 2 MiB')
      const raw = new TextDecoder('utf-8', { fatal: true }).decode(await source.arrayBuffer())
      if (!raw.trim()) throw new Error('文件为空，请选择完整的技能 JSON。')
      if (file.current) onChange(raw)
    } catch (err) {
      setFileError(issueText(err))
    } finally {
      setReading(false)
    }
  }
  function submit() {
    if (result) d.addDoc(result.skill, false, result.links)
  }
  return (
    <>
      <div className="modal-body vertical skill-import">
        <div className="import-heading">
          <label htmlFor="new-skill-json">粘贴完整技能 JSON</label>
          <input
            ref={file}
            hidden
            aria-label="选择技能 JSON 文件"
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              const source = e.target.files?.[0]
              e.target.value = ''
              if (source) void read(source)
            }}
          />
          <button className="secondary" disabled={reading} onClick={() => file.current?.click()}>
            选择文件
          </button>
        </div>
        <textarea
          id="new-skill-json"
          aria-label="技能 JSON"
          aria-invalid={!!error}
          aria-describedby="skill-import-status"
          className="mono"
          autoFocus
          spellCheck={false}
          placeholder="在这里粘贴 AI 返回的完整技能，或选择 .json 文件"
          value={text}
          readOnly={reading}
          onChange={(e) => {
            setFileError('')
            onChange(e.target.value)
          }}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              if (!result?.shared.length) submit()
            }
          }}
        />
        <div id="skill-import-status" aria-live="polite">
          {error ? (
            <p className="info-msg">{error}</p>
          ) : result ? (
            <>
              <div className="template-info">
                <img alt="" src={iconUrl(result.skill.icon)} />
                <div>
                  <strong>{result.skill.name}</strong>
                  <p>{result.skill.id}</p>
                  <p>
                    {result.skill.duration} 帧 · {Object.keys(result.skill.steps).length} 个事件
                  </p>
                </div>
              </div>
              {result.copy && <p className="note">该 ID 已存在，将创建副本，原技能保留。</p>}
              {!!result.shared.length && (
                <p className="info-msg">公共 Buff {result.shared.join('、')} 与本地不同，将沿用本地定义。</p>
              )}
            </>
          ) : (
            <p className="note">{reading ? '正在读取文件…' : '每次导入一个技能。ID 重复时自动创建副本。'}</p>
          )}
        </div>
      </div>
      <footer>
        <button className="secondary" onClick={d.dismiss}>
          取消
        </button>
        <button className="primary" onClick={submit} disabled={!result}>
          <Plus size={15} />
          {result?.shared.length ? '用本地 Buff 导入' : '导入技能'}
        </button>
      </footer>
    </>
  )
}
const formats = [
  ['source', '源文件 JSON', '含事件名、演示输入与封面帧，适合 AI 或继续编辑。', FileJson],
  ['runtime', '运行时 JSON', '去除编辑信息、压缩空白，保留版本与行为数据。', FileCode2],
  ['bytes', '运行时 .bytes', 'UTF-8 JSON 经过 gzip 压缩，加载时解压一次。', FileArchive],
  ['play', '离线试玩 HTML', '保留当前技能与默认站位，打开单个文件即可操作。', Gamepad2],
  ['library', '整个技能库', '保存所有技能源文件为一个 JSON 数组。', Layers],
] as const
function ExportSkill({ d }: { d: Desk }) {
  const pagePath = document.querySelector<HTMLMetaElement>('meta[name="battlekit-player"]')?.content
  const supportsPlay = !!(globalThis.__battlePlay || pagePath)
  const [type, set] = useState<string>('source')
  const [busy, setBusy] = useState(false)
  const data = useMemo(() => stripEditorData(d.skill), [d.skill])
  const [bytes, setBytes] = useState<Blob>()
  useEffect(() => {
    if (!globalThis.CompressionStream) return
    const plain = new Blob([JSON.stringify(data)])
    new Response(plain.stream().pipeThrough(new CompressionStream('gzip')))
      .blob()
      .then(setBytes)
      .catch(d.fail)
  }, [data])
  const size = (n: number) => (n / 1024).toFixed(2) + ' KiB'
  const payload = type === 'source' ? d.skill : type === 'library' ? d.list : data
  const filename =
    type === 'library'
      ? 'battlekit.skills.json'
      : d.skill.id +
        (type === 'source'
          ? '.skill.json'
          : type === 'bytes'
            ? '.bytes'
            : type === 'play'
              ? '.play.html'
              : '.json')
  const dirty = d.jsonDraft !== null
  async function save() {
    if (dirty) return
    try {
      setBusy(true)
      if (type === 'play') {
        const res = await fetch(globalThis.__battlePlay?.() ?? pagePath!)
        if (!res.ok) throw new Error('未找到离线试玩页，请重新构建')
        download(
          filename,
          new Blob([playable(await res.text(), d.skill, d.art)], { type: 'text/html;charset=UTF-8' }),
        )
      } else if (type === 'bytes') {
        if (bytes) download(filename, bytes)
      } else jsonFile(filename, payload, type !== 'runtime')
      d.dismiss()
      d.notify('已生成 ' + filename, 'success')
    } catch (e) {
      d.fail(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="modal-body vertical">
        <div className="template-info">
          <img alt="" src={iconUrl(d.skill.icon)} />
          <div>
            <strong>{d.skill.name}</strong>
            <code>{filename}</code>
          </div>
          <span className="spacer" />
          <code>
            {type === 'play'
              ? '含资源'
              : type === 'bytes'
                ? bytes
                  ? size(bytes.size)
                  : '...'
                : size(new Blob([JSON.stringify(payload, null, type === 'runtime' ? 0 : 2) + '\n']).size)}
          </code>
        </div>
        <div className="format-options">
          {formats
            .filter(([k]) => k !== 'play' || supportsPlay)
            .map(([key, title, info, Icon]) => (
              <button
                key={key}
                disabled={key === 'bytes' && !bytes}
                aria-pressed={type === key}
                onClick={() => set(key)}
              >
                <Icon size={18} />
                <div>
                  <strong>{title}</strong>
                  <p>{info}</p>
                </div>
                {key === type && <Check size={17} />}
              </button>
            ))}
        </div>
        {dirty && <div className="code-error">请先在 JSON 面板应用或还原当前修改。</div>}
      </div>
      <footer>
        <button className="text-link" onClick={() => jsonFile('skill.schema.json', skillSchema)}>
          下载 JSON Schema
        </button>
        <span className="spacer" />
        <button className="primary" onClick={save} disabled={dirty || busy || (type === 'bytes' && !bytes)}>
          <Download size={15} />
          下载文件
        </button>
      </footer>
    </>
  )
}
function Training({ d }: { d: Desk }) {
  const [cfg, set] = useState(d.drill)
  const base = d.skill.demo
  const choice = (patch: DrillSetup) => set((c) => ({ ...c, ...patch }))
  const targets = cfg.targets ?? base?.targets ?? 3
  const distance = cfg.distance ?? base?.distance ?? 3.7
  function station(p: DrillSetup) {
    choice({ ...p, positions: undefined })
  }
  const incoming = cfg.incomingAt ?? base?.incomingAt ?? -1
  return (
    <>
      <div className="modal-body vertical">
        <section className="training-rules" aria-label="本地参考战斗">
          <div className="spread">
            <strong>本地参考战斗</strong>
            <small>仅用于预演，不写入技能</small>
          </div>
          <div className="training-policy">
            <div className="chips" role="group" aria-label="目标规则">
              <button aria-pressed={!cfg.armor} onClick={() => choice({ armor: false })}>
                普通目标
              </button>
              <button aria-pressed={!!cfg.armor} onClick={() => choice({ armor: true })}>
                霸体免控
              </button>
            </div>
            <label>
              伤害倍率
              <NumberBox
                name="伤害倍率"
                value={cfg.multiplier ?? 1}
                min={0}
                max={10}
                step={0.1}
                unit="×"
                onChange={(multiplier) => choice({ multiplier })}
              />
            </label>
          </div>
          <p className="note">
            {cfg.armor
              ? '目标免疫击退、牵引、眩晕、冰冻、定身、沉默与减速，不播放受击动作。伤害和持续扣血仍生效。'
              : '普通目标可被击退、牵引或冻结。'}
            1× 使用默认公式，倍率在目标防御前计算。
          </p>
        </section>
        <div className="chips">
          {[1, 3, 5, 20, 50].map((n) => (
            <button key={n} aria-pressed={targets === n} onClick={() => station({ targets: n })}>
              {n} 个目标
            </button>
          ))}
        </div>
        <div className="two">
          <label>
            目标数量
            <NumberBox
              name="目标数量"
              value={targets}
              min={1}
              max={50}
              onChange={(n) => station({ targets: n })}
            />
          </label>
          <label>
            起始间距
            <NumberBox
              name="起始间距"
              value={distance}
              min={0.5}
              max={12}
              step={0.1}
              unit="m"
              onChange={(n) => station({ distance: n })}
            />
          </label>
          <label>
            角色攻击
            <NumberBox
              name="角色攻击"
              value={cfg.attack ?? 100}
              min={0}
              max={100000}
              onChange={(n) => choice({ attack: n })}
            />
          </label>
          <label>
            目标防御
            <NumberBox
              name="目标防御"
              value={cfg.defense ?? 0}
              min={0}
              max={100000}
              onChange={(n) => choice({ defense: n })}
            />
          </label>
          <label>
            目标生命
            <NumberBox
              name="目标生命"
              value={cfg.targetHp ?? 1000}
              min={1}
              max={100000000}
              onChange={(n) => choice({ targetHp: n })}
            />
          </label>
          <label>
            额外模拟
            <NumberBox
              name="额外模拟"
              value={cfg.tail ?? 0}
              min={0}
              max={3600}
              unit="帧"
              onChange={(n) => choice({ tail: n })}
            />
          </label>
        </div>
        <Row title="自动输入">
          <Switch
            checked={cfg.autoInput !== false}
            label="按演示脚本自动输入"
            onChange={(v) => choice({ autoInput: v })}
          />
        </Row>
        <Row title="角色朝向">
          <Choice
            name="角色朝向"
            options={[
              ['1', '面朝右侧'],
              ['-1', '面朝左侧'],
            ]}
            value={String(cfg.face ?? 1)}
            onChange={(v) => choice({ face: Number(v) as 1 | -1 })}
          />
        </Row>
        <Row title="模拟来袭">
          <div className="inline-choose">
            <Switch
              checked={incoming >= 0}
              label="模拟来袭"
              onChange={(v) => choice({ incomingAt: v ? (base?.incomingAt ?? d.frame) : -1 })}
            />
            {incoming >= 0 && (
              <NumberBox
                name="遭受攻击帧"
                min={0}
                max={d.rehearsal.length + (cfg.tail ?? 0) - 1}
                value={incoming}
                unit="帧"
                onChange={(v) => choice({ incomingAt: v })}
              />
            )}
          </div>
        </Row>
        <Row title="强制打断" hint="在动作帧执行前中止，忽略霸体窗口，不造成伤害。">
          <div className="inline-choose">
            <Switch
              checked={cfg.interruptAt !== undefined}
              label="打断技能"
              onChange={(v) => choice({ interruptAt: v ? d.frame : undefined })}
            />
            {cfg.interruptAt !== undefined && (
              <NumberBox
                name="打断帧"
                min={0}
                max={d.rehearsal.length + (cfg.tail ?? 0) - 1}
                value={cfg.interruptAt}
                unit="帧"
                onChange={(v) => choice({ interruptAt: v })}
              />
            )}
          </div>
        </Row>
        <p className="note">
          来袭在动作后结算，受伤会中断，霸体可抵抗。强制打断在动作前执行，忽略霸体。调整数量或间距会重置站位。
        </p>
      </div>
      <footer>
        <button className="text-link" onClick={() => set({})}>
          恢复技能预设
        </button>
        <span className="spacer" />
        <button className="secondary" onClick={d.dismiss}>
          取消
        </button>
        <button
          className="primary"
          onClick={() => {
            d.setOptions(cfg)
            d.dismiss()
          }}
        >
          应用参数
        </button>
      </footer>
    </>
  )
}
// Share the visible calibration table with both clipboard formats.
const impactLevels = [
  ['轻碰、后坐', '0.08～0.14', '5～7', '0', '省略或 1'],
  ['普通实击', '0.16～0.26', '8～11', '0～0.015', '2～3'],
  ['重砸、反击', '0.30～0.42', '11～16', '0.015～0.03', '4～5'],
]
declare const __BK_CRAFT_BRIEF__: string
// Hosts can bundle the editor directly, without BattleKit's build-time defines.
const craftBrief = typeof __BK_CRAFT_BRIEF__ === 'string' ? __BK_CRAFT_BRIEF__ : ''
const impactGuide = [
  ['默认经验包', craftBrief || '按本次玩法和操作目标安排节奏。'],
  [
    '自定义风格',
    '本次需求和明确保留的行为优先。提供自定义经验包时按指定范围替换默认建议，整包替换时不套用默认风格。经验只指导设计，协议和输出格式照常遵守。不要把经验包写进技能字段。',
  ],
  [
    '节奏',
    '先确定玩家需要确认什么，再安排动作、判定与收势。重音可放在起势、转折或收尾，持续段也可保持平稳。只调表现时保留原有 HitStop、判定、输入和取消时序。',
  ],
  [
    '震屏 CameraShake',
    '轻碰可省略。横斩可试 axis="horizontal"，下砸试 vertical，爆发试 both。推近 0.01 即 1%。开火后坐可跟发射步骤 .start，实伤主震跟伤害步骤 .applied。两者落在同一拍时可先试一个主震，跨步骤的 minGap 无法去重。网页每帧取最强震动。',
  ],
  [
    '分支与结果',
    '输入被接受、通过 BeginStage 和实际命中分别判断。依赖上一段结果时，等判定完成再检查条件。各阶段的反馈跟随自身结果，分别核对条件成立和不成立的情况。',
  ],
  [
    '残影与分身',
    '只留姿态用 PlayCue 的 afterimage。能独立攻击的分身需宿主支持，分开核对本体和分身的动作、命中与回收，避免重复扣血或震屏。',
  ],
  [
    '黑幕 SceneDim',
    '只压暗背景。普通攻击、连发和持续回复通常省略。大招起势、蓄满 .accept 或格挡 .block 时按需聚焦。转折用 opacity 0.24～0.45、ticks 14～24，重招用 0.50～0.70、24～36 帧。fadeIn 2～6、fadeOut 8～12 帧计入总长，合计不超过 ticks。随动作取消设 bindCast:true。',
  ],
  [
    '顿帧 HitStop',
    '只暂停施法者动作，世界、镜头与受击者继续。接触即停监听判定步骤 .hit，扣血才停监听伤害步骤 .applied。脱手弹体、跳伤、治疗通常省略此步骤，禁止 ticks:0。仅定姿用 Pose.accentAt 对齐片段内发力帧，再设 poseHold。',
  ],
  [
    '多段与多人',
    '火花可逐目标播放，连发可突出开火、换段或主落点。CameraShake、SceneDim、PlaySound 的 minGap 按世界帧限制一次施放内同一步骤的重复触发。若震动反复重叠，可试让间隔覆盖时长。HitStop 没有 minGap。独立短音填 soundId 和 gain，若配套音重复可关闭 PlayCue.sound。持续回复可监听回复步骤 .applied 并加 positiveOnly:true 过滤满血。',
  ],
  [
    '对照验收',
    '遮住数字检查动作方向，静音检查预警。分别看落空、接触零伤、实伤、多人、打断与取消。用原速判断整体节奏，逐帧核对触发点和恢复操作的时机。',
  ],
]
function aiText(d: Desk, format: string) {
  return [
    '请基于 BattleKit v1 修改下方技能。不加注释、Markdown 或脚本。保持未涉及的字段、稳定的 ID 和关联关系。',
    format === 'patch'
      ? '只返回 JSON Patch 数组，支持 test、add、replace、remove，最多 256 项。路径从末尾「当前技能」根开始，最多 10 层。先 test 将要替换或删除的原值，新增字段用 add，缺少父对象先创建。首项为 ' +
        JSON.stringify({ op: 'test', path: '/id', value: d.skill.id })
      : '仅输出一份完整的 JSON 技能对象。',
    '需求　' + (d.aiBrief.trim() || '根据下方标记和现有技能调整时机，保留未明确指定的数值。'),
    '60 Hz，从 0 计帧。动作区间 [start,endExclusive) 不含末端，endExclusive ≤ duration。HitStop 暂停动作，世界帧、弹体和状态继续。距离为米，顶视 X 向右、Z 向下。',
    'steps 是以步骤 ID 为键的对象，最多 ' +
      MAX_STEPS +
      ' 步。技能、步骤、状态和列表 ID 匹配 ' +
      ID_PATTERN +
      '，避开 constructor、prototype。duration 为 1～' +
      MAX_DURATION +
      ' 个动作帧。',
    '角色步骤含 op，可选 label、order、disabled、when。区间同时填 start 和 endExclusive。标有 start | on 的命令二选一，选 start 时才可加 repeat、every，多次必填间隔。on 监听信号，不能循环。when 在执行时检查条件，不会等待信号。',
    'HitWindow、AreaQuery 等接触后发 <步骤ID>.hit。例如判定步骤叫 cut，伤害步骤 strike 用 HitEvent 监听 cut.hit，target="hit"。接触特效监听 cut.hit，实际扣血后挂状态监听 strike.applied。另有 strike.blocked、strike.kill。Heal 发送回复请求。攻防、生命和训练倍率由宿主提供。',
    '选人用 FindTarget 写 list，side 选阵营，sort 排序，maxTargets 限人数。例如步骤 pick 发 pick.found、pick.each 或 pick.empty，选中不计命中。TargetOperation 读同名列表，前 maxTargets 人走 each，其余走 rest，空名单走 empty。日志 targets 保留完整有效名单。consumeTargets=true 可逐次取走前几人。Teleport 可用 anchor="hit" 追到所选目标，再用 anchor="point" 返回。',
    '投射物 ID 为 1～96 位资源名，区分大小写，允许中英文、数字和下划线，非首位还可用 . - / : @ 和空格。JSON Patch 中路径段里的 / 要写成 ~1。SpawnProjectile 的原点 anchor、起射方向 aim 和落点 endAnchor 分开计算。aim 默认 facing，nearest 从起点瞄准最近敌人，event 瞄准事件目标且无目标时跳过。forward 随面向镜像，offsetZ 为世界纵深，offsetY 为高度。斜落用 motion="fall"，先决定锁定地点还是追踪目标。需要预警时先用 CapturePoint 记录位置，发射和落点共用 point。爆炸监听弹体 expire，使用 anchor="hit"。',
    'AddCancelPoint 分别开放移动和接招。续按用 InputWindow 的 mode="press"。BeginStage 必填 start，按需用 when 检查输入是否已接受。同帧的定时步骤先判段入口，条件不满足立即收招，进入后重置取消权限。其余同批步骤按 order 再按 ID 升序。ArmorWindow 可抗普通受击打断，仍会扣血。',
    'EndProjectile.launcher 填发射步骤 ID，可在弹体当前位置提前触发该步的 expire，适合二按引爆和单次陷阱。未找到存活弹体则只发 empty。',
    '投射物 onCancel 和 onInterrupt 分别决定主动取消与被打断后的去留。contact=false 跳过接触判定。PlayCue.bindCast 让特效随施法终止。落点预警可在发射后用 anchor="object"、object="shot:发射步骤ID"、bindLanding=true 绑定该枚弹体。查特效起始位置看 cue 日志的 cueX、cueZ。',
    '新稿打击感建议（60 Hz，震屏与近战顿帧按需分别选择）',
    ...impactLevels.map(
      ([name, strength, ticks, punch, stop]) =>
        name +
        '　CameraShake strength ' +
        strength +
        '，ticks ' +
        ticks +
        '，punch ' +
        punch +
        '。近战 HitStop ' +
        stop +
        ' 帧。',
    ),
    ...impactGuide.map(([title, body]) => title + '　' + body),
    '投射物库 ID 可直接写入 SpawnProjectile.projectile，导出自动补齐所需定义。已有技能内定义优先。库中独立定义 ' +
      JSON.stringify(d.prototypes),
    '波环用 motion="wave"，waveMode 可为 return、out、in。waveStart 和 waveEnd 是近远半径，radius 是带宽的一半。turnFrame 为扩散帧数，0 表示对半分。followCenter 控制中心跟随。每目标往返各命中一次。HitEvent.edgePower 和 AddBuff.nearMoveScale 可按距离改变威力和减速。',
    '独立弹体时间轴写在 projectiles.<资源ID>.timeline，帧点用 start，重复时填 every 和 repeat。每枚弹体首次飞行是 F0，最后一次必须小于 lifetime，多次时 every 必填。最多 32 个时间点，每个最多重复 64 次。ID 避开 start、hit、expire、pulse。用 on="<发射步骤ID>.<帧点ID>" 监听，anchor="hit" 取此时的弹体位置。落地用 .expire，碰撞用 .hit。旧版 interval 与 .pulse 仍支持，避免重复派发。',
    '资源字段 cue、tickCue、appearance、pose、icon 可直接填字符串 ID。特效库中已导入以下 ID，图片在独立资源包里。不要把图像或链接写进技能。' +
      JSON.stringify(
        d.art.sprites.map(({ id, cols, rows, frames, fps }) => ({ id, cols, rows, frames, fps })),
      ),
    '当前技能已展开引用。buffs 已有的 ID 直接使用，勿再写入 buffRefs。新增公共状态才用 buffRefs 引用。scope 为 caster 或 target 仍属公共，改定义会影响其他引用者。仅调本次公共跳伤用 AddBuff.factor。公共状态只允许监听 buff.<id>.applied，私有状态另支持 full、tick、expire、remove。kind="shield" 的 value 填每层吸收点数。',
    'AddBuff 入区即挂可监听范围步骤 .hit，实际扣血才挂用命中事件 .applied。按帧给自己用 start 和 target="self"。when 可用已发生的信号、self:名称、target:名称、var:名称>=2。按 !、&&、|| 的优先级判断，可用括号分组，例如 target:burn && (!self:slow || var:combo>=2)。moveRate、dealtRate、takenRate、healRate 分别是移速、伤害、承伤、受治疗的每层增量，-0.2 表示降低 20%。',
    'job 决定演示角色和武器。swordsman 长剑、assassin 双刃、archer 长弓、mage 法杖。通用动作省略 job。远程发射时按动作选择 bow、dagger、staff 等挂点。',
    'ActionSpeed 在动作帧区间 [start,endExclusive) 内调整施法者的动作倍率 rate（0.1～4）。位移、输入持续帧、判定和取消点一起变速。蓄力要按动作帧累计，按下与松开按世界帧缓存。独立弹体、冷却、状态和 HitStop 仍按世界帧推进。',
    '用 ultimate=true 标记职业奥义，标识仅影响显示。需要按住再释放的技能用 castMode="charge" 标记蓄力，按住期间持续生效的用 castMode="channel"。该字段只控制演武场提示，实际行为用 InputWindow 和 Transition 等步骤编排。',
    '用角色 EmitSignal.hudText 显示本次施法真实触发的分支，最多 12 字。EndProjectile.launcher 填发射步骤 ID，提前结束最后一枚存活弹体并同步触发原发射步骤的 expire。TargetOperation.consumeTargets 可在本次施法逐次取走名单中的目标。',
    '两点连线用 shape="segment" 和 endPoint 指向 CapturePoint 保存的终点，radius 为半宽。PlayCue 可共用 endPoint。Teleport 可从 hit 或 point 定位，Knockback 指定 point 时负值向记录点牵引。',
    'actionType 默认 skill，basic 为普攻，dodge 为闪避。沉默允许普攻与闪避，定身限制移动与闪避，眩晕打断，冰冻暂停。中毒用 poison 元素。',
    '公共 Buff 库（仅供查阅，补丁只改当前技能） ' + JSON.stringify(d.buffLibrary),
    '当前技能校验允许的信号（实际触发取决于配置和分支） ' + signals(d.skill).join(' '),
    '字段表中 * 表示必填。element 缺省时私有状态和角色命令通常继承技能，公共状态为 physical，弹体内命令优先继承弹体元素。图标可用 ' +
      skills.map((s) => s.icon).join(' / '),
    ...editorCommands().map(describeCommand),
    'buffs　' + describeFields(BUFF_FIELDS),
    'projectiles　' + describeFields(PROJECTILE_FIELDS),
    '独立投射物设置 motion="actions"、startAction 和 actions。每个 actions.<ID> 有 name、duration、steps，可选 next、onHit、onLost、onArrive，分别在到期、命中、失锁、抵达后下一帧进入指定动作，省略结束。每段从 F0 开始，整枚由 lifetime 截止。MoveProjectile.contact 默认关闭。动作内已有 HitEvent 时不要在技能里重复扣血。下列弹体命令的 on 只填一个局部事件名。',
    ...projectileCommandInfo().map(
      (cmd) => '动作内 ' + cmd.op + ' ' + cmd.timing + ' ' + cmd.hint + ' ' + describeFields(cmd.fields),
    ),
    '蓄力用 InputWindow 的 input="attack"、mode="hold"、holdTicks=所需帧数。蓄满发 .accept，窗口自然结束仍未蓄满发 .miss。反击监听 GuardWindow 的 .block，目标为攻击者。AreaQuery.onlyEventTarget 可只检查该目标。技能效果写 description，内部规则写 design。',
    'demo 按相对起手的世界帧计。预览定位 frame 和来袭 incomingAt 均须 ≥ 0 且 < duration。distance、targets 为站位。连段或蓄力请给 demo.inputs，每项含 key、start、endExclusive，满足 0 ≤ start < endExclusive ≤ duration。key 可用 ' +
      INPUTS.join('|') +
      '，新稿用 attack 表示技能键。试玩需手动操作。',
    '标记基于 60 Hz，time 为原视频秒数，frame 为相对起手的世界帧。不可从图像确认的伤害、判定范围保留原值。',
    JSON.stringify(d.marks),
    '当前技能',
    JSON.stringify(d.skill, null, 2),
  ].join('\n')
}
function Assistant({ d }: { d: Desk }) {
  const area = useRef<HTMLTextAreaElement>(null)
  const [format, setFormat] = useState('patch')
  const text = aiText(d, format)
  return (
    <>
      <div className="modal-body vertical">
        <p className="note">
          输入需求，点「复制给 AI」。修改当前技能时，点「打开 JSON 面板」，全选替换，核对差异后应用并保存。
          新增一招时，选「返回完整技能」，把结果粘到「新建技能 → 导入 JSON」。切换技能后请重新复制上下文。
        </p>
        <details className="impact-guide">
          <summary>打击感制作指引 · 震屏、黑幕、顿帧（已包含在提示词中）</summary>
          <table>
            <caption>60 Hz 新稿参考 · 各项按需选用</caption>
            <thead>
              <tr>
                <th>场合</th>
                <th>震屏强度</th>
                <th>震屏帧数</th>
                <th>推近比例</th>
                <th>近战顿帧</th>
              </tr>
            </thead>
            <tbody>
              {impactLevels.map(([name, ...values]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  {values.map((value, index) => (
                    <td key={index}>{value}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {impactGuide.map(([title, body]) => (
            <p className="note" key={title}>
              <b>{title}</b>　{body}
            </p>
          ))}
        </details>
        <details className="ai-skills">
          <summary>在项目中使用 AI Skill</summary>
          <p className="note">
            用支持项目 Skill 的 AI 编程工具打开 BattleKit 根目录，输入以下示例并替换需求。
          </p>
          <code>$battlekit-design 按我的操作目标调整节奏，保留判定，验证正常和失败分支</code>
          <code>$battlekit-extend 核对宿主需要补充的规则和验证方法</code>
          <small>说明文件在 .agents/skills/battlekit-design 和 .agents/skills/battlekit-extend 目录。</small>
        </details>
        <div className="chips">
          <button onClick={() => setFormat('patch')} aria-pressed={format === 'patch'}>
            只返回修改补丁
          </button>
          <button onClick={() => setFormat('full')} aria-pressed={format === 'full'}>
            返回完整技能
          </button>
        </div>
        <textarea
          data-default
          aria-label="技能修改描述"
          className="brief-input"
          placeholder="写明玩家操作、目标和要保留的规则。也可贴入自定义经验包，说明替换全部风格或只覆盖某一项。"
          value={d.aiBrief}
          maxLength={6000}
          onChange={(e) => d.setAiBrief(e.target.value)}
        />
        <div className="spread">
          <strong>
            {d.skill.name} · {Object.keys(d.skill.steps).length} 个事件 · {d.marks.length} 个标记
          </strong>
          <span className="muted">{text.length} 字符</span>
        </div>
        <textarea aria-label="AI 上下文预览" className="brief-result mono" readOnly value={text} ref={area} />
        <p className="note">
          {d.jsonDraft !== null
            ? '还有未应用的 JSON 草稿。这里使用上次已应用的技能，请先应用或还原草稿。'
            : '在本地生成，含当前技能、公共库、资源 ID 和视频标记，不含视频画面和图片数据。交给外部工具前请核对可分享范围。'}
        </p>
      </div>
      <footer>
        <button
          className="text-link"
          onClick={() => {
            d.dismiss()
            d.setTab('code')
          }}
        >
          打开 JSON 面板
        </button>
        <span className="spacer" />
        <button
          className="secondary"
          onClick={() =>
            download(d.skill.id + '.prompt.txt', new Blob([text], { type: 'text/plain;charset=UTF-8' }))
          }
        >
          <Download size={14} />
          保存
        </button>
        <button
          className="primary"
          onClick={async () => {
            if (await copyText(text)) d.notify('已复制 AI 上下文', 'success')
            else {
              area.current?.focus()
              area.current?.select()
              d.notify('请按 Ctrl+C 复制内容')
            }
          }}
        >
          <Copy size={14} />
          复制给 AI
        </button>
      </footer>
    </>
  )
}
function Help({ d }: { d: Desk }) {
  return (
    <>
      <div className="modal-body vertical">
        <div className="guide">
          <strong>从「焰影突斩」开始</strong>
          <p>
            已有完整技能 JSON 时，点技能库「新建技能 → 导入 JSON」，粘贴或选择文件。导入后按 R
            从头预览，点「保存」写入本地。
          </p>
          <p>拖动时间轴标尺逐帧查看。选择扇形斩击，调整半径或拖动地面控制点，看看第二个敌人何时进入范围。</p>
          <p>
            在时间轴拖动「命中停顿」或「斩中」的右端改持续帧数。紫色斜纹表示动作停顿，世界帧继续推进。点「斩中」再点「试震」，可在当前画面单独看震屏。
          </p>
          <p>
            链形标记跟随触发源，W17 表示预演的世界帧
            17。虚线表示本次没有执行或未完成预演。点「查找事件」可以按名称、ID、命令或触发源筛选。
          </p>
          <p>
            按 T 切换 XZ 顶视图。向右是 +X，向下是
            +Z。拖动空白平移，滚轮缩放，双击空白复位。点击「碰撞范围」旁的箭头，可分别开关攻击范围、角色受击圈、投射物和本帧命中标记。紫色虚线是参考范围，点击参考帧可定位。
          </p>
          <p>
            在时间轴选「斩击伤害」修改攻击倍率。「触发逻辑」按来源汇总关联事件。宿主收到事件后决定是否生效。「训练参数」可在本地参考战斗中调整攻击、防御、生命、霸体和倍率，在「战斗日志」查看命中、扣血与免控结果。
          </p>
          <p>
            选中来源步骤，在「关联事件」里选择触发点并添加命令，编辑器自动写入监听事件。「闪电风暴」的雷云可以独立计时。选「放出雷云」，展开「落雷索敌」改首帧、间隔和次数。
          </p>
          <p>
            点击「试玩」带入当前技能。用技能名旁的「施放」试招，或点「键位」装备并保存。Tab
            或点图标选择技能，按图标上的键直接施放，接段再按同一键，蓄力长按。点左上角的职业名切换技能栏。
            默认 WASD 移动，J 普攻（长按连击），K 闪避，L 反击，G 演示连招，I 切换对手，H
            在木桩模式模拟受击，R 复位。
          </p>
          <p>
            动作时间轴包含开始帧，不包含结束帧。世界帧 W 每秒推进 60 次。「动作变速」调整动作帧 F
            的推进速度，例如 2× 会逐一执行经过的两帧。命中停顿期间世界时间和状态周期继续。
          </p>
        </div>
        <div className="shortcuts">
          {[
            ['空格', '播放 / 暂停'],
            ['R', '从头播放'],
            ['←  →', '前后 1 帧'],
            ['Shift + ← →', '前后 5 帧'],
            ['N', '添加事件'],
            ['Delete', '删除选择'],
            ['Ctrl+C / V', '复制 / 粘贴'],
            ['Ctrl+Z / Y', '撤销 / 重做'],
            ['B / G', '判定 / 网格'],
            ['T', '游戏 / 顶视 XZ'],
            ['F', '专注预览'],
            ['Ctrl+S', '保存至本地'],
            ['Ctrl+Enter', '应用 JSON'],
          ].map(([k, v]) => (
            <div key={k}>
              <span>{v}</span>
              <kbd>{k}</kbd>
            </div>
          ))}
        </div>
      </div>
      <footer>
        <span className="note">修改内置参数会创建副本。点击保存后写入当前浏览器，跨设备请使用导出。</span>
        <span className="spacer" />
        <button className="primary" onClick={d.dismiss}>
          知道了
        </button>
      </footer>
    </>
  )
}
