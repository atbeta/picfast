import api from './api'
import type { ThemeConfig } from './theme-config'
import type { InterfaceConfig } from './interface-config'
import type { ExperienceConfig } from './experience-config'

export interface SiteConfig {
  app_name: string
  site_description: string
  favicon_url: string
  logo_url: string
  logo_dark_url: string
  logo_alt: string
  show_site_name: boolean
  allow_guest_upload: boolean
  guest_capacity_bytes: number
  allow_registration: boolean
  allow_oauth_registration: boolean
  allow_user_image_processing: boolean
  skip_image_processing: boolean
  require_email_verification: boolean
  base_url: string
  default_image_ttl: string
  guest_image_ttl: string
  footer_text_1: string
  footer_link_1: string
  footer_text_2: string
  footer_link_2: string
  show_powered_by: boolean
  guest_upload_notice_title: string
  guest_upload_notice_subtitle: string
  show_login_link: boolean
  analytics_provider: string
  analytics_config: Record<string, unknown>
  theme_config: ThemeConfig
  interface_config: InterfaceConfig
  experience_config: ExperienceConfig
  default_copy_format: string
  copy_template: string
  github_url: string
  setup_required: boolean
  oauth_providers?: Array<{ id: string; display_name: string }>
  // Present on builds that report their image backend; absent means full
  // support (backward compatibility with older servers).
  image_capabilities?: {
    backend: string
    webp_output: boolean
    watermark: boolean
  }
}

export async function getSiteConfig(): Promise<SiteConfig> {
  const res = await api.get<{ status: boolean; data: SiteConfig }>('/config')
  return res.data.data
}

export interface VersionInfo {
  version: string
  commit: string
  build_time: string
  github_url: string
}

export async function getVersionInfo(): Promise<VersionInfo> {
  const res = await api.get<{ status: boolean; data: VersionInfo }>('/version')
  return res.data.data
}
