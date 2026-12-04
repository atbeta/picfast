import { useEffect, useState } from 'react'
import type { TFunction } from 'i18next'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useForm, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { z } from 'zod/v4'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { isTotpChallenge, resendVerification } from '../../lib/auth'
import { useAuth } from '../../lib/auth-context'
import { getSiteConfig } from '../../lib/site-config'

const loginSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
})
type LoginForm = z.infer<typeof loginSchema>

/** Maps known backend English messages to localized strings. */
function mapLoginApiMessage(raw: string | undefined, t: TFunction): string {
  if (!raw?.trim()) return t('auth.loginFailed')
  const key = raw.trim().toLowerCase()
  const known: Record<string, string> = {
    'invalid email or password': t('auth.loginFailed'),
    'account is frozen': t('auth.accountFrozen'),
    'email verification required': t('auth.emailVerificationRequiredLogin'),
  }
  return known[key] ?? raw
}

export function LoginPage() {
  const { t, i18n } = useTranslation()
  const { login, verifyTotp } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [serverError, setServerError] = useState('')
  const [totpChallenge, setTotpChallenge] = useState<string | null>(null)
  const [totpCode, setTotpCode] = useState('')
  const [useRecoveryCode, setUseRecoveryCode] = useState(false)
  const [totpSubmitting, setTotpSubmitting] = useState(false)
  const [resendState, setResendState] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const isVerificationPendingUrl = searchParams.get('verification') === 'pending'
  const [loginFailedVerification, setLoginFailedVerification] = useState(false)
  const showResendVerification = isVerificationPendingUrl || loginFailedVerification
  const oauthError = searchParams.get('oauth_error')

  const { data: siteConfig } = useQuery({ queryKey: ['site-config'], queryFn: getSiteConfig })
  const oauthProviders = siteConfig?.oauth_providers ?? []
  const allowRegister = siteConfig?.allow_registration ?? false
  const allowOauthRegister = siteConfig?.allow_oauth_registration ?? false
  const requireVerification = siteConfig?.require_email_verification ?? false
  const oauthOnly = oauthProviders.length > 0 && !allowRegister && allowOauthRegister
  const [showEmailLogin, setShowEmailLogin] = useState(false)

  const showEmailForm = oauthOnly ? showEmailLogin : true

  useEffect(() => {
    if (oauthError) {
      const url = new URL(window.location.href)
      url.searchParams.delete('oauth_error')
      window.history.replaceState({}, '', url.toString())
    }
  }, [oauthError])

  const {
    control,
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({ resolver: zodResolver(loginSchema) })
  const emailValue = useWatch({ control, name: 'email' })

  useEffect(() => {
    const email = searchParams.get('email')
    if (email) {
      setValue('email', email)
    }
  }, [searchParams, setValue])

  const onSubmit = async (data: LoginForm) => {
    setServerError('')
    setResendState('idle')
    try {
      const result = await login(data.email, data.password)
      if (isTotpChallenge(result)) {
        setTotpChallenge(result.challenge_token)
        setTotpCode('')
        setUseRecoveryCode(false)
        return
      }
      navigate('/console', { replace: true })
    } catch (err: unknown) {
      const raw = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
      setServerError(mapLoginApiMessage(raw, t))
      if (raw?.trim().toLowerCase() === 'email verification required') {
        setLoginFailedVerification(true)
      }
    }
  }

  const handleResendVerification = async () => {
    if (!emailValue) return
    setResendState('loading')
    try {
      await resendVerification(emailValue, i18n.language)
      setResendState('success')
    } catch {
      setResendState('error')
    }
  }

  const onTotpSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!totpChallenge || !totpCode.trim()) return
    setServerError('')
    setTotpSubmitting(true)
    try {
      const factor = useRecoveryCode ? { recovery_code: totpCode.trim() } : { code: totpCode.trim() }
      await verifyTotp(totpChallenge, factor)
      navigate('/console', { replace: true })
    } catch (err: unknown) {
      const raw = (err as { response?: { data?: { message?: string } } })?.response?.data?.message
      const key = raw?.trim().toLowerCase()
      if (key === 'invalid or expired challenge') {
        setTotpChallenge(null)
        setTotpCode('')
        setServerError(t('auth.totpChallengeExpired'))
      } else if (key === 'too many failed attempts') {
        setServerError(t('auth.totpLocked'))
      } else if (key === 'two-factor verification unavailable') {
        setServerError(t('auth.totpUnavailable'))
      } else if (key === 'account is frozen') {
        setServerError(t('auth.accountFrozen'))
      } else {
        setServerError(t('auth.totpInvalidCode'))
      }
    } finally {
      setTotpSubmitting(false)
    }
  }

  const verificationState = searchParams.get('verification')

  return (
    <section className="mx-auto w-full max-w-md rounded-xl border border-border bg-card p-6 text-card-foreground">
      <h1 className="text-xl font-semibold">{t('page.login.title')}</h1>

      {verificationState === 'sent' && (
        <p className="mt-4 rounded-lg bg-success/10 px-3 py-2 text-sm text-success">
          {t('auth.verificationSent')}
        </p>
      )}
      {verificationState === 'pending' && (
        <p className="mt-4 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
          {t('auth.verificationPending')}
        </p>
      )}

      {oauthError && (
        <p className="mt-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {t(`auth.oauthError.${oauthError}`, {
            defaultValue: t('auth.oauthError.generic'),
          })}
        </p>
      )}

      {oauthProviders.length > 0 && (
        <div className="mt-6 space-y-3">
          {oauthProviders.map((p) => (
            <a
              key={p.id}
              href={`/api/v1/auth/oauth/${p.id}`}
              className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-input bg-background px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
            >
              <svg className="h-5 w-5 shrink-0 text-muted-foreground" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                <polyline points="10 17 15 12 10 7" />
                <line x1="15" y1="12" x2="3" y2="12" />
              </svg>
              {t('auth.oauthSignInWith', { provider: p.display_name })}
            </a>
          ))}
          {!oauthOnly && (
            <div className="relative py-2">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-border" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-card px-2 text-muted-foreground">
                  {t('auth.oauthOrContinue')}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {oauthOnly && !showEmailLogin && (
        <div className="mt-4 text-center text-sm text-muted-foreground">
          <button
            type="button"
            onClick={() => setShowEmailLogin(true)}
            className="text-primary hover:underline transition-colors"
          >
            {t('auth.signInWithEmail')}
          </button>
        </div>
      )}

      {totpChallenge && (
        <form onSubmit={onTotpSubmit} className="mt-6 space-y-4">
          <p className="text-sm text-muted-foreground">{t('auth.totpStepDesc')}</p>
          <div>
            <label htmlFor="totp-code" className="mb-1 block text-sm font-medium text-foreground">
              {useRecoveryCode ? t('auth.totpRecoveryCodeLabel') : t('auth.totpCodeLabel')}
            </label>
            <input
              id="totp-code"
              type="text"
              inputMode={useRecoveryCode ? 'text' : 'numeric'}
              autoComplete="one-time-code"
              autoFocus
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none transition-colors duration-150 focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
          </div>

          {serverError && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {serverError}
            </p>
          )}

          <button
            type="submit"
            disabled={totpSubmitting || !totpCode.trim()}
            className="w-full rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 shadow-sm cursor-pointer disabled:cursor-not-allowed"
          >
            {totpSubmitting ? t('auth.totpVerifying') : t('auth.totpVerify')}
          </button>

          <div className="flex items-center justify-between text-sm">
            <button
              type="button"
              onClick={() => { setUseRecoveryCode((v) => !v); setTotpCode(''); setServerError('') }}
              className="text-primary hover:underline transition-colors"
            >
              {useRecoveryCode ? t('auth.totpUseAuthenticator') : t('auth.totpUseRecoveryCode')}
            </button>
            <button
              type="button"
              onClick={() => { setTotpChallenge(null); setTotpCode(''); setServerError('') }}
              className="text-muted-foreground hover:underline transition-colors"
            >
              {t('auth.totpBackToPassword')}
            </button>
          </div>
        </form>
      )}

      {showEmailForm && !totpChallenge && (
      <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4">
        <div>
          <label htmlFor="email" className="mb-1 block text-sm font-medium text-foreground">
            {t('auth.email')}
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none transition-colors duration-150 focus:border-primary focus:ring-1 focus:ring-primary/20"
            {...register('email')}
          />
          {errors.email && <p className="mt-1 text-xs text-destructive">{t('auth.invalidEmail')}</p>}
        </div>

        <div>
          <label htmlFor="password" className="mb-1 block text-sm font-medium text-foreground">
            {t('auth.password')}
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none transition-colors duration-150 focus:border-primary focus:ring-1 focus:ring-primary/20"
            {...register('password')}
          />
          {errors.password && <p className="mt-1 text-xs text-destructive">{t('auth.required')}</p>}
        </div>
        <div className="text-right">
          <Link to="/forgot-password" className="text-xs font-medium text-primary transition-colors hover:underline">
            {t('auth.forgotPassword')}
          </Link>
        </div>

        {serverError && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {serverError}
          </p>
        )}

        {requireVerification && showResendVerification && emailValue && (
          <div className="space-y-2 rounded-lg border border-border bg-background px-3 py-3">
            <p className="text-xs text-muted-foreground">{t('auth.verificationHelp')}</p>
            <button
              type="button"
              onClick={handleResendVerification}
              disabled={resendState === 'loading'}
              className="text-sm font-medium text-primary transition-colors hover:underline disabled:opacity-50"
            >
              {resendState === 'loading' ? t('auth.resendingVerification') : t('auth.resendVerification')}
            </button>
            {resendState === 'success' && <p className="text-xs text-success">{t('auth.verificationResent')}</p>}
            {resendState === 'error' && <p className="text-xs text-destructive">{t('auth.verificationResendFailed')}</p>}
          </div>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 shadow-sm cursor-pointer disabled:cursor-not-allowed"
        >
          {isSubmitting ? t('auth.loggingIn') : t('auth.login')}
        </button>
      </form>
      )}

      {oauthOnly && showEmailLogin && (
        <div className="mt-4 text-center text-sm text-muted-foreground">
          <button
            type="button"
            onClick={() => setShowEmailLogin(false)}
            className="text-primary hover:underline transition-colors"
          >
            {t('auth.backToOAuth')}
          </button>
        </div>
      )}

      {allowRegister && (
        <p className="mt-4 text-center text-sm text-muted-foreground">
          {t('auth.noAccount')}{' '}
          <Link to="/register" className="text-primary hover:underline transition-colors">
            {t('nav.register')}
          </Link>
        </p>
      )}
    </section>
  )
}
