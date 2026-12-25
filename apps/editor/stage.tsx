import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as Pointer } from 'react'
import {
  Pause,
  Play,
  Repeat2,
  RotateCcw,
  SkipBack,
  SkipForward,
  Swords,
  Target,
  Vibrate,
  VibrateOff,
  Volume2,
  VolumeX,
} from 'lucide-react'
import type { Handle } from '../../packages/renderer/scene'
import { samplePresentation, sampleShake } from '../../packages/renderer/presentation'
import { Preview, RAD, type Point } from '../../packages/runtime'
import type { Skill, Step } from '../../packages/schema/model'
import { DEFAULT_SHAKE_STRENGTH } from '../../packages/schema/catalog'
import { EditorScene, type FieldOptions } from './field'
import { fitProjection, home, overlayFor, zoomAt, type Camera } from './collision'
import { rehearse } from './rehearse'
import { ViewTools, RangeReadout } from './viewTools'
import type { Desk } from './useDesk'
import { asFrames, clamp, display, nameOf, type DrillSetup } from './doc'
import { runtimeDrill, trainingLabel } from './training'
import { Choice, NumberBox, Tool } from './widgets'

type Drag = {
  point: Point
  id: number
  handle?: Handle
  actor?: number
  origin?: Point
  patch?: Partial<Step>
  options?: DrillSetup
  pan?: { x: number; y: number; start: Camera }
  moving: boolean
}
const round = (n: number) => Math.round(n * 20) / 20
const handles = {
  shotStart: '投射起点',
  shotEnd: '投射落点',
  width: '前向长度',
  depth: '纵深宽度',
  radius: '半径',
  angle: '夹角',
  offset: '区域中心',
}
function shapeValue(h: Handle, p: Point, a: Step, start: Point) {
  if ('facing' in h) {
    const end = h.field === 'shotEnd' && !h.moveLock
    const forward = clamp(
      round(((end ? a.endForward : a.forward) ?? 0) + (p.x - start.x) * h.facing),
      -15,
      15,
    )
    const depth = clamp(round(((end ? a.endOffsetZ : a.offsetZ) ?? 0) + p.z - start.z), -8, 8)
    return {
      patch: end ? { endForward: forward, endOffsetZ: depth } : { forward, offsetZ: depth },
      text: (h.moveLock ? '共享落点' : handles[h.field]) + '　' + forward + ' / ' + depth + ' m',
    }
  }
  const v = h.area,
    deltaX = (p.x - v.x) * v.facing,
    deltaZ = p.z - v.z
  const patch: Partial<Step> = {}
  let text = ''
  if (h.field === 'offset') {
    patch.forward = clamp(
      round((a.forward ?? 0) + (p.x - start.x) * (a.anchor === 'world' ? 1 : v.facing)),
      -15,
      15,
    )
    patch.offsetZ = clamp(round((a.offsetZ ?? 0) + p.z - start.z), -8, 8)
    text = patch.forward + ' / ' + patch.offsetZ + ' m'
  } else if (h.field === 'angle') {
    patch.angle = clamp(Math.round((Math.abs(Math.atan2(deltaZ, deltaX)) / RAD) * 2), 1, 360)
    text = patch.angle + '°'
  } else {
    const value =
      h.field === 'width'
        ? Math.abs(deltaX) * 2
        : h.field === 'depth'
          ? Math.abs(deltaZ) * 2
          : Math.hypot(deltaX, deltaZ)
    const v = clamp(round(value), 0.1, h.field === 'depth' ? 16 : 30)
    patch[h.field] = v
    text = v + ' m'
  }
  return { patch, text: handles[h.field] + '　' + text }
}
export function Stage({ d }: { d: Desk }) {
  const canvas = useRef<HTMLCanvasElement>(null),
    scene = useRef<EditorScene | null>(null)
  const drag = useRef<Drag | undefined>(undefined)
  const [effects, setEffects] = useState(true)
  const { motion, setMotion } = d
  const [numbers, setNumbers] = useState(true)
  const [health, setHealth] = useState(true)
  const [zoom, setZoom] = useState(1)
  const [hint, setHint] = useState('')
  const [camera, setCamera] = useState<Camera>(home)
  const coords = useRef<HTMLOutputElement>(null)
  const last = useRef(d)
  last.current = d
  const displayOptions = d.reviewing ? { ...d.display, top: false, boxes: false } : d.display
  const ranges = overlayFor(d.world, d.skill, d.selection[0], d.rehearsal.ranges, displayOptions)
  const options: FieldOptions = {
    camera,
    display: displayOptions,
    ranges,
    boxes: displayOptions.boxes,
    grid: !d.reviewing && d.grid,
    selected: d.selection[0],
    handles: true,
    sound: d.playing && !d.reviewing && d.sound,
    zoom,
    health: !d.reviewing && health,
    numbers: !d.reviewing && numbers,
    effects: !d.reviewing && effects,
    motion: !d.reviewing && motion,
  }
  const params = useRef(options)
  params.current = options
  useLayoutEffect(() => {
    const view = (scene.current = new EditorScene(canvas.current!))
    const observer = new ResizeObserver(() => view.render(last.current.world, params.current))
    observer.observe(canvas.current!)
    return () => {
      observer.disconnect()
      view.dispose()
      scene.current = null
    }
  }, [])
  useLayoutEffect(() => {
    if (!drag.current?.moving || drag.current.pan) scene.current?.render(d.world, options)
  }, [
    d.frame,
    d.art,
    d.preview,
    d.display,
    d.selection,
    d.sound,
    d.playing,
    d.reviewing,
    zoom,
    health,
    numbers,
    effects,
    motion,
    camera,
  ])
  // Audition the selected command in isolation. No seeking, damage, sound or gameplay listeners.
  const auditioned = useRef<Desk['shakeRequest']>(undefined)
  useLayoutEffect(() => {
    const req = d.shakeRequest
    if (!req || req === auditioned.current) return
    auditioned.current = req
    const step = d.skill.steps[req.id]
    const view = scene.current
    if (!view || !motion || d.display.top || d.playing || step?.op !== 'CameraShake') return
    const w = d.world
    const original = samplePresentation(w.effects, w.time)
    const spec = {
      axis: step.axis ?? 'vertical',
      punch: step.punch ?? 0,
      strength: step.strength ?? DEFAULT_SHAKE_STRENGTH,
    }
    const length = step.ticks ?? 10
    const ready = performance.now() + (4 * 1000) / 60
    let start: number | undefined
    let request = 0
    const draw = (now: number) => {
      // Always render the peak, even for a one-tick effect on a slow display.
      if (start === undefined && now >= ready) start = now
      const age = start === undefined ? -1 : Math.floor((now - start) * 0.06)
      if (age >= length + 14 || drag.current || document.hidden) {
        view.render(w, { ...params.current, sound: false })
        return
      }
      const kick = sampleShake(spec, length, age, w.hero.facing)
      // Ease back to a paused impact without firing a second impulse.
      const restore = clamp((age - length - 3) / 11, 0, 1)
      view.render(w, {
        ...params.current,
        sound: false,
        cameraPreview: {
          x: kick.x + original.x * restore,
          y: kick.y + original.y * restore,
          punch: kick.punch + original.punch * restore,
        },
      })
      request = requestAnimationFrame(draw)
    }
    request = requestAnimationFrame(draw)
    return () => {
      cancelAnimationFrame(request)
      if (scene.current === view) view.render(last.current.world, { ...params.current, sound: false })
    }
  }, [d.shakeRequest, d.preview, d.frame, d.playing, d.display.top, d.selection, motion])
  useEffect(() => {
    const el = canvas.current!
    const wheel = (e: WheelEvent) => {
      if (!last.current.display.top || drag.current || e.ctrlKey || e.metaKey) return
      e.preventDefault()
      const bounds = el.getBoundingClientRect()
      const p = scene.current!.worldPoint(e.clientX - bounds.left, e.clientY - bounds.top)
      const amount = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? bounds.height : 1)
      setCamera((c) => zoomAt(c, p, c.zoom * Math.exp(-clamp(amount, -300, 300) * 0.0018)))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])
  useLayoutEffect(() => {
    if (coords.current) coords.current.hidden = true
    if (canvas.current) {
      canvas.current.title = ''
      canvas.current.style.cursor = d.display.top ? 'grab' : 'default'
    }
  }, [d.display.top, d.skill.id])
  function pointer(e: Pointer) {
    const rect = canvas.current!.getBoundingClientRect()
    const x = e.clientX - rect.left,
      y = e.clientY - rect.top
    return { x, y, p: scene.current!.worldPoint(x, y) }
  }
  function down(e: Pointer<HTMLCanvasElement>) {
    if (e.button !== 0 || drag.current) return
    const view = scene.current!,
      { x, y, p } = pointer(e)
    const handle = view.hitHandle(x, y)
    const actor = handle ? undefined : view.actorAt(x, y)
    const pan = !handle && !actor && d.display.top ? { x, y, start: camera } : undefined
    if (!handle && !actor && !pan) return
    if (handle && d.jsonDraft !== null) {
      d.notify('请先应用 JSON 草稿')
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    e.preventDefault()
    if (!pan) d.setPlaying(false)
    drag.current = {
      pan,
      point: p,
      id: e.pointerId,
      handle,
      actor: actor?.id,
      moving: false,
      origin: d.drill.positions?.find((pt) => pt.id === actor?.id) ?? actor?.origin,
    }
  }
  function redraw(skill: Skill, drill: DrillSetup, grid: boolean) {
    const p = new Preview(skill, { ...runtimeDrill(drill), inspectCollisions: true }).seek(d.frame)
    const updateRefs =
      d.boxes &&
      d.display.references !== 'current' &&
      (ranges.ghost.length || drill !== d.drill || drag.current?.handle?.field === 'shotEnd') &&
      !d.rehearsal.incomplete
    const refs = updateRefs ? rehearse(skill, drill, p.program).ranges : d.rehearsal.ranges
    const opts: FieldOptions = {
      ...options,
      grid,
      sound: false,
      ranges: overlayFor(p.world, skill, d.selection[0], refs, d.display),
    }
    scene.current!.render(p.world, opts)
  }
  function move(e: Pointer<HTMLCanvasElement>) {
    const op = drag.current,
      view = scene.current!,
      { x, y, p } = pointer(e)
    if (coords.current) {
      coords.current.hidden = !!op
      coords.current.textContent = 'X ' + p.x.toFixed(2) + '    Z ' + p.z.toFixed(2) + ' m'
    }
    if (!op) {
      const h = view.hitHandle(x, y),
        a = view.actorAt(x, y)
      e.currentTarget.style.cursor = h ? 'move' : a || d.display.top ? 'grab' : 'default'
      e.currentTarget.title = h
        ? '拖动编辑' + handles[h.field]
        : a
          ? '拖动修改初始站位 · ' +
            (a.team === 'player' ? '主角' : '目标 ' + (a.id - 99)) +
            '  ' +
            a.hp +
            '/' +
            a.maxHp
          : d.display.top
            ? '拖动空白处平移，滚轮缩放，双击空白处复位'
            : ''
      return
    }
    if (op.id !== e.pointerId) return
    if (op.pan) {
      const { start } = op.pan
      op.moving = true
      e.currentTarget.style.cursor = 'grabbing'
      setCamera({
        ...start,
        x: start.x - (x - op.pan.x) / view.scale,
        z: start.z - (y - op.pan.y) / view.scale,
      })
      return
    }
    if (!op.moving && Math.hypot((p.x - op.point.x) * view.scale, (p.z - op.point.z) * view.zScale) < 3)
      return
    op.moving = true
    e.currentTarget.style.cursor = 'grabbing'
    if (op.handle) {
      const id = op.handle.id
      const { patch, text } = shapeValue(op.handle, p, d.skill.steps[id], op.point)
      op.patch = patch
      setHint(text)
      const skill = structuredClone(d.skill)
      Object.assign(skill.steps[id], patch)
      redraw(skill, d.drill, d.grid)
    } else if (op.actor !== undefined && op.origin) {
      const next = {
        id: op.actor,
        x: clamp(round(op.origin.x + p.x - op.point.x), -d.world.options.bounds.x, d.world.options.bounds.x),
        z: clamp(round(op.origin.z + p.z - op.point.z), -d.world.options.bounds.z, d.world.options.bounds.z),
      }
      const positions = [...(d.drill.positions ?? []).filter((a) => a.id !== op.actor), next]
      op.options = { ...d.drill, positions }
      setHint((op.actor === 1 ? '主角' : '目标 ' + (op.actor - 99)) + '　X ' + next.x + '　Z ' + next.z)
      redraw(d.skill, op.options, true)
    }
  }
  function up(e: Pointer<HTMLCanvasElement>, cancelled = false) {
    const op = drag.current
    if (!op || op.id !== e.pointerId) return
    drag.current = undefined
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    e.currentTarget.style.cursor = d.display.top ? 'grab' : 'default'
    if (op.pan) {
      if (cancelled) setCamera(op.pan.start)
      return
    }
    scene.current?.render(d.world, { ...options, sound: false })
    setHint('')
    if (cancelled) return
    if (op.patch && op.handle) d.patchStep(op.handle.id, op.patch)
    if (op.options) d.setOptions(op.options)
    if (!op.moving && op.actor !== undefined) {
      const a = d.world.actors.find((a) => a.id === op.actor)!
      d.notify(
        (op.actor === 1 ? '主角' : '目标 ' + (op.actor - 99)) +
          '　生命 ' +
          a.hp +
          ' / ' +
          a.maxHp +
          '　X ' +
          display(a.x) +
          '　Z ' +
          display(a.z),
      )
    }
  }
  async function audio() {
    if (!scene.current) return
    if (d.sound) {
      scene.current.audio.disable()
      d.setSound(false)
    } else {
      try {
        await scene.current.audio.enable()
        d.setSound(true)
      } catch {
        d.notify('当前浏览器无法启动音频', 'error')
      }
    }
  }
  const { stats } = d.world
  const ruleName = trainingLabel(d.drill)
  const local = d.world.hero.cast?.frame ?? d.frame
  const hold = d.rehearsal.clock.holdAt(d.frame)
  // Prefer the author's selection. Otherwise use the first shake that actually fired in this rehearsal.
  const shakeId = useMemo(() => {
    if (d.command?.op === 'CameraShake') return d.selection[0]
    for (const id of d.rehearsal.cues.keys()) if (d.skill.steps[id]?.op === 'CameraShake') return id
  }, [d.command, d.selection, d.skill, d.rehearsal])
  return (
    <>
      <div className="canvas-wrap" data-view={displayOptions.top ? 'xz' : 'game'}>
        <canvas
          ref={canvas}
          inert={d.reviewing}
          aria-label={
            d.display.top ? 'XZ 顶视图，拖动空白处平移，滚轮缩放' : '战斗预览，可拖动角色和判定区域的控制点'
          }
          onDoubleClick={(e) => {
            if (!d.display.top) return
            const rect = e.currentTarget.getBoundingClientRect(),
              x = e.clientX - rect.left,
              y = e.clientY - rect.top
            if (!scene.current?.actorAt(x, y) && !scene.current?.hitHandle(x, y)) setCamera(home)
          }}
          onPointerLeave={() => {
            if (coords.current) coords.current.hidden = true
          }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={(e) => up(e)}
          onPointerCancel={(e) => up(e, true)}
          onLostPointerCapture={(e) => up(e, true)}
        />
        {!d.reviewing && (
          <ViewTools
            d={d}
            health={health}
            setHealth={setHealth}
            numbers={numbers}
            setNumbers={setNumbers}
            effects={effects}
            setEffects={setEffects}
            motion={motion}
            setMotion={setMotion}
            zoom={zoom}
            setZoom={setZoom}
            camera={camera}
            zoomMap={(factor) => setCamera((c) => zoomAt(c, c, c.zoom * factor))}
            resetCamera={() => setCamera(home)}
            fit={() => {
              const view = scene.current!
              setCamera(fitProjection(view.width, view.height, d.world, ranges))
            }}
          />
        )}
        {!d.reviewing && <RangeReadout d={d} ranges={ranges} />}
        {displayOptions.top && <output className="xz-coords" ref={coords} aria-live="off" hidden />}
        <div className="meters">
          <button onClick={() => d.setTab('log')} title="查看逐帧战斗日志">
            <Target size={14} />
            <span>命中</span>
            <b>{stats.hits}</b>
            <i />
            <Swords size={14} />
            <span>伤害</span>
            <b>{stats.damage}</b>
            {stats.healed > 0 && (
              <>
                <i />
                <span>治疗</span>
                <b className="heal-total">{stats.healed}</b>
              </>
            )}
          </button>
          {d.reviewing ? (
            <button className="review-stop" onClick={() => d.setPlaying(false)}>
              <Pause size={13} /> 结束慢看
            </button>
          ) : shakeId && (!d.display.top || d.command?.op === 'CameraShake') ? (
            <button
              className="quick-shake"
              data-off={!motion}
              aria-label={motion ? '预览区试震' : '开启震屏并试震'}
              title={
                (motion ? '试震 · ' : '开启震屏与推近，并试震 · ') +
                nameOf(d.skill.steps[shakeId]) +
                ' · 保持当前世界帧'
              }
              onClick={() => d.auditionShake(shakeId)}
            >
              {motion ? <Vibrate size={14} /> : <VibrateOff size={14} />}
              {motion ? (
                d.display.top ? (
                  '游戏视角试震'
                ) : (
                  '试震'
                )
              ) : (
                <>
                  <span>震屏已关 · </span>开启并试震
                </>
              )}
            </button>
          ) : null}
          {d.world.hero.cast?.endReason === 'hit' ? (
            <button className="broken" title="查看受击时机" onClick={() => d.setTab('log')}>
              受击打断
            </button>
          ) : d.world.hero.cast?.endReason === 'interrupt' ? (
            <small>强制打断</small>
          ) : d.world.hero.cast?.active &&
            d.world.hero.cast.spans.some((sp) => sp.step.op === 'ArmorWindow') ? (
            <small>霸体中</small>
          ) : d.world.hero.cast?.active &&
            d.world.hero.cast.spans.some((sp) => sp.step.op === 'GuardWindow') ? (
            <small>格挡中</small>
          ) : d.world.hero.cast?.active &&
            d.world.hero.cast.cancelPoint &&
            (d.world.canCancel(d.world.hero, 'move') || d.world.canCancel(d.world.hero, 'skill')) ? (
            <button
              className="cancel-ready"
              title="定位取消点"
              onClick={() => {
                d.setTab('timeline')
                d.jump(d.world.hero.cast!.cancelPoint!.id)
              }}
            >
              {d.world.canCancel(d.world.hero, 'move')
                ? d.world.canCancel(d.world.hero, 'skill')
                  ? '可移动 · 接招'
                  : '可移动'
                : '仅可接招'}
            </button>
          ) : null}
          {ruleName && (
            <button className="training-label" title="修改训练参数" onClick={() => d.open({ kind: 'drill' })}>
              {ruleName}
            </button>
          )}
          {hint ? (
            <small>{hint}</small>
          ) : d.rehearsal.incomplete ? (
            <small title="超过预演预算，结果轨和时间映射可能不完整。可用命令行 simulate 核对。">
              预演受限
            </small>
          ) : !d.world.hero.cast?.active && d.world.pending ? (
            <small title="动作已结束，继续观察投射物和持续状态">动作已结束 · 结算中</small>
          ) : hold ? (
            <small className="pose-hold" title="世界帧继续，施法者仍停在同一动作帧">
              动作 F{hold.action} · 停留 {d.frame - hold.world}/{hold.ticks}
            </small>
          ) : d.world.hero.cast?.active && d.world.hero.cast.rate !== 1 ? (
            <small title="当前施法的动作倍率，世界时间正常推进">
              动作 F{local} · {d.world.hero.cast.rate}×
            </small>
          ) : local !== d.frame && d.world.hero.cast?.active ? (
            <small title="变速、命中停顿或切换阶段会改变动作帧与世界帧的对应关系">
              动作 {asFrames(local)} F
            </small>
          ) : null}
          {d.drill.positions?.length ? (
            <button
              onClick={() => {
                const { positions, ...cfg } = d.drill
                d.setOptions(cfg)
              }}
            >
              <RotateCcw size={13} />
              复位站位
            </button>
          ) : null}
        </div>
      </div>
      <div className="playback">
        <div className="group transport">
          <Tool icon={RotateCcw} label="从头播放 (R)" onClick={() => d.start(true)} />
          <Tool
            icon={SkipBack}
            label="上一帧 (←)"
            disabled={d.frame <= 0}
            onClick={() => d.seek(d.frame - 1)}
            size={15}
          />
          <Tool
            icon={d.playing ? Pause : Play}
            label={d.playing ? '暂停 (空格)' : '播放 (空格)'}
            className="main-play"
            onClick={() => d.start()}
          />
          <Tool
            icon={SkipForward}
            label="下一帧 (→)"
            disabled={d.frame === d.duration - 1}
            onClick={() => d.seek(d.frame + 1)}
            size={15}
          />
          <Tool
            icon={Repeat2}
            label="循环播放"
            active={d.loop}
            disabled={d.reviewing}
            onClick={() => d.setLoop(!d.loop)}
          />
        </div>
        <span className="divider" />
        <div className="frame-display" title="世界时间，包括命中停顿与额外模拟。下方时间轴按动作帧定位。">
          <span>世界</span>
          <NumberBox name="当前世界帧" small min={0} max={d.duration - 1} value={d.frame} onChange={d.seek} />
          <i>/</i> {asFrames(d.duration)} <span>帧</span>
        </div>
        <input
          className="scrub"
          type="range"
          min={0}
          max={Math.max(1, d.duration - 1)}
          value={d.frame}
          aria-label="世界时间进度"
          onChange={(e) => d.seek(+e.target.value)}
          style={{ '--played': (100 * d.frame) / Math.max(1, d.duration - 1) + '%' } as React.CSSProperties}
        />
        <div className="group play-far">
          <Choice
            name="播放速度"
            value={String(d.rate)}
            options={[
              ['0.1', '0.1×'],
              ['0.25', '0.25×'],
              ['0.5', '0.5×'],
              ['1', '1.0×'],
              ['1.5', '1.5×'],
              ['2', '2.0×'],
            ]}
            onChange={(v) => d.setRate(+v)}
          />
          <Tool label={d.sound ? '静音' : '开启声音'} icon={d.sound ? Volume2 : VolumeX} onClick={audio} />
        </div>
      </div>
    </>
  )
}
