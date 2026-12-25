import { TICKS, touches, JOBS, JOB_NAMES } from '../../packages/runtime'
import jobKits from '../../content/jobs.json'
import { iconUrl, prepareArt } from '../../packages/renderer/sprites'
import { readArt } from '../artStorage'
import { Scene, type SceneOptions } from '../../packages/renderer/scene'
import { controls, type Action } from './controls'
import {
  shortcuts,
  readLayout,
  equip,
  label,
  demoRoute,
  switchProfile,
  type Profile,
  type Layout,
} from './shortcuts'
import { playerStorage } from '../loadoutStorage'
import { loadoutPanel } from './loadout-panel'
import { draggableSkills } from './drag'
import { fireHud } from './fire-hud'
import { castHud, markSkill } from './cast-hud'
import { modeName } from './cast-state'
import { Training, type Setup } from './training'
import { enemyModes, protectionModes, type EnemyMode } from './enemy-ai'
import './play.css'
import './cast-hud.css'

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const scene = new Scene(get<HTMLCanvasElement>('scene'))
const render: SceneOptions = { game: true, boxes: false, health: true, numbers: true, sound: true }
// Reserve the column even between casts. Opening a description must not move the camera.
function fitCastGuide() {
  render.leftInset =
    innerWidth > innerHeight && innerHeight <= 510 ? get('cast-group').getBoundingClientRect().right : 0
}
window.addEventListener('resize', fitCastGuide)
fitCastGuide()
const dialog = get<HTMLDialogElement>('setup')
const professions = get<HTMLDialogElement>('professions')
const slots = get('slots')
const tooltip = get('tooltip')
const audio = get('audio')
const amount = new Intl.NumberFormat('zh-CN')
const actions = Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-action]'))
const status = get('notice')
const streak = get('streak')
let noticeTimeout = 0
let readyNotice = false

function notify(message: string, untilRelease = false) {
  clearTimeout(noticeTimeout)
  readyNotice = untilRelease
  status.textContent = message
  noticeTimeout = window.setTimeout(() => {
    status.textContent = ''
  }, 1750)
}

import { buildVersion, reloadProgram } from '../reload'
get('build').textContent =
  'BattleKit ' + buildVersion + (location.protocol === 'blob:' ? ' · 编辑器快照' : '')
get('refresh').addEventListener(
  'click',
  () => void reloadProgram().catch(() => notify('刷新失败，请重新打开页面')),
)
const preset = document.querySelector<HTMLMetaElement>('meta[name="battlekit-skill"]')?.content
const startSkill = () => location.hash || (preset ? '#skill=' + preset : '')
const createTraining = () => new Training(startSkill(), notify)
let game = createTraining()
const cameraButton = get<HTMLButtonElement>('motion')
const cameraSetting = get<HTMLInputElement>('motion-setting')
const systemMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
// Linked previews inherit the editor's explicit camera state. Standalone sessions follow the OS
// until the player changes their view. Never write the display state into an authored skill.
function syncCamera(enabled: boolean | undefined) {
  render.motion = enabled
  const active = enabled ?? !systemMotion.matches
  cameraSetting.checked = active
  cameraButton.setAttribute('aria-pressed', String(active))
  cameraButton.title = active ? '关闭震屏与推近' : '开启震屏与推近'
}
function previewCamera() {
  syncCamera('previewMotion' in game.book ? game.book.previewMotion : undefined)
}
previewCamera()
systemMotion.addEventListener('change', () => syncCamera(render.motion))
cameraButton.addEventListener('click', () => {
  syncCamera(!cameraSetting.checked)
  notify(cameraSetting.checked ? '已开启震屏与推近' : '已关闭震屏与推近')
})
cameraSetting.addEventListener('input', () => syncCamera(cameraSetting.checked))
const storage = playerStorage()
const arena = get('arena')
arena.inert = true
let layout: Layout
let bar: ReturnType<typeof shortcuts>
const fire = fireHud(arena, combo)
const paintCast = castHud(get('cast-hud'), skillKey)
const input = controls({
  selected: () => game.book.index,
  basic: () => game.basic.slot,
  counter: () => game.counter.slot,
  shortcut: (code) => bar.byCode.get(code),
  cycle(delta) {
    const order = bar.cycle
    if (!order.length) return
    const i = order.indexOf(game.book.index)
    pick(order[i < 0 ? (delta === 1 ? 0 : order.length - 1) : (i + delta + order.length) % order.length])
  },
  cycleEnemies() {
    const index = enemyModes.findIndex((item) => item.id === game.enemyMode)
    switchEnemies(enemyModes[(index + 1) % enemyModes.length].id)
  },
  reset,
  settings,
  boxes,
  combo,
  incoming: () => game.attackHero(),
  paused: () => arena.inert || dialog.open || professions.open || panel.open || document.hidden,
})
let selected = -1
const panel = get<HTMLDialogElement>('loadout')
const editBar = loadoutPanel(panel, applyLayout)
const stopDrag = draggableSkills(
  slots,
  (id, to) => {
    const updated = structuredClone(layout)
    if (updated.ids[to] === id) return
    equip(updated, to, id)
    applyLayout(updated)
  },
  () => {
    tooltip.hidden = true
  },
)
function openBar(position = layout.ids.indexOf(game.current.skill.id)) {
  input.clear()
  stopDrag()
  tooltip.hidden = true
  editBar(game, layout, position)
}
get('layout-open').onclick = () => openBar()
const profileNames = { ...JOB_NAMES, mixed: '混搭' }
const styles = {
  swordsman: '长剑 · 蓄势与破阵',
  assassin: '双刃 · 追击与毒伤',
  archer: '长弓 · 蓄射与布阵',
  mage: '法杖 · 元素与结界',
  mixed: '自由组合 · 随技能切换角色',
}
function available(profile: Profile) {
  return (
    profile === 'mixed' ||
    jobKits[profile].ids.every((id) => game.book.entries.some((e) => e.program.id === id))
  )
}
function initialLayout() {
  const raw = storage.read()
  const saved = readLayout(raw, game.book.entries)
  const preview = startSkill()
  const job = game.current.skill.job
  // A preview keeps its own selection. Don't replace the user's stored deck just by opening a link.
  if (!preview && !raw && available('swordsman')) return switchProfile(saved, 'swordsman', game.book.entries)
  if (preview && job && available(job) && !saved.ids.includes(game.current.skill.id))
    return switchProfile(saved, job, game.book.entries)
  if (saved.profile && !available(saved.profile)) return switchProfile(saved, 'mixed', game.book.entries)
  return saved
}
function bindLayout(next?: Layout) {
  const initial = !next
  next ??= initialLayout()
  layout = next
  const profile = layout.profile ?? 'mixed'
  if (initial && !startSkill() && profile !== 'mixed') {
    const first = layout.ids
      .map((id) => game.book.entries.findIndex((e) => e.program.id === id))
      .find((i) => i >= 0)
    if (first !== undefined) game.book.index = first
  }
  game.profile = profile === 'mixed' ? undefined : profile
  if (initial && (!startSkill() || !game.current.skill.job || game.profile === game.current.skill.job))
    game.reset()
  const jobButton = get<HTMLButtonElement>('job-open')
  jobButton.querySelector('span')!.textContent = profileNames[profile]
  jobButton.dataset.profile = profile
  jobButton.disabled = !JOBS.some(available)
  bar = shortcuts(game.book.entries, layout)
  game.setCombo(demoRoute(layout))
  fillSlots()
  paintHud()
}
get('job-close').onclick = () => professions.close()
get('job-open').onclick = () => {
  input.clear()
  stopDrag()
  tooltip.hidden = true
  const list = get('job-list')
  list.replaceChildren()
  for (const profile of [...JOBS, 'mixed'] as const) {
    if (!available(profile)) continue
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.profile = profile
    button.setAttribute('aria-pressed', String(profile === layout.profile))
    const icon = document.createElement('img')
    icon.src = iconUrl(profile === 'mixed' ? 'ember_dash' : jobKits[profile].basic)
    icon.alt = ''
    const name = document.createElement('strong')
    name.textContent = profileNames[profile]
    const detail = document.createElement('small')
    detail.textContent = styles[profile]
    button.append(icon, name, detail)
    button.onclick = () => {
      professions.close()
      if (profile === layout.profile) return
      const next = switchProfile(layout, profile, game.book.entries)
      const first = next.ids
        .map((id) => game.book.entries.findIndex((e) => e.program.id === id))
        .find((i) => i >= 0)
      if (first !== undefined) game.book.index = first
      game.profile = profile === 'mixed' ? undefined : profile
      game.reset()
      applyLayout(next, '已切换到' + profileNames[profile])
    }
    list.append(button)
  }
  professions.showModal()
  list.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus()
}
function applyLayout(next: Layout, success = '技能栏和键位已保存') {
  input.clear()
  bindLayout(next)
  void storage.save(JSON.stringify(next)).then((saved) => {
    if (layout === next) notify(saved ? success : '无法写入本地，仅本次试玩生效')
  })
}
function refreshKeys() {
  const keys = layout.controls
  const directions = 'WASD、方向键'
  get('stick').setAttribute('aria-label', '移动摇杆，可用 WASD 或方向键')
  for (const button of actions) {
    const id = button.dataset.action
    if (id !== 'counter' && id !== 'dodge' && id !== 'basic') continue
    button.setAttribute('aria-keyshortcuts', keys[id])
    setText(button.querySelector('kbd')!, label(keys[id]))
    if (id === 'basic') delete button.dataset.job
    else button.title = '按 ' + label(keys[id]) + (id === 'counter' ? ' 影遁反击' : ' 闪避')
  }
  get('boxes').title = '显示判定区域 (' + label(keys.boxes) + ')'
  aiBar.querySelector('span')!.title = '按 ' + label(keys.cycleEnemies) + ' 循环切换敌方 AI'
  aiButtons.forEach((button, i) => {
    button.title = enemyModes[i].help + ' (' + label(keys.cycleEnemies) + ')'
  })
  paintEnemies()
  setText(
    get('control-help'),
    directions +
      ' 或摇杆移动。' +
      label(keys.basic) +
      ' 普攻，' +
      label(keys.counter) +
      ' 反击，' +
      label(keys.dodge) +
      ' 闪避，' +
      label(keys.incoming) +
      ' 模拟受击，' +
      label(keys.cycleEnemies) +
      ' 切换敌方 AI，' +
      label(keys.boxes) +
      ' 显示判定。',
  )
}
function skillKey(slot: number) {
  if (slot === game.basic.slot) return label(layout.controls.basic)
  return bar.bySlot[slot]?.label ?? (slot === game.counter.slot ? label(layout.controls.counter) : '')
}

function setText(el: Element, value: string) {
  if (el.textContent !== value) el.textContent = value
}

const indicators: { button: HTMLButtonElement; timer: HTMLElement; tenths: number }[] = []
let castingSlot = -1
let followSlot = -1
function fillSlots() {
  indicators.length = 0
  castingSlot = followSlot = -1
  slots.replaceChildren()
  slots.style.setProperty('--dividers', String(bar.dividers))
  slots.style.setProperty('--count', String(bar.order.length))
  back.hidden =
    !window.opener &&
    !/^#(skill|book)=/.test(location.hash) &&
    !document.referrer &&
    location.protocol !== 'blob:'
  fire.bind(game, layout.controls.combo)
  get('origin').textContent = game.book.linked ? '编辑器' : preset ? '自定义' : '编辑中'
  refreshKeys()
  for (const { slot: i, position, label, key: binding, color, divider } of bar.order) {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.place = String(position)
    button.style.setProperty('--accent', color)
    if (divider) button.classList.add('divider')
    const key = document.createElement('kbd')
    key.textContent = label
    key.setAttribute('aria-hidden', 'true')
    button.append(key)
    slots.append(button)
    if (i < 0) {
      button.classList.add('empty')
      button.title = label + ' · 点击放入技能'
      button.setAttribute('aria-label', label + ' 空槽，点击放入技能')
      button.onclick = () => openBar(position)
      continue
    }
    const { skill, guide, followPress } = game.book.entries[i]
    button.dataset.skillId = button.dataset.offer = skill.id
    button.setAttribute('aria-label', skill.name)
    markSkill(button, game.book.entries[i])
    button.setAttribute('aria-keyshortcuts', binding)
    const icon = document.createElement('img')
    icon.src = iconUrl(skill.icon)
    icon.alt = ''
    icon.draggable = false
    button.prepend(icon)
    const timer = document.createElement('span')
    timer.className = 'slot-cooldown'
    timer.hidden = true
    timer.setAttribute('aria-hidden', 'true')
    button.append(timer)
    if (skill.ultimate) {
      const star = document.createElement('i')
      star.className = 'ultimate-mark'
      star.setAttribute('aria-hidden', 'true')
      button.append(star)
    }
    indicators[i] = { button, timer, tenths: 0 }
    function explain() {
      tooltip.querySelector('strong')!.textContent = (skill.ultimate ? '奥义 · ' : '') + skill.name
      tooltip.querySelector('p')!.textContent = skill.description ?? '持续 ' + skill.duration + ' 帧'
      const next = bar.bySlot[i]?.next
      get('slot-help').textContent =
        (guide?.hold || guide?.release
          ? '按住 ' + label + ' ' + modeName[guide.mode]
          : '按 ' + label + ' 直接施放') +
        (followPress ? ' · 按提示再按 ' + label + ' 接段' : '') +
        ' · 点击选中 · 拖动换位' +
        (next === undefined ? '' : ' · 可接 ' + skillKey(next) + ' ' + game.book.entries[next].skill.name)
      tooltip.hidden = false
    }
    button.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse' && !e.buttons) explain()
    })
    button.addEventListener('pointerleave', () => {
      tooltip.hidden = true
    })
    button.addEventListener('focus', () => {
      if (button.matches(':focus-visible')) explain()
    })
    button.addEventListener('blur', () => {
      tooltip.hidden = true
    })
    button.onclick = () => pick(i)
  }
  paintSelection()
}

function pick(i: number) {
  game.pick(i)
  paintSelection()
}

function combo() {
  tooltip.hidden = true
  game.toggleCombo()
}

function paintSelection() {
  selected = game.book.index
  const slot = indicators[selected]?.button
  const action = document.querySelector<HTMLButtonElement>('[data-action="attack"]')!
  const key = action.querySelector('kbd')!
  const label = skillKey(selected)
  key.textContent = label
  key.hidden = !label || (selected === game.counter.slot && !slot)
  action.title = '施放' + game.current.skill.name + (label ? '（' + label + '）' : '')
  tooltip.hidden = true
  for (const b of slots.children) b.setAttribute('aria-pressed', String(b === slot))
  slot?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  get('origin').hidden = !game.book.linked && selected !== game.book.edited
  const { skill } = game.current
  get('skill-name').dataset.current = skill.id
  get('skill-name').textContent = skill.name
  get('skill-name').title = skill.description ?? ''
  document.title = skill.name + ' · 演武场'
}

function reset() {
  input.clear()
  game.reset()
  tooltip.hidden = true
  notify('已重置训练')
}

function boxes() {
  render.boxes = !render.boxes
  get('boxes').setAttribute('aria-pressed', String(render.boxes))
  notify(render.boxes ? '判定区域已显示' : '判定区域已隐藏')
}

let requested = false
function enableSound() {
  if (!render.sound || requested) return
  requested = true
  void scene.audio.enable().catch(() => {
    if (!render.sound) return
    requested = render.sound = false
    audio.setAttribute('aria-pressed', 'false')
    notify('当前浏览器无法播放音效')
  })
}
window.addEventListener(
  'pointerdown',
  (e) => {
    if (!audio.contains(e.target as Node)) enableSound()
  },
  { capture: true },
)
window.addEventListener('keydown', enableSound, { capture: true })
audio.addEventListener('click', () => {
  render.sound = !render.sound
  audio.setAttribute('aria-pressed', String(render.sound))
  if (render.sound) enableSound()
  else {
    requested = false
    scene.audio.disable()
  }
})

const fields = Array.from(dialog.querySelectorAll<HTMLInputElement>('input[type="range"]'))
const autoIncoming = get('auto-incoming') as HTMLInputElement
const protectionHelp = get('protection-help')
const protectionOptions = protectionModes.map((mode) => {
  const option = document.createElement('label')
  const radio = document.createElement('input')
  radio.type = 'radio'
  radio.name = 'ai-protection'
  radio.value = mode.id
  radio.onchange = () => {
    protectionHelp.textContent = mode.help
  }
  option.append(radio, mode.name)
  get('protection-options').append(option)
  return { radio, mode }
})
const aiBar = get('enemy-ai')
const incomingButton = get<HTMLButtonElement>('incoming')
const aiButtons = enemyModes.map(({ id, name, help }) => {
  const button = document.createElement('button')
  button.type = 'button'
  button.dataset.mode = id
  button.textContent = name
  button.title = help
  button.onclick = () => switchEnemies(id)
  aiBar.append(button)
  return button
})
function paintEnemies() {
  for (const button of aiButtons)
    button.setAttribute('aria-pressed', String(button.dataset.mode === game.enemyMode))
  const real = game.enemyMode !== 'off'
  incomingButton.disabled = autoIncoming.disabled = real
  incomingButton.title = real ? '切回木桩后可模拟受击' : '模拟受击 (' + label(layout.controls.incoming) + ')'
  autoIncoming.parentElement!.title = real ? '启用敌方 AI 时暂停演示来袭' : ''
}
function switchEnemies(mode: EnemyMode) {
  if (mode === game.enemyMode) return
  game.setEnemyMode(mode)
  paintEnemies()
  notify(enemyModes.find((option) => option.id === mode)!.help)
}
let manual = false
function updateForm() {
  for (const f of fields) {
    f.nextElementSibling!.textContent = f.value + (f.name === 'distance' ? ' m' : '')
  }
  get('mode').textContent = manual
    ? '固定参数，切换技能后仍沿用此配置。'
    : '按当前技能推荐的数量和距离布置敌人。'
}
function populate(options: Setup) {
  for (const f of fields) f.value = String(options[f.name as keyof Setup])
  updateForm()
}
function settings() {
  input.clear()
  tooltip.hidden = true
  manual = !!game.settings
  autoIncoming.checked = game.autoIncoming
  for (const { radio, mode } of protectionOptions) {
    radio.checked = mode.id === game.aiProtection
    if (radio.checked) protectionHelp.textContent = mode.help
  }
  populate(game.settings ?? game.recommended)
  dialog.showModal()
  dialog.scrollTop = 0
}
dialog.addEventListener('input', (e) => {
  if (!(e.target instanceof HTMLInputElement) || e.target.type !== 'range') return
  manual = true
  updateForm()
})
get('recommend').addEventListener('click', () => {
  manual = false
  populate(game.recommended)
})
dialog.addEventListener('submit', (e) => {
  e.preventDefault()
  game.autoIncoming = autoIncoming.checked
  for (const { radio, mode } of protectionOptions) if (radio.checked) game.aiProtection = mode.id
  game.settings = manual
    ? (Object.fromEntries(fields.map((f) => [f.name, f.valueAsNumber])) as Setup)
    : undefined
  dialog.close()
  reset()
})
get('cancel').onclick = get('close').onclick = () => dialog.close()
get('settings').onclick = settings
get('boxes').onclick = boxes
get('reset').onclick = reset
get('incoming').onclick = () => game.attackHero()

const back = get('back')
back.onclick = () => {
  if (window.opener && !window.opener.closed) {
    window.opener.focus()
    window.close()
  } else if (history.length > 1 && document.referrer.startsWith(location.origin + '/')) history.back()
  else if (history.length === 1) window.close()
  notify('请切换回编辑器标签页')
}

// Keep the amber selection and the cyan live cast independent. Only touch the DOM on changes.
function paintSlots() {
  const slot = game.active?.slot ?? -1
  if (castingSlot !== slot) {
    indicators[castingSlot]?.button.classList.remove('casting', 'input-open')
    indicators[castingSlot]?.button.style.removeProperty('--progress')
    indicators[slot]?.button.classList.add('casting')
    castingSlot = slot
  }
  for (let i = 0; i < indicators.length; i++) {
    const item = indicators[i]
    if (!item) continue
    const remaining = game.cooldown(game.book.entries[i].program)
    const tenths = Math.ceil((remaining * 10) / TICKS)
    if (tenths === item.tenths) continue
    item.tenths = tenths
    item.timer.hidden = !tenths
    if (tenths) setText(item.timer, (tenths / 10).toFixed(1))
  }
}

const labels = { attack: '施放', basic: '普攻', counter: '反击', dodge: '闪避' }
const prompt = get('prompt')
const coarse = matchMedia('(pointer: coarse)')
function paintHud() {
  if (selected !== game.book.index) paintSelection()
  render.statusPanel = fire.paint(game)
  const { hero, stats } = game.world
  const cast = hero.cast?.active ? hero.cast : undefined
  setText(get('hp'), hero.hp + ' / ' + hero.maxHp)
  const warnings = game.warnings
  render.warnings = warnings
  paintSlots()
  setText(get('damage'), amount.format(game.score.damage))
  setText(get('hits'), amount.format(game.score.hits))
  setText(get('kills'), amount.format(stats.kills))
  if (streak.hidden !== game.streak < 2) streak.hidden = game.streak < 2
  if (!streak.hidden) setText(streak.firstElementChild!, String(game.streak))

  const upcoming = game.active?.windows.find((w) => w.start > (cast?.frame ?? -1))
  const window =
    cast?.spans.find((s) => s.step.op === 'InputWindow' && s.step.mode === 'press' && !s.accepted) ??
    cast?.spans.find((s) => s.step.op === 'InputWindow' && !s.accepted)
  const input = window?.step.op === 'InputWindow' ? window.step : undefined
  const hold = input?.mode === 'hold'
  const active = game.active
  const selectedKey = coarse.matches ? '' : skillKey(selected)
  const counterKey = label(layout.controls.counter),
    dodgeKey = label(layout.controls.dodge),
    incomingKey = label(layout.controls.incoming)
  const attackLabel = coarse.matches
    ? active === game.basic
      ? '普攻'
      : '施放'
    : skillKey(active?.slot ?? selected) || '施放'
  const press =
    input?.mode === 'press'
      ? input.input === 'dodge'
        ? coarse.matches
          ? '点闪避'
          : '按 ' + dodgeKey
        : coarse.matches
          ? '再点'
          : '再按 ' + attackLabel
      : ''
  const state = paintCast(
    game,
    press && input?.label ? press + ' · ' + input.label : press,
    indicators[castingSlot]?.button,
  )
  if (readyNotice && state?.percent !== 100) {
    status.textContent = ''
    readyNotice = false
  }
  const guided = state && !press && input?.input !== 'dodge'
  const wanted = guided ? state.action && 'attack' : input?.input === 'charge' ? 'attack' : input?.input
  const attackSelected = active === game.current && wanted === 'attack'
  const guarding = cast?.spans.some((sp) => sp.step.op === 'GuardWindow')
  const next = game.current.windows[0]
  const guard = game.counter.guard
  const threat = guard && warnings?.find((w) => touches(w.area, hero, hero.radius))
  // Player F0 executes before an impact on the next world tick.
  const frame = threat ? threat.remaining - 1 : -1
  const canGuard = guard && threat && game.canStart(game.counter.program) ? guard : undefined
  const guardNow = !!canGuard && frame >= canGuard.start && frame < canGuard.endExclusive
  const source = game.followSource
  const after = source && bar.bySlot[source.slot]?.next
  const suggested = after !== undefined && game.canStart(game.book.entries[after].program)
  let follow = -1
  let message = selectedKey ? '按 ' + selectedKey + ' 施放' : '点施放'
  if (!hero.alive) message = '等待复活'
  else if (hero.has('stun')) message = '眩晕中 · 无法行动'
  else if (hero.has('freeze')) message = '冰冻中 · 暂停行动'
  else if (!cast && hero.has('silence') && game.world.locked(hero, 'cast', game.current.program))
    message = '沉默中 · 可普攻或闪避'
  else if (guarding)
    message = state?.action
      ? '格挡中 · 松开收势'
      : game.enemyMode !== 'off'
        ? '格挡中 · 等待来袭'
        : coarse.matches
          ? '格挡中 · 点模拟受击'
          : '格挡中 · 按 ' + incomingKey + ' 测试'
  else if (guardNow) message = coarse.matches ? '现在点反击格挡' : '现在按 ' + counterKey + ' 格挡'
  else if (active === game.basic) message = '按住 ' + attackLabel + ' 连击'
  else if (press) message = coarse.matches && input?.label ? input.label : press
  else if (state?.percent !== undefined && active?.guide) {
    const release = active.guide.mode === 'channel' ? '收束' : '释放'
    const key = coarse.matches ? '' : ' ' + attackLabel
    if (state.action === '松开') message = '松开' + (coarse.matches ? '' : key + ' ') + release
    else if (state.action === '按住')
      message =
        (coarse.matches ? state.label : '按住' + key + ' ' + modeName[active.guide.mode]) +
        ' ' +
        state.percent +
        '%'
    else message = state.label
  } else if (guided && window) message = state.label
  else if (window && input) {
    const key = wanted === 'attack' ? attackLabel : coarse.matches ? '闪避' : dodgeKey
    message = hold ? '按住 ' + key : '松开 ' + key
    if (input.mode === 'hold' && input.holdTicks > 1)
      message += '  ' + Math.floor((window.hold / input.holdTicks) * 100) + '%'
  } else if (upcoming)
    message =
      upcoming.input === 'dodge'
        ? coarse.matches
          ? '准备闪避'
          : '准备按 ' + dodgeKey + ' 闪避'
        : '等待接续时机'
  else if (active?.finalStage && cast?.stage !== active.finalStage) message = '准备下一段'
  else if (game.comboStep >= 0) message = '连招演示 ' + (game.comboStep + 1) + ' / ' + game.combo.length
  else if (!cast && canGuard) message = frame >= canGuard.endExclusive ? '等待出手' : '已错过格挡'
  else if (game.cancelMove || game.cancelSkill || suggested) {
    message =
      game.cancelMove && game.cancelSkill ? '可移动或接招' : game.cancelMove ? '可移动取消' : '可接下一招'
    if (suggested) {
      follow = after
      message += ' · ' + (coarse.matches ? '' : skillKey(after) + ' ') + game.book.entries[after].skill.name
    }
  } else if (cast) message = cast.program === game.current.program ? '施放中' : '正在施放' + cast.program.name
  else if (game.cooldown(game.current.program))
    message = '冷却 ' + seconds(game.cooldown(game.current.program))
  else if (game.current === game.counter && guard)
    message = coarse.matches
      ? '点反击格挡'
      : game.enemyMode !== 'off'
        ? '按 ' + counterKey + ' 格挡来袭'
        : '按 ' + counterKey + ' 格挡 · ' + incomingKey + ' 模拟来袭'
  else if (game.current.guide?.mode === 'channel' && next)
    message = coarse.matches ? '长按引导 · 松开收束' : '按住 ' + attackLabel + ' 引导'
  else if (game.current.guide?.release)
    message = (coarse.matches ? '长按' : '按住 ' + attackLabel + ' ') + '蓄力 · 松开释放'
  else if (next)
    message =
      next.mode === 'hold' && next.input !== 'dodge'
        ? '按住 ' + attackLabel + ' 强化'
        : next.input === 'dodge'
          ? coarse.matches
            ? '施放后可点闪避'
            : '按 ' + attackLabel + ' 后可按 ' + dodgeKey + ' 闪避'
          : '连续按 ' + attackLabel + ' 接续'
  if (cast?.stage) message = cast.stage.label + ' · ' + message
  else if (cast?.spans.some((sp) => sp.step.op === 'ArmorWindow')) message = '霸体 · ' + message
  if (cast && cast.rate !== 1) message += ' · ' + cast.rate + '×'
  if (hero.alive && hero.has('root') && !hero.has('freeze') && !hero.has('stun'))
    message = '定身 · ' + message
  if (follow !== followSlot) {
    indicators[followSlot]?.button.classList.remove('follow')
    indicators[follow]?.button.classList.add('follow')
    followSlot = follow
  }
  setText(prompt, message)
  prompt.classList.toggle('wanted', !!wanted || guardNow)
  for (const button of actions) {
    const key = button.dataset.action as Action
    if (key === 'basic' && button.dataset.job !== game.job) {
      button.dataset.job = game.job
      button.title = '按 ' + label(layout.controls.basic) + ' ' + game.basic.skill.name + '，长按连击'
    }
    const wait = game.cooldown(
      key === 'attack'
        ? game.current.program
        : key === 'counter'
          ? game.counter.program
          : key === 'basic'
            ? game.basic.program
            : undefined,
    )
    const ready =
      key === 'attack'
        ? attackSelected
        : key === 'counter'
          ? guardNow
          : key === 'basic'
            ? active === game.basic && !!wanted
            : key === wanted
    const blocked = wait > 0 && !ready
    button.classList.toggle('wanted', ready)
    button.classList.toggle('cooling', blocked)
    const text = blocked
      ? seconds(wait)
      : key === 'attack' && attackSelected
        ? (state?.action ?? (hold ? '按住' : coarse.matches ? '再点' : '再按'))
        : labels[key]
    setText(button.lastElementChild!, text)
  }
}

function seconds(remaining: number) {
  return (Math.ceil((remaining * 10) / TICKS) / 10).toFixed(1) + 's'
}

const hpFill = get('health')
const hpLoss = get('health-loss')
function drawStage() {
  scene.render(game.world, render)
  const hero = game.world.hero
  const hp = 'scaleX(' + hero.hp / hero.maxHp + ')'
  const edge = 'scaleX(' + scene.healthTrails.edge(hero) / hero.maxHp + ')'
  if (hpFill.style.transform !== hp) hpFill.style.transform = hp
  if (hpLoss.style.transform !== edge) hpLoss.style.transform = edge
}

let last = performance.now()
let accumulated = 0
let raf = 0
const tick = 1000 / TICKS
function animate(now: number) {
  raf = requestAnimationFrame(animate)
  const elapsed = Math.max(0, Math.min(now - last, 100))
  last = now
  if (document.hidden || dialog.open || panel.open || professions.open) return
  accumulated += elapsed
  if (accumulated < tick) return
  while (accumulated >= tick) {
    input.step(game)
    accumulated -= tick
  }
  paintHud()
  drawStage()
}
window.addEventListener('hashchange', () => {
  input.clear()
  dialog.close()
  panel.close()
  professions.close()
  stopDrag()
  clearTimeout(noticeTimeout)
  status.textContent = ''
  tooltip.hidden = true
  const mode = game.enemyMode
  const protection = game.aiProtection
  game.setEnemyMode('off')
  game = createTraining()
  game.aiProtection = protection
  previewCamera()
  game.setEnemyMode(mode)
  if (!arena.inert) bindLayout()
})
document.addEventListener('visibilitychange', () => {
  last = performance.now()
  accumulated = 0
})
window.addEventListener('pagehide', (e) => {
  if (e.persisted) return
  cancelAnimationFrame(raf)
  clearTimeout(noticeTimeout)
  scene.dispose()
})
void storage.ready.then(() => {
  bindLayout()
  arena.inert = false
  last = performance.now()
  const embedded = document.getElementById('battlekit-art')
  if (embedded || (game.book.linked && /^https?:$/.test(location.protocol))) {
    void (async () => {
      const data = embedded ? JSON.parse(embedded.textContent ?? '') : (await readArt()).pack
      if (!data.sprites?.length) return
      const ready = await prepareArt(data)
      ready.commit()
      selected = -1
      fillSlots()
    })().catch(() => notify('无法载入特效资源，使用默认表现'))
  }
  drawStage()
  performance.mark('battlekit-interactive')
  scene.image
    .decode()
    .then(() => requestAnimationFrame(() => performance.mark('battlekit-stage')))
    .catch(() => {})
  raf = requestAnimationFrame(animate)
})
