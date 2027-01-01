import type { KitBoot } from './kit-boot.generated'

export type { KitBoot } from './kit-boot.generated'

export interface KitUploadItem {
  id: number
  file: File
  name: string
  size: number
  progress: number
  status: 'pending' | 'uploading' | 'done' | 'error' | 'cancelled'
  result: unknown
  error: unknown
}

export type KitUploadError = Error & { status?: number; cancelled?: boolean; body?: unknown }

export interface KitUploadHandle<T = unknown> extends PromiseLike<T[]> {
  items: KitUploadItem[]
  results: T[]
  add: (more: File[]) => KitUploadHandle<T>
  cancel: (id?: number) => void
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
  onFileError?: (err: KitUploadError, item: KitUploadItem) => void
}

export interface KitPaginated<T> {
  items: T[]
  total: number
  page: number
  size: number
  total_pages: number
}

export interface KitImageLinks {
  url: string
  html: string
  bbcode: string
  markdown: string
  thumbnail_url: string
}

export interface KitImageListItem {
  id: number
  key: string
  origin_name: string
  size_bytes: number
  mimetype?: string
  extension: string
  width: number
  height: number
  permission: number
  album_id: number | null
  url: string
  thumbnail_url: string
  moderation_status?: string
  links: KitImageLinks
  created_at: string
}

export interface KitImageResponse {
  id: number
  key: string
  origin_name: string
  size_bytes: number
  mimetype?: string
  extension: string
  width: number
  height: number
  permission: number
  album_id: number | null
  links: KitImageLinks
  created_at: string
}

export interface KitAlbum {
  id: number
  name: string
  intro: string
  image_num: number
  cover_md5?: string
  created_at: string
}

export interface KitTag {
  id: number
  name: string
  type: string
}

export interface KitStrategy {
  id: number
  name: string
  strategy_type: string
}

export interface KitImageQuery {
  page?: number
  page_size?: number
  album_id?: number
  keyword?: string
  extension?: string
  permission?: number
  tag_ids?: number[] | string
  date_from?: string
  date_to?: string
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
  session: (force?: boolean) => Promise<SkinUser | null>
  refreshSession: () => Promise<SkinUser | null>
  upload: <T = unknown>(files: File[] | FileList, opts?: KitUploadOptions<T>) => KitUploadHandle<T>
  link: (image: unknown, format?: string) => string
  copy: (image: unknown, format?: string) => Promise<void>
  copyText: (text: string) => Promise<void>
  content?: (key: string) => string
  renderHomeContent?: (container: HTMLElement | null, options?: { showHero?: boolean }) => HTMLElement | null
  renderBrand?: (container: HTMLElement | null, options?: {
    showLogo?: boolean
    showName?: boolean
    uppercase?: boolean
    gap?: string
    logoHeight?: string
    maxLogoWidth?: string
    imageClass?: string
    nameClass?: string
  }) => HTMLElement | null
  renderHeaderLinks?: (container: HTMLElement | null, options?: { linkClass?: string }) => HTMLElement | null
  renderFooter: (container: HTMLElement | null, options?: { showDescription?: boolean }) => HTMLElement | null
  cachedSession: () => SkinUser | null | undefined
  localURL: (url: string) => string
  imageSrc: (imageOrUrl: unknown) => string
  thumbSrc: (imageOrUrl: unknown) => string
  gallery: {
    query: (filters: KitImageQuery, size: number, page?: number) => { params: KitImageQuery; filterKey: string; scope: string }
    pageCount: (data: Pick<KitPaginated<unknown>, 'total' | 'total_pages'>, size: number) => number
    createLoader: (size: number) => (filters: KitImageQuery, page?: number) => Promise<{
      data: KitPaginated<KitImageListItem>; page: number; pages: number; scope: string
    } | null>
    onChange: (fn: (kind: 'upload' | 'remove' | 'update' | 'batchMove' | 'batchRemove') => void) => () => void
  }
  images: {
    list: (params?: KitImageQuery) => Promise<KitPaginated<KitImageListItem>>
    get: (key: string) => Promise<KitImageResponse>
    publicGet: (key: string) => Promise<KitImageResponse>
    update: (key: string, patch: { permission?: number; album_id?: number | null }) => Promise<KitImageResponse>
    remove: (key: string) => Promise<Record<string, never>>
    batchMove: (keys: string[], albumId: number | null) => Promise<{ moved: number; unchanged: number }>
    batchRemove: (keys: string[]) => Promise<{ deleted: number; failed: number }>
  }
  albums: {
    list: (params?: { page?: number; page_size?: number }) => Promise<KitPaginated<KitAlbum>>
    create: (data: { name: string; intro?: string }) => Promise<KitAlbum>
    update: (id: number, data: { name?: string; intro?: string }) => Promise<KitAlbum>
    remove: (id: number) => Promise<unknown>
  }
  tags: {
    list: () => Promise<KitTag[]>
    create: (data: { name: string; type?: string }) => Promise<KitTag>
    forImage: (imageId: number) => Promise<KitTag[]>
    addToImage: (imageId: number, tagId: number) => Promise<unknown>
    removeFromImage: (imageId: number, tagId: number) => Promise<unknown>
  }
  strategies: {
    list: () => Promise<KitStrategy[]>
  }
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
