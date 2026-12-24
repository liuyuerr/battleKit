import { useEffect, useMemo, useRef, useState } from 'react'
import type { Op, Skill, Step } from '../../packages/schema/model'
import { DEFAULT_SHAKE_STRENGTH } from '../../packages/schema/catalog'
import { projectileLibrary } from '../../content'
import { getShelf, storeShelf, refreshLinks, updatedLinks, type Shelf } from './projectileBank'
import { Preview } from '../../packages/runtime'
import { diagnose } from '../../packages/compiler'
import { changes } from '../../packages/ai-tools/patch'
import { useArt } from './useArt'
import { artTag } from '../../packages/renderer/art'
import { playUrl } from '../../packages/renderer/assets'
import { attachPlayer, loadoutTag } from '../loadoutStorage'
import { rehearse } from './rehearse'
import { runtimeDrill } from './training'
import { collectBuffs, conflicts, syncBuffs, updateBuffs } from './buffs'
import { readDisplay, writeDisplay, type Display } from './collision'
import {
  STORE,
  clamp,
  cloneDocument,
  dependencies,
  issueText,
  loadLibrary,
  storeLibrary,
  customCopy,
  isBuiltin,
  protectExamples,
  writeSkill,
  validateJson,
  makeStep,
  pasteSteps,
  readSkillFile,
  resize,
  selectedStep,
  timeline,
  validateLibrary,
  type DrillSetup,
  type Inspect,
  type Library,
  type Resource,
  type Tab,
} from './doc'

export type Dialog =
  | { kind: 'new' | 'art' | 'export' | 'help' | 'drill' | 'assistant' }
  | {
      kind: 'projectiles'
      id?: string
      appearance?: string
      create?: boolean
      replace?: string
      snapshot?: boolean
    }
  | { kind: 'buffs'; id?: string; combo?: boolean }
  | { kind: 'command'; track?: string; frame: number; on?: string }
  | {
      kind: 'confirm'
      title: string
      note: string
      label: string
      action: () => void
      cancel?: () => void
      decline?: () => void
    }
export type Overlay = 'library' | 'inspector' | null
export type Toast = { text: string; type: 'success' | 'error' | 'info' }
export type Desk = ReturnType<typeof useDesk>
export function useDesk() {
  const resourceBank = useArt()
  const [initial] = useState(() => {
    const base = loadLibrary()
    try {
      const shelf = getShelf()
      return { ...base, shelf, library: refreshLinks(base.library, shelf.data), shelfError: '' }
    } catch (err) {
      return {
        ...base,
        shelf: { raw: null, data: {} as Shelf },
        shelfError: '无法加载投射物库，已保留本地原文并暂停写入 · ' + issueText(err),
      }
    }
  })
  const [shelf, setShelf] = useState(initial.shelf)
  const prototypes = useMemo(() => ({ ...projectileLibrary, ...shelf.data }), [shelf.data])
  const canCloseShots = useRef<null | (() => boolean)>(null)
  const [library, setLibrary] = useState<Library>(initial.library)
  const { list, id, buffLibrary } = library
  const latest = useRef(library)
  latest.current = library
  const skill = list.find((s) => s.id === id)!
  const [documentSession, nextSession] = useState(0)
  const [selection, setSelection] = useState<string[]>(() => selectedStep(skill))
  const [tab, setTabRaw] = useState<Tab>('timeline')
  const [inspect, setInspect] = useState<Inspect>('step')
  const [resource, setResource] = useState<Resource>()
  const [dialog, setDialog] = useState<Dialog>()
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [toast, setToast] = useState<Toast | undefined>(
    initial.error ? { text: initial.error, type: 'error' } : undefined,
  )
  const [drill, setDrill] = useState<DrillSetup>({})
  const [frame, setFrame] = useState(skill.demo?.frame ?? 0)
  // A one-shot review shares the real playhead. Pause, seek or switch skill to leave it.
  const [playback, setPlaying] = useState<boolean | { until: number }>(false)
  const playing = !!playback
  const reviewing = typeof playback === 'object'
  const [shakeRequest, requestShake] = useState<{ id: string }>()
  const [loop, setLoop] = useState(true)
  const [normalRate, setRate] = useState(1)
  const rate = reviewing ? 0.25 : normalRate
  const [display, setDisplay] = useState(readDisplay)
  const boxes = display.boxes
  const grid = display.top ? display.topGrid : display.gameGrid
  const configure = (patch: Partial<Display>) => setDisplay((previous) => ({ ...previous, ...patch }))
  const motion = display.motion
  const setMotion = (enabled: boolean) => configure({ motion: enabled })
  const toggleGrid = () => configure(display.top ? { topGrid: !grid } : { gameGrid: !grid })
  const toggleView = () => configure({ top: !display.top })
  const toggleBoxes = () => configure({ boxes: !boxes })
  useEffect(() => writeDisplay(display), [display])
  const [sound, setSound] = useState(false)
  const [focus, setFocus] = useState(false)
  const [jsonDraft, setJsonDraft] = useState<string | null>(null)
  const [saved, setSaved] = useState(initial.library)
  const [persisted, setPersisted] = useState(false)
  // NumberBox and TextBox commit on blur. Surface Save while the user types
  // and also protect that uncommitted input against a browser reload.
  const [typing, setTyping] = useState(false)
  const builtin = isBuiltin(id)
  const dirty = useMemo(
    () =>
      jsonDraft !== null ||
      list.length !== saved.list.length ||
      (library.shotLinks !== saved.shotLinks &&
        JSON.stringify(library.shotLinks ?? {}) !== JSON.stringify(saved.shotLinks ?? {})) ||
      list.some((s, i) => s !== saved.list[i] && JSON.stringify(s) !== JSON.stringify(saved.list[i])) ||
      (buffLibrary !== saved.buffLibrary &&
        JSON.stringify(buffLibrary) !== JSON.stringify(saved.buffLibrary)),
    [list, library.shotLinks, buffLibrary, saved, jsonDraft],
  )

  const [aiBrief, setAiBrief] = useState('')
  const [marks, setMarks] = useState<{ time: number; frame: number; label: string }[]>([])
  const past = useRef<Library[]>([]),
    future = useRef<Library[]>([])
  const coalescing = useRef({ key: '', time: 0 })
  const clip = useRef<Record<string, Step>>({})
  const preview = useMemo(
    () => new Preview(skill, { ...runtimeDrill(drill), inspectCollisions: true }),
    [skill, drill],
  )
  const rehearsal = useMemo(() => rehearse(skill, drill, preview.program), [skill, drill, preview])
  const timelineItems = useMemo(
    () => [...timeline(skill, rehearsal), ...rehearsal.results],
    [skill, rehearsal],
  )
  const issues = useMemo(() => diagnose(skill), [skill])
  const duration = rehearsal.length + (drill.tail ?? 0)
  const lastFrame = reviewing ? Math.min(duration - 1, playback.until) : duration - 1
  const repeat = loop && !reviewing
  const current = clamp(frame, 0, duration - 1)
  const world = preview.seek(current).world
  const actionFrame = clamp(world.hero.cast?.frame ?? current, 0, skill.duration - 1)
  const tail = rehearsal.tail
  const inTail = !!tail && current >= tail.worldStart
  const timelineFrame =
    tail && inTail ? skill.duration + Math.min(current - tail.worldStart, tail.length - 1) : actionFrame
  const command = selection.length ? skill.steps[selection[0]] : undefined
  function notify(text: string, type: Toast['type'] = 'info') {
    setToast({ text, type })
  }
  function fail(err: unknown) {
    notify(issueText(err), 'error')
    return false
  }
  useEffect(() => {
    if (!toast) return
    const handle = setTimeout(() => setToast(undefined), toast.type === 'error' ? 5200 : 2200)
    return () => clearTimeout(handle)
  }, [toast])
  useEffect(() => {
    if (!playing) return
    let animation = 0,
      then = performance.now(),
      acc = 0
    function tick(now: number) {
      acc += Math.min(Math.max(0, now - then), 150) * 0.06 * rate
      then = now
      const elapsed = Math.floor(acc)
      if (elapsed > 0) {
        acc -= elapsed
        setFrame((n) => (repeat ? (n + elapsed) % duration : Math.min(n + elapsed, lastFrame)))
      }
      animation = requestAnimationFrame(tick)
    }
    animation = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(animation)
  }, [playing, repeat, rate, duration, lastFrame])
  useEffect(() => {
    if (!repeat && current >= lastFrame) setPlaying(false)
  }, [repeat, current, lastFrame])
  useEffect(() => {
    function hide() {
      if (document.hidden) setPlaying(false)
    }
    document.addEventListener('visibilitychange', hide)
    return () => document.removeEventListener('visibilitychange', hide)
  }, [])
  useEffect(() => {
    if (!dirty && !typing) return
    const stop = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', stop)
    return () => window.removeEventListener('beforeunload', stop)
  }, [dirty, typing])
  function seek(n: number) {
    setPlaying(false)
    setFrame(clamp(Math.round(n), 0, duration - 1))
  }
  function seekAction(n: number) {
    if (n >= skill.duration && tail) return seek(tail.worldStart + n - skill.duration)
    const at = rehearsal.frames[n]
    if (at >= 0) seek(at)
    else {
      seek(n)
      if (!rehearsal.incomplete) notify('该动作帧被跳过或已中断，已定位到对应世界帧')
    }
  }
  function start(fromStart = false) {
    if (fromStart || current >= duration - 1) setFrame(0)
    setPlaying(fromStart || !playing)
  }
  function open(dialog: Dialog) {
    setPlaying(false)
    setOverlay(null)
    setDialog(dialog)
  }
  function confirm(title: string, note: string, label: string, action: () => void, cancel?: () => void) {
    open({ kind: 'confirm', title, note, label, action, cancel })
  }
  function dismiss() {
    if (dialog?.kind === 'art' && resourceBank.canCloseArt.current?.() === false) return
    if (dialog?.kind === 'projectiles' && canCloseShots.current?.() === false) return
    setDialog(undefined)
    if (dialog?.kind === 'confirm') dialog.cancel?.()
  }
  function protect(action: () => void) {
    if (jsonDraft === null) {
      action()
      return
    }
    confirm('有尚未应用的 JSON', '继续后会丢弃文本框内的改动。可以先取消并应用 JSON。', '丢弃改动', () => {
      setJsonDraft(null)
      action()
    })
  }
  function setTab(t: Tab) {
    if (t === tab) return
    protect(() => {
      setTabRaw(t)
      if (t === 'code' || t === 'video') setPlaying(false)
    })
  }
  function select(ids: string[], reveal = false) {
    setSelection(ids)
    setInspect(ids.length ? 'step' : 'skill')
    setResource(undefined)
    if (reveal && ids.length && window.innerWidth <= 960) setOverlay('inspector')
  }
  function jump(eventId: string, reveal = false) {
    const a = skill.steps[eventId]
    if (!a) return
    select([eventId], reveal)
    let pointer: Step | undefined = a
    const visited = new Set<Step>()
    while (pointer?.on && !visited.has(pointer)) {
      visited.add(pointer)
      pointer = skill.steps[pointer.on.split('.')[0]]
    }
    const first = rehearsal.first.get(eventId) ?? world.traces.find((x) => x.step === eventId)?.t
    if (a.start !== undefined) seekAction(a.start)
    else if (first !== undefined) seek(first)
    else if (pointer?.start !== undefined) seekAction(pointer.start)
  }
  function seeResource(value: Resource) {
    setResource(value)
    setInspect('resources')
    if (window.innerWidth <= 960) setOverlay('inspector')
  }
  function locateRange(key: string) {
    const data = rehearsal.ranges.get(key)
    const shot = skill.steps[key]?.op === 'SpawnProjectile'
    configure(shot ? { boxes: true, shots: true } : { boxes: true, attacks: true })
    setOverlay(null)
    if (data) {
      select([key])
      seek(data.tick)
    } else {
      jump(key)
      notify(
        rehearsal.incomplete
          ? '预演受限，未找到范围快照'
          : '本次演练没有触发该判定，请检查启用状态和触发条件',
      )
    }
  }
  function resetFor(s: Skill) {
    nextSession((n) => n + 1)
    setPlaying(false)
    setDrill({})
    setFrame(s.demo?.frame ?? 0)
    select(selectedStep(s))
    setOverlay(null)
    setJsonDraft(null)
    setTyping(false)
    setAiBrief('')
    setMarks([])
    coalescing.current.key = ''
  }
  function clearHistory() {
    past.current = []
    future.current = []
    coalescing.current.key = ''
  }
  function persist(book: Library) {
    if (initial.locked) return fail('原始草稿无法读取，已停止写入。请先导出技能库。')
    try {
      localStorage.setItem(STORE, storeLibrary(book))
    } catch (error) {
      setPersisted(false)
      return fail('保存失败，已保留本次修改。' + issueText(error))
    }
    if (book !== library) {
      setLibrary(book)
      select(selectedStep(book.list.find((s) => s.id === book.id)!))
    }
    // Undo may change field values but cannot remove a copy that was just saved.
    if (!saved.list.some((s) => s.id === book.id) || book !== library) clearHistory()
    coalescing.current.key = ''
    setSaved(book)
    setJsonDraft(null)
    setPersisted(true)
    return true
  }
  function save(then?: (book: Library) => void) {
    const finish = (book: Library) => {
      if (persist(book)) then?.(book)
    }
    if (jsonDraft === null) {
      if (!dirty && builtin) return
      finish(library)
      return
    }
    const parsed = validateJson(jsonDraft, skill, buffLibrary, prototypes)
    if (!parsed.data) return fail('请先修正 JSON。' + parsed.errors[0])
    try {
      const changed = conflicts(buffLibrary, collectBuffs([parsed.data]))
      const next = updatedLinks(library, writeSkill(library, parsed.data, true), shelf.data)
      if (changed.length)
        confirm(
          '同步公共 Buff 修改？',
          '将修改 ' + changed.join('、') + ' 并同步所有引用技能。',
          '同步并保存',
          () => finish(next),
        )
      else finish(next)
    } catch (error) {
      fail(error)
    }
  }
  const saveRef = useRef(save)
  saveRef.current = save
  function leave(action: (book: Library) => void) {
    if (!dirty) return action(library)
    open({
      kind: 'confirm',
      title: '是否保存修改？',
      note:
        '「' +
        skill.name +
        '」有未保存的修改。选择“否”将放弃本次修改。' +
        (jsonDraft !== null ? '保存时将同时应用 JSON。' : ''),
      label: '是',
      action: () => save(action),
      decline: () => {
        clearHistory()
        setPersisted(false)
        setLibrary(saved)
        resetFor(saved.list.find((s) => s.id === saved.id)!)
        action(saved)
      },
    })
  }
  function navigate(book: Library, target: string, after?: () => void) {
    const doc = book.list.find((s) => s.id === target)
    if (!doc) return
    clearHistory()
    const current = { ...book, id: target }
    setLibrary(current)
    setSaved(current)
    setPersisted(false)
    resetFor(doc)
    after?.()
  }
  function changeSkill(target: string, after?: () => void) {
    if (target === id) {
      if (!dirty) resetFor(skill)
      setOverlay(null)
      after?.()
      return
    }
    leave((book) => navigate(book, target, after))
  }
  // Run a cross-skill jump with the destination's timeline after the save dialog resolves.
  const requestedStep = useRef<{ id: string; step: string } | null>(null)
  function revealStep(target: string, event: string) {
    if (target === skill.id) {
      jump(event, true)
      return
    }
    changeSkill(target, () => {
      requestedStep.current = { id: target, step: event }
    })
  }
  useEffect(() => {
    const request = requestedStep.current
    if (request && request.id === skill.id) {
      requestedStep.current = null
      jump(request.step, true)
    }
  }, [skill.id])
  function beginNew() {
    leave((book) => {
      navigate(book, book.id)
      open({ kind: 'new' })
    })
  }
  function push(next: Library, key = '') {
    const now = performance.now()
    if (!key || key !== coalescing.current.key || now - coalescing.current.time > 700) {
      past.current.push(library)
      if (past.current.length > 80) past.current.shift()
    }
    coalescing.current = { key, time: now }
    future.current = []
    setLibrary(next)
    setPersisted(false)
    if (isBuiltin(id) && !isBuiltin(next.id)) notify('已生成自定义副本，内置示例保持原样')
    setPlaying(false)
  }
  function editLibrary(update: (state: Library) => Library, key = '', fromInspector = false) {
    if (jsonDraft !== null) return fail('请先应用或还原 JSON 草稿')
    if (latest.current !== library) return fail('技能库已更新，请重新操作')
    try {
      const next = protectExamples(library, update(library), fromInspector)
      if (next !== library) push(next, key)
      return true
    } catch (err) {
      return fail(err)
    }
  }
  function replacePrototypes(data: Shelf) {
    if (initial.shelfError) throw new Error(initial.shelfError)
    if (latest.current !== library) throw new Error('技能库已更新，请重新操作')
    for (const k of Object.keys(shelf.data)) {
      if (Object.hasOwn(data, k)) continue
      for (const book of [library, saved]) {
        const owner = book.list.find((s) => book.shotLinks?.[s.id]?.includes(k))
        if (owner) throw new Error('「' + owner.name + '」仍链接此投射物，请先解除引用并保存技能')
      }
    }
    const live = refreshLinks(library, data)
    if (live !== library && jsonDraft !== null) throw new Error('请先应用或还原技能 JSON 草稿')
    const stored = saved === library ? live : refreshLinks(saved, data)
    const raw = storeShelf(data, shelf.raw)
    setShelf({ data, raw })
    setLibrary(live)
    setSaved(stored)
  }
  function openBuffs(id?: string, combo = false) {
    protect(() => open({ kind: 'buffs', id, combo }))
  }
  function history(back: boolean) {
    protect(() => {
      const [from, to] = back ? [past.current, future.current] : [future.current, past.current]
      const old = from.at(-1)
      if (!old) return
      let state: Library
      try {
        state = refreshLinks(old, shelf.data)
      } catch (e) {
        return fail(e)
      }
      from.pop()
      to.push(library)
      const doc = state.list.find((s) => s.id === state.id)!
      setLibrary(state)
      setPersisted(false)
      if (doc.id !== id) resetFor(doc)
      else {
        const keep = selection.filter((k) => Object.hasOwn(doc.steps, k))
        setSelection(keep.length ? keep : selectedStep(doc))
        // A valid result can be later than the action. The rebuilt rehearsal clamps the world time.
        setFrame(current)
      }
      setPlaying(false)
      coalescing.current.key = ''
    })
  }
  function apply(s: Skill, key = '', publish = false, linkId?: string) {
    try {
      const next = updatedLinks(library, writeSkill(library, s, publish), shelf.data, linkId)
      if (next === library) return true
      push(next, key)
      if (s.duration < skill.duration && current >= s.duration + (drill.tail ?? 0))
        setFrame(s.duration + (drill.tail ?? 0) - 1)
      return true
    } catch (err) {
      return fail(err)
    }
  }
  function edit(fn: (draft: Skill) => void, key = '', linkId?: string): boolean {
    if (jsonDraft !== null) {
      notify('请先应用或还原 JSON 草稿', 'error')
      return false
    }
    try {
      return apply(cloneDocument(skill, fn), key, false, linkId)
    } catch (err) {
      return fail(err)
    }
  }
  function patchStep(id: string, patch: Partial<Step>, key = '') {
    const ok = edit((d) => Object.assign(d.steps[id], patch), key && id + '-' + key)
    // Edits pause the clock. Play the new camera motion once even if the playhead is outside its interval.
    const step = skill.steps[id]
    if (
      ok &&
      motion &&
      !display.top &&
      step?.op === 'CameraShake' &&
      !step.disabled &&
      ['strength', 'axis', 'punch', 'ticks'].some((k) => Object.hasOwn(patch, k)) &&
      ((patch.strength ?? step.strength ?? DEFAULT_SHAKE_STRENGTH) > 0 ||
        (patch.punch ?? step.punch ?? 0) > 0)
    ) {
      requestShake({ id })
    }
    return ok
  }
  function applyJson(s: Skill) {
    try {
      const result = cloneDocument(s, () => {})
      const changed = conflicts(buffLibrary, collectBuffs([result]))
      function finish() {
        if (!apply(result, '', true)) return false
        setJsonDraft(null)
        select(selectedStep(result))
        notify('已应用 JSON 并重新模拟', 'success')
        return true
      }
      if (!changed.length) return finish()
      confirm(
        '同步公共 Buff 修改？',
        '将修改 ' + changed.join('、') + '，同步所有引用技能。可一次撤销。',
        '同步并应用',
        finish,
      )
    } catch (err) {
      return fail(err)
    }
    return false
  }
  function addDoc(source: Skill, inspectCopy = false, links?: string[]) {
    leave((book) => {
      try {
        const defs = { ...collectBuffs([source]), ...book.buffLibrary }
        const added = syncBuffs({ ...source }, defs)
        delete added.category
        delete added.variantOf
        const group = [...book.list, added]
        validateLibrary(group)
        setLibrary({
          ...book,
          id: added.id,
          list: group,
          buffLibrary: defs,
          ...(links?.length ? { shotLinks: { ...book.shotLinks, [added.id]: links } } : {}),
        })
        clearHistory()
        setPersisted(false)
        resetFor(added)
        setDialog(undefined)
        if (!inspectCopy) setTabRaw('timeline')
        if (inspectCopy || !Object.keys(added.steps).length) setInspect('skill')
        if (inspectCopy && window.innerWidth <= 960) setOverlay('inspector')
        notify('已创建「' + added.name + '」，保存后可在本地使用', 'success')
      } catch (error) {
        fail(error)
      }
    })
  }
  function copyDoc(doc: Skill, inspectCopy = false) {
    try {
      addDoc(customCopy(doc, list), inspectCopy, library.shotLinks?.[doc.id])
    } catch (error) {
      fail(error)
    }
  }
  function removeDoc(doc: Skill) {
    if (isBuiltin(doc.id)) return
    const remove = (book: Library, key = doc.id) => {
      const group = book.list.filter((s) => s.id !== key)
      const links = { ...book.shotLinks }
      delete links[key]
      const next = { ...book, shotLinks: links, list: group, id: key === book.id ? group[0].id : book.id }
      if (persist(next)) navigate(next, next.id)
    }
    if (doc === skill && dirty) {
      confirm('删除「' + doc.name + '」？', '将放弃本次修改并删除此自定义技能。', '删除', () => {
        const origin =
          saved.list.find((s) => s.id === doc.id) ??
          (!isBuiltin(saved.id) && !list.some((s) => s.id === saved.id)
            ? saved.list.find((s) => s.id === saved.id)
            : undefined)
        if (origin) remove({ ...saved, id: origin.id }, origin.id)
        else navigate(saved, saved.id)
      })
      return
    }
    leave((book) =>
      confirm('删除「' + doc.name + '」？', '此自定义技能会从本地技能库中删除。', '删除', () => remove(book)),
    )
  }
  async function importFiles(files: File[]) {
    setPlaying(false)
    try {
      if (!files.length) return
      if (files.length > 120) throw new Error('最多同时导入 120 个文件')
      const external = new Map<Skill, string[]>()
      const incoming = (
        await Promise.all(files.map((f) => readSkillFile(f, buffLibrary, prototypes, external)))
      ).flat()
      if (latest.current !== library) throw new Error('技能库已更新，请重新导入')
      validateLibrary(incoming)
      leave((book) => {
        try {
          const taken = [...book.list, ...incoming]
          const docs: Skill[] = []
          for (const doc of incoming) {
            if (!isBuiltin(doc.id)) {
              docs.push(doc)
              continue
            }
            const source = book.list.find((s) => s.id === doc.id)!
            if (incoming.length > 1 && !changes(source, doc).length) continue
            const copy = customCopy(source, taken, doc)
            if (external.has(doc)) external.set(copy, external.get(doc)!)
            docs.push(copy)
            taken.push(copy)
          }
          if (!docs.length) return notify('这些技能已包含在内置示例中')
          const definitions = collectBuffs(docs)
          const changed = conflicts(book.buffLibrary, definitions)
          const ids = new Set(docs.map((s) => s.id))
          const duplicates = book.list.filter((s) => ids.has(s.id))
          const group = [...book.list.filter((s) => !ids.has(s.id)), ...docs]
          validateLibrary(group)
          const links = { ...book.shotLinks }
          for (const doc of docs) {
            const refs = external.get(doc)
            if (refs) links[doc.id] = refs
            else delete links[doc.id]
          }
          const next = updateBuffs({ ...book, shotLinks: links, list: group, id: docs[0].id }, definitions)
          const load = () => {
            clearHistory()
            setLibrary(next)
            setPersisted(false)
            resetFor(docs[0])
            setTabRaw('timeline')
            notify('已导入 ' + docs.length + ' 个自定义技能，点击保存写入本地', 'success')
          }
          if (!duplicates.length && !changed.length) load()
          else
            confirm(
              '导入时发现同名 ID',
              (duplicates.length
                ? '将覆盖 ' + duplicates.length + ' 个自定义技能，包括「' + duplicates[0].name + '」。'
                : '') +
                (changed.length ? '会替换公共 Buff ' + changed.join('、') + ' 并同步所有引用技能。' : '') +
                '保存前可在切换技能时放弃本次导入。',
              '确认导入',
              load,
            )
        } catch (error) {
          fail(error)
        }
      })
    } catch (e) {
      fail(e)
    }
  }
  function add(track?: string, frame = actionFrame, on?: string) {
    if (inTail && !on && frame === actionFrame) return notify('当前处于动作结束后的结算区，请先选择动作帧')
    protect(() => open({ kind: 'command', track, frame: Math.min(frame, skill.duration - 1), on }))
  }
  function addStep(op: Op, frame: number, on?: string) {
    let id = ''
    const ok = edit((d) => {
      id = makeStep(d, op, frame, on, prototypes)
    })
    if (ok) {
      select([id])
      setDialog(undefined)
      setTabRaw(on && tab !== 'timeline' ? 'logic' : 'timeline')
      if (!on) seekAction(frame)
      if (window.innerWidth <= 960) setOverlay('inspector')
    }
  }
  function copy(ids = selection) {
    if (!ids.length) return notify('请选择需要复制的事件')
    const keys = dependencies(skill, ids)
    clip.current = structuredClone(Object.fromEntries(keys.map((k) => [k, skill.steps[k]])))
    notify('已复制 ' + keys.length + ' 个事件' + (keys.length > ids.length ? '，含关联触发' : ''))
  }
  function paste(frame = actionFrame) {
    if (inTail) return notify('请先选择动作帧，再粘贴事件')
    if (!Object.keys(clip.current).length) return notify('请先复制一个或多个事件')
    let ids: string[] = []
    if (
      edit((d) => {
        ids = pasteSteps(d, clip.current, frame)
      })
    ) {
      select(ids)
      notify('已粘贴 ' + ids.length + ' 个事件', 'success')
    }
  }
  function remove(ids = selection) {
    if (!ids.length) return notify('请选择需要删除的事件')
    const all = dependencies(skill, ids)
    const action = () => {
      if (
        edit((d) => {
          for (const id of all) delete d.steps[id]
        })
      ) {
        select([])
        notify('已移除 ' + all.length + ' 个事件，可撤销')
      }
    }
    if (all.length > ids.length)
      confirm(
        '一并移除关联事件？',
        '下游还有 ' + (all.length - ids.length) + ' 个事件引用此处。确认后共移除 ' + all.length + ' 个事件。',
        '一并移除',
        action,
      )
    else action()
  }
  function toggle(ids: string[]) {
    const enabled = ids.some((k) => !skill.steps[k]?.disabled)
    edit((s) => {
      for (const id of ids) s.steps[id].disabled = enabled ? true : undefined
    })
  }
  function length(n: number) {
    return edit((s) => resize(s, n))
  }
  function setOptions(config: DrillSetup) {
    const next = { ...config }
    if (!next.armor) delete next.armor
    if (next.multiplier === 1) delete next.multiplier
    setDrill(next)
    setPlaying(false)
    setFrame((f) => Math.min(f, rehearsal.length + (config.tail ?? 0) - 1))
  }
  function tryGame() {
    if (jsonDraft !== null) return notify('请先应用或还原 JSON 草稿', 'error')
    setPlaying(false)
    // An offline preview is an opaque blob URL and cannot read the editor's localStorage.
    const hash = '#book=' + encodeURIComponent(JSON.stringify({ id, list, previewMotion: motion }))
    if (hash.length > 600000) return notify('技能库太大，无法通过本地地址传入试玩页', 'error')
    if (resourceBank.artBusy) return notify('特效库正在加载，请稍后重试')
    const url =
      playUrl(globalThis.__battlePlay ? artTag(resourceBank.art, list) + loadoutTag() : undefined) + hash
    const target = window.open(url, '_blank')
    if (target) attachPlayer(target, url)
    else notify('浏览器阻止了新窗口，请允许打开试玩页', 'error')
  }
  const keyMap = useRef((_e: KeyboardEvent) => {})
  keyMap.current = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing) return
    if ((!dialog || dialog.kind === 'buffs') && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault()
      if (e.repeat) return
      const active = document.activeElement
      if (active instanceof HTMLElement && active.matches('input, textarea, select')) active.blur()
      setTimeout(() => saveRef.current(), 0)
      return
    }
    if (dialog) {
      if (
        dialog.kind === 'buffs' &&
        (e.ctrlKey || e.metaKey) &&
        !/^(INPUT|TEXTAREA)$/.test((e.target as HTMLElement).tagName)
      ) {
        if (['z', 'y'].includes(e.key.toLowerCase())) {
          e.preventDefault()
          history(e.key.toLowerCase() === 'z' && !e.shiftKey)
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        dismiss()
      }
      return
    }
    const el = e.target as HTMLElement
    const field = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable
    if (e.key === 'Escape') {
      if (field) {
        el.blur()
        return
      }
      if (overlay) setOverlay(null)
      else if (focus) setFocus(false)
      else select([])
      return
    }
    if (field) return
    const cmd = e.ctrlKey || e.metaKey
    if (cmd) {
      switch (e.key.toLowerCase()) {
        case 'z':
          history(!e.shiftKey)
          break
        case 'y':
          history(false)
          break
        case 'c':
          if (window.getSelection()?.toString()) return
          copy()
          break
        case 'v':
          paste()
          break
        default:
          return
      }
    } else {
      switch (e.code) {
        case 'Space':
          start()
          break
        case 'KeyR':
          start(true)
          break
        case 'KeyB':
          if (!e.repeat) toggleBoxes()
          break
        case 'KeyG':
          if (!e.repeat) toggleGrid()
          break
        case 'KeyT':
          if (!e.repeat) toggleView()
          break
        case 'KeyF':
          setFocus((b) => !b)
          break
        case 'KeyN':
          add()
          break
        case 'ArrowLeft':
          seek(current - (e.shiftKey ? 5 : 1))
          break
        case 'ArrowRight':
          seek(current + (e.shiftKey ? 5 : 1))
          break
        case 'Home':
          seek(0)
          break
        case 'End':
          seek(duration - 1)
          break
        case 'Backspace':
        case 'Delete':
          remove()
          break
        case 'Slash':
          open({ kind: 'help' })
          break
        default:
          return
      }
    }
    e.preventDefault()
  }
  useEffect(() => {
    const keys = (e: KeyboardEvent) => keyMap.current(e)
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [])
  return {
    ...resourceBank,
    prototypes,
    customPrototypes: shelf.data,
    shotLinks: library.shotLinks ?? {},
    canCloseShots,
    replacePrototypes,
    prototypeError: initial.shelfError,
    documentSession,
    skill,
    list,
    buffLibrary,
    openBuffs,
    editLibrary,
    locked: !!initial.locked,
    selection,
    command,
    select,
    jump,
    inspect,
    setInspect,
    resource,
    seeResource,
    revealStep,
    setResource,
    tab,
    setTab,
    overlay,
    setOverlay,
    dialog,
    open,
    confirm,
    dismiss,
    toast,
    setToast,
    notify,
    fail,
    persisted: persisted && !dirty && !typing,
    setTyping,
    save: () => save(),
    dirty: dirty || typing,
    builtin,
    beginNew,
    leave,
    applyJson,
    jsonDraft,
    setJsonDraft,
    aiBrief,
    setAiBrief,
    marks,
    setMarks,
    protect,
    drill,
    setOptions,
    frame: current,
    duration,
    world,
    preview,
    playing,
    reviewing,
    reviewHitStop: (trigger: number, end: number) => {
      setOverlay(null)
      setFrame(Math.max(0, trigger - 6))
      setPlaying({ until: end + 8 })
    },
    motion,
    setMotion,
    shakeRequest,
    auditionShake: (id: string) => {
      const step = skill.steps[id]
      if (step?.op !== 'CameraShake') return
      if (step.strength === 0 && !step.punch) return notify('震动强度和推近比例均为 0，请先调高其中一项')
      if (!motion || display.top) configure({ top: false, motion: true })
      setPlaying(false)
      setOverlay(null)
      requestShake({ id })
    },
    start,
    seek,
    setPlaying,
    seekAction,
    actionFrame,
    timelineFrame,
    rehearsal,
    loop: repeat,
    setLoop,
    rate,
    setRate: (next: number) => {
      if (reviewing) setPlaying(false)
      setRate(next)
    },
    boxes,
    toggleBoxes,
    display,
    configure,
    locateRange,
    toggleView,
    grid,
    toggleGrid,
    sound,
    setSound,
    focus,
    setFocus,
    timelineItems,
    issues,
    edit,
    patchStep,
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
    history,
    changeSkill,
    copyDoc,
    addDoc,
    removeDoc,
    importFiles,
    tryGame,
    add,
    addStep,
    copy,
    paste,
    remove,
    toggle,
    length,
  }
}
