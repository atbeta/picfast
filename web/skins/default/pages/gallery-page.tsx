import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Search, Copy, Check, CheckSquare, Square, Trash2, X, ExternalLink, ChevronLeft, ChevronRight, Upload } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { getKit, type KitImageResponse } from '../kit-types'
import {
  formatBytes,
  imageThumb,
  imageURL,
  type AlbumOption,
  type SkinImage,
  useUploadQueue,
} from '../skin-context'
import { SkinShell } from '../layout'

interface ImagePageData {
  items: SkinImage[]
  total: number
  page: number
  size: number
  total_pages: number
}

const FORMATS = [
  { id: 'url', label: 'URL' },
  { id: 'markdown', label: 'Markdown' },
  { id: 'html', label: 'HTML' },
  { id: 'bbcode', label: 'BBCode' },
]

export function GalleryPage() {
  const { t } = useTranslation()
  const kit = getKit()
  const qc = useQueryClient()
  const queue = useUploadQueue()
  const [searchParams, setSearchParams] = useSearchParams()

  const urlAlbum = Number(searchParams.get('album_id')) || 0
  const tagIdsParam = searchParams.get('tag_ids') || ''
  const tagIds = useMemo(
    () => tagIdsParam.split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0),
    [tagIdsParam],
  )
  const albumId = urlAlbum
  const filterKey = `${albumId}|${tagIdsParam}`
  const [pageState, setPageState] = useState<{ value: number; forKey: string }>({ value: 1, forKey: filterKey })
  const page = pageState.forKey === filterKey ? pageState.value : 1
  const setPage = (updater: number | ((prev: number) => number)) => {
    setPageState((prev) => {
      const cur = prev.forKey === filterKey ? prev.value : 1
      return { value: typeof updater === 'function' ? updater(cur) : updater, forKey: filterKey }
    })
  }
  const [keywordInput, setKeywordInput] = useState('')
  const [keyword, setKeyword] = useState('')
  const [format, setFormat] = useState(() => {
    try { return localStorage.getItem('pf_copy_format') || 'url' } catch { return 'url' }
  })
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [active, setActive] = useState<SkinImage | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const pageSize = 24

  const { data: albumsData } = useQuery({
    queryKey: ['skin-albums'],
    queryFn: () => kit.albums.list({ page: 1, page_size: 100 }) as Promise<{ items: AlbumOption[] }>,
  })
  const albums = albumsData?.items ?? []

  const { data: tagsData } = useQuery({
    queryKey: ['skin-tags'],
    queryFn: () => kit.tags.list(),
    enabled: tagIds.length > 0,
  })

  const { data, isLoading } = useQuery<ImagePageData>({
    queryKey: ['skin-images', page, albumId, keyword, tagIdsParam, queue.completedVersion],
    queryFn: () =>
      kit.images.list({
        page,
        page_size: pageSize,
        album_id: albumId || undefined,
        keyword: keyword || undefined,
        tag_ids: tagIds.length ? tagIds : undefined,
      }),
  })

  const items = data?.items ?? []
  const totalPages = data ? (data.total_pages > 0 ? data.total_pages : Math.max(1, Math.ceil(data.total / pageSize))) : 1
  const uploadingPlaceholders = useMemo(
    () => queue.items.filter((it) => it.status !== 'done' && it.status !== 'error').slice(0, 8),
    [queue.items],
  )

  const toggleSelect = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const copySingle = async (img: SkinImage) => {
    try {
      await kit.copy(img, format)
      setCopiedId(img.key)
      setTimeout(() => setCopiedId((cur) => (cur === img.key ? null : cur)), 1500)
      toast.success(t('skin.copySuccess'))
    } catch {
      toast.error(t('skin.copyFailed'))
    }
  }

  const batchCopy = async () => {
    const chosen = items.filter((im) => selected.has(im.key))
    if (!chosen.length) return
    const text = chosen.map((im) => kit.link(im, format)).join('\n')
    await kit.copyText(text)
    toast.success(t('skin.batchCopied', { count: chosen.length }))
  }

  const batchDelete = async () => {
    if (!selected.size) return
    if (!window.confirm(t('skin.confirmBatchDelete', { count: selected.size }))) return
    try {
      await kit.images.batchRemove(Array.from(selected))
      toast.success(t('skin.deleteSuccessSimple'))
      setSelected(new Set())
      await qc.invalidateQueries({ queryKey: ['skin-images'] })
    } catch {
      toast.error(t('skin.deleteFailed'))
    }
  }

  const deleteOne = async (img: SkinImage) => {
    if (!window.confirm(t('skin.confirmDeleteImage'))) return
    try {
      await kit.images.remove(img.key)
      setActive(null)
      toast.success(t('skin.deleteSuccessSimple'))
      await qc.invalidateQueries({ queryKey: ['skin-images'] })
    } catch {
      toast.error(t('skin.deleteFailed'))
    }
  }

  const updateImageMeta = async (img: SkinImage, body: { permission?: number; album_id?: number | null }) => {
    try {
      const updated = (await kit.images.update(img.key, body)) as KitImageResponse
      setActive((cur) => (cur && cur.key === updated.key ? { ...cur, ...updated } : cur))
      await qc.invalidateQueries({ queryKey: ['skin-images'] })
      toast.success(t('skin.saved'))
    } catch {
      toast.error(t('skin.saveFailed'))
    }
  }

  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActive(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active])

  const clearTagFilter = () => {
    const next = new URLSearchParams(searchParams)
    next.delete('tag_ids')
    next.delete('page')
    setSearchParams(next)
  }

  const activeAlbum = albumId ? albums.find((a) => a.id === albumId) : undefined

  return (
    <SkinShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{t('skin.gallery')}</h1>
            <p className="mt-1 text-xs text-muted-foreground">{t('skin.uploadAnywhereHint')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  setPage(1)
                  setKeyword(keywordInput.trim())
                }}
              >
                <input
                  value={keywordInput}
                  onChange={(e) => setKeywordInput(e.target.value)}
                  placeholder={t('skin.searchPlaceholder')}
                  className="h-9 w-48 rounded-lg border border-input bg-card pl-8 pr-3 text-xs outline-none focus:border-primary sm:w-56"
                />
              </form>
            </div>

            <select
              value={albumId || 'all'}
              onChange={(e) => {
                const v = e.target.value === 'all' ? 0 : Number(e.target.value)
                setPage(1)
                const next = new URLSearchParams(searchParams)
                if (v) next.set('album_id', String(v))
                else next.delete('album_id')
                setSearchParams(next, { replace: true })
              }}
              className="h-9 rounded-lg border border-input bg-card px-2.5 text-xs outline-none"
            >
              <option value="all">{t('common.all')}</option>
              {albums.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>

            <div className="flex items-center gap-1 rounded-lg border border-input bg-card p-1">
              {FORMATS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setFormat(f.id)
                    try { localStorage.setItem('pf_copy_format', f.id) } catch { /* ignore */ }
                  }}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                    format === f.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <Button size="sm" variant="outline" onClick={() => {
              const keys = items.map((im) => im.key)
              setSelected((prev) => (prev.size === keys.length ? new Set() : new Set(keys)))
            }}>
              {selected.size === items.length && items.length > 0 ? t('skin.deselectAll') : t('skin.selectAllPage')}
            </Button>
          </div>
        </div>

        {(tagIds.length > 0 || albumId > 0) && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {tagIds.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 font-medium text-primary">
                #{tagIds.map((id) => tagsData?.find((tg) => tg.id === id)?.name || id).join(', #')}
                <button type="button" onClick={clearTagFilter} className="rounded-full p-0.5 hover:bg-primary/15" aria-label="Clear tag filter">
                  <X className="size-3" />
                </button>
              </span>
            )}
            {albumId > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-muted-foreground">
                {t('skin.albumsPage')}: {activeAlbum?.name || albumId}
                <button
                  type="button"
                  onClick={() => {
                    const next = new URLSearchParams(searchParams)
                    next.delete('album_id')
                    setSearchParams(next)
                  }}
                  className="rounded-full p-0.5 hover:bg-background"
                  aria-label="Clear album filter"
                >
                  <X className="size-3" />
                </button>
              </span>
            )}
          </div>
        )}

        {selected.size > 0 && (
          <div className="pf-skin-mat flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3">
            <span className="text-xs font-medium">{t('skin.selectedCount', { count: selected.size })}</span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => void batchCopy()}>
                <Copy className="mr-1.5 size-3.5" />
                {t('skin.batchCopy')}
              </Button>
              <Button size="sm" variant="destructive" onClick={() => void batchDelete()}>
                <Trash2 className="mr-1.5 size-3.5" />
                {t('skin.batchDelete')}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                <X className="size-3.5" />
              </Button>
            </div>
          </div>
        )}

        {uploadingPlaceholders.length > 0 && (
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
            {uploadingPlaceholders.map((it) => (
              <div key={it.localId} className="pf-skin-mat rounded-xl p-2.5">
                <div className="pf-skin-frame relative aspect-square overflow-hidden">
                  <img
                    src={it.previewUrl}
                    alt=""
                    className="pf-skin-blur-progress size-full rounded-md object-cover"
                    style={{ filter: `blur(${Math.max(2, (100 - it.progress) * 0.14)}px)` }}
                  />
                  <div className="absolute inset-0 flex items-center justify-center bg-background/20">
                    <span className="rounded-full bg-card/90 px-2 py-0.5 text-xs font-semibold">{it.progress}%</span>
                  </div>
                </div>
                <p className="mt-2.5 truncate px-1 text-xs text-muted-foreground">{it.file.name}</p>
              </div>
            ))}
          </div>
        )}

        {isLoading ? (
          <div className="flex items-center justify-center py-24">
            <div className="h-7 w-7 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : items.length === 0 && uploadingPlaceholders.length === 0 ? (
          <div className="pf-skin-mat flex flex-col items-center justify-center rounded-2xl border-dashed py-24 text-center">
            <p className="text-base font-medium">{t('skin.noImages')}</p>
            <p className="mt-2 text-sm text-muted-foreground">{t('skin.noImagesHint')}</p>
            <Link to="/upload" className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground">
              <Upload className="size-3.5" />
              {t('skin.uploadPage')}
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
            {items.map((img) => {
              const isSel = selected.has(img.key)
              return (
                <div
                  key={img.key}
                  onClick={() => setActive(img)}
                  className={`pf-skin-mat group cursor-pointer rounded-xl p-2.5 transition-all hover:-translate-y-0.5 hover:shadow-lg ${
                    isSel ? 'ring-2 ring-primary' : ''
                  }`}
                >
                  <div className="pf-skin-frame relative aspect-square overflow-hidden">
                    <img
                      src={imageThumb(img)}
                      alt={img.origin_name}
                      loading="lazy"
                      className="pf-frame-zoom size-full rounded-md bg-background object-cover"
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        toggleSelect(img.key)
                      }}
                      className={`absolute left-2 top-2 rounded-md bg-background/90 p-1 shadow-sm transition-opacity ${
                        isSel ? 'opacity-100 text-primary' : 'opacity-0 group-hover:opacity-100 text-muted-foreground'
                      }`}
                    >
                      {isSel ? <CheckSquare className="size-4" /> : <Square className="size-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        void copySingle(img)
                      }}
                      className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-background/92 px-2 py-1 text-[11px] font-medium text-foreground opacity-0 shadow-sm transition-opacity hover:bg-background group-hover:opacity-100"
                    >
                      {copiedId === img.key ? <Check className="size-3 text-primary" /> : <Copy className="size-3" />}
                      {format.toUpperCase()}
                    </button>
                  </div>
                  <p className="mt-2.5 truncate px-0.5 text-xs font-medium text-foreground/90" title={img.origin_name}>
                    {img.origin_name}
                  </p>
                  <p className="px-0.5 text-[11px] text-muted-foreground/80">
                    {formatBytes(img.size_bytes)} · {img.permission === 0 ? t('skin.privateLabel') : t('skin.publicLabel')}
                  </p>
                </div>
              )
            })}
          </div>
        )}

        {data && data.total > pageSize && (
          <div className="flex items-center justify-center gap-3 pt-4">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft className="size-3.5" />
              {t('skin.previous')}
            </Button>
            <span className="text-xs text-muted-foreground">{t('skin.pageOf', { page, total: totalPages })}</span>
            <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              {t('skin.next')}
              <ChevronRight className="size-3.5" />
            </Button>
          </div>
        )}
      </div>

      {active && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/25 backdrop-blur-[1px]" onClick={() => setActive(null)}>
          <aside
            className="flex h-full w-full max-w-[460px] flex-col overflow-y-auto border-l border-border bg-card p-5 shadow-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold">{t('skin.details')}</h2>
              <div className="flex items-center gap-1">
                <Link
                  to={`/images/${encodeURIComponent(active.key)}`}
                  className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
                  title={t('skin.openFullPage')}
                >
                  <ExternalLink className="size-4" />
                </Link>
                <button type="button" onClick={() => setActive(null)} className="rounded-lg p-2 text-muted-foreground hover:bg-muted">
                  <X className="size-4" />
                </button>
              </div>
            </div>

            <div className="pf-skin-frame flex items-center justify-center">
              <img src={imageURL(active)} alt={active.origin_name} className="max-h-[40vh] w-auto rounded-md object-contain" />
            </div>

            <div className="mt-5 space-y-1.5">
              <p className="text-sm font-semibold break-all">{active.origin_name}</p>
              <p className="text-xs text-muted-foreground">
                {active.width}×{active.height} · {formatBytes(active.size_bytes)} · {new Date(active.created_at).toLocaleString()}
              </p>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-1.5">
              {FORMATS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFormat(f.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${format === f.id ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div className="mt-2.5 flex gap-2">
              <input readOnly value={kit.link(active, format)} className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 font-mono text-xs outline-none" onFocus={(e) => e.currentTarget.select()} />
              <Button className="h-10" onClick={() => void copySingle(active)}>{t('skin.copyLink')}</Button>
            </div>

            <div className="mt-5 space-y-3 border-t border-border/50 pt-4 text-xs">
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">{t('skin.permission')}</span>
                <Select
                  value={String(active.permission)}
                  onValueChange={(v) => void updateImageMeta(active, { permission: Number(v) })}
                  items={{ '1': t('skin.publicLabel'), '0': t('skin.privateLabel') }}
                >
                  <SelectTrigger className="h-8 w-28"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">{t('skin.publicLabel')}</SelectItem>
                    <SelectItem value="0">{t('skin.privateLabel')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">{t('skin.albumsPage')}</span>
                <Select
                  value={active.album_id ? String(active.album_id) : 'none'}
                  onValueChange={(v) => void updateImageMeta(active, { album_id: v === 'none' ? null : Number(v) })}
                  items={{ none: '—', ...Object.fromEntries(albums.map((a) => [String(a.id), a.name])) }}
                >
                  <SelectTrigger className="h-8 w-44"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">—</SelectItem>
                    {albums.map((a) => (
                      <SelectItem key={a.id} value={String(a.id)}>{a.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {active.exif_data && (
              <details className="mt-4 rounded-lg border border-border/50 bg-muted/20 p-3 text-xs">
                <summary className="cursor-pointer font-medium text-muted-foreground">{t('skin.exifInfo')}</summary>
                <pre className="mt-2 overflow-x-auto whitespace-pre-wrap text-[11px] leading-4 text-foreground/80">
                  {typeof active.exif_data === 'string' ? active.exif_data : JSON.stringify(active.exif_data, null, 2)}
                </pre>
              </details>
            )}

            <div className="mt-auto pt-6">
              <Button variant="destructive" className="w-full" onClick={() => void deleteOne(active)}>
                <Trash2 className="mr-1.5 size-3.5" />
                {t('skin.delete')}
              </Button>
            </div>
          </aside>
        </div>
      )}
    </SkinShell>
  )
}
