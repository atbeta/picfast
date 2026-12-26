import api, { type ApiResponse } from './api'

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
  builtin: boolean
  compatible: boolean
  incompatible_reason?: string
  active: boolean
  skin_api: number
  preview_url?: string
}

export interface SkinListResponse {
  items: SkinInfo[]
  active_skin: string
  skin_api: number
}

export async function listSkins(): Promise<SkinListResponse> {
  const res = await api.get<ApiResponse<SkinListResponse>>('/admin/skins')
  return res.data.data
}

export async function activateSkin(skin: string): Promise<{ active_skin: string; skins: SkinInfo[] }> {
  const res = await api.put<ApiResponse<{ active_skin: string; skins: SkinInfo[] }>>('/admin/skins/active', { skin })
  return res.data.data
}

export async function installSkinZip(file: File): Promise<{ skin: SkinInfo; items: SkinInfo[] }> {
  const form = new FormData()
  form.append('file', file)
  const res = await api.post<ApiResponse<{ skin: SkinInfo; items: SkinInfo[] }>>('/admin/skins/install', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 180000,
  })
  return res.data.data
}

export async function deleteSkin(id: string): Promise<SkinListResponse> {
  const res = await api.delete<ApiResponse<SkinListResponse>>(`/admin/skins/${encodeURIComponent(id)}`)
  return res.data.data
}
