/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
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
  intro?: string
  image_num?: number
  cover_md5?: string
}

export function imageURL(img: SkinImage): string {
  return getKit().imageSrc(img) || img.url || ''
}

export function imageThumb(img: SkinImage): string {
  return getKit().thumbSrc(img) || img.thumbnail_url || imageURL(img)
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B'
  const kb = 1024
  const mb = kb * 1024
  const gb = mb * 1024
  if (bytes < kb) return `${Math.round(bytes)} B`
  if (bytes < mb) return `${(bytes / kb).toFixed(1)} KB`
  if (bytes < gb) return `${(bytes / mb).toFixed(1)} MB`
  const g = (bytes / gb).toFixed(bytes >= 10 * gb ? 0 : 1)
  return `${g.replace(/\.0$/, '')} GB`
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
  cancel: (localId: number) => void
  cancelAll: () => void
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
  const [initialHint] = useState(() => (typeof kit.cachedSession === 'function' ? kit.cachedSession() : undefined))
  const [user, setUser] = useState<SkinUser | null>(initialHint ?? null)
  const [loading, setLoading] = useState(initialHint === undefined)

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
  const qc = useQueryClient()
  useEffect(() => kit.gallery.onChange((kind) => {
    if (kind !== 'upload') return
    setCompletedVersion((v) => v + 1)
    void qc.invalidateQueries({ queryKey: ['skin-albums'] })
    void qc.invalidateQueries({ queryKey: ['skin-album-cover-images'] })
  }), [kit, qc])
  const localSeq = useRef(0)
  const itemsRef = useRef<QueueItem[]>([])
  const handlesRef = useRef(new Map<number, { handle: { cancel: (id?: number) => void }; kitId: number }>())
  const optsRef = useRef(new Map<number, UploadBatchOptions>())
  useEffect(() => {
    itemsRef.current = items
  }, [items])

  const runBatch = useCallback((files: File[], entries: Array<{ localId: number }>, opts?: UploadBatchOptions) => {
    const byKitId = new Map<number, number>()
    entries.forEach((entry, idx) => {
      byKitId.set(idx + 1, entry.localId)
      optsRef.current.set(entry.localId, opts ?? {})
    })
    const handle = kit.upload<SkinImage>(files, {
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
        handlesRef.current.delete(lid)
        setItems((prev) => prev.map((it) => (it.localId === lid ? { ...it, status: 'done', progress: 100, result: res } : it)))
      },
      onFileError: (err, item) => {
        const lid = byKitId.get(item.id)
        if (lid == null) return
        handlesRef.current.delete(lid)
        if ((err as { cancelled?: boolean } | undefined)?.cancelled) {
          setItems((prev) => prev.filter((it) => it.localId !== lid))
          return
        }
        setItems((prev) => prev.map((it) => (it.localId === lid ? { ...it, status: 'error', error: err.message || String(err) } : it)))
      },
    })
    entries.forEach((entry, idx) => {
      const kitItem = handle.items[idx]
      if (kitItem) {
        handlesRef.current.set(entry.localId, { handle, kitId: kitItem.id })
      }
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
    runBatch([target.file], [{ localId }], optsRef.current.get(localId))
  }, [runBatch])

  const cancel = useCallback((localId: number) => {
    const entry = handlesRef.current.get(localId)
    if (entry) {
      entry.handle.cancel(entry.kitId)
      handlesRef.current.delete(localId)
    }
    setItems((prev) => prev.filter((it) => it.localId !== localId))
  }, [])

  const cancelAll = useCallback(() => {
    const seen = new Set<unknown>()
    handlesRef.current.forEach((entry) => {
      if (!seen.has(entry.handle)) {
        seen.add(entry.handle)
        entry.handle.cancel()
      }
    })
    handlesRef.current.clear()
    setItems((prev) => prev.filter((it) => it.status !== 'pending' && it.status !== 'uploading'))
  }, [])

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
    cancel,
    cancelAll,
    clearFinished,
  }), [items, activeCount, completedVersion, enqueue, retry, cancel, cancelAll, clearFinished])

  return <UploadQueueContext.Provider value={value}>{children}</UploadQueueContext.Provider>
}
