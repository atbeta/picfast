import { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { UploadCloud, Copy, Check, AlertCircle, RefreshCw, ArrowRight } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { getKit } from '../kit-types'
import { formatBytes, formatTTL, imageURL, type SkinImage, useSkinSession } from '../skin-context'
import { SkinShell } from '../layout'
import { extractDominantHSL } from '../color-util'

interface GuestItem {
  localId: number
  file: File
  previewUrl: string
  progress: number
  status: 'uploading' | 'done' | 'error'
  result?: SkinImage
  error?: string
}

const FORMATS = [
  { id: 'url', label: 'URL' },
  { id: 'markdown', label: 'Markdown' },
  { id: 'html', label: 'HTML' },
  { id: 'bbcode', label: 'BBCode' },
] as const

export function HomePage() {
  const { t } = useTranslation()
  const kit = getKit()
  const boot = kit.boot
  const { user, loading } = useSkinSession()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const homeContentRef = useRef<HTMLDivElement>(null)
  const seq = useRef(0)

  const [items, setItems] = useState<GuestItem[]>([])
  const [format, setFormat] = useState<string>(() => {
    try { return localStorage.getItem('pf_copy_format') || 'url' } catch { return 'url' }
  })
  const [ambient, setAmbient] = useState<{ h: number; s: number } | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [copiedIds, setCopiedIds] = useState<Set<number>>(new Set())
  const [oversize, setOversize] = useState<{ file: File; limit: number } | null>(null)

  const hasUncopied = items.some((it) => it.status === 'done' && !copiedIds.has(it.localId))

  useEffect(() => {
    const render = () => kit.renderHomeContent?.(homeContentRef.current, { showHero: false })
    render()
    return kit.onLocaleChange(render)
  }, [kit, loading])

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUncopied) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [hasUncopied])

  const startFiles = useCallback((files: File[]) => {
    const limit = boot.guest_capacity_bytes ?? 0
    if (limit > 0 && files.length === 1 && files[0].size > limit) {
      setOversize({ file: files[0], limit })
      return
    }
    setOversize(null)
    if (ambient == null && files.length > 0 && boot.ambient_color !== false) {
      extractDominantHSL(files[0], (h, s) => setAmbient({ h, s }))
    }

    // Because ensureHandle's callbacks map item.id globally within that handle,
    // create a fresh handle per batch to keep per-batch id mapping exact.
    const batchEntries: GuestItem[] = files.map((f) => {
      seq.current += 1
      return {
        localId: seq.current,
        file: f,
        previewUrl: URL.createObjectURL(f),
        progress: 0,
        status: 'uploading',
      }
    })
    setItems((prev) => [...prev, ...batchEntries])

    const map = new Map<number, number>()
    batchEntries.forEach((entry, idx) => map.set(idx + 1, entry.localId))

    kit.upload<SkinImage>(files, {
      concurrency: 3,
      retries: 1,
      onProgress: (item, pct) => {
        const lid = map.get(item.id)
        if (lid == null) return
        setItems((prev) => prev.map((it) => (it.localId === lid ? { ...it, progress: pct } : it)))
      },
      onFileDone: (res, item) => {
        const lid = map.get(item.id)
        if (lid == null) return
        setItems((prev) => prev.map((it) => (it.localId === lid ? { ...it, status: 'done', progress: 100, result: res } : it)))
      },
      onFileError: (err, item) => {
        const lid = map.get(item.id)
        if (lid == null) return
        setItems((prev) => prev.map((it) => (it.localId === lid ? { ...it, status: 'error', error: err.message || String(err) } : it)))
      },
    })
  }, [kit, boot.guest_capacity_bytes, boot.ambient_color, ambient])

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      const files: File[] = []
      const list = e.clipboardData?.items
      if (!list) return
      for (let i = 0; i < list.length; i++) {
        if (list[i].kind === 'file' && list[i].type.startsWith('image/')) {
          const f = list[i].getAsFile()
          if (f) files.push(f)
        }
      }
      if (files.length) startFiles(files)
    }
    document.addEventListener('paste', onPaste)
    return () => document.removeEventListener('paste', onPaste)
  }, [startFiles])

  const copyOne = async (item: GuestItem) => {
    if (!item.result) return
    try {
      await kit.copy(item.result, format)
      setCopiedIds((prev) => new Set(prev).add(item.localId))
      toast.success(t('skin.copySuccess'))
    } catch {
      toast.error(t('skin.copyFailed'))
    }
  }

  const copyAll = async () => {
    const done = items.filter((it) => it.status === 'done' && it.result)
    const text = done.map((it) => kit.link(it.result, format)).join('\n')
    await kit.copyText(text)
    setCopiedIds(new Set(done.map((d) => d.localId)))
    toast.success(t('skin.batchCopied', { count: done.length }))
  }

  const retryItem = (item: GuestItem) => {
    setItems((prev) => prev.filter((it) => it.localId !== item.localId))
    startFiles([item.file])
  }

  if (!loading && user) {
    return boot.external_routes?.includes('gallery') ? <RedirectTo to="/gallery" /> : <Navigate to="/gallery" replace />
  }

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    )
  }

  if (boot.allow_guest_upload === false) {
    return <RedirectTo to="/login" />
  }

  const doneItems = items.filter((it) => it.status === 'done' && it.result)
  const homeEyebrow = kit.content?.('eyebrow')
  const homeTitle = kit.content?.('title')
  const homeSubtitle = kit.content?.('subtitle')
  const isSingle = items.length === 1
  const onlyItem = items[0]

  return (
    <SkinShell ambientHue={ambient}>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || [])
          if (files.length) startFiles(files)
          e.target.value = ''
        }}
      />
      <div className="mx-auto max-w-4xl py-6 sm:py-12">
        {items.length === 0 && (
          <>
            <div className="mb-10 text-center">
              {homeEyebrow ? <p className="mb-2 text-xs font-medium uppercase tracking-widest text-primary">{homeEyebrow}</p> : null}
              <h1 className="pf-serif-display text-3xl font-semibold tracking-tight sm:text-5xl">{homeTitle || t('skin.guestHeroTitle')}</h1>
              <p className="mt-3 text-sm text-muted-foreground sm:text-base">{homeSubtitle || boot.site_description?.trim() || t('skin.guestHeroSubtitle')}</p>
              {(boot.guest_upload_notice_title || boot.guest_upload_notice_subtitle) && (
                <div className="mt-4 text-xs text-muted-foreground/80">
                  {boot.guest_upload_notice_title && <span className="font-medium text-foreground/80">{boot.guest_upload_notice_title} · </span>}
                  {boot.guest_upload_notice_subtitle}
                </div>
              )}
            </div>

            <div
              onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragOver(false)
                const files = Array.from(e.dataTransfer.files || []).filter((f) => f.type.startsWith('image/'))
                if (files.length) startFiles(files)
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`pf-skin-mat flex min-h-[320px] cursor-pointer flex-col items-center justify-center rounded-2xl border-dashed px-6 py-14 text-center transition-all sm:min-h-[380px] ${
                dragOver ? 'ring-2 ring-primary/50 scale-[1.01]' : 'hover:border-primary/30'
              }`}
            >
              <div className="pf-skin-frame mb-7 flex size-20 items-center justify-center rounded-2xl">
                <UploadCloud className="size-9 text-primary/80" />
              </div>
              <p className="text-lg font-medium text-foreground">{t('skin.guestDropTitle')}</p>
              <p className="mt-2 text-sm text-muted-foreground">{t('skin.guestDropOr')}</p>
              {boot.guest_capacity_bytes ? (
                <p className="mt-6 text-xs text-muted-foreground/75">
                  {t('skin.guestTTLHint', { ttl: formatTTL(boot.guest_image_ttl, t('skin.ttlPermanent')) })} · {formatBytes(boot.guest_capacity_bytes)}
                </p>
              ) : null}
            </div>
          </>
        )}

        {oversize && (
          <div className="pf-skin-mat mx-auto mt-10 max-w-xl rounded-2xl p-8 text-center">
            <AlertCircle className="mx-auto size-10 text-destructive/80" />
            <h2 className="mt-4 text-lg font-semibold">{oversize.file.name}</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              {t('skin.guestFileTooLarge', { size: formatBytes(oversize.file.size), limit: formatBytes(oversize.limit) })}
            </p>
            <Button className="mt-6" onClick={() => { setOversize(null); setTimeout(() => fileInputRef.current?.click(), 50) }}>
              {t('skin.guestChangeImage')}
            </Button>
          </div>
        )}

        {items.length > 0 && isSingle && onlyItem && (
          <div className="pf-skin-mat mx-auto max-w-2xl rounded-2xl p-5 sm:p-7">
            <div className="pf-skin-frame overflow-hidden">
              <div className="relative flex items-center justify-center bg-muted/20">
                <img
                  src={onlyItem.result ? imageURL(onlyItem.result) : onlyItem.previewUrl}
                  alt={onlyItem.file.name}
                  className="pf-skin-blur-progress max-h-[52vh] w-auto max-w-full object-contain"
                  style={{ filter: onlyItem.status === 'done' ? 'blur(0px)' : `blur(${(100 - onlyItem.progress) * 0.12 + 2}px)` }}
                />
                {onlyItem.status !== 'done' && (
                  <div className="absolute inset-0 flex items-center justify-center bg-background/10">
                    <span className="rounded-full bg-card/90 px-3.5 py-1.5 text-sm font-semibold shadow-sm">{onlyItem.progress}%</span>
                  </div>
                )}
              </div>
            </div>

            {onlyItem.status === 'done' && onlyItem.result ? (
              <div className="mt-6 space-y-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-base font-semibold">{onlyItem.file.name}</h2>
                  <span className="text-xs text-muted-foreground">
                    {onlyItem.result.width}×{onlyItem.result.height} · {formatBytes(onlyItem.result.size_bytes)}
                  </span>
                </div>
                <FormatTabs format={format} onChange={(f) => { setFormat(f); try { localStorage.setItem('pf_copy_format', f) } catch { /* ignore */ } }} />
                <LinkCopyRow image={onlyItem.result} format={format} copied={copiedIds.has(onlyItem.localId)} onCopy={() => void copyOne(onlyItem)} />
                <div className="flex items-center justify-between pt-2">
                  <span className="text-xs text-muted-foreground">
                    {t('skin.guestTTLHint', { ttl: formatTTL(boot.guest_image_ttl, t('skin.ttlPermanent')) })}
                  </span>
                  <Button variant="outline" size="sm" onClick={() => setItems([])}>
                    {t('skin.guestChangeAnother')}
                    <ArrowRight className="ml-1 size-3.5" />
                  </Button>
                </div>
              </div>
            ) : onlyItem.status === 'error' ? (
              <div className="mt-6 text-center">
                <p className="text-sm font-medium text-destructive">{onlyItem.error || t('skin.uploadFailed')}</p>
                <div className="mt-4 flex justify-center gap-2">
                  <Button variant="outline" onClick={() => setItems([])}>{t('skin.guestChangeImage')}</Button>
                  <Button onClick={() => retryItem(onlyItem)}>
                    <RefreshCw className="mr-1.5 size-3.5" />
                    {t('skin.guestRetryUpload')}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        )}

        {items.length > 1 && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold">{t('skin.guestMultiResult', { count: doneItems.length })}</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t('skin.guestTTLHint', { ttl: formatTTL(boot.guest_image_ttl, t('skin.ttlPermanent')) })}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <FormatTabs format={format} onChange={setFormat} />
                <Button size="sm" onClick={() => void copyAll()} disabled={doneItems.length === 0}>
                  <Copy className="mr-1.5 size-3.5" />
                  {t('skin.guestCopyAll')}
                </Button>
                <Button size="sm" variant="outline" onClick={() => setItems([])}>{t('skin.guestChangeAnother')}</Button>
              </div>
            </div>

            <div className="space-y-3">
              {items.map((it) => (
                <div key={it.localId} className="pf-skin-mat flex flex-col gap-3 rounded-xl p-3.5 sm:flex-row sm:items-center sm:p-4">
                  <div className="pf-skin-frame size-20 shrink-0 overflow-hidden !p-1">
                    <img src={it.previewUrl} alt="" className="size-full rounded-md object-cover" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{it.file.name}</p>
                    {it.status === 'error' ? (
                      <div className="mt-1.5 flex items-center gap-3 text-xs text-destructive">
                        <span className="truncate">{it.error || t('skin.uploadFailed')}</span>
                        <button type="button" onClick={() => retryItem(it)} className="font-medium underline">{t('skin.retry')}</button>
                      </div>
                    ) : it.status === 'done' ? (
                      <p className="mt-1 truncate text-xs text-muted-foreground">{it.result ? imageURL(it.result) : ''}</p>
                    ) : (
                      <div className="mt-2 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-muted">
                        <div className="h-full bg-primary transition-all" style={{ width: `${it.progress}%` }} />
                      </div>
                    )}
                  </div>
                  {it.status === 'done' && (
                    <Button size="sm" variant={copiedIds.has(it.localId) ? 'secondary' : 'default'} onClick={() => void copyOne(it)}>
                      {copiedIds.has(it.localId) ? <Check className="mr-1 size-3.5" /> : <Copy className="mr-1 size-3.5" />}
                      {t('skin.copyLink')}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      <div ref={homeContentRef} className="mx-auto max-w-4xl pb-8" />
    </SkinShell>
  )
}

function RedirectTo({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(to)
  }, [to])
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-primary border-t-transparent" />
    </div>
  )
}

export function FormatTabs({ format, onChange }: { format: string; onChange: (f: string) => void }) {
  return (
    <div className="inline-flex rounded-lg bg-muted/70 p-1">
      {FORMATS.map((f) => (
        <button
          key={f.id}
          type="button"
          onClick={() => onChange(f.id)}
          className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
            format === f.id ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {f.label}
        </button>
      ))}
    </div>
  )
}

export function LinkCopyRow({ image, format, copied, onCopy }: {
  image: SkinImage
  format: string
  copied: boolean
  onCopy: () => void
}) {
  const kit = getKit()
  const { t } = useTranslation()
  const text = kit.link(image, format)
  return (
    <div className="flex items-center gap-2">
      <input
        readOnly
        value={text}
        onFocus={(e) => e.currentTarget.select()}
        className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 font-mono text-xs text-foreground outline-none"
      />
      <Button className="h-11 px-4" onClick={onCopy}>
        {copied ? <Check className="mr-1.5 size-4" /> : <Copy className="mr-1.5 size-4" />}
        {t('skin.copyLink')}
      </Button>
    </div>
  )
}
