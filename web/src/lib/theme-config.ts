export type ThemeMode = 'light' | 'dark' | 'system'

export interface ThemeConfig {
  mode?: ThemeMode
  custom_css?: string
  accent_color?: string
  skin?: string
  ambient_color?: boolean
  font_family?: 'system' | 'sans' | 'serif' | 'mono' | 'rounded'
  border_radius?: string
  content_width?: 'standard' | 'wide' | 'full'
  density?: 'comfortable' | 'compact'
  motion?: 'full' | 'reduced' | 'none'
  skin_settings?: Record<string, Record<string, unknown>>
}
