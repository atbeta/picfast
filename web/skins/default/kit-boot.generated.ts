// Code generated from internal/skin/boot.go. DO NOT EDIT.

export interface KitBoot {
  /** Site name */
  app_name?: string
  /** Site description / subtitle */
  site_description?: string
  /** Favicon URL (may be empty) */
  favicon_url?: string
  /** Primary site logo URL; falls back to favicon_url */
  logo_url?: string
  /** Optional logo URL for dark mode; falls back to logo_url */
  logo_dark_url?: string
  /** Logo alternative text; falls back to app_name */
  logo_alt?: string
  /** Whether brand rendering includes the textual site name */
  show_site_name?: boolean
  /** Whether anonymous visitors are allowed to upload */
  allow_guest_upload?: boolean
  /** Max bytes per guest upload */
  guest_capacity_bytes?: number
  /** Guest image retention as Go duration string, e.g. "24h0m0s" (empty if permanent) */
  guest_image_ttl?: string
  /** Default member image retention as duration string */
  default_image_ttl?: string
  /** Whether local registration is open */
  allow_registration?: boolean
  /** Whether OAuth sign-up is open */
  allow_oauth_registration?: boolean
  /** Whether email verification is required */
  require_email_verification?: boolean
  /** Enabled OAuth providers [{id, display_name}] */
  oauth_providers?: Array<{ id: string; display_name: string }>
  /** Custom public header links [{label, url}] */
  header_links?: Array<{ label: string; url: string }>
  /** Structured footer links [{label, url}]; legacy footer fields are the fallback */
  footer_links?: Array<{ label: string; url: string }>
  /** Optional copyright notice shown in the footer */
  copyright_text?: string
  /** Footer link 1 text */
  footer_text_1?: string
  /** Footer link 1 URL */
  footer_link_1?: string
  /** Footer link 2 text */
  footer_text_2?: string
  /** Footer link 2 URL */
  footer_link_2?: string
  /** Whether to show Powered by PicFast */
  show_powered_by?: boolean
  /** Whether to show a login link to guests */
  show_login_link?: boolean
  /** Guest upload notice title (localized string from settings) */
  guest_upload_notice_title?: string
  /** Guest upload notice subtitle */
  guest_upload_notice_subtitle?: string
  /** Configured public base URL (server.base_url, may be empty) */
  base_url?: string
  /** Site default color mode: light | dark | system (localStorage 'theme' overrides it) */
  mode?: 'light' | 'dark' | 'system'
  /** Site accent color hex (empty if unset) */
  accent_color?: string
  /** Whether default-skin ambient color extraction is enabled */
  ambient_color?: boolean
  /** ID of the skin that actually rendered this page (may be default due to route fallback) */
  skin?: string
  /** When rendering a fallback page, routes handled by the selected skin that require document navigation */
  external_routes?: string[]
  /** Route type for this request: home | gallery | upload | albums | tags | image */
  route?: string
  /** Server skin API version (integer, currently 1) */
  skin_api?: number
  /** Initial locale guessed from Accept-Language (zh-CN or en-US); localStorage 'language' wins */
  locale?: string
  /** True only when zero users exist in the database */
  setup_required?: boolean
  /** True when this page is rendered via an admin preview override rather than the active skin */
  preview?: boolean
  /** Resolved skin-specific settings with schema defaults applied */
  settings?: Record<string, unknown>
  /** Localized home hero, announcement and content blocks */
  home?: Record<string, unknown>
}
