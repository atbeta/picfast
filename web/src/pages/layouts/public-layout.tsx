import { Link, Outlet } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'

import { LanguageSwitcher } from '../../components/language-switcher'
import { SiteBrand } from '../../components/site-brand'
import { ThemeSwitcher } from '../../components/theme-switcher'
import { useAuth } from '../../lib/auth-context'
import { getSiteConfig } from '../../lib/site-config'

export function PublicLayout() {
  const { t } = useTranslation()
  const { isAuthenticated } = useAuth()
  const { data: config } = useQuery({ queryKey: ['site-config'], queryFn: getSiteConfig })
  const headerLinks = config?.interface_config?.header_links ?? []

  return (
    <div className="relative flex-1 flex flex-col overflow-hidden">
      {/* Premium Background Glow Effect */}
      <div className="pf-public-glow pointer-events-none fixed inset-0 z-0">
        <div className="absolute top-[-10%] left-[-10%] h-[40%] w-[40%] rounded-full bg-primary/20 blur-[120px]" />
        <div className="absolute bottom-[-10%] right-[-10%] h-[40%] w-[40%] rounded-full bg-info/20 blur-[120px]" />
      </div>

      <header className="sticky top-0 z-50 w-full border-b border-border/40 bg-background/60 pt-[env(safe-area-inset-top)] backdrop-blur-xl supports-[backdrop-filter]:bg-background/60">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex min-w-0 items-center gap-3 transition-opacity duration-150 hover:opacity-80">
            {config ? (
              <SiteBrand
                config={config}
                imageClassName="h-9 w-auto max-w-40 shrink-0 object-contain"
                nameClassName="truncate text-base font-bold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-foreground to-foreground/70 sm:text-xl dark:from-white dark:to-white/60"
              />
            ) : (
              <span className="h-9 w-28 animate-pulse rounded-lg bg-muted/50" aria-hidden="true" />
            )}
          </Link>
          <div className="flex items-center gap-2 sm:gap-4">
            <nav className="hidden items-center gap-4 md:flex" aria-label={t('admin.headerLinks')}>
              {headerLinks.map((link) => (
                <a
                  key={`${link.label}-${link.url}`}
                  href={link.url}
                  target={/^https?:\/\//.test(link.url) ? '_blank' : undefined}
                  rel="noreferrer"
                  className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  {link.label}
                </a>
              ))}
            </nav>
            <LanguageSwitcher />
            <ThemeSwitcher />
            <div className="h-4 w-px bg-border/50 hidden sm:block" />
            {isAuthenticated ? (
              <a
                href="/gallery"
                className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                {t('nav.gallery', { defaultValue: '图库' })}
              </a>
            ) : (
              <div className="flex items-center gap-3">
                {(config?.show_login_link ?? true) && (
                  <Link to="/login" className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
                    {t('nav.login')}
                  </Link>
                )}
                {config?.allow_registration && (
                  <Link to="/register" className="inline-flex h-8 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground shadow transition-colors hover:bg-primary/90">
                    {t('nav.register')}
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="pf-public-content relative z-10 mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12 md:py-20">
        <Outlet />
      </main>
    </div>
  )
}
