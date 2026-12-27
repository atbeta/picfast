/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { getKit, type SkinUser } from './kit-types'

export interface SkinImage {
  id: number
  key: string
  origin_name: string
  size_bytes: number
  mimetype?: string
  extension: string
  width: number
  height: number
  permission: number
  album_id: number | null
  moderation_status?: string
  url?: string
  thumbnail_url?: string
  exif_data?: Record<string, unknown> | string
  links: { url: string; html: string; bbcode: string; markdown: string; thumbnail_url: string }
  created_at: string
}

export interface AlbumOption {
  id: number
  name: string
}

export function imageURL(img: SkinImage): string {
  return img.links?.url || img.url || ''
}

export function imageThumb(img: SkinImage): string {
  return img.links?.thumbnail_url || img.thumbnail_url || imageURL(img)
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function formatTTL(ttl?: string, permanentText = '长期保存'): string {
  if (!ttl || ttl === '0' || ttl === '0s') return permanentText
  let zh = true
  try {
    zh = (localStorage.getItem('language') || navigator.language || 'zh').toLowerCase().indexOf('zh') === 0
  } catch { /* ignore */ }
  const m = /^(\d+)h/.exec(ttl)
  if (m) {
    const hours = Number(m[1])
    if (hours % 24 === 0) return zh ? `${hours / 24} 天` : `${hours / 24} days`
    return `${hours}h`
  }
  return ttl
}

export interface QueueItem {
  localId: number
  file: File
  previewUrl: string
  progress: number
  status: 'pending' | 'uploading' | 'done' | 'error'
  result?: SkinImage
  error?: string
}

export interface UploadBatchOptions {
  strategyId?: number | null
  albumId?: number | null
  permission?: number | null
}

interface SessionContextValue {
  user: SkinUser | null
  loading: boolean
  refresh: () => Promise<void>
}

const SessionContext = createContext<SessionContextValue>({ user: null, loading: true, refresh: async () => {} })

export function useSkinSession() {
  return useContext(SessionContext)
}

interface UploadQueueContextValue {
  items: QueueItem[]
  activeCount: number
  completedVersion: number
  enqueue: (files: File[], opts?: UploadBatchOptions) => void
  retry: (localId: number) => void
  clearFinished: () => void
}

const UploadQueueContext = createContext<UploadQueueContextValue | null>(null)

export function useUploadQueue() {
  const ctx = useContext(UploadQueueContext)
  if (!ctx) throw new Error('useUploadQueue must be used inside UploadQueueProvider')
  return ctx
}

export function useUploadQueueOptional() {
  return useContext(UploadQueueContext)
}

export function SkinProviders({ children }: { children: ReactNode }) {
  const kit = getKit()
  const [user, setUser] = useState<SkinUser | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const u = await kit.session()
      setUser(u)
    } catch {
      setUser(null)
    } finally {
      setLoading(false)
    }
  }, [kit])

  useEffect(() => {
    let mounted = true
    kit.session()
      .then((u) => {
        if (mounted) {
          setUser(u)
          setLoading(false)
        }
      })
      .catch(() => {
        if (mounted) {
          setUser(null)
          setLoading(false)
        }
      })
    return () => {
      mounted = false
    }
  }, [kit])

  return (
    <SessionContext.Provider value={{ user, loading, refresh }}>
      {children}
    </SessionContext.Provider>
  )
}

export function UploadQueueProvider({ children }: { children: ReactNode }) {
  const kit = getKit()
  const [items, setItems] = useState<QueueItem[]>([])
  const [completedVersion, setCompletedVersion] = useState(0)
  const localSeq = useRef(0)
  const itemsRef = useRef<QueueItem[]>([])
  useEffect(() => {
    itemsRef.current = items
  }, [items])

  const runBatch = useCallback((files: File[], entries: Array<{ localId: number }>, opts?: UploadBatchOptions) => {
    const byKitId = new Map<number, number>()
    entries.forEach((entry, idx) => {
      byKitId.set(idx + 1, entry.localId)
    })
    kit.upload<SkinImage>(files, {
      concurrency: 3,
      retries: 1,
      strategyId: opts?.strategyId ?? undefined,
      albumId: opts?.albumId ?? undefined,
      permission: opts?.permission ?? undefined,
      onProgress: (item, pct) => {
        const lid = byKitId.get(item.id)
        if (lid == null) return
        setItems((prev) => prev.map((it) => (it.localId === lid ? { ...it, progress: pct, status: pct < 100 ? 'uploading' : it.status } : it)))
      },
      onFileDone: (res, item) => {
        const lid = byKitId.get(item.id)
        if (lid == null) return
        setItems((prev) => prev.map((it) => (it.localId === lid ? { ...it, status: 'done', progress: 100, result: res } : it)))
        setCompletedVersion((v) => v + 1)
      },
      onFileError: (err, item) => {
        const lid = byKitId.get(item.id)
        if (lid == null) return
        setItems((prev) => prev.map((it) => (it.localId === lid ? { ...it, status: 'error', error: err.message || String(err) } : it)))
      },
    })
  }, [kit])

  const enqueue = useCallback((files: File[], opts?: UploadBatchOptions) => {
    if (!files.length) return
    const localEntries: QueueItem[] = files.map((f) => {
      localSeq.current += 1
      return {
        localId: localSeq.current,
        file: f,
        previewUrl: URL.createObjectURL(f),
        progress: 0,
        status: 'pending',
      }
    })
    setItems((prev) => [...localEntries, ...prev])
    runBatch(files, localEntries, opts)
  }, [runBatch])

  const retry = useCallback((localId: number) => {
    const target = itemsRef.current.find((it) => it.localId === localId)
    if (!target || target.status !== 'error') return
    setItems((prev) => prev.map((it) => (it.localId === localId ? { ...it, status: 'pending', progress: 0, error: undefined } : it)))
    runBatch([target.file], [{ localId }])
  }, [runBatch])

  const clearFinished = useCallback(() => {
    setItems((prev) => prev.filter((it) => it.status === 'pending' || it.status === 'uploading'))
  }, [])

  const activeCount = items.filter((it) => it.status === 'pending' || it.status === 'uploading').length

  const value = useMemo<UploadQueueContextValue>(() => ({
    items,
    activeCount,
    completedVersion,
    enqueue,
    retry,
    clearFinished,
  }), [items, activeCount, completedVersion, enqueue, retry, clearFinished])

  return <UploadQueueContext.Provider value={value}>{children}</UploadQueueContext.Provider>
}
