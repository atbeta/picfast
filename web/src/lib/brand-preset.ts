import { z } from 'zod/v4'

const optionalURL = z.string().max(2048).refine(
  (value) => !value || (/^\/(?!\/)/.test(value)) || /^https?:\/\//i.test(value),
  'Expected a local path or http(s) URL',
)
const linkURL = z.string().max(2048).refine(
  (value) => !value || (/^\/(?!\/)/.test(value)) || /^https?:\/\//i.test(value),
  'Expected a local path or http(s) URL',
)
const linkSchema = z.object({ label: z.string().trim().min(1).max(80), url: linkURL })
const interfaceSchema = z.object({
  header_links: z.array(linkSchema).max(12).optional(),
  footer_links: z.array(linkSchema).max(12).optional(),
  copyright_text: z.string().max(200).optional(),
})
const themeSchema = z.object({
  mode: z.enum(['light', 'dark', 'system']).optional(),
  accent_color: z.string().max(160).optional(),
  ambient_color: z.boolean().optional(),
  font_family: z.enum(['system', 'sans', 'serif', 'mono', 'rounded']).optional(),
  border_radius: z.string().max(48).optional(),
  content_width: z.enum(['standard', 'wide', 'full']).optional(),
  density: z.enum(['comfortable', 'compact']).optional(),
  motion: z.enum(['full', 'reduced', 'none']).optional(),
  custom_css: z.string().max(20000).refine((value) => !value.toLowerCase().includes('</style')).optional(),
})
const localizedSchema = z.record(z.string(), z.string()).optional()
const experienceSchema = z.object({
  home: z.object({
    eyebrow: localizedSchema,
    title: localizedSchema,
    subtitle: localizedSchema,
    announcement: localizedSchema,
    announcement_url: linkURL.optional(),
    blocks: z.array(z.object({ title: z.string().max(200), body: z.string().max(4000), link_label: z.string().max(80), link_url: linkURL })).max(6).optional(),
  }).optional(),
}).optional()

export const brandPresetSchema = z.object({
  format: z.literal('picfast-brand-preset'),
  version: z.literal(1),
  exported_at: z.string(),
  settings: z.object({
    app_name: z.string().trim().min(1).max(80),
    site_description: z.string().max(500),
    favicon_url: optionalURL,
    logo_url: optionalURL,
    logo_dark_url: optionalURL,
    logo_alt: z.string().max(200),
    show_site_name: z.boolean(),
    show_powered_by: z.boolean(),
    guest_upload_notice_title: z.string().max(200),
    guest_upload_notice_subtitle: z.string().max(1000),
    show_login_link: z.boolean(),
    interface_config: interfaceSchema,
    theme_config: themeSchema,
    experience_config: experienceSchema,
  }),
})

export type BrandPreset = z.infer<typeof brandPresetSchema>
export type BrandPresetSettings = BrandPreset['settings']

export function createBrandPreset(settings: BrandPresetSettings): BrandPreset {
  return {
    format: 'picfast-brand-preset',
    version: 1,
    exported_at: new Date().toISOString(),
    settings,
  }
}

export function downloadBrandPreset(settings: BrandPresetSettings): void {
  const preset = createBrandPreset(settings)
  const blob = new Blob([JSON.stringify(preset, null, 2) + '\n'], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `picfast-brand-${new Date().toISOString().slice(0, 10)}.json`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

export function parseBrandPreset(raw: string): BrandPreset {
  return brandPresetSchema.parse(JSON.parse(raw))
}
