import { Plus, Trash2 } from 'lucide-react'
import { useFieldArray, type Control, type UseFormRegister } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import { fieldInputCls, fieldTextareaCls, type SettingsForm } from './form'

interface HomeBlocksFieldProps {
  control: Control<SettingsForm>
  register: UseFormRegister<SettingsForm>
}

export function HomeBlocksField({ control, register }: HomeBlocksFieldProps) {
  const { t } = useTranslation()
  const { fields, append, remove } = useFieldArray({ control, name: 'home_blocks' })
  return (
    <div className="space-y-3">
      {fields.map((field, index) => (
        <section key={field.id} className="space-y-3 rounded-xl border border-border/60 bg-muted/20 p-4">
          <div className="flex items-center justify-between gap-3">
            <h4 className="text-sm font-medium">{t('admin.homeBlock')} {index + 1}</h4>
            <button type="button" onClick={() => remove(index)} aria-label={t('admin.removeLink')} className="text-muted-foreground hover:text-destructive">
              <Trash2 className="size-4" />
            </button>
          </div>
          <input {...register(`home_blocks.${index}.title`)} maxLength={200} placeholder={t('admin.homeBlockTitle')} className={fieldInputCls} />
          <textarea {...register(`home_blocks.${index}.body`)} maxLength={4000} placeholder={t('admin.homeBlockBody')} className={fieldTextareaCls} />
          <div className="grid gap-2 sm:grid-cols-2">
            <input {...register(`home_blocks.${index}.link_label`)} maxLength={80} placeholder={t('admin.homeBlockLinkLabel')} className={fieldInputCls} />
            <input {...register(`home_blocks.${index}.link_url`)} maxLength={2048} placeholder="https:// 或 /path" className={fieldInputCls} />
          </div>
        </section>
      ))}
      <button
        type="button"
        disabled={fields.length >= 6}
        onClick={() => append({ title: '', body: '', link_label: '', link_url: '' })}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-input bg-background px-3 text-xs font-medium hover:bg-muted disabled:opacity-50"
      >
        <Plus className="size-4" />{t('admin.addHomeBlock')}
      </button>
    </div>
  )
}
