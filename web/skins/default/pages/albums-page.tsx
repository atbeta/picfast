import { useMemo, useState } from 'react'
import { SkinLink as Link } from '../skin-link'
import { useTranslation } from 'react-i18next'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { FolderOpen, Plus, Pencil, Trash2, Check, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { getKit } from '../kit-types'
import { imageThumb, type AlbumOption } from '../skin-context'
import { SkinShell } from '../layout'

export function AlbumsPage() {
  const { t } = useTranslation()
  const kit = getKit()
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [intro, setIntro] = useState('')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editName, setEditName] = useState('')
  const [editIntro, setEditIntro] = useState('')
  const [busy, setBusy] = useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ['skin-albums'],
    queryFn: () => kit.albums.list({ page: 1, page_size: 100 }),
  })
  const albums: AlbumOption[] = (data?.items ?? []) as AlbumOption[]

  const { data: imageData } = useQuery({
    queryKey: ['skin-album-cover-images'],
    queryFn: () => kit.images.list({ page: 1, page_size: 100 }),
  })

  const coversByAlbum = useMemo(() => {
    const map = new Map<number, string[]>()
    for (const im of imageData?.items ?? []) {
      if (!im.album_id) continue
      const arr = map.get(im.album_id) ?? []
      if (arr.length < 4) {
        arr.push(imageThumb(im))
        map.set(im.album_id, arr)
      }
    }
    return map
  }, [imageData])

  const invalidate = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['skin-albums'] }),
      qc.invalidateQueries({ queryKey: ['skin-album-cover-images'] }),
    ])
  }

  const createAlbum = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    try {
      await kit.albums.create({ name: name.trim(), intro: intro.trim() })
      setName('')
      setIntro('')
      await invalidate()
      toast.success(t('skin.saved'))
    } catch (err) {
      toast.error((err as Error).message || t('skin.saveFailed'))
    } finally {
      setBusy(false)
    }
  }

  const saveEdit = async (id: number) => {
    if (!editName.trim() || busy) return
    setBusy(true)
    try {
      await kit.albums.update(id, { name: editName.trim(), intro: editIntro.trim() })
      setEditingId(null)
      await invalidate()
      toast.success(t('skin.saved'))
    } catch (err) {
      toast.error((err as Error).message || t('skin.saveFailed'))
    } finally {
      setBusy(false)
    }
  }

  const removeAlbum = async (a: AlbumOption) => {
    if (!window.confirm(t('skin.confirmDeleteAlbum', { name: a.name }))) return
    try {
      await kit.albums.remove(a.id)
      await invalidate()
      toast.success(t('skin.deleteSuccessSimple'))
    } catch (err) {
      toast.error((err as Error).message || t('skin.deleteFailed'))
    }
  }

  return (
    <SkinShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{t('skin.albumsPage')}</h1>
            <p className="mt-1 text-xs text-muted-foreground">{t('skin.albumsPageHint')}</p>
          </div>
        </div>

        <form onSubmit={(e) => void createAlbum(e)} className="pf-skin-mat flex flex-col gap-2.5 rounded-2xl p-4 sm:flex-row sm:items-center">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('skin.albumNamePlaceholder')}
            className="h-10 flex-1 rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-primary"
          />
          <input
            value={intro}
            onChange={(e) => setIntro(e.target.value)}
            placeholder={t('skin.albumIntroPlaceholder')}
            className="h-10 flex-1 rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-primary"
          />
          <Button type="submit" disabled={!name.trim() || busy} className="h-10">
            <Plus className="mr-1.5 size-4" />
            {t('skin.createAlbum')}
          </Button>
        </form>

        {isLoading ? (
          <div className="flex justify-center py-24">
            <div className="h-7 w-7 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : albums.length === 0 ? (
          <div className="pf-skin-mat flex flex-col items-center justify-center rounded-2xl border-dashed py-24 text-center">
            <FolderOpen className="size-10 text-muted-foreground/40" />
            <p className="mt-4 text-base font-medium">{t('skin.noAlbums')}</p>
            <p className="mt-1.5 text-xs text-muted-foreground">{t('skin.noAlbumsHint')}</p>
          </div>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {albums.map((a) => {
              // Older images can be outside the recent gallery page.
              const covers = coversByAlbum.get(a.id) ?? (a.cover_md5 ? [`/t/${a.cover_md5}.png`] : [])
              const isEditing = editingId === a.id
              return (
                <div key={a.id} className="pf-skin-mat group flex flex-col overflow-hidden rounded-2xl p-3 transition-all hover:-translate-y-0.5 hover:shadow-lg">
                  {isEditing ? (
                    <div className="space-y-2.5 p-2">
                      <input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm outline-none"
                      />
                      <input
                        value={editIntro}
                        onChange={(e) => setEditIntro(e.target.value)}
                        placeholder={t('skin.albumIntroPlaceholder')}
                        className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-xs outline-none"
                      />
                      <div className="flex justify-end gap-1.5">
                        <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                          <X className="size-3.5" />
                        </Button>
                        <Button size="sm" disabled={!editName.trim() || busy} onClick={() => void saveEdit(a.id)}>
                          <Check className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <Link to={`/gallery?album_id=${a.id}`} className="pf-skin-frame block aspect-[4/3] overflow-hidden">
                        {covers.length === 0 ? (
                          <div className="flex size-full items-center justify-center bg-muted/30">
                            <FolderOpen className="size-10 text-muted-foreground/30" />
                          </div>
                        ) : (
                          <div className="grid size-full grid-cols-2 grid-rows-2 gap-0.5 bg-border/30">
                            {Array.from({ length: 4 }).map((_, idx) => (
                              <div key={idx} className="overflow-hidden bg-background">
                                {covers[idx] && (
                                  <img src={covers[idx]} alt="" loading="lazy" className="pf-frame-zoom size-full object-cover" />
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </Link>
                      <div className="mt-3 px-1">
                        <Link to={`/gallery?album_id=${a.id}`} className="pf-serif-display block truncate text-lg font-semibold hover:text-primary">
                          {a.name}
                        </Link>
                        <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{a.intro || ' '}</p>
                        <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                          <span>{t('skin.imageCountLabel', { count: a.image_num ?? 0 })}</span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(a.id)
                                setEditName(a.name)
                                setEditIntro(a.intro || '')
                              }}
                              title={t('skin.editAlbum')}
                              className="rounded-md p-1.5 hover:bg-muted hover:text-foreground"
                            >
                              <Pencil className="size-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void removeAlbum(a)}
                              title={t('skin.delete')}
                              className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </SkinShell>
  )
}

