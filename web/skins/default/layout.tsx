import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { SkinLink as Link } from './skin-link'
import { useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Sun, Moon, ChevronDown, UploadCloud, RotateCw, X, Check, Copy } from 'lucide-react'

import { resolveBrand } from '../../src/lib/brand'
import { getKit, type KitBoot } from './kit-types'
import { useSkinSession, useUploadQueueOptional } from './skin-context'

export function SkinShell({ children, ambientHue }: { children: ReactNode; ambientHue?: { h: number; s: number } | null }) {
  const { t, i18n } = useTranslation()
  const kit = getKit()
  const boot: KitBoot = kit.boot
  const location = useLocation()
  const { user, loading: sessionLoading } = useSkinSession()
  const queue = useUploadQueueOptional()
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(() => kit.theme())
  const [menuOpen, setMenuOpen] = useState(false)
  const [copiedLocalId, setCopiedLocalId] = useState<number | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const dragDepth = useRef(0)
  const menuRef = useRef<HTMLDivElement>(null)
  const siteFooterRef = useRef<HTMLDivElement>(null)

  useEffect(() => kit.onThemeChange((resolved) => setResolvedTheme(resolved)), [kit])
  useEffect(() => { kit.renderFooter(siteFooterRef.current) }, [kit])

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  useEffect(() => {
    if (!menuOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [menuOpen])

  const handlePaste = useCallback((e: ClipboardEvent) => {
    if (!user || !queue) return
    const target = e.target as HTMLElement | null
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
    const files: File[] = []
    const items = e.clipboardData?.items
    if (!items) return
    for (let i = 0; i < items.length; i++) {
      const it = items[i]
      if (it.kind === 'file' && it.type.startsWith('image/')) {
        const f = it.getAsFile()
        if (f) files.push(f)
      }
    }
    if (files.length > 0) {
      e.preventDefault()
      queue.enqueue(files)
    }
  }, [user, queue])

  useEffect(() => {
    document.addEventListener('paste', handlePaste)
    return () => document.removeEventListener('paste', handlePaste)
  }, [handlePaste])

  const brand = resolveBrand(boot, resolvedTheme)
  const headerLinks = boot.header_links ?? []
  const canDropUpload = !!user && !!queue

  const ambientStyle = ambientHue
    ? ({ '--pf-ambient': `hsla(${ambientHue.h}, ${ambientHue.s}%, 62%, ${resolvedTheme === 'dark' ? 0.14 : 0.16})` } as React.CSSProperties)
    : undefined

  const navItems = [
    { to: '/gallery', label: t('skin.gallery') },
    { to: '/upload', label: t('skin.uploadPage') },
    { to: '/albums', label: t('skin.albumsPage') },
    { to: '/tags', label: t('skin.tagsPage') },
  ]

  return (
    <div
      className="pf-skin-root flex min-h-dvh flex-col"
      style={ambientStyle}
      onDragEnter={(e) => {
        if (!canDropUpload) return
        e.preventDefault()
        dragDepth.current += 1
        setDragActive(true)
      }}
      onDragOver={(e) => {
        if (canDropUpload) e.preventDefault()
      }}
      onDragLeave={(e) => {
        if (!canDropUpload) return
        e.preventDefault()
        dragDepth.current = Math.max(0, dragDepth.current - 1)
        if (dragDepth.current === 0) setDragActive(false)
      }}
      onDrop={(e) => {
        if (!canDropUpload || e.defaultPrevented) return
        e.preventDefault()
        dragDepth.current = 0
        setDragActive(false)
        const files = Array.from(e.dataTransfer.files || []).filter((f) => f.type.startsWith('image/'))
        if (files.length) queue.enqueue(files)
      }}
    >
      <header className="sticky top-0 z-30 border-b border-border/35 bg-background/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-7">
            <Link to="/gallery" className="flex min-w-0 items-center gap-2.5">
              <img
                src={brand.logo}
                alt={brand.alt}
                className="h-7 w-auto max-w-40 shrink-0 object-contain"
                onError={(event) => {
                  if (event.currentTarget.src.endsWith('/favicon-default.svg')) return
                  event.currentTarget.src = '/favicon-default.svg'
                }}
              />
              {brand.showName ? <span className="truncate text-[15px] font-semibold tracking-tight">{brand.name}</span> : null}
            </Link>
            {(user || headerLinks.length > 0) && (
              <nav className="hidden items-center gap-1 sm:flex">
                {user && navItems.map((item) => {
                  const active = location.pathname === item.to || (item.to === '/gallery' && location.pathname.startsWith('/images/'))
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${
                        active ? 'bg-muted font-semibold text-foreground' : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {item.label}
                    </Link>
                  )
                })}
                {headerLinks.map((link) => (
                  <a
                    key={`${link.label}-${link.url}`}
                    href={link.url}
                    target={/^https?:\/\//.test(link.url) ? '_blank' : undefined}
                    rel="noreferrer"
                    className="rounded-lg px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground"
                  >
                    {link.label}
                  </a>
                ))}
              </nav>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => kit.setTheme(kit.theme() === 'dark' ? 'light' : 'dark')}
              className="flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              title={t('common.theme')}
            >
              {resolvedTheme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                const next = i18n.language?.startsWith('zh') ? 'en-US' : 'zh-CN'
                void i18n.changeLanguage(next)
                kit.setLocale(next)
              }}
              className="h-9 rounded-full px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {i18n.language?.startsWith('zh') ? 'EN' : '中'}
            </button>

            {user ? (
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  data-testid="account-trigger"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((v) => !v)}
                  className="flex items-center gap-1.5 rounded-full border border-border/60 bg-card py-1 pl-2.5 pr-2 text-xs font-medium hover:bg-muted/50"
                >
                  <span className="max-w-[120px] truncate">{user.name || user.email}</span>
                  <ChevronDown className="size-3.5 text-muted-foreground" />
                </button>
                {menuOpen && (
                  <div role="menu" className="pf-skin-mat absolute right-0 top-full mt-2 w-44 rounded-xl p-1.5 shadow-lg">
                    <a role="menuitem" href="/settings/account" className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-foreground hover:bg-muted">
                      <span>{t('skin.settingsTitle')}</span><span className="text-xs text-muted-foreground">↗</span>
                    </a>
                    {user.role === 'admin' && (
                      <a role="menuitem" href="/admin" data-testid="admin-console-link" className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-foreground hover:bg-muted">
                        <span>{t('skin.adminTitle')}</span><span className="text-xs text-muted-foreground">↗</span>
                      </a>
                    )}
                    <div className="my-1 h-px bg-border/60" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void kit.logout()}
                      className="block w-full rounded-lg px-3 py-2 text-left text-sm text-destructive hover:bg-destructive/10"
                    >
                      {t('skin.logout')}
                    </button>
                  </div>
                )}
              </div>
            ) : sessionLoading ? (
              <div className="h-8 w-24 rounded-full bg-muted/50" aria-hidden="true" />
            ) : (
              <div className="flex items-center gap-2">
                {(boot.show_login_link ?? true) && (
                  <a href="/login" className="rounded-lg px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
                    {t('skin.loginAction')}
                  </a>
                )}
                {boot.allow_registration && (
                  <a href="/register" className="rounded-lg bg-primary px-3.5 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90">
                    {t('skin.registerAction')}
                  </a>
                )}
              </div>
            )}
          </div>
        </div>

        {(user || headerLinks.length > 0) && (
          <nav className="flex items-center gap-1 overflow-x-auto border-t border-border/25 px-4 py-2 sm:hidden">
            {user && navItems.map((item) => {
              const active = location.pathname === item.to
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium ${
                    active ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  {item.label}
                </Link>
              )
            })}
            {headerLinks.map((link) => (
              <a
                key={`${link.label}-${link.url}`}
                href={link.url}
                target={/^https?:\/\//.test(link.url) ? '_blank' : undefined}
                rel="noreferrer"
                className="shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {link.label}
              </a>
            ))}
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-7 sm:px-8 sm:py-10">{children}</main>

      <footer className="mx-auto w-full max-w-[1440px] px-4 pb-8 pt-2 text-xs text-muted-foreground sm:px-8">
        <div ref={siteFooterRef} className="border-t border-border/30 pt-4" />
      </footer>

      {dragActive && canDropUpload && (
        <div className="pointer-events-none fixed inset-4 z-50 flex items-center justify-center rounded-3xl border-2 border-dashed border-primary/60 bg-background/85 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 text-center">
            <UploadCloud className="size-12 text-primary" />
            <p className="text-lg font-semibold">{t('skin.dropToUpload')}</p>
          </div>
        </div>
      )}

      {queue && queue.items.length > 0 && (
        <div className="pf-skin-mat fixed bottom-4 right-4 z-40 w-[min(92vw,380px)] rounded-2xl p-4 shadow-xl">
          <div className="mb-3 flex items-center justify-between gap-2 text-xs font-semibold">
            <span>{queue.activeCount > 0 ? t('skin.uploadingCount', { count: queue.activeCount }) : t('skin.uploadFinishedAll')}</span>
            <div className="flex items-center gap-2">
              {queue.activeCount > 0 && (
                <button
                  type="button"
                  onClick={queue.cancelAll}
                  className="text-xs font-normal text-muted-foreground hover:text-destructive"
                >
                  {t('skin.cancelAllUploads')}
                </button>
              )}
              <button
                type="button"
                onClick={queue.clearFinished}
                title={t('common.close')}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            </div>
          </div>
          <div className="max-h-56 space-y-2.5 overflow-y-auto">
            {queue.items.map((it) => (
              <div key={it.localId} className="flex items-center gap-2.5">
                <img src={it.previewUrl} alt="" className="size-9 shrink-0 rounded-md object-cover ring-1 ring-border/50" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate text-foreground/85">{it.file.name}</span>
                    <span className="shrink-0 text-muted-foreground">
                      {it.status === 'error' ? t('skin.uploadFailed') : it.status === 'done' ? '100%' : `${it.progress}%`}
                    </span>
                  </div>
                  {it.status === 'error' ? (
                    <button type="button" onClick={() => queue.retry(it.localId)} className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                      <RotateCw className="size-3" />
                      {t('skin.retry')}
                    </button>
                  ) : it.status === 'done' ? (
                    <div className="mt-1 flex items-center justify-between text-xs text-primary">
                      <span className="inline-flex items-center gap-1"><Check className="size-3" />{t('skin.guestSingleResult')}</span>
                      {it.result && (
                        <button
                          type="button"
                          onClick={() => {
                            void kit.copy(it.result as unknown, 'url').then(() => {
                              setCopiedLocalId(it.localId)
                              setTimeout(() => setCopiedLocalId((cur) => (cur === it.localId ? null : cur)), 1200)
                            })
                          }}
                          className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground"
                        >
                          {copiedLocalId === it.localId ? <Check className="size-3 text-primary" /> : <Copy className="size-3" />}
                          {t('skin.copyLink')}
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary transition-all duration-150" style={{ width: `${it.progress}%` }} />
                    </div>
                  )}
                </div>
                {(it.status === 'pending' || it.status === 'uploading') && (
                  <button
                    type="button"
                    onClick={() => queue.cancel(it.localId)}
                    title={t('common.cancel')}
                    className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
