import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { extractErrorMessage } from '@/lib/error-handler'
import { updateSkinSettings, type SkinInfo, type SkinSettingSchema } from '@/lib/skin-api'

interface SkinSettingsFormProps {
  skin: SkinInfo
  stored: Record<string, unknown>
  onSaved: () => Promise<void>
}

function initialValues(schema: SkinSettingSchema[], stored: Record<string, unknown>) {
  return Object.fromEntries(schema.map((setting) => [setting.key, stored[setting.key] ?? setting.default ?? (setting.type === 'boolean' ? false : '')]))
}

export function SkinSettingsForm({ skin, stored, onSaved }: SkinSettingsFormProps) {
  const { t } = useTranslation()
  const schema = skin.settings_schema ?? []
  const [values, setValues] = useState<Record<string, unknown>>(() => initialValues(schema, stored))
  const [saving, setSaving] = useState(false)
  if (schema.length === 0) return null

  const update = (key: string, value: unknown) => setValues((current) => ({ ...current, [key]: value }))
  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setSaving(true)
    try {
      await updateSkinSettings(values)
      toast.success(t('skin.settingsSaved'))
      await onSaved()
    } catch (error) {
      toast.error(extractErrorMessage(error, t('skin.settingsSaveFailed')))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="rounded-2xl border border-border/50 bg-card p-5 shadow-sm sm:p-6">
      <h2 className="text-base font-semibold">{t('skin.skinOptionsTitle', { name: skin.name })}</h2>
      <p className="mt-1 text-xs text-muted-foreground">{t('skin.settingsDesc')}</p>
      <form onSubmit={submit} className="mt-5 space-y-4">
        {schema.map((setting) => {
          const value = values[setting.key]
          const label = setting.label + (setting.required ? ' *' : '')
          if (setting.type === 'boolean') {
            return (
              <div key={setting.key} className="flex items-center justify-between gap-4 rounded-xl border border-border/60 bg-muted/20 p-4">
                <div><div className="text-sm font-medium">{label}</div>{setting.description ? <p className="mt-0.5 text-xs text-muted-foreground">{setting.description}</p> : null}</div>
                <Switch checked={Boolean(value)} onCheckedChange={(checked) => update(setting.key, checked)} />
              </div>
            )
          }
          return (
            <label key={setting.key} className="block space-y-2">
              <span className="text-sm font-medium">{label}</span>
              {setting.description ? <span className="block text-xs text-muted-foreground">{setting.description}</span> : null}
              {setting.type === 'textarea' ? (
                <textarea
                  value={String(value ?? '')}
                  required={setting.required}
                  placeholder={setting.placeholder}
                  onChange={(event) => update(setting.key, event.target.value)}
                  className="min-h-24 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary"
                />
              ) : setting.type === 'select' ? (
                <select
                  value={String(value ?? '')}
                  required={setting.required}
                  onChange={(event) => update(setting.key, event.target.value)}
                  className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-primary"
                >
                  {(setting.options ?? []).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              ) : (
                <input
                  type={setting.type === 'color' ? 'color' : setting.type === 'number' ? 'number' : 'text'}
                  value={String(value ?? '')}
                  required={setting.required}
                  placeholder={setting.placeholder}
                  min={setting.min}
                  max={setting.max}
                  step={setting.type === 'number' ? 'any' : undefined}
                  onChange={(event) => {
                    if (setting.type === 'number') {
                      const number = event.target.valueAsNumber
                      update(setting.key, Number.isNaN(number) ? undefined : number)
                    } else update(setting.key, event.target.value)
                  }}
                  className={setting.type === 'color' ? 'h-10 w-20 rounded-lg border border-input bg-background p-1' : 'h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-primary'}
                />
              )}
            </label>
          )
        })}
        <Button type="submit" disabled={saving}>{saving ? t('skin.installing') : t('skin.save')}</Button>
      </form>
    </section>
  )
}
