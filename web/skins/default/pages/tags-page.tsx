import { useState } from 'react'
import { SkinLink as Link } from '../skin-link'
import { useTranslation } from 'react-i18next'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Hash, Plus, Tag as TagIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { getKit } from '../kit-types'
import { SkinShell } from '../layout'

export function TagsPage() {
  const { t } = useTranslation()
  const kit = getKit()
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  const { data: tags = [], isLoading } = useQuery({
    queryKey: ['skin-tags'],
    queryFn: () => kit.tags.list(),
  })

  const createTag = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed || busy) return
    setBusy(true)
    try {
      await kit.tags.create({ name: trimmed })
      setName('')
      await qc.invalidateQueries({ queryKey: ['skin-tags'] })
    } catch (err) {
      toast.error((err as Error).message || t('skin.saveFailed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SkinShell>
      <div className="space-y-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{t('skin.tagsPage')}</h1>
            <p className="mt-1 text-xs text-muted-foreground">{t('skin.tagsFilterHint')}</p>
          </div>
        </div>

        <form onSubmit={(e) => void createTag(e)} className="pf-skin-mat flex gap-2.5 rounded-2xl p-4">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('skin.newTagPlaceholder')}
            maxLength={255}
            className="h-10 flex-1 rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-primary"
          />
          <Button type="submit" disabled={!name.trim() || busy} className="h-10">
            <Plus className="mr-1.5 size-4" />
            {t('skin.createTagAction')}
          </Button>
        </form>

        {isLoading ? (
          <div className="flex justify-center py-24">
            <div className="h-7 w-7 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : tags.length === 0 ? (
          <div className="pf-skin-mat flex flex-col items-center justify-center rounded-2xl border-dashed py-24 text-center">
            <TagIcon className="size-10 text-muted-foreground/40" />
            <p className="mt-4 text-base font-medium">{t('skin.noTags')}</p>
            <p className="mt-1.5 text-xs text-muted-foreground">{t('skin.noTagsHint')}</p>
          </div>
        ) : (
          <div className="pf-skin-mat flex flex-wrap gap-3 rounded-2xl p-6">
            {tags.map((tag) => (
              <Link
                key={tag.id}
                to={`/gallery?tag_ids=${tag.id}`}
                className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-background px-3.5 py-1.5 text-sm font-medium text-foreground/90 shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:text-primary"
              >
                <Hash className="size-3.5 text-muted-foreground" />
                {tag.name}
              </Link>
            ))}
          </div>
        )}
      </div>
    </SkinShell>
  )
}
