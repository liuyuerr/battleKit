import { iconUrl } from '../../packages/renderer/sprites'
import { JOB_NAMES } from '../../packages/schema/model'
import type { Training } from './training'
import { markSkill } from './cast-hud'
import { modeName } from './cast-state'
import { draggableSkills } from './drag'
import {
  type Binding,
  type Layout,
  controlsList,
  controlNames,
  defaultLayout,
  demoRoute,
  equip,
  keyOf,
  keyName,
  label,
  movement,
  nextId,
  rebind,
  rows,
} from './shortcuts'
import './loadout.css'

function button(name: string, css: string, action: () => void) {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = css
  b.setAttribute('aria-label', name)
  b.title = name
  b.onclick = action
  return b
}
function text(tag: string, value: string) {
  const el = document.createElement(tag)
  el.textContent = value
  return el
}
function icon(id: string) {
  const el = new Image()
  el.src = iconUrl(id)
  el.alt = ''
  el.draggable = false
  return el
}

export function loadoutPanel(dialog: HTMLDialogElement, apply: (layout: Layout) => void) {
  dialog.innerHTML = `
    <div class="load-head">
      <h2 id="loadout-title">技能与键位</h2>
      <nav aria-label="配置类别">
        <button id="load-skills" type="button" aria-pressed="true">技能栏</button>
        <button id="load-keys" type="button" aria-pressed="false">操作键</button>
      </nav>
      <button id="load-close" aria-label="关闭键位设置" type="button">×</button>
    </div>
    <section id="load-body">
      <div class="load-bank">
        <div class="load-line"><h3>技能库 <small id="load-count"></small></h3><input type="search" aria-label="搜索可装备技能" placeholder="搜索技能" autocomplete="off" id="load-query"></div>
        <div id="load-library"></div>
      </div>
      <div class="load-side">
        <div class="load-line"><h3>技能槽 <small id="load-total"></small></h3><span>点键帽改键 · 拖动图标换位</span></div>
        <div id="load-grid"></div>
        <div class="load-inspect">
          <div class="load-line"><h3 id="load-focus"></h3><button id="load-remove" type="button">移出技能</button></div>
          <div class="load-route">
            <button id="load-next" type="button"></button>
            <button id="load-unlink" type="button" aria-label="取消下一招" title="取消下一招">×</button>
            <button id="load-demo" type="button" title="连招演示从此招开始">设为演示起手</button>
          </div>
        </div>
      </div>
    </section>
    <section id="load-actions" hidden>
      <div class="load-line"><h3>移动与战斗</h3><span>WASD / 方向键移动 · R 重置</span></div>
      <div id="load-commands"></div>
      <p>Tab 切换选择，Shift + Tab 反向切换。Esc 关闭当前窗口或取消改键。</p>
      <p id="load-path"></p>
    </section>
    <div id="load-info" role="status"></div>
    <div class="load-foot">
      <button type="button" id="load-default">恢复默认</button>
      <button type="button" id="load-cancel">取消</button>
      <button type="button" id="load-save">保存设置</button>
    </div>`
  const get = <T extends HTMLElement = HTMLElement>(id: string) => dialog.querySelector<T>('#load-' + id)!
  const bank = get('library'),
    grid = get('grid'),
    actions = get('commands')
  const query = get<HTMLInputElement>('query'),
    info = get('info')
  let game: Training
  let draft: Layout
  let selected = 0
  let listening: Binding | undefined
  let linking = false
  let skillTab = true
  const items = new Map<string, Training['current']>()
  const name = (id: string) => items.get(id)?.skill.name ?? (id ? '未载入' : '空槽')
  const key = (pos: number) => label(draft.keys[pos])
  const entryName = (binding: Binding) =>
    typeof binding === 'number' ? name(draft.ids[binding]) : controlNames[binding]

  function describe(message?: string) {
    info.classList.toggle('recording', listening !== undefined || linking)
    info.textContent =
      message ??
      (listening !== undefined
        ? '请为「' + entryName(listening) + '」按下新键，Esc 取消'
        : linking
          ? '点另一个已装备技能，设为下一招。再次点「下一招」取消。'
          : skillTab
            ? '拖图标到技能槽，或先点槽位再点技能。'
            : '点键帽改键，已占用的按键会互换。')
  }
  function listen(target: Binding) {
    linking = false
    listening = listening === target ? undefined : target
    draw()
    if (listening !== undefined) {
      const el = dialog.querySelector<HTMLElement>('.recording-key')
      el?.focus({ preventScroll: true })
    }
  }
  function keyButton(target: Binding) {
    const value = label(keyOf(draft, target))
    const b = button('修改' + entryName(target) + '的按键 ' + value, 'load-key', () => {
      if (typeof target === 'number') selected = target
      listen(target)
    })
    b.dataset.binding = String(target)
    if (value === '~') {
      b.title += '（数字 1 左侧，直接按）'
      b.classList.add('tilde')
    }
    b.classList.toggle('recording-key', listening === target)
    b.textContent = listening === target ? '…' : value
    return b
  }
  function choose(to: number) {
    listening = undefined
    if (linking) {
      const source = draft.ids[selected],
        dest = draft.ids[to]
      if (selected === to || !items.has(dest)) return describe('请选择另一个有技能的槽位')
      draft.links[source] = dest
      linking = false
      draw(name(source) + ' → ' + name(dest))
    } else {
      selected = to
      draw()
    }
  }
  function place(id: string, to: number) {
    if (!items.has(id)) return
    query.blur()
    listening = undefined
    if (linking) {
      const pos = draft.ids.indexOf(id)
      if (pos < 0) return describe('下一招需要先放入技能栏')
      return choose(pos)
    }
    equip(draft, to, id)
    selected = to
    draw(name(id) + ' 已放到 ' + key(to))
  }
  const stopDrag = draggableSkills(dialog, place)
  function library() {
    const scroll = bank.scrollTop
    bank.replaceChildren()
    const needle = query.value.trim().toLowerCase()
    let count = 0
    for (const entry of items.values()) {
      const { skill, guide } = entry
      const job = skill.job ? JOB_NAMES[skill.job] : '通用'
      if (
        needle &&
        ![
          skill.name,
          skill.id,
          job,
          guide ? modeName[guide.mode] : '',
          entry.followPress ? '连段 连招 再按' : '',
          skill.ultimate ? '大招 奥义' : '',
          skill.actionType === 'basic' ? '普攻' : '',
        ]
          .join(' ')
          .toLowerCase()
          .includes(needle)
      )
        continue
      count++
      const id = skill.id
      const pos = draft.ids.indexOf(id)
      const b = button('装备' + skill.name, 'bank-item', () => place(id, selected))
      b.dataset.offer = id
      b.classList.toggle('in-use', pos >= 0)
      b.classList.toggle('focused', draft.ids[selected] === id)
      b.title =
        job +
        ' · ' +
        (skill.ultimate ? '奥义 · ' : '') +
        skill.name +
        ' · ' +
        (skill.description || '点按或拖动装备')
      b.append(icon(skill.icon), text('span', skill.name))
      markSkill(b, entry)
      if (pos >= 0 || game.counter.skill.id === id || game.basic.skill.id === id)
        b.append(
          text(
            'kbd',
            pos >= 0
              ? key(pos)
              : label(game.basic.skill.id === id ? draft.controls.basic : draft.controls.counter),
          ),
        )
      bank.append(b)
    }
    if (!count) bank.append(text('p', '没有匹配的技能'))
    get('count').textContent = String(count)
    bank.scrollTop = scroll
  }
  function skillsView() {
    grid.replaceChildren()
    let pos = 0
    for (const row of rows) {
      const line = document.createElement('div')
      line.className = 'load-row'
      for (let j = 0; j < row.skills.length; j++) {
        const i = pos++,
          id = draft.ids[i],
          entry = items.get(id)
        const cell = document.createElement('div')
        cell.className = 'load-cell'
        cell.dataset.place = String(i)
        cell.style.setProperty('--accent', row.color)
        cell.classList.toggle('picked', selected === i)
        cell.classList.toggle('can-link', linking && !!entry && i !== selected)
        const b = button(key(i) + ' ' + name(id), 'load-item', () => choose(i))
        if (entry) {
          b.dataset.offer = id
          b.append(icon(entry.skill.icon))
          markSkill(b, entry)
        } else b.append(text('b', '+'))
        b.append(text('span', name(id)))
        cell.append(b, keyButton(i))
        line.append(cell)
      }
      grid.append(line)
    }
    const id = draft.ids[selected],
      next = nextId(draft, id),
      equipped = items.has(id)
    get('total').textContent = draft.ids.filter((x) => items.has(x)).length + ' / ' + draft.ids.length
    get('focus').textContent = key(selected) + ' · ' + name(id)
    get<HTMLButtonElement>('remove').disabled = !id
    const setNext = get<HTMLButtonElement>('next')
    setNext.disabled = !equipped
    setNext.textContent = linking
      ? '点选下一招'
      : '下一招  ' +
        (next
          ? draft.ids.includes(next) && items.has(next)
            ? key(draft.ids.indexOf(next)) + ' · ' + name(next)
            : name(next) + '（未装备）'
          : '＋')
    setNext.setAttribute('aria-pressed', String(linking))
    get('unlink').hidden = !next
    const demo = get<HTMLButtonElement>('demo')
    demo.disabled = !equipped
    demo.textContent = draft.demo === id && equipped ? '演示起手 ✓' : '设为演示起手'
    demo.setAttribute('aria-pressed', String(draft.demo === id && equipped))
    library()
  }
  function controlsView() {
    actions.replaceChildren()
    for (const action of controlsList) {
      const row = document.createElement('div')
      row.append(text('span', controlNames[action]), keyButton(action))
      actions.append(row)
    }
    const move = document.createElement('div')
    move.append(text('span', '移动 · 固定'), text('kbd', 'WASD / ↑←↓→'))
    actions.append(move)
    const reset = document.createElement('div')
    reset.append(text('span', '重置训练 · 固定'), text('kbd', 'R'))
    actions.append(reset)
    const ids = demoRoute(draft)
    get('path').textContent =
      '连招演示  ' +
      (ids.length && ids.every((id) => items.has(id))
        ? ids.map(name).join(' → ')
        : '先设置已装备的起手和下一招')
  }
  function draw(message?: string) {
    if (skillTab) skillsView()
    else controlsView()
    describe(message)
  }
  function tab(skills: boolean) {
    skillTab = skills
    listening = undefined
    linking = false
    get('body').hidden = !skills
    get('actions').hidden = skills
    get('skills').setAttribute('aria-pressed', String(skills))
    get('keys').setAttribute('aria-pressed', String(!skills))
    draw()
  }
  get('skills').onclick = () => tab(true)
  get('keys').onclick = () => tab(false)
  query.oninput = library
  query.onfocus = () => {
    if (listening !== undefined) {
      listening = undefined
      draw()
    }
  }
  get('remove').onclick = () => {
    equip(draft, selected, '')
    linking = false
    listening = undefined
    draw('槽位已清空，按键保留')
  }
  get('next').onclick = () => {
    linking = !linking
    listening = undefined
    draw()
  }
  get('unlink').onclick = () => {
    delete draft.links[draft.ids[selected]]
    linking = false
    listening = undefined
    draw('已清除下一招提示')
  }
  get('demo').onclick = () => {
    draft.demo = draft.demo === draft.ids[selected] ? '' : draft.ids[selected]
    linking = false
    listening = undefined
    draw(draft.demo ? '演示起手已更改，按下一招顺序播放，遇到重复技能停止。' : '已关闭连招演示')
  }
  get('default').onclick = () => {
    draft = { ...defaultLayout(game.book.entries, draft.profile), saved: draft.saved }
    linking = false
    listening = undefined
    draw('已恢复默认技能和按键，保存后生效')
  }
  get('close').onclick = get('cancel').onclick = () => dialog.close()
  get('save').onclick = () => {
    dialog.close()
    apply(draft)
  }
  dialog.addEventListener('close', () => {
    stopDrag()
    listening = undefined
    linking = false
  })
  dialog.addEventListener(
    'keydown',
    (e) => {
      if (listening === undefined && !linking) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        linking = false
        listening = undefined
        draw()
        return
      }
      if (listening === undefined) return
      e.preventDefault()
      e.stopPropagation()
      if (e.repeat || e.isComposing) return
      if (e.code === 'KeyR') return describe('R 固定用于重置训练，请按其他键')
      if (Object.hasOwn(movement, e.code)) return describe('WASD 和方向键保留移动，请按其他键')
      const key = keyName(e.code)
      if (!key || e.ctrlKey || e.altKey || e.metaKey || (e.shiftKey && key !== '~'))
        return describe('请使用单个字母、数字、标点或空格。Esc 取消。')
      const target = listening,
        old = keyOf(draft, target)
      const swapped = rebind(draft, target, key)
      listening = undefined
      draw(
        entryName(target) +
          ' → ' +
          label(key) +
          (swapped === undefined ? '' : '，' + entryName(swapped) + ' 已换到 ' + label(old)),
      )
    },
    true,
  )
  return (training: Training, current: Layout, position: number) => {
    game = training
    draft = structuredClone(current)
    items.clear()
    for (const e of game.book.entries) items.set(e.skill.id, e)
    selected = position < 0 ? 0 : position
    query.value = ''
    tab(true)
    bank.scrollTop = 0
    dialog.showModal()
    get('skills').focus({ preventScroll: true })
  }
}
