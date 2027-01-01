import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { getAdminSettings, updateAdminSettings, type AdminSettings } from '@/lib/admin-api'
import { extractErrorMessage } from '@/lib/error-handler'
import type { ThemeConfig } from '@/lib/theme-config'
import type { InterfaceConfig, SiteLink } from '@/lib/interface-config'
import type { ExperienceConfig, HomeBlock } from '@/lib/experience-config'

export interface SettingsForm {
  app_name: string
  app_url: string
  site_description: string
  favicon_url: string
  logo_url: string
  logo_dark_url: string
  logo_alt: string
  show_site_name: boolean
  allow_guest_upload: boolean
  guest_capacity_mb: number
  allow_registration: boolean
  allow_oauth_registration: boolean
  allow_user_image_processing: boolean
  skip_image_processing: boolean
  require_email_verification: boolean
  user_initial_capacity_mb: number
  default_image_ttl: string
  guest_image_ttl: string
  moderation_mode: string
  footer_text_1: string
  footer_link_1: string
  footer_text_2: string
  footer_link_2: string
  header_links: SiteLink[]
  footer_links: SiteLink[]
  copyright_text: string
  home_eyebrow_zh: string
  home_eyebrow_en: string
  home_title_zh: string
  home_title_en: string
  home_subtitle_zh: string
  home_subtitle_en: string
  home_announcement_zh: string
  home_announcement_en: string
  home_announcement_url: string
  home_blocks: HomeBlock[]
  show_powered_by: boolean
  guest_upload_notice_title: string
  guest_upload_notice_subtitle: string
  show_login_link: boolean
  analytics_provider: string
  analytics_domain: string
  analytics_script_url: string
  analytics_website_id: string
  analytics_measurement_id: string
  analytics_site_id: string
  analytics_custom_script: string
  analytics_connect_src: string
  analytics_script_src: string
  theme_custom_css: string
  theme_mode: 'light' | 'dark' | 'system'
  theme_accent_color: string
  theme_ambient_color: boolean
  theme_font_family: '' | 'system' | 'sans' | 'serif' | 'mono' | 'rounded'
  theme_border_radius: string
  theme_content_width: '' | 'standard' | 'wide' | 'full'
  theme_density: '' | 'comfortable' | 'compact'
  theme_motion: '' | 'full' | 'reduced' | 'none'
}

export const fieldInputCls = 'h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none transition-colors duration-150 focus:border-primary focus:ring-2 focus:ring-primary/20'
export const fieldTextareaCls = 'min-h-24 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none transition-colors duration-150 focus:border-primary focus:ring-2 focus:ring-primary/20'

const defaultValues: SettingsForm = {
  app_name: '',
  app_url: '',
  site_description: '',
  favicon_url: '',
  logo_url: '',
  logo_dark_url: '',
  logo_alt: '',
  show_site_name: true,
  allow_guest_upload: false,
  guest_capacity_mb: 10240,
  allow_registration: false,
  allow_oauth_registration: false,
  allow_user_image_processing: true,
  skip_image_processing: false,
  require_email_verification: false,
  user_initial_capacity_mb: 500,
  default_image_ttl: '0',
  guest_image_ttl: '0',
  moderation_mode: 'disabled',
  footer_text_1: '',
  footer_link_1: '',
  footer_text_2: '',
  footer_link_2: '',
  header_links: [],
  footer_links: [],
  copyright_text: '',
  home_eyebrow_zh: '',
  home_eyebrow_en: '',
  home_title_zh: '',
  home_title_en: '',
  home_subtitle_zh: '',
  home_subtitle_en: '',
  home_announcement_zh: '',
  home_announcement_en: '',
  home_announcement_url: '',
  home_blocks: [],
  show_powered_by: true,
  guest_upload_notice_title: '游客上传',
  guest_upload_notice_subtitle: '游客上传不提供后续管理能力，建议注册账号以使用完整功能。',
  show_login_link: true,
  analytics_provider: '',
  analytics_domain: '',
  analytics_script_url: '',
  analytics_website_id: '',
  analytics_measurement_id: '',
  analytics_site_id: '',
  analytics_custom_script: '',
  analytics_connect_src: '',
  analytics_script_src: '',
  theme_custom_css: '',
  theme_mode: 'system',
  theme_accent_color: '',
  theme_ambient_color: true,
  theme_font_family: '',
  theme_border_radius: '',
  theme_content_width: '',
  theme_density: '',
  theme_motion: '',
}

const ttlOptions = new Set(['0', '24h', '168h', '720h', '2160h'])

function normalizeTTL(v?: unknown): string {
  const raw = typeof v === 'string' ? v.trim().toLowerCase() : ''
  if (!raw || raw === '0' || raw === '0s') return '0'
  if (ttlOptions.has(raw)) return raw

  // Go `time.Duration` strings are usually returned as "24h0m0s".
  const hourOnly = /^(\d+)h0m0s$/.exec(raw)
  if (hourOnly) {
    const compact = `${hourOnly[1]}h`
    if (ttlOptions.has(compact)) return compact
  }

  return '0'
}

function settingString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function settingsToForm(data: AdminSettings): SettingsForm {
  const rawTheme = data.theme_config ?? null
  const rawInterface = data.interface_config ?? {}
  const rawExperience = data.experience_config ?? {}
  const home = rawExperience.home ?? {}
  const legacyFooter = [
    { label: data.footer_text_1 || '', url: data.footer_link_1 || '' },
    { label: data.footer_text_2 || '', url: data.footer_link_2 || '' },
  ].filter((link) => link.label.trim())
  return {
    app_name: data.app_name,
    app_url: data.app_url || '',
    site_description: data.site_description || '',
    favicon_url: data.favicon_url || '',
    logo_url: data.logo_url || '',
    logo_dark_url: data.logo_dark_url || '',
    logo_alt: data.logo_alt || '',
    show_site_name: data.show_site_name ?? true,
    allow_guest_upload: data.allow_guest_upload,
    guest_capacity_mb: Math.round(data.guest_capacity_bytes / 1024 / 1024),
    allow_registration: data.allow_registration,
    allow_oauth_registration: data.allow_oauth_registration,
    allow_user_image_processing: data.allow_user_image_processing,
    skip_image_processing: data.skip_image_processing,
    require_email_verification: data.require_email_verification,
    user_initial_capacity_mb: Math.round(data.user_initial_capacity / 1024 / 1024),
    default_image_ttl: normalizeTTL(data.default_image_ttl),
    guest_image_ttl: normalizeTTL(data.guest_image_ttl),
    moderation_mode: data.moderation_mode,
    footer_text_1: data.footer_text_1 || '',
    footer_link_1: data.footer_link_1 || '',
    footer_text_2: data.footer_text_2 || '',
    footer_link_2: data.footer_link_2 || '',
    header_links: (rawInterface.header_links ?? []).map((link) => ({ ...link })),
    footer_links: rawInterface.footer_links?.length ? rawInterface.footer_links.map((link) => ({ ...link })) : legacyFooter,
    copyright_text: rawInterface.copyright_text || '',
    home_eyebrow_zh: home.eyebrow?.['zh-CN'] || '',
    home_eyebrow_en: home.eyebrow?.['en-US'] || '',
    home_title_zh: home.title?.['zh-CN'] || '',
    home_title_en: home.title?.['en-US'] || '',
    home_subtitle_zh: home.subtitle?.['zh-CN'] || '',
    home_subtitle_en: home.subtitle?.['en-US'] || '',
    home_announcement_zh: home.announcement?.['zh-CN'] || '',
    home_announcement_en: home.announcement?.['en-US'] || '',
    home_announcement_url: home.announcement_url || '',
    home_blocks: (home.blocks ?? []).map((block) => ({ ...block })),
    show_powered_by: data.show_powered_by ?? true,
    guest_upload_notice_title: data.guest_upload_notice_title ?? '游客上传',
    guest_upload_notice_subtitle: data.guest_upload_notice_subtitle ?? '游客上传不提供后续管理能力，建议注册账号以使用完整功能。',
    show_login_link: data.show_login_link ?? true,
    analytics_provider: data.analytics_provider || '',
    analytics_domain: settingString(data.analytics_config?.domain),
    analytics_script_url: settingString(data.analytics_config?.script_url),
    analytics_website_id: settingString(data.analytics_config?.website_id),
    analytics_measurement_id: settingString(data.analytics_config?.measurement_id),
    analytics_site_id: settingString(data.analytics_config?.site_id),
    analytics_custom_script: settingString(data.analytics_config?.script),
    analytics_connect_src: Array.isArray(data.analytics_config?.connect_src) ? (data.analytics_config.connect_src as string[]).join(', ') : '',
    analytics_script_src: Array.isArray(data.analytics_config?.script_src) ? (data.analytics_config.script_src as string[]).join(', ') : '',
    theme_custom_css: rawTheme?.custom_css || '',
    theme_mode: rawTheme?.mode || 'system',
    theme_accent_color: rawTheme?.accent_color || '',
    theme_ambient_color: rawTheme?.ambient_color ?? true,
    theme_font_family: rawTheme?.font_family || '',
    theme_border_radius: rawTheme?.border_radius || '',
    theme_content_width: rawTheme?.content_width || '',
    theme_density: rawTheme?.density || '',
    theme_motion: rawTheme?.motion || '',
  }
}

export function analyticsPayload(form: SettingsForm): Record<string, unknown> {
  const overrides: Record<string, unknown> = {}
  const connectSrc = parseCommaList(form.analytics_connect_src)
  if (connectSrc.length > 0) overrides.connect_src = connectSrc
  const scriptSrc = parseCommaList(form.analytics_script_src)
  if (scriptSrc.length > 0) overrides.script_src = scriptSrc

  switch (form.analytics_provider) {
    case 'plausible':
      return {
        domain: form.analytics_domain.trim(),
        script_url: form.analytics_script_url.trim() || 'https://plausible.io/js/script.js',
        ...overrides,
      }
    case 'umami':
      return {
        script_url: form.analytics_script_url.trim(),
        website_id: form.analytics_website_id.trim(),
        ...overrides,
      }
    case 'ga4':
      return { measurement_id: form.analytics_measurement_id.trim(), ...overrides }
    case 'baidu':
      return { site_id: form.analytics_site_id.trim(), ...overrides }
    case 'custom':
      return { script: form.analytics_custom_script.trim(), ...overrides }
    default:
      return {}
  }
}

function parseCommaList(s: string): string[] {
  return s.split(',').map((item) => item.trim()).filter((item) => item.length > 0)
}

export function themePayload(form: SettingsForm, base?: ThemeConfig | null): ThemeConfig {
  return {
    ...(base ?? {}),
    mode: form.theme_mode,
    accent_color: form.theme_accent_color,
    ambient_color: form.theme_ambient_color,
    font_family: form.theme_font_family || undefined,
    border_radius: form.theme_border_radius,
    content_width: form.theme_content_width || undefined,
    density: form.theme_density || undefined,
    motion: form.theme_motion || undefined,
    custom_css: form.theme_custom_css,
  }
}

export function interfacePayload(form: SettingsForm): InterfaceConfig {
  const clean = (links: SiteLink[], requireURL: boolean) => links
    .map((link) => ({ label: link.label.trim(), url: link.url.trim() }))
    .filter((link) => link.label && (!requireURL || link.url))
  return {
    header_links: clean(form.header_links, true),
    footer_links: clean(form.footer_links, false),
    copyright_text: form.copyright_text.trim(),
  }
}

export function experiencePayload(form: SettingsForm): ExperienceConfig {
  const localized = (zh: string, en: string) => Object.fromEntries(
    [['zh-CN', zh.trim()], ['en-US', en.trim()]].filter(([, value]) => value),
  )
  return {
    home: {
      eyebrow: localized(form.home_eyebrow_zh, form.home_eyebrow_en),
      title: localized(form.home_title_zh, form.home_title_en),
      subtitle: localized(form.home_subtitle_zh, form.home_subtitle_en),
      announcement: localized(form.home_announcement_zh, form.home_announcement_en),
      announcement_url: form.home_announcement_url.trim(),
      blocks: form.home_blocks.map((block) => ({
        title: block.title.trim(), body: block.body.trim(), link_label: block.link_label.trim(), link_url: block.link_url.trim(),
      })).filter((block) => block.title),
    },
  }
}

export function useAdminSettingsForm() {
  const { t } = useTranslation()
  const qc = useQueryClient()

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-settings'],
    queryFn: getAdminSettings,
  })

  const form = useForm<SettingsForm>({
    defaultValues,
    values: data ? settingsToForm(data) : undefined,
  })

  const saveSettings = async (payload: Partial<AdminSettings>) => {
    try {
      await updateAdminSettings(payload)
      toast.success(t('admin.saved'))
      await qc.invalidateQueries({ queryKey: ['admin-settings'] })
      await qc.invalidateQueries({ queryKey: ['site-config'] })
    } catch (err: unknown) {
      toast.error(extractErrorMessage(err, t('admin.saveFailed')))
    }
  }

  return { data, isLoading, error, form, saveSettings }
}
