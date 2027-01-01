import { Plus, Trash2 } from 'lucide-react'
import { useFieldArray, type Control, type UseFormRegister } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { fieldInputCls, type SettingsForm } from './form'

interface LinkListFieldProps {
  control: Control<SettingsForm>
  register: UseFormRegister<SettingsForm>
  name: 'header_links' | 'footer_links'
  title: string
  description: string
  requireURL?: boolean
}

export function LinkListField({ control, register, name, title, description, requireURL = false }: LinkListFieldProps) {
  const { t } = useTranslation()
  const { fields, append, remove } = useFieldArray({ control, name })

  return (
    <section className="space-y-3 rounded-xl border border-border/60 bg-muted/20 p-4 md:p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h4 className="text-sm font-medium text-foreground">{title}</h4>
          <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        </div>
        <button
          type="button"
          disabled={fields.length >= 12}
          onClick={() => append({ label: '', url: '' })}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-input bg-background px-3 text-xs font-medium hover:bg-muted disabled:opacity-50"
        >
          <Plus className="size-3.5" />
          {t('admin.addLink')}
        </button>
      </div>
      {fields.length === 0 ? <p className="py-2 text-xs text-muted-foreground">{t('admin.noCustomLinks')}</p> : null}
      <div className="space-y-3">
        {fields.map((field, index) => (
          <div key={field.id} className="grid gap-2 sm:grid-cols-[minmax(120px,0.65fr)_minmax(200px,1.35fr)_36px]">
            <input
              {...register(`${name}.${index}.label`)}
              aria-label={t('admin.linkLabel')}
              placeholder={t('admin.linkLabelPlaceholder')}
              maxLength={80}
              className={fieldInputCls}
            />
            <input
              {...register(`${name}.${index}.url`)}
              aria-label={t('admin.linkURL')}
              placeholder={requireURL ? 'https://example.com' : t('admin.optionalLinkPlaceholder')}
              maxLength={2048}
              className={fieldInputCls}
            />
            <button
              type="button"
              onClick={() => remove(index)}
              aria-label={t('admin.removeLink')}
              title={t('admin.removeLink')}
              className="inline-flex size-10 items-center justify-center rounded-lg border border-input bg-background text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
      </div>
    </section>
  )
}
