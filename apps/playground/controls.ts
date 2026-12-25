import type { InputKey } from '../../packages/runtime'
import type { SkillButtons, Training } from './training'
import { movement, type Binding } from './shortcuts'

export type Action = 'attack' | 'basic' | 'counter' | 'dodge'
type Handlers = {
  paused(): boolean
  selected(): number
  basic(): number
  counter(): number
  shortcut(code: string): Binding | undefined
  cycle(delta: number): void
  cycleEnemies(): void
  settings(): void
  reset(): void
  boxes(): void
  combo(): void
  incoming(): void
}

export function controls(handlers: Handlers) {
  const stick = document.getElementById('stick')!
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-action]'))
  const held = new Map<number | string, 'dodge' | number>()
  const skills: SkillButtons = { held: new Set() }
  const tapped = new Set<InputKey>()
  const keys = new Map<string, number>()
  const down: InputKey[] = []
  const motion = { x: 0, z: 0 }
  let pointer: number | undefined

  function paintHeld() {
    for (const button of buttons) {
      const action = button.dataset.action
      const active = Array.from(held.values()).includes(resolve(action as Action))
      button.classList.toggle('pressed', active)
    }
  }
  function resolve(key: Action | number) {
    if (key === 'basic') return handlers.basic()
    return key === 'attack' ? handlers.selected() : key === 'counter' ? handlers.counter() : key
  }
  function tap(key: Action | number) {
    const action = resolve(key)
    if (typeof action === 'number') skills.pressed = action
    else tapped.add(action)
    return action
  }
  function press(source: number | string, key: Action | number) {
    held.set(source, tap(key))
    paintHeld()
  }
  function release(source: number | string) {
    if (held.delete(source)) paintHeld()
  }
  function move(x: number, z: number) {
    const length = Math.max(1, Math.hypot(x, z))
    motion.x = x / length
    motion.z = z / length
    stick.style.setProperty('--x', motion.x * 65 + '%')
    stick.style.setProperty('--y', motion.z * 65 + '%')
    stick.classList.toggle('active', Boolean(x || z))
    const vector = [-z, -x, z, x]
    vector.forEach((v, i) => stick.children[i].classList.toggle('pressed', v > 0))
  }
  function keyboardMove() {
    if (pointer !== undefined) return
    const active = new Set(keys.values())
    move(+active.has(3) - +active.has(1), +active.has(2) - +active.has(0))
  }
  function joystick(e: PointerEvent) {
    if (e.pointerId !== pointer) return
    const r = stick.getBoundingClientRect()
    const normalize = (n: number) => (Math.abs(n) < r.width * 0.065 ? 0 : n / (r.width * 0.34))
    move(normalize(e.clientX - r.left - r.width / 2), normalize(e.clientY - r.top - r.height / 2))
  }
  function lift(e: PointerEvent) {
    if (e.pointerId !== pointer) return
    pointer = undefined
    keyboardMove()
  }
  stick.addEventListener('pointerdown', (e) => {
    if (pointer !== undefined || e.button !== 0 || handlers.paused()) return
    e.preventDefault()
    pointer = e.pointerId
    stick.setPointerCapture(pointer)
    joystick(e)
  })
  stick.addEventListener('pointermove', joystick)
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    stick.addEventListener(type, lift)

  for (const button of buttons) {
    const key = button.dataset.action as Action
    button.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || handlers.paused()) return
      e.preventDefault()
      button.setPointerCapture(e.pointerId)
      press(e.pointerId, key)
    })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      button.addEventListener(type, (e) => release(e.pointerId))
    }
    button.addEventListener('click', (e) => {
      if (e.detail === 0 && !handlers.paused()) tap(key)
    })
  }

  window.addEventListener('keydown', (e) => {
    if (handlers.paused() || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return
    if (
      e.target instanceof HTMLElement &&
      (e.target.isContentEditable || e.target.matches('input, select, textarea'))
    )
      return
    const code = e.code
    if (code === 'Tab') {
      e.preventDefault()
      if (!e.repeat) {
        if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur()
        handlers.cycle(e.shiftKey ? -1 : 1)
      }
      return
    }
    if (Object.hasOwn(movement, code)) {
      e.preventDefault()
      if (!e.repeat) {
        keys.set(code, movement[code])
        keyboardMove()
      }
      return
    }
    const binding = handlers.shortcut(code)
    if (code !== 'Escape' && code !== 'KeyR' && binding === undefined) return
    e.preventDefault()
    if (e.repeat) return
    if (code === 'KeyR') handlers.reset()
    else if (code === 'Escape') handlers.settings()
    else if (
      typeof binding === 'number' ||
      binding === 'basic' ||
      binding === 'counter' ||
      binding === 'dodge'
    )
      press(code, binding)
    else if (binding) handlers[binding]()
  })
  window.addEventListener('keyup', (e) => {
    release(e.code)
    if (keys.delete(e.code)) keyboardMove()
  })

  function clear() {
    pointer = undefined
    keys.clear()
    held.clear()
    skills.pressed = undefined
    skills.held.clear()
    tapped.clear()
    move(0, 0)
    paintHeld()
  }
  window.addEventListener('blur', clear)
  document.addEventListener('visibilitychange', clear)

  function step(game: Training) {
    // Latch very short taps for one tick even if both DOM events precede the next animation frame.
    down.length = 0
    skills.held.clear()
    for (const key of held.values()) {
      if (typeof key === 'number') skills.held.add(key)
      else if (!down.includes(key)) down.push(key)
    }
    for (const key of tapped) if (!down.includes(key)) down.push(key)
    game.tick(motion, down, tapped, skills)
    skills.pressed = undefined
    tapped.clear()
  }
  return { step, clear }
}
