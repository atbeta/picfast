import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Upload, Check, ExternalLink, Trash2, RotateCcw, Palette, AlertTriangle, ChevronDown, RefreshCw, X } from 'lucide-react'

import { Button, buttonVariants } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { LoadingState } from '@/components/page-states'
import { extractErrorMessage } from '@/lib/error-handler'
import { getAdminSettings, updateAdminSettings } from '@/lib/admin-api'
import { listSkins, activateSkin, installSkinZip, installCatalogSkin, refreshSkinRegistry, deleteSkin, type SkinInfo, type RegistrySkinPackage } from '@/lib/skin-api'
import type { ThemeConfig, ThemeMode } from '@/lib/theme-config'
import { SkinSettingsForm } from './skin-settings-form'

export function AdminAppearancePage() {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [installing, setInstalling] = useState(false)
  const [installingRegistryId, setInstallingRegistryId] = useState<string | null>(null)
  const [busySkinId, setBusySkinId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<SkinInfo | null>(null)
  const [mode, setMode] = useState<ThemeMode | ''>('')
  const [accent, setAccent] = useState('')
  const [ambient, setAmbient] = useState<boolean | null>(null)
  const [fontFamily, setFontFamily] = useState('')
  const [borderRadius, setBorderRadius] = useState('')
  const [contentWidth, setContentWidth] = useState('')
  const [density, setDensity] = useState('')
  const [motion, setMotion] = useState('')
  const [savingTheme, setSavingTheme] = useState(false)
  const [registryQuery, setRegistryQuery] = useState('')
  const [registryStyle, setRegistryStyle] = useState('all')
  const [selectedRegistryId, setSelectedRegistryId] = useState<string | null>(null)
  const [refreshingRegistry, setRefreshingRegistry] = useState(false)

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
  const currentFont = fontFamily || theme.font_family || ''
  const currentRadius = borderRadius || theme.border_radius || ''
  const currentWidth = contentWidth || theme.content_width || ''
  const currentDensity = density || theme.density || ''
  const currentMotion = motion || theme.motion || ''
  const activeSkin = skinsData?.items.find((item) => item.active)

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

  const handleCatalogInstall = async (id: string, source: 'remote' | 'official') => {
    setInstallingRegistryId(id)
    try {
      await installCatalogSkin(id, source)
      toast.success(t('skin.registryInstallSuccess'))
      await invalidateTheme()
    } catch (err) {
      toast.error(extractErrorMessage(err, t('skin.registryInstallFailed')))
    } finally {
      setInstallingRegistryId(null)
    }
  }

  const handleRefreshRegistry = async () => {
    setRefreshingRegistry(true)
    try {
      await refreshSkinRegistry()
      toast.success(t('skin.registryRefreshSuccess'))
      await invalidateTheme()
    } catch (err) {
      toast.error(extractErrorMessage(err, t('skin.registryRefreshFailed')))
    } finally {
      setRefreshingRegistry(false)
    }
  }

  const selectedRegistry = skinsData?.registry?.items.find((item) => item.id === selectedRegistryId)
  useEffect(() => {
    if (!selectedRegistry) return
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSelectedRegistryId(null)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [selectedRegistry])

  const installed = skinsData?.items ?? []
  const configuredSkin = skinsData?.active_skin ?? 'default'
  const fallback = configuredSkin !== 'default' &&
    !installed.some((s) => s.id === configuredSkin && s.compatible) &&
    installed.some((s) => s.id === 'default' && s.compatible)
  const effectiveSkin = fallback ? 'default' : configuredSkin
  const registry = skinsData?.registry
  const registryHome = registry?.source.replace(/\/registry\.json.*$/, '/') || 'https://themes.picfast.dev/'
  const registryStyles = ['all', ...new Set((registry?.items ?? []).map((item) => item.style))]
  const filteredRegistry = (registry?.items ?? []).filter((item) => {
    if (registryStyle !== 'all' && item.style !== registryStyle) return false
    const query = registryQuery.trim().toLowerCase()
    if (!query) return true
    return [item.name, item.tagline, item.description, ...item.tags].join(' ').toLowerCase().includes(query)
  })

  const renderCatalogInstall = (item: RegistrySkinPackage, inDetails = false) => {
    // The drawer describes the remote archive and its SHA256. Only the card
    // offers the bundled alternative, explicitly labelled with its version.
    const bundled = inDetails ? undefined : item.newer_bundled_version
    const busy = installingRegistryId === item.id
    const disabled = busy || (!bundled && (!item.compatible || item.installed_newer))
    let label = t('skin.registryInstall')
    if (busy) label = t('skin.installing')
    else if (bundled) label = t('skin.installBundled', { version: bundled })
    else if (item.installed_newer) label = t('skin.installedNewer')
    else if (item.update_available) label = t('skin.updateTo', { version: item.version })
    else if (item.installed) label = t('skin.reinstall')
    return (
      <Button
        size={inDetails ? 'default' : 'sm'}
        variant={inDetails || bundled || item.update_available ? 'default' : 'outline'}
        disabled={disabled}
        onClick={() => void handleCatalogInstall(item.id, bundled ? 'official' : 'remote')}
      >
        {label}
      </Button>
    )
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
          font_family: (currentFont || undefined) as ThemeConfig['font_family'],
          border_radius: currentRadius,
          content_width: (currentWidth || undefined) as ThemeConfig['content_width'],
          density: (currentDensity || undefined) as ThemeConfig['density'],
          motion: (currentMotion || undefined) as ThemeConfig['motion'],
        },
      })
      toast.success(t('skin.saved'))
      setMode('')
      setAccent('')
      setAmbient(null)
      setFontFamily('')
      setBorderRadius('')
      setContentWidth('')
      setDensity('')
      setMotion('')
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

  const renderDetails = (s: SkinInfo) => (
    <details className="group pt-1">
      <summary className="inline-flex h-8 cursor-pointer select-none items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground [&::-webkit-details-marker]:hidden">
        <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" />
        {t('skin.detailsToggle')}
      </summary>
      <div className="mt-2 space-y-2 border-t border-border/60 pt-3 text-xs leading-5 text-muted-foreground">
        {s.description && <p>{s.description}</p>}
        {s.author && <p>by {s.author} · id: {s.id}</p>}
        <p><span className="font-medium text-foreground/80">{t('skin.routesLabel')}:</span> {s.routes.map((r) => routeLabels[r] || r).join(' · ')}</p>
        {s.capabilities && s.capabilities.length > 0 && (
          <p><span className="font-medium text-foreground/80">{t('skin.capabilitiesLabel')}:</span> {s.capabilities.map((c) => capLabels[c] || c).join(' · ')}</p>
        )}
        <a
          href={`${s.id === effectiveSkin ? '/' : `/?preview_skin=${encodeURIComponent(s.id)}`}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-primary hover:underline"
        >
          <ExternalLink className="size-3" />
          {t('skin.previewHome')}
        </a>
        {'builtin' in s && !s.builtin && (
          <div>
            <Button
              size="sm"
              variant="ghost"
              className="h-8 px-2 text-destructive hover:text-destructive"
              onClick={() => setDeleteTarget(s)}
            >
              <Trash2 className="mr-1 size-3.5" />
              {t('skin.uninstallSkin')}
            </Button>
          </div>
        )}
      </div>
    </details>
  )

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
            <Button variant="outline" size="sm" disabled={!!busySkinId} onClick={() => void handleActivate('default')}>
              <RotateCcw className="mr-1.5 size-3.5" />
              {t('skin.restoreDefault')}
            </Button>
          )}
        </div>

        {fallback && (
          <p role="status" data-testid="skin-fallback" className="flex items-start gap-2 rounded-lg bg-muted p-3 text-sm">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            {t('skin.fallbackNotice', { id: configuredSkin })}
          </p>
        )}

        {skinsLoading ? (
          <LoadingState className="py-10" compact />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {installed.map((s) => (
              <div
                key={s.id}
                className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                  s.id === effectiveSkin ? 'border-primary/50 bg-primary/5 ring-1 ring-primary/20' : 'border-border/60 bg-background/60'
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
                    {s.id === effectiveSkin && (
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
                  {!s.compatible && (
                    <p className="flex items-start gap-1.5 rounded-md bg-destructive/10 p-2 text-xs text-destructive">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                      {s.incompatible_reason || t('skin.incompatibleBadge')}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {s.id !== effectiveSkin && (
                    <Button
                      size="sm"
                      disabled={!s.compatible || !!busySkinId}
                      onClick={() => void handleActivate(s.id)}
                    >
                      {t('skin.useSkin')}
                    </Button>
                  )}
                  {s.routes.includes('gallery') && (
                    <a
                      href={`${s.id === effectiveSkin ? '/gallery' : `/gallery?preview_skin=${encodeURIComponent(s.id)}`}`}
                      target="_blank"
                      rel="noreferrer"
                      className={buttonVariants({ size: 'sm', variant: 'outline' })}
                    >
                      <ExternalLink className="mr-1 size-3" />
                      {t('skin.previewGallery')}
                    </a>
                  )}
                  {renderDetails(s)}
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

      {activeSkin?.settings_schema?.length ? (
        <SkinSettingsForm
          key={`${activeSkin.id}@${activeSkin.version}`}
          skin={activeSkin}
          stored={skinsData?.skin_settings?.[activeSkin.id] ?? {}}
          onSaved={invalidateTheme}
        />
      ) : null}

      <section className="rounded-2xl border border-border/50 bg-card p-5 shadow-sm space-y-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">{t('skin.registrySection')}</h2>
            <p className="mt-1 max-w-2xl text-xs leading-5 text-muted-foreground">{t('skin.registryDesc')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={refreshingRegistry} onClick={() => void handleRefreshRegistry()}>
              <RefreshCw className={`mr-1.5 size-3.5 ${refreshingRegistry ? 'animate-spin' : ''}`} />
              {t('skin.registryRefresh')}
            </Button>
            <a href={registryHome} target="_blank" rel="noreferrer" className={buttonVariants({ size: 'sm', variant: 'outline' })}>
              <ExternalLink className="mr-1 size-3" />
              {t('skin.registryThemeSite')}
            </a>
          </div>
        </div>

        {registry?.error && (
          <p className="flex items-start gap-2 rounded-lg bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            {registry.stale ? t('skin.registryOffline') : t('skin.registryUnavailable')} {registry.error}
          </p>
        )}

        <div className="grid gap-3 lg:grid-cols-[minmax(220px,0.65fr)_minmax(0,1.35fr)]">
          <input
            value={registryQuery}
            onChange={(event) => setRegistryQuery(event.target.value)}
            placeholder={t('skin.registrySearch')}
            className="h-10 rounded-lg border border-input bg-background px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
          <div className="flex flex-wrap gap-1.5">
            {registryStyles.map((style) => (
              <button
                key={style}
                type="button"
                onClick={() => setRegistryStyle(style)}
                className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${registryStyle === style ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-muted-foreground hover:text-foreground'}`}
              >
                {style === 'all' ? t('skin.registryAllStyles') : style}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {filteredRegistry.map((item) => (
            <article key={item.id} className="overflow-hidden rounded-xl border border-border/60 bg-background/60">
              <button type="button" className="block w-full text-left" onClick={() => setSelectedRegistryId(item.id)}>
                {item.preview_url && <img src={item.preview_url} alt={item.name} loading="lazy" className="aspect-[8/5] w-full border-b border-border/50 object-cover object-top" />}
                <div className="space-y-2 p-4">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span className="font-semibold uppercase tracking-wide text-primary">{item.style}</span>
                    <span>v{item.version}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold">{item.name}</h3>
                    {item.installed && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{t('skin.installedBadge')}</span>}
                  </div>
                  <p className="text-xs text-muted-foreground">{item.tagline}</p>
                </div>
              </button>
              <div className="flex flex-wrap gap-2 px-4 pb-4">
                {renderCatalogInstall(item)}
                <Button size="sm" variant="outline" onClick={() => setSelectedRegistryId(item.id)}>{t('skin.detailsToggle')}</Button>
              </div>
            </article>
          ))}
        </div>
      </section>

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

        <div className="grid gap-4 border-t border-border/50 pt-5 sm:grid-cols-2 lg:grid-cols-3">
          <label className="space-y-2 text-sm font-medium">{t('skin.fontFamily')}
            <select value={currentFont} onChange={(event) => setFontFamily(event.target.value)} className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm">
              <option value="">{t('skin.tokenInherit')}</option><option value="system">System</option><option value="sans">Sans</option><option value="serif">Serif</option><option value="mono">Mono</option><option value="rounded">Rounded</option>
            </select>
          </label>
          <label className="space-y-2 text-sm font-medium">{t('skin.borderRadius')}
            <input value={currentRadius} onChange={(event) => setBorderRadius(event.target.value)} placeholder="0.75rem" className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm" />
          </label>
          <label className="space-y-2 text-sm font-medium">{t('skin.contentWidth')}
            <select value={currentWidth} onChange={(event) => setContentWidth(event.target.value)} className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm">
              <option value="">{t('skin.tokenInherit')}</option><option value="standard">{t('skin.widthStandard')}</option><option value="wide">{t('skin.widthWide')}</option><option value="full">{t('skin.widthFull')}</option>
            </select>
          </label>
          <label className="space-y-2 text-sm font-medium">{t('skin.density')}
            <select value={currentDensity} onChange={(event) => setDensity(event.target.value)} className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm">
              <option value="">{t('skin.tokenInherit')}</option><option value="comfortable">{t('skin.densityComfortable')}</option><option value="compact">{t('skin.densityCompact')}</option>
            </select>
          </label>
          <label className="space-y-2 text-sm font-medium">{t('skin.motion')}
            <select value={currentMotion} onChange={(event) => setMotion(event.target.value)} className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm">
              <option value="">{t('skin.tokenInherit')}</option><option value="full">{t('skin.motionFull')}</option><option value="reduced">{t('skin.motionReduced')}</option><option value="none">{t('skin.motionNone')}</option>
            </select>
          </label>
        </div>

        <div>
          <Button onClick={() => void handleSaveTheme()} disabled={savingTheme}>
            {savingTheme ? t('skin.installing') : t('skin.save')}
          </Button>
        </div>
      </section>

      {selectedRegistry && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" role="presentation" onClick={() => setSelectedRegistryId(null)}>
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={selectedRegistry.name}
            className="h-full w-full max-w-lg overflow-y-auto border-l border-border bg-card p-5 shadow-2xl sm:p-6"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">{selectedRegistry.style}</p>
                <h2 className="mt-1 text-2xl font-bold tracking-tight">{selectedRegistry.name}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{selectedRegistry.tagline}</p>
              </div>
              <Button variant="ghost" size="icon" aria-label={t('skin.registryClose')} onClick={() => setSelectedRegistryId(null)}>
                <X className="size-4" />
              </Button>
            </div>
            {selectedRegistry.preview_url && <img src={selectedRegistry.preview_url} alt={selectedRegistry.name} className="aspect-[8/5] w-full rounded-xl border border-border/60 object-cover object-top" />}
            <p className="mt-4 text-sm leading-6 text-muted-foreground">{selectedRegistry.description}</p>
            <dl className="mt-5 space-y-3 rounded-xl border border-border/60 bg-muted/20 p-4 text-xs">
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Version</dt><dd>{selectedRegistry.version}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">Skin API</dt><dd>{selectedRegistry.min_skin_api}–{selectedRegistry.max_skin_api}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">{t('skin.routesLabel')}</dt><dd className="text-right">{selectedRegistry.routes.map((r) => routeLabels[r] || r).join(' · ')}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-muted-foreground">{t('skin.capabilitiesLabel')}</dt><dd className="text-right">{(selectedRegistry.capabilities ?? []).map((c) => capLabels[c] || c).join(' · ')}</dd></div>
              <div className="flex items-start justify-between gap-4"><dt className="text-muted-foreground">{t('skin.registryPackageHash')}</dt><dd className="break-all text-right font-mono text-[10px]">{selectedRegistry.sha256}</dd></div>
            </dl>
            <div className="mt-5 flex flex-wrap gap-2">
              {renderCatalogInstall(selectedRegistry, true)}
              <a href={selectedRegistry.detail_url} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'outline' })}>
                <ExternalLink className="mr-1.5 size-3.5" />
                {t('skin.registryThemeSite')}
              </a>
              <a href={selectedRegistry.source_url} target="_blank" rel="noreferrer" className={buttonVariants({ variant: 'outline' })}>
                <ExternalLink className="mr-1.5 size-3.5" />
                {t('skin.registrySource')}
              </a>
            </div>
          </aside>
        </div>
      )}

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
