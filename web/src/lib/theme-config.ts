export type ThemeMode = 'light' | 'dark' | 'system'

export interface ThemeConfig {
  mode?: ThemeMode
  custom_css?: string
  accent_color?: string
  skin?: string
  ambient_color?: boolean
}
