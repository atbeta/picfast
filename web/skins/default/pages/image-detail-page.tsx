import { useState } from 'react'
import { SkinLink as Link } from '../skin-link'
import { useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowLeft, Copy, Check } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { getKit } from '../kit-types'
import { formatBytes, imageURL, useSkinSession, type SkinImage } from '../skin-context'
import { SkinShell } from '../layout'

export function ImageDetailPage() {
  const { key = '' } = useParams()
  const { t } = useTranslation()
  const kit = getKit()
  const { user } = useSkinSession()
  const [format, setFormat] = useState('url')
  const [copied, setCopied] = useState(false)

  const { data: img, isLoading, isError } = useQuery({
    queryKey: ['skin-public-image', key, user ? user.id : 'guest'],
    queryFn: () =>
      (user
        ? kit.images.get(key).catch(() => kit.images.publicGet(key))
        : kit.images.publicGet(key)) as unknown as Promise<SkinImage>,
    retry: false,
  })

  const { data: tags } = useQuery({
    queryKey: ['skin-image-tags', img?.id],
    enabled: !!user && !!img?.id,
    queryFn: () => kit.tags.forImage(img!.id),
  })

  const { data: albumsPage } = useQuery({
    queryKey: ['skin-detail-albums'],
    enabled: !!user && !!img?.album_id,
    queryFn: () => kit.albums.list({ page: 1, page_size: 100 }),
  })
  const album = albumsPage?.items?.find((a) => a.id === img?.album_id)

  return (
    <SkinShell>
      <div>
        <Link to="/gallery" className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-3.5" />
          {t('skin.backToGallery')}
        </Link>

        {isLoading ? (
          <div className="flex justify-center py-28">
            <div className="h-7 w-7 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : isError || !img ? (
          <div className="pf-skin-mat mt-8 rounded-2xl p-12 text-center text-sm text-muted-foreground">{t('skin.imageNotFound')}</div>
        ) : (
          <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
            <div className="pf-skin-frame flex min-h-[280px] items-center justify-center overflow-hidden">
              <img src={imageURL(img)} alt={img.origin_name} className="max-h-[78vh] w-auto max-w-full rounded-md object-contain" />
            </div>
            <div className="pf-skin-mat h-fit rounded-2xl p-5 space-y-5">
              <div>
                <h1 className="text-lg font-semibold tracking-tight break-all">{img.origin_name}</h1>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {img.width}×{img.height} · {formatBytes(img.size_bytes)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground/80">{new Date(img.created_at).toLocaleString()}</p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-md bg-muted px-2 py-0.5 font-medium text-muted-foreground">
                    {img.permission === 0 ? t('skin.privateLabel') : t('skin.publicLabel')}
                  </span>
                  {album && (
                    <Link to={`/gallery?album_id=${album.id}`} className="rounded-md bg-muted px-2 py-0.5 text-muted-foreground hover:text-foreground">
                      {album.name}
                    </Link>
                  )}
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'url', label: 'URL' },
                    { id: 'markdown', label: 'Markdown' },
                    { id: 'html', label: 'HTML' },
                    { id: 'bbcode', label: 'BBCode' },
                  ].map((f) => (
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

                <input
                  readOnly
                  value={kit.link(img, format)}
                  onFocus={(e) => e.currentTarget.select()}
                  className="h-10 w-full rounded-lg border border-input bg-background px-3 font-mono text-xs outline-none"
                />
                <Button
                  className="w-full"
                  onClick={async () => {
                    await kit.copy(img, format)
                    setCopied(true)
                    setTimeout(() => setCopied(false), 1500)
                    toast.success(t('skin.copySuccess'))
                  }}
                >
                  {copied ? <Check className="mr-1.5 size-4" /> : <Copy className="mr-1.5 size-4" />}
                  {t('skin.copyLink')}
                </Button>

                <a
                  href={imageURL(img)}
                  target="_blank"
                  rel="noreferrer"
                  className="block text-center text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
                >
                  {t('skin.openOriginal')} ↗
                </a>
              </div>

              {tags && tags.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">{t('skin.tagsPage')}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {tags.map((tag) => (
                      <Link
                        key={tag.id}
                        to={`/gallery?tag_ids=${tag.id}`}
                        className="rounded-full border border-border/60 bg-background px-2.5 py-1 text-xs text-foreground/85 transition-colors hover:border-primary/50 hover:text-primary"
                      >
                        # {tag.name}
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              {img.exif_data && (
                <details className="rounded-lg border border-border/50 bg-muted/20 p-3 text-xs">
                  <summary className="cursor-pointer font-medium text-muted-foreground">{t('skin.exifInfo')}</summary>
                  <pre className="mt-2 overflow-x-auto whitespace-pre-wrap text-[11px] leading-4 text-foreground/80">
                    {typeof img.exif_data === 'string' ? img.exif_data : JSON.stringify(img.exif_data, null, 2)}
                  </pre>
                </details>
              )}
            </div>
          </div>
        )}
      </div>
    </SkinShell>
  )
}
