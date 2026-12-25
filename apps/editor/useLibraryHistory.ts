import { useRef } from 'react'
import { refreshLinks, type Shelf } from './projectileBank'
import type { Library } from './doc'

export function useLibraryHistory(library: Library, prototypes: Shelf) {
  const past = useRef<Library[]>([]),
    future = useRef<Library[]>([])
  const coalescing = useRef({ key: '', time: 0 })

  function breakGroup() {
    coalescing.current.key = ''
  }
  function clearHistory() {
    past.current = []
    future.current = []
    breakGroup()
  }

  function record(key: string) {
    const now = performance.now()
    if (!key || key !== coalescing.current.key || now - coalescing.current.time > 700) {
      past.current.push(library)
      if (past.current.length > 80) past.current.shift()
    }
    coalescing.current = { key, time: now }
    future.current = []
  }
  function restore(back: boolean) {
    const [from, to] = back ? [past.current, future.current] : [future.current, past.current]
    const old = from.at(-1)
    if (!old) return

    // Keep both stacks intact if a linked prototype can no longer be restored.
    const state = refreshLinks(old, prototypes)
    from.pop()
    to.push(library)

    breakGroup()
    return state
  }
  return {
    clearHistory,
    breakGroup,
    record,
    restore,
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
  }
}
