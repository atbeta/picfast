import api, { type ApiResponse } from './api'
import { logError } from './error-handler'

// --- Types ---

export interface AuthTokens {
  access_token: string
  refresh_token: string
  expires_in: number
  token_type: string
}

export interface RegisterResult {
  requires_email_verification: boolean
  verification_email_sent: boolean
  tokens?: AuthTokens
}

export interface UserProfile {
  id: number
  email: string
  name: string
  role: 'admin' | 'user'
  status: number
  capacity_bytes: number
  used_bytes: number
  image_num: number
  album_num: number
  settings: {
    default_album?: number
    default_strategy?: number
    default_permission?: number
    image_processing?: {
      image_save_quality?: number
      image_save_format?: string
      is_strip_exif?: boolean
      is_enable_watermark?: boolean
      watermark_configs?: {
        text?: string
        position?: string
        font_size?: number
        color?: string
        opacity?: number
      }
    }
  }
  email_verified: boolean
  /** False for accounts created through OAuth, which have no password yet. */
  has_password: boolean
  created_at: string
}

// --- API helpers ---

export interface TotpChallenge {
  totp_required: true
  challenge_token: string
  expires_in: number
}

export function isTotpChallenge(result: AuthTokens | TotpChallenge): result is TotpChallenge {
  return (result as TotpChallenge).totp_required === true
}

export async function login(email: string, password: string): Promise<AuthTokens | TotpChallenge> {
  const res = await api.post<ApiResponse<AuthTokens | TotpChallenge>>('/auth/login', { email, password })
  return res.data.data
}

export async function verifyLoginTotp(
  challengeToken: string,
  secondFactor: { code: string } | { recovery_code: string },
): Promise<AuthTokens> {
  const res = await api.post<ApiResponse<AuthTokens>>('/auth/login/totp', {
    challenge_token: challengeToken,
    ...secondFactor,
  })
  return res.data.data
}

// --- TOTP two-factor management ---

export interface TotpStatus {
  enabled: boolean
  enabled_at: string | null
  recovery_codes_remaining: number
  available: boolean
}

export interface TotpSetupResult {
  secret: string
  otpauth_url: string
  qr_code: string
}

export async function getTotpStatus(): Promise<TotpStatus> {
  const res = await api.get<ApiResponse<TotpStatus>>('/auth/totp')
  return res.data.data
}

export async function setupTotp(password: string): Promise<TotpSetupResult> {
  const res = await api.post<ApiResponse<TotpSetupResult>>('/auth/totp/setup', { password })
  return res.data.data
}

export async function enableTotp(code: string): Promise<{ recovery_codes: string[] }> {
  const res = await api.post<ApiResponse<{ recovery_codes: string[] }>>('/auth/totp/enable', { code })
  return res.data.data
}

export async function disableTotp(secondFactor: { code?: string; recovery_code?: string }): Promise<void> {
  await api.post('/auth/totp/disable', secondFactor)
}

export async function regenerateRecoveryCodes(code: string): Promise<{ recovery_codes: string[] }> {
  const res = await api.post<ApiResponse<{ recovery_codes: string[] }>>('/auth/totp/recovery-codes', { code })
  return res.data.data
}

export async function register(email: string, password: string, name: string, language?: string): Promise<RegisterResult> {
  const res = await api.post<ApiResponse<RegisterResult>>('/auth/register', { email, password, name, language })
  return res.data.data
}

export async function createSetupAdmin(email: string, password: string, name: string): Promise<AuthTokens> {
  const res = await api.post<ApiResponse<AuthTokens>>('/setup/admin', { email, password, name })
  return res.data.data
}

export async function resendVerification(email: string, language?: string): Promise<void> {
  await api.post('/auth/resend-verification', { email, language })
}

export async function forgotPassword(email: string, language?: string): Promise<number | null> {
  const res = await api.post('/auth/forgot-password', { email, language })
  const cooldown = Number.parseInt(String(res.headers['x-cooldown-seconds'] ?? ''), 10)
  return Number.isFinite(cooldown) && cooldown > 0 ? cooldown : null
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  await api.post('/auth/reset-password', { token, new_password: newPassword })
}

export async function verifyEmail(token: string): Promise<void> {
  await api.post('/auth/verify-email', { token })
}

export async function logout(): Promise<void> {
  try {
    await api.post('/auth/logout')
  } catch (err: unknown) {
    logError('auth.logout', err)
  }
}

export async function getProfile(): Promise<UserProfile> {
  const res = await api.get<ApiResponse<UserProfile>>('/users/me')
  return res.data.data
}

export async function updateProfile(data: {
  name?: string
  password?: string
  /** Required when changing the password of an account that already has one. */
  current_password?: string
  settings?: Record<string, unknown>
}): Promise<UserProfile & { reauth_required?: boolean }> {
  const res = await api.put<ApiResponse<UserProfile & { reauth_required?: boolean }>>('/users/me', data)
  return res.data.data
}

// --- Token helpers ---

export function saveTokens(tokens: AuthTokens) {
  localStorage.setItem('token', tokens.access_token)
  localStorage.setItem('refresh_token', tokens.refresh_token)
}

export function clearTokens() {
  localStorage.removeItem('token')
  localStorage.removeItem('refresh_token')
}

export function hasToken(): boolean {
  return !!localStorage.getItem('token')
}

// --- OAuth ---

export interface OAuthIdentity {
  provider: string
  email: string
  linked_at: string
}

export async function getOAuthIdentities(): Promise<OAuthIdentity[]> {
  const res = await api.get<ApiResponse<OAuthIdentity[]>>('/auth/oauth/identities')
  return res.data.data
}

export async function unlinkOAuth(provider: string): Promise<void> {
  await api.delete(`/auth/oauth/${provider}`)
}

// Authorizes the OAuth link flow. Accounts with two-factor authentication must
// pass a second factor here first, because a linked identity signs in without
// being challenged by TOTP.
export async function prepareOAuthLink(
  provider: string,
  secondFactor: { code?: string; recovery_code?: string },
): Promise<{ required: boolean; expires_in?: number }> {
  const res = await api.post<ApiResponse<{ required: boolean; expires_in?: number }>>(
    `/auth/oauth/${provider}/link/prepare`,
    secondFactor,
  )
  return res.data.data
}
