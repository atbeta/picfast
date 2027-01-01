import api, { type ApiResponse } from './api'

export interface SkinSettingOption {
  value: string
  label: string
}

export interface SkinSettingSchema {
  key: string
  label: string
  description?: string
  type: 'text' | 'textarea' | 'boolean' | 'color' | 'select' | 'number'
  default?: unknown
  options?: SkinSettingOption[]
  required?: boolean
  placeholder?: string
  min?: number
  max?: number
}

export interface SkinInfo {
  id: string
  name: string
  description: string
  version: string
  author: string
  homepage?: string
  min_skin_api: number
  max_skin_api: number
  routes: string[]
  capabilities?: string[]
  settings_schema?: SkinSettingSchema[]
  builtin: boolean
  compatible: boolean
  incompatible_reason?: string
  active: boolean
  skin_api: number
  preview_url?: string
}

export interface OfficialSkinPackage {
  id: string
  name: string
  description: string
  version: string
  author?: string
  routes: string[]
  capabilities?: string[]
  compatible: boolean
  incompatible_reason?: string
  preview_url?: string
  download_url: string
  installed: boolean
  installed_version?: string
  installed_newer?: boolean
  update_available: boolean
}

export interface RegistrySkinPackage {
  newer_bundled_version?: string
  id: string
  name: string
  description: string
  version: string
  min_skin_api: number
  max_skin_api: number
  routes: string[]
  capabilities?: string[]
  preview_url?: string
  download_url: string
  latest_download_url?: string
  manifest_url?: string
  detail_url: string
  source_url: string
  sha256: string
  style: string
  tagline: string
  featured: boolean
  added_at: string
  tags: string[]
  compatible: boolean
  incompatible_reason?: string
  installed: boolean
  installed_version?: string
  installed_newer?: boolean
  update_available: boolean
}

export interface RegistryPayload {
  available: boolean
  source: string
  items: RegistrySkinPackage[]
  stale?: boolean
  error?: string
}

export interface SkinListResponse {
  items: SkinInfo[]
  official: OfficialSkinPackage[]
  registry?: RegistryPayload
  active_skin: string
  skin_settings: Record<string, Record<string, unknown>>
  skin_api: number
}

export async function listSkins(): Promise<SkinListResponse> {
  const res = await api.get<ApiResponse<SkinListResponse>>('/admin/skins')
  return res.data.data
}

export async function activateSkin(skin: string): Promise<SkinListResponse> {
  const res = await api.put<ApiResponse<SkinListResponse>>('/admin/skins/active', { skin })
  return res.data.data
}

export async function updateSkinSettings(settings: Record<string, unknown>): Promise<SkinListResponse> {
  const res = await api.put<ApiResponse<SkinListResponse>>('/admin/skins/settings', { settings })
  return res.data.data
}

export async function installSkinZip(file: File): Promise<SkinListResponse> {
  const form = new FormData()
  form.append('file', file)
  const res = await api.post<ApiResponse<SkinListResponse>>('/admin/skins/install', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 180000,
  })
  return res.data.data
}

export async function installCatalogSkin(id: string, source: 'remote' | 'official'): Promise<SkinListResponse> {
  const res = await api.post<ApiResponse<SkinListResponse>>(`/admin/skins/install-${source}`, { id }, {
    timeout: 180000,
  })
  return res.data.data
}

export async function refreshSkinRegistry(): Promise<SkinListResponse> {
  const res = await api.post<ApiResponse<SkinListResponse>>('/admin/skins/registry/refresh', undefined, {
    timeout: 30000,
  })
  return res.data.data
}

export async function deleteSkin(id: string): Promise<SkinListResponse> {
  const res = await api.delete<ApiResponse<SkinListResponse>>(`/admin/skins/${encodeURIComponent(id)}`)
  return res.data.data
}
