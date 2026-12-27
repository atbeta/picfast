import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Upload, Check, ExternalLink, Trash2, RotateCcw, Palette, AlertTriangle } from 'lucide-react'

import { Button, buttonVariants } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { LoadingState } from '@/components/page-states'
import { extractErrorMessage } from '@/lib/error-handler'
import { getAdminSettings, updateAdminSettings } from '@/lib/admin-api'
import { listSkins, activateSkin, installSkinZip, installOfficialSkin, deleteSkin, type SkinInfo } from '@/lib/skin-api'
import type { ThemeMode } from '@/lib/theme-config'

export function AdminAppearancePage() {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [installing, setInstalling] = useState(false)
  const [installingOfficialId, setInstallingOfficialId] = useState<string | null>(null)
  const [busySkinId, setBusySkinId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<SkinInfo | null>(null)
  const [mode, setMode] = useState<ThemeMode | ''>('')
  const [accent, setAccent] = useState('')
  const [ambient, setAmbient] = useState<boolean | null>(null)
  const [savingTheme, setSavingTheme] = useState(false)

  const { data: skinsData, isLoading: skinsLoading } = useQuery({
    queryKey: ['admin-skins'],
    queryFn: listSkins,
  })
  const { data: settings } = useQuery({
    queryKey: ['admin-settings'],
    queryFn: getAdminSettings,
  })

  const theme = settings?.theme_config ?? {}
  const currentMode: ThemeMode = (mode || theme.mode || 'system') as ThemeMode
  const currentAccent = accent !== '' ? accent : (theme.accent_color ?? '')
  const currentAmbient = ambient !== null ? ambient : (theme.ambient_color ?? true)

  const invalidateTheme = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['admin-skins'] }),
      qc.invalidateQueries({ queryKey: ['admin-settings'] }),
      qc.invalidateQueries({ queryKey: ['site-config'] }),
    ])
  }

  const handleActivate = async (skinId: string) => {
    setBusySkinId(skinId)
    try {
      await activateSkin(skinId)
      toast.success(t('skin.activateSuccess'))
      await invalidateTheme()
    } catch (err) {
      toast.error(extractErrorMessage(err, t('skin.activateFailed')))
    } finally {
      setBusySkinId(null)
    }
  }

  const handleInstall = async (files: FileList | null) => {
    const file = files?.[0]
    if (!file) return
    setInstalling(true)
    try {
      await installSkinZip(file)
      toast.success(t('skin.installSuccess'))
      await invalidateTheme()
    } catch (err) {
      toast.error(extractErrorMessage(err, t('skin.installFailed')))
    } finally {
      setInstalling(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleDelete = async () => {
    if (!deleteTarget) return
    setBusySkinId(deleteTarget.id)
    try {
      await deleteSkin(deleteTarget.id)
      toast.success(t('skin.deleteSuccess'))
      setDeleteTarget(null)
      await invalidateTheme()
    } catch (err) {
      toast.error(extractErrorMessage(err, t('skin.uninstallFailed')))
    } finally {
      setBusySkinId(null)
    }
  }

  const handleInstallOfficial = async (id: string) => {
    setInstallingOfficialId(id)
    try {
      await installOfficialSkin(id)
      toast.success(t('skin.officialInstallSuccess'))
      await invalidateTheme()
    } catch (err) {
      toast.error(extractErrorMessage(err, t('skin.officialInstallFailed')))
    } finally {
      setInstallingOfficialId(null)
    }
  }

  const handleSaveTheme = async () => {
    setSavingTheme(true)
    try {
      await updateAdminSettings({
        theme_config: {
          ...theme,
          mode: currentMode,
          accent_color: currentAccent.trim(),
          ambient_color: currentAmbient,
        },
      })
      toast.success(t('skin.saved'))
      setMode('')
      setAccent('')
      setAmbient(null)
      await invalidateTheme()
    } catch (err) {
      toast.error(extractErrorMessage(err, t('skin.saveFailed')))
    } finally {
      setSavingTheme(false)
    }
  }

  const routeLabels: Record<string, string> = {
    home: t('skin.homePage'),
    gallery: t('skin.gallery'),
    upload: t('skin.uploadPage'),
    albums: t('skin.albumsPage'),
    tags: t('skin.tagsPage'),
    image: t('skin.details'),
  }

  const capLabels: Record<string, string> = {
    'guest-upload': t('skin.capGuestUpload'),
    'member-upload': t('skin.capMemberUpload'),
    'library-write': t('skin.capLibraryWrite'),
  }

  const renderCapabilities = (caps?: string[]) =>
    caps && caps.length > 0 ? (
      <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-muted-foreground">
        <span>{t('skin.capabilitiesLabel')}:</span>
        {caps.map((c) => (
          <span key={c} className="rounded border border-border/70 bg-amber-500/10 px-1.5 py-0.5 text-amber-700 dark:text-amber-300">
            {capLabels[c] || c}
          </span>
        ))}
      </div>
    ) : null

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t('skin.appearanceTitle')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('skin.appearanceDesc')}</p>
      </div>

      <section className="rounded-2xl border border-border/50 bg-card p-5 shadow-sm space-y-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">{t('skin.skinsSection')}</h2>
            <p className="mt-1 text-xs text-muted-foreground">{t('skin.skinsSectionDesc')}</p>
          </div>
          {skinsData && skinsData.active_skin !== 'default' && (
            <Button variant="outline" size="sm" onClick={() => void handleActivate('default')}>
              <RotateCcw className="mr-1.5 size-3.5" />
              {t('skin.restoreDefault')}
            </Button>
          )}
        </div>

        {skinsLoading ? (
          <LoadingState className="py-10" compact />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {(skinsData?.items ?? []).map((s) => (
              <div
                key={s.id}
                className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                  s.active ? 'border-primary/50 bg-primary/5 ring-1 ring-primary/20' : 'border-border/60 bg-background/60'
                }`}
              >
                <div className="space-y-2">
                  {s.preview_url && (
                    <div className="mb-3 overflow-hidden rounded-lg border border-border/50 bg-muted/30">
                      <img src={s.preview_url} alt={s.name} loading="lazy" className="aspect-[8/5] w-full object-cover object-top" />
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">{s.name}</span>
                    <span className="text-xs text-muted-foreground">v{s.version}</span>
                    {s.active && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">
                        <Check className="size-3" />
                        {t('skin.activeBadge')}
                      </span>
                    )}
                    {s.builtin && (
                      <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                        {t('skin.builtinBadge')}
                      </span>
                    )}
                  </div>
                  {s.description && <p className="text-xs leading-5 text-muted-foreground">{s.description}</p>}
                  {s.author && <p className="text-[11px] text-muted-foreground/80">by {s.author} · id: {s.id}</p>}
                  {!s.compatible && (
                    <p className="flex items-start gap-1.5 rounded-md bg-destructive/10 p-2 text-xs text-destructive">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                      {s.incompatible_reason || t('skin.incompatibleBadge')}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-muted-foreground">
                    <span>{t('skin.routesLabel')}:</span>
                    {s.routes.map((r) => (
                      <span key={r} className="rounded bg-muted px-1.5 py-0.5">{routeLabels[r] || r}</span>
                    ))}
                  </div>
                  {renderCapabilities(s.capabilities)}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant={s.active ? 'outline' : 'default'}
                    disabled={s.active || busySkinId === s.id}
                    onClick={() => void handleActivate(s.id)}
                  >
                    {t('skin.useSkin')}
                  </Button>
                  <a
                    href={`${s.active ? '/' : `/?preview_skin=${encodeURIComponent(s.id)}`}`}
                    target="_blank"
                    rel="noreferrer"
                    className={buttonVariants({ size: 'sm', variant: 'outline' })}
                  >
                    <ExternalLink className="mr-1 size-3" />
                    {t('skin.previewHome')}
                  </a>
                  {s.routes.includes('gallery') && (
                    <a
                      href={`${s.active ? '/gallery' : `/gallery?preview_skin=${encodeURIComponent(s.id)}`}`}
                      target="_blank"
                      rel="noreferrer"
                      className={buttonVariants({ size: 'sm', variant: 'outline' })}
                    >
                      <ExternalLink className="mr-1 size-3" />
                      {t('skin.previewGallery')}
                    </a>
                  )}
                  {!s.builtin && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      onClick={() => setDeleteTarget(s)}
                    >
                      <Trash2 className="mr-1 size-3.5" />
                      {t('skin.uninstallSkin')}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="rounded-xl border border-dashed border-border bg-muted/20 p-4 space-y-3">
          <div className="text-sm font-medium">{t('skin.installTitle')}</div>
          <p className="text-xs text-muted-foreground">{t('skin.installDesc')}</p>
          <p className="text-xs text-muted-foreground">{t('skin.installAiHint')}</p>
          <p className="flex items-start gap-2 text-xs leading-5 text-amber-600 dark:text-amber-400">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            {t('skin.installWarning')}
          </p>
          <div>
            <Button variant="outline" size="sm" disabled={installing} onClick={() => fileInputRef.current?.click()}>
              <Upload className="mr-1.5 size-3.5" />
              {installing ? t('skin.installing') : t('skin.installBtn')}
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".zip,application/zip"
              className="hidden"
              onChange={(e) => void handleInstall(e.target.files)}
            />
          </div>
        </div>
      </section>

      {skinsData && (skinsData.official?.length ?? 0) > 0 && (
        <section className="rounded-2xl border border-border/50 bg-card p-5 shadow-sm space-y-5 sm:p-6">
          <div>
            <h2 className="text-base font-semibold">{t('skin.officialSection')}</h2>
            <p className="mt-1 text-xs text-muted-foreground">{t('skin.officialSectionDesc')}</p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {(skinsData.official ?? []).map((o) => (
              <div key={o.id} className="flex flex-col justify-between rounded-xl border border-border/60 bg-background/60 p-4">
                <div className="space-y-2">
                  {o.preview_url && (
                    <div className="mb-3 overflow-hidden rounded-lg border border-border/50 bg-muted/30">
                      <img src={o.preview_url} alt={o.name} loading="lazy" className="aspect-[8/5] w-full object-cover object-top" />
                    </div>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">{o.name}</span>
                    <span className="text-xs text-muted-foreground">v{o.version}</span>
                    {o.installed && (
                      <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                        {o.update_available ? t('skin.updateTo', { version: o.version }) : t('skin.installedBadge')}
                      </span>
                    )}
                  </div>
                  {o.description && <p className="text-xs leading-5 text-muted-foreground">{o.description}</p>}
                  {!o.compatible && (
                    <p className="flex items-start gap-1.5 rounded-md bg-destructive/10 p-2 text-xs text-destructive">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                      {o.incompatible_reason || t('skin.incompatibleBadge')}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-muted-foreground">
                    <span>{t('skin.routesLabel')}:</span>
                    {o.routes.map((r) => (
                      <span key={r} className="rounded bg-muted px-1.5 py-0.5">{routeLabels[r] || r}</span>
                    ))}
                  </div>
                  {renderCapabilities(o.capabilities)}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {!o.installed ? (
                    <Button size="sm" disabled={installingOfficialId === o.id || !o.compatible} onClick={() => void handleInstallOfficial(o.id)}>
                      {installingOfficialId === o.id ? t('skin.installing') : t('skin.quickInstall')}
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant={o.update_available ? 'default' : 'outline'}
                      disabled={installingOfficialId === o.id || !o.compatible}
                      onClick={() => void handleInstallOfficial(o.id)}
                    >
                      {installingOfficialId === o.id
                        ? t('skin.installing')
                        : o.update_available
                          ? t('skin.updateTo', { version: o.version })
                          : t('skin.reinstall')}
                    </Button>
                  )}
                  <a href={o.download_url} download={`picfast-skin-${o.id}.zip`} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
                    {t('skin.downloadZip')}
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-border/50 bg-card p-5 shadow-sm space-y-5 sm:p-6">
        <div className="flex items-center gap-2">
          <Palette className="size-4 text-primary" />
          <div>
            <h2 className="text-base font-semibold">{t('skin.basicThemeSection')}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">{t('skin.basicThemeDesc')}</p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <label className="text-sm font-medium">{t('skin.modeLabel')}</label>
            <Select
              value={currentMode}
              onValueChange={(v) => setMode(String(v) as ThemeMode)}
              items={{
                system: t('skin.modeSystem'),
                light: t('skin.modeLight'),
                dark: t('skin.modeDark'),
              }}
            >
              <SelectTrigger className="h-10 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="system">{t('skin.modeSystem')}</SelectItem>
                <SelectItem value="light">{t('skin.modeLight')}</SelectItem>
                <SelectItem value="dark">{t('skin.modeDark')}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">{t('skin.accentLabel')}</label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label={t('skin.accentLabel')}
                value={/^#[0-9a-fA-F]{6}$/.test(currentAccent) ? currentAccent : '#4f46e5'}
                onChange={(e) => setAccent(e.target.value)}
                className="h-10 w-11 shrink-0 cursor-pointer rounded-md border border-input bg-background p-1"
              />
              <input
                type="text"
                value={currentAccent}
                placeholder="#4f46e5"
                onChange={(e) => setAccent(e.target.value)}
                className="h-10 w-full rounded-lg border border-input bg-background px-3 font-mono text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
              />
            </div>
            <p className="text-xs text-muted-foreground">{t('skin.accentHint')}</p>
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-border/60 bg-muted/20 p-4">
          <div>
            <div className="text-sm font-medium">{t('skin.ambientLabel')}</div>
            <p className="mt-0.5 text-xs text-muted-foreground">{t('skin.ambientHint')}</p>
          </div>
          <Switch checked={currentAmbient} onCheckedChange={(v) => setAmbient(Boolean(v))} />
        </div>

        <div>
          <Button onClick={() => void handleSaveTheme()} disabled={savingTheme}>
            {savingTheme ? t('skin.installing') : t('skin.save')}
          </Button>
        </div>
      </section>

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
        title={t('skin.uninstallSkin')}
        description={t('skin.confirmDelete')}
        destructive
        onConfirm={() => void handleDelete()}
      />
    </div>
  )
}
