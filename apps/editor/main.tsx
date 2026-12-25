import { useEffect, useRef, useState, type PointerEvent as Pointer } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Check,
  ChevronDown,
  BookOpenText,
  CheckCircle2,
  CircleAlert,
  CircleHelp,
  Copy,
  Download,
  Ellipsis,
  Gamepad2,
  HardDrive,
  Layers,
  ListFilter,
  PanelLeft,
  PanelRight,
  Plus,
  Redo2,
  RefreshCw,
  Save,
  Images,
  Orbit,
  Search,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react'
import { JOBS, JOB_NAMES, type Skill } from '../../packages/schema/model'
import { lessons } from './lessons'
import { hasFollowPress } from '../skill-input'
import { CATALOG, ELEMENT_COLORS, ELEMENT_LABELS } from '../../packages/schema/catalog'
import { asset } from '../../packages/renderer/assets'
import { iconUrl } from '../../packages/renderer/sprites'
import { buildVersion, reloadProgram } from '../reload'
import { Dialogs } from './dialogs'
import { type Desk, useDesk } from './useDesk'
import { Stage } from './stage'
import { Inspector } from './inspector'
import { Workbench } from './workbench'
import { clamp, isBuiltin, skillSearchName } from './doc'
import { Tool } from './widgets'
import './studio.css'
import './panels.css'
import './view.css'
import './buffs.css'
import './resources.css'
import './catalog.css'

function Header({ d }: { d: Desk }) {
  const file = useRef<HTMLInputElement>(null)
  return (
    <header className="topbar">
      <div className="brand" title={buildVersion}>
        <img alt="" src={asset('logo.svg')} />
        <strong>
          Battle<span>Kit</span>
        </strong>
        <i className="divider" />
        <em>{buildVersion}</em>
      </div>
      <div className="group nav-drawers">
        <Tool
          label="打开技能库"
          icon={PanelLeft}
          onClick={() => d.setOverlay('library')}
          className="nav-lib"
        />
        <Tool
          label="打开属性面板"
          icon={PanelRight}
          onClick={() => d.setOverlay('inspector')}
          className="nav-props"
        />
      </div>
      <div className="group history">
        <Tool label="撤销 (Ctrl+Z)" icon={Undo2} disabled={!d.canUndo} onClick={() => d.history(true)} />
        <Tool label="重做 (Ctrl+Y)" icon={Redo2} disabled={!d.canRedo} onClick={() => d.history(false)} />
      </div>
      <div className="save-status" aria-live="polite">
        {d.locked ? (
          <span className="warning" title="原草稿无法读取，写入已暂停，请导出技能库">
            <CircleAlert size={14} /> <span>保存已暂停</span>
          </span>
        ) : d.persisted ? (
          <span className="save-success" title="已保存至本地">
            <CheckCircle2 size={15} />
            <span>已保存至本地</span>
          </span>
        ) : d.builtin && !d.dirty ? (
          <span className="builtin-hint" title="修改技能参数后自动生成自定义副本">
            内置示例
          </span>
        ) : (
          <button
            type="button"
            className="header-btn save-skill"
            aria-label="保存"
            title={d.jsonDraft === null ? '保存至本地 (Ctrl+S)' : '应用 JSON 并保存至本地 (Ctrl+S)'}
            onClick={d.save}
          >
            <Save size={15} />
            <span>保存</span>
          </button>
        )}
      </div>
      <span className="spacer" />
      <button
        className="header-btn refresh"
        type="button"
        aria-label="清缓存并刷新"
        title={
          (location.protocol === 'file:' ? '重新读取当前 HTML 文件' : '清理程序缓存并重新加载') +
          '，保留已保存的草稿和特效。当前 ' +
          buildVersion
        }
        onClick={() => {
          if (d.artBusy) return d.notify('正在保存或加载特效，请稍后刷新')
          d.leave(() => {
            setTimeout(() => void reloadProgram().catch(d.fail), 0)
          })
        }}
      >
        <RefreshCw size={15} />
        <span>刷新</span>
      </button>
      <Tool
        label="使用指南与快捷键 (/)"
        icon={CircleHelp}
        size={17}
        onClick={() => d.open({ kind: 'help' })}
      />
      <i className="divider" />
      <input
        ref={file}
        hidden
        type="file"
        accept=".json,.bytes,.gz"
        multiple
        aria-label="选择技能文件"
        onChange={(e) => {
          void d.importFiles(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
      <div className="group main-actions">
        <button
          type="button"
          className="header-btn art-launch"
          aria-label="特效库"
          title="特效库 · 浏览、预览与管理图片"
          onClick={() => d.open({ kind: 'art' })}
        >
          <Images size={16} />
          <span>特效库</span>
        </button>
        <button
          className="header-btn shot-launch"
          aria-label="投射物库"
          title="投射物库 · 查看全部定义和发射事件"
          onClick={() => d.open({ kind: 'projectiles' })}
        >
          <Orbit size={16} />
          <span>投射物库</span>
        </button>
        <button
          className="header-btn buff-launch"
          aria-label="公共 Buff 库"
          title="公共 Buff 库与连招验证"
          onClick={() => d.openBuffs()}
        >
          <BookOpenText size={16} />
          <span>公共 Buff 库</span>
        </button>
        <button
          className="header-btn"
          onClick={() => file.current?.click()}
          aria-label="导入"
          title="导入 JSON 或 .bytes"
        >
          <Upload size={15} />
          <span>导入</span>
        </button>
        <button
          className="secondary"
          aria-label="导出"
          title="导出技能文件"
          onClick={() => d.open({ kind: 'export' })}
        >
          <Download size={15} />
          <span>导出</span>
        </button>
        <button className="primary" aria-label="试玩" title="在独立演武场试玩当前技能" onClick={d.tryGame}>
          <Gamepad2 size={17} />
          <span>试玩</span>
        </button>
      </div>
    </header>
  )
}
function Library({ d }: { d: Desk }) {
  const [query, setQuery] = useState('')
  const [filter, set] = useState('')
  const [menu, show] = useState<{ id: string; top: number; left: number }>()
  const [filters, open] = useState(false)
  const [folded, fold] = useState<string[]>([])
  const popup = useRef<HTMLDivElement>(null),
    sort = useRef<HTMLDivElement>(null)
  const current = d.list.find((k) => k.id === menu?.id)
  const group = (doc: Skill) => (doc.job ? JOB_NAMES[doc.job] : doc.category || '通用')
  const needle = query.toLowerCase().trim()
  const filtered = d.list.filter(
    (doc) =>
      (!needle ||
        [
          skillSearchName(doc),
          doc.id,
          doc.category,
          doc.description,
          doc.design,
          isBuiltin(doc.id) ? lessons[doc.id]?.topic : '',
          doc.job,
          doc.ultimate ? '奥义 大招 终结技' : '',
          hasFollowPress(doc) ? '连段 连招 再按' : '',
          doc.castMode === 'charge' ? '蓄力' : doc.castMode === 'channel' ? '持续施法 引导' : '',
          group(doc),
          ...Object.values(doc.steps).flatMap((step) => [
            step.op,
            CATALOG[step.op]?.name,
            step.label,
            step.pose,
            step.cue,
            step.buff,
            step.projectile,
          ]),
          ...Object.values(doc.buffs ?? {}).map((b) => b.name),
          ...Object.values(doc.projectiles ?? {}).map((p) => p.name),
        ]
          .join(' ')
          .toLowerCase()
          .includes(needle)) &&
      (!filter || doc.element === filter),
  )
  const [collapsed, setCollapsed] = useState(false)
  const libraryList = useRef<HTMLDivElement>(null)
  const previousId = useRef('')
  const filtering = !!query.trim() || !!filter
  const expanded = !collapsed || filtering
  const custom = filtered.filter((doc) => !isBuiltin(doc.id)).reverse()
  const examples = filtered.filter((doc) => isBuiltin(doc.id))
  const groups = new Map<string, Skill[]>(JOBS.map((job) => [JOB_NAMES[job], []]))
  for (const doc of examples) {
    const key = group(doc)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(doc)
  }
  // Reveal the new copy after committing the field. Leave existing search & fold
  // state alone when the selected row already matches the current filter.
  useEffect(() => {
    if (previousId.current === d.skill.id) return
    previousId.current = d.skill.id
    if (!filtered.includes(d.skill)) {
      setQuery('')
      set('')
    }
    if (d.builtin && !filtering) {
      setCollapsed(false)
      if (folded.includes(group(d.skill))) fold((prev) => prev.filter((s) => s !== group(d.skill)))
    }
    const panel = libraryList.current
    const handle = requestAnimationFrame(() => {
      const active = panel?.querySelector<HTMLElement>('.skill.selected')
      if (active && !panel?.matches(':active')) active.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(handle)
  }, [d.skill.id])
  useEffect(() => {
    if (!menu && !filters) return
    function close(e: Event) {
      if (!popup.current?.contains(e.target as Node)) show(undefined)
      if (!sort.current?.contains(e.target as Node)) open(false)
    }
    document.addEventListener('pointerdown', close)
    document.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('pointerdown', close)
      document.removeEventListener('scroll', close, true)
    }
  }, [menu, filters])
  function option(doc: Skill, e: React.MouseEvent) {
    e.stopPropagation()
    const b = e.currentTarget.getBoundingClientRect()
    show({ id: doc.id, left: b.left - 96, top: Math.min(window.innerHeight - 150, b.bottom + 5) })
  }
  const add = d.beginNew
  function row(doc: Skill, variant = false) {
    return (
      <div
        key={doc.id}
        className={'skill' + (d.skill === doc ? ' selected' : '') + (variant ? ' variant' : '')}
      >
        <button
          className="skill-main"
          title={doc.description || doc.id}
          aria-label={doc.name}
          aria-pressed={d.skill === doc}
          onClick={() => d.changeSkill(doc.id)}
        >
          {variant ? (
            <span className="variant-tag">变体</span>
          ) : (
            <span className="library-icon">
              <img src={iconUrl(doc.icon)} alt="" draggable="false" />
              {hasFollowPress(doc) && <b title="按提示再按同一技能键接段">连</b>}
            </span>
          )}
          <div>
            <strong>
              {doc.name}
              {d.skill === doc && d.dirty && !isBuiltin(doc.id) && (
                <span className="unsaved-dot" title="未保存">
                  {' '}
                  •
                </span>
              )}
            </strong>
            <small>
              <span>{ELEMENT_LABELS.find((l) => l[0] === doc.element)?.[1]}</span>
              <i /> {doc.duration} 帧{doc.ultimate && <span className="ultimate-tag">奥义</span>}
            </small>
          </div>
        </button>
        <button className="more" aria-label={doc.name + ' 更多操作'} onClick={(e) => option(doc, e)}>
          <Ellipsis size={16} />
        </button>
      </div>
    )
  }
  return (
    <aside className={'left-column pane ' + (d.overlay === 'library' ? 'drawer' : '')}>
      <div className="library-heading">
        <h2>
          <Layers size={16} />
          技能库 <small>{d.list.length}</small>
        </h2>
        <span className="spacer" />
        <Tool label="新建技能" icon={Plus} className="add-skill" size={17} onClick={add} />
        <Tool label="关闭技能库" icon={X} className="only-drawer" onClick={() => d.setOverlay(null)} />
      </div>
      <div className="library-search">
        <div className="input-icon">
          <Search size={14} />
          <input
            type="search"
            aria-label="搜索技能"
            placeholder="搜索技能、职业或模块"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div ref={sort} className="filter-button">
          <Tool
            label="按元素筛选"
            icon={ListFilter}
            active={!!filter || filters}
            onClick={() => open(!filters)}
          />
          {filters && (
            <div className="pop">
              {([['', '全部元素'], ...ELEMENT_LABELS] as readonly (readonly string[])[]).map(([k, name]) => (
                <button
                  key={k}
                  onClick={() => {
                    set(k)
                    open(false)
                  }}
                >
                  <i style={{ background: ELEMENT_COLORS[k] ?? '#99a1ae' }} />
                  {name}
                  {k === filter && <Check size={14} />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <div ref={libraryList} className="library-list custom-scroll">
        {!!examples.length && (
          <section className="builtin-library">
            <button
              className="group-toggle builtin-toggle"
              aria-label="内置示例"
              aria-expanded={expanded}
              disabled={filtering}
              onClick={() => setCollapsed(!collapsed)}
            >
              <ChevronDown size={15} />
              <span>内置示例</span>
              <small>{examples.length}</small>
            </button>
            {expanded &&
              [...groups].map(([category, docs]) => {
                if (!docs.length) return null
                const closed = folded.includes(category) && !filtering
                const variants = docs.filter(
                  (x) => x.variantOf && docs.some((t) => !t.variantOf && t.id === x.variantOf),
                )
                const ordered = docs
                  .filter((s) => !variants.includes(s))
                  .flatMap((s) => [s, ...variants.filter((v) => v.variantOf === s.id)])
                return (
                  <section className="skill-family" key={category}>
                    <button
                      className="group-toggle category-toggle"
                      disabled={filtering}
                      aria-expanded={!closed}
                      onClick={() =>
                        fold(closed ? folded.filter((s) => s !== category) : [...folded, category])
                      }
                    >
                      <ChevronDown size={13} />
                      <span>{category}</span>
                      <small>{docs.length}</small>
                    </button>
                    {!closed && ordered.map((doc) => row(doc, variants.includes(doc)))}
                  </section>
                )
              })}
          </section>
        )}
        {(!!custom.length || !filtering) && (
          <section className="custom-library">
            <h3 className="group-toggle">
              <span>自定义技能</span>
              <small>{custom.length}</small>
            </h3>
            {custom.map((doc) => row(doc))}
            {!custom.length && <p>新建技能或修改内置参数，副本会出现在这里。</p>}
          </section>
        )}
        {!filtered.length && (
          <div className="empty">
            <Search size={20} />
            <p>没有匹配的技能</p>
            <button
              className="text-link"
              onClick={() => {
                setQuery('')
                set('')
              }}
            >
              清空筛选
            </button>
          </div>
        )}
      </div>
      <div className="new-skill">
        <button className="secondary" onClick={add}>
          <Plus size={15} />
          新建技能
        </button>
      </div>
      {menu && current && (
        <div
          ref={popup}
          className="pop skill-menu"
          style={{ top: menu.top, left: menu.left }}
          onClick={() => show(undefined)}
        >
          <button onClick={() => d.copyDoc(current)}>
            <Copy size={14} />
            复制技能
          </button>
          {!isBuiltin(current.id) && (
            <button className="destructive" onClick={() => d.removeDoc(current)}>
              <Trash2 size={14} />
              删除技能
            </button>
          )}
        </div>
      )}
    </aside>
  )
}
function Editor() {
  const d = useDesk()
  const [split, setSplit] = useState(0)
  const main = useRef<HTMLDivElement>(null)
  function resize(e: Pointer<HTMLDivElement>) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const area = main.current!.getBoundingClientRect()
    setSplit(clamp(area.bottom - e.clientY, 135, area.height - 213))
  }
  const err = d.world.stats.warnings || d.issues.length
  return (
    <div
      className={'app' + (d.focus ? ' focus' : '')}
      onChange={(e) => {
        const el = e.target
        if (
          el instanceof HTMLElement &&
          el.matches('input[role=spinbutton], .text-box:not([type=search])') &&
          el.closest('.right-column,.modal-buffs')
        )
          d.setTyping(true)
      }}
      onBlur={() => d.setTyping(false)}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault()
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return
        e.preventDefault()
        if (!d.dialog) void d.importFiles(Array.from(e.dataTransfer.files))
      }}
    >
      <Header d={d} />
      <div className="workspace">
        {d.overlay && <div className="drawer-mask" onClick={() => d.setOverlay(null)} />}
        <Library d={d} />
        <main
          className="center"
          ref={main}
          style={split && !d.focus ? ({ '--panel': split + 'px' } as React.CSSProperties) : undefined}
        >
          <Stage d={d} />
          <div
            className="split"
            role="separator"
            aria-label="调整预览与时间轴高度"
            aria-orientation="horizontal"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              e.preventDefault()
            }}
            onPointerMove={resize}
            onDoubleClick={() => setSplit(0)}
          />
          <Workbench d={d} />
        </main>
        <Inspector d={d} />
      </div>
      <footer className="status">
        <button
          className={err ? 'warning' : 'good'}
          onClick={() => d.setTab(d.issues.length ? 'code' : 'log')}
          title={d.issues.map((i) => i.path + ' ' + i.message).join('\n') || '查看战斗日志'}
        >
          {err ? (
            <>
              <CircleAlert size={13} />
              {err} 个提示
            </>
          ) : (
            <>
              <CheckCircle2 size={13} />
              校验通过
            </>
          )}
        </button>
        <i className="divider" />
        <span className="document-id">{d.skill.id}.skill.json</span>
        <span className="spacer" />
        <span>{Object.keys(d.skill.steps).length} 个事件</span>
        <i className="divider" />
        <span>60 帧/秒</span>
        <i className="divider" />
        <span>
          <HardDrive size={12} />
          本地模拟
        </span>
      </footer>
      <Dialogs d={d} />
      {d.toast && (
        <button role="status" className={'toast ' + d.toast.type} onClick={() => d.setToast(undefined)}>
          {d.toast.type === 'error' ? <CircleAlert size={17} /> : <CheckCircle2 size={17} />}
          {d.toast.text}
          <X size={14} />
        </button>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<Editor />)
