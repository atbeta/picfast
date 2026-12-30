import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { downloadZip } from 'client-zip'
import { Copy, Download, FolderInput, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { getKit } from '../kit-types'
import type { AlbumOption, SkinImage } from '../skin-context'

async function downloadImages(images: SkinImage[]) {
  // Fetch one original at a time. Number entries so duplicate filenames survive extraction.
  async function* originals() {
    for (const [index, image] of images.entries()) {
      const response = await fetch(`/i/${encodeURIComponent(image.key)}.${encodeURIComponent(image.extension)}?download=1`)
      if (!response.ok || response.headers.get('content-type')?.startsWith('text/html')) {
        throw new Error('Image unavailable')
      }
      const name = (image.origin_name || image.key + '.' + image.extension).replace(/[\\/:*?"<>|]/g, '_')
      yield { name: String(index + 1).padStart(2, '0') + '-' + name, input: response }
    }
  }

  const blob = await downloadZip(originals()).blob()
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'picfast-' + Date.now() + '.zip'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}

interface BatchProps {
  images: SkinImage[]
  albums: AlbumOption[]
  format: string
  busy: boolean
  setBusy: (value: boolean) => void
  clear: () => void
}

export function GalleryBatch({ images, albums, format, busy, setBusy, clear }: BatchProps) {
  const { t } = useTranslation()
  const kit = getKit()
  const qc = useQueryClient()
  const [destination, setDestination] = useState('')
  const count = images.length

  const run = async (action: 'copy' | 'download' | 'move' | 'delete') => {
    if (!count || busy) return
    if (action === 'delete' && !window.confirm(t('skin.confirmBatchDelete', { count }))) return
    if (action === 'move' && !destination) return
    setBusy(true)
    try {
      if (action === 'copy') {
        await kit.copyText(images.map((image) => kit.link(image, format)).join('\n'))
        toast.success(t('skin.batchCopied', { count }))
        return
      }
      if (action === 'download') {
        await downloadImages(images)
        return
      }

      if (action === 'delete') {
        const result = await kit.images.batchRemove(images.map((image) => image.key))
        if (result.failed) toast.error(t('images.batchDeletePartial'))
        else toast.success(t('skin.deleteSuccessSimple'))
      } else {
        const album_id = destination === 'none' ? null : Number(destination)
        let failed = 0
        for (const image of images) {
          try {
            await kit.images.update(image.key, { album_id })
          } catch {
            failed++
          }
        }
        if (failed) toast.error(t('skin.moveFailed', { count: failed }))
        else toast.success(t('skin.moved', { count }))
      }
      clear()
      await Promise.all(['skin-images', 'skin-albums', 'skin-album-cover-images'].map(
        (key) => qc.invalidateQueries({ queryKey: [key] }),
      ))
    } catch {
      const errors = { copy: 'skin.copyFailed', download: 'skin.downloadFailed', move: 'skin.saveFailed', delete: 'skin.deleteFailed' }
      toast.error(t(errors[action]))
    } finally {
      setBusy(false)
    }
  }

  return (
    <fieldset disabled={busy} aria-busy={busy} data-testid="gallery-batch"
      className="pf-skin-mat flex min-w-0 flex-wrap items-center gap-2 rounded-xl px-4 py-3 disabled:opacity-70">
      <span className="mr-auto text-xs font-medium" role="status">
        {busy ? t('skin.batchBusy') : t('skin.selectedCount', { count })}
      </span>
      <Button size="sm" variant="outline" onClick={() => void run('copy')}>
        <Copy />{t('skin.batchCopy')}
      </Button>
      <Button size="sm" variant="outline" onClick={() => void run('download')} data-testid="gallery-download">
        <Download />{t('skin.batchDownload')}
      </Button>
      <div className="flex min-w-0 max-w-full items-center gap-2">
        <select value={destination} onChange={(e) => setDestination(e.target.value)}
          aria-label={t('skin.moveToAlbum')} data-testid="gallery-destination"
          className="h-8 min-w-0 max-w-44 rounded-lg border border-input bg-background px-2 text-xs">
          <option value="" disabled>{t('skin.moveToAlbum')}</option>
          {albums.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          <option value="none">{t('skin.removeFromAlbum')}</option>
        </select>
        <Button size="sm" variant="outline" disabled={!destination || busy} onClick={() => void run('move')} data-testid="gallery-move">
          <FolderInput />{t('skin.move')}
        </Button>
      </div>
      <Button size="sm" variant="destructive" onClick={() => void run('delete')}>
        <Trash2 />{t('skin.batchDelete')}
      </Button>
      <Button size="sm" variant="ghost" onClick={clear} aria-label={t('skin.deselectAll')}>
        <X />
      </Button>
    </fieldset>
  )
}
