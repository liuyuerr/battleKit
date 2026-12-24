import { useEffect, useState, useRef } from 'react'
import { readArt, saveArt } from '../artStorage'
import { type ArtPack } from '../../packages/renderer/art'
import { prepareArt, currentArt } from '../../packages/renderer/sprites'

export function useArt() {
  const [art, setArt] = useState(currentArt)
  const canCloseArt = useRef<(() => boolean) | null>(null)
  const [artBusy, loading] = useState(true)
  const [artError, error] = useState('')
  const version = useRef(0),
    saving = useRef(false)
  useEffect(() => {
    let closed = false
    readArt()
      .then(async ({ pack, revision }) => {
        const data = await prepareArt(pack)
        if (closed) return
        version.current = revision
        data.commit()
        setArt(data.pack)
      })
      .catch((e) => {
        if (!closed) error('无法读取本地特效库，已暂停写入。' + String(e))
      })
      .finally(() => {
        if (!closed) loading(false)
      })
    return () => {
      closed = true
    }
  }, [])
  async function replaceArt(pack: ArtPack) {
    if (artError || artBusy || saving.current) throw new Error(artError || '请稍候，特效库尚在加载或保存')
    saving.current = true
    loading(true)
    try {
      const next = await prepareArt(pack)
      await saveArt(next.pack, version.current)
      version.current++
      next.commit()
      setArt(next.pack)
    } finally {
      saving.current = false
      loading(false)
    }
  }
  return { art, replaceArt, artError, artBusy, canCloseArt }
}
