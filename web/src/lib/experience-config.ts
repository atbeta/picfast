export type LocalizedText = Record<string, string>

export interface HomeBlock {
  title: string
  body: string
  link_label: string
  link_url: string
}

export interface HomeContent {
  eyebrow?: LocalizedText
  title?: LocalizedText
  subtitle?: LocalizedText
  announcement?: LocalizedText
  announcement_url?: string
  blocks?: HomeBlock[]
}

export interface ExperienceConfig {
  home?: HomeContent
}
