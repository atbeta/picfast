import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod/v4'
import { zodResolver } from '@hookform/resolvers/zod'
import { toast } from 'sonner'
import { useQuery } from '@tanstack/react-query'
import { createSetupAdmin, saveTokens } from '../../lib/auth'
import { updateAdminSettings } from '../../lib/admin-api'
import { getSiteConfig } from '../../lib/site-config'
import { extractErrorMessage } from '../../lib/error-handler'

const setupSchema = z.object({
  name: z.string().min(1),
  email: z.email(),
  password: z.string().min(8),
  appName: z.string().trim().min(1).max(80),
  siteDescription: z.string().max(500),
  colorMode: z.enum(['system', 'light', 'dark']),
})
type SetupForm = z.infer<typeof setupSchema>

export function SetupPage() {
  const { t } = useTranslation()
  const [serverError, setServerError] = useState('')
  const { data: site } = useQuery({ queryKey: ['site-config'], queryFn: getSiteConfig })

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SetupForm>({
    resolver: zodResolver(setupSchema),
    defaultValues: {
      appName: site?.app_name || 'PicFast',
      siteDescription: site?.site_description || '',
      colorMode: 'system',
    },
  })

  const onSubmit = async (data: SetupForm) => {
    setServerError('')
    try {
      const tokens = await createSetupAdmin(data.email, data.password, data.name)
      saveTokens(tokens)
      try {
        await updateAdminSettings({
          app_name: data.appName.trim(),
          site_description: data.siteDescription.trim(),
          theme_config: { mode: data.colorMode },
        })
      } catch {
        toast.error(t('setup.brandingFailed'))
        window.location.assign('/admin/site')
        return
      }
      toast.success(t('setup.success'))
      window.location.assign('/admin')
    } catch (err: unknown) {
      setServerError(extractErrorMessage(err, t('setup.failed')))
    }
  }

  return (
    <section className="mx-auto w-full max-w-md rounded-xl border border-border bg-card p-6 text-card-foreground">
      <p className="text-sm font-medium text-primary">{t('setup.eyebrow')}</p>
      <h1 className="mt-2 text-xl font-semibold">{t('setup.title')}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{t('setup.description')}</p>

      <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
        <div>
          <label htmlFor="setup-name" className="mb-1 block text-sm font-medium text-foreground">
            {t('auth.name')}
          </label>
          <input
            id="setup-name"
            type="text"
            autoComplete="name"
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none transition-colors duration-150 focus:border-primary focus:ring-1 focus:ring-primary/20"
            {...register('name')}
          />
          {errors.name && <p className="mt-1 text-xs text-destructive">{t('auth.required')}</p>}
        </div>

        <div>
          <label htmlFor="setup-email" className="mb-1 block text-sm font-medium text-foreground">
            {t('auth.email')}
          </label>
          <input
            id="setup-email"
            type="email"
            autoComplete="email"
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none transition-colors duration-150 focus:border-primary focus:ring-1 focus:ring-primary/20"
            {...register('email')}
          />
          {errors.email && <p className="mt-1 text-xs text-destructive">{t('auth.invalidEmail')}</p>}
        </div>

        <div>
          <label htmlFor="setup-password" className="mb-1 block text-sm font-medium text-foreground">
            {t('auth.password')}
          </label>
          <input
            id="setup-password"
            type="password"
            autoComplete="new-password"
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none transition-colors duration-150 focus:border-primary focus:ring-1 focus:ring-primary/20"
            {...register('password')}
          />
          {errors.password && <p className="mt-1 text-xs text-destructive">{t('auth.passwordMin')}</p>}
        </div>

        <div className="border-t border-border/60 pt-4">
          <h2 className="text-sm font-semibold text-foreground">{t('setup.brandingTitle')}</h2>
          <p className="mt-1 text-xs text-muted-foreground">{t('setup.brandingDesc')}</p>
        </div>

        <div>
          <label htmlFor="setup-app-name" className="mb-1 block text-sm font-medium text-foreground">
            {t('setup.siteName')}
          </label>
          <input
            id="setup-app-name"
            type="text"
            autoComplete="organization"
            maxLength={80}
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            {...register('appName')}
          />
          {errors.appName ? <p className="mt-1 text-sm text-destructive">{t('auth.required')}</p> : null}
        </div>

        <div>
          <label htmlFor="setup-site-description" className="mb-1 block text-sm font-medium text-foreground">
            {t('setup.siteDescription')}
          </label>
          <textarea
            id="setup-site-description"
            maxLength={500}
            className="min-h-20 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            {...register('siteDescription')}
          />
        </div>

        <div>
          <label htmlFor="setup-color-mode" className="mb-1 block text-sm font-medium text-foreground">
            {t('setup.colorMode')}
          </label>
          <select
            id="setup-color-mode"
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            {...register('colorMode')}
          >
            <option value="system">{t('skin.modeSystem')}</option>
            <option value="light">{t('skin.modeLight')}</option>
            <option value="dark">{t('skin.modeDark')}</option>
          </select>
        </div>

        {serverError && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {serverError}
          </p>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSubmitting ? t('setup.submitting') : t('setup.submit')}
        </button>
      </form>
    </section>
  )
}
