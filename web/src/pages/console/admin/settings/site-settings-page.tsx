import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { Controller, useWatch } from 'react-hook-form'

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { uploadImageAuth } from '@/lib/console-api'
import { downloadBrandPreset, parseBrandPreset } from '@/lib/brand-preset'
import {
  analyticsPayload,
  fieldInputCls,
  fieldTextareaCls,
  experiencePayload,
  interfacePayload,
  themePayload,
  useAdminSettingsForm,
} from './form'
import { LinkListField } from './link-list-field'
import { HomeBlocksField } from './home-blocks-field'
import {
  SettingField,
  SettingsPageLayout,
} from './shared'

interface BrandAssetInputProps {
  name: string
  value: string
  onChange: (value: string) => void
  accept: string
  placeholder: string
  square?: boolean
}

function BrandAssetInput({ name, value, onChange, accept, placeholder, square = false }: BrandAssetInputProps) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadMessage, setUploadMessage] = useState('')

  const upload = async (files: FileList | null) => {
    const file = files?.[0]
    if (!file) return
    setUploadMessage('')
    setUploading(true)
    try {
      const result = await uploadImageAuth(file, { permission: 1 })
      onChange(result.links.url)
      setUploadMessage(t('admin.brandAssetUploadSuccess'))
    } catch {
      setUploadMessage(t('admin.brandAssetUploadFailed'))
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div className="space-y-3">
      <input name={name} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className={fieldInputCls} />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="rounded-lg border border-input bg-background px-4 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50"
        >
          {uploading ? t('admin.brandAssetUploading') : t('admin.brandAssetUpload')}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="hidden"
          onChange={(event) => void upload(event.target.files)}
        />
        {uploadMessage ? <p className="text-sm text-muted-foreground">{uploadMessage}</p> : null}
      </div>
      {value ? (
        <div className="flex min-h-10 items-center gap-3 rounded-lg border border-border/60 bg-muted/20 p-2">
          <img
            src={value}
            alt={t('admin.brandAssetPreview')}
            className={square ? 'size-8 rounded-sm object-contain' : 'h-8 max-w-48 object-contain'}
          />
          <span className="text-xs text-muted-foreground">{t('admin.brandAssetPreview')}</span>
        </div>
      ) : null}
    </div>
  )
}

export function AdminSiteSettingsPage() {
  const { t } = useTranslation()
  const state = useAdminSettingsForm()
  const { register, control, handleSubmit } = state.form
  const presetInputRef = useRef<HTMLInputElement>(null)
  const analyticsProvider = useWatch({ control, name: 'analytics_provider' }) || ''

  const exportPreset = () => {
    const form = state.form.getValues()
    downloadBrandPreset({
      app_name: form.app_name,
      site_description: form.site_description,
      favicon_url: form.favicon_url,
      logo_url: form.logo_url,
      logo_dark_url: form.logo_dark_url,
      logo_alt: form.logo_alt,
      show_site_name: form.show_site_name,
      show_powered_by: form.show_powered_by,
      guest_upload_notice_title: form.guest_upload_notice_title,
      guest_upload_notice_subtitle: form.guest_upload_notice_subtitle,
      show_login_link: form.show_login_link,
      interface_config: interfacePayload(form),
      theme_config: {
        mode: form.theme_mode,
        accent_color: form.theme_accent_color,
        ambient_color: form.theme_ambient_color,
        font_family: form.theme_font_family || undefined,
        border_radius: form.theme_border_radius,
        content_width: form.theme_content_width || undefined,
        density: form.theme_density || undefined,
        motion: form.theme_motion || undefined,
        custom_css: form.theme_custom_css,
      },
      experience_config: experiencePayload(form),
    })
    toast.success(t('admin.brandPresetExported'))
  }

  const importPreset = async (files: FileList | null) => {
    const file = files?.[0]
    if (!file) return
    try {
      const preset = parseBrandPreset(await file.text())
      const current = state.form.getValues()
      const settings = preset.settings
      state.form.reset({
        ...current,
        app_name: settings.app_name,
        site_description: settings.site_description,
        favicon_url: settings.favicon_url,
        logo_url: settings.logo_url,
        logo_dark_url: settings.logo_dark_url,
        logo_alt: settings.logo_alt,
        show_site_name: settings.show_site_name,
        show_powered_by: settings.show_powered_by,
        guest_upload_notice_title: settings.guest_upload_notice_title,
        guest_upload_notice_subtitle: settings.guest_upload_notice_subtitle,
        show_login_link: settings.show_login_link,
        header_links: settings.interface_config.header_links ?? [],
        footer_links: settings.interface_config.footer_links ?? [],
        copyright_text: settings.interface_config.copyright_text ?? '',
        theme_mode: settings.theme_config.mode ?? 'system',
        theme_accent_color: settings.theme_config.accent_color ?? '',
        theme_ambient_color: settings.theme_config.ambient_color ?? true,
        theme_font_family: settings.theme_config.font_family ?? '',
        theme_border_radius: settings.theme_config.border_radius ?? '',
        theme_content_width: settings.theme_config.content_width ?? '',
        theme_density: settings.theme_config.density ?? '',
        theme_motion: settings.theme_config.motion ?? '',
        theme_custom_css: settings.theme_config.custom_css ?? '',
        home_eyebrow_zh: settings.experience_config?.home?.eyebrow?.['zh-CN'] ?? current.home_eyebrow_zh,
        home_eyebrow_en: settings.experience_config?.home?.eyebrow?.['en-US'] ?? current.home_eyebrow_en,
        home_title_zh: settings.experience_config?.home?.title?.['zh-CN'] ?? current.home_title_zh,
        home_title_en: settings.experience_config?.home?.title?.['en-US'] ?? current.home_title_en,
        home_subtitle_zh: settings.experience_config?.home?.subtitle?.['zh-CN'] ?? current.home_subtitle_zh,
        home_subtitle_en: settings.experience_config?.home?.subtitle?.['en-US'] ?? current.home_subtitle_en,
        home_announcement_zh: settings.experience_config?.home?.announcement?.['zh-CN'] ?? current.home_announcement_zh,
        home_announcement_en: settings.experience_config?.home?.announcement?.['en-US'] ?? current.home_announcement_en,
        home_announcement_url: settings.experience_config?.home?.announcement_url ?? current.home_announcement_url,
        home_blocks: settings.experience_config?.home?.blocks ?? current.home_blocks,
      })
      toast.success(t('admin.brandPresetImported'))
    } catch {
      toast.error(t('admin.brandPresetImportFailed'))
    } finally {
      if (presetInputRef.current) presetInputRef.current.value = ''
    }
  }

  const onSubmit = handleSubmit((form) => {
    const interfaceConfig = interfacePayload(form)
    const footerLinks = interfaceConfig.footer_links ?? []
    const legacyURL = (index: number) => {
      const url = footerLinks[index]?.url ?? ''
      return /^https?:\/\//i.test(url) ? url : ''
    }
    return state.saveSettings({
      app_name: form.app_name,
      app_url: form.app_url,
      site_description: form.site_description,
      favicon_url: form.favicon_url,
      logo_url: form.logo_url,
      logo_dark_url: form.logo_dark_url,
      logo_alt: form.logo_alt,
      show_site_name: form.show_site_name,
      footer_text_1: footerLinks[0]?.label ?? '',
      footer_link_1: legacyURL(0),
      footer_text_2: footerLinks[1]?.label ?? '',
      footer_link_2: legacyURL(1),
      interface_config: interfaceConfig,
      experience_config: experiencePayload(form),
      show_powered_by: form.show_powered_by,
      guest_upload_notice_title: form.guest_upload_notice_title,
      guest_upload_notice_subtitle: form.guest_upload_notice_subtitle,
      show_login_link: form.show_login_link,
      theme_config: themePayload(form, state.data?.theme_config),
      analytics_provider: form.analytics_provider,
      analytics_config: analyticsPayload(form),
    })
  })

  return (
    <SettingsPageLayout
      title={t('admin.siteSettingsTitle')}
      description={t('admin.siteSettingsDesc')}
      state={state}
      onSubmit={onSubmit}
    >
      <section className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border/60 bg-muted/20 p-4">
        <div>
          <h3 className="text-sm font-semibold text-foreground">{t('admin.brandPresetTitle')}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{t('admin.brandPresetDesc')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={exportPreset} className="rounded-lg border border-input bg-background px-3 py-2 text-xs font-medium hover:bg-muted">
            {t('admin.brandPresetExport')}
          </button>
          <button type="button" onClick={() => presetInputRef.current?.click()} className="rounded-lg border border-input bg-background px-3 py-2 text-xs font-medium hover:bg-muted">
            {t('admin.brandPresetImport')}
          </button>
          <input
            ref={presetInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(event) => void importPreset(event.target.files)}
          />
        </div>
      </section>

      <SettingField label={t('admin.appName')}>
        <input {...register('app_name')} className={fieldInputCls} />
      </SettingField>

      <SettingField label={t('admin.appUrl')} hint={t('admin.appUrlDesc')}>
        <input {...register('app_url')} placeholder="https://your-domain.com" className={fieldInputCls} />
      </SettingField>

      <SettingField label={t('admin.siteDescription')} hint={t('admin.siteDescriptionDesc')}>
        <textarea
          {...register('site_description')}
          placeholder={t('admin.siteDescriptionPlaceholder')}
          className={fieldTextareaCls}
        />
      </SettingField>

      <SettingField label={t('admin.faviconUrl')} hint={t('admin.faviconUrlDesc')}>
        <Controller
          name="favicon_url"
          control={control}
          render={({ field }) => (
            <BrandAssetInput
              name={field.name}
              value={field.value}
              onChange={field.onChange}
              accept=".ico,.png,.svg,image/x-icon,image/png,image/svg+xml"
              placeholder="https://your-domain.com/favicon.ico"
              square
            />
          )}
        />
      </SettingField>

      <div className="border-t border-border/40 pt-6">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-foreground">{t('admin.sectionBrandLogo')}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{t('admin.sectionBrandLogoDesc')}</p>
        </div>
        <div className="grid gap-5 lg:grid-cols-2">
          <SettingField label={t('admin.logoUrl')} hint={t('admin.logoUrlDesc')}>
            <Controller
              name="logo_url"
              control={control}
              render={({ field }) => (
                <BrandAssetInput
                  name={field.name}
                  value={field.value}
                  onChange={field.onChange}
                  accept=".png,.svg,.webp,image/png,image/svg+xml,image/webp"
                  placeholder="https://your-domain.com/logo.svg"
                />
              )}
            />
          </SettingField>
          <SettingField label={t('admin.logoDarkUrl')} hint={t('admin.logoDarkUrlDesc')}>
            <Controller
              name="logo_dark_url"
              control={control}
              render={({ field }) => (
                <BrandAssetInput
                  name={field.name}
                  value={field.value}
                  onChange={field.onChange}
                  accept=".png,.svg,.webp,image/png,image/svg+xml,image/webp"
                  placeholder="https://your-domain.com/logo-dark.svg"
                />
              )}
            />
          </SettingField>
        </div>
        <div className="mt-4">
          <SettingField label={t('admin.logoAlt')} hint={t('admin.logoAltDesc')}>
            <input {...register('logo_alt')} placeholder={t('admin.logoAltPlaceholder')} className={fieldInputCls} />
          </SettingField>
        </div>
        <div className="mt-4 rounded-xl border border-border/60 bg-muted/20 p-4 md:p-5">
          <Controller
            name="show_site_name"
            control={control}
            render={({ field }) => (
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">{t('admin.showSiteName')}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{t('admin.showSiteNameDesc')}</p>
                </div>
                <Switch checked={field.value} onCheckedChange={field.onChange} id="show_site_name" />
              </div>
            )}
          />
        </div>
      </div>

      <div className="border-t border-border/40 pt-6">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-foreground">{t('admin.sectionNavigationFooter')}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{t('admin.sectionNavigationFooterDesc')}</p>
        </div>

        <div className="flex flex-col gap-4">
          <LinkListField
            control={control}
            register={register}
            name="header_links"
            title={t('admin.headerLinks')}
            description={t('admin.headerLinksDesc')}
            requireURL
          />
          <LinkListField
            control={control}
            register={register}
            name="footer_links"
            title={t('admin.footerLinks')}
            description={t('admin.footerLinksDesc')}
          />
          <SettingField label={t('admin.copyrightText')} hint={t('admin.copyrightTextDesc')}>
            <input {...register('copyright_text')} maxLength={200} placeholder={t('admin.copyrightTextPlaceholder')} className={fieldInputCls} />
          </SettingField>
        </div>
        <div className="mt-4 rounded-xl border border-border/60 bg-muted/20 p-4 md:p-5">
          <Controller
            name="show_powered_by"
            control={control}
            render={({ field }) => (
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">{t('admin.showPoweredBy')}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{t('admin.showPoweredByDesc')}</p>
                </div>
                <Switch
                  checked={!!field.value}
                  onCheckedChange={field.onChange}
                  id="show_powered_by"
                />
              </div>
            )}
          />
        </div>
      </div>

      <div className="border-t border-border/40 pt-6">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-foreground">{t('admin.sectionHomeContent')}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{t('admin.sectionHomeContentDesc')}</p>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          {([
            ['eyebrow', 'home_eyebrow_zh', 'home_eyebrow_en', t('admin.homeEyebrow')],
            ['title', 'home_title_zh', 'home_title_en', t('admin.homeTitle')],
            ['subtitle', 'home_subtitle_zh', 'home_subtitle_en', t('admin.homeSubtitle')],
            ['announcement', 'home_announcement_zh', 'home_announcement_en', t('admin.homeAnnouncement')],
          ] as const).map(([, zhName, enName, label]) => (
            <div key={zhName} className="space-y-3 rounded-xl border border-border/60 bg-muted/20 p-4">
              <div className="text-sm font-medium">{label}</div>
              <input {...register(zhName)} placeholder="中文文案" className={fieldInputCls} />
              <input {...register(enName)} placeholder="English text" className={fieldInputCls} />
            </div>
          ))}
        </div>
        <div className="mt-4">
          <SettingField label={t('admin.homeAnnouncementURL')} hint={t('admin.homeAnnouncementURLDesc')}>
            <input {...register('home_announcement_url')} placeholder="https:// 或 /path" className={fieldInputCls} />
          </SettingField>
        </div>
        <div className="mt-4">
          <h4 className="mb-3 text-sm font-medium">{t('admin.homeBlocks')}</h4>
          <HomeBlocksField control={control} register={register} />
        </div>
      </div>

      <div className="border-t border-border/40 pt-6">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-foreground">{t('admin.sectionGuestUploadNotice')}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{t('admin.sectionGuestUploadNoticeDesc')}</p>
        </div>
        <div className="space-y-4 rounded-xl border border-border/60 bg-muted/20 p-4 md:p-5">
          <SettingField label={t('admin.guestUploadNoticeTitle')} hint={t('admin.guestUploadNoticeTitleHint')}>
            <input {...register('guest_upload_notice_title')} className={fieldInputCls} />
          </SettingField>
          <SettingField label={t('admin.guestUploadNoticeSubtitle')} hint={t('admin.guestUploadNoticeSubtitleHint')}>
            <textarea {...register('guest_upload_notice_subtitle')} className={fieldTextareaCls} />
          </SettingField>
        </div>
      </div>

      <div className="border-t border-border/40 pt-6">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-foreground">{t('admin.sectionHeaderLogin')}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{t('admin.sectionHeaderLoginDesc')}</p>
        </div>
        <div className="rounded-xl border border-border/60 bg-muted/20 p-4 md:p-5">
          <Controller
            name="show_login_link"
            control={control}
            render={({ field }) => (
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">{t('admin.showLoginLink')}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{t('admin.showLoginLinkDesc')}</p>
                </div>
                <Switch
                  checked={!!field.value}
                  onCheckedChange={field.onChange}
                  id="show_login_link"
                />
              </div>
            )}
          />
        </div>
      </div>

      <div className="border-t border-border/40 pt-6">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-foreground">{t('admin.themeCustomCss')}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{t('admin.themeCustomCssHint')}</p>
        </div>
        <textarea
          id="theme_custom_css"
          {...register('theme_custom_css')}
          spellCheck={false}
          className={`${fieldTextareaCls} min-h-40 font-mono`}
        />
        <p className="mt-2 text-xs leading-5 text-muted-foreground">{t('admin.themeCustomCssScope')}</p>
      </div>

      <div className="border-t border-border/40 pt-6">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-foreground">{t('admin.analyticsSettingsTitle')}</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{t('admin.analyticsSettingsDesc')}</p>
        </div>

        <SettingField label={t('admin.analyticsProvider')}>
          <Controller
            name="analytics_provider"
            control={control}
            render={({ field }) => (
              <Select
                value={field.value || ''}
                onValueChange={(val) => field.onChange(String(val))}
                items={{
                  '': t('admin.analyticsDisabled'),
                  plausible: 'Plausible',
                  umami: 'Umami',
                  ga4: 'Google Analytics 4',
                  baidu: t('admin.analyticsBaidu'),
                  custom: t('admin.analyticsCustom'),
                }}
              >
                <SelectTrigger className="h-11 w-full bg-background border-input">
                  <SelectValue placeholder={t('admin.analyticsDisabled')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">{t('admin.analyticsDisabled')}</SelectItem>
                  <SelectItem value="plausible">Plausible</SelectItem>
                  <SelectItem value="umami">Umami</SelectItem>
                  <SelectItem value="ga4">Google Analytics 4</SelectItem>
                  <SelectItem value="baidu">{t('admin.analyticsBaidu')}</SelectItem>
                  <SelectItem value="custom">{t('admin.analyticsCustom')}</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
        </SettingField>

        {analyticsProvider === 'plausible' && (
          <>
            <SettingField label={t('admin.analyticsDomain')}>
              <input {...register('analytics_domain')} placeholder="img.example.com" className={fieldInputCls} />
            </SettingField>
            <SettingField label={t('admin.analyticsScriptUrl')}>
              <input {...register('analytics_script_url')} placeholder="https://plausible.io/js/script.js" className={fieldInputCls} />
            </SettingField>
          </>
        )}

        {analyticsProvider === 'umami' && (
          <>
            <SettingField label={t('admin.analyticsScriptUrl')}>
              <input {...register('analytics_script_url')} placeholder="https://analytics.example.com/script.js" className={fieldInputCls} />
            </SettingField>
            <SettingField label={t('admin.analyticsWebsiteId')}>
              <input {...register('analytics_website_id')} className={fieldInputCls} />
            </SettingField>
          </>
        )}

        {analyticsProvider === 'ga4' && (
          <SettingField label={t('admin.analyticsMeasurementId')}>
            <input {...register('analytics_measurement_id')} placeholder="G-XXXXXXXXXX" className={fieldInputCls} />
          </SettingField>
        )}

        {analyticsProvider === 'baidu' && (
          <SettingField label={t('admin.analyticsSiteId')}>
            <input {...register('analytics_site_id')} className={fieldInputCls} />
          </SettingField>
        )}

        {analyticsProvider === 'custom' && (
          <SettingField label={t('admin.analyticsCustomScript')} hint={t('admin.analyticsCustomScriptDesc')}>
            <textarea {...register('analytics_custom_script')} className={fieldTextareaCls} />
          </SettingField>
        )}

        {analyticsProvider && (
          <details className="space-y-4 rounded-lg border border-border/60 p-4">
            <summary className="cursor-pointer text-sm font-medium text-muted-foreground">
              {t('admin.analyticsAdvanced', { defaultValue: 'CSP 高级配置' })}
            </summary>
            <p className="text-xs text-muted-foreground">
              {t('admin.analyticsAdvancedDesc', { defaultValue: '仅在默认 CSP 规则不满足时填写，多个域名用逗号分隔。' })}
            </p>
            <SettingField label="connect-src">
              <input
                {...register('analytics_connect_src')}
                placeholder="https://custom-api.example.com"
                className={fieldInputCls}
              />
            </SettingField>
            <SettingField label="script-src">
              <input
                {...register('analytics_script_src')}
                placeholder="https://cdn.example.com"
                className={fieldInputCls}
              />
            </SettingField>
          </details>
        )}
      </div>
    </SettingsPageLayout>
  )
}
