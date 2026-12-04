import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { useAuth } from '@/lib/auth-context'
import {
  disableTotp,
  enableTotp,
  getTotpStatus,
  regenerateRecoveryCodes,
  setupTotp,
  type TotpStatus,
} from '@/lib/auth'
import { extractErrorMessage } from '@/lib/error-handler'

const inputCls = 'h-10 w-full rounded-lg border border-border/50 bg-background/50 px-4 text-sm outline-none transition-colors duration-150 placeholder:text-muted-foreground/50 focus:border-primary focus:ring-1 focus:ring-primary/20'

type Step =
  | { kind: 'idle' }
  | { kind: 'password' }
  | { kind: 'confirm'; secret: string; otpauthUrl: string; qrCode: string }
  | { kind: 'codes'; codes: string[]; after: 'enable' | 'regenerate' }

function RecoveryCodesView({ codes, onDone, doneLabel }: { codes: string[]; onDone: () => void; doneLabel: string }) {
  const { t } = useTranslation()
  const copyAll = async () => {
    try {
      await navigator.clipboard.writeText(codes.join('\n'))
      toast.success(t('settings.totp.copied'))
    } catch {
      toast.error(t('settings.totp.operationFailed'))
    }
  }
  const download = () => {
    const blob = new Blob([codes.join('\n') + '\n'], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'picfast-recovery-codes.txt'
    a.click()
    URL.revokeObjectURL(url)
  }
  return (
    <div className="space-y-4">
      <div>
        <p className="text-sm font-medium text-foreground">{t('settings.totp.recoveryTitle')}</p>
        <p className="mt-1 text-sm text-muted-foreground">{t('settings.totp.recoveryDesc')}</p>
      </div>
      <div className="grid grid-cols-2 gap-2 rounded-lg border border-border/50 bg-muted/30 p-4 font-mono text-sm">
        {codes.map((c) => (
          <span key={c}>{c}</span>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={copyAll}>{t('settings.totp.copyAll')}</Button>
        <Button size="sm" variant="outline" onClick={download}>{t('settings.totp.download')}</Button>
        <Button size="sm" onClick={onDone}>{doneLabel}</Button>
      </div>
    </div>
  )
}

export function TotpSection() {
  const { t } = useTranslation()
  const { logout } = useAuth()
  const navigate = useNavigate()
  const [status, setStatus] = useState<TotpStatus | null>(null)
  const [step, setStep] = useState<Step>({ kind: 'idle' })
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [disableInput, setDisableInput] = useState('')
  const [regenInput, setRegenInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const reload = () => {
    getTotpStatus().then(setStatus).catch(() => {})
  }
  useEffect(() => {
    reload()
  }, [])

  if (!status || (!status.available && !status.enabled)) return null

  const copySecret = async (secret: string) => {
    try {
      await navigator.clipboard.writeText(secret)
      toast.success(t('settings.totp.copied'))
    } catch {
      toast.error(t('settings.totp.operationFailed'))
    }
  }

  const handlePasswordSubmit = async () => {
    setBusy(true)
    setError('')
    try {
      const result = await setupTotp(password)
      setStep({ kind: 'confirm', secret: result.secret, otpauthUrl: result.otpauth_url, qrCode: result.qr_code })
      setPassword('')
    } catch (err: unknown) {
      const msg = extractErrorMessage(err, t('settings.totp.operationFailed'))
      setError(msg.toLowerCase().includes('invalid password') ? t('settings.totp.wrongPassword') : msg)
    } finally {
      setBusy(false)
    }
  }

  const handleEnable = async () => {
    setBusy(true)
    setError('')
    try {
      const result = await enableTotp(code.trim())
      setStep({ kind: 'codes', codes: result.recovery_codes, after: 'enable' })
      setCode('')
    } catch (err: unknown) {
      const msg = extractErrorMessage(err, t('settings.totp.enableFailed'))
      setError(msg.toLowerCase().includes('invalid verification code') ? t('settings.totp.invalidCode') : msg)
    } finally {
      setBusy(false)
    }
  }

  const finishEnable = async () => {
    // Enabling revokes all refresh tokens: sign out and force a fresh login.
    await logout()
    navigate('/login', { replace: true })
  }

  const handleRegenerate = async () => {
    setBusy(true)
    setError('')
    try {
      const result = await regenerateRecoveryCodes(regenInput.trim())
      setStep({ kind: 'codes', codes: result.recovery_codes, after: 'regenerate' })
      setRegenInput('')
      toast.success(t('settings.totp.regenerateSuccess'))
    } catch (err: unknown) {
      const msg = extractErrorMessage(err, t('settings.totp.operationFailed'))
      setError(msg.toLowerCase().includes('invalid verification code') ? t('settings.totp.invalidCode') : msg)
    } finally {
      setBusy(false)
    }
  }

  const handleDisable = async () => {
    setBusy(true)
    setError('')
    try {
      const input = disableInput.trim()
      await disableTotp(input.includes('-') || input.length > 6 ? { recovery_code: input } : { code: input })
      toast.success(t('settings.totp.disabled'))
      setDisableInput('')
      reload()
    } catch (err: unknown) {
      const msg = extractErrorMessage(err, t('settings.totp.operationFailed'))
      setError(msg.toLowerCase().includes('invalid verification code') ? t('settings.totp.invalidCode') : msg)
    } finally {
      setBusy(false)
    }
  }

  const finishRegenerate = () => {
    setStep({ kind: 'idle' })
    reload()
  }

  const enabledDate = status.enabled_at ? new Date(status.enabled_at).toLocaleDateString() : ''

  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-base font-semibold tracking-tight text-foreground">{t('settings.totp.title')}</h2>
        <p className="text-sm text-muted-foreground">{t('settings.totp.desc')}</p>
      </div>
      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        {error && (
          <p className="mb-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
        )}

        {step.kind === 'codes' && (
          <RecoveryCodesView
            codes={step.codes}
            onDone={step.after === 'enable' ? finishEnable : finishRegenerate}
            doneLabel={step.after === 'enable' ? t('settings.totp.savedRelogin') : t('common.confirm')}
          />
        )}

        {step.kind === 'password' && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{t('settings.totp.passwordPrompt')}</p>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('settings.totp.password')}
              className={inputCls}
            />
            <div className="flex gap-2">
              <Button size="sm" disabled={busy || !password} onClick={handlePasswordSubmit}>
                {t('settings.totp.continue')}
              </Button>
              <Button size="sm" variant="outline" onClick={() => { setStep({ kind: 'idle' }); setError('') }}>
                {t('common.cancel')}
              </Button>
            </div>
          </div>
        )}

        {step.kind === 'confirm' && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{t('settings.totp.scanQr')}</p>
            <div className="flex flex-col items-start gap-4 sm:flex-row">
              <img src={step.qrCode} alt="TOTP QR code" className="h-40 w-40 rounded-lg border border-border" />
              <div className="min-w-0 space-y-2">
                <p className="text-sm font-medium text-foreground">{t('settings.totp.secret')}</p>
                <div className="flex items-center gap-2">
                  <code className="break-all rounded bg-muted/50 px-2 py-1 font-mono text-xs">{step.secret}</code>
                  <Button size="sm" variant="outline" onClick={() => copySecret(step.secret)}>
                    {t('settings.totp.copy')}
                  </Button>
                </div>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">{t('settings.totp.codePrompt')}</p>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={t('settings.totp.codePlaceholder')}
              className={inputCls}
            />
            <div className="flex gap-2">
              <Button size="sm" disabled={busy || !code.trim()} onClick={handleEnable}>
                {busy ? t('settings.totp.verifying') : t('settings.totp.confirmEnable')}
              </Button>
              <Button size="sm" variant="outline" onClick={() => { setStep({ kind: 'idle' }); setError(''); setCode('') }}>
                {t('common.cancel')}
              </Button>
            </div>
          </div>
        )}

        {step.kind === 'idle' && !status.enabled && (
          <Button size="sm" onClick={() => { setStep({ kind: 'password' }); setError('') }}>
            {t('settings.totp.enable')}
          </Button>
        )}

        {step.kind === 'idle' && status.enabled && (
          <div className="space-y-6">
            <div className="space-y-1">
              <p className="text-sm text-foreground">{t('settings.totp.enabledSince', { date: enabledDate })}</p>
              <p className="text-sm text-muted-foreground">
                {t('settings.totp.recoveryRemaining', { count: status.recovery_codes_remaining })}
              </p>
            </div>

            <div className="space-y-2 border-t border-border/50 pt-4">
              <p className="text-sm font-medium text-foreground">{t('settings.totp.regenerate')}</p>
              <p className="text-sm text-muted-foreground">{t('settings.totp.regenerateDesc')}</p>
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={regenInput}
                  onChange={(e) => setRegenInput(e.target.value)}
                  placeholder={t('settings.totp.codePlaceholder')}
                  className={inputCls}
                />
                <Button size="sm" variant="outline" className="shrink-0" disabled={busy || !regenInput.trim()} onClick={handleRegenerate}>
                  {t('settings.totp.regenerate')}
                </Button>
              </div>
            </div>

            <div className="space-y-2 border-t border-border/50 pt-4">
              <p className="text-sm font-medium text-foreground">{t('settings.totp.disable')}</p>
              <p className="text-sm text-muted-foreground">{t('settings.totp.disableDesc')}</p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={disableInput}
                  onChange={(e) => setDisableInput(e.target.value)}
                  placeholder={t('settings.totp.codeOrRecoveryPlaceholder')}
                  className={inputCls}
                />
                <Button size="sm" variant="destructive" className="shrink-0" disabled={busy || !disableInput.trim()} onClick={handleDisable}>
                  {t('settings.totp.disableConfirm')}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
