import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { UploadCloud, Copy, RotateCw } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { getKit } from '../kit-types'
import { formatBytes, type AlbumOption, useUploadQueue } from '../skin-context'
import { SkinShell } from '../layout'

interface StrategyOption {
  id: number
  name: string
  strategy_type: string
}

export function UploadPage() {
  const { t } = useTranslation()
  const kit = getKit()
  const queue = useUploadQueue()
  const [strategies, setStrategies] = useState<StrategyOption[]>([])
  const [strategyId, setStrategyId] = useState<number | null>(null)
  const [albumId, setAlbumId] = useState<number | null>(() => Number(localStorage.getItem('default_album_id')) || null)
  const [permission, setPermission] = useState<number>(() => (localStorage.getItem('default_permission') === '0' ? 0 : 1))
  const [dragOver, setDragOver] = useState(false)
  const [format, setFormat] = useState('url')

  const { data: albumsData } = useQuery({
    queryKey: ['skin-albums'],
    queryFn: () => kit.api<{ items: AlbumOption[] }>('/albums', { params: { page: 1, page_size: 100 } }),
  })
  const albums = albumsData?.items ?? []

  useEffect(() => {
    kit.api<StrategyOption[]>('/strategies')
      .then((list) => {
        const arr = Array.isArray(list) ? list : []
        setStrategies(arr)
        const saved = Number(localStorage.getItem('default_strategy_id')) || null
        setStrategyId(saved && arr.some((s) => s.id === saved) ? saved : (arr[0]?.id ?? null))
      })
      .catch(() => setStrategies([]))
  }, [kit])

  const doneResults = queue.items.filter((it) => it.status === 'done' && it.result)
  const recentResults = doneResults.slice(0, 40)

  return (
    <SkinShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{t('skin.uploadPage')}</h1>
            <p className="mt-1 text-xs text-muted-foreground">{t('skin.uploadAnywhereHint')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {strategies.length > 0 && (
              <select
                value={strategyId ?? ''}
                onChange={(e) => {
                  const id = Number(e.target.value)
                  setStrategyId(id)
                  localStorage.setItem('default_strategy_id', String(id))
                }}
                className="h-9 rounded-lg border border-input bg-card px-3 text-xs outline-none"
              >
                {strategies.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            )}
            <select
              value={albumId ?? 'none'}
              onChange={(e) => {
                const v = e.target.value
                const next = v === 'none' ? null : Number(v)
                setAlbumId(next)
                if (next) localStorage.setItem('default_album_id', String(next))
                else localStorage.removeItem('default_album_id')
              }}
              className="h-9 rounded-lg border border-input bg-card px-3 text-xs outline-none"
            >
              <option value="none">{t('albums.noAlbum', { defaultValue: '不指定相册' })}</option>
              {albums.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
            <select
              value={String(permission)}
              onChange={(e) => {
                const v = Number(e.target.value)
                setPermission(v)
                localStorage.setItem('default_permission', String(v))
              }}
              className="h-9 rounded-lg border border-input bg-card px-3 text-xs outline-none"
            >
              <option value="1">{t('skin.publicLabel')}</option>
              <option value="0">{t('skin.privateLabel')}</option>
            </select>
          </div>
        </div>

        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setDragOver(false)
            const files = Array.from(e.dataTransfer.files || []).filter((f) => f.type.startsWith('image/'))
            if (files.length) queue.enqueue(files, { strategyId, albumId, permission })
          }}
          className={`pf-skin-mat flex min-h-[240px] flex-col items-center justify-center rounded-2xl border-dashed px-6 py-12 text-center transition-all ${dragOver ? 'ring-2 ring-primary/50' : ''}`}
        >
          <UploadCloud className="size-11 text-primary/80" />
          <p className="mt-4 text-base font-medium">{t('skin.guestDropTitle')}</p>
          <p className="mt-1.5 text-xs text-muted-foreground">{t('skin.guestDropOr')}</p>
          <input
            id="pf-upload-page-input"
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files || [])
              if (files.length) queue.enqueue(files, { strategyId, albumId, permission })
              e.target.value = ''
            }}
          />
          <Button className="mt-5" variant="outline" size="sm" onClick={() => document.getElementById('pf-upload-page-input')?.click()}>
            {t('skin.guestChangeImage')}
          </Button>
        </div>

        {recentResults.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">{t('skin.uploadPage')} · {doneResults.length}</h2>
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  await kit.copyText(doneResults.map((it) => kit.link(it.result, format)).join('\n'))
                  toast.success(t('skin.copySuccess'))
                }}
              >
                {t('skin.guestCopyAll')}
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {recentResults.map((it) => (
                <div key={it.localId} className="pf-skin-mat flex items-center gap-3 rounded-xl p-3">
                  <img src={it.previewUrl} alt="" className="size-16 shrink-0 rounded-lg object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium">{it.file.name}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{formatBytes(it.file.size)}</p>
                    <div className="mt-2 flex gap-2">
                      <Button size="xs" onClick={() => void kit.copy(it.result!, format).then(() => toast.success(t('skin.copySuccess')))}>
                        <Copy className="mr-1 size-3" />
                        {t('skin.copyLink')}
                      </Button>
                      <select
                        value={format}
                        onChange={(e) => setFormat(e.target.value)}
                        className="h-6 rounded-md border border-input bg-background px-1.5 text-[11px]"
                      >
                        <option value="url">URL</option>
                        <option value="markdown">Markdown</option>
                        <option value="html">HTML</option>
                        <option value="bbcode">BBCode</option>
                      </select>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {queue.items.some((it) => it.status === 'error') && (
          <div className="space-y-2">
            {queue.items.filter((it) => it.status === 'error').map((it) => (
              <div key={it.localId} className="flex items-center justify-between rounded-xl bg-destructive/10 px-4 py-3 text-xs text-destructive">
                <span className="truncate">{it.file.name}: {it.error}</span>
                <button type="button" onClick={() => queue.retry(it.localId)} className="ml-3 inline-flex shrink-0 items-center gap-1 font-medium">
                  <RotateCw className="size-3" />
                  {t('skin.retry')}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </SkinShell>
  )
}
