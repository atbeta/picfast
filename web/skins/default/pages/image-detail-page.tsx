import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowLeft, Copy, Check } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { getKit } from '../kit-types'
import { formatBytes, imageURL, type SkinImage } from '../skin-context'
import { SkinShell } from '../layout'

export function ImageDetailPage() {
  const { key = '' } = useParams()
  const { t } = useTranslation()
  const kit = getKit()
  const [format, setFormat] = useState('url')
  const [copied, setCopied] = useState(false)

  const { data: img, isLoading, isError } = useQuery({
    queryKey: ['skin-public-image', key],
    queryFn: () => kit.images.publicGet(key) as unknown as Promise<SkinImage>,
    retry: false,
  })

  return (
    <SkinShell>
      <div className="mx-auto max-w-5xl">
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
          <div className="mt-5 grid gap-8 lg:grid-cols-[1fr_360px]">
            <div className="pf-skin-frame flex items-center justify-center">
              <img src={imageURL(img)} alt={img.origin_name} className="max-h-[75vh] w-auto rounded-md object-contain" />
            </div>
            <div className="pf-skin-mat h-fit rounded-2xl p-5 space-y-5">
              <div>
                <h1 className="pf-serif-display text-lg font-semibold break-all">{img.origin_name}</h1>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {img.width}×{img.height} · {formatBytes(img.size_bytes)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground/80">{new Date(img.created_at).toLocaleString()}</p>
              </div>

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
