import { useTheme } from '@/lib/theme'
import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'

import { getSiteConfig } from '@/lib/site-config'
import type { ThemeConfig } from '@/lib/theme-config'

const fontFamilies = {
  system: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  sans: "Geist, Inter, 'PingFang SC', system-ui, sans-serif",
  serif: "Georgia, 'Songti SC', 'STSong', serif",
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  rounded: "ui-rounded, 'SF Pro Rounded', 'PingFang SC', system-ui, sans-serif",
}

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
    css = `:root, html.dark { --primary: ${accent}; --ring: ${accent}; --accent: ${accent}; --gold: ${accent}; --pink: ${accent}; --accent-soft: color-mix(in srgb, ${accent} 14%, transparent); }\n` + css
  }

  if (theme.font_family && fontFamilies[theme.font_family]) {
    css += `\nbody { font-family: ${fontFamilies[theme.font_family]}; }`
  }
  if (theme.border_radius) css += `\n:root { --radius: ${theme.border_radius}; --pf-radius: ${theme.border_radius}; }`
  if (theme.content_width) {
    const width = { standard: '1440px', wide: '1680px', full: '100%' }[theme.content_width]
    css += `\n:root { --pf-content-max: ${width}; } body > main, .pf-skin-root > main, .pf-public-content { width: 100%; max-width: var(--pf-content-max) !important; margin-left: auto; margin-right: auto; }`
  }
  if (theme.density) css += `\n:root { --pf-control-height: ${theme.density === 'compact' ? '32px' : '38px'}; } button, input, select { min-height: var(--pf-control-height); }`
  if (theme.motion === 'reduced' || theme.motion === 'none') {
    const duration = theme.motion === 'none' ? '0ms' : '0.01ms'
    css += `\n*, *::before, *::after { animation-duration: ${duration} !important; animation-iteration-count: 1 !important; transition-duration: ${duration} !important; scroll-behavior: auto !important; }`
  }

  if (!css) return null
  return <style id="picfast-site-theme-client">{css}</style>
}
