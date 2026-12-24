// A single pointer path also handles styluses and touch. Non-drag taps retain normal button behavior.
export function draggableSkills(
  root: HTMLElement,
  drop: (id: string, position: number) => void,
  start?: () => void,
) {
  let pending: { pointer: number; id: string; x: number; y: number; from: HTMLElement } | undefined
  let ghost: HTMLImageElement | undefined
  let over: HTMLElement | undefined
  let ignoreClick = false
  // A fast touch drag can leave a native fling active and consume the next tap on Save.
  if (root instanceof HTMLDialogElement) {
    root.addEventListener(
      'touchmove',
      (e) => {
        if (pending && e.cancelable) e.preventDefault()
      },
      { passive: false },
    )
  }
  function locate(e: PointerEvent) {
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-place]')
    const target = hit && root.contains(hit) ? hit : undefined
    if (over !== target) {
      over?.classList.remove('drop-ready')
      over = target
      over?.classList.add('drop-ready')
    }
  }
  function stop() {
    if (!pending) return
    const { from, pointer } = pending
    pending = undefined
    from.classList.remove('drag-source')
    over?.classList.remove('drop-ready')
    over = undefined
    ghost?.remove()
    ghost = undefined
    if (root.hasPointerCapture(pointer)) root.releasePointerCapture(pointer)
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', end)
    window.removeEventListener('pointercancel', cancel)
    window.removeEventListener('blur', stop)
  }
  function cancel(e: PointerEvent) {
    if (e.pointerId === pending?.pointer) stop()
  }
  function move(e: PointerEvent) {
    if (!pending || e.pointerId !== pending.pointer) return
    if (!ghost) {
      if (Math.hypot(e.clientX - pending.x, e.clientY - pending.y) < 6) return
      const icon = pending.from.querySelector('img')
      if (!icon) return stop()
      root.setPointerCapture(e.pointerId)
      ghost = icon.cloneNode(false) as HTMLImageElement
      ghost.className = 'drag-ghost'
      ghost.alt = ''
      ;(root instanceof HTMLDialogElement ? root : document.body).append(ghost)
      pending.from.classList.add('drag-source')
      start?.()
    }
    ghost.style.transform = 'translate3d(' + e.clientX + 'px,' + e.clientY + 'px,0)'
    locate(e)
  }
  function end(e: PointerEvent) {
    if (!pending || pending.pointer !== e.pointerId) return
    if (!ghost) return stop()
    locate(e)
    const position = over?.dataset.place
    const id = pending.id
    ignoreClick = true
    stop()
    if (position !== undefined) drop(id, Number(position))
  }
  root.addEventListener('pointerdown', (e) => {
    ignoreClick = false
    if (e.button !== 0 || pending || !(e.target instanceof Element)) return
    const from = e.target.closest<HTMLElement>('[data-offer]')
    if (!from?.dataset.offer) return
    // On the battle HUD a finger pans the bar. In settings, touch the icon to drag.
    if (e.pointerType === 'touch' && (!(root instanceof HTMLDialogElement) || !e.target.closest('img')))
      return
    pending = { pointer: e.pointerId, id: from.dataset.offer, x: e.clientX, y: e.clientY, from }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', cancel)
    window.addEventListener('blur', stop)
  })
  root.addEventListener(
    'click',
    (e) => {
      if (!ignoreClick || !e.detail) return
      ignoreClick = false
      e.preventDefault()
      e.stopImmediatePropagation()
    },
    true,
  )
  return stop
}
