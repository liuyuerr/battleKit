import type { ArtPack } from '../packages/renderer/art'

/** Independent from localStorage drafts. Compare revisions atomically across editor tabs. */
type Snapshot = { revision: number; pack: ArtPack }
function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('battlekit.art', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('sprites')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('特效库升级被其他标签页占用'))
  })
}
export async function readArt(): Promise<Snapshot> {
  const db = await open()
  try {
    return await new Promise<Snapshot>((resolve, reject) => {
      const req = db.transaction('sprites').objectStore('sprites').get('current')
      req.onsuccess = () => resolve(req.result ?? { revision: 0, pack: { version: 1, sprites: [] } })
      req.onerror = () => reject(req.error)
    })
  } finally {
    db.close()
  }
}
export async function saveArt(pack: ArtPack, previous: number) {
  const db = await open()
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('sprites', 'readwrite')
      const store = tx.objectStore('sprites')
      const req = store.get('revision')
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(tx.error ?? new Error('保存失败，原有特效已保留'))
      req.onsuccess = () => {
        if ((req.result ?? 0) !== previous) {
          reject(new Error('其他标签页已修改特效库，请刷新后再编辑'))
          tx.abort()
          return
        }
        store.put({ pack, revision: previous + 1 }, 'current')
        store.put(previous + 1, 'revision')
      }
    })
  } finally {
    db.close()
  }
}
