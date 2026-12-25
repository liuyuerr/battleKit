import { useEffect, useMemo, useState } from 'react'
import { STORE, storeLibrary, issueText, type Library } from './doc'

export function usePersistence(library: Library, initial: { library: Library; locked?: boolean }) {
  const { list, buffLibrary } = library
  const [jsonDraft, setJsonDraft] = useState<string | null>(null)
  const [saved, setSaved] = useState(initial.library)
  const [persisted, setPersisted] = useState(false)
  // NumberBox and TextBox commit on blur. Surface Save while the user types
  // and also protect that uncommitted input against a browser reload.
  const [typing, setTyping] = useState(false)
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

  useEffect(() => {
    if (!dirty && !typing) return
    const stop = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', stop)
    return () => window.removeEventListener('beforeunload', stop)
  }, [dirty, typing])

  function write(book: Library) {
    if (initial.locked) throw new Error('原始草稿无法读取，已停止写入。请先导出技能库。')
    try {
      localStorage.setItem(STORE, storeLibrary(book))
    } catch (error) {
      setPersisted(false)
      throw new Error('保存失败，已保留本次修改。' + issueText(error))
    }
    setSaved(book)
    setJsonDraft(null)
    setPersisted(true)
  }
  return {
    saved,
    setSaved,
    persisted,
    setPersisted,
    typing,
    setTyping,
    jsonDraft,
    setJsonDraft,
    dirty,
    write,
  }
}
