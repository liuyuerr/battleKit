declare const __BK_LABEL__: string
export const buildVersion = typeof __BK_LABEL__ === 'string' ? __BK_LABEL__ : '开发版'

/** CacheStorage can be shared by unrelated applications on an origin. Never clear user databases. */
export async function clearProgramCaches(storage: Pick<CacheStorage, 'keys' | 'delete'>) {
  const names = await storage.keys()
  await Promise.all(
    names.filter((name) => /^battlekit(?:[.:_-]|$)/i.test(name)).map((name) => storage.delete(name)),
  )
}
export function refreshedAddress(href: string, stamp: number) {
  const url = new URL(href)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return href
  url.searchParams.set('bkReload', String(stamp))
  return url.href
}

export async function reloadProgram() {
  const href = location.href,
    fresh = refreshedAddress(href, Date.now())
  if (
    location.protocol === 'blob:' &&
    !window.confirm(
      '此试玩页是编辑器生成的快照。刷新可重启当前快照。要载入新版程序或新改动，请回编辑器刷新并重新点「试玩」。',
    )
  )
    return
  try {
    if (globalThis.caches) await clearProgramCaches(globalThis.caches)
  } catch {
    // CacheStorage may be unavailable for a local file / opaque origin. Still reload the entry.
  }
  if (fresh === href) location.reload()
  else location.replace(fresh)
}
