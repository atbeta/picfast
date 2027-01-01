export interface BrandConfig {
  app_name?: string
  favicon_url?: string
  logo_url?: string
  logo_dark_url?: string
  logo_alt?: string
  show_site_name?: boolean
}

export function resolveBrand(config: BrandConfig, resolvedTheme?: string) {
  const name = config.app_name?.trim() || 'PicFast'
  const favicon = config.favicon_url?.trim() || '/favicon-default.svg'
  const lightLogo = config.logo_url?.trim() || favicon
  const logo = resolvedTheme === 'dark'
    ? config.logo_dark_url?.trim() || lightLogo
    : lightLogo
  const showName = config.show_site_name ?? true
  return {
    name,
    logo,
    alt: showName ? '' : config.logo_alt?.trim() || name,
    showName,
  }
}
