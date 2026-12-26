export interface KitBoot {
  app_name?: string
  site_description?: string
  favicon_url?: string
  allow_guest_upload?: boolean
  guest_capacity_bytes?: number
  guest_image_ttl?: string
  default_image_ttl?: string
  allow_registration?: boolean
  allow_oauth_registration?: boolean
  require_email_verification?: boolean
  oauth_providers?: Array<{ id: string; display_name: string }>
  footer_text_1?: string
  footer_link_1?: string
  footer_text_2?: string
  footer_link_2?: string
  show_powered_by?: boolean
  show_login_link?: boolean
  guest_upload_notice_title?: string
  guest_upload_notice_subtitle?: string
  base_url?: string
  mode?: 'light' | 'dark' | 'system'
  accent_color?: string
  ambient_color?: boolean
  skin?: string
  route?: string
  skin_api?: number
  locale?: string
  setup_required?: boolean
}

export interface KitUploadItem {
  id: number
  file: File
  name: string
  size: number
  progress: number
  status: 'pending' | 'uploading' | 'done' | 'error'
  result: unknown
  error: unknown
}

export interface KitUploadHandle<T = unknown> extends PromiseLike<T[]> {
  items: KitUploadItem[]
  results: T[]
  add: (more: File[]) => KitUploadHandle<T>
  readonly done: Promise<T[]>
}

export interface KitUploadOptions<T = unknown> {
  strategyId?: number | null
  albumId?: number | null
  permission?: number | null
  expiresIn?: string
  endpoint?: string
  concurrency?: number
  retries?: number
  onProgress?: (item: KitUploadItem, percent: number) => void
  onFileDone?: (result: T, item: KitUploadItem) => void
  onFileError?: (err: Error, item: KitUploadItem) => void
}

export interface PicFastKit {
  version: number
  boot: KitBoot
  api: <T = unknown>(path: string, opts?: {
    method?: string
    params?: Record<string, unknown>
    body?: unknown
    headers?: Record<string, string>
  }) => Promise<T>
  session: () => Promise<SkinUser | null>
  upload: <T = unknown>(files: File[] | FileList, opts?: KitUploadOptions<T>) => KitUploadHandle<T>
  link: (image: unknown, format?: string) => string
  copy: (image: unknown, format?: string) => Promise<void>
  copyText: (text: string) => Promise<void>
  theme: () => 'light' | 'dark'
  themePreference: () => 'light' | 'dark' | 'system'
  setTheme: (mode: 'light' | 'dark' | 'system') => void
  onThemeChange: (cb: (resolved: 'light' | 'dark', pref: string) => void) => () => void
  locale: () => string
  setLocale: (lng: string) => void
  onLocaleChange: (cb: (lng: string) => void) => () => void
  messages: (dict: Record<string, Record<string, string>>) => (key: string, fallback?: string) => string
  logout: () => Promise<void>
}

export interface SkinUser {
  id: number
  name: string
  email: string
  role: string
  image_num?: number
  album_num?: number
  settings?: Record<string, unknown>
}

declare global {
  interface Window {
    PicFastKit?: PicFastKit
    __PF_BOOT__?: KitBoot
  }
}

export function getKit(): PicFastKit {
  if (!window.PicFastKit) {
    throw new Error('PicFastKit is not loaded')
  }
  return window.PicFastKit
}

export function loadKit(): Promise<PicFastKit> {
  if (window.PicFastKit) return Promise.resolve(window.PicFastKit)
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-pf-kit]')
    if (existing) {
      existing.addEventListener('load', () => {
        if (window.PicFastKit) resolve(window.PicFastKit)
        else reject(new Error('PicFastKit failed to initialize'))
      })
      return
    }
    const s = document.createElement('script')
    s.src = '/_skin-kit/v1.js'
    s.dataset.pfKit = '1'
    s.onload = () => {
      if (window.PicFastKit) resolve(window.PicFastKit)
      else reject(new Error('PicFastKit missing after script load'))
    }
    s.onerror = () => reject(new Error('Failed to load /_skin-kit/v1.js'))
    document.head.appendChild(s)
  })
}
