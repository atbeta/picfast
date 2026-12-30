import { useEffect, useMemo, useRef, useState } from 'react'
import { SkinLink as Link } from '../skin-link'
import { useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  Search, Copy, Check, CheckSquare, Square, Trash2, X, ExternalLink,
  ChevronLeft, ChevronRight, Upload, LayoutGrid, Rows3, List, Plus, SlidersHorizontal,
} from 'lucide-react'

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
import { GalleryBatch } from './gallery-batch'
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

type ViewMode = 'framed' | 'compact' | 'list'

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
  const [advanced, setAdvanced] = useState(false)
  const [extension, setExtension] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const advancedCount = [extension, from, to].filter(Boolean).length
  const filterKey = JSON.stringify([albumId, tagIdsParam, extension, from, to])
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
  const [permFilter, setPermFilter] = useState<'all' | '1' | '0'>('all')
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    try {
      const v = localStorage.getItem('pf_gallery_view')
      return v === 'compact' || v === 'list' ? v : 'framed'
    } catch {
      return 'framed'
    }
  })
  const [format, setFormat] = useState(() => {
    try { return localStorage.getItem('pf_copy_format') || 'url' } catch { return 'url' }
  })
  const [batchBusy, setBatchBusy] = useState(false)
  const [active, setActive] = useState<SkinImage | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [tagInput, setTagInput] = useState('')
  const [tagBusy, setTagBusy] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)
  const pageSize = viewMode === 'compact' ? 60 : viewMode === 'list' ? 40 : 24

  const { data: albumsData } = useQuery({
    queryKey: ['skin-albums'],
    queryFn: () => kit.albums.list({ page: 1, page_size: 100 }) as Promise<{ items: AlbumOption[] }>,
  })
  const albums = albumsData?.items ?? []

  const { data: tagsData } = useQuery({
    queryKey: ['skin-tags'],
    queryFn: () => kit.tags.list(),
  })

  const queryKey = ['skin-images', page, pageSize, filterKey, keyword, permFilter, queue.completedVersion]
  const { data, isLoading, isError, refetch } = useQuery<ImagePageData>({
    queryKey,
    queryFn: () =>
      kit.images.list({
        page,
        page_size: pageSize,
        album_id: albumId || undefined,
        keyword: keyword || undefined,
        extension: extension || undefined,
        // The API uses inclusive RFC3339 bounds. Interpret calendar dates in the user's time zone.
        date_from: from ? new Date(from + 'T00:00:00').toISOString() : undefined,
        date_to: to ? new Date(to + 'T23:59:59').toISOString().replace('.000Z', '.999999Z') : undefined,
        permission: permFilter === 'all' ? undefined : Number(permFilter),
        tag_ids: tagIds.length ? tagIds : undefined,
      }) as Promise<ImagePageData>,
  })

  const items = useMemo(() => data?.items ?? [], [data])
  // Reset synchronously so no action can target a previous page, including after back navigation.
  const scope = JSON.stringify(queryKey)
  const [selectionScope, setSelectionScope] = useState(scope)
  const [selected, setSelected] = useState(new Set<string>())
  if (scope !== selectionScope) {
    setSelectionScope(scope)
    setSelected(new Set())
  }
  const chosen = items.filter((image) => selected.has(image.key))
  const allSelected = items.length > 0 && chosen.length === items.length
  const totalPages = data ? (data.total_pages > 0 ? data.total_pages : Math.max(1, Math.ceil(data.total / pageSize))) : 1
  const uploadingPlaceholders = useMemo(
    () => queue.items.filter((it) => it.status !== 'done' && it.status !== 'error').slice(0, viewMode === 'compact' ? 12 : 8),
    [queue.items, viewMode],
  )

  const activeIndex = active ? items.findIndex((im) => im.key === active.key) : -1

  const { data: activeTags = [] } = useQuery({
    queryKey: ['skin-image-tags', active?.id],
    queryFn: () => kit.tags.forImage(active!.id),
    enabled: !!active,
  })

  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      const target = e.target as HTMLElement | null
      const inField = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      if (e.key === 'Escape') {
        setActive(null)
      } else if (!inField && e.key === 'ArrowLeft' && activeIndex > 0) {
        e.preventDefault()
        setActive(items[activeIndex - 1])
      } else if (!inField && e.key === 'ArrowRight' && activeIndex >= 0 && activeIndex < items.length - 1) {
        e.preventDefault()
        setActive(items[activeIndex + 1])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, activeIndex, items])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || active || e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return
      if (e.key === '/') {
        e.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active])

  const changeView = (v: ViewMode) => {
    setViewMode(v)
    setPage(1)
    try { localStorage.setItem('pf_gallery_view', v) } catch { /* ignore */ }
  }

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

  const addTagToActive = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    const raw = tagInput.trim()
    if (!raw || !active || tagBusy) return
    setTagBusy(true)
    try {
      const existing = (tagsData ?? []).find((tg) => tg.name.toLowerCase() === raw.toLowerCase())
      const tagId = existing ? existing.id : (await kit.tags.create({ name: raw })).id
      await kit.tags.addToImage(active.id, tagId)
      setTagInput('')
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['skin-image-tags', active.id] }),
        qc.invalidateQueries({ queryKey: ['skin-tags'] }),
      ])
    } catch (err) {
      toast.error((err as Error).message || t('skin.saveFailed'))
    } finally {
      setTagBusy(false)
    }
  }

  const removeTagFromActive = async (tagId: number) => {
    if (!active) return
    try {
      await kit.tags.removeFromImage(active.id, tagId)
      await qc.invalidateQueries({ queryKey: ['skin-image-tags', active.id] })
    } catch (err) {
      toast.error((err as Error).message || t('skin.saveFailed'))
    }
  }

  const clearTagFilter = () => {
    const next = new URLSearchParams(searchParams)
    next.delete('tag_ids')
    next.delete('page')
    setSearchParams(next)
  }

  const filtered = !!(keyword || albumId || tagIds.length || advancedCount || permFilter !== 'all')
  const resetFilters = () => {
    setFrom('')
    setTo('')
    setExtension('')
    setPermFilter('all')
    setKeyword('')
    setKeywordInput('')
    setPage(1)
    const next = new URLSearchParams(searchParams)
    next.delete('album_id')
    next.delete('tag_ids')
    setSearchParams(next, { replace: true })
  }
  const activeAlbum = albumId ? albums.find((a) => a.id === albumId) : undefined

  return (
    <SkinShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{t('skin.gallery')}</h1>
            <p className="mt-1 text-xs text-muted-foreground">{t('skin.uploadAnywhereHint')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-lg border border-input bg-card p-0.5">
              {([
                { id: 'framed' as const, icon: LayoutGrid, label: t('skin.viewFramed') },
                { id: 'compact' as const, icon: Rows3, label: t('skin.viewCompact') },
                { id: 'list' as const, icon: List, label: t('skin.viewList') },
              ]).map((v) => {
                const Icon = v.icon
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => changeView(v.id)}
                    title={v.label}
                    aria-label={v.label}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
                      viewMode === v.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Icon className="size-3.5" />
                    <span className="hidden sm:inline">{v.label}</span>
                  </button>
                )
              })}
            </div>
            <Button size="sm" variant="outline" data-testid="gallery-select-page" disabled={!items.length || batchBusy} onClick={() => {
              setSelected(allSelected ? new Set() : new Set(items.map((im) => im.key)))
            }}>
              {allSelected ? t('skin.deselectAll') : t('skin.selectAllPage')}
            </Button>
          </div>
        </div>

        <div className="pf-skin-mat flex flex-wrap items-center gap-2.5 rounded-xl p-3">
          <div className="relative min-w-[180px] flex-1 sm:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <form
              onSubmit={(e) => {
                e.preventDefault()
                setPage(1)
                setKeyword(keywordInput.trim())
              }}
            >
              <input
                ref={searchRef}
                value={keywordInput}
                onChange={(e) => setKeywordInput(e.target.value)}
                placeholder={t('skin.searchPlaceholder')}
                className="h-9 w-full rounded-lg border border-input bg-background pl-8 pr-10 text-xs outline-none focus:border-primary sm:w-56"
              />
              <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-border px-1 text-[10px] text-muted-foreground sm:inline">/</kbd>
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
            aria-label={t('skin.albumsPage')}
            className="h-9 max-w-full rounded-lg border border-input bg-background px-2.5 text-xs outline-none"
          >
            <option value="all">{t('common.all')}</option>
            {albums.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>

          <select
            name="permission"
            value={permFilter}
            onChange={(e) => {
              setPermFilter(e.target.value as 'all' | '1' | '0')
              setPage(1)
            }}
            aria-label={t('skin.permission')}
            className="h-9 max-w-full rounded-lg border border-input bg-background px-2.5 text-xs outline-none"
          >
            <option value="all">{t('skin.visibilityAll')}</option>
            <option value="1">{t('skin.publicFilter')}</option>
            <option value="0">{t('skin.privateFilter')}</option>
          </select>

          <Button size="sm" variant="outline" aria-expanded={advanced} aria-controls="gallery-filters"
            data-testid="gallery-advanced" onClick={() => setAdvanced(!advanced)}>
            <SlidersHorizontal />{t('images.advancedSearch')}{advancedCount > 0 && ` (${advancedCount})`}
          </Button>
          {filtered && <Button size="sm" variant="ghost" onClick={resetFilters} data-testid="gallery-reset">{t('skin.resetFilters')}</Button>}

          <div className="ml-auto flex items-center gap-1 rounded-lg border border-input bg-background p-1">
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

          <div id="gallery-filters" hidden={!advanced}
            className="grid w-full min-w-0 gap-3 border-t border-border/50 pt-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <label className="grid min-w-0 gap-1.5">
              {t('images.filterExtension')}
              <select value={extension} name="extension" onChange={(e) => setExtension(e.target.value)}
                className="h-9 rounded-lg border border-input bg-background px-2">
                <option value="">{t('common.all')}</option>
                {['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'svg', 'bmp', 'ico', 'heic', 'tiff', 'jxl'].map((ext) =>
                  <option key={ext} value={ext}>{ext.toUpperCase()}</option>)}
              </select>
            </label>
            <label className="grid min-w-0 gap-1.5">
              {t('images.filterDateFrom')}
              <input type="date" name="date_from" value={from} max={to || undefined}
                onChange={(e) => { if (e.target.validity.valid) setFrom(e.target.value) }}
                className="h-9 min-w-0 rounded-lg border border-input bg-background px-2 dark:scheme-dark" />
            </label>
            <label className="grid min-w-0 gap-1.5">
              {t('images.filterDateTo')}
              <input type="date" name="date_to" value={to} min={from || undefined}
                onChange={(e) => { if (e.target.validity.valid) setTo(e.target.value) }}
                className="h-9 min-w-0 rounded-lg border border-input bg-background px-2 dark:scheme-dark" />
            </label>
            <label className="grid min-w-0 gap-1.5">
              {t('images.filterTags')}
              <select value="" className="h-9 min-w-0 rounded-lg border border-input bg-background px-2"
                onChange={(e) => {
                  const next = new URLSearchParams(searchParams)
                  next.set('tag_ids', [...tagIds, e.target.value].join(','))
                  setSearchParams(next, { replace: true })
                }}>
                <option value="" disabled>{t('tags.select')}</option>
                {tagsData?.filter((tg) => !tagIds.includes(tg.id)).map((tg) =>
                  <option key={tg.id} value={tg.id}>{tg.name}</option>)}
              </select>
            </label>
          </div>
        </div>

        {(tagIds.length > 0 || albumId > 0) && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {tagIds.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 font-medium text-primary">
                #{tagIds.map((id) => tagsData?.find((tg) => tg.id === id)?.name || id).join(', #')}
                <button type="button" onClick={clearTagFilter} className="rounded-full p-0.5 hover:bg-primary/15" data-testid="clear-tag" aria-label={t('skin.clearTag')}>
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
                  data-testid="clear-album" aria-label={t('skin.clearAlbum')}
                >
                  <X className="size-3" />
                </button>
              </span>
            )}
          </div>
        )}

        {chosen.length > 0 && (
          <GalleryBatch images={chosen} albums={albums} format={format} busy={batchBusy}
            setBusy={setBatchBusy} clear={() => setSelected(new Set())} />
        )}

        {uploadingPlaceholders.length > 0 && (
          <div className={`grid gap-3 ${viewMode === 'compact' ? 'grid-cols-3 sm:grid-cols-5 md:grid-cols-8' : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 sm:gap-5'}`}>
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
        ) : isError && !data ? (
          <div role="alert" className="space-y-3 py-16 text-center text-sm">
            <p>{t('images.loadFailed')}</p>
            <Button variant="outline" onClick={() => void refetch()}>{t('skin.retry')}</Button>
          </div>
        ) : items.length === 0 && (filtered || page > 1) && !uploadingPlaceholders.length ? (
          <div className="space-y-3 py-16 text-center text-sm">
            <p>{t('skin.noMatches')}</p>
            <Button variant="outline" onClick={resetFilters}>{t('skin.resetFilters')}</Button>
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
        ) : viewMode === 'list' ? (
          <div className="pf-skin-mat divide-y divide-border/50 overflow-hidden rounded-xl" data-view="list">
            {items.map((img) => {
              const isSel = selected.has(img.key)
              return (
                <div key={img.key} className={`flex items-center gap-3 px-3 py-2 transition-colors hover:bg-muted/40 ${isSel ? 'bg-primary/5' : ''}`}>
                  <button type="button" disabled={batchBusy} aria-label={img.origin_name} aria-pressed={isSel} onClick={() => toggleSelect(img.key)} className={`shrink-0 rounded p-1 ${isSel ? 'text-primary' : 'text-muted-foreground/60'}`}>
                    {isSel ? <CheckSquare className="size-4" /> : <Square className="size-4" />}
                  </button>
                  <button type="button" onClick={() => setActive(img)} className="size-12 shrink-0 overflow-hidden rounded-md border border-border/40 bg-muted/30">
                    <img src={imageThumb(img)} alt={img.origin_name} loading="lazy" className="size-full object-cover" />
                  </button>
                  <button type="button" onClick={() => setActive(img)} className="min-w-0 flex-1 text-left">
                    <p className="truncate text-sm font-medium text-foreground/90">{img.origin_name}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {img.width}×{img.height} · {formatBytes(img.size_bytes)} · {img.permission === 0 ? t('skin.privateLabel') : t('skin.publicLabel')}
                    </p>
                  </button>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => void copySingle(img)}>
                      {copiedId === img.key ? <Check className="mr-1 size-3 text-primary" /> : <Copy className="mr-1 size-3" />}
                      {format.toUpperCase()}
                    </Button>
                    <Link to={`/images/${encodeURIComponent(img.key)}`} className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-foreground" title={t('skin.openFullPage')}>
                      <ExternalLink className="size-3.5" />
                    </Link>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className={
            viewMode === 'compact'
              ? 'grid grid-cols-3 gap-2.5 sm:grid-cols-5 md:grid-cols-7 xl:grid-cols-9'
              : 'grid grid-cols-2 gap-5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6'
          } data-view={viewMode}>
            {items.map((img) => {
              const isSel = selected.has(img.key)
              const compact = viewMode === 'compact'
              return (
                <div
                  key={img.key}
                  onClick={() => setActive(img)}
                  className={`pf-skin-mat group cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-lg ${
                    compact ? 'rounded-lg p-1.5' : 'rounded-xl p-2.5'
                  } ${isSel ? 'ring-2 ring-primary' : ''}`}
                  title={compact ? `${img.origin_name} · ${formatBytes(img.size_bytes)}` : undefined}
                >
                  <div className={`pf-skin-frame relative aspect-square overflow-hidden ${compact ? '!p-1' : ''}`}>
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
                      disabled={batchBusy} aria-label={img.origin_name} aria-pressed={isSel}
                      className={`pf-hover-action absolute left-1.5 top-1.5 rounded-md bg-background/90 p-1 shadow-sm transition-opacity ${
                        isSel ? 'opacity-100 text-primary' : 'opacity-0 group-hover:opacity-100 text-muted-foreground'
                      }`}
                    >
                      {isSel ? <CheckSquare className={compact ? 'size-3' : 'size-4'} /> : <Square className={compact ? 'size-3' : 'size-4'} />}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        void copySingle(img)
                      }}
                      className="pf-hover-action absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 rounded-md bg-background/95 px-1.5 py-1 text-[10px] font-medium text-foreground opacity-0 shadow-sm transition-opacity hover:bg-background group-hover:opacity-100"
                    >
                      {copiedId === img.key ? <Check className="size-3 text-primary" /> : <Copy className="size-3" />}
                      {!compact && format.toUpperCase()}
                    </button>
                  </div>
                  {!compact && (
                    <>
                      <p className="mt-2.5 truncate px-0.5 text-xs font-medium text-foreground/90" title={img.origin_name}>
                        {img.origin_name}
                      </p>
                      <p className="px-0.5 text-[11px] text-muted-foreground/80">
                        {formatBytes(img.size_bytes)} · {img.permission === 0 ? t('skin.privateLabel') : t('skin.publicLabel')}
                      </p>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {data && (data.total > pageSize || page > 1) && (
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
              <h2 className="text-sm font-semibold">
                {t('skin.details')}
                {activeIndex >= 0 && <span className="ml-2 font-normal text-muted-foreground">{activeIndex + 1} / {items.length}</span>}
              </h2>
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  disabled={activeIndex <= 0}
                  onClick={() => setActive(items[activeIndex - 1])}
                  title={t('skin.prevImage')}
                  aria-label={t('skin.prevImage')}
                  className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                >
                  <ChevronLeft className="size-4" />
                </button>
                <button
                  type="button"
                  disabled={activeIndex < 0 || activeIndex >= items.length - 1}
                  onClick={() => setActive(items[activeIndex + 1])}
                  title={t('skin.nextImage')}
                  aria-label={t('skin.nextImage')}
                  className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                >
                  <ChevronRight className="size-4" />
                </button>
                <Link
                  to={`/images/${encodeURIComponent(active.key)}`}
                  className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
                  title={t('skin.openFullPage')}
                >
                  <ExternalLink className="size-4" />
                </Link>
                <button type="button" onClick={() => setActive(null)} title={t('common.close')} className="rounded-lg p-2 text-muted-foreground hover:bg-muted">
                  <X className="size-4" />
                </button>
              </div>
            </div>

            <div className="pf-skin-frame relative flex items-center justify-center">
              <img src={imageURL(active)} alt={active.origin_name} className="max-h-[40vh] w-auto rounded-md object-contain" />
              {activeIndex > 0 && (
                <button
                  type="button"
                  onClick={() => setActive(items[activeIndex - 1])}
                  className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-background/85 p-2 shadow hover:bg-background"
                  aria-label={t('skin.prevImage')}
                >
                  <ChevronLeft className="size-4" />
                </button>
              )}
              {activeIndex >= 0 && activeIndex < items.length - 1 && (
                <button
                  type="button"
                  onClick={() => setActive(items[activeIndex + 1])}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-background/85 p-2 shadow hover:bg-background"
                  aria-label={t('skin.nextImage')}
                >
                  <ChevronRight className="size-4" />
                </button>
              )}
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

            <div className="mt-4 space-y-2.5 border-t border-border/50 pt-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">{t('skin.imageTagsLabel')}</span>
                <span className="text-[11px] text-muted-foreground/60">{activeTags.length}</span>
              </div>
              {activeTags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {activeTags.map((tg) => (
                    <span key={tg.id} className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-1 text-[11px]">
                      #{tg.name}
                      <button type="button" onClick={() => void removeTagFromActive(tg.id)} className="rounded-full p-0.5 hover:bg-border" aria-label={`Remove tag ${tg.name}`}>
                        <X className="size-2.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <form onSubmit={(e) => void addTagToActive(e)} className="flex gap-1.5">
                <input
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  placeholder={t('skin.addTagPlaceholder')}
                  list="pf-gallery-tag-options"
                  maxLength={255}
                  className="h-8 min-w-0 flex-1 rounded-lg border border-input bg-background px-2.5 text-xs outline-none focus:border-primary"
                />
                <datalist id="pf-gallery-tag-options">
                  {(tagsData ?? []).map((tg) => <option key={tg.id} value={tg.name} />)}
                </datalist>
                <Button type="submit" size="sm" variant="outline" disabled={!tagInput.trim() || tagBusy}>
                  <Plus className="size-3" />
                  {t('skin.addTagButton')}
                </Button>
              </form>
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
