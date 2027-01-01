export interface SiteLink {
  label: string
  url: string
}

export interface InterfaceConfig {
  header_links?: SiteLink[]
  footer_links?: SiteLink[]
  copyright_text?: string
}
