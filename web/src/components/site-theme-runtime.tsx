import { useTheme } from '@/lib/theme'
import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'

import { getSiteConfig } from '@/lib/site-config'
import type { ThemeConfig } from '@/lib/theme-config'

export function SiteThemeRuntime() {
  const { setTheme } = useTheme()
  const { data: site } = useQuery({ queryKey: ['site-config'], queryFn: getSiteConfig })

  const theme = (site?.theme_config ?? {}) as ThemeConfig
  const customCSS = theme.custom_css ?? ''
  const accent = theme.accent_color?.trim() ?? ''
  const mode = theme.mode

  useEffect(() => {
    if (!mode || window.localStorage.getItem('theme')) return
    setTheme(mode)
  }, [mode, setTheme])

  let css = customCSS
  if (accent) {
    css = `:root { --primary: ${accent}; --ring: ${accent}; }\n` + css
  }

  if (!css) return null
  return <style id="picfast-site-theme-client">{css}</style>
}
